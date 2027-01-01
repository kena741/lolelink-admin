# Lolelink admin staging backend contract diff

Checked on 25 Dec 2026 and again on 29 Dec 2026 against the live staging
OpenAPI.

## Scope

- Admin frontend: `lolelink-admin-staging`.
- Backend contract:
  `https://staging.api.zemenservice.com/openapi.json` (288 paths / 377
  operations on 29 Dec 2026; it had 276 paths on 25 Dec).
- Admin subset contract: `admin-apis.json` in the `lolelink-admin` repo
  (126 paths / 181 operations). Live staging has 132 `/api/v1/admin` paths.
  Every path and method in the subset exists on staging.
- Method: every backend call in `src/` (`adminFetch`, `apiFetch`, RTK
  `url:`) was rewritten with `rewriteAdminApiUrl` and matched to the
  contract by path and method. This is a static check. Payload and
  response shapes were not checked.
- Existing local modifications in the staging worktree were not
  overwritten.

## Re-check, 1 Jan 2027

- `GET/POST/DELETE /api/v1/admin/bookings/{booking_id}/documents` now exist on
  live staging. The stale "API pending" badge is removed from
  `BookingHistoryDocsPanel.tsx`.
- No `cycle-reminders` path is in the live spec yet. `CycleRemindersBoard.tsx`
  now shows a short "not available yet" note instead of a raw API error.
- Job-request lists no longer render Service or Bids columns when the API
  returns no data, and Payment reads the staging `isPaid` field.
- Edit service keeps the staging `categoryId`, `subCategoryId`,
  `categoryName` and `subCategoryName` fields, so the Category and Subcategory
  selects show the current values.

## Summary

| Category | Count |
|---|---:|
| Admin frontend route families absent from live backend | 2 |
| Admin frontend calls with no caller-matched route | 5 |
| Admin frontend routes using wrong backend prefix | 0 (fixed) |
| Backend route gaps already covered by open backend PR | 2 route families |
| Backend route gaps requiring a new PR | 0 |
| Admin operations with a frontend caller | 156 / 181 |
| Admin operations with no frontend caller | 25 (see section 4) |

## 1. Admin frontend routes absent from live backend

All other frontend calls exist on staging, point to a local Next.js route
(`/api/pay/chapa`), or are handled in code (`/api/admin/hire-links`, see
`src/lib/hire-links.ts`).

### 1.1 Booking compliance documents

| Method | Route |
|---|---|
| GET | `/api/v1/admin/bookings/{booking_id}/documents` |
| POST | `/api/v1/admin/bookings/{booking_id}/documents` |
| DELETE | `/api/v1/admin/bookings/{booking_id}/documents?docId=...` |

Frontend source:

- [`BookingHistoryDocsPanel.tsx`](../src/components/bookings/BookingHistoryDocsPanel.tsx)
- [`useBookingDetailData.ts`](../src/components/bookings/detail/useBookingDetailData.ts)

Live backend:

- None of the three routes exist in live staging OpenAPI.

Result on staging:

- The booking detail "Compliance documents" panel loads nothing.
- Upload and delete fail.
- The panel already shows an "API pending" tooltip.

Backend PR:

