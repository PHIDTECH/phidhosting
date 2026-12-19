# PHIDHOSTING — Security Audit & Hardening Report

Date: 2026-12-19 · Scope: full codebase review + staged remediation
Stack: Next.js 16 (App Router) · Prisma (SQLite dev / MySQL prod) · NextAuth v5 (JWT) · Selcom · WHM/cPanel · Mailcow · Beem SMS

---

## 1. Findings & status

| ID | Severity | Issue | Status |
|----|----------|-------|--------|
| C1 | Critical | Selcom callback trusted unauthenticated request body — anyone could mark an invoice PAID and trigger provisioning | **Fixed** — callback now requires `?secret=` match (when `SELCOM_WEBHOOK_SECRET` set) AND verifies `payment_status` server-side via `checkout/order-status`; credited amount taken from the stored Payment record, never the body |
| C2 | Critical | `/api/payments/dev-pay` let any logged-in user mark their own invoice PAID when `SELCOM_API_KEY` unset | **Fixed** — hard-disabled under `NODE_ENV=production` as well |
| H1 | High | No rate limiting anywhere | **Fixed** — `src/lib/rate-limit.ts` (fixed-window, per-IP/per-account/per-user buckets) applied to login, register, forgot/reset-password, password change, orders, checkout, domain check, ticket creation |
| H2 | High | No security headers | **Fixed** — CSP, HSTS, X-Frame-Options, nosniff, Referrer-Policy, Permissions-Policy in `next.config.ts` (`'unsafe-eval'` only in dev) |
| H3 | High | bcryptjs password hashing | **Fixed** — Argon2id (m=19 MiB, t=2, p=1) via `src/lib/password.ts`; legacy bcrypt hashes still verify and are transparently re-hashed to Argon2id on next successful login |
| H4 | High | Password reset tokens stored in plaintext | **Fixed** — only SHA-256 hash persisted (`hashToken`) |
| H5 | High | Live reset links written to server logs | **Fixed** — `console.log` removed |
| H6 | High | `images.remotePatterns: "**"` — SSRF/abuse vector via `/_next/image` | **Fixed** — emptied (no remote images are used) |
| H7 | High | Vulnerable dependencies | **Fixed (partial)** — cross-spawn (critical) & sharp→0.35.6 fixed; zod 3.x and nodemailer remain (see §4) |
| M1 | Medium | No session revocation on password change | **Fixed** — `User.passwordChangedAt`; the session callback rejects JWTs issued before it (and for SUSPENDED/BANNED users); adapter sessions deleted on reset/change |
| M2 | Medium | No auth audit events | **Fixed** — `auth.login.success/failed/blocked`, `auth.password_reset.requested/completed`, `auth.password.changed`, `payment.verified` written to `audit_logs` with IP/UA |
| M3 | Medium | Unsanitized `dangerouslySetInnerHTML` on legal pages | **Fixed** — `sanitize-html` whitelist (`src/lib/sanitize.ts`) |
| M4 | Medium | 2FA fields present but unimplemented | **Open** — schema supports `twoFactorEnabled`/`twoFactorSecret`; implementation deferred (needs TOTP enrollment UI) |
| M5 | Medium | `NEXTAUTH_URL` referenced but env defines `AUTH_URL` | **Fixed** — `AUTH_URL` preferred everywhere |
| M6 | Medium | `StaffPermission` rows never enforced | **Open** — role checks enforced; per-permission enforcement still needed |
| M7 | Medium | No login lockout | **Fixed** — 5 failures per email → locked for 15 min; +30 req/IP window |
| L1 | Low | Email verification not enforced at login | **Open** — would lock out existing users; needs verification-email flow first |
| L3 | Low | Register reveals email/phone existence | **Open** — deliberate UX choice; throttled now |
| L4 | Low | No timeouts on outbound API calls | **Fixed** — `AbortSignal.timeout` (15–20 s) on WHM, Mailcow, Selcom |

## 2. Changes made

**New files**
- `src/lib/password.ts` — Argon2id hash/verify, legacy-bcrypt verify, rehash detection, token hashing
- `src/lib/rate-limit.ts` — in-memory rate limiter, failure counters, client-IP extraction
- `src/lib/sanitize.ts` — HTML whitelist for CMS pages
- `scripts/backup-db.sh` — encrypted mysqldump backup with integrity check + retention
- `SECURITY.md` — this report

