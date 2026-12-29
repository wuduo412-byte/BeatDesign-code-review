-- 本地体验版新增：模拟支付订单、多服务商配置、模型开关与价格。
-- 仅在本地测试环境使用（apps/platform），不改变上游业务语义。

-- 充值/订阅订单（模拟支付，不接 Stripe）
create table if not exists public.local_orders (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.profiles(id) on delete cascade,
  kind            text not null check (kind in ('topup','subscription')),
  amount_usd      numeric(10,2) not null default 0,
  credits         int  not null default 0,
  plan            text,
  plan_interval   text,
  status          text not null default 'paid',
  idempotency_key text unique,
  created_at      timestamptz not null default now()
);
create index if not exists idx_local_orders_user on public.local_orders(user_id, created_at desc);

-- 积分流水关联订单，便于从订单反查流水
alter table public.credit_ledger add column if not exists order_id uuid references public.local_orders(id) on delete set null;

-- 服务商配置（本地模拟两家）
create table if not exists public.provider_configs (
  id          uuid primary key default gen_random_uuid(),
  key         text unique not null,
  name        text not null,
  base_url    text,
  enabled     boolean not null default true,
  priority    int not null default 100,
  created_at  timestamptz not null default now()
);

-- 每家服务商可配置多把密钥
create table if not exists public.provider_keys (
  id          uuid primary key default gen_random_uuid(),
  provider_id uuid not null references public.provider_configs(id) on delete cascade,
  label       text,
  secret      text not null,
  enabled     boolean not null default true,
  created_at  timestamptz not null default now()
);

-- 模型开关与积分价格（覆盖代码内注册表的默认值）
create table if not exists public.model_configs (
  model_key        text primary key,
  enabled          boolean not null default true,
  credits_per_unit int,
  provider_key     text,
  updated_at       timestamptz not null default now()
);

-- 带订单关联的发放（幂等由调用方按 idempotency_key 控制）
create or replace function public.local_grant_credits(
  p_user uuid, p_amount int, p_description text, p_order uuid
) returns int
language plpgsql security definer set search_path = public as $$
declare v_balance int;
begin
  if p_amount <= 0 then raise exception 'amount must be positive'; end if;
  update public.profiles set credit_balance = credit_balance + p_amount
    where id = p_user returning credit_balance into v_balance;
  if v_balance is null then raise exception 'profile_not_found'; end if;
  insert into public.credit_ledger(user_id, delta, reason, description, order_id)
    values (p_user, p_amount, 'grant', p_description, p_order);
  return v_balance;
end;
$$;
