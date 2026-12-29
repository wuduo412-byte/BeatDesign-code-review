alter table public.credit_ledger
  add column if not exists adjustment_key uuid,
  add column if not exists adjustment_reason text,
  add column if not exists balance_after int;
create unique index if not exists credit_ledger_adjustment_key on public.credit_ledger (adjustment_key);
alter table public.credit_ledger drop constraint if exists credit_ledger_reason_check;
alter table public.credit_ledger add constraint credit_ledger_reason_check
  check (reason in ('grant','spend','refund','expire','reversal','adjust'));
