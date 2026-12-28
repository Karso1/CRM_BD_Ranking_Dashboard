# E · From password to full access

[Knowledge tree](../../README.en.md#learn) · [中文](e.zh.md)

**Implementation** [lib/security-account.ts](../../lib/security-account.ts) · **Related tests** [tests/security-account.test.mjs](../../tests/security-account.test.mjs)

- [E1 · What happens on arrival](#e1)
- [E2 · How passwords are verified](#e2)
- [E3 · Why a correct password can still be pending](#e3)
- [E4 · Enrollment and 30-second codes](#e4)
- [E5 · Sessions, cookies and revocation](#e5)

<a name="e1"></a>

## E1 · What happens on arrival

[lib/security-http.ts](../../lib/security-http.ts) · Find `securityAccess` · [中文](e.zh.md#e1)

The Worker calls securityAccess before business handlers. The login path validates origin, form type and size, rate limits requests, normalizes usernames and looks up accounts. The account object returns a stage. HTTP handles redirects and cookies.

**Risk and limits**　The browser Network panel shows traffic at the browser boundary. It cannot establish how a server stores input.

**Check and improve**　Trace a synthetic account and distinguish HTTP status from session stage. Retain necessary metadata and outcomes without logging request bodies.

<a name="e2"></a>

## E2 · How passwords are verified

[lib/security-crypto.ts](../../lib/security-crypto.ts) · Find `passwordMatches` · [中文](e.zh.md#e2)

passwordHash creates a fresh 16-byte salt, derives 32 bytes using scrypt and stores a version, salt and verifier. Login reuses the stored salt and compares fixed-length digests. Account state holds the verifier. Legacy migration can also depend on bootstrap credentials from environment configuration.

**Risk and limits**　The verifier cannot display a password. Bootstrap configuration, temporary-password views and request handling still require protection.

**Check and improve**　Create two records for the same synthetic password. Expect different stored values and successful checks for both. Inventory remaining bootstrap dependencies and plan their retirement.

<a name="e3"></a>

## E3 · Why a correct password can still be pending

[lib/security-account.ts](../../lib/security-account.ts) · Find `afterPassword` · [中文](e.zh.md#e3)

An existing factor leads to challenge. Required but missing enrollment leads to enroll. Otherwise a mandatory password change leads to change. Only full grants ordinary access. MFA success still checks mustChange. Only a full session updates lastLoginAt.

**Risk and limits**　Counting password-accepted audit events as completed logins inflates success rates. A redirect may lead to another challenge.

**Check and improve**　Trace a new administrator, an enrolled administrator and a BD on a temporary password. Assert that each intermediate stage is denied business data.

<a name="e4"></a>

## E4 · Enrollment and 30-second codes

[lib/security-crypto.ts](../../lib/security-crypto.ts) · Find `totpCounter` · [中文](e.zh.md#e4)

Enrollment creates a 20-byte seed and binds pending setup to the current session for ten minutes. The authenticator and service compute six-digit TOTP codes from the same seed and time step. The server allows one adjacent step in either direction and requires a counter above lastCounter. AES-256-GCM protects the seed with the username as associated data.

**Risk and limits**　Verification needs recoverable seed material. The enrollment QR is sensitive too. Reusing an accepted time step is rejected.

**Check and improve**　Use a fixed test clock to check first acceptance, replay rejection and expired enrollment. Evaluate passkeys alongside a controlled recovery path.

<a name="e5"></a>

## E5 · Sessions, cookies and revocation

[lib/security-account.ts](../../lib/security-account.ts) · Find `issue` · [中文](e.zh.md#e5)

Stage transitions issue random tokens. Server records hold the digest, stage and expiry. Intermediate sessions last 15 minutes, full administrators eight hours and full BDs seven days. Cookies use Secure, HttpOnly and SameSite=Strict. Protected forms also check session-bound CSRF values.

**Risk and limits**　A previously rendered page can outlive authorization. Clearing one browser cookie does not revoke another device.

**Check and improve**　Repeat a read with an old session after a permission change. Expect denial. Keep regression cases for multi-device logout and disabled accounts.

## Diagram · when login succeeds

Each box is a server-side stage. Failed, expired or revoked sessions cannot proceed. Trace login, verify, confirmMfa and changePassword in that order.

```mermaid
flowchart TD
  P[Password accepted] --> A{Factor enrolled?}
  A -->|Yes| B[challenge]
  A -->|No| C{Factor required?}
  C -->|Yes| D[enroll]
  C -->|No| F{Must change password?}
  B -->|Verified| F
  D -->|Confirmed| F
  F -->|Yes| G[change]
  G -->|Changed| H[full]
  F -->|No| H
```

---

[Knowledge tree](../../README.en.md#learn) · [D · Lifecycle, profiles and decisions](d.en.md) · [F · Permissions, audit and onboarding](f.en.md)
