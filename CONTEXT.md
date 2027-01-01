# CONTEXT.md — Nhật ký thay đổi

> File này ghi lại **những gì đã đổi và tại sao**, để bất kỳ ai (hoặc Claude ở phiên sau)
> đọc vào là hiểu ngay trạng thái hiện tại của dự án mà không phải lục lại toàn bộ lịch sử
> chat. Entry mới nhất ở TRÊN CÙNG. Mỗi khi có thay đổi đáng kể (thêm bảng, thêm tính năng,
> đổi quyết định thiết kế), thêm một entry mới — không sửa lại entry cũ trừ khi entry đó ghi
> sai sự thật.

Format mỗi entry:

```
## YYYY-MM-DD — Tiêu đề ngắn

- Đổi gì (gạch đầu dòng, ngắn gọn).

**Vì sao:** lý do/quyết định đứng sau thay đổi (đặc biệt nếu không hiển nhiên từ code).
**File liên quan:** danh sách file/thư mục chính đã đổi.
```

---

## 2027-01-01 — Sidebar cố định, thu gọn màn hình quản lý, phụ phí phải có số tiền khi duyệt

- Sidebar quản lý `sticky h-screen`, tự cuộn khi menu dài; header dính trên cùng (nút menu ở điện thoại luôn bấm được). Trước đó sidebar giãn theo chiều cao trang, "Đăng xuất" nằm tận cuối.
- Thu gọn: Tổng quan bỏ 3 ô số trùng với "Việc cần làm", mỗi nhóm hiện tối đa 4 dòng; Chốt tháng giảm khoảng trống; Cấu hình tính tiền thành bảng so sánh; form cấu hình phòng và trang Ngân hàng chia 2 cột; danh sách ngân hàng chỉ mở khi bấm vào ô tìm.
- Trang Gửi xe gồm cả đăng ký sắp tới và đã qua (trước chỉ có lịch sử).
- Duyệt phụ phí bắt buộc nhập số tiền (chặn ở cả nút và Server Action, `reviewExtraFee` trả `{ success, error }`).
- Danh sách phòng: phòng trống không còn báo "Thiếu" chỉ số. Chữ hiển thị "tenant" ở các màn hình đổi thành "người thuê".
- Tổng quan nhắc kỳ liền trước chưa lập hóa đơn (`missedBillingMonth`): Chốt tháng chỉ hiện kỳ hiện tại nên quên một kỳ là không thấy nữa.
- Việc tự lập hóa đơn (cron) lập cả kỳ bị trễ: kỳ đang chốt và kỳ liền trước, hễ đủ chỉ số là lập, không còn bỏ qua khi đã sang tháng mới. Báo đúng thành viên lượt thuê và báo quản lý. Bắt buộc có biến `CRON_SECRET` trên Vercel.
- Quyết toán 0 đ chờ hoàn cọc không tính là "còn nợ"; danh sách hóa đơn ghi "Chờ/Đã quyết toán".
- Chốt tháng không còn tràn ngang ở màn hình 1024–1240px, ô chỉ số không bị bóp.
- Trang chủ người thuê lấy tháng theo giờ VN. Xoá `lib/supabase/client.ts`, `listRoomInvites` (không nơi nào dùng). `scripts/create-admin.mjs` bắt buộc truyền email, mật khẩu.

**Vì sao:** các màn hình dài kéo sidebar dài theo; phụ phí duyệt không có số tiền bị bỏ qua khi tính hóa đơn nên mất khoản thu mà không báo.
**File liên quan:** `app/api/cron/auto-invoice/route.ts`, `docs/ENV.md`, `lib/billing/billing-cycle.ts`, `lib/invoice-filters.ts`, `components/{admin-shell,admin-mobile-menu}.tsx`, `app/(admin)/{dashboard,closing,billing-config,bank-info,parking-requests,extra-fees-review,room-invoices,rooms}/*`, `app/(tenant)/invoices/page.tsx`, `scripts/create-admin.mjs`.

---

## 2027-01-01 — Người mới có hóa đơn trong tháng quyết toán; xoá phòng + trang Lịch sử

- Người thuê mới bắt đầu được từ chính kỳ quyết toán của người cũ: hóa đơn tháng và hóa đơn quyết toán cùng phòng + kỳ (index một phần thay UNIQUE (room_id, month)), không dùng upsert nữa.
- Tách dữ liệu hai người trong kỳ chung: quyết toán xem theo lượt thuê (RLS), chỉ số lúc trả phòng lưu ở `tenancies.move_out_readings` và làm chỉ số đầu cho người sau, phụ phí có `tenancy_id` (trigger gán). Nhắc hóa đơn và số "đã xem" tính theo thành viên lượt thuê của hóa đơn.
- Xoá phòng ở tab Cấu hình: đã có hóa đơn → `deleted_at`, chuyển sang trang **Lịch sử** (menu trái, `/history`), khôi phục được; chưa có hóa đơn → xoá hẳn. Chặn khi còn người thuê. Tạo phòng mới trùng tên phòng đã xoá được.
- Thứ tự triển khai: chạy `0013` → deploy → chạy `0014`.

**Vì sao:** quyết toán không còn tính tiền kỳ cuối nên kỳ đó phải lập được hóa đơn cho người mới; chủ dự án muốn xoá phòng nhưng giữ hóa đơn cũ.
**File liên quan:** `supabase/migrations/{0013_shared_settlement_month_and_room_delete,0014_drop_invoices_room_month_unique}.sql`, `lib/billing/{settlement,credits,meter-reading,build-invoice-input}.ts`, `lib/{people,tenancies}.ts`, `app/(admin)/history/page.tsx`, `app/(admin)/rooms/{actions.ts,page.tsx}`, `app/(admin)/rooms/[roomId]/*`, `app/(admin)/{closing,room-invoices,dashboard,billing-config}/*`, `app/(tenant)/meter-input/*`, `app/api/cron/auto-invoice/route.ts`, `components/admin-nav.tsx`, `types/database.ts`, `docs/*`.

---

## 2027-01-01 — Khoản trừ chọn được tháng; quyết toán không tự cộng kỳ cuối

- Ô "Khoản trừ cho tenant" (trang phòng + Chốt tháng) có chọn tháng được trừ, kể cả tháng chưa tới; kỳ đang chốt đã thu tiền thì chọn sẵn kỳ kế tiếp. Danh sách ghi rõ từng khoản trừ vào kỳ nào.
- "Trả phòng": bỏ phần tự tính kỳ cuối (tiền phòng đủ tháng, điện, nước, chi phí cố định). Admin tự nhập các khoản (có nút nhanh Tiền phòng/Tiền điện/Tiền nước…). Chỉ số cuối không bắt buộc, chỉ lưu cho người thuê sau. Phụ phí chưa thu chỉ gợi ý để bấm thêm.
- Khoản trừ chưa dùng của lượt thuê (kể cả đặt cho tháng sau) tự cộng vào tiền hoàn lúc quyết toán; khoản của người cũ không trừ sang người thuê sau.
- Hóa đơn quyết toán không đè lên hóa đơn tháng đã lập: kỳ trùng thì lưu ở kỳ sau. Breakdown quyết toán mới chỉ có `settlement`; hóa đơn cũ vẫn hiện như trước.

**Vì sao:** chủ dự án muốn tự quyết số tiền thu khi trả phòng, và đặt khoản trừ cho tháng bất kỳ.
**File liên quan:** `lib/billing/{settlement,credits}.ts` (+ test), `lib/invoice-credits.ts`, `app/(admin)/closing/{actions.ts,credits-editor.tsx,closing-board.tsx,page.tsx,types.ts}`, `app/(admin)/rooms/[roomId]/{tenancy-actions.ts,settle-tenancy-dialog.tsx,page.tsx}`, `app/(admin)/dashboard/page.tsx`, `components/invoice-card.tsx`, `docs/{BILLING,SCHEMA,SERVER_ACTIONS}.md`.

---

## 2026-12-10 — Khoản trừ cho tenant (admin thiếu tenant) + trừ tiếp kỳ sau

- Bảng mới `invoice_credits` (migration `0012_invoice_credits.sql`, RLS: admin ghi, tenant chỉ xem kỳ trong lượt thuê mình) — khoản admin thiếu tenant theo phòng + kỳ, VD tenant ứng tiền sửa chữa.
- `lib/billing/credits.ts` (+ test, docs/BILLING.md § 5b): `applyCredits` chạy sau `calculateInvoice` — tổng = tiền thường − khoản trừ − phần chuyển từ kỳ trước; âm → tổng 0 đ, `carryOut` ghi trong `breakdown.credits` và hóa đơn kỳ sau cùng lượt thuê đọc làm `carryIn` (`lib/invoice-credits.ts`). Không chuyển sang lượt thuê khác.
- Hóa đơn 0 đ: không QR, tự `status = 'paid'` + `paid_at` ("Không cần thu") để không lọt vào còn nợ/badge/quá hạn; vẫn tạo lại được. Nhãn "Không cần thu" ở danh sách hóa đơn, Chốt tháng, trang phòng, phía tenant.
- Màn Chốt tháng: mỗi dòng có phần "Khoản trừ cho tenant" (thêm/xoá, chip gợi ý, báo phần chuyển từ kỳ trước); tiền dự tính trừ luôn, hiện "đã trừ … / còn … trừ kỳ sau". Trang phòng tab Kỳ này có cùng ô nhập cho kỳ hiện tại. Không đổi được khi hóa đơn kỳ đó đã thu tiền thật.
- `generateInvoiceForRoom`, cron, `settleTenancy` đều áp khoản trừ. Trả phòng: phần trừ còn dư cộng vào tiền hoàn cọc (`calculateSettlement` dùng `totalAmount − carryOut`).
- Đã chạy thử luồng thật với mock ghi dữ liệu: kỳ 12 tiền thường 2.405.000, khoản trừ 3.000.000 + chuyển từ kỳ trước 200.000 → hóa đơn 0 đ, không QR, "không cần thu", chuyển 795.000 đ sang kỳ sau. Migration chạy thử trên Postgres tạm.

**Vì sao:** chủ dự án cần ghi khoản mình thiếu người thuê ngay lúc chốt tháng và trừ dần nếu lớn hơn tiền tháng đó.
**File liên quan:** `supabase/migrations/0012_invoice_credits.sql`, `lib/billing/{credits,settlement}.ts`, `lib/billing/__tests__/credits.test.ts`, `lib/invoice-credits.ts`, `app/(admin)/closing/{actions.ts,credits-editor.tsx,closing-board.tsx,page.tsx,types.ts}`, `app/(admin)/rooms/[roomId]/{actions.ts,page.tsx,tenancy-actions.ts,settle-tenancy-dialog.tsx,generate-invoice-section.tsx}`, `app/(admin)/room-invoices/{page.tsx,[invoiceId]/page.tsx}`, `app/(tenant)/invoices/page.tsx`, `app/api/cron/auto-invoice/route.ts`, `components/invoice-card.tsx`, `types/database.ts`, `docs/{SCHEMA,RLS,BILLING,SERVER_ACTIONS}.md`.

