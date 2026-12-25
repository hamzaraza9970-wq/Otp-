import json
import os
import sqlite3
from pathlib import Path
from typing import Dict

import httpx


IS_VERCEL = bool(os.getenv("VERCEL") or os.getenv("VERCEL_ENV"))
DEFAULT_DB_PATH = Path("/tmp/otp.db") if IS_VERCEL else Path(__file__).with_name("otp.db")
DEFAULT_CONFIG_PATH = Path("/tmp/gateway.json") if IS_VERCEL else Path(__file__).with_name("gateway.json")

DB_PATH = Path(os.getenv("OTP_DB_PATH", str(DEFAULT_DB_PATH)))
CONFIG_FILE = Path(os.getenv("OTP_CONFIG_PATH", str(DEFAULT_CONFIG_PATH)))


def get_db_connection() -> sqlite3.Connection:
    connection = sqlite3.connect(DB_PATH)
    connection.row_factory = sqlite3.Row
    return connection


def default_config() -> Dict:
    return {
        "mode": "MOCK",
        "webhook_url": "",
        "api_key": "",
        "sender_id": "OTP",
        "http_method": "POST",
        "admin_pin": "1234",
        "show_mock_otp": True,
    }


def ensure_config_storage() -> Dict:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    with get_db_connection() as connection:
        connection.execute(
            """
            CREATE TABLE IF NOT EXISTS gateway_config (
                id INTEGER PRIMARY KEY CHECK (id = 1),
                mode TEXT NOT NULL DEFAULT 'MOCK',
                webhook_url TEXT NOT NULL DEFAULT '',
                api_key TEXT NOT NULL DEFAULT '',
                sender_id TEXT NOT NULL DEFAULT 'OTP',
                http_method TEXT NOT NULL DEFAULT 'POST',
                admin_pin TEXT NOT NULL DEFAULT '1234',
                show_mock_otp INTEGER NOT NULL DEFAULT 1
            )
            """
        )
        connection.execute(
            "INSERT OR IGNORE INTO gateway_config (id) VALUES (1)"
        )
        row = connection.execute(
            "SELECT mode, webhook_url, api_key, sender_id, http_method, admin_pin, show_mock_otp "
            "FROM gateway_config WHERE id = 1"
        ).fetchone()
    return dict(row) if row else default_config()


def get_config() -> Dict:
    ensure_config_storage()
    with get_db_connection() as connection:
        row = connection.execute(
            "SELECT mode, webhook_url, api_key, sender_id, http_method, admin_pin, show_mock_otp "
            "FROM gateway_config WHERE id = 1"
        ).fetchone()
    if not row:
        return default_config()
    config = dict(row)
    config["show_mock_otp"] = bool(config["show_mock_otp"])
    return config


def save_config(updates: Dict) -> Dict:
    ensure_config_storage()
    allowed = {
        "mode",
        "webhook_url",
        "api_key",
        "sender_id",
        "http_method",
        "admin_pin",
        "show_mock_otp",
    }
    clean = {key: value for key, value in updates.items() if key in allowed}
    clean["mode"] = str(clean.get("mode", get_config()["mode"])).upper()
    clean["http_method"] = str(clean.get("http_method", get_config()["http_method"])).upper()
    clean["show_mock_otp"] = bool(clean.get("show_mock_otp", get_config()["show_mock_otp"]))

    config = get_config()
    config.update(clean)
    with get_db_connection() as connection:
        connection.execute(
            """
            UPDATE gateway_config
            SET mode = ?, webhook_url = ?, api_key = ?, sender_id = ?, http_method = ?,
                admin_pin = ?, show_mock_otp = ?
            WHERE id = 1
            """,
            (
                config["mode"],
                config["webhook_url"],
                config["api_key"],
                config["sender_id"],
                config["http_method"],
                config["admin_pin"],
                int(config["show_mock_otp"]),
            ),
        )
    CONFIG_FILE.write_text(json.dumps(config, indent=2), encoding="utf-8")
    return get_config()


def send_otp(phone: str, code: str, step: int) -> Dict:
    """Send an OTP through the active SMS gateway. This is the only gateway entry point."""
    config = get_config()
    message = f"Your verification code for step {step} is {code}"

    if config["mode"] == "MOCK":
        print(f"[MOCK SMS] phone={phone} step={step} code={code}")
        return {
            "success": True,
            "provider": "MOCK",
            "message": "MOCK SMS delivered to console",
            "code": code if config["show_mock_otp"] else None,
        }

    webhook_url = str(config["webhook_url"]).strip()
    if not webhook_url:
        raise RuntimeError("LIVE mode requires a Gateway Webhook URL")

    headers = {"Accept": "application/json"}
    api_key = str(config["api_key"]).strip()
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"
        headers["X-API-Key"] = api_key

    payload = {
        "phone": phone,
        "code": code,
        "step": step,
        "sender_id": config["sender_id"],
        "message": message,
    }

    try:
        with httpx.Client(timeout=12.0) as client:
            method = str(config["http_method"]).upper()
            if method == "GET":
                response = client.get(webhook_url, params=payload, headers=headers)
            else:
                response = client.post(webhook_url, json=payload, headers=headers)
        response.raise_for_status()
        return {
            "success": True,
            "provider": "LIVE",
            "status_code": response.status_code,
            "message": "SMS gateway accepted the request",
        }
    except httpx.HTTPError as exc:
        raise RuntimeError(f"SMS gateway request failed: {exc}") from exc
