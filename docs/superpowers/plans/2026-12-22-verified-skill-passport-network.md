# Verified Skill Passport Network — Implementation Plan

**Goal:** Ship the Verified Skill Passport Network as an integrated slice: persistent signed credentials, public verification pages/badges, verifier-initiated selective-disclosure requests, profile publishing, and scoped agent sharing.

**Spec:** `docs/superpowers/specs/2026-12-22-verified-skill-passport-network-design.md`

## Tasks

1. **Pure rules and receipt builders**
   - Extend `lib/passportNetwork.ts`: credential types, status, token hashing, field subset checks, badge SVG, expiry rules, credential labels.
   - Create `lib/passportCredentials.ts` with pure Daily Radar and Arena result receipt builders; reuse in existing receipt routes.

2. **Migration and stores**
   - Finalize migration (token hashes, indexes, lifecycle columns, RLS/revokes).
   - Create `lib/passportNetworkStore.ts`: publish/list/revoke/read credentials, eligible sources, verifier requests create/list/revoke, request lookup and response, network stats, revocation cascade helpers.
   - Update `lib/passport.ts`: credential summaries, request-linked shares, verifier context on shared passport reads.
   - Update integrity revocation to revoke published integrity credentials.

3. **API routes**
   - `GET/POST/DELETE /api/user/credentials`
   - `GET /api/verify/[id]` and `GET /api/verify/[id]/badge`
   - `GET/POST/DELETE /api/passport/requests`
   - `POST /api/passport/requests/respond`
   - Export new tables in `/api/user/export`.

4. **UI**
   - `/verify` hub with lookup, network stats, verifier request builder/list.
   - `/verify/[id]` public credential proof page.
   - `/verify/request/[token]` candidate responder.
   - Profile `PublishedCredentialsPanel`; add `credentials` field to passport panel.
   - Publish buttons on Gym/Arena receipts and Integrity attestations.
   - Nav/footer/command palette/guide/docs updates.

5. **Agent sharing**
   - Add `passport:share` scope; MCP tools `my_credentials`, `share_passport`, `revoke_passport_share`; update agent token UI and tests.

6. **Tests and rollout**
   - Unit tests: `lib/passportNetwork.test.ts`, extend passport tests, MCP/agent tests if needed.
   - E2E: `e2e/passport-network.spec.ts` (publish all types, public verify/badge, verifier flow, revoke/expiry, agent share, UI, 360px).
   - Run lint, tsc, vitest, build, full Playwright E2E.
   - Apply production migration workflow, push to `main`, wait Vercel Ready, smoke test, update README/docs counts.
