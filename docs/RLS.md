# RLS.md — Row Level Security Policies (Supabase)

> Enforce phân quyền ở tầng database (mục 3, PROJECT.md), không chỉ ở UI/server action.
> Mọi bảng có dữ liệu theo phòng đều BẬT RLS. Migration tương ứng: `supabase/migrations/0001_init.sql`.

## Helper functions (SQL, dùng trong policies)

```sql
create or replace function is_admin() returns boolean as $$
  select exists (
    select 1 from users where id = auth.uid() and role = 'admin'
  );
$$ language sql stable security definer;

create or replace function my_room_id() returns uuid as $$
  select room_id from users where id = auth.uid();
$$ language sql stable security definer;
```

`security definer` để tránh đệ quy RLS khi policy trên `users` tự query lại `users`.

## `users`

- SELECT: admin xem tất cả; tenant chỉ xem chính mình (`id = auth.uid()`).
- INSERT/DELETE: chỉ admin.
- UPDATE: admin sửa mọi dòng; tenant sửa được dòng của chính mình (`id = auth.uid()`, migration
  0007) — nhưng Server Action `updateMyProfile` (`app/(tenant)/profile/actions.ts`) chỉ ghi
  `full_name`/`phone`, không bao giờ nhận `role`/`room_id` từ input, nên tenant không tự đổi
  được hai field đó dù RLS không chặn ở mức cột (cùng cách tiếp cận với `notifications_update`).

## `rooms`

- SELECT: admin xem tất cả; tenant chỉ xem phòng mình (`id = my_room_id()`).
- INSERT/UPDATE/DELETE: chỉ admin.

## `billing_config`

- SELECT: admin xem tất cả; tenant xem của phòng mình (cần để biết `allow_tenant_meter_input`,
  `water_calc_type`... hiển thị UI nhập liệu đúng).
- INSERT/UPDATE/DELETE: chỉ admin.

## `meter_readings`

- SELECT: admin tất cả; tenant chỉ của phòng mình.
- INSERT: admin luôn được; tenant chỉ được nếu `room_id = my_room_id()` **và**
  `billing_config.allow_tenant_meter_input = true` cho phòng đó (subquery trong policy).
