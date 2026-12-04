-- Advisor activity: one count per advisor message, kept even if the chat is
-- later deleted. Stored in 15-minute UTC buckets so the client can group by
-- the student's own local day in any timezone (including +05:30 and +05:45).
create table if not exists public.advisor_activity (
  user_id  uuid not null references auth.users(id) on delete cascade,
  bucket   timestamptz not null,
  messages integer not null default 1 check (messages > 0),
  primary key (user_id, bucket)
);

alter table public.advisor_activity enable row level security;

drop policy if exists "Users read their own advisor activity" on public.advisor_activity;
create policy "Users read their own advisor activity"
  on public.advisor_activity for select to authenticated
  using (auth.uid() = user_id);

grant select on public.advisor_activity to authenticated;

-- Backfill 1: every saved advisor exchange still on record.
insert into public.advisor_activity (user_id, bucket, messages)
select s.user_id,
       date_bin('15 minutes', s.created_at, timestamptz '2000-01-01 00:00:00+00'),
       count(*)::int
from public.voice_advisor_sessions s
where s.user_id is not null
  and exists (select 1 from auth.users u where u.id = s.user_id)
group by 1, 2
on conflict (user_id, bucket) do update set messages = excluded.messages;

-- Backfill 2: advisor turns from the credit ledger, only on UTC days where the
-- student has no saved exchange left (i.e. the chat was deleted). One turn
-- writes one row; a generated document writes three more within a second, so
-- rows less than 5 seconds apart form a cluster and a cluster of n rows is
-- n % 3 turns.
with l as (
  select user_id, created_at,
         case when lag(created_at) over (partition by user_id order by created_at)
                   > created_at - interval '5 seconds' then 0 else 1 end as starts
  from public.ai_usage_logs
  where feature_type = 'voice_advisor' and user_id is not null
), c as (
  select user_id, created_at,
         sum(starts) over (partition by user_id order by created_at) as cluster
  from l
), clusters as (
  select user_id, min(created_at) as at_, count(*) as n
  from c group by user_id, cluster
), turns as (
  select user_id, at_, (n % 3)::int as t from clusters where n % 3 > 0
)
insert into public.advisor_activity (user_id, bucket, messages)
select t.user_id,
       date_bin('15 minutes', t.at_, timestamptz '2000-01-01 00:00:00+00'),
       sum(t.t)::int
from turns t
where exists (select 1 from auth.users u where u.id = t.user_id)
  and not exists (
    select 1 from public.voice_advisor_sessions s
    where s.user_id = t.user_id
      and (s.created_at at time zone 'UTC')::date = (t.at_ at time zone 'UTC')::date
  )
group by 1, 2
on conflict (user_id, bucket) do nothing;

-- From now on: count every advisor exchange as it is saved. Never blocks the save.
create or replace function public.record_advisor_activity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.advisor_activity (user_id, bucket, messages)
  values (new.user_id,
          date_bin('15 minutes', coalesce(new.created_at, now()), timestamptz '2000-01-01 00:00:00+00'),
          1)
  on conflict (user_id, bucket)
  do update set messages = public.advisor_activity.messages + 1;
  return new;
exception when others then
  raise warning 'record_advisor_activity failed: %', sqlerrm;
  return new;
end;
$$;

drop trigger if exists trg_voice_advisor_activity on public.voice_advisor_sessions;
create trigger trg_voice_advisor_activity
  after insert on public.voice_advisor_sessions
  for each row execute function public.record_advisor_activity();

-- The year the graph draws, grouped by the student's own timezone.
create or replace function public.get_advisor_activity(_tz text default 'UTC')
returns table (day date, messages integer)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  tz text := 'UTC';
begin
  if auth.uid() is null then
    return;
  end if;
  begin
    perform now() at time zone coalesce(nullif(_tz, ''), 'UTC');
    tz := coalesce(nullif(_tz, ''), 'UTC');
  exception when others then
    tz := 'UTC';
  end;
  return query
    select (a.bucket at time zone tz)::date as day, sum(a.messages)::int as messages
    from public.advisor_activity a
    where a.user_id = auth.uid()
      and a.bucket >= now() - interval '380 days'
    group by 1
    order by 1;
end;
$$;

revoke all on function public.get_advisor_activity(text) from public;
grant execute on function public.get_advisor_activity(text) to authenticated;
revoke all on function public.record_advisor_activity() from public;
