-- ============================================================================
-- Advisor token budget — a metered pool that is separate from app credits.
-- ============================================================================
--
-- Until now every advisor turn spent whole credits out of the same pool the
-- rest of the app draws on (consume_advisor_credit -> consume_credits), and the
-- price of a turn was a flat number derived from plan + reasoning effort. That
-- has two problems: a one-line "thanks" cost exactly as much as a 2,000-word
-- strategy memo, and the advisor competed for budget with essay analysis,
-- report cards and artifact generation.
--
-- This replaces the advisor's own metering with a token budget in the shape of
-- the one Claude uses: a monthly pool of tokens, spent at a rate that depends
-- on which model answered. The rest of the app keeps using credits untouched --
-- nothing in consume_credits(), monthly_credit_allowance() or the daily bucket
-- is modified here, so no other feature changes behaviour.
--
-- Allowances (per month, set by the product):
--     free  25,000      pro  100,000      max / enterprise  250,000
--
-- WHAT COUNTS AS A TOKEN
--   billed = ceil( (prompt * INPUT_WEIGHT + completion) * MODEL_WEIGHT )
--
--   Completion tokens count at full rate. Prompt tokens count at
--   advisor_input_token_weight() because they genuinely cost a fraction of
--   output everywhere, and because the advisor's system prompt is large and
--   mostly fixed -- billing it at 1:1 would mean a free account paid ~5,000
--   tokens to say hello and got about five messages a month. Reasoning tokens
--   arrive inside completion_tokens from every provider the gateway fronts, so
--   deep reasoning is charged automatically without a second effort multiplier.
--
-- OVERSPEND
--   The budget is checked before the request and recorded after it, because
--   the true cost is not knowable in advance. A user with 100 tokens left can
--   therefore run one more turn and land slightly negative; the next turn is
--   refused. This is the same trade every token-metered product makes, and the
--   alternative -- reserving a worst-case block up front -- would refuse turns
--   that would have fit.
-- ============================================================================

