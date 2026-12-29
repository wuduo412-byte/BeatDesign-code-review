alter table public.jobs add column if not exists cost_cents_applied integer;
alter table public.jobs add column if not exists credit_value_cents_applied integer;
alter table public.jobs add column if not exists economics_source text
  check (economics_source in ('snapshot', 'estimated'));
alter table public.jobs add column if not exists economics_completed_at timestamptz;
alter table public.jobs add column if not exists hidden_at timestamptz;

-- Backfill each legacy job once, even when the estimate has no known cost.
with previous as (
  select j.id, j.status, j.updated_at, model.cost_cents,
    coalesce((select value::int from public.app_settings where key = 'credit_value_cents'), 1) as rate,
    exists (select 1 from public.credit_ledger l where l.job_id = j.id and l.reason = 'refund') as refunded,
    case when j.type = 'video' then
      case when j.params->>'seconds' ~ '^[1-9][0-9]?$' then (j.params->>'seconds')::int end
    when (case when jsonb_typeof(j.params->'outputs') = 'array' then jsonb_array_length(j.params->'outputs') > 0 else false end)
      and j.status = 'succeeded' then jsonb_array_length(j.params->'outputs')
    when j.params->>'count' ~ '^[1-9][0-9]?$' then (j.params->>'count')::int
    when not (coalesce(j.params, '{}'::jsonb) ? 'count') then 1 end as units
  from public.jobs j
  left join public.model_configs model on model.model_key = j.model
  where j.economics_source is null
)
update public.jobs j set
  cost_cents_applied = case when p.status = 'failed' or p.refunded then 0
    when (p.cost_cents::bigint * p.units) <= 2147483647 then (p.cost_cents::bigint * p.units)::int end,
  credit_value_cents_applied = p.rate,
  economics_source = 'estimated',
  economics_completed_at = case when p.status in ('succeeded', 'failed') then p.updated_at end
from previous p where j.id = p.id and j.economics_source is null;

-- Freeze the completion time before any later refund or UI visibility change.
create or replace function public.finalize_job_economics() returns trigger
language plpgsql as $$
begin
  if old.status in ('queued', 'processing') and new.status in ('succeeded', 'failed') then
    new.economics_completed_at := now();
    if new.status = 'failed' then
      new.cost_cents_applied := 0;
    elsif old.type = 'image' and old.economics_source = 'snapshot' and old.cost_cents_applied is not null
      and jsonb_typeof(new.params->'outputs') = 'array' then
      -- Reconcile returned image count using the original unit cost.
      new.cost_cents_applied := (old.cost_cents_applied::bigint /
        coalesce((old.params->>'count')::int, 1) * jsonb_array_length(new.params->'outputs'))::int;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_finalize_job_economics on public.jobs;
create trigger trg_finalize_job_economics before update of status on public.jobs
for each row execute function public.finalize_job_economics();

create or replace function public.clear_refunded_job_cost() returns trigger
language plpgsql as $$
begin
  if new.reason = 'refund' and new.job_id is not null then
    update public.jobs set cost_cents_applied = 0
    where id = new.job_id and cost_cents_applied is distinct from 0;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_clear_refunded_job_cost on public.credit_ledger;
create trigger trg_clear_refunded_job_cost after insert on public.credit_ledger
for each row execute function public.clear_refunded_job_cost();

create index if not exists jobs_completed_economics_idx on public.jobs (economics_completed_at)
where status = 'succeeded';
