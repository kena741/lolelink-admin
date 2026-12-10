-- Hire pipeline fields for bookings Kanban (Looking stays on job_request).

alter table public.booked_service
  add column if not exists hire_stage text,
  add column if not exists testing_started_at timestamptz,
  add column if not exists testing_ends_at timestamptz,
  add column if not exists needs_discussion boolean not null default false,
  add column if not exists job_request_id uuid;

alter table public.job_request
  add column if not exists needs_discussion boolean not null default false;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'booked_service_hire_stage_check'
  ) then
    alter table public.booked_service
      add constraint booked_service_hire_stage_check
      check (hire_stage is null or hire_stage in ('upcoming', 'testing', 'hired'));
  end if;
end $$;

create index if not exists booked_service_hire_stage_idx
  on public.booked_service (hire_stage)
  where is_archived is not true;

create index if not exists booked_service_job_request_id_idx
  on public.booked_service (job_request_id)
  where job_request_id is not null;

create index if not exists booked_service_needs_discussion_idx
  on public.booked_service (needs_discussion)
  where needs_discussion = true;

create index if not exists job_request_needs_discussion_idx
  on public.job_request (needs_discussion)
  where needs_discussion = true;

-- Backfill: completed → hired; hold → testing; other active → upcoming
-- status is an enum — cast to text before lower/coalesce
update public.booked_service
set hire_stage = 'hired'
where hire_stage is null
  and coalesce(is_archived, false) = false
  and lower(coalesce(status::text, '')) = 'completed';

update public.booked_service
set
  hire_stage = 'testing',
  testing_started_at = coalesce(testing_started_at, now()),
  testing_ends_at = coalesce(testing_ends_at, now() + interval '2 days')
where hire_stage is null
  and coalesce(is_archived, false) = false
  and lower(coalesce(status::text, '')) = 'hold';

update public.booked_service
set hire_stage = 'upcoming'
where hire_stage is null
  and coalesce(is_archived, false) = false;

comment on column public.booked_service.hire_stage is
  'Ops hire pipeline: upcoming | testing | hired. Looking lives on job_request.';
comment on column public.booked_service.job_request_id is
  'Optional link to the Job Request that created this booking.';
comment on column public.booked_service.needs_discussion is
  'Ops flag; does not change hire_stage.';
comment on column public.job_request.needs_discussion is
  'Ops flag for Looking cards; does not change status.';
