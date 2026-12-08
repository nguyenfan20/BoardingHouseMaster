-- Lượt thuê (tenancies), tiền cọc, hóa đơn quyết toán khi trả phòng — docs/SCHEMA.md Quyết định #14.
-- Đổi ranh giới quyền xem của tenant từ "phòng" sang "lượt thuê": người thuê mới không còn thấy
-- hóa đơn/phụ phí/chỉ số của người thuê trước (docs/RLS.md § tenancies).

-- ── Bảng ─────────────────────────────────────────────────────────────────
create table tenancies (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references rooms(id) on delete cascade,
  move_in_date date not null,
  start_month date not null,
  end_month date,
  move_out_date date,
  deposit_months int check (deposit_months in (1, 2)),
  deposit_amount numeric check (deposit_amount >= 0),
  handover_note text,
  settlement_invoice_id uuid references invoices(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint chk_tenancy_months check (end_month is null or end_month >= start_month)
);
-- Mỗi phòng tối đa 1 lượt thuê đang ở.
create unique index uq_tenancies_active_room on tenancies(room_id) where end_month is null;
create index idx_tenancies_room on tenancies(room_id);

create table tenancy_members (
  tenancy_id uuid not null references tenancies(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  until_month date,
  created_at timestamptz not null default now(),
  primary key (tenancy_id, user_id)
);
create index idx_tenancy_members_user on tenancy_members(user_id);

alter table invoices add column if not exists tenancy_id uuid references tenancies(id) on delete set null;
alter table invoices add column if not exists kind text not null default 'monthly'
  check (kind in ('monthly', 'settlement'));
create index if not exists idx_invoices_tenancy on invoices(tenancy_id);

alter table tenancies enable row level security;
alter table tenancy_members enable row level security;

-- ── Hàm dùng trong policy (security definer: tránh đệ quy RLS) ──────────────
create or replace function tenant_can_see_room_month(p_room_id uuid, p_month date) returns boolean as $$
  select exists (
    select 1
    from tenancy_members tm
    join tenancies t on t.id = tm.tenancy_id
    where tm.user_id = auth.uid()
      and t.room_id = p_room_id
      and p_month >= t.start_month
      and p_month <= coalesce(t.end_month, 'infinity'::date)
      and p_month <= coalesce(tm.until_month, 'infinity'::date)
  );
$$ language sql stable security definer set search_path = public;

create or replace function my_tenancy_room_ids() returns setof uuid as $$
  select distinct t.room_id
  from tenancy_members tm
  join tenancies t on t.id = tm.tenancy_id
  where tm.user_id = auth.uid();
$$ language sql stable security definer set search_path = public;

-- ── RLS: bảng mới ──────────────────────────────────────────────────────────
create policy tenancies_select on tenancies for select
  using (is_admin() or id in (select tenancy_id from tenancy_members where user_id = auth.uid()));
create policy tenancies_write on tenancies for all
  using (is_admin()) with check (is_admin());

create policy tenancy_members_select on tenancy_members for select
  using (is_admin() or user_id = auth.uid());
create policy tenancy_members_write on tenancy_members for all
  using (is_admin()) with check (is_admin());

-- ── RLS: SELECT theo lượt thuê thay vì theo phòng ─────────────────────────────
drop policy if exists invoices_select on invoices;
create policy invoices_select on invoices for select
  using (is_admin() or tenant_can_see_room_month(room_id, month));

drop policy if exists extra_fees_select on extra_fees;
create policy extra_fees_select on extra_fees for select
  using (is_admin() or tenant_can_see_room_month(room_id, month));

drop policy if exists meter_readings_select on meter_readings;
create policy meter_readings_select on meter_readings for select
  using (is_admin() or tenant_can_see_room_month(room_id, month));

drop policy if exists water_readings_select on water_readings;
create policy water_readings_select on water_readings for select
  using (is_admin() or tenant_can_see_room_month(room_id, month));

-- Người đã trả phòng (room_id = null) vẫn đọc được tên phòng cũ trên hóa đơn của mình.
drop policy if exists rooms_select on rooms;
create policy rooms_select on rooms for select
  using (is_admin() or id = my_room_id() or id in (select my_tenancy_room_ids()));

-- ── Backfill dữ liệu cũ ─────────────────────────────────────────────────────
-- Phòng đang có tenant → 1 lượt thuê đang ở. Kỳ đầu = kỳ chứa ngày đăng ký tài khoản sớm nhất của
-- phòng, theo billing_day + giờ VN — cùng quy tắc billingMonthFor (lib/billing/billing-cycle.ts).
-- Cọc chưa biết → null, admin nhập sau ở trang phòng.
with first_signup as (
  select u.room_id, min((u.created_at at time zone 'Asia/Ho_Chi_Minh')::date) as signup_date
  from users u
  where u.role = 'tenant' and u.room_id is not null
  group by u.room_id
)
insert into tenancies (room_id, move_in_date, start_month)
select
  fs.room_id,
  fs.signup_date,
  (date_trunc('month', fs.signup_date)
    - case when extract(day from fs.signup_date) < least(greatest(coalesce(bc.billing_day, 1), 1), 31)
           then interval '1 month' else interval '0' end)::date
from first_signup fs
left join billing_config bc on bc.room_id = fs.room_id;

insert into tenancy_members (tenancy_id, user_id)
select t.id, u.id
from tenancies t
join users u on u.room_id = t.room_id and u.role = 'tenant';

-- Hóa đơn từ kỳ đầu của lượt thuê trở đi thuộc lượt thuê đó; trước đó để null (chỉ admin xem).
update invoices i
set tenancy_id = t.id
from tenancies t
where t.room_id = i.room_id and i.month >= t.start_month;
