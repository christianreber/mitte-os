# Passkeys

[Architecture](../README.md) · [Operations](staging.md) · [Account recovery](../apps/staging/return-path.mjs)

A passkey can replace both password and authenticator code at sign-in because the service requires device verification by biometrics or screen lock as well as key possession. Domain binding protects against lookalike login pages. Password and authenticator remain available as a fallback. Supabase verifies those credentials and MITTE OS issues sessions for both paths.

## Manage passkeys

- In [Sicherheit](https://mitte.de/os/konto/sicherheit) choose **Passkey hinzufügen**, confirm with password and app code or an existing passkey, then choose **Passkey jetzt einrichten**. Confirm in the password manager and wait for the entry named after the browser and OS. Each account can have ten passkeys.
- Sign in through the email field's passkey suggestion or **Mit Passkey anmelden**. No email, password or app code is needed.
- The verification form pairs the fixed login address with the current password. The authenticator field is marked as a one-time code and excluded from 1Password saving. See [adding a passkey to a login](https://support.1password.com/save-use-passkeys/) and [extension settings](https://support.1password.com/save-fill-passwords/).
- Removal requires **Entfernen** and **Jetzt entfernen**. It invalidates the key immediately. Delete the remaining copy in the password manager. Adding or removing requires fresh verification in the same browser within five minutes. Renaming does not. Registration and removal generate an audit entry and email.

Synced passkeys ease device changes but also depend on the security of the associated cloud or password manager account. Someone with the device and its unlock code may access MITTE. The service relies on the authenticator's user verification and does not require manufacturer attestation.

## Lost devices and credentials

| Situation | Recovery |
| --- | --- |
| New device | Use a synced passkey or sign in with password and app code, add the new key and remove the old one. |
| Lost device, authenticator available | Sign in with password and app code, remove the lost key and end its session under **Angemeldete Geräte**. Removing a key alone leaves sessions active. |
| Password also lost | Use **Passwort vergessen?**, confirm the email code, reset the password and sign in with the new password and app code. |
| Authenticator lost, passkey available | Sign in by passkey. Under **Kontozugang → App wechseln** confirm password and passkey. If the password is missing too, first use the passkey to generate and store recovery codes. |
| Last device with both factors lost | After the password step choose **Kein Zugriff auf die App?** and use a recovery code or request independent review. |

**Password changes invalidate sessions and passkeys.** Account blocking also removes passkeys. Warn users when requesting the reset email and again before changing the password, since losing the authenticator can remove the last sign-in path. An email code alone can neither open a session nor register a key.

## Replace an authenticator

The [recovery service](../apps/staging/return-path.mjs) follows [OWASP](https://cheatsheetseries.owasp.org/cheatsheets/Multifactor_Authentication_Cheat_Sheet.html#resetting-mfa) and [NIST](https://pages.nist.gov/800-63-4/sp800-63b.html#recovery).

1. After fresh verification, generate eight single-use recovery codes and store them separately from the phone. The service stores only verification values. A new set invalidates the previous one.
2. **Planned switch.** Confirm the password and old app code. The old app remains active until the new app supplies a valid code. Cancellation is safe until then.
3. **Lost app.** Signed-in members can confirm password and passkey. Alternatively use **Kein Zugriff auf die App?** after password entry and supply a recovery or approval code. The service blocks normal password sign-in and ends sessions before changing factors in [Supabase](https://supabase.com/docs/reference/javascript/auth-mfa-enroll). It may remove the old app immediately. An interrupted attempt requires fresh proof.
4. **No code.** After password verification request admin help. Email directs reviewers to **Sicherheit**. Verify identity through an independently known channel and deny if uncertain. No self-approval. A member needs another administrator, an administrator needs two distinct other administrators. Without enough reviewers the path stays closed. Arrange independent reviewers and backup codes in advance.
5. Reviewers must reauthenticate. Requests expire after 24 hours. Final approval sends a single-use 15-minute code only to the existing email address. Administrators never see it. Direct messages cannot grant access.
6. Confirm the new code and sign in again. Old sessions and recovery codes become invalid. Recovery or approval codes also invalidate passkeys. Confirming the old app or a passkey preserves passkeys. Generate fresh recovery codes. Logs record events and participants without codes. Check signed-in devices separately.

## Server checks

[passkeys.mjs](../apps/staging/passkeys.mjs) uses [SimpleWebAuthn](https://simplewebauthn.dev/docs/packages/server). Each login or registration uses a new random challenge for one browser and one attempt within five minutes. Consume it before verification. Pending management challenges and management confirmation survive service restart in the session for up to five minutes. Login credentials stay outside the session.

Check exact origin and relying party domain, signature, user verification, counter, account ownership and active status. Responses cannot cross between `mitte.de` and `staging.mitte.de`. Accepted algorithms are ES256, EdDSA and RS256. Confirmation uses password sign-in rate limits. `mitte.passkey` holds the public key, ID, counter, name, timestamps and device metadata. The server receives neither biometric data nor private keys.

<a id="veröffentlichen"></a>

## Deployment and rollback

1. Update both domain proxies to forward their own challenge cookie separately from the password second-factor cookie.
2. Before either service starts, obtain [shared database approval](approval.md) and verify backup and recovery. The following additive session fields require no new grants. Apply once to the shared database.

```sql
ALTER TABLE mitte.sitzung
  ADD COLUMN IF NOT EXISTS passkey_bis timestamptz,
  ADD COLUMN IF NOT EXISTS passkey_abfrage jsonb;
```

3. For initial setup add `mitte.passkey` and `mitte.rueckweg` from [schema.sql](../apps/staging/schema.sql), then apply grants and policy from [access-rights.sql](../apps/staging/access-rights.sql). Missing tables prevent startup.
4. Update both services under the [release process](../CONTRIBUTING.md#release-process). Staging allows passkey sign-in. Registration, renaming and removal are restricted to production. Both environments use real accounts.
5. Reconcile confirmed factors and revoked keys with the authentication provider before rollback. While replacement is pending, prevent older services without lock checks from accepting sign-ins.

[Backups](data-backup.md) omit passkeys, recovery codes and approvals. Restored accounts stay locked until confirmed factors are reconciled with Supabase. Members must recreate passkeys and codes.

## Test coverage

[Chrome tests](../tests/passkey.mjs) use a virtual authenticator. [Service tests](../tests/passkey.staging.mjs) and [recovery tests](../tests/return-path.staging.mjs) simulate Supabase and mail, covering registration, login, rename, removal, replacement, loss, blocking, expired or replayed responses, concurrent redemption, cancellation, denial and role checks. SQLite preview has local password sign-in only.

Separately verify physical devices, Face ID, Touch ID, Android, Windows Hello, hardware keys, Safari, Firefox, password-manager sync, Cloudflare routing and real Supabase integration in an approved environment.
