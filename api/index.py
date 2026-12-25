import os
import sys
from pathlib import Path


PROJECT_ROOT = Path(__file__).resolve().parent.parent
BACKEND_DIR = PROJECT_ROOT / "backend"
sys.path.insert(0, str(BACKEND_DIR))
sys.path.append(os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

os.environ.setdefault("OTP_DB_PATH", "/tmp/otp.db")
os.environ.setdefault("OTP_CONFIG_PATH", "/tmp/gateway.json")

from backend.main import app as app
