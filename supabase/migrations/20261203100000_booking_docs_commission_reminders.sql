-- Per-booking compliance docs, cycle reminder log, commission tier defaults.

alter table public.booked_service
  add column if not exists "cycleReminderLog" jsonb;

create table if not exists public.booking_document (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.booked_service (id) on delete cascade,
  doc_type text not null
    check (doc_type in (
      'health',
      'fdre_police',
      'guarantor_teyaz',
      'both_side_agreement',
      'payment_policy'
    )),
  storage_url text not null,
  file_name text,
  uploaded_by uuid,
  created_at timestamptz not null default now(),
  unique (booking_id, doc_type)
);

create index if not exists ix_booking_document_booking_id
  on public.booking_document (booking_id);

insert into public.app_settings (id, data, updated_at)
values (
  'commission_tiers',
  '{"currency":"ETB","bands":[{"maxGross":10000,"fee":500},{"maxGross":20000,"fee":1000},{"maxGross":null,"fee":1500}]}'::jsonb,
  now()
)
on conflict (id) do nothing;
