-- Khoản trừ cho tenant (admin thiếu tenant) theo phòng + kỳ — docs/SCHEMA.md Quyết định #15,
-- docs/BILLING.md § 5b. Phần trừ chưa hết chuyển kỳ sau qua invoices.breakdown.credits.carryOut.
create table invoice_credits (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references rooms(id) on delete cascade,
  month date not null,
  tenancy_id uuid references tenancies(id) on delete set null,
  name text not null check (length(trim(name)) > 0),
  amount numeric not null check (amount > 0),
  created_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index idx_invoice_credits_room_month on invoice_credits(room_id, month);

alter table invoice_credits enable row level security;

create policy invoice_credits_select on invoice_credits for select
  using (is_admin() or tenant_can_see_room_month(room_id, month));
create policy invoice_credits_write on invoice_credits for all
  using (is_admin()) with check (is_admin());