- Existing open PR:
  [kena741/zemen_backend#13](https://github.com/kena741/zemen_backend/pull/13)
- PR #13 adds the `booking_document` migration and the three admin booking
  document routes.
- No duplicate backend PR is needed.

### 1.2 Booking cycle reminders

| Method | Route |
|---|---|
| GET | `/api/v1/admin/bookings/cycle-reminders?<filters>` |
| POST | `/api/v1/admin/bookings/{booking_id}/cycle-reminders/send` |

Frontend source:

- [`CycleRemindersBoard.tsx`](../src/components/bookings/CycleRemindersBoard.tsx)

Live backend:

- Both routes are missing from live staging OpenAPI.
- The backend also resolves `/admin/bookings/cycle-reminders` as
  `/admin/bookings/{booking_id}`, so the list returns 422 (bad UUID).
  The literal route must be registered before the booking-id route.

Result on staging:

- The reminders board shows "Reminders are not available yet".
- Sending fails.
- The board already shows an "API pending" tooltip.

Backend PR:

- Existing open PR:
  [kena741/zemen_backend#13](https://github.com/kena741/zemen_backend/pull/13)
  adds the list and send routes.
- Existing open stacked PR:
  [kena741/zemen_backend#14](https://github.com/kena741/zemen_backend/pull/14)
  adds the scheduled cron runner (`POST /admin/bookings/cycle-reminders/run`).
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
| `/api/payout/provider-payment-methods` | `/api/v1/admin/finance/provider-payment-methods` | same |
| `/api/payout/provider-payment-methods-upsert` | `/api/v1/admin/finance/provider-payment-methods-upsert` | same |
| `/api/payout/provider-wallet-analysis` | `/api/v1/admin/payout/provider-wallet-analysis` | `/api/v1/admin/finance/provider-wallet-analysis` |
| `/api/payout/export-audit` | `/api/v1/admin/payout/export-audit` | `/api/v1/admin/finance/export-audit` |

This was an admin frontend integration bug, not a backend missing-route bug.

The rewrite and tests are updated in the staging worktree:

- Exact payout rewrites point to `/api/v1/admin/finance/*`.
- `admin-api-rewrite.test.ts` covers the live routes, including the
  payment-method upsert.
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

Calls that look missing but are covered:

- `POST /api/v1/notifications` (payout in-app notification,
  `src/features/payout/payoutSlice.ts`): exists in the full staging
  contract as a non-admin route.
- `POST /api/v1/payments/chapa/verify`
  (`src/components/ActivationPaymentModal.tsx`): exists.
- `GET /api/v1/admin/marketing-tracker`
  (`src/app/admin/marketing-tracker/page.tsx`): exists. The literal has a
  query string appended, which hides it from a plain path match.
- `/api/admin/hire-links`: the legacy route is gone.
  `src/lib/hire-links.ts` derives the same data from the bookings list.

## 4. Backend admin routes with no frontend caller

156 of 181 admin operations have a caller. The 25 without one fall into
four groups.

### 4.1 Do not integrate (redundant duplicate)

The UI uses the newer route that does the same job.

| Route | UI uses instead |
|---|---|
| `GET /admin/auth/me` | token decoded locally; no call |
| `GET /admin/me` | legacy alias, no UI need |
| `PATCH /admin/roles/{role_id}` | `PATCH /admin/roles` |
| `DELETE /admin/roles/{role_id}` | `DELETE /admin/roles` (collection) |
| `PATCH /admin/banners/{banner_id}` | `PATCH /admin/banners` |
| `PATCH /admin/blog-posts/{post_id}` | `PATCH /admin/blog-posts` |
| `PATCH /admin/documents/{document_id}` | `PATCH /admin/documents` |
| `POST /admin/providers/{id}/services/approve` | `POST /admin/services/approve-by-provider` |
| `POST /admin/services/{id}/feature` | `POST /admin/services/{id}/featured` |
| `POST /admin/verify-documents/{document_row_id}/verify` | `POST /admin/verify-documents/{doc_id}/approve` |
| `POST /admin/providers/{id}/verify-documents/approve-pending` | `POST /admin/verify-documents/approve-all-pending` |
| `POST /admin/providers/{id}/verify-documents/reapprove-rejected` | `POST /admin/verify-documents/reapprove-all-rejected` |
| `POST /admin/bookings/{booking_id}/payment` | `POST /admin/bookings/payment` |
| `POST /admin/bookings/{booking_id}/payment/verify` | `POST /admin/bookings/payment/verify` |

### 4.2 Callback only (the server calls it, not the UI)

- `POST /admin/bookings/payment/webhook`
- `POST /admin/finance/payouts/chapa-webhook`

### 4.3 Small UI gaps — now integrated

| Route | UI |
|---|---|
| `POST /admin/users/{user_id}/send-temporary-password` | customer detail: "Send temp password" button, shows the new password and SMS result |
| `POST /admin/finance/provider-payment-methods-upsert` | payout request: "Add bank" button on rows with no payment method, opens a bank form |
| `GET /admin/contact-messages/{message_id}` | contact messages: "View" button, opens one message |

### 4.4 Not needed

| Route | Reason |
|---|---|
| `POST /admin/storage/upload` | `upload-batch` is used for every upload |
| `POST /admin/storage/buckets` | no bucket creation in the UI |
| `GET /admin/internal-documents/{document_id}` | list already returns full rows |
| `GET /admin/services/badge-count` | counts come from the list itself |
| `GET /admin/bookings/badge-count` | counts come from the list itself |
| `GET /admin/finance/badge-count` | counts come from the list itself |
| `GET /admin/job-requests/badge-count` | counts come from the list itself |

`GET /admin/nav-action-counts` is already used for the sidebar counters.

## 5. Worktree note

`lolelink-admin-staging` has pre-existing modified files. The contract
analysis and plan files do not modify those files.
