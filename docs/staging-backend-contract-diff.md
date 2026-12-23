# Lolelink admin staging backend contract diff

Generated from `lolelink-admin-staging` and the live staging OpenAPI.

## Scope

- Admin frontend: `lolelink-admin-staging`.
- Backend contract:
  `https://staging.api.zemenservice.com/openapi.json`.
- Live contract: 278 paths / 364 operations.
- The live Cloud Run URL returns the same OpenAPI document.
- Existing local modifications in the staging worktree were not overwritten.

## Summary

| Category | Count |
|---|---:|
| Admin frontend routes absent from live backend | 3 route families |
| Admin frontend routes using wrong backend prefix | 0 (fixed) |
| Backend route gaps already covered by open backend PR | 2 route families |
| Backend route gaps requiring a new PR | 0 |

## 1. Admin frontend routes absent from live backend

### Booking compliance documents

Frontend feature:

- `GET /api/v1/admin/bookings/{booking_id}/documents`
- `POST /api/v1/admin/bookings/{booking_id}/documents`
- `DELETE /api/v1/admin/bookings/{booking_id}/documents`

Frontend source:

- [`BookingHistoryDocsPanel.tsx`](../src/components/bookings/BookingHistoryDocsPanel.tsx)
- [`useBookingDetailData.ts`](../src/components/bookings/detail/useBookingDetailData.ts)

Live backend:

- These routes do not exist in live staging OpenAPI.

Backend PR:

- Existing open PR:
  [kena741/zemen_backend#13](https://github.com/kena741/zemen_backend/pull/13)
- PR #13 adds `booking_document` migration and the three admin booking
  document routes.
- No duplicate backend PR is needed.

### Cycle reminders

Frontend feature:

- `GET /api/v1/admin/bookings/cycle-reminders`
- `POST /api/v1/admin/bookings/{booking_id}/cycle-reminders/send`

Frontend source:

- [`CycleRemindersBoard.tsx`](../src/components/bookings/CycleRemindersBoard.tsx)

Live backend:

- These routes do not exist in live staging OpenAPI.

Backend PR:

- Existing open PR:
  [kena741/zemen_backend#13](https://github.com/kena741/zemen_backend/pull/13)
- PR #13 adds the list/send routes.
- Existing open stacked PR:
  [kena741/zemen_backend#14](https://github.com/kena741/zemen_backend/pull/14)
- PR #14 adds the scheduled cron runner.
- No duplicate backend PR is needed.

## 2. Admin frontend payout route prefix — fixed

The admin frontend rewrites `/api/payout/*` to
`/api/v1/admin/payout/*`, but live staging exposes payout APIs under
`/api/v1/admin/finance/*`.

| Frontend call | Current rewrite | Live route |
|---|---|---|
| `/api/payout/requests` | `/api/v1/admin/payout/requests` | `/api/v1/admin/finance/payouts` |
| `/api/payout/review` | `/api/v1/admin/payout/review` | `/api/v1/admin/finance/payouts/review` |
| `/api/payout/complete` | `/api/v1/admin/payout/complete` | `/api/v1/admin/finance/payouts/complete` |
| `/api/payout/chapa-transfer` | `/api/v1/admin/payout/chapa-transfer` | `/api/v1/admin/finance/payouts/chapa-transfer` |
| `/api/payout/chapa-verify-transfer` | `/api/v1/admin/payout/chapa-verify-transfer` | `/api/v1/admin/finance/payouts/chapa-verify-transfer` |
| `/api/payout/provider-payment-methods` | `/api/v1/admin/payout/provider-payment-methods` | `/api/v1/admin/finance/provider-payment-methods` |
| `/api/payout/provider-wallet-analysis` | `/api/v1/admin/payout/provider-wallet-analysis` | `/api/v1/admin/finance/provider-wallet-analysis` |
| `/api/payout/export-audit` | `/api/v1/admin/payout/export-audit` | `/api/v1/admin/finance/export-audit` |

This was an admin frontend integration bug, not a backend missing-route bug.

The rewrite and tests are now updated in the staging worktree:

- Exact payout rewrites point to `/api/v1/admin/finance/*`.
- `admin-api-rewrite.test.ts` covers the live routes.
- `staging-api-compat.test.ts` uses the live export-audit path.
- Targeted tests passed: 5 tests.
- `npx tsc --noEmit` passed.
- `npm run build` passed.

## 3. Existing admin integrations that need no change

The following frontend calls match live staging:

- Admin auth login/refresh/me.
- Admin bookings list/detail/status/payment operations.
- Admin customers/providers/services/roles.
- Admin verify documents.
- Admin storage upload/delete/upload-batch.
- Admin dashboard analytics.
- Admin provider service counts.
- Admin activity logs.
- Admin marketing tracker.
- Admin notifications and push.
- Admin finance chapa-balance.

## 4. Backend-only admin routes not used by current frontend

The live backend has many admin routes with no current frontend static call.
They are excluded unless the admin UI has a corresponding feature:

- Admin role detail mutation.
- Admin storage bucket creation.
- Admin temporary-password send.
- Admin verify-document single-row verify.
- Admin service feature toggle.
- Admin finance payout webhook and provider-payment-method upsert.
- Admin badge-count and analytics routes where the frontend uses another
  summary/count implementation.

## 5. Worktree note

`lolelink-admin-staging` has pre-existing modified files. The contract
analysis and plan files do not modify those files.