**Modified**
- `src/lib/auth.ts` — argon2 migration, login throttle/lockout, auth audit events, session revocation via `passwordChangedAt`/status
- `src/app/api/payments/selcom/callback/route.ts` — server-side order-status verification + webhook secret + audit
- `src/app/api/payments/selcom/checkout/route.ts` — `AUTH_URL`, signed webhook URL
- `src/app/api/payments/dev-pay/route.ts` — production disabled
- `src/app/api/auth/{register,forgot-password,reset-password}/route.ts` — argon2, hashed tokens, rate limits, audit, no token logging
- `src/app/api/dashboard/profile/password/route.ts` — argon2, `passwordChangedAt`, session cleanup, throttle, audit
- `src/app/api/admin/staff/route.ts` — argon2
- `src/app/api/{orders,domains/check,support/tickets}` — rate limits
- `next.config.ts` — security headers, empty remotePatterns, poweredByHeader off, argon2 externals
- `src/app/(public)/[legal]/page.tsx` — sanitized render
- `src/components/ui/input.tsx` — `prefix` prop type conflict fix
- `src/app/{(auth)/login,(auth)/reset-password,(auth)/verify-email,(public)/domains,(public)/hosting}/page.tsx` — Suspense boundaries (build was already broken on these)
- `prisma/schema.prisma` — `User.passwordChangedAt`; WHM-integration models (`WhmServerConfig`, `WhmPackageMapping`, `AutomationSetting`, `ServerMonitorRecord`, `WhmApiLog`)
- `.env.example` — `SELCOM_WEBHOOK_SECRET`, `SELCOM_ALLOW_UNVERIFIED_CALLBACK`
- `package.json` — +argon2, +sanitize-html, sharp ^0.35.6

## 3. New environment variables

| Var | Purpose |
|---|---|
| `SELCOM_WEBHOOK_SECRET` | Shared secret required on callback URL (`openssl rand -hex 32`) |
| `SELCOM_ALLOW_UNVERIFIED_CALLBACK` | Dev-only bypass when Selcom creds absent — **never set in prod** |

No new env vars are required for the app to run; without `SELCOM_WEBHOOK_SECRET` the callback still verifies via order-status, but setting it adds a second layer — set it in production.

## 4. Remaining risks

- **zod 3.25.76** — GHSA-mrhx-c7xc-m3w5 (memory exhaustion on oversized collections). v4 is breaking (`error.errors`→`issues`, resolvers compat). Mitigate by upgrading zod+@hookform/resolvers together, or cap request bodies at the edge.
- **nodemailer 8.0.11** — advisories apply mostly to the unused Email provider & crafted-address parsing; upgrade once next-auth's peer range allows ^10, or remove the direct dep (nothing imports it).
- **eslint chain** (glob/minimatch via eslint-config-next 14) — dev-only; upgrade `eslint-config-next` to match Next 16.
- **M4 MFA** — implement TOTP for admin roles before exposing admin panel broadly.
- **M6 staff permissions** — wire `StaffPermission` checks into API routes; today only coarse roles are enforced.
- **In-memory rate limiter** — resets on restart; use Redis when running multiple instances.
- **Server hardening** (SSH, firewall, DB exposure, backup off-site copy, pm2 startup) — requires host access; `pm2 resurrect` + `pm2 startup systemd` still pending on 153.79.248.94.

## 5. Deployment & rollback

Deploy: `git pull && npm ci && npx prisma db push && npm run build && pm2 restart phidhosting && pm2 save`.
Rollback: `git checkout <previous-commit> && npm ci && npx prisma db push && npm run build && pm2 restart phidhosting`.
DB change is additive only (`passwordChangedAt` nullable, new tables unused by old code) — rollback is safe.

## 6. Ongoing maintenance

- `npm audit` in CI; review advisories monthly.
- Quarterly: rotate `SELCOM_*`, WHM/Mailcow tokens, `AUTH_SECRET`.
- Review `audit_logs` for `auth.login.failed` spikes; alert on `payment.verified` mismatches.
- Test `scripts/backup-db.sh` restore quarterly.