-- ─────────────────────────────────────────────────────────── usage ledger ──
create table if not exists public.advisor_token_usage (
  user_id           uuid primary key references auth.users(id) on delete cascade,
  tokens_used_month bigint      not null default 0,
  -- Lifetime counter. Never reset, never enforced against -- it exists so
  -- support can answer "has this account always been this heavy?" without
  -- reconstructing it from logs.
  tokens_used_total bigint      not null default 0,
  month_reset_at    timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

alter table public.advisor_token_usage enable row level security;

-- Read-only to the owner. Every write goes through the SECURITY DEFINER
-- functions below, so a user cannot zero their own meter.
drop policy if exists "own advisor token usage" on public.advisor_token_usage;
create policy "own advisor token usage"
  on public.advisor_token_usage for select
  using (auth.uid() = user_id);

-- ────────────────────────────────────────────────────────────── the rates ──

-- Monthly token pool per plan. Plan aliases mirror monthly_credit_allowance()
-- exactly: starter/growth/power are historical names for Pro, and enterprise is
-- "at least Max" rather than its own tier.
create or replace function public.advisor_token_allowance(_plan text)
returns bigint
language sql
immutable
set search_path to 'public'
as $$
  select case lower(coalesce(_plan, 'free'))
    when 'pro'        then 100000
    when 'starter'    then 100000
    when 'growth'     then 100000
    when 'power'      then 100000
    when 'max'        then 250000
    when 'enterprise' then 250000
    else 25000
  end::bigint;
$$;

-- What a prompt token costs relative to a completion token. One function rather
-- than a literal buried in the metering path, so the ratio can be retuned in
-- one place after real usage data exists.
create or replace function public.advisor_input_token_weight()
returns numeric
language sql
immutable
set search_path to 'public'
as $$ select 0.25::numeric $$;

-- Burn rate per model. Keyed on the *gateway* id, which is what
-- advisor_settings.model stores and what the edge function actually sends.
--
-- The ladder is deliberately steeper than nothing and shallower than real
-- provider pricing: the point is that picking the top model for a trivial
-- question should visibly cost more, while still leaving a Max account more
-- top-model headroom than a Free account has entry-model headroom
-- (250,000 / 3 = 83k vs 25,000).
--
-- A model that is not listed bills at 1x. Every id added to ALLOWED_MODELS in
-- supabase/functions/voice-advisor/index.ts must be added here too, or it is
-- silently sold at entry-tier rates.
create or replace function public.advisor_model_weight(_model text)
returns numeric
language sql
immutable
set search_path to 'public'
as $$
  select case lower(coalesce(_model, ''))
    -- PFA 7 — top reasoning
    when 'google/gemini-2.5-pro'                then 3.0
    -- PFA 6.5 — deeper analysis
    when 'openai/gpt-5-mini'                    then 2.0
    -- PFA 5.5 — the entry ladder, including the preview ids still stored on
    -- older accounts and the nano fallback.
    when 'google/gemini-2.5-flash'              then 1.0
    when 'google/gemini-2.5-flash-lite'         then 1.0
    when 'google/gemini-3-flash-preview'        then 1.0
    when 'google/gemini-3.1-flash-lite-preview' then 1.0
    when 'google/gemini-3.5-flash'              then 1.0
    when 'openai/gpt-5-nano'                    then 1.0
    else 1.0
  end::numeric;
$$;

-- ───────────────────────────────────────────────────────── window rolling ──

-- Roll the monthly window if it is due, and materialise a row for accounts that
-- have never used the advisor. 30 days from the last reset rather than a
-- calendar month, matching roll_credit_windows() -- two different notions of
-- "month" in one product would be worse than one imperfect one.
create or replace function public.advisor_roll_token_window(_user_id uuid)
returns public.advisor_token_usage
language plpgsql
security definer
set search_path to 'public'
as $$
declare r public.advisor_token_usage;
begin
  insert into public.advisor_token_usage (user_id)
  values (_user_id)
  on conflict (user_id) do nothing;

  select * into r from public.advisor_token_usage where user_id = _user_id;

  if extract(epoch from (now() - r.month_reset_at)) / 86400.0 >= 30 then
    update public.advisor_token_usage
      set tokens_used_month = 0,
          month_reset_at    = now(),
          updated_at        = now()
      where user_id = _user_id
      returning * into r;
  end if;

  return r;
end;
$$;

-- ────────────────────────────────────────────────────────────── read side ──

-- Everything the UI needs to draw the meter, in one round trip.
--
-- `unlimited` is true for admins and VC/demo accounts, which is how every other
-- metering function in this schema treats them. The UI hides the meter rather
-- than drawing a bar that never moves.
create or replace function public.advisor_tokens_status()
returns json
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  _uid       uuid := auth.uid();
  _plan      text;
  _allowance bigint;
  r          public.advisor_token_usage;
begin
  if _uid is null then
    return json_build_object('authenticated', false);
  end if;

  if public.is_admin() or public.is_vc_user(_uid) then
    return json_build_object(
      'authenticated', true, 'unlimited', true,
      'used', 0, 'allowance', 0, 'remaining', 0);
  end if;

  perform public.revert_user_if_expired(_uid);
  select plan into _plan from public.user_credits where user_id = _uid;
  _allowance := public.advisor_token_allowance(_plan);
  r := public.advisor_roll_token_window(_uid);

  return json_build_object(
    'authenticated', true,
    'unlimited',     false,
    'plan',          coalesce(_plan, 'free'),
    'used',          r.tokens_used_month,
    'allowance',     _allowance,
    'remaining',     greatest(0, _allowance - r.tokens_used_month),
    'resets_at',     r.month_reset_at + interval '30 days'
  );
end;
$$;

-- ───────────────────────────────────────────────────────────── write side ──

-- Gate a turn. Called before the model request; refuses when the pool is spent.
create or replace function public.advisor_tokens_begin(_model text default null)
returns json
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  _uid       uuid := auth.uid();
  _plan      text;
  _allowance bigint;
  r          public.advisor_token_usage;
begin
  if _uid is null then
    return json_build_object('allowed', false, 'reason', 'not_authenticated');
  end if;

  if public.is_admin() or public.is_vc_user(_uid) then
    return json_build_object('allowed', true, 'unlimited', true, 'weight', 1);
  end if;

  perform public.revert_user_if_expired(_uid);
  select plan into _plan from public.user_credits where user_id = _uid;
  _allowance := public.advisor_token_allowance(_plan);
  r := public.advisor_roll_token_window(_uid);

  if r.tokens_used_month >= _allowance then
    return json_build_object(
      'allowed',   false,
      'reason',    'out_of_tokens',
      'used',      r.tokens_used_month,
      'allowance', _allowance,
      'remaining', 0,
      'resets_at', r.month_reset_at + interval '30 days');
  end if;

  return json_build_object(
    'allowed',   true,
    'unlimited', false,
    'weight',    public.advisor_model_weight(_model),
    'used',      r.tokens_used_month,
    'allowance', _allowance,
    'remaining', greatest(0, _allowance - r.tokens_used_month));
end;
$$;

-- Record what a finished turn actually cost.
--
-- Called after the answer is complete, including when the user pressed stop --
-- the tokens were generated either way. Deliberately forgiving about its
-- inputs: a provider that reports no usage results in a 0 charge rather than an
-- exception that would take the whole reply down with it.
create or replace function public.advisor_tokens_record(
  _model             text default null,
  _prompt_tokens     integer default 0,
  _completion_tokens integer default 0
)
returns json
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  _uid       uuid := auth.uid();
  _plan      text;
  _allowance bigint;
  _weight    numeric;
  _billed    bigint;
  r          public.advisor_token_usage;
begin
  if _uid is null then
    return json_build_object('recorded', false, 'reason', 'not_authenticated');
  end if;

  if public.is_admin() or public.is_vc_user(_uid) then
    return json_build_object('recorded', false, 'unlimited', true, 'billed', 0);
  end if;

  _weight := public.advisor_model_weight(_model);
  _billed := ceil(
    (greatest(0, coalesce(_prompt_tokens, 0)) * public.advisor_input_token_weight()
     + greatest(0, coalesce(_completion_tokens, 0))) * _weight
  )::bigint;

  select plan into _plan from public.user_credits where user_id = _uid;
  _allowance := public.advisor_token_allowance(_plan);
  r := public.advisor_roll_token_window(_uid);

  if _billed > 0 then
    update public.advisor_token_usage
      set tokens_used_month = tokens_used_month + _billed,
          tokens_used_total = tokens_used_total + _billed,
          updated_at        = now()
      where user_id = _uid
      returning * into r;
  end if;

  return json_build_object(
    'recorded',  true,
    'billed',    _billed,
    'weight',    _weight,
    'used',      r.tokens_used_month,
    'allowance', _allowance,
    'remaining', greatest(0, _allowance - r.tokens_used_month));
end;
$$;