---

## 2026-12-09 — Làm tròn tiền về đồng; thông báo hóa đơn gửi theo thành viên lượt thuê

- Phát hiện khi thử trả phòng Test trên production: hóa đơn quyết toán ra **4.341.622,5 đ** vì thuế 4,5% không làm tròn (lỗi có từ đầu, hóa đơn tháng cũng dính khi số không chẵn). Giờ mọi khoản tiền (điện gốc, thuế, phụ thu, nước m³) làm tròn về đồng gần nhất ngay khi tính (`lib/billing/round.ts → roundVnd`, docs/BILLING.md § 0), có test cho đúng ca thật (161.122,5 → 161.123). Hóa đơn đã tạo giữ nguyên snapshot; tạo lại thì làm tròn.
- Người đã trả phòng không nhận thông báo "Đã hoàn tất quyết toán" vì `markInvoicePaid` báo cho "tenant đang ở phòng" (họ đã bị gỡ). Giờ `markInvoicePaid` và `generateInvoiceForRoom` báo cho **thành viên lượt thuê của hóa đơn** (bỏ người rời trước kỳ đó); hóa đơn chưa gắn lượt thuê thì như cũ.

**Vì sao:** hóa đơn có số lẻ dưới 1 đồng (QR thì tự làm tròn → lệch với số in); người trả phòng là người cần biết quyết toán đã xong.
**File liên quan:** `lib/billing/{round,calculate-electricity,calculate-water}.ts`, `lib/billing/__tests__/calculate-{electricity,water}.test.ts`, `app/(admin)/room-invoices/actions.ts`, `app/(admin)/rooms/[roomId]/actions.ts`, `docs/{BILLING,SERVER_ACTIONS}.md`.

---

## 2026-12-08 — Lượt thuê, tiền cọc, trả phòng + quyết toán; tenant chỉ xem hóa đơn của lượt thuê mình

- **Lỗi lộ dữ liệu đã sửa:** trước đây RLS cho tenant xem mọi `invoices`/`extra_fees`/`meter_readings`/`water_readings` theo `room_id` → người thuê mới thấy toàn bộ hóa đơn, phụ phí, chỉ số của người thuê trước; người đã bị gỡ thì mất hết lịch sử của chính mình.
- Bảng mới `tenancies` (lượt thuê: ngày vào, kỳ đầu/cuối, cọc 1|2 tháng, ghi chú bàn giao, hóa đơn quyết toán) + `tenancy_members`; `invoices.tenancy_id`, `invoices.kind ('monthly'|'settlement')`. Migration `0011_tenancies.sql`: RLS SELECT 4 bảng trên đổi sang `tenant_can_see_room_month(room_id, month)`; `rooms_select` thêm phòng của lượt thuê cũ. Đã chạy thử trên Postgres tạm: người cũ thấy đúng kỳ của mình, người mới chỉ thấy từ kỳ đầu, bạn cùng phòng rời sớm chỉ thấy tới `until_month`, chặn 2 lượt thuê đang ở cùng phòng.
- Backfill (chủ dự án chọn): phòng đang có tenant → 1 lượt thuê, kỳ đầu = kỳ chứa ngày đăng ký sớm nhất của phòng; hóa đơn trước kỳ đó chỉ admin xem; cọc = null (admin chọn sau ở tab Người thuê).
- Quy trình mới ở trang phòng: **Nhận phòng** (ngày vào, cọc 1/2 tháng = giá phòng × tháng, kỳ đầu gợi ý `firstMonthForMoveIn`) → link mời (bắt buộc có lượt thuê) → **Trả phòng** (hộp thoại: ngày trả, chỉ số cuối, khoản bàn giao như tiền vệ sinh/sửa chữa/mất chìa khoá, ghi chú, tuỳ chọn trừ hóa đơn chưa thu vào cọc, xem trước quyết toán) → hóa đơn quyết toán. Có thẻ lượt thuê hiện tại + danh sách lượt thuê trước.
- Hóa đơn quyết toán (`lib/billing/settlement.ts`, có test; docs/BILLING.md § 9): kỳ cuối **tính đủ tháng** + khoản bàn giao + nợ cũ (nếu chọn) − cọc → "Hoàn lại tiền cọc" hoặc "Còn phải trả thêm". QR **chỉ khi còn phải trả**. `InvoiceCard` có phần quyết toán; nút "Đã quyết toán" (dùng chung `MarkPaidButton`).
- Người đã trả phòng vẫn đăng nhập, xem lại (chỉ đọc) hóa đơn + quyết toán của lượt thuê mình, có banner "Bạn đã trả phòng". Chỉ số cũ kỳ đầu của người mới đọc bằng service role (`getPreviousNewIndexes`) vì kỳ trước thuộc người cũ.
- Chốt tháng, dashboard ("cần tạo hóa đơn"), cron bỏ qua phòng trống / chưa tới kỳ đầu; tạo hóa đơn gán `tenancy_id`, không đè hóa đơn quyết toán.

**Vì sao:** chủ dự án cần quy trình trả phòng có quyết toán cọc + bàn giao, và hóa đơn kỳ trước không được lộ cho người thuê mới.
**File liên quan:** `supabase/migrations/0011_tenancies.sql`, `lib/billing/settlement.ts`, `lib/tenancies.ts`, `lib/people.ts`, `app/(admin)/rooms/[roomId]/{tenancy-actions.ts,start-tenancy-dialog.tsx,settle-tenancy-dialog.tsx,deposit-editor.tsx,page.tsx,actions.ts,invite-manager.tsx}`, `app/(admin)/rooms/actions.ts`, `app/register/actions.ts`, `app/(tenant)/{invoices,meter-input}/*`, `components/{invoice-card,tenant-shell}.tsx`, `components/ui/dialog.tsx`, `app/(admin)/{closing,dashboard,room-invoices}/*`, `app/api/cron/auto-invoice/route.ts`, `types/database.ts`, `docs/{SCHEMA,RLS,BILLING,SERVER_ACTIONS}.md`.

---

## 2026-12-01 — Ngân hàng: chọn theo tên + QR xem trước (issue #14)

- `lib/banks.ts` (+ test): danh sách tĩnh 33 ngân hàng phổ biến (BIN, mã viết tắt, tên ngắn, tên đầy đủ), `findBank` (theo BIN hoặc mã viết tắt — `bank_code` cũ có thể là "VCB"), `bankLabel`, `searchBanks` (không dấu). **BIN điền theo chuẩn NAPAS/VietQR nhưng chưa đối chiếu tự động được** (môi trường dev chặn `api.vietqr.io`) — nên kiểm tra lại bằng QR xem trước.
- Trang Ngân hàng: `BankPicker` (ô tìm + danh sách, ↑/↓/Enter) thay ô gõ mã BIN; mã đang lưu không có trong danh sách vẫn hiện để giữ nguyên. Tên chủ TK tự IN HOA không dấu khi gõ (`normalizeAccountName`, `lib/text.ts`); STK chỉ nhận số.
- QR xem trước (1.000 đ, "Kiem tra QR") dựng bằng `buildVietQrUrl`, cập nhật 600 ms sau khi ngừng gõ; ảnh lỗi → báo "Không tải được QR xem trước".
- `upsertBankInfo` trả `{ success, error }` thay vì throw, kiểm tra ngân hàng/STK/tên ở server, lưu BIN (mã cũ "VCB" lưu lại thành "970436").
- Thông tin chuyển khoản phía tenant (PaymentPanel) hiện tên ngân hàng thay vì mã.
- `lib/text.ts → stripDiacritics` dùng chung cho `buildTransferContent` và tên file ảnh QR (trước viết lặp; `lib/vietqr.ts` còn chứa ký tự dấu thô trong regex).

**Vì sao:** admin phải tự gõ mã BIN, gõ sai chỉ phát hiện khi tenant quét QR không được.
**File liên quan:** `lib/{banks,text,vietqr}.ts`, `lib/__tests__/banks.test.ts`, `app/(admin)/bank-info/{actions.ts,bank-info-form.tsx,bank-picker.tsx}`, `components/payment-panel.tsx`, `docs/SERVER_ACTIONS.md`.

---

## 2026-12-01 — Quản lý phòng: sửa/ngưng phòng, gỡ người thuê, trang phòng chia tab (issue #13)

- Server Actions mới trong `app/(admin)/rooms/actions.ts`: `updateRoom` (tên, giá thuê, số người — không đổi loại phòng), `setRoomActive` (ngưng/mở lại `is_active`, chặn ngưng khi còn người thuê), `removeTenantFromRoom` (`users.room_id = null`, có ConfirmDialog). `createRoom` trả `{ success, error, roomId }` thay vì throw, nhận thêm ngày chốt + cho tenant tự nhập.
- Thêm phòng: trang `/rooms/new` (bỏ form gập `add-room-section`), tạo xong chuyển sang tab Người thuê của phòng mới để tạo link mời.
- Trang phòng: header có badge trạng thái + nút chính theo kỳ hiện tại ("Chốt kỳ MM/YYYY" nếu chưa có hóa đơn, "Đã thu" nếu chưa thu). Tab qua `?tab=`: **Kỳ này** (chỉ số + tạo hóa đơn) / **Hóa đơn** / **Người thuê** (tài khoản + Gỡ khỏi phòng + link mời) / **Cấu hình** (thông tin phòng + cấu hình tính tiền + ngưng phòng). `GenerateInvoiceSection` có prop `section` để tách form tạo và danh sách.
- Gộp `/billing-config/[roomId]` vào tab Cấu hình; route cũ `redirect` sang `/rooms/[id]?tab=cau-hinh` (link cũ vẫn chạy). `updateBillingConfig` revalidate thêm trang phòng, `/rooms`, `/closing`.
- Danh sách phòng thêm cột: người thuê, chỉ số kỳ này (Đã có/Thiếu), hóa đơn kỳ này, ngày chốt; phòng ngưng có badge "Ngưng" và xuống cuối. Nút "Thêm phòng" ở header.
- Sửa lỗi nhỏ: nhãn của `Field` (Input/Select/MoneyInput) là `inline` nên nằm cùng dòng với ô nhập hẹp (`sm:w-48`) — thêm `block`.

**Vì sao:** đổi giá thuê/số người phải vào Supabase Studio (số người ảnh hưởng thẳng tiền nước), không gỡ được người đã trả phòng, trang phòng dài ~1.800px 4 khối xếp dọc, danh sách phòng thiếu thông tin vận hành.
**File liên quan:** `app/(admin)/rooms/{actions.ts,page.tsx,create-room-form.tsx,new/page.tsx}`, `app/(admin)/rooms/[roomId]/{page,generate-invoice-section,room-info-form,room-active-toggle,remove-tenant-button}.tsx`, `app/(admin)/billing-config/{page.tsx,[roomId]/page.tsx,[roomId]/actions.ts}`, `components/ui/field.tsx`, `docs/SERVER_ACTIONS.md`.

