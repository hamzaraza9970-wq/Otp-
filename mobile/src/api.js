const configuredUrl = process.env.EXPO_PUBLIC_API_URL?.trim();

export const API_URL =
  configuredUrl?.replace(/\/$/, "") ||
  "https://otp-nu-plum.vercel.app";

async function request(path, { method = "GET", body, adminPin } = {}) {
  const headers = { Accept: "application/json", "Content-Type": "application/json" };
  if (adminPin) headers["X-Admin-Pin"] = adminPin;

  const response = await fetch(`${API_URL}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  let data;
  try {
    data = await response.json();
  } catch {
    data = { detail: "The server returned no valid response" };
  }

  if (!response.ok) {
    throw new Error(data.detail || "Request failed");
  }
  return data;
}

export const api = {
  startSession: (phone) =>
    request("/api/session/start", { method: "POST", body: { phone } }),
  verifyOtp: (sessionId, code) =>
    request("/api/otp/verify", {
      method: "POST",
      body: { session_id: sessionId, code },
    }),
  resendOtp: (sessionId) =>
    request("/api/otp/resend", {
      method: "POST",
      body: { session_id: sessionId },
    }),
  skipSession: (sessionId) =>
    request("/api/session/skip", {
      method: "POST",
      body: { session_id: sessionId },
    }),
  getLogs: (sessionId) => request(`/api/session/${sessionId}/logs`),
  getAdminConfig: (pin) =>
    request("/api/admin/config", { adminPin: pin }),
  updateAdminConfig: (pin, body) =>
    request("/api/admin/config", { method: "POST", body, adminPin: pin }),
  testSms: (pin, phone) =>
    request("/api/admin/test-sms", {
      method: "POST",
      body: { phone },
      adminPin: pin,
    }),
};
