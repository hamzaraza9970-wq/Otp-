import os
import sys
from pathlib import Path


BACKEND_DIR = Path(__file__).resolve().parent.parent / "backend"
sys.path.insert(0, str(BACKEND_DIR))

os.environ.setdefault("OTP_DB_PATH", "/tmp/otp.db")
os.environ.setdefault("OTP_CONFIG_PATH", "/tmp/gateway.json")

from main import app
