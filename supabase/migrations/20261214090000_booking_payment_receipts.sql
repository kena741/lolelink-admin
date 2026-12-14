-- Ops payment timeline: bank-to-admin (and related) receipts on a booking.
alter table public.booked_service
  add column if not exists "paymentReceipts" jsonb default '[]'::jsonb;

comment on column public.booked_service."paymentReceipts" is
  'Ordered payment receipts (bank_to_admin etc): amount, rail, receivedAt, optional allocation.';
