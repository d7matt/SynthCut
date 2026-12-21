import crypto from "node:crypto";

export const ADMIN_SESSION_COOKIE = "synthcut_admin_session";

function signPayload(payloadB64: string, secret: string): string {
  return crypto.createHmac("sha256", secret).update(payloadB64).digest("base64url");
}

export function createAdminSessionCookieValue(ttlSeconds = 60 * 60 * 12): string {
  const secret = process.env.SYNTHCUT_ADMIN_COOKIE_SECRET;
  if (!secret) {
    throw new Error("SYNTHCUT_ADMIN_COOKIE_SECRET is not configured");
  }

  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const payloadB64 = Buffer.from(JSON.stringify({ role: "admin", exp })).toString("base64url");
  const sig = signPayload(payloadB64, secret);
  return `${payloadB64}.${sig}`;
}

export function verifyAdminSessionCookie(cookieValue: string | undefined): boolean {
  const secret = process.env.SYNTHCUT_ADMIN_COOKIE_SECRET;
  if (!secret || !cookieValue) return false;

  const dotIdx = cookieValue.indexOf(".");
  if (dotIdx <= 0) return false;

  const payloadB64 = cookieValue.slice(0, dotIdx);
  const sig = cookieValue.slice(dotIdx + 1);
  const expectedSig = signPayload(payloadB64, secret);

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return false;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return false;

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8")) as {
      role?: string;
      exp?: number;
    };
    if (parsed.role !== "admin" || typeof parsed.exp !== "number") return false;
    return parsed.exp > Math.floor(Date.now() / 1000);
  } catch {
    return false;
  }
}
