-- Tenant được SỬA chỉ số điện/nước của phòng mình cho tới khi kỳ đó có hóa đơn (issue #4).
-- Trước đây UPDATE chỉ dành cho admin → tenant gõ nhầm là khoá cả tháng.
-- Điều kiện giống INSERT (đúng phòng + phòng bật allow_tenant_meter_input) cộng thêm:
--   - kỳ (room_id, month) chưa có dòng nào trong `invoices`;
--   - meter_readings: chỉ dòng do tenant nhập (không ghi đè số admin đã nhập).
-- Server Action `submitTenantReadings` còn tự tính kỳ hiện tại và chỉ số cũ (docs/SERVER_ACTIONS.md);
-- policy này là lớp phòng thủ thứ hai.

create or replace function room_month_has_invoice(p_room_id uuid, p_month date) returns boolean as $$
  select exists (select 1 from invoices where room_id = p_room_id and month = p_month);
$$ language sql stable security definer set search_path = public;

drop policy if exists meter_readings_update on meter_readings;
create policy meter_readings_update on meter_readings for update
  using (
    is_admin()
    or (
      room_id = my_room_id()
      and room_allows_tenant_input(room_id)
      and recorded_by = 'tenant'
      and not room_month_has_invoice(room_id, month)
    )
  )
  with check (
    is_admin()
    or (
      room_id = my_room_id()
      and room_allows_tenant_input(room_id)
      and recorded_by = 'tenant'
      and not room_month_has_invoice(room_id, month)
    )
  );

drop policy if exists water_readings_update on water_readings;
create policy water_readings_update on water_readings for update
  using (
    is_admin()
    or (
      room_id = my_room_id()
      and room_allows_tenant_input(room_id)
      and not room_month_has_invoice(room_id, month)
    )
  )
  with check (
    is_admin()
    or (
      room_id = my_room_id()
      and room_allows_tenant_input(room_id)
      and not room_month_has_invoice(room_id, month)
    )
  );
