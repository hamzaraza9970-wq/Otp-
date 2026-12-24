# Multi-Step OTP Verification App

A complete Expo React Native app and FastAPI backend for a six-step, same-phone OTP verification flow.

## Project Structure

```text
backend/
  main.py
  sms_service.py
  requirements.txt
  otp.db                 # created automatically
  gateway.json            # created automatically after config save
mobile/
  App.js
  app.json
  eas.json
  package.json
  src/
    api.js
    components/OtpInput.js
```

## 1. Run the FastAPI Backend

Requirements: Python 3.10+.

```powershell
cd C:\python\otp\backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn main:app --host 0.0.0.0 --port 8000 --reload
```

Open `http://localhost:8000/docs` for Swagger API documentation. The backend stores sessions, logs, OTP history, and SMS gateway settings in SQLite. Gateway settings also remain in `gateway.json` as a local backup/export.

## 2. Run the Expo Mobile App

Requirements: Node.js 18+ and Expo Go.

```powershell
cd C:\python\otp\mobile
npm install
npx expo start
```

For local development, set `EXPO_PUBLIC_API_URL` in `mobile/.env`:

- Android emulator: `http://10.0.2.2:8000`
- iOS simulator: `http://localhost:8000`
- Physical device: `http://<your-computer-LAN-IP>:8000`

Start Expo, open the QR code in Expo Go, and keep the phone on the same Wi-Fi network as the backend.

## 3. Android APK with EAS

Install and configure EAS:

```powershell
npm install -g eas-cli
cd C:\python\otp\mobile
eas login
eas build:configure
eas build -p android --profile preview
```

The existing `eas.json` creates an APK preview build. The resulting `.apk` can be downloaded from the EAS build page.

For a production Android build:

```powershell
eas build -p android --profile production
```

## Admin Settings

Open the settings icon in the app header. The default PIN is `1234`.

MOCK mode generates an OTP and prints it in the FastAPI console. It can also display the generated code in an in-app toast. LIVE mode sends:

- `phone`
- `code`
- `step`
- `sender_id`
- `message`

via GET query parameters or POST JSON, depending on the selected HTTP method. API keys are sent as `Authorization: Bearer <key>` and `X-API-Key: <key>`.

## API Summary

- `POST /api/session/start`
- `POST /api/otp/verify`
- `POST /api/otp/resend`
- `POST /api/session/skip`
- `GET /api/session/{session_id}/logs`
- `GET /api/admin/config`
- `POST /api/admin/config`
- `POST /api/admin/test-sms`

Admin endpoints require `X-Admin-Pin: 1234` (or the configured PIN).
