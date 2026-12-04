-- Add the 6-month plan (plan_6m, $150 / 6 months). 3-month price is now $75 (code-level, no schema change).
alter table pulsepass.profiles drop constraint if exists profiles_active_plan_check;
alter table pulsepass.profiles add constraint profiles_active_plan_check
  check (active_plan in ('plan_1m', 'plan_3m', 'plan_6m', 'plan_1y', 'trial_1d') or active_plan is null);
alter table pulsepass.orders drop constraint if exists orders_order_type_check;
alter table pulsepass.orders add constraint orders_order_type_check
  check (order_type in ('plan_1m', 'plan_3m', 'plan_6m', 'plan_1y', 'trial_1d', 'password_reset'));