# SERVER_ACTIONS.md — Danh sách Server Actions / API routes

> Ưu tiên Next.js Server Actions cho CRUD (mục 2, PROJECT.md). Chỉ dùng `/app/api` route thật sự
> cần thiết (webhook tương lai, hoặc endpoint cần gọi từ ngoài Next.js). Hiện tại `/app/api` để
> trống, giữ chỗ.

Quy ước: mỗi action tự kiểm tra `role` từ session trước khi thao tác (không chỉ dựa vào RLS —
xem RLS.md § Lưu ý triển khai).

## Admin — Rooms (`app/(admin)/rooms/actions.ts`)
- `createRoom(input)` — tạo room + billing_config mặc định (theo loại phòng) + `billing_day`,
  `allow_tenant_meter_input` nhập ngay ở `/rooms/new` (issue #13). Trả `{ success, roomId }`.
- `updateRoom(roomId, { name, basePrice, numOccupants })` — không đổi `room_type` (quyết định số
  đồng hồ). `num_occupants` chỉ ảnh hưởng hóa đơn tạo sau đó (snapshot).
- `setRoomActive(roomId, active)` — ngưng/mở lại `rooms.is_active`; chặn ngưng khi còn tenant. Phòng
  ngưng ẩn khỏi dashboard, Chốt tháng, cron.
- `removeTenantFromRoom(userId, roomId)` — `users.room_id = null` cho tenant đã trả phòng (RLS:
  admin UPDATE mọi dòng `users`).

## Admin — Lượt thuê (`app/(admin)/rooms/[roomId]/tenancy-actions.ts`, Quyết định #14)
- `startTenancy(roomId, { moveInDate, depositMonths: 1|2, startMonth? })` — "Nhận phòng": phòng phải
  đang hoạt động và trống. Cọc = giá phòng × số tháng. Kỳ đầu mặc định `firstMonthForMoveIn`; chọn
  tay thì phải sau kỳ quyết toán của lượt trước.
- `updateTenancyDeposit(tenancyId, 1|2)` — đặt/sửa cọc cho lượt thuê đang ở (lượt thuê tạo từ dữ
  liệu cũ chưa có cọc).
- `settleTenancy(tenancyId, { moveOutDate, readings, handoverItems, handoverNote, deductUnpaid })` —
  "Trả phòng": các khoản admin tự nhập (`handoverItems`), KHÔNG tự cộng tiền phòng/điện/nước; trừ khoản trừ
  còn lại và cọc bằng `calculateSettlement` (docs/BILLING.md § 9). `readings` không bắt buộc, chỉ lưu lại. Upsert hóa đơn
  `kind = 'settlement'` (`total_amount` = còn phải trả; QR chỉ khi > 0), gắn phụ phí, đánh dấu hóa đơn
  chưa thu đã trừ vào cọc là `paid`, đóng lượt thuê, `users.room_id = null` cho thành viên, báo tenant.
- Ràng buộc liên quan: `createRoomInvite` cần lượt thuê đang ở; `registerWithInvite` thêm người đăng
  ký vào `tenancy_members`; `generateInvoiceForRoom` + cron gán `tenancy_id`, từ chối kỳ không thuộc
  lượt thuê nào và không đè hóa đơn quyết toán; `removeTenantFromRoom` ghi `until_month`, không cho gỡ
  người cuối (dùng Trả phòng); `setRoomActive(false)` không cho khi còn lượt thuê.

- `deleteRoom(roomId)` / `restoreRoom(roomId)` (`app/(admin)/rooms/actions.ts`) — xoá phòng trống: có hóa đơn thì
  ghi `deleted_at` (trang `/history`), chưa có thì xoá hẳn; từ chối khi còn lượt thuê/người thuê. Khôi phục → Ngưng.

## Admin — Room invites (`app/(admin)/rooms/[roomId]/actions.ts`)
- `createRoomInvite(roomId)` — sinh `token` ngẫu nhiên (crypto, đủ entropy để không đoán
  được), insert `room_invites` với `expires_at = now() + 7 ngày`, trả về URL đầy đủ
  `/register?token=...` để admin copy/gửi cho tenant.
- `revokeRoomInvite(inviteId)` — set `revoked_at = now()` (chỉ khi chưa `used_at`).
- `listRoomInvites(roomId)` — danh sách link của phòng kèm trạng thái (xem docs/SCHEMA.md).

## Đăng ký qua link (`app/register/actions.ts`, public — không cần đăng nhập)
- `getInviteByToken(token)` — dùng service-role client, trả về `{ valid, room, reason? }`.
  Đọc trong Server Component của trang `/register` để hiển thị đúng lỗi (hết hạn/đã
  dùng/thu hồi/không tồn tại) trước khi cho vào form.
- `registerWithInvite(token, { email, password, fullName, phone })`:
  1. Re-check điều kiện hợp lệ của token bằng service-role client (chống race condition —
     xem docs/SCHEMA.md § room_invites).
  2. `supabase.auth.admin.createUser({ email, password, email_confirm: true })`.
  3. Insert `users` với `role: 'tenant'`, `room_id` từ invite, `full_name`, `phone`.
  4. Update `room_invites.used_at`/`used_by`.
  5. Nếu bước 3-4 lỗi sau khi bước 2 đã tạo auth user — best-effort
     `supabase.auth.admin.deleteUser(...)` để không để lại tài khoản mồ côi, rồi trả lỗi.

## Admin — Billing config (`app/(admin)/billing-config/actions.ts`)
- `updateBillingConfig(roomId, input)` — validate invariant: không cho
  `electricity_tax_percent > 0 && dual_meter_surcharge_percent > 0` cùng lúc (xem BILLING.md §2).
  Bao gồm `billingDay` (ngày chốt tiền của phòng) — kẹp về 1..28 bằng `normalizeBillingDay()`.

## Admin — Bank info (`app/(admin)/bank-info/actions.ts`)
- `upsertBankInfo(input)` — trả `{ success, error }`. `bankCode` phải có trong `lib/banks.ts` (lưu BIN; mã cũ
  không có trong danh sách chỉ được giữ nguyên, không nhập mới tuỳ ý), STK 6–19 chữ số, tên chủ TK
  chuẩn hoá `normalizeAccountName` (IN HOA không dấu) — issue #14.
- `updateMyContact(fullName, phone)` — admin sửa họ tên/SĐT của chính mình (`users`), hiển thị
  cho tenant ở trang Hồ sơ làm "Liên hệ chủ nhà" (nút Gọi/Zalo).

## Admin — Extra fees duyệt (`app/(admin)/extra-fees-review/actions.ts`)
- `listPendingExtraFees()`
- `reviewExtraFee(id, decision: 'approved' | 'rejected')` — update status/reviewed_by/reviewed_at
  + gọi `createNotification(...)` (xem NOTIFICATIONS.md).
- `createExtraFeeAsAdmin(input)` — tạo thẳng `status = 'approved'`.

## Admin — Meter & invoice (`app/(admin)/rooms/[roomId]/actions.ts`)
- `upsertMeterReadingAsAdmin(roomId, month, meterType, oldIndex, newIndex)` — admin nhập/sửa chỉ số
  điện, `recorded_by = 'admin'`, upsert theo `(room_id, month, meter_type)`. **Luôn khả dụng, không
  phụ thuộc `allow_tenant_meter_input`** — cờ đó chỉ mở thêm quyền cho tenant. Validate
  `newIndex >= oldIndex`. UI: mục "Chỉ số điện / nước" ở trang chi tiết phòng.
- `upsertWaterReadingAsAdmin(roomId, month, oldIndex, newIndex)` — chỉ hiện khi
  `water_calc_type = 'per_m3'`, upsert theo `(room_id, month)`.
- `generateInvoice(roomId, month)` — chạy `lib/billing/generate-invoice.ts`, xem BILLING.md §7.
  `qr_url` dựng bằng `buildVietQrUrl` với nội dung chuyển khoản `buildTransferContent(tên phòng, kỳ)`
  (VD "Phong 101 T11 2026", không dấu, ≤ 25 ký tự) — cron `/api/cron/auto-invoice` dùng cùng hàm.
  Sau khi tạo mới (không phải update) → `createNotification` type `invoice_created` cho các user
  của phòng đó.
- `markInvoicePaid(invoiceId)` — **ở `app/(admin)/room-invoices/actions.ts`** (dùng chung danh sách,
  chi tiết hóa đơn, trang phòng — issue #12). Chỉ đổi khi đang `unpaid`: `status = 'paid'`,
  `paid_at = now()` + `createNotification` type `invoice_paid` cho **thành viên lượt thuê của hóa đơn**
  (kể cả người đã trả phòng — quan trọng với hóa đơn quyết toán; bỏ người rời trước kỳ đó). Hóa đơn chưa
  gắn lượt thuê → tenant đang ở phòng. `generateInvoiceForRoom` cũng báo theo thành viên lượt thuê.
- `undoInvoicePaid(invoiceId)` — hoàn tác (nút "Hoàn tác" trên toast): chỉ khi đang `paid` → `unpaid`,
  `paid_at = null`, xoá thông báo `invoice_paid` của hóa đơn đó (service role).

## Admin — Chốt tháng (`app/(admin)/closing/actions.ts`, issue #11)
- `saveClosingReadings(roomId, month, readings)` — lưu chỉ số điện (1 hoặc 2 đồng hồ) + nước
  (nếu `per_m3`) của một phòng trong một lần, `recorded_by = 'admin'`. Validate hết bằng
  `validateMeterReading` rồi mới ghi; từ chối nếu kỳ đó đã có hóa đơn (sửa ở trang phòng).
- `generateInvoicesForRooms([{ roomId, month }])` — gọi lần lượt `generateInvoiceForRoom` (cùng
  logic + thông báo tenant như tạo từng phòng); một phòng lỗi không chặn phòng khác; trả về
  `{ created, failed }`.

- `addInvoiceCredit(roomId, month, name, amount)` / `deleteInvoiceCredit(creditId)` — khoản admin thiếu
  tenant cho phòng + kỳ admin chọn (`invoice_credits`, docs/BILLING.md § 5b). Từ chối khi kỳ không thuộc lượt thuê
  nào, đã quyết toán, hoặc khi hóa đơn kỳ đó đã thu tiền
  (paid, total > 0); kỳ đã có hóa đơn chưa thu/0 đ → trả `needsRegenerate` để admin tạo lại hóa đơn.
  `generateInvoiceForRoom`, cron và `settleTenancy` đọc khoản trừ + `carryIn` (`lib/invoice-credits.ts`) rồi
  `applyCredits`; tổng 0 đ → không QR, `status = 'paid'` ("không cần thu").

## Tenant — Meter input (`app/(tenant)/meter-input/actions.ts`)
- `submitTenantReadings({ single?, indoor?, outdoor?, water? })` — mỗi field là `{ oldIndex, newIndex }`.
  Chỉ chạy nếu `billing_config.allow_tenant_meter_input = true` cho phòng của user hiện tại.
  **Không nhận `month` từ client**: server tự tính kỳ = `billingMonthFor(billing_day)` theo giờ VN
  (cùng kỳ admin chốt). Chỉ số cũ lấy từ chỉ số mới kỳ trước (`previousNewIndex`), client chỉ được
  tự điền khi chưa có kỳ trước. Từ chối nếu kỳ đó đã có hóa đơn, nếu chỉ số điện kỳ đó do admin
  nhập, hoặc nếu `validateMeterReading` báo lỗi (mới < cũ, âm). Validate hết rồi mới ghi;
  `recorded_by = 'tenant'`, upsert theo unique key. Sửa được nhiều lần tới khi có hóa đơn
  (RLS migration 0008).

## Tenant — Extra fees (`app/(tenant)/extra-fees/actions.ts`)
- `declareExtraFee(month, feeName, amount, note?)` — luôn tạo với `status = 'pending'`,
  `created_by = auth.uid()`.
- `listMyExtraFees()` — xem trạng thái các fee mình đã khai (pending/approved/rejected).
- `cancelMyExtraFee(feeId)` — xoá fee do chính mình khai khi còn `declared`/`pending` (RLS
  migration 0009). `declareExtraFee` gửi thông báo cho admin, tìm admin qua `lib/people.ts →
  getAdminIds` (service role) vì RLS không cho tenant đọc dòng admin trong `users`.

## Tenant — Invoices (`app/(tenant)/invoices/actions.ts`)
- `listMyInvoices()`
- `getInvoiceDetail(id)` — kèm `qr_url` để hiển thị QR.

## Tenant — Gửi xe (`app/(tenant)/parking/actions.ts`)
- `createParkingRequest(plateNumber, scheduledAt, note?)` — insert `parking_requests` cho phòng
  của user hiện tại (`created_by = auth.uid()`), validate biển số + thời điểm phải ở tương lai,
  rồi `createNotification` type `general` cho mọi admin (non-blocking).
- `cancelParkingRequest(id)` — tenant tự hủy đăng ký của mình (RLS chặn xoá dòng của phòng khác).
- Không có action riêng cho lịch sử/dọn dữ liệu: trang `(admin)/parking-requests` tự query và tự
  xoá dòng quá 30 ngày trong Server Component (RLS cho admin xoá).

## Tenant — Hồ sơ (`app/(tenant)/profile/actions.ts`)
- `updateMyProfile(fullName, phone)` — update `full_name`/`phone` của chính dòng `users` hiện
  tại. Không nhận/ghi `role`/`room_id` (docs/RLS.md § users).
- `changeMyPassword(currentPassword, newPassword)` — xác thực lại bằng `signInWithPassword`
  trước (Supabase `updateUser` không tự hỏi mật khẩu cũ), rồi `supabase.auth.updateUser({ password })`.

## Notifications (dùng chung, `app/notifications/actions.ts`)
- `markNotificationRead(id)` — set `is_read = true` cho 1 thông báo (RLS chỉ cho sửa của chính mình).
- `markAllNotificationsRead()` — set `is_read = true` cho mọi thông báo chưa đọc của user hiện tại.
- Danh sách đọc thẳng trong Server Component `app/notifications/page.tsx` (RLS lọc theo user),
  không cần action riêng. Badge số chưa đọc ở `components/notification-bell.tsx`.

## Auth (`app/login/actions.ts`)
- `signInWithPassword(email, password)` — Supabase Auth, redirect theo role sau khi đăng nhập
  (`admin` → `/dashboard`, `tenant` → `/invoices`).
- `signOut()`