- UPDATE: admin luôn được; tenant được sửa dòng của phòng mình khi phòng bật
  `allow_tenant_meter_input`, dòng có `recorded_by = 'tenant'` **và** kỳ `(room_id, month)` chưa có
  `invoices` (hàm `room_month_has_invoice`, migration 0008). Đã có hóa đơn → muốn sửa phải nhờ admin.
  (Trước migration 0008: chỉ admin được UPDATE — tenant gõ nhầm là khoá cả tháng, xem issue #4.)
- DELETE: chỉ admin.

## `water_readings`

- Giống `meter_readings` (cùng điều kiện `allow_tenant_meter_input`, cùng điều kiện "chưa có hóa
  đơn" cho UPDATE). Bảng không có cột `recorded_by` nên không phân biệt dòng admin/tenant ở mức
  RLS — Server Action của tenant từ chối khi chỉ số điện kỳ đó do admin nhập.

## `extra_fees`

- SELECT: admin tất cả; tenant chỉ của phòng mình.
- INSERT: admin luôn được (tạo với status tự chọn); tenant chỉ được tạo với
  `room_id = my_room_id()`, `created_by = auth.uid()` **và** `status in ('declared', 'pending')`
  (không tự set approved) — enforce bằng `with check` trong policy (cập nhật ở migration 0004).
- UPDATE: chỉ admin (duyệt/từ chối = update status/reviewed_by/reviewed_at). Tenant không được
  sửa fee đã tạo (muốn sửa thì tạo dòng mới, tránh sửa sau khi admin đã duyệt).
- DELETE: admin luôn được; tenant được xoá (= hủy) fee **do chính mình tạo** của phòng mình khi
  `status in ('declared', 'pending')` — policy `extra_fees_tenant_delete`, migration 0009.

## `invoices`

- SELECT: admin tất cả; tenant chỉ của phòng mình.
- INSERT/UPDATE/DELETE: chỉ admin (kể cả đổi `status = 'paid'`).

## `bank_info`

- SELECT: mọi user đã đăng nhập (tenant cần thấy để build QR hiển thị lại nếu cần, dù thường QR
  đã build sẵn trong `invoices.qr_url`).
- INSERT/UPDATE/DELETE: chỉ admin.

## `room_invites`

- SELECT/INSERT/UPDATE/DELETE: chỉ admin qua session thường (trang quản lý link ở admin).
- **Không có policy cho anon/tenant** — trang `/register` (chưa đăng nhập) không đọc bảng
  này qua client RLS. Việc kiểm tra token hợp lệ và tạo tài khoản chạy hoàn toàn trong
  Server Action bằng `service_role` client (bypass RLS), vì bản thân hành động "kiểm tra +
  tạo user + đánh dấu đã dùng" phải atomic và không thể expose qua client thường.

## `parking_requests`

- SELECT: admin tất cả; tenant chỉ của phòng mình (`room_id = my_room_id()`).
- INSERT: admin luôn được; tenant chỉ với `room_id = my_room_id()` **và** `created_by = auth.uid()`.
- UPDATE: chỉ admin.
- DELETE: admin tất cả; tenant chỉ dòng của phòng mình do chính mình tạo (nút "Hủy" ở trang Gửi xe).

## `notifications`

- SELECT: user chỉ xem thông báo của chính mình (`user_id = auth.uid()`).
- UPDATE: user chỉ được tự đánh dấu `is_read = true` cho thông báo của mình (không sửa field khác).
- INSERT: chỉ server (Server Actions dùng `service_role` client, bypass RLS) — không cho client
  insert trực tiếp.
- DELETE: không cho phép qua client.

## `tenancies`, `tenancy_members` (migration 0011)

- SELECT: admin tất cả; tenant chỉ lượt thuê mình là thành viên / dòng thành viên của chính mình.
- INSERT/UPDATE/DELETE: chỉ admin (Nhận phòng, Trả phòng, gỡ người). Đăng ký qua link mời thêm
  thành viên bằng service role trong Server Action (như tạo `users`).
- Hàm `security definer`:
  - `tenant_can_see_room_month(room_id, month)` — true nếu user hiện tại là thành viên một lượt thuê
    của phòng đó và `month` nằm trong `start_month..coalesce(end_month, ∞)` (và `<= until_month`).
  - `my_tenancy_room_ids()` — các phòng thuộc lượt thuê của user (để đọc tên phòng cũ).

## Thay đổi quyền SELECT theo lượt thuê (migration 0011)

`invoices`, `extra_fees`, `meter_readings`, `water_readings`: SELECT của tenant đổi từ
`room_id = my_room_id()` sang `tenant_can_see_room_month(room_id, month)` — không còn thấy dữ liệu
của người thuê trước/sau. INSERT/UPDATE của tenant (nhập chỉ số, khai/hủy phụ phí) vẫn theo
`my_room_id()` — người đã trả phòng (`room_id = null`) không ghi được gì.
`rooms`: SELECT thêm `id in my_tenancy_room_ids()` để người đã trả phòng còn thấy tên phòng.

Chỉ số cũ của kỳ đầu lượt thuê nằm ở kỳ của người trước (tenant không đọc được nữa) → trang
`/meter-input` và `submitTenantReadings` lấy "chỉ số mới kỳ trước" bằng service role
(`lib/people.ts → getPreviousNewIndexes`), chỉ trả về con số.

## Thay đổi (migration 0013)

- `invoices` SELECT: hóa đơn **tháng** theo `tenant_can_see_room_month`; hóa đơn **quyết toán** chỉ thành viên
  lượt thuê đó (kỳ quyết toán có thể trùng kỳ đầu của người thuê sau).
- `extra_fees` SELECT: theo thành viên lượt thuê (`tenancy_id`); dòng cũ `tenancy_id` null theo phòng + kỳ.
  `tenancy_id` do trigger gán, không nhận từ client.

## `invoice_credits` (migration 0012)

- SELECT: admin tất cả; tenant các kỳ trong lượt thuê của mình (`tenant_can_see_room_month`).
- INSERT/UPDATE/DELETE: chỉ admin.

## Lưu ý triển khai

- Tất cả Server Actions chạy nghiệp vụ nhạy cảm (generate invoice, duyệt extra_fee, tạo
  notification) dùng Supabase client khởi tạo với `SUPABASE_SERVICE_ROLE_KEY` ở server
  (`lib/supabase/server.ts`), sau khi tự kiểm tra `role` từ session — không dựa hoàn toàn vào RLS
  cho các thao tác nhiều bảng cùng lúc (RLS là lớp phòng thủ thứ hai, không phải duy nhất).
- `lib/people.ts` (service role) là chỗ DUY NHẤT tenant đọc được thông tin người khác trong
  `users`: họ tên + SĐT của admin (liên hệ chủ nhà), họ tên người cùng phòng (không SĐT/email),
  id admin để gửi thông báo. Chỉ gọi sau khi đã kiểm tra role; chỉ select đúng cột hiển thị —
  không mở rộng RLS `users` cho tenant (issue #10).
- Client-side chưa dùng Supabase trực tiếp; nếu cần thì chỉ dùng `anon key`, không bao giờ dùng
  service role key ở client.
