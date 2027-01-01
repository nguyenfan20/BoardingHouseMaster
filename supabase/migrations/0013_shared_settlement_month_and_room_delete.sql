-- (1) Người thuê mới có hóa đơn ngay trong tháng quyết toán của người cũ, (2) xoá phòng (có hóa đơn thì giữ ở Lịch sử).
-- docs/SCHEMA.md Quyết định #16, #17. Chỉ THÊM/nới lỏng: chạy TRƯỚC khi deploy code mới, code cũ vẫn
-- chạy bình thường. Phần bỏ UNIQUE (room_id, month) nằm ở 0014, chạy SAU khi deploy.

-- ── Lượt thuê ─────────────────────────────────────────────────────────────
-- end_month = kỳ hóa đơn THÁNG cuối (không còn là kỳ quyết toán). Trả phòng trước khi có kỳ nào thì
-- end_month = start_month − 1 tháng (lượt thuê không có kỳ hóa đơn tháng).
alter table tenancies drop constraint if exists chk_tenancy_months;
alter table tenancies add constraint chk_tenancy_months
  check (end_month is null or end_month >= (start_month - interval '1 month')::date);
-- Chỉ số đồng hồ lúc trả phòng {single|indoor|outdoor|water: number} = chỉ số đầu của người thuê sau.
alter table tenancies add column if not exists move_out_readings jsonb;

-- ── Hóa đơn: mỗi phòng 1 hóa đơn tháng mỗi kỳ; mỗi lượt thuê 1 hóa đơn quyết toán ─────────────
create unique index if not exists uq_invoices_monthly_room_month on invoices(room_id, month) where kind = 'monthly';
create unique index if not exists uq_invoices_settlement_tenancy on invoices(tenancy_id) where kind = 'settlement';

-- Quyết toán có thể cùng kỳ với người thuê sau → xem theo lượt thuê, không theo phòng + kỳ.
drop policy if exists invoices_select on invoices;
create policy invoices_select on invoices for select using (
  is_admin()
  or (kind = 'monthly' and tenant_can_see_room_month(room_id, month))
  or (kind = 'settlement' and exists (
    select 1 from tenancy_members tm
    where tm.tenancy_id = invoices.tenancy_id
      and tm.user_id = auth.uid()
      and (tm.until_month is null or tm.until_month >= invoices.month)
  ))
);

-- ── Phụ phí gắn lượt thuê: phụ phí của người cũ không tính vào hóa đơn người mới ──────────────
alter table extra_fees add column if not exists tenancy_id uuid references tenancies(id) on delete set null;
create index if not exists idx_extra_fees_tenancy on extra_fees(tenancy_id);

update extra_fees f
set tenancy_id = t.id
from tenancies t
where f.tenancy_id is null
  and t.room_id = f.room_id
  and f.month >= t.start_month
  and (t.end_month is null or f.month <= t.end_month);

-- Server tự gán lượt thuê đang ở; không nhận giá trị client gửi lên.
create or replace function set_extra_fee_tenancy() returns trigger as $$
begin
  new.tenancy_id := (select id from tenancies where room_id = new.room_id and end_month is null);
  return new;
end;
$$ language plpgsql security definer set search_path = public;
drop trigger if exists trg_extra_fee_tenancy on extra_fees;
create trigger trg_extra_fee_tenancy before insert on extra_fees
  for each row execute function set_extra_fee_tenancy();

drop policy if exists extra_fees_select on extra_fees;
create policy extra_fees_select on extra_fees for select using (
  is_admin()
  or (tenancy_id is null and tenant_can_see_room_month(room_id, month))
  or exists (
    select 1 from tenancy_members tm
    where tm.tenancy_id = extra_fees.tenancy_id
      and tm.user_id = auth.uid()
      and (tm.until_month is null or tm.until_month >= extra_fees.month)
  )
);

-- ── Xoá phòng đã có hóa đơn = chuyển vào Lịch sử, giữ hóa đơn/cọc/chỉ số ───────────────────────────────
alter table rooms add column if not exists deleted_at timestamptz;
