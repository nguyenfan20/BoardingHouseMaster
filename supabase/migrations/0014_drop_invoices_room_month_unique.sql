-- Chạy SAU khi deploy code dùng 0013 (code cũ upsert theo UNIQUE này sẽ lỗi nếu chạy sớm).
-- Cho phép hóa đơn quyết toán của người cũ và hóa đơn tháng của người mới cùng phòng + kỳ;
-- uq_invoices_monthly_room_month (0013) vẫn chặn 2 hóa đơn tháng trùng kỳ.
alter table invoices drop constraint invoices_room_id_month_key;
