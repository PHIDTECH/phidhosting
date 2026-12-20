import crypto from "crypto";

/**
 * AES-256-GCM authenticated encryption for secrets stored in the database
 * (registrar API credentials, etc.). The key never enters the DB:
 * it comes from APP_ENCRYPTION_KEY (preferred) or AUTH_SECRET.
 */
function getKey(): Buffer {
  const raw = process.env.APP_ENCRYPTION_KEY || process.env.AUTH_SECRET || "";
  if (!raw) throw new Error("APP_ENCRYPTION_KEY or AUTH_SECRET must be set to store secrets");
  return crypto.createHash("sha256").update(raw).digest();
}

export function encryptSecret(plaintext: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", getKey(), iv);
  const enc = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return `v1:${iv.toString("base64")}:${cipher.getAuthTag().toString("base64")}:${enc.toString("base64")}`;
}

export function decryptSecret(stored: string): string {
  const [ver, ivB64, tagB64, dataB64] = stored.split(":");
  if (ver !== "v1" || !ivB64 || !tagB64 || !dataB64) throw new Error("Malformed secret");
  const decipher = crypto.createDecipheriv("aes-256-gcm", getKey(), Buffer.from(ivB64, "base64"));
  decipher.setAuthTag(Buffer.from(tagB64, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(dataB64, "base64")), decipher.final()]).toString("utf8");
}

/** `JdIS8QYFMZpVKupJtdc3` → `JdI…dc3` — safe for admin display. */
export function maskSecret(value: string): string {
  if (value.length <= 8) return "••••••••";
  return `${value.slice(0, 3)}…${value.slice(-3)}`;
}
