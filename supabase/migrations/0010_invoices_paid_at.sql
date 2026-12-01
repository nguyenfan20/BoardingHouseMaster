-- Ngày admin xác nhận đã thu tiền (issue #12, docs/SCHEMA.md Quyết định #13).
-- null khi chưa thu, khi hoàn tác, và với hóa đơn đã thu trước migration này (không biết ngày).
alter table invoices add column if not exists paid_at timestamptz;