---

## 2026-12-01 — Danh sách hóa đơn admin: lọc, tổng, "Đã thu" + hoàn tác, ngày thu (issue #12)

- `/room-invoices` lọc theo **kỳ** (mặc định kỳ mới nhất có hóa đơn; "Mọi kỳ" = `?month=all`), **trạng thái** (chip), **phòng** — tất cả trong query string (`lib/invoice-filters.ts`, có test). Bỏ giới hạn 100 dòng để dòng tổng **Đã thu / Còn nợ** đúng với toàn bộ bộ lọc. Link "Còn phải thu" trên dashboard → `?month=all&status=unpaid` (mặc định kỳ mới nhất sẽ giấu nợ cũ).
- Nút **Đã thu** trên từng dòng danh sách, trang chi tiết hóa đơn admin và trang phòng (`room-invoices/mark-paid-button.tsx`): ConfirmDialog → toast có **Hoàn tác** (8 giây).
- `markInvoicePaid` / `undoInvoicePaid` chuyển về `app/(admin)/room-invoices/actions.ts` (bỏ bản cũ trong `rooms/[roomId]/actions.ts`). Chỉ đổi khi trạng thái đúng (bấm 2 lần không gửi 2 thông báo). Hoàn tác xoá thông báo `invoice_paid` đã gửi cho tenant.
- Migration `0010_invoices_paid_at.sql`: cột `invoices.paid_at` (SCHEMA Quyết định #13). Hiện "ngày dd/MM/yyyy" ở danh sách + chi tiết; hóa đơn đã thu trước migration ghi "trước khi có ghi nhận ngày thu". `formatVnDate` (mới, `lib/utils.ts`, có test) định dạng theo lịch VN — server UTC.
- Vùng bấm tối thiểu 40px: `Button`, ô nhập/select (`FIELD`), link tiêu đề trong `DataList`, `CopyButton`, chip lọc thêm `min-h-10`. Đo trên `/room-invoices` mobile: 0/8 phần tử bấm được thấp hơn 40px.

**Vì sao:** danh sách 100 dòng phẳng không lọc được; "đã thanh toán" chỉ bấm được ở trang phòng, bấm nhầm không sửa được, không biết ngày thu; nhiều nút mobile thấp hơn 36px.
**File liên quan:** `app/(admin)/room-invoices/*`, `app/(admin)/rooms/[roomId]/{actions.ts,generate-invoice-section.tsx,page.tsx}`, `app/(admin)/dashboard/page.tsx`, `lib/invoice-filters.ts`, `lib/utils.ts`, `lib/__tests__/{invoice-filters,utils}.test.ts`, `components/ui/{button,data-list,styles}.ts*`, `components/copy-button.tsx`, `supabase/migrations/0010_invoices_paid_at.sql`, `types/database.ts`, `docs/{SCHEMA,SERVER_ACTIONS}.md`.

---

## 2026-12-01 — Màn "Chốt tháng": nhập chỉ số + tạo hóa đơn mọi phòng trên một bảng (issue #11)

- Route mới `/closing` (menu Vận hành → "Chốt tháng"). Mỗi phòng một dòng (lg+, dạng bảng) / một thẻ (mobile): kỳ theo `billing_day`, chỉ số cũ tự điền (chỉ số mới kỳ trước; chưa có kỳ trước thì cho nhập), ô chỉ số mới (2 đồng hồ nếu `has_dual_meter`, thêm nước nếu `per_m3`), kWh, tổng tiền dự tính, trạng thái Thiếu chỉ số / Sẵn sàng / Đã tạo / Đã thu, nhãn "Chưa lưu" khi có nháp.
- Cảnh báo "Tăng >50% (trước N)" khi kWh kỳ này vượt 1,5 lần kỳ trước — `isConsumptionSpike` (mới, `lib/billing/meter-reading.ts`, có test). Chỉ cảnh báo, không chặn.
- Nút "Lưu chỉ số" theo dòng (`saveClosingReadings`) và "Tạo hóa đơn cho N phòng đã đủ chỉ số" (ConfirmDialog có tổng dự tính + cảnh báo nếu còn nháp chưa lưu → `generateInvoicesForRooms`, gọi lại `generateInvoiceForRoom`). Dòng đã có hóa đơn khoá ô nhập, link "Xem hóa đơn".
- Tiền dự tính tính trên client bằng chính `/lib/billing` (`buildInvoiceInput` + `calculateInvoice`), không viết công thức trong component.
- **Tách `lib/billing/build-invoice-input.ts`** (+ test): `selectEligibleExtraFees`, `toExtraFeeItems`, `otherFeesFromConfig`, `buildInvoiceInput`. Logic này trước viết lặp ở `generateInvoiceForRoom` và cron `/api/cron/auto-invoice` — giờ cả hai + màn Chốt tháng dùng chung. Không đổi công thức (docs/BILLING.md § 7, 7e).
- Dashboard: thẻ "Phòng cần tạo hóa đơn" và link trong khối Việc cần làm trỏ `/closing` (thay `#viec-can-lam` / trang phòng).
- Đã chạy thử luồng đầy đủ với mock Supabase ghi trong bộ nhớ: nhập → dự tính (đối chiếu tay 3 phòng: 1 đồng hồ + phụ phí, nước m³, 2 đồng hồ + phụ thu) → lưu → tạo hàng loạt → trạng thái "Đã tạo" với tổng khớp số dự tính.

**Vì sao:** việc đầu tháng (nhập chỉ số → tạo hóa đơn) nằm rải ở nhiều trang và phải làm từng phòng.
**File liên quan:** `app/(admin)/closing/*`, `lib/billing/build-invoice-input.ts`, `lib/billing/meter-reading.ts`, `lib/billing/__tests__/{build-invoice-input,meter-reading}.test.ts`, `app/(admin)/rooms/[roomId]/actions.ts`, `app/api/cron/auto-invoice/route.ts`, `app/(admin)/dashboard/page.tsx`, `components/admin-nav.tsx`, `docs/{BILLING,SERVER_ACTIONS}.md`.

---

## 2026-11-30 — Tenant: trạng thái phụ phí + hủy, menu gọn, hồ sơ có liên hệ chủ nhà (issue #10)

- `/extra-fees`: mỗi khoản đã khai hiện badge (Chờ duyệt / Đã duyệt / Từ chối — `declared` và `pending` đều là "Chờ duyệt" với tenant), số tiền đã duyệt, link "Nằm trong hóa đơn tháng …" (`extra_fees.invoice_id`). Khoản đang chờ có nút **Hủy** (ConfirmDialog) → Server Action `cancelMyExtraFee`. Form khai có chip chọn nhanh: Thêm người ở, Gửi thêm xe, Sửa chữa; "Đã gửi" thành toast.
- Hủy = xoá dòng (chưa có quyết định của admin nên không cần lịch sử). Migration `0009_extra_fees_tenant_cancel.sql`: policy DELETE cho tenant với fee của chính mình, phòng mình, status `declared`/`pending`. Đã chạy thử trên Postgres tạm: chỉ xoá được đúng trường hợp đó.
- **Sửa lỗi có sẵn:** `declareExtraFee` tìm admin bằng client RLS của tenant → luôn rỗng (tenant chỉ đọc được dòng `users` của mình) → admin chưa bao giờ nhận thông báo phụ phí mới. Giờ dùng `getAdminIds()` (service role).
- Menu tenant: "Nhập chỉ số" → "Chỉ số"; ẩn mục khi phòng tắt `allow_tenant_meter_input` (`TenantShell` thành async, tự đọc cờ). Nhãn `whitespace-nowrap` + padding nhỏ hơn để 5 mục đều 1 dòng ở 375px ("Trang chủ" của #5 từng xuống 2 dòng).
- `/profile` tenant: thẻ **Phòng của tôi** (tên phòng + họ tên người cùng phòng, KHÔNG SĐT/email) và **Liên hệ chủ nhà** (tên + SĐT + nút Gọi `tel:` / Nhắn Zalo `zalo.me`). Quyết định với chủ dự án: SĐT lấy từ `users.phone` của admin; admin sửa ở trang Ngân hàng (mục mới "Liên hệ hiển thị cho tenant", action `updateMyContact`). Không có SĐT hợp lệ → "Chủ nhà chưa cập nhật số điện thoại".
- `lib/people.ts` (service role, chỉ đúng cột cần): `getLandlordContacts`, `getRoommateNames`, `getAdminIds` — chỗ duy nhất tenant đọc thông tin người khác trong `users`; không nới RLS `users`. `lib/contact.ts` (+ test): chuẩn hoá SĐT VN, link Gọi/Zalo.
- `getCurrentProfile` bọc `React.cache` — layout, shell và page gọi chung một lần truy vấn mỗi request.

**Vì sao:** tenant không biết phụ phí đã khai được duyệt chưa, bao nhiêu tiền, khai nhầm không hủy được; menu 5 mục chữ xuống dòng và hiện cả mục không dùng được; tenant không có cách liên hệ chủ nhà trong app.
**File liên quan:** `app/(tenant)/extra-fees/*`, `app/(tenant)/profile/page.tsx`, `app/(admin)/bank-info/*`, `components/{tenant-nav,tenant-shell}.tsx`, `lib/{people,contact,auth}.ts`, `lib/__tests__/contact.test.ts`, `supabase/migrations/0009_extra_fees_tenant_cancel.sql`, `docs/{SCHEMA,RLS,SERVER_ACTIONS}.md`.

---

## 2026-11-30 — Trang chủ tenant "Cần thanh toán", QR + thông tin chuyển khoản có Copy (issue #9)

- Trang chủ tenant (`/invoices`) mở đầu bằng hero clay **Cần thanh toán**: tổng tiền còn nợ (chữ lớn), từng hóa đơn chưa trả (cũ nhất trước) với kỳ, hạn đóng / "Quá hạn từ …" (đỏ) và nút "Xem QR & thanh toán". Không nợ → "Không có khoản nào cần trả". Biểu đồ/thẻ số xuống dưới. Bỏ mục "Chưa thanh toán" riêng.
- Chi tiết hóa đơn chưa trả: `components/payment-panel.tsx` lên trước bảng tính tiền — số tiền, hạn đóng, QR, nút **Lưu ảnh QR** (tải blob, CORS lỗi thì mở tab mới), và ngân hàng / STK / chủ TK / số tiền / nội dung, mỗi dòng có **Copy** (`components/copy-button.tsx` + toast). QR lỗi → ẩn ảnh, báo "Không tải được mã QR", vẫn còn phần chữ. Bắt cả lỗi xảy ra **trước khi hydrate** (kiểm tra `complete && naturalWidth === 0` khi mount) — chỉ `onError` thì bị lỡ.
- Thông tin chuyển khoản đọc ngược từ `qr_url` đã lưu (`parseVietQrUrl`, `lib/payment.ts → transferInfoFor`) để chữ luôn khớp mã QR; hóa đơn không có QR thì lấy `bank_info` hiện tại.
- Nội dung chuyển khoản của QR mới: `buildTransferContent(tên phòng, kỳ)` → "Phong 101 T11 2026" (không dấu, ≤ 25 ký tự) thay cho "Chuyen khoan qua QR" cố định — chủ nhà nhìn sao kê biết tiền phòng nào, kỳ nào. Hóa đơn cũ giữ nội dung cũ cho tới khi tạo lại.
- Hạn đóng = `invoiceDueDate` (ngày chốt kỳ kế tiếp, mới trong `billing-cycle.ts`), cùng mốc với "quá hạn" của #8; nhãn từ `dueLabelFor` (`lib/payment.ts`). Có test.
- `InvoiceCard`: dòng điện "Tiền điện — 100 kWh × 3.500 đ" + dòng phụ "Chỉ số 1.640 → 1.740" (2 đồng hồ: trong/ngoài). Prop `qrOnlyWhenPrinting` — khi đã có PaymentPanel, QR trong thẻ chỉ hiện lúc in.
- Nút "Tải hóa đơn (PDF)" trên mobile thu thành icon + "PDF". `Button` thêm prop `compact` (bỏ `min-w-[6rem]`; `cn` không merge class nên truyền `min-w-0` không đè được).

**Vì sao:** tenant mở app chủ yếu để trả tiền nhưng phải qua biểu đồ và thêm một lần bấm mới thấy QR, QR nằm dưới bảng chi tiết, và tenant hay mở app trên chính điện thoại dùng để chuyển khoản nên không quét được QR.
**File liên quan:** `app/(tenant)/invoices/page.tsx`, `app/(tenant)/invoices/[invoiceId]/{page,download-invoice-button}.tsx`, `components/{payment-panel,copy-button,invoice-card}.tsx`, `components/ui/button.tsx`, `lib/{vietqr,payment}.ts`, `lib/billing/billing-cycle.ts`, `lib/__tests__/{vietqr,payment}.test.ts`, `app/(admin)/rooms/[roomId]/actions.ts`, `app/api/cron/auto-invoice/route.ts`, `docs/SERVER_ACTIONS.md`.

---

## 2026-11-30 — Dashboard admin: "Còn phải thu", Việc cần làm, menu nhóm + badge (issue #8)

- Dashboard mở đầu bằng hero clay nhỏ (skill §2): lời chào + số việc cần làm + thẻ **Còn phải thu** (tổng `total_amount` mọi hóa đơn `unpaid`, số phòng, số hóa đơn) link tới `/room-invoices?status=unpaid`.
- Khối **Việc cần làm** (`#viec-can-lam`) ngay sau hero: phòng cần tạo hóa đơn, phụ phí chờ duyệt (3 cái cũ nhất + link xem tất cả), hóa đơn quá hạn. Thay mục "Cần tạo hóa đơn" cuối trang (`#can-tao-hoa-don` của #5 không còn).
- "Quá hạn" = `isInvoiceOverdue` (mới, `lib/billing/billing-cycle.ts`, có test): còn `unpaid` khi phòng đã sang kỳ chốt mới. Schema không có hạn thanh toán nên lấy mốc này (docs/BILLING.md § 7d).
- Thẻ số còn 3 (phòng hoạt động, phụ phí chờ duyệt, phòng cần tạo hóa đơn), `grid-cols-3` cả mobile.
- Dashboard tách truy vấn: hóa đơn `unpaid` và cặp (phòng, kỳ) không giới hạn số dòng; chart chỉ lấy 200 dòng gần nhất.
- `MiniBarChart` (dùng chung tenant): hiện giá trị kỳ mới nhất, tooltip khi hover **hoặc focus bàn phím**, nhãn tháng `MM/YY`, `value: null` = tháng chưa có dữ liệu (cột nét đứt), khác với 0. Dashboard admin truyền `null` cho tháng không có hóa đơn.
- Menu admin chia nhóm **Vận hành** (Tổng quan, Hóa đơn, Duyệt phụ phí, Gửi xe) / **Thiết lập** (Phòng trọ, Cấu hình tính tiền, Ngân hàng), có icon, badge số trên Hóa đơn (chưa thanh toán) và Duyệt phụ phí. `AdminShell` thành async, tự đếm (lỗi → 0). "Lịch sử đăng ký xe" đổi tên menu thành "Gửi xe".
- `/room-invoices` có bộ lọc tối thiểu `?status=unpaid|paid` (chip Tất cả / Chưa thanh toán / Đã thanh toán). Lọc đầy đủ + tổng: issue #12.

**Vì sao:** 4 thẻ số đều là số đếm, thiếu số tiền còn phải thu; việc cần xử lý nằm cuối trang sau biểu đồ; biểu đồ không có giá trị/năm và tháng thiếu dữ liệu trông như 0; sidebar 7 mục ngang hàng, không icon/số đếm.
**File liên quan:** `app/(admin)/dashboard/page.tsx`, `app/(admin)/room-invoices/page.tsx`, `components/admin-nav.tsx`, `components/admin-shell.tsx`, `components/admin-mobile-menu.tsx`, `components/tenant-dashboard-charts.tsx`, `lib/billing/billing-cycle.ts`, `lib/billing/__tests__/billing-cycle.test.ts`, `docs/BILLING.md`.

---

## 2026-11-30 — Bộ component dùng chung + chốt radius/shadow (issue #7)

- `components/ui/` thêm: `Select`, `Checkbox`, `MoneyInput` (hiện `150.000 đ`, gửi số nguyên qua `<input type="hidden" name>`, giữ vị trí con trỏ khi gõ giữa chuỗi), `Card`/`CardHeader`, `PageHeader` (tiêu đề, mô tả, hành động chính, link quay lại), `ConfirmDialog` (`<dialog>` native + `showModal()` → focus trap/Esc sẵn), `Toast` (`ToastProvider` ở `app/layout.tsx`, `useToast().toast({ message, tone, action })`), `DataList` (thẻ < md, `<table>` ≥ md, server-safe), `StatusBadge` (thay `Badge`, nhãn VN mặc định trong `STATUS_LABEL_VI`, thêm trạng thái `declared`). `Field` + `styles.ts` (`RADIUS`, `FOCUS_RING`, `FIELD`) để mọi control cùng class.
- `lib/money.ts` (+ test): `formatMoneyInput`, `parseMoneyInput`, `caretAfterFormat`.
- `Button` thêm variant `danger`.
- **Chốt radius**: `rounded-xl` cho mọi thứ hình chữ nhật (card, hàng danh sách, ô nhập, nút, dialog, toast); `rounded-full` cho pill; `rounded-2xl/3xl` chỉ cho clay hero. Đã thay hết `rounded-lg` trong `app/` + `components/`.
- **Chốt shadow**: card/danh sách/bảng trong luồng trang chỉ có viền, không shadow (kể cả hover); `shadow-sm` chỉ cho lớp nổi (dialog, toast, tooltip, drawer, bottom nav) + login hero. Đã bỏ `shadow-sm` khỏi các card tenant/dashboard.
- Áp dụng: Phòng (danh sách + form tạo + chi tiết phòng), Hóa đơn admin, Cấu hình tính tiền, Duyệt phụ phí. Xác nhận bằng `ConfirmDialog` cho Thu hồi link, Từ chối phụ phí, Xác nhận đã thanh toán. Dòng "Đã lưu…" cố định → toast.
- `focus-visible:ring` thêm cho `SignOutButton`, nút xoá dòng phí, chip gợi ý phí, nút huỷ gửi xe, nút trong danh sách thông báo, link điều hướng admin/tenant, chuông thông báo.
- Cập nhật skill ui-design: §1 (radius, shadow), §7 (bảng "cần gì → dùng component nào"), `components.md`, comment `borderRadius` trong `palette.md`.

**Vì sao:** class card/tiêu đề/bảng viết tay lặp ở từng trang nên lệch nhau (39 `rounded-lg` vs 29 `rounded-xl`, card lúc có shadow lúc không); ô tiền hiện "150000"; hành động khó hoàn tác không có xác nhận. Chưa gắn "Hoàn tác" vào hành động nào — `Toast` đã hỗ trợ `action`, sẽ dùng ở #12 (xác nhận đã thu + hoàn tác).
**File liên quan:** `components/ui/*`, `lib/money.ts`, `lib/__tests__/money.test.ts`, `app/layout.tsx`, `app/(admin)/{rooms,room-invoices,billing-config,extra-fees-review}/**`, `components/{sign-out-button,admin-nav,tenant-nav,notification-bell,admin-mobile-menu}.tsx`, `.claude/skills/ui-design/**`.

---

## 2026-11-30 — loading/error/not-found cho admin, tenant, thông báo (issue #6)

- `app/(admin)/loading.tsx`, `app/(tenant)/loading.tsx`: skeleton theo bố cục trang (thẻ số/danh sách card), hiện bên trong shell. `app/notifications/loading.tsx` dùng lại skeleton tenant.
- `app/(admin)/error.tsx`, `app/(tenant)/error.tsx`, `app/notifications/error.tsx`: dùng chung `components/route-error.tsx` — thông báo tiếng Việt, mã lỗi (`digest`), nút "Thử lại" (`reset()`) và "Về trang chủ".
- `app/not-found.tsx`: 404 tiếng Việt, link "Về trang chủ" trỏ `/` (app/page.tsx tự chuyển theo role) nên không gọi Supabase. `notFound()` trong route group hiện trang này (không kèm shell).
- `components/ui/skeleton.tsx` (`Skeleton`, `LoadingRegion` có `role="status"`). Skeleton **tĩnh**, không `animate-pulse` — theo skill ui-design §1 (không animation lặp vô hạn).

**Vì sao:** chưa có file nào trong 3 loại này nên khi Supabase chậm/lỗi người dùng thấy trang trắng hoặc lỗi mặc định tiếng Anh của Next.
**File liên quan:** `app/(admin)/{loading,error}.tsx`, `app/(tenant)/{loading,error}.tsx`, `app/notifications/{loading,error}.tsx`, `app/not-found.tsx`, `components/route-error.tsx`, `components/ui/skeleton.tsx`.

---

## 2026-11-30 — Sửa nhỏ dashboard/hóa đơn/tenant nav (issue #5)

- Dashboard admin: thẻ "Hóa đơn chưa thanh toán" trỏ `/room-invoices`; thẻ "Phòng cần tạo hóa đơn" cuộn tới mục `#can-tao-hoa-don` trên cùng trang (sẽ đổi sang màn Chốt tháng ở #11). 4 thẻ số xếp `grid-cols-2` trên mobile.
- `/room-invoices`: nút **Gửi** chỉ hiện với hóa đơn `unpaid`; `sendInvoiceToUnseenTenants` cũng từ chối hóa đơn đã thanh toán.
- `formatDelta` (chart tenant) format số bằng `toLocaleString("vi-VN")` (VD `-146.300`).
- Tenant: tab `/invoices` đổi tên "Hóa đơn" → "Trang chủ" (icon nhà), tiêu đề trang "Tổng quan" → "Trang chủ" cho khớp.

**Vì sao:** link thẻ dashboard trỏ sai trang, gửi lại hóa đơn đã trả là thừa, số chênh lệch khó đọc, tên tab và tiêu đề trang tenant không khớp nhau.
**File liên quan:** `app/(admin)/dashboard/page.tsx`, `app/(admin)/room-invoices/page.tsx`, `app/(admin)/room-invoices/actions.ts`, `components/tenant-dashboard-charts.tsx`, `components/tenant-nav.tsx`, `app/(tenant)/invoices/page.tsx`.

---

## 2026-11-30 — Tenant nhập chỉ số theo kỳ chốt, sửa được tới khi có hóa đơn (issue #4)

- `/meter-input` của tenant dùng `billingMonthFor(billing_day)` thay cho tháng lịch → cùng kỳ với admin nhập chỉ số/tạo hóa đơn. Tiêu đề ghi "Chỉ số cho kỳ MM/YYYY".
- Thêm `vietnamToday()` trong `lib/billing/billing-cycle.ts` và đổi mặc định `today` của `billingMonthFor`/`billingCycleDate` sang ngày VN (UTC+7). Server Vercel chạy UTC còn form admin chạy trình duyệt giờ VN → trước đây 00:00–07:00 ngày chốt hai bên ra hai kỳ khác nhau. Cron cũng dùng `vietnamToday()`.
- `lib/billing/meter-reading.ts` (mới, có test): `previousNewIndex` (chuyển từ form admin sang dùng chung), `validateMeterReading`.
- Form tenant: ô chỉ số cũ tự điền bằng chỉ số mới kỳ trước và khoá (`readOnly`); hiện "Tiêu thụ: X kWh/m³" khi gõ; báo lỗi + khoá nút khi mới < cũ. Sửa lại được nhiều lần; khoá khi kỳ đã có hóa đơn hoặc admin đã nhập chỉ số kỳ đó.
- Server Action mới `submitTenantReadings` thay `submitMeterReading`/`submitWaterReading`: không nhận `month` từ client, tự tính kỳ và chỉ số cũ, validate hết rồi mới ghi.
- Migration `0008_tenant_update_readings_until_invoiced.sql`: policy UPDATE của `meter_readings`/`water_readings` cho tenant sửa dòng phòng mình khi kỳ đó chưa có `invoices` (meter_readings: chỉ dòng `recorded_by = 'tenant'`). Đổi quyết định cũ "tenant không tự sửa" trong docs/RLS.md.
- `Input` dùng chung thêm style `read-only:`.

**Vì sao:** VD phòng chốt ngày 10, tenant nhập 03/12 → lưu vào kỳ 12/2026 trong khi admin đang chốt 11/2026 → tạo hóa đơn báo thiếu chỉ số. Tenant gõ nhầm thì khoá cả tháng do RLS cấm UPDATE.
**File liên quan:** `lib/billing/billing-cycle.ts`, `lib/billing/meter-reading.ts`, `lib/billing/__tests__/`, `app/(tenant)/meter-input/`, `app/(admin)/rooms/[roomId]/meter-reading-section.tsx`, `app/api/cron/auto-invoice/route.ts`, `components/ui/input.tsx`, `supabase/migrations/0008_tenant_update_readings_until_invoiced.sql`, `docs/{SCHEMA,RLS,BILLING,SERVER_ACTIONS}.md`.

---

## 2026-11-30 — /notifications có shell theo role (issue #3)

- Tách phần khung của 2 layout thành `components/admin-shell.tsx` (`AdminShell`: sidebar desktop + drawer mobile) và `components/tenant-shell.tsx` (`TenantShell`: header + top tabs desktop + bottom nav mobile). Layout `(admin)`/`(tenant)` giờ chỉ còn `requireRolePage` + shell.
- Thêm `app/notifications/layout.tsx`: lấy profile, chưa đăng nhập thì về `/login`, rồi bọc trang bằng `AdminShell` hoặc `TenantShell` theo role. Bỏ link "← Quay lại" và padding riêng của trang (shell đã lo).
- Giữ `/notifications` là một route dùng chung (không tách thành 2 route) để link trong `NotificationBell` và `targetHref` không phải đổi.

**Vì sao:** `app/notifications/` nằm ngoài route group nên mở thông báo là mất toàn bộ điều hướng. Shell không tự kiểm tra role — nơi dùng phải kiểm tra trước (layout route group dùng `requireRolePage`, `/notifications` dùng `getCurrentProfile`).
**File liên quan:** `components/admin-shell.tsx`, `components/tenant-shell.tsx`, `app/(admin)/layout.tsx`, `app/(tenant)/layout.tsx`, `app/notifications/layout.tsx`, `app/notifications/page.tsx`.

---

## 2026-11-30 — Bổ sung token màu Tailwind, bỏ xám lạnh (issue #2)

- `tailwind.config.ts` thêm `brand-300/800`, `neutral-300/500/700/800` (tông ấm, nội suy từ các bước có sẵn), `warning-200/700`, `error-200/700`. Cập nhật bảng trong `.claude/skills/ui-design/references/palette.md`.
- Bỏ `shadow-xs` (Tailwind 3.4 không có; card đã có border nên không cần shadow) và `backdrop-blur-xs`.
- Placeholder của `Input` đổi `neutral-400` → `neutral-500` (`#79705E`, 4.9:1 trên nền trắng, đạt WCAG AA); `neutral-400` giờ chỉ dùng cho chữ disabled/trang trí.

**Vì sao:** 8 class màu/shadow không sinh CSS, còn `neutral-300/500/700/800` rơi về xám lạnh mặc định của Tailwind (VD `#737373`), lệch palette ấm. Đã kiểm tra bằng script quét mọi class màu/shadow/blur trong `app/` + `components/` rồi so với CSS Tailwind sinh ra: 0 class thiếu, 0 giá trị xám mặc định.
**File liên quan:** `tailwind.config.ts`, `.claude/skills/ui-design/references/palette.md`, `.claude/skills/ui-design/references/components.md`, `components/ui/input.tsx`, `components/live-date-time.tsx`, `app/(tenant)/parking/page.tsx`, `app/(tenant)/extra-fees/page.tsx`, `app/(admin)/extra-fees-review/review-list.tsx`.

---

## 2026-11-30 — Header mobile gọn lại, bỏ đồng hồ chạy giây (issue #1)

- Header tenant trên mobile chỉ còn logo + tên nhà (1 dòng, `truncate`) + chuông thông báo. Bỏ `LiveDateTime` khỏi header tenant. Nút "Đăng xuất" chuyển vào trang Hồ sơ (`/profile`); ở `md+` header vẫn giữ nút này.
- Header admin mobile: tên nhà `truncate` 1 dòng; `LiveDateTime` chỉ hiện ở `md+` và không hiện giây (interval 15s thay vì 1s).
- `LiveDateTime` bỏ `animate-ping` (mọi variant, kể cả trang login/register) và `animate-pulse` của placeholder — thay bằng chấm tĩnh.
- `SignOutButton` thêm variant `outline` (nút secondary theo components.md).

**Vì sao:** ở viewport 375px trang tenant rộng 401px (tràn ngang), tên nhà xuống 3 dòng, nút Đăng xuất bị cắt; animation lặp vô hạn trái skill ui-design §1. Đã kiểm tra bằng Playwright ở 375px trên bản sao layout (không auth): tenant 401→375px, tên nhà 3→1 dòng, 0 animation vô hạn trong header.
**File liên quan:** `app/(tenant)/layout.tsx`, `app/(admin)/layout.tsx`, `app/(tenant)/profile/page.tsx`, `components/live-date-time.tsx`, `components/sign-out-button.tsx`.

---

## 2026-09-30 — Chart trên dashboard admin

- `app/(admin)/dashboard/page.tsx` thêm 3 chart: tổng tiền hóa đơn 6 tháng, điện tiêu thụ (kWh) toàn nhà 6 tháng, tiến độ thu tiền của tháng có hóa đơn mới nhất. Tái dùng `MiniBarChart` của tenant (CSS thuần), không thêm thư viện.
- Cửa sổ 6 tháng kết thúc ở tháng có hóa đơn mới nhất (không phải tháng hiện tại) vì kỳ hóa đơn thường là tháng trước; tháng thiếu dữ liệu hiện 0.

**Vì sao:** admin cần nhìn nhanh xu hướng doanh thu/điện và còn bao nhiêu tiền chưa thu.
**File liên quan:** `app/(admin)/dashboard/page.tsx`.

---

## 2026-09-30 — Admin xem hóa đơn + gửi cho tenant chưa xem

- Trang mới `/room-invoices` (menu "Hóa đơn"): danh sách hóa đơn mọi phòng, hiện "Đã xem X/Y" và nút **Gửi** khi còn tenant chưa xem; `/room-invoices/[invoiceId]` xem chi tiết.
- "Đã xem" = tenant có thông báo của hóa đơn đó với `is_read = true`. Trang chi tiết hóa đơn tenant giờ tự đánh dấu đã đọc các thông báo của hóa đơn khi mở (trước đây chỉ đánh dấu khi bấm từ danh sách thông báo).
- Server Action `sendInvoiceToUnseenTenants` tạo thêm thông báo `invoice_created` cho tenant chưa xem (không thêm cột/bảng/migration mới, không gửi email/Zalo).
- Tách `components/invoice-card.tsx` dùng chung cho tenant và admin. Thông báo hóa đơn của admin giờ trỏ tới `/room-invoices/[id]` thay vì `/rooms`.
- Route admin đặt `/room-invoices` vì `/invoices` đã là của tenant (route group cùng chung URL).

**Vì sao:** admin cần nhắc tenant chưa xem hóa đơn mà không phải nhắn ngoài app; tận dụng `notifications` sẵn có thay vì thêm bảng theo dõi. Admin đọc thông báo của người khác bằng service role vì RLS chỉ cho xem của chính mình.
**File liên quan:** `app/(admin)/room-invoices/`, `components/invoice-card.tsx`, `components/admin-nav.tsx`, `app/(tenant)/invoices/[invoiceId]/page.tsx`, `app/notifications/page.tsx`.

---

## 2026-09-21 — Hóa đơn tenant: hiện chỉ số điện, QR gọn hơn, in A5

- Trang `app/(tenant)/invoices/[invoiceId]/page.tsx`: dòng "Tiền điện" hiện thêm
  `(chỉ số mới - chỉ số cũ)` — 1 đồng hồ hiện `newIndex - oldIndex`, 2 đồng hồ hiện cả
  trong nhà lẫn ngoài trời. Thêm `oldIndex`/`newIndex` (và `indoor`/`outdoor`) vào
  `SingleMeterBreakdown`/`DualMeterBreakdown` (`lib/billing/types.ts`,
  `lib/billing/calculate-electricity.ts`) để có dữ liệu hiển thị — không đổi công thức tính tiền,
  chỉ pass-through input gốc vào output. Đã cập nhật `docs/BILLING.md` §1-2.
- `lib/vietqr.ts`: đổi template mặc định `compact2` → `qr_only` — VietQR không còn vẽ khung tên
  người nhận/số tài khoản đè lên ảnh QR (ảnh cũ bị chê "xấu"). `accountName` vẫn được gửi vì đó là
  dữ liệu mã hoá trong QR (ngân hàng đọc khi quét), chỉ là không hiển thị trên ảnh nữa.
- `addInfo` khi build QR đổi từ `"Tien tro <ten phong> <thang>"` thành cố định
  `"Chuyen khoan qua QR"` (`app/(admin)/rooms/[roomId]/actions.ts`) — nội dung chuyển khoản bên
  ngân hàng không còn lộ "tiền trọ".
- CSS in (`app/globals.css`) đổi `@page` sang khổ A5.
- Nút "Tải hóa đơn (PDF)" tạm đổi `document.title` thành `<tên phòng>-<tháng>` trước khi
  `window.print()` (khôi phục lại sau khi in xong qua sự kiện `afterprint`) — trình duyệt dùng
  `document.title` làm tên file gợi ý khi chọn "Save as PDF".

**Vì sao:** ảnh QR mặc định của VietQR (template `compact2`) vẽ thêm khung tên/số tài khoản trông
rối; nội dung chuyển khoản cũ để lộ "tiền trọ" không mong muốn; tenant cần thấy chỉ số điện cũ/mới
để đối chiếu công tơ; hóa đơn tải về cần gọn (A5) và tên file rõ ràng để tenant lưu trữ theo
phòng/tháng.
**Lưu ý còn hạn chế:** phần header/footer mặc định của trình duyệt khi in (URL, ngày giờ, số
trang) là tuỳ chọn "Headers and footers" trong hộp thoại in của trình duyệt, trang web không có
API để tự tắt — tenant cần bỏ tick mục đó khi in nếu muốn PDF sạch hoàn toàn.
**File liên quan:** `app/(tenant)/invoices/[invoiceId]/page.tsx`,
`app/(tenant)/invoices/[invoiceId]/download-invoice-button.tsx`, `lib/vietqr.ts`,
`lib/billing/types.ts`, `lib/billing/calculate-electricity.ts`,
`app/(admin)/rooms/[roomId]/actions.ts`, `app/globals.css`, `docs/BILLING.md`, `PROJECT.md`

---

## 2026-09-18 — Trang hồ sơ tenant: đổi mật khẩu + sửa thông tin cá nhân

- Thêm `app/(tenant)/profile/` (page + actions + 2 form) — tenant tự sửa `full_name`/`phone` và
  tự đổi mật khẩu, thêm mục "Hồ sơ" vào `components/tenant-nav.tsx`.
- `updateMyProfile` ghi thẳng vào bảng `users` (cùng dòng admin đang query ở trang chi tiết
  phòng) nên **admin thấy thông tin tenant vừa sửa ngay, không cần đồng bộ gì thêm** — đây vốn
  là một query trực tiếp, không cache riêng.
- Migration `0007_users_tenant_self_update.sql`: thêm RLS policy cho tenant UPDATE dòng `users`
  của chính mình — trước đó chỉ admin UPDATE được. Không enforce whitelist cột ở DB (trigger),
  theo đúng cách `notifications_update` đã làm: RLS là lớp phòng thủ thứ hai, Server Action chỉ
  ghi đúng 2 field cho phép.
- `changeMyPassword` phải tự `signInWithPassword` lại bằng mật khẩu hiện tại trước khi gọi
  `auth.updateUser({password})`, vì Supabase không tự đòi mật khẩu cũ khi đổi.
- Không thêm field CMND/địa chỉ/email — chưa có yêu cầu, schema `users` hiện chỉ có
  `full_name`/`phone` (SCHEMA.md Quyết định #9).

**Vì sao:** tenant trước đó không có nơi tự cập nhật thông tin/đổi mật khẩu sau khi admin tạo
tài khoản qua link mời — phải nhờ admin sửa hộ trong Supabase Dashboard.
**File liên quan:** `app/(tenant)/profile/`, `components/tenant-nav.tsx`, `lib/auth.ts`
(`getCurrentProfile` giờ select thêm `phone`), `supabase/migrations/0007_users_tenant_self_update.sql`,
`docs/SCHEMA.md`, `docs/RLS.md`, `docs/SERVER_ACTIONS.md`.

## 2026-09-13 — Admin nhập được chỉ số điện/nước (trước đó tắt quyền tenant là bế tắc)

- **Lỗ hổng**: `billing_config.allow_tenant_meter_input = false` thì tenant không thấy trang nhập
  chỉ số, mà phía admin CHƯA có chỗ nào nhập — không bảng nào trong app ghi `meter_readings`/
  `water_readings` ngoài trang tenant (`upsertMeterReading`/`upsertWaterReading` trong
  SERVER_ACTIONS.md chỉ là dự kiến, chưa có code). Hệ quả: phòng tắt cờ đó thì `generateInvoiceForRoom`
  luôn trả "Thiếu chỉ số điện của tháng này" và không bao giờ tạo được hóa đơn.
- **Thêm 2 Server Action** `upsertMeterReadingAsAdmin` / `upsertWaterReadingAsAdmin` trong
  `app/(admin)/rooms/[roomId]/actions.ts` (`recorded_by = 'admin'`, upsert theo unique key sẵn có,
  validate `new_index >= old_index`) + mục **"Chỉ số điện / nước"** ở trang chi tiết phòng, nằm
  TRƯỚC mục Hóa đơn: chọn tháng (mặc định theo `billing_day` của phòng, giống ô tháng của form tạo
  hóa đơn), nhập 1 hoặc 2 đồng hồ tuỳ `has_dual_meter`, có thêm phần nước nếu `water_calc_type =
  'per_m3'`. Chỉ số cũ tự gợi ý bằng chỉ số mới của tháng gần nhất trước đó.
- Quyền của admin KHÔNG phụ thuộc `allow_tenant_meter_input` — cờ đó chỉ mở thêm quyền cho tenant
  (SCHEMA.md Quyết định #3). Đã ghi rõ câu này trong help text của checkbox ở `billing-config`.
- Form dùng `key={month}` để remount khi đổi tháng — `defaultValue` của input không tự cập nhật
  theo prop, nếu không remount thì đổi tháng vẫn hiện số của tháng cũ.
- **Kiểm tra**: lint/typecheck/test/build sạch. Upsert test bằng psql với JWT admin: insert rồi
  upsert lần 2 ghi đè đúng (`new_index` 150 → 180, `recorded_by='admin'`), `water_readings` tương tự.

**Vì sao:** người dùng báo "chọn tenant không tự nhập số điện thì trang phòng không có chỗ admin
nhập chỉ số" — đúng, và nó chặn luôn cả việc tạo hóa đơn cho phòng đó.
**File liên quan:** `app/(admin)/rooms/[roomId]/{actions.ts,page.tsx,meter-reading-section.tsx}`,
`app/(admin)/billing-config/[roomId]/billing-config-form.tsx`, `docs/SERVER_ACTIONS.md`.

## 2026-09-13 — Xem tài khoản đã đăng ký của từng phòng + chẩn đoán build fail ngẫu nhiên

- **Mục "Tài khoản đã đăng ký" ở `(admin)/rooms/[roomId]`**: liệt kê mọi user có `room_id` = phòng
  đó (họ tên, email, điện thoại, thời điểm đăng ký) — table ở `md+`, card ở mobile. Một phòng có
  thể có nhiều tài khoản (Quyết định #2, SCHEMA.md) nên đây là danh sách, không phải 1 dòng.
- **Email lấy qua Admin API**, không phải từ bảng `users`: email chỉ nằm ở `auth.users`, nên trang
  gọi `createServiceRoleClient().auth.admin.listUsers()` một lần rồi map theo id. Trang đã nằm sau
  `requireRolePage("admin")` của layout, và bọc `try/catch` để lỗi Admin API chỉ làm mất cột email
  chứ không sập trang.
- **Chẩn đoán được build fail ngẫu nhiên** (đã gặp ở 2 lượt trước và tưởng là race của Windows):
  `next build` luôn probe route Pages Router `/_app` qua `getDefinedNamedExports`
  (`node_modules/next/dist/build/index.js:1142`), promise này được tạo sớm nhưng chỉ await muộn;
  project này không có thư mục `pages/` nên nó reject ngay → nếu reject xảy ra trước khi handler
  kịp gắn, Node coi là unhandledRejection và giết build. Đây là bug của Next 14 với project
  app-router-only, không liên quan code dự án: cùng một commit build lại là pass (đã xác nhận
  fail/pass xen kẽ với code y nguyên). Cách xử lý hiện tại: build lại. Nếu về sau muốn hết hẳn thì
  nâng Next lên 15.

**Vì sao:** người dùng cần xem phòng nào đã có tài khoản nào (đối chiếu với link mời đã phát).
**File liên quan:** `app/(admin)/rooms/[roomId]/page.tsx`.

## 2026-09-13 — Trang lịch sử đăng ký xe cho admin + tự xoá sau 30 ngày

- **Trang mới `(admin)/parking-requests`** ("Lịch sử đăng ký xe", có trong admin nav): liệt kê các
  đăng ký `scheduled_at < now()` (đã qua giờ hẹn), table ở `md+` và card ở mobile theo đúng pattern
  bắt buộc của ui-design skill. Dashboard vẫn chỉ hiện đăng ký sắp tới, thêm link "Xem lịch sử →".
- **Tự xoá sau 30 ngày**: trang lịch sử `delete ... lt('scheduled_at', now - 30 ngày)` ngay trong
  Server Component trước khi query danh sách — dọn kiểu lazy mỗi lần admin mở trang, không dùng
  `pg_cron`/job chạy nền (nhà trọ 1 admin, không cần hạ tầng nền; có comment `ponytail:` ghi rõ
  trần của cách này và đường nâng cấp). RLS cho admin xoá mọi dòng nên không cần service-role key.
- **Kiểm tra**: lint/typecheck/test/build sạch. Test mốc 30 ngày bằng psql với JWT của admin:
  dòng 40 ngày bị xoá, dòng 29 ngày và dòng sắp tới còn nguyên, trang lịch sử chỉ lấy dòng đã qua.

**Vì sao:** yêu cầu người dùng — dashboard chỉ để xem việc sắp phải làm, lịch sử tách sang trang
riêng và không giữ quá 30 ngày.
**File liên quan:** `app/(admin)/parking-requests/page.tsx`, `app/(admin)/dashboard/page.tsx`,
`components/admin-nav.tsx`, `docs/SCHEMA.md`, `docs/SERVER_ACTIONS.md`.

## 2026-09-13 — Thông báo đọc được: chuông có badge + trang /notifications, thêm thông báo hóa đơn mới

- **Chuông thông báo giờ hoạt động thật**: `components/notification-bell.tsx` từ icon tĩnh (có
  TODO từ trước) thành Server Component đọc count `is_read = false` bằng RLS của chính user
  (không cần service-role key), hiện badge số (>9 → "9+") và link tới `/notifications`.
- **Trang `/notifications` dùng chung cho cả 2 role**: đặt ngoài route group `(admin)`/`(tenant)`
  vì hai group không thể cùng khai báo route `/notifications` (Next báo lỗi parallel pages trùng
  path) — trang tự `getCurrentProfile()` + redirect `/login`, có link "Quay lại" về home theo role.
  Click 1 thông báo → `markNotificationRead(id)` rồi điều hướng theo `related_table`/`related_id`
  (map đích khác nhau giữa admin và tenant), kèm nút "Đánh dấu tất cả đã đọc" để badge không
  treo vĩnh viễn với thông báo không có đích để bấm.
- **`generateInvoiceForRoom` tạo notification `invoice_created`** cho mọi user của phòng khi hóa
  đơn được tạo MỚI (dựa vào biến `existing` đã query sẵn để không báo lại mỗi lần bấm cập nhật)
  — đúng như docs/SERVER_ACTIONS.md và NOTIFICATIONS.md đã đặc tả nhưng code còn thiếu. Thêm
  `revalidatePath("/invoices")` để danh sách hóa đơn phía tenant cũng mới theo.
- **Kiểm tra**: lint/typecheck/test/build sạch. RLS `notifications` test bằng psql với JWT claims
  thật: tenant chỉ select/đếm thông báo của mình, update thông báo của người khác trả 0 dòng,
  "đánh dấu tất cả" chỉ ảnh hưởng dòng của mình.

**Ghi chú khi build trên máy này:** dev server đang chạy giữ `.next` nên `next build` lỗi
`EPERM: .next	race`. Cách làm: tạm đặt `distDir: ".next-verify"` trong `next.config.mjs`, build,
rồi trả lại config + `git checkout -- tsconfig.json` (Next tự thêm `.next-verify/types` vào
`include` của tsconfig). Trong lúc đó có gặp build fail kiểu
`unhandledRejection PageNotFoundError: Cannot find module for page: /_document` ở bước
"Collecting page data" — xem chẩn đoán chính xác ở entry "Xem tài khoản đã đăng ký..." bên trên:
đây là bug của Next 14 với project chỉ dùng App Router, mang tính ngẫu nhiên theo thời điểm,
KHÔNG phải lỗi code của mình.

**Vì sao:** người dùng yêu cầu bít 2 lỗ hổng đã báo ở lượt trước — thông báo được ghi vào DB
(phụ phí, gửi xe, hóa đơn đã thanh toán) nhưng không ai đọc được, và thiếu thông báo khi có hóa
đơn mới.
**File liên quan:** `components/notification-bell.tsx`, `app/notifications/{page.tsx,actions.ts,notification-list.tsx}`,
`app/(admin)/rooms/[roomId]/actions.ts`, `docs/SERVER_ACTIONS.md`.

## 2026-09-13 — Ngày chốt tiền theo phòng, đăng ký gửi xe, sửa menu mobile admin

- **Sửa responsive admin**: dưới `md` sidebar bị `hidden` nên tên user + nút **Đăng xuất** (thứ duy
  nhất chỉ sống trong sidebar) mất hẳn trên điện thoại — drawer hamburger chỉ render `<AdminNav>`.
  Nay drawer render đủ header + nav + tên user + đăng xuất, `AdminMobileMenu` nhận prop `userName`.
  Cùng lớp lỗi đã sửa cho tenant ngày 2026-08-31, lần này ở phía admin.
- **Ngày chốt tiền/lập hóa đơn riêng cho từng phòng**: thêm `billing_config.billing_day`
  (int, default 1, check 1..28) + pure function `lib/billing/billing-cycle.ts`
  (`billingMonthFor`, `normalizeBillingDay`, `billingCycleDate`) có unit test. Admin đổi ở
  `billing-config/[roomId]` (mục 4 của form), thấy lại ở danh sách `billing-config`. Logic dùng
  ở 2 nơi: ô "Tháng lập hóa đơn" trong `rooms/[roomId]` mặc định theo kỳ đang chốt (chưa tới
  ngày chốt → vẫn là kỳ tháng trước), và dashboard admin liệt kê phòng đã tới ngày chốt mà kỳ
  đó chưa có hóa đơn ("Cần tạo hóa đơn" + stat card thứ 4).
- **Chức năng mới "Gửi xe"**: bảng `parking_requests` (room_id, created_by, plate_number,
  scheduled_at, note) + trang tenant `(tenant)/parking` (form biển số + `datetime-local`, danh
  sách sắp tới/đã qua, nút Hủy cho đăng ký của mình) + tab "Gửi xe" trong tenant nav. Mỗi đăng ký
  bắn `notifications` type `general` cho tất cả admin và hiện ở mục "Đăng ký gửi xe sắp tới" trên
  dashboard admin. Không có bước duyệt, không có cột `status` — đây là thông báo trước để admin
  sắp xếp chỗ, không phải luồng phê duyệt.
- **Sửa bug danh sách hóa đơn trong `generate-invoice-section.tsx`**: component copy
  `initialInvoices` vào `useState` nên hóa đơn vừa tạo/đánh dấu đã thanh toán không xuất hiện cho
  tới khi reload. Bỏ state, đọc thẳng prop `invoices` (các action đều `revalidatePath` nên Next
  tự đẩy danh sách mới xuống) — ít code hơn và luôn đúng.
- **Dọn lệch docs/type**: alias `NotificationType` trong `types/database.ts` liệt kê
  `invoice_issued`/`invoice_reminder` không tồn tại trong check constraint của DB → sửa cho khớp
  0001 (`invoice_created`/`invoice_paid`/`general`); RLS.md cập nhật lại policy insert
  `extra_fees` cho khớp migration 0004 (`declared`/`pending`).
- **Kiểm tra**: `lint`/`typecheck`/`test` (20 test)/`build` đều sạch. RLS của
  `parking_requests` test trực tiếp bằng psql với `request.jwt.claims` của tenant/admin thật:
  tenant insert cho phòng mình OK, insert hộ phòng khác bị chặn, chỉ select/xoá được dòng phòng
  mình, admin thấy tất cả. Constraint `billing_day` chặn 0 và 31.

**Vì sao:** 4 yêu cầu của chủ dự án trong một lượt (mất nút trên mobile admin, ngày tính tiền
theo phòng, trang đăng ký gửi xe cho tenant + thông báo ở dashboard admin, rà lỗi còn lại).
Ngày chốt lưu ở `billing_config` (đã là bảng cấu hình 1-1 với phòng) thay vì bảng lịch riêng, và
suy ra kỳ hóa đơn bằng pure function thay vì cron/job — không cần hạ tầng chạy nền cho MVP.
**File liên quan:** `supabase/migrations/0006_billing_day_and_parking_requests.sql`,
`lib/billing/billing-cycle.ts` (+ test), `types/database.ts`, `components/admin-mobile-menu.tsx`,
`app/(admin)/layout.tsx`, `app/(admin)/dashboard/page.tsx`,
`app/(admin)/billing-config/page.tsx`, `app/(admin)/billing-config/[roomId]/{page,actions,billing-config-form}`,
`app/(admin)/rooms/[roomId]/{page.tsx,generate-invoice-section.tsx}`,
`app/(tenant)/parking/*`, `components/tenant-nav.tsx`, `lib/utils.ts`,
`docs/{SCHEMA,RLS,SERVER_ACTIONS,BILLING,NOTIFICATIONS}.md`.

## 2026-08-31 — Palette màu mới, tách thuế trong hóa đơn, tải PDF, dọn `router.refresh()` thừa

- **Đổi palette màu** theo yêu cầu chủ dự án: chủ đạo `#546B41` (olive xanh rêu), phụ
  `#99AD7A` (sage), `#DCCCAC` (tan — border/neutral-200), `#FFF8EC` (cream — nền trang/
  neutral-50). Chuyển từ tông xanh lá mát (SaaS) sang tông ấm hơn. Cập nhật
  `tailwind.config.ts`, `.claude/skills/ui-design/references/palette.md` (bảng công thức
  pha màu để tái lập được), `SKILL.md`, và toàn bộ hex cứng trong `components/illustrations.tsx`
  + ví dụ minh hoạ trong `components.md`.
- **Tách thuế điện riêng trong hóa đơn tenant** (`(tenant)/invoices/[invoiceId]`): trước đây
  "Tiền điện" gộp luôn thuế/phụ thu vào 1 dòng (`totalElectric`), giờ tách 2 dòng riêng
  ("Tiền điện (x kWh)" = tiền gốc, "Thuế điện (y%)" hoặc "Phụ thu 2 đồng hồ (y%)" tuỳ loại
  phòng) — dữ liệu đã có sẵn trong `breakdown.electricity.tax`/`.surcharge`, chỉ là chưa
  hiển thị tách bạch.
- **Thiết kế lại trang chi tiết hóa đơn** thành 1 card "hóa đơn" thống nhất (header HÓA ĐƠN
  TIỀN TRỌ + tên phòng + tháng + trạng thái, bảng chi tiết, QR nằm CHUNG trong card thay vì
  tách rời phía trên như trước).
- **Thêm "Tải hóa đơn (PDF)"**: dùng `window.print()` + CSS `print:` (Tailwind variant) thay
  vì thư viện tạo PDF phía client (đã thử `jspdf` rồi gỡ) — font PDF chuẩn của các thư viện
  đó thiếu dấu tiếng Việt, in trình duyệt dùng font hệ thống nên luôn đúng, và trình duyệt
  hiện đại có sẵn tuỳ chọn "Save as PDF" trong hộp thoại in. Pattern ghi trong
  `components.md` để tái dùng cho các trang khác sau này.
- **Dọn `router.refresh()` thừa** ở 5 form (billing-config, bank-info, create-room,
  meter-input, extra-fees declare) — mỗi Server Action tương ứng đã tự `revalidatePath()`,
  Next tự động refetch RSC sau khi action chạy xong; gọi thêm `router.refresh()` phía client
  tạo ra 1 request đua với request tự động đó (thấy `net::ERR_ABORTED` trong Network tab dù
  request đầu vẫn 200 và dữ liệu đã lưu đúng — không mất dữ liệu, nhưng gây khó chịu khi debug).

**Về báo lỗi "POST /rooms/... 200 in 215ms" khi lưu cấu hình tính tiền**: đã tái hiện trực
tiếp trên browser (đăng nhập admin, sửa `billing-config/[roomId]`, bấm Lưu) và xác nhận
KHÔNG có lỗi thật — dòng log đó là log truy cập bình thường của Next dev server cho một
request THÀNH CÔNG (status 200), không phải thông báo lỗi. Dữ liệu lưu đúng (kiểm tra lại
bằng cách load lại trang, giá trị mới vẫn còn). Đường dẫn `/rooms/...` trong log không khớp
route `/billing-config/...` hiện tại — có thể do log cũ từ trước khi trang chi tiết phòng
được xây thêm nội dung, hoặc dán nhầm dòng log. Đã dọn `router.refresh()` thừa như trên để
giảm nhiễu log dù không phải nguyên nhân gốc.

**Vì sao:** Yêu cầu người dùng — đổi màu theo bộ nhận diện đã chốt; hóa đơn cần minh bạch
thuế để tenant không thắc mắc; QR cần nằm trong ngữ cảnh hóa đơn thay vì rời rạc; cần xuất
được hóa đơn dạng file.
**File liên quan:** `tailwind.config.ts`, `.claude/skills/ui-design/`,
`components/illustrations.tsx`, `app/(tenant)/invoices/[invoiceId]/`, `app/globals.css`,
`app/(tenant)/layout.tsx`, `components/tenant-nav.tsx`,
`app/(admin)/billing-config/[roomId]/billing-config-form.tsx`,
`app/(admin)/bank-info/bank-info-form.tsx`, `app/(admin)/rooms/create-room-form.tsx`,
`app/(tenant)/meter-input/meter-input-form.tsx`, `app/(tenant)/extra-fees/declare-form.tsx`.

## 2026-08-31 — Sửa 2 bug phát hiện khi người dùng test tay: lặp chữ "Tháng" + crash khi đăng nhập

- **Lặp chữ "Tháng tháng 08, 2026"**: `Date#toLocaleDateString("vi-VN", {month:"2-digit",
  year:"numeric"})` tự chèn thêm chữ "tháng" vào kết quả locale vi-VN, cộng với chữ "Tháng "
  tự viết trong JSX nên bị lặp. Thêm `formatMonthLabel()` (parse chuỗi ISO thủ công, trả về
  "MM/YYYY", không phụ thuộc locale/timezone) trong `lib/utils.ts`, thay thế ở 4 nơi:
  `(tenant)/invoices` (list + detail), `(tenant)/meter-input`, `(admin)/extra-fees-review`.
- **Crash khi đăng nhập (màn hình lỗi đỏ Next dev)**: `app/login/actions.ts` gọi `redirect()`
  ngay trong Server Action, nhưng action này được gọi trực tiếp từ client (`login-form.tsx`,
  không qua `<form action>`) — khiến promise phía client resolve về `undefined` thay vì giá
  trị mong đợi, code đọc `result.success` trên `undefined` nên throw, tạo unhandled promise
  rejection mà Next dev hiển thị thành overlay lỗi. Sửa: `signInWithPassword` giờ trả
  `{success, redirectTo}` thay vì tự `redirect()`, `login-form.tsx` tự `router.push(redirectTo)`
  khi thành công — cùng pattern `register-form.tsx` đã dùng đúng từ đầu.
- **Bài học áp dụng chung**: không gọi `redirect()` bên trong một Server Action được client
  gọi trực tiếp (không qua `<form action={...}>`) nếu code gọi có đọc giá trị trả về — luôn
  trả dữ liệu (kể cả đường dẫn đích) và để client tự điều hướng bằng `router.push()`.
  `signOut()` (`app/login/actions.ts`) vẫn giữ `redirect()` vì nơi gọi
  (`sign-out-button.tsx`) không đọc kết quả trả về nên không bị ảnh hưởng.

**Vì sao:** Người dùng tự test và báo cả hai lỗi (ảnh chụp màn hình "Tháng tháng 08, 2026" +
"khi login tenant vào thì hệ thống báo error"). Xác nhận lại bằng browser thật + console log
(`read_console_messages`) trước khi sửa, không đoán mò.
**File liên quan:** `lib/utils.ts`, `app/(tenant)/invoices/page.tsx`,
`app/(tenant)/invoices/[invoiceId]/page.tsx`, `app/(tenant)/meter-input/page.tsx`,
`app/(admin)/extra-fees-review/review-list.tsx`, `app/login/actions.ts`, `app/login/login-form.tsx`.

## 2026-08-31 — Bật Supabase local + test end-to-end, sửa lỗi ẩn nút đăng xuất trên mobile

- Chạy `npx supabase init` + `npx supabase start` (Docker) — migrations `0001_init.sql` và
  `0002_room_invites.sql` áp thành công lên DB local. `.env.local` đã điền URL/anon
  key/service role key của instance local này (file bị gitignore, không commit).
- Chạy `npm run seed:accounts` — tạo thành công 2 phòng mẫu + 1 admin + 2 tenant test
  (xem README § Tài khoản test).
- Test tay end-to-end qua browser: đăng nhập admin → route đúng `/dashboard` → tạo link mời ở
  `/rooms/[roomId]` → mở link ở tab khác → tenant tự đăng ký → đăng nhập tenant → route đúng
  `/invoices` → vào `/rooms` (route admin) khi đang là tenant tự động redirect về `/invoices`
  (xác nhận `requireRolePage` hoạt động đúng cả hai chiều). "Tạo hóa đơn" khi chưa có chỉ số
  điện báo lỗi đúng như thiết kế.
- **Bug tìm thấy và đã sửa**: nút "Đăng xuất" ở tenant layout bị `hidden md:block` — tenant
  dùng điện thoại (đối tượng chính của layout tenant) không có cách nào đăng xuất. Sửa
  `components/sign-out-button.tsx` thêm prop `variant` ("block" cho sidebar admin, "inline"
  cho header tenant), luôn hiển thị ở mọi kích thước màn hình.

**Vì sao:** Cần một Supabase project thật (local) để trang bị test account theo yêu cầu người
dùng, và test tay là cách duy nhất phát hiện được lỗi UI ẩn nút trên mobile mà build/typecheck
không bắt được.
**File liên quan:** `.env.local` (không commit), `supabase/config.toml`,
`components/sign-out-button.tsx`, `app/(tenant)/layout.tsx`, README.md.

## 2026-08-31 — Login là trang chính, route theo role, UI đầy đủ admin/tenant, seed test

- `/` và `/login` giờ tự kiểm tra session: đã đăng nhập → redirect thẳng `/dashboard` (admin)
  hoặc `/invoices` (tenant); chưa đăng nhập → về `/login`. Login thật (Supabase Auth) +
  đăng xuất.
- Route guard ở tầng layout: `app/(admin)/layout.tsx` và `app/(tenant)/layout.tsx` chặn UI
  bằng `redirect()` nếu chưa đăng nhập hoặc sai role (`lib/auth.ts` → `requireRolePage`),
  thay vì chỉ dựa vào RLS như trước.
- Xây đầy đủ UI + Server Actions thật cho các trang còn lại theo skill `ui-design`: tạo
  phòng (`rooms`), sửa `billing_config` theo phòng, `bank-info`, duyệt `extra_fees`
  (`extra-fees-review`), dashboard admin (thống kê), danh sách + chi tiết hóa đơn tenant
  (kèm QR), nhập chỉ số điện/nước tenant, khai báo phụ phí tenant.
- Thêm chức năng "Tạo hóa đơn" ở trang chi tiết phòng (admin) — chạy `lib/billing` thật, ghi
  vào `invoices`, build QR qua `lib/vietqr.ts`.
- Thêm `scripts/seed-test-accounts.mjs` (`npm run seed:accounts`) — tạo 2 phòng mẫu + 1 admin
  + 2 tenant test qua Supabase Admin API, idempotent.

**Vì sao:** Yêu cầu người dùng — muốn login là điểm vào chính của app và tự route theo role;
muốn toàn bộ UI admin/tenant theo đúng skill vừa tạo thay vì còn là trang placeholder; hỏi đã
có tài khoản test chưa — câu trả lời là chưa (chưa có Supabase project nào được cấu hình/chạy
ở máy này), nên chuẩn bị sẵn script tạo tài khoản thay vì tạo thủ công mỗi lần.
**File liên quan:** `app/page.tsx`, `app/login/`, `lib/auth.ts`,
`app/(admin)/layout.tsx`, `app/(tenant)/layout.tsx`, `app/(admin)/rooms/`,
`app/(admin)/billing-config/`, `app/(admin)/bank-info/`, `app/(admin)/extra-fees-review/`,
`app/(admin)/dashboard/`, `app/(tenant)/invoices/`, `app/(tenant)/meter-input/`,
`app/(tenant)/extra-fees/`, `scripts/seed-test-accounts.mjs`, `package.json`, `README.md`.

## 2026-08-31 — Khởi tạo project + đăng ký tài khoản tenant qua link + skill UI

- Tạo `CONTEXT.md` (file này) và `CLAUDE.md` — quy ước cập nhật context sau mỗi thay đổi.
- Thêm `.claude/skills/ui-design/` — skill định hướng thiết kế UI cho toàn bộ dự án
  (modern minimalism, xanh lá làm màu chủ đạo, illustration dạng flat SVG). Xem
  `.claude/skills/ui-design/SKILL.md`.
- Thêm bảng `room_invites` (link đăng ký tài khoản tenant, dùng 1 lần, hết hạn 7 ngày) +
  trang admin tạo/thu hồi link tại chi tiết phòng + trang `/register` công khai cho tenant
  tự đặt mật khẩu.
- Áp responsive + theme xanh lá (theo skill ui-design) vào `tailwind.config.ts` và layout
  admin/tenant.

**Vì sao:** Yêu cầu người dùng — muốn hoàn thiện app ở local trước khi deploy Vercel; cần
cách tenant tự tạo tài khoản mà không cần admin biết mật khẩu; cần một nơi tập trung ghi lại
quyết định UI để không phải lặp lại mỗi lần yêu cầu style.
**File liên quan:** `CONTEXT.md`, `CLAUDE.md`, `.claude/skills/ui-design/`,
`docs/SCHEMA.md`, `docs/RLS.md`, `docs/SERVER_ACTIONS.md`,
`supabase/migrations/0002_room_invites.sql`, `app/(admin)/rooms/`, `app/register/`,
`tailwind.config.ts`, `app/(admin)/layout.tsx`, `app/(tenant)/layout.tsx`.

## 2026-08-31 — Scaffold ban đầu

- Đọc `PROJECT.md`, Q&A làm rõ 4 điểm mơ hồ (extra_fees cần duyệt + notifications, nhiều
  tenant/phòng, cờ `allow_tenant_meter_input` per-room, upsert khi generate lại invoice).
- Tạo cấu trúc thư mục Next.js 14 App Router thật (build/lint/typecheck/test đều chạy được),
  viết specs (`docs/SCHEMA.md`, `docs/RLS.md`, `docs/BILLING.md`, `docs/NOTIFICATIONS.md`,
  `docs/SERVER_ACTIONS.md`, `docs/ENV.md`), migration `0001_init.sql`, implement thật
  `/lib/billing` kèm 10 unit test Vitest (đều pass).

**Vì sao:** Điểm khởi đầu dự án, theo mục 8-9 `PROJECT.md`.
**File liên quan:** toàn bộ repo (lần commit đầu).
