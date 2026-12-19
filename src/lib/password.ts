/**
 * Password hashing — Argon2id (OWASP recommended).
 *
 * Backwards compatible: existing bcrypt hashes ($2a$/$2b$) still verify,
 * and callers should re-hash on successful login (see verifyPassword).
 */
import argon2 from "argon2";
import bcrypt from "bcryptjs";
import crypto from "crypto";

export async function hashPassword(plain: string): Promise<string> {
  return argon2.hash(plain, {
    type: argon2.argon2id,
    memoryCost: 19456,   // 19 MiB — OWASP recommended minimum
    timeCost: 2,
    parallelism: 1,
  });
}

/** Verify a password against either an argon2id or a legacy bcrypt hash. */
export async function verifyPassword(hash: string, plain: string): Promise<boolean> {
  try {
    if (hash.startsWith("$argon2")) {
      return await argon2.verify(hash, plain);
    }
    if (hash.startsWith("$2a$") || hash.startsWith("$2b$") || hash.startsWith("$2y$")) {
      return await bcrypt.compare(plain, hash);
    }
    return false;
  } catch {
    return false;
  }
}

/** True when the stored hash should be upgraded (legacy bcrypt). */
export function needsRehash(hash: string): boolean {
  return !hash.startsWith("$argon2");
}

/** Hash a single-use token (password reset, email verification) for at-rest storage. */
export function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export function generateSecurePassword(): string {
  return crypto.randomBytes(9).toString("base64url") + "A1!";
}
