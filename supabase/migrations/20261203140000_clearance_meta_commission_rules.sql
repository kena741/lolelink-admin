-- Recurring clearance: provider salary meta + Ereft-aware commission_tiers shape.

alter table public.booked_service
  add column if not exists "clearanceMeta" jsonb;

insert into public.app_settings (id, data, updated_at)
values (
  'commission_tiers',
  '{
    "currency":"ETB",
    "ereftCompanyMatch":"ereft",
    "recurring":{"under":20000,"feeUnder":1000,"feeAtOrAbove":2000},
    "firstMonthAgreementPercent":{"ereft":30,"other":15}
  }'::jsonb,
  now()
)
on conflict (id) do update
set
  data = excluded.data,
  updated_at = now();
