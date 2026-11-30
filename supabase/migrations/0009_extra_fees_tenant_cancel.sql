-- Tenant được HỦY (xoá) phụ phí do chính mình khai khi còn chờ duyệt (issue #10).
-- Đã duyệt/từ chối thì không xoá được nữa (đã có quyết định của admin / có thể đã vào hóa đơn).
-- Server Action `cancelMyExtraFee` kiểm tra cùng điều kiện; policy này là lớp phòng thủ thứ hai.
create policy extra_fees_tenant_delete on extra_fees for delete
  using (
    room_id = my_room_id()
    and created_by = auth.uid()
    and status in ('declared', 'pending')
  );
