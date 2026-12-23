# Lolelink admin staging backend integration plan

## Goal

Make `lolelink-admin-staging` use the live staging backend contract without
changing backend behavior that already exists.

## Baseline

- Admin frontend: `lolelink-admin-staging`.
- Live contract:
  `https://staging.api.zemenservice.com/openapi.json`.
- Live contract size: 278 paths / 364 operations.
- Backend source repository: `kena741/zemen_backend`.
- Existing local admin staging modifications remain untouched.

## Existing backend PRs

Do not create duplicate backend PRs:

- [kena741/zemen_backend#13](https://github.com/kena741/zemen_backend/pull/13)
  - Booking compliance documents.
  - Cycle-reminder list/send.
- [kena741/zemen_backend#14](https://github.com/kena741/zemen_backend/pull/14)
  - Scheduled cycle-reminder runner.

## Priority 0: admin frontend route rewrite

### Fix payout route prefix — implemented

Current frontend:

- `rewriteAdminApiUrl('/api/payout/*')` produces
  `/api/v1/admin/payout/*`.

Live backend:

- Payout APIs are under `/api/v1/admin/finance/*`.

Implemented:

1. Added exact rewrites for:
   - `/api/payout/requests` -> `/api/v1/admin/finance/payouts`
   - `/api/payout/review` ->
     `/api/v1/admin/finance/payouts/review`
   - `/api/payout/complete` ->
     `/api/v1/admin/finance/payouts/complete`
   - `/api/payout/chapa-transfer` ->
     `/api/v1/admin/finance/payouts/chapa-transfer`
   - `/api/payout/chapa-verify-transfer` ->
     `/api/v1/admin/finance/payouts/chapa-verify-transfer`
   - `/api/payout/provider-payment-methods` ->
     `/api/v1/admin/finance/provider-payment-methods`
   - `/api/payout/provider-wallet-analysis` ->
     `/api/v1/admin/finance/provider-wallet-analysis`
   - `/api/payout/export-audit` ->
     `/api/v1/admin/finance/export-audit`
2. Updated `src/lib/__tests__/admin-api-rewrite.test.ts`.
3. Updated `src/lib/__tests__/staging-api-compat.test.ts`.
4. Targeted tests passed: 5 tests.
5. `npx tsc --noEmit` passed.
6. `npm run build` passed.

No backend PR is needed for this item.

## Priority 1: deploy existing backend PRs

### Booking documents

PR #13 already adds:

- `GET /api/v1/admin/bookings/{booking_id}/documents`
- `POST /api/v1/admin/bookings/{booking_id}/documents`
- `DELETE /api/v1/admin/bookings/{booking_id}/documents`

Plan:

1. Merge/deploy PR #13 to staging.
2. Run the staging migration for `booking_document`.
3. Test list/upload/delete with an admin token.
4. Remove the admin UI `API pending` warning after successful staging tests.

### Cycle reminders

PR #13 already adds:

- `GET /api/v1/admin/bookings/cycle-reminders`
- `POST /api/v1/admin/bookings/{booking_id}/cycle-reminders/send`

PR #14 already adds:

- `POST /api/v1/admin/bookings/cycle-reminders/run`

Plan:

1. Merge/deploy PR #13 first.
2. Merge/deploy PR #14 after PR #13.
3. Set `CRON_SECRET` on staging.
4. Run the cron endpoint in dry-run mode.
5. Test manual reminder list/send.
6. Remove the admin UI `API pending` warning after successful staging tests.

## Priority 2: contract verification

1. Add an admin staging contract check against live OpenAPI.
2. Resolve `adminFetch` rewrites before checking literal paths.
3. Fail on frontend literal calls absent from live OpenAPI.
4. Allow explicit dynamic templates and Next.js-only proxy routes.
5. Run the check in CI.

## Test plan

### Unit tests

- Payout rewrite exact paths.
- Payout export-audit rewrite.
- Booking documents request/response handling.
- Cycle reminder list/send request handling.

### Staging E2E

1. Admin logs in.
2. Admin opens booking detail.
3. Admin lists, uploads, and deletes a booking document.
4. Admin opens reminders.
5. Admin lists cycle/payment reminders.
6. Admin sends a reminder.
7. Admin runs the cron endpoint in dry-run mode.
8. Admin loads payout list/review/complete/chapa actions.

## Delivery sequence

1. Fix payout rewrites and tests.
2. Merge/deploy backend PR #13.
3. Merge/deploy backend PR #14.
4. Run admin contract check.
5. Run targeted unit tests.
6. Run staging E2E flows.

## Exit criteria

- No admin literal API call is absent from live staging OpenAPI.
- Payout calls use `/api/v1/admin/finance/*`.
- Booking documents and cycle reminders are available in live staging.
- Existing admin staging local modifications remain untouched.
- Backend PR #13/#14 are merged/deployed or explicitly blocked with a reason.
