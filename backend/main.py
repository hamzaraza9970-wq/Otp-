import secrets
import sqlite3
import time
from pathlib import Path
from typing import Optional

from fastapi import FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from sms_service import (
    ensure_config_storage,
    get_config,
    get_db_connection,
    save_config,
    send_otp,
)


app = FastAPI(title="Multi-Step OTP Verification API", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

TOTAL_STEPS = 6
OTP_TTL_SECONDS = 15 * 60


class StartRequest(BaseModel):
    phone: str = Field(min_length=7, max_length=32)


class VerifyRequest(BaseModel):
    session_id: str
    code: str = Field(pattern=r"^\d{6}$")


class ResendRequest(BaseModel):
    session_id: str


class SkipRequest(BaseModel):
    session_id: str


class AdminConfigRequest(BaseModel):
    mode: Optional[str] = None
    webhook_url: Optional[str] = None
    api_key: Optional[str] = None
    sender_id: Optional[str] = None
    http_method: Optional[str] = None
    admin_pin: Optional[str] = None
    show_mock_otp: Optional[bool] = None


class TestSmsRequest(BaseModel):
    phone: str = Field(min_length=7, max_length=32)


STEP_NAMES = [
    "Primary Signup Verification",
    "Device / Session Verification",
    "Two-Step Verification / 2FA Setup",
    "Recovery / Security Pin Verification",
    "Final Confirmation",
    "Optional Final Confirmation",
]


def initialize_database() -> None:
    ensure_config_storage()
    with get_db_connection() as connection:
        connection.execute(
            """
            CREATE TABLE IF NOT EXISTS otp_sessions (
                id TEXT PRIMARY KEY,
                phone TEXT NOT NULL,
                current_step INTEGER NOT NULL DEFAULT 1,
                status TEXT NOT NULL DEFAULT 'active',
                triggered_count INTEGER NOT NULL DEFAULT 0,
                verified_count INTEGER NOT NULL DEFAULT 0,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL
            )
            """
        )
        connection.execute(
            """
            CREATE TABLE IF NOT EXISTS otp_codes (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                session_id TEXT NOT NULL,
                step INTEGER NOT NULL,
                code TEXT NOT NULL,
                expires_at INTEGER NOT NULL,
                created_at INTEGER NOT NULL
            )
            """
        )
        connection.execute(
            """
            CREATE TABLE IF NOT EXISTS otp_attempts (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                session_id TEXT NOT NULL,
                step INTEGER NOT NULL,
                action TEXT NOT NULL,
                result TEXT NOT NULL,
                message TEXT NOT NULL,
                created_at INTEGER NOT NULL
            )
            """
        )


@app.on_event("startup")
def startup() -> None:
    initialize_database()


@app.get("/")
def root():
    return {
        "name": app.title,
        "status": "ok",
        "docs": "/docs",
        "health": "/api/health",
    }


@app.get("/api/health")
def health():
    initialize_database()
    return {"status": "ok"}


def utcnow() -> int:
    return int(time.time())


def log_attempt(session_id: str, step: int, action: str, result: str, message: str) -> None:
    with get_db_connection() as connection:
        connection.execute(
            """
            INSERT INTO otp_attempts (session_id, step, action, result, message, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (session_id, step, action, result, message, utcnow()),
        )


def get_session(session_id: str):
    with get_db_connection() as connection:
        row = connection.execute(
            "SELECT * FROM otp_sessions WHERE id = ?", (session_id,)
        ).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Session not found")
    return dict(row)


def trigger_otp(session_id: str, step: int) -> dict:
    session = get_session(session_id)
    code = "".join(str(secrets.randbelow(10)) for _ in range(6))
    now = utcnow()

    try:
        delivery = send_otp(session["phone"], code, step)
    except RuntimeError as exc:
        log_attempt(session_id, step, "trigger", "failed", str(exc))
        raise HTTPException(status_code=502, detail=str(exc))

    with get_db_connection() as connection:
        connection.execute(
            "INSERT INTO otp_codes (session_id, step, code, expires_at, created_at) "
            "VALUES (?, ?, ?, ?, ?)",
            (session_id, step, code, now + OTP_TTL_SECONDS, now),
        )
        connection.execute(
            "UPDATE otp_sessions SET triggered_count = triggered_count + 1, updated_at = ? "
            "WHERE id = ?",
            (now, session_id),
        )
    log_attempt(
        session_id,
        step,
        "trigger",
        "success",
        f"OTP #{step} sent via {delivery['provider']}",
    )
    return delivery


def public_session(session: dict) -> dict:
    config = get_config()
    return {
        "session_id": session["id"],
        "phone": session["phone"],
        "current_step": session["current_step"],
        "total_steps": TOTAL_STEPS,
        "step_name": STEP_NAMES[min(session["current_step"] - 1, TOTAL_STEPS - 1)],
        "status": session["status"],
        "triggered_count": session["triggered_count"],
        "verified_count": session["verified_count"],
        "mode": config["mode"],
    }


@app.post("/api/session/start")
def start_session(payload: StartRequest):
    phone = "".join(payload.phone.strip().split())
    session_id = secrets.token_urlsafe(24)
    now = utcnow()
    with get_db_connection() as connection:
        connection.execute(
            """
            INSERT INTO otp_sessions
            (id, phone, current_step, status, triggered_count, verified_count, created_at, updated_at)
            VALUES (?, ?, 1, 'active', 0, 0, ?, ?)
            """,
            (session_id, phone, now, now),
        )
    log_attempt(session_id, 1, "session", "started", "Verification session started")
    delivery = trigger_otp(session_id, 1)
    session = get_session(session_id)
    return {"session": public_session(session), "delivery": delivery}


@app.post("/api/otp/verify")
def verify_otp(payload: VerifyRequest):
    session = get_session(payload.session_id)
    if session["status"] != "active":
        raise HTTPException(status_code=409, detail="Session is already completed")

    step = session["current_step"]
    now = utcnow()
    with get_db_connection() as connection:
        code_row = connection.execute(
            """
            SELECT id, code, expires_at
            FROM otp_codes
            WHERE session_id = ? AND step = ?
            ORDER BY id DESC LIMIT 1
            """,
            (payload.session_id, step),
        ).fetchone()

    if not code_row:
        log_attempt(payload.session_id, step, "verify", "failed", "No OTP found")
        raise HTTPException(status_code=400, detail="No active OTP for this step")
    if code_row["expires_at"] < now:
        log_attempt(payload.session_id, step, "verify", "failed", "OTP expired")
        raise HTTPException(status_code=400, detail="OTP expired")
    if secrets.compare_digest(payload.code, code_row["code"]) is False:
        log_attempt(payload.session_id, step, "verify", "failed", "Incorrect OTP")
        raise HTTPException(status_code=400, detail="Incorrect OTP")

    log_attempt(payload.session_id, step, "verify", "success", "OTP verified")
    with get_db_connection() as connection:
        if step >= TOTAL_STEPS:
            connection.execute(
                """
                UPDATE otp_sessions
                SET status = 'completed', verified_count = verified_count + 1, updated_at = ?
                WHERE id = ?
                """,
                (now, payload.session_id),
            )
        else:
            next_step = step + 1
            connection.execute(
                """
                UPDATE otp_sessions
                SET current_step = ?, verified_count = verified_count + 1, updated_at = ?
                WHERE id = ?
                """,
                (next_step, now, payload.session_id),
            )

    if step >= TOTAL_STEPS:
        session = get_session(payload.session_id)
        return {"session": public_session(session), "next_triggered": False}

    delivery = trigger_otp(payload.session_id, next_step)
    session = get_session(payload.session_id)
    return {
        "session": public_session(session),
        "next_triggered": True,
        "delivery": delivery,
    }


@app.post("/api/otp/resend")
def resend_otp(payload: ResendRequest):
    session = get_session(payload.session_id)
    if session["status"] != "active":
        raise HTTPException(status_code=409, detail="Session is already completed")
    delivery = trigger_otp(payload.session_id, session["current_step"])
    session = get_session(payload.session_id)
    return {"session": public_session(session), "delivery": delivery}


@app.post("/api/session/skip")
def skip_step(payload: SkipRequest):
    session = get_session(payload.session_id)
    if session["status"] != "active":
        raise HTTPException(status_code=409, detail="Session is already completed")

    step = session["current_step"]
    now = utcnow()
    log_attempt(payload.session_id, step, "skip", "success", "Step skipped")
    if step >= TOTAL_STEPS:
        with get_db_connection() as connection:
            connection.execute(
                "UPDATE otp_sessions SET status = 'completed', updated_at = ? WHERE id = ?",
                (now, payload.session_id),
            )
        session = get_session(payload.session_id)
        return {"session": public_session(session), "next_triggered": False}

    next_step = step + 1
    with get_db_connection() as connection:
        connection.execute(
            "UPDATE otp_sessions SET current_step = ?, updated_at = ? WHERE id = ?",
            (next_step, now, payload.session_id),
        )
    delivery = trigger_otp(payload.session_id, next_step)
    session = get_session(payload.session_id)
    return {
        "session": public_session(session),
        "next_triggered": True,
        "delivery": delivery,
    }


@app.get("/api/session/{session_id}/logs")
def session_logs(session_id: str):
    session = get_session(session_id)
    with get_db_connection() as connection:
        rows = connection.execute(
            """
            SELECT step, action, result, message, created_at
            FROM otp_attempts
            WHERE session_id = ?
            ORDER BY id ASC
            """,
            (session_id,),
        ).fetchall()
    return {"session": public_session(session), "logs": [dict(row) for row in rows]}


def require_admin_pin(x_admin_pin: Optional[str]) -> None:
    config = get_config()
    if x_admin_pin != config["admin_pin"]:
        raise HTTPException(status_code=401, detail="Invalid admin PIN")


@app.get("/api/admin/config")
def read_admin_config(x_admin_pin: Optional[str] = Header(default=None)):
    require_admin_pin(x_admin_pin)
    config = get_config()
    config.pop("admin_pin", None)
    config.pop("api_key", None)
    return config


@app.post("/api/admin/config")
def update_admin_config(payload: AdminConfigRequest, x_admin_pin: Optional[str] = Header(default=None)):
    require_admin_pin(x_admin_pin)
    updates = payload.model_dump(exclude_none=True)
    if "mode" in updates:
        updates["mode"] = updates["mode"].upper()
        if updates["mode"] not in {"MOCK", "LIVE"}:
            raise HTTPException(status_code=400, detail="Mode must be MOCK or LIVE")
    if "http_method" in updates:
        updates["http_method"] = updates["http_method"].upper()
        if updates["http_method"] not in {"GET", "POST"}:
            raise HTTPException(status_code=400, detail="HTTP method must be GET or POST")
    config = save_config(updates)
    config.pop("admin_pin", None)
    config.pop("api_key", None)
    return config


@app.post("/api/admin/test-sms")
def test_sms(payload: TestSmsRequest, x_admin_pin: Optional[str] = Header(default=None)):
    require_admin_pin(x_admin_pin)
    code = "".join(str(secrets.randbelow(10)) for _ in range(6))
    try:
        result = send_otp(payload.phone, code, 0)
    except RuntimeError as exc:
        raise HTTPException(status_code=502, detail=str(exc))
    return {"success": True, "message": "Test SMS sent", "delivery": result}
