-- Phase 5a: prop-firm rules on accounts, for the size calculator and the account tracker.
-- Every rule is optional: a personal account can leave them all empty.
--
-- Safe to run more than once.

alter table public.accounts
  add column if not exists phase text not null default 'personal',
  add column if not exists starting_balance numeric,
  add column if not exists profit_target numeric,
  add column if not exists drawdown_type text,
  add column if not exists drawdown_locks boolean not null default false,
  add column if not exists daily_loss_limit numeric,
  add column if not exists consistency_pct numeric,
  add column if not exists close_by time,
  add column if not exists fee_per_contract numeric,
  add column if not exists payout_days int,
  add column if not exists payout_day_min numeric,
  add column if not exists payout_buffer numeric,
  add column if not exists payout_max numeric,
  add column if not exists rules_source text,
  add column if not exists rules_checked_on date;

-- max_contracts and max_loss came with 0001; they now count micro contracts and dollars.
alter table public.accounts drop constraint if exists accounts_rules_check;
alter table public.accounts add constraint accounts_rules_check check (
  char_length(name) between 1 and 80
  and phase in ('personal', 'challenge', 'funded')
  and (starting_balance is null or starting_balance > 0)
  and (profit_target is null or profit_target > 0)
  and (max_loss is null or (max_loss > 0 and starting_balance is not null))
  and (max_contracts is null or max_contracts > 0)
  and (drawdown_type is null or (drawdown_type in ('trailing_intraday', 'trailing_eod', 'static') and max_loss is not null))
  and (daily_loss_limit is null or daily_loss_limit > 0)
  and (consistency_pct is null or (consistency_pct > 0 and consistency_pct <= 100))
  and (fee_per_contract is null or fee_per_contract >= 0)
  and (payout_days is null or payout_days > 0)
  and (payout_day_min is null or payout_day_min >= 0)
  and (payout_buffer is null or payout_buffer >= 0)
  and (payout_max is null or payout_max > 0)
);

-- Owner-only access for accounts was set up in 0001; repeat the grant so this file stands alone.
grant select, insert, update, delete on public.accounts to authenticated;
revoke all on public.accounts from anon;

notify pgrst, 'reload schema';
