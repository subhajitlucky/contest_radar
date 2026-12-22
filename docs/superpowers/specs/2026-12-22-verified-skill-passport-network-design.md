# Verified Skill Passport Network — Design

## Intent and why

Mastery Gym and Radar Arena produce signed practice and competition receipts, but today those receipts are ephemeral JSON blobs. Recruiters, coaches, colleges, and clubs have no stable URL to check, no way to request a scoped share from a candidate, and no way to confirm revocation or expiry. The Verified Skill Passport Network closes that loop with published verifiable credentials, public verification pages and badges, verifier-initiated selective-disclosure requests, and scoped agent sharing.

## Goals

- Publish immutable Ed25519-signed credentials from owned activity:
  - `skill` — unified skill graph (linked handle required; expires after 90 days).
  - `daily_radar` — completed Mastery Gym Daily Radar day.
  - `arena_result` — ended, non-cancelled Radar Arena contest the user joined.
  - `integrity_attestation` — active attestation; revoking it revokes its published copies.
- Public verification:
  - `/verify/[id]` page with subject summary, live status, proof, badge snippet, and signed JSON.
  - `GET /api/verify/[id]` JSON result and `GET /api/verify/[id]/badge` SVG badge.
  - Live status: valid, revoked, expired, invalid, or not found. No email or internal user id is exposed.
- Verifier-initiated requests:
  - Signed-in verifier creates a request with verifier name/type, note, requested passport fields, and 1–90 day expiry.
  - Raw request token is shown once; only its SHA-256 hash is stored.
  - Candidate opens `/verify/request/[token]`, signs in, selects a subset of requested fields, and creates a signed selective-disclosure passport share linked to the request.
  - Verifier sees request and response metadata and can revoke the request, which also revokes linked response shares.
- Selective disclosure and scoped agent sharing:
  - Passport fields add `credentials`; published credential summaries are included only when that field is disclosed.
  - New agent scope `passport:share` unlocks MCP tools `share_passport` and `revoke_passport_share`; `my_credentials` uses `profile:read`.
- Profiles gain a published-credentials panel with eligible Gym/Arena/Integrity sources, publish revoke actions, and public verify links.

## Non-goals

- No payments, paid verification, institutional SSO, or third-party background checks.
- No editing signed credential payloads; re-publishing after revocation or expiry issues a new credential id while preserving the old row for verification history.
- No public candidate directory or search; sharing is consent-driven through links and requests.
- No new signer/key rotation infrastructure; Ed25519 signing uses the existing `SIGNING_PRIVATE_KEY` and published key.

## Data model

New migration (additive, after `arena-code-judge`):

- `verifiable_credentials`: id UUID PK, user_id FK CASCADE, credential_type (`skill|arena_result|daily_radar|integrity_attestation`), source_key, title, credential JSONB, signature, key_id, public_key, issued_at, expires_at, revoked_at. Indexed by user/type. Publishing is idempotent while an active credential for the same source exists; otherwise a new UUID row is inserted so signed IDs stay immutable.
- `passport_verification_requests`: id UUID PK, verifier_user_id FK, token_hash UNIQUE, verifier_name, verifier_type, note, requested_fields TEXT[], expires_at, revoked_at, created_at.
- `passport_shares.request_id` FK to verification requests (ON DELETE SET NULL).
- RLS enabled and API-role grants revoked on both new tables and all sequences.

## API and UI

- `GET/POST/DELETE /api/user/credentials`: signed-in user lists published credentials plus eligible sources, publishes an eligible `{credentialType, sourceKey}` (server re-builds from authoritative data), or revokes a credential.
- `GET /api/verify/[id]` and `/verify/[id]/badge`: public verification JSON and SVG badge; rate limited and no-store.
- `GET/POST/DELETE /api/passport/requests`: verifier lists, creates, or revokes requests (revocation also revokes linked shares).
- `POST /api/passport/requests/respond`: candidate creates a selective-disclosure share for an active request using only requested fields.
- Pages: `/verify` hub (lookup, stats, verifier request builder/list), `/verify/[id]` public credential page, `/verify/request/[token]` candidate response page. Profile adds a Published Credentials panel; Gym/Arena receipt panels and integrity attestations gain a publish action.
- Passport shares expose optional verifier context (name/type/note/fields) without verifier email. Existing hash-only share token storage and expiry/revocation semantics remain.

## Security and privacy

- Server regenerates all credential payloads; clients only name type/source. Hidden tests/answers are never included.
- Verifier requests validate field subsets, expiry, revocation, self-response rejection, origin, auth, and IP/user rate limits.
- Public verification never returns user_id or email; only the hashed subject already inside the signed credential.
- Agent scope `passport:share` is required for `share_passport` and `revoke_passport_share`; `my_credentials` requires `profile:read`. Agent action audit logs record calls.
- Revoking an integrity attestation revokes its published integrity credentials.

## Verification

- Unit tests for validation, field subset, token hashing, status/badge rendering, credential expiry rules, passport credential disclosure, and pure receipt builders.
- E2E covers publishing all four credential types, public API/page/badge, revocation/expiry, verifier request flow, response restrictions, request revocation cascading to shares, passport + agent MCP scoped sharing, profile UI, and 360px overflow.
- Apply migration via production workflow before deploy; smoke test `/verify` and public credential lookup.
