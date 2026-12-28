# F · Permissions, audit and onboarding

[Knowledge tree](../../README.en.md#learn) · [中文](f.zh.md)

**Implementation** [worker.ts](../../worker.ts) · **Related tests** [tests/security-runtime.test.mjs](../../tests/security-runtime.test.mjs)

- [F1 · Roles, platforms and data scope](#f1)
- [F2 · Why lifecycle needs its own grant](#f2)
- [F3 · Where login IPs are stored](#f3)
- [F4 · Team reset versus primary recovery](#f4)
- [F5 · From a Lark workbook to client details](#f5)

<a name="f1"></a>

## F1 · Roles, platforms and data scope

[lib/bd-scope.ts](../../lib/bd-scope.ts) · Find `sliceDashboard` · [中文](f.zh.md#f1)

Platform access limits UPB, UPW or both. A BD is scoped by owner. An administrator needs the correct scope for in-house data. Filter details, targets, profiles and aggregates consistently. The primary account administers grants.

**Risk and limits**　Hiding rows alone can still reveal other teams through totals, charts or exports.

**Check and improve**　Compare one-BD, all-BD excluding in-house and full-admin responses on a synthetic snapshot. Recompute totals from the visible rows for each.

<a name="f2"></a>

## F2 · Why lifecycle needs its own grant

[worker.ts](../../worker.ts) · Find `canLifecycle` · [中文](f.zh.md#f2)

Lifecycle requires matching environments, a signed-in identity, wallet access and either primary status or an explicit grant. The segment endpoint also checks export permission, group, batch and demo rows. Profile data comes from a local file.

**Risk and limits**　Wallet-wide aggregates are independent of BD performance scope. Sharing the private file bypasses web controls.

**Check and improve**　Test UPB-only, wallet without grant, granted without export and primary roles. Scope private files before delegating access.

<a name="f3"></a>

## F3 · Where login IPs are stored

[lib/security-objects.ts](../../lib/security-objects.ts) · Find `appendLogin` · [中文](f.zh.md#f3)

HTTP validates the connecting IP supplied by Cloudflare. Each account writes time, outcome and optional IP to its own SQLite login_history. A state change and corresponding event can share a transaction. The latest 200 rows per account are available to a fully authenticated primary user.

**Risk and limits**　A VPN or office gateway can share an IP. Older entries can lack IPs. Early rate limits and unknown accounts need not generate account history.

**Check and improve**　Check ordering and retention with synthetic successes, failures and missing IPs. Separate requests, attempts and completed sessions when designing alerts.

<a name="f4"></a>

## F4 · Team reset versus primary recovery

[lib/security-account.ts](../../lib/security-account.ts) · Find `recoverPrimaryFromDevice` · [中文](f.zh.md#f4)

Team resets require management rights and confirmation. New temporary passwords are random, require a first-use change and have no fixed 24-hour expiry. MFA reset removes enrollment. Both revoke sessions. Primary recovery separately checks environment, device signature, a two-minute request window and a nonce. The recovery password lasts one hour.

**Risk and limits**　Unclaimed credentials and recovery keys need controlled handling. Older issued credentials may retain a prior expiry.

**Check and improve**　Review unused accounts. Exercise re-enrollment and password change in isolated staging without production keys.

<a name="f5"></a>

## F5 · From a Lark workbook to client details

[tools/api-client-update/update.mjs](../../tools/api-client-update/update.mjs) · Find `CLIENT_KEY` · [中文](f.zh.md#f5)

The local updater validates request number, status and legal entity, merges by Request No. and keeps earlier applications missing from the new workbook. It backs up, writes and reads back the target environment. The Worker applies feature and owner scope.

**Risk and limits**　Submission age cannot determine time spent at a specific approval step without transition events.

**Check and improve**　Update one request twice and keep a second older request. Add stable client IDs, transition events, comment cursors and one-to-many agency links.

## Least-privilege acceptance matrix

Use synthetic staging accounts. Lifecycle refers to aggregate access. Control access to local files separately.

| Fixture | UPW performance | Lifecycle | Login history |
|---|---|---|---|
| UPB only, lifecycle granted | Denied | Denied | Denied |
| Wallet BD, no lifecycle | Own | Denied | Denied |
| Wallet BD with lifecycle | Own | All aggregates | Denied |
| Primary | All | All aggregates | Allowed |

---

[Knowledge tree](../../README.en.md#learn) · [E · From password to full access](e.en.md) · [G · From request to visualization](g.en.md)
