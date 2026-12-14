-- Cancelled hire stage + prior stage for restore.

alter table public.booked_service
  drop constraint if exists booked_service_hire_stage_check;

alter table public.booked_service
  add constraint booked_service_hire_stage_check
  check (
    hire_stage is null
    or hire_stage in ('upcoming', 'testing', 'hired', 'cancelled')
  );

alter table public.booked_service
  add column if not exists hire_cancelled_from text;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'booked_service_hire_cancelled_from_check'
  ) then
    alter table public.booked_service
      add constraint booked_service_hire_cancelled_from_check
      check (
        hire_cancelled_from is null
        or hire_cancelled_from in ('upcoming', 'testing', 'hired')
      );
  end if;
end $$;

comment on column public.booked_service.hire_stage is
  'Ops hire pipeline: upcoming | testing | hired | cancelled. Looking lives on job_request.';
comment on column public.booked_service.hire_cancelled_from is
  'Stage before cancel; used to restore from cancelled.';
