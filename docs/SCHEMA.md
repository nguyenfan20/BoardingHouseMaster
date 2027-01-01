# SCHEMA.md — Database Schema (Supabase/Postgres)

> Nguồn sự thật cho schema. Mọi migration trong `/supabase/migrations` phải khớp file này.
> Cập nhật file này TRƯỚC khi viết migration mới — không để hai nơi lệch nhau.
> Đây là bản mở rộng của mục 4, PROJECT.md, sau vòng Q&A ngày 2026-08-31 (xem "Quyết định" cuối file).

## Bảng: `users`

Map 1-1 với `auth.users` của Supabase Auth.

| Cột | Kiểu | Ghi chú |
|---|---|---|
| id | uuid PK | = auth.users.id |
| role | text | `'admin' \| 'tenant'` |
| room_id | uuid FK → rooms.id, nullable | **Không unique** — nhiều tenant có thể cùng `room_id` (xem Quyết định #2) |
| full_name | text | |
| phone | text | |
| created_at | timestamptz | default now() |

## Bảng: `rooms`

| Cột | Kiểu | Ghi chú |
|---|---|---|
| id | uuid PK | default gen_random_uuid() |
| name | text | VD "Phòng 101", "Mặt bằng" |
| room_type | text | `'normal' \| 'dual_meter' \| 'mat_bang'` |
| base_price | numeric | giá thuê/tháng |
| num_occupants | int | mặc định 1, dùng để tính nước `per_person` |
| is_active | boolean | default true |
| deleted_at | timestamptz null | phòng đã xoá mà còn hóa đơn → chỉ hiện ở trang Lịch sử (Quyết định #17) |
| created_at | timestamptz | default now() |

## Bảng: `billing_config` (1-1 với `rooms`)

| Cột | Kiểu | Ghi chú |
|---|---|---|
| room_id | uuid PK, FK → rooms.id on delete cascade | |
| electricity_rate | numeric | default 3500 (VNĐ/kWh) |
| electricity_tax_percent | numeric | default 4.5, = 0 nếu là mặt bằng có phụ thu 2 đồng hồ |
| has_dual_meter | boolean | default false |
| dual_meter_surcharge_percent | numeric | default 0; 10 cho mặt bằng, 0 cho phòng thường |
| water_calc_type | text | `'per_person' \| 'fixed' \| 'per_m3'` |
| water_rate | numeric | ý nghĩa phụ thuộc water_calc_type |
| **allow_tenant_meter_input** | **boolean** | **default false — cờ per-room, bật thì tenant được tự nhập `meter_readings`/`water_readings` của phòng mình (xem Quyết định #3)** |
| other_fees | jsonb | default `'[]'` — chi phí cố định hằng tháng `[{name, amount}]` |
| **billing_day** | **int** | **default 1, check 1..28 — ngày chốt số/lập hóa đơn của riêng phòng này (Quyết định #7)** |
| updated_at | timestamptz | default now() |

> Ràng buộc nghiệp vụ (không phải constraint DB, enforce ở `/lib/billing`): chỉ MỘT trong hai
> `electricity_tax_percent` / `dual_meter_surcharge_percent` khác 0 tại một thời điểm cho mỗi phòng.

## Bảng: `meter_readings`

| Cột | Kiểu | Ghi chú |
|---|---|---|
| id | uuid PK | |
| room_id | uuid FK → rooms.id on delete cascade | |
| month | date | ngày đầu tháng, VD 2026-09-01 |
| meter_type | text | `'single' \| 'indoor' \| 'outdoor'` |
| old_index | numeric | |
| new_index | numeric | |
| recorded_by | text | `'admin' \| 'tenant'` |
| created_at | timestamptz | |
| | | UNIQUE (room_id, month, meter_type) |

## Bảng: `water_readings`

Chỉ dùng khi `water_calc_type = 'per_m3'`.

| Cột | Kiểu | Ghi chú |
|---|---|---|
| id | uuid PK | |
| room_id | uuid FK → rooms.id on delete cascade | |
| month | date | |
| old_index | numeric | |
| new_index | numeric | |
| created_at | timestamptz | |
| | | UNIQUE (room_id, month) |

## Bảng: `extra_fees`

| Cột | Kiểu | Ghi chú |
|---|---|---|
| id | uuid PK | |
| room_id | uuid FK → rooms.id on delete cascade | |
| month | date | |
| fee_name | text | |
| amount | numeric | |
| note | text | nullable |
| **status** | **text** | **`'pending' \| 'approved' \| 'rejected'`, default `'pending'` (Quyết định #1)** |
| **created_by** | **uuid FK → auth.users.id** | **ai khai báo (admin hoặc tenant)** |
| **reviewed_by** | **uuid FK → auth.users.id, nullable** | **admin đã duyệt/từ chối** |
| **reviewed_at** | **timestamptz, nullable** | |
| created_at | timestamptz | |

> Khi admin tự tạo extra_fee (không phải tenant khai), tạo thẳng với `status = 'approved'`,
> `reviewed_by = created_by`, `reviewed_at = now()` — không cần tự duyệt chính mình.
> Chỉ extra_fees có `status = 'approved'` mới được cộng vào `invoices.breakdown` khi generate hóa đơn.

## Bảng: `invoices`

| Cột | Kiểu | Ghi chú |
|---|---|---|
| id | uuid PK | |
| room_id | uuid FK → rooms.id on delete cascade | |
| month | date | |
| breakdown | jsonb | snapshot chi tiết (xem BILLING.md) |
| total_amount | numeric | |
| qr_url | text | |
| status | text | `'unpaid' \| 'paid'`, default `'unpaid'` |
| **paid_at** | **timestamptz null** | **lúc admin xác nhận đã thu; null khi `unpaid` (và với hóa đơn đã thu trước migration 0010 — không biết ngày) — Quyết định #13** |
| created_at | timestamptz | |
| | | UNIQUE (room_id, month) |

> Generate lại hóa đơn cho tháng đã tồn tại → **upsert** theo `(room_id, month)`, ghi đè
> `breakdown`/`total_amount`/`qr_url`, trừ khi `status = 'paid'` thì chặn ghi đè và trả lỗi
> (Quyết định #4). Xem chi tiết ở SERVER_ACTIONS.md.

## Bảng: `bank_info`

| Cột | Kiểu | Ghi chú |
|---|---|---|
| id | uuid PK | |
| bank_code | text | mã theo chuẩn VietQR |
| account_no | text | |
| account_name | text | |
| is_active | boolean | default true |

## Bảng: `room_invites` (mới — đăng ký tài khoản tenant qua link)

Admin tạo link đăng ký cho một phòng cụ thể tại trang chi tiết phòng; tenant mở link, tự
đặt email/mật khẩu, hệ thống tạo tài khoản `auth.users` + `users` (role='tenant',
`room_id` = phòng đó) và đánh dấu link đã dùng.

| Cột | Kiểu | Ghi chú |
|---|---|---|
| id | uuid PK | |
| room_id | uuid FK → rooms.id on delete cascade | |
| token | text | random, unique, dùng trong URL `/register?token=...` |
| created_by | uuid FK → auth.users.id | admin đã tạo link |
| expires_at | timestamptz | mặc định `now() + interval '7 days'` |
| used_at | timestamptz, nullable | set khi đăng ký thành công |
| used_by | uuid FK → auth.users.id, nullable | user vừa được tạo |
| revoked_at | timestamptz, nullable | set khi admin bấm "thu hồi" link trước khi dùng |
| created_at | timestamptz | |

Trạng thái link (tính, không lưu cột riêng — suy ra khi hiển thị):
`used_at != null` → "đã dùng" · `revoked_at != null` → "đã thu hồi" ·
`expires_at < now()` → "hết hạn" · còn lại → "còn hiệu lực".

> Link **dùng 1 lần**: `registerWithInvite` phải kiểm tra `used_at is null and revoked_at is
> null and expires_at > now()` trước khi tạo tài khoản, trong cùng transaction/thao tác với
> việc set `used_at`/`used_by`, để tránh race condition dùng link 2 lần cùng lúc.

## Bảng: `parking_requests` (mới — Quyết định #8)

Tenant đăng ký gửi xe: biển số + thời điểm, để admin biết trước mà sắp xếp chỗ. Hiển thị ở
dashboard admin (mục "Đăng ký gửi xe sắp tới").

| Cột | Kiểu | Ghi chú |
|---|---|---|
| id | uuid PK | default gen_random_uuid() |
| room_id | uuid FK → rooms.id on delete cascade | |
| created_by | uuid FK → auth.users.id on delete set null | tenant đã đăng ký |
| plate_number | text | biển số, lưu dạng UPPERCASE đã trim |
| scheduled_at | timestamptz | thời điểm gửi xe |
| note | text, nullable | VD "xe máy 110cc, gửi qua đêm" |
| created_at | timestamptz | default now() |

> Không có cột `status`/duyệt — đây chỉ là thông báo trước cho admin, không phải luồng phê
> duyệt. Tenant xoá được đăng ký của chính mình (hủy), admin xoá được mọi đăng ký.
>
> **Lưu trữ 30 ngày**: dashboard admin chỉ hiện đăng ký `scheduled_at >= now()`; đăng ký đã qua
> giờ hẹn nằm ở trang `(admin)/parking-requests`, và dòng có `scheduled_at < now() - 30 ngày` bị
> xoá. Việc xoá chạy lazy mỗi lần admin mở trang đó (không dùng pg_cron — xem comment
> `ponytail:` trong `app/(admin)/parking-requests/page.tsx`), nên bảng không phình vô hạn mà
> cũng không cần hạ tầng job chạy nền.

## Bảng: `notifications` (mới — Quyết định #1)

Thông báo cho tenant/admin khi extra_fee được duyệt/từ chối, hóa đơn mới, v.v. Xem NOTIFICATIONS.md.

| Cột | Kiểu | Ghi chú |
|---|---|---|
| id | uuid PK | |
| user_id | uuid FK → auth.users.id on delete cascade | người nhận |
| type | text | `'extra_fee_approved' \| 'extra_fee_rejected' \| 'invoice_created' \| 'invoice_paid' \| 'general'` |
| title | text | |
| body | text | nullable |
| related_table | text | nullable, VD `'extra_fees'`, `'invoices'` |
| related_id | uuid | nullable |
| is_read | boolean | default false |
| created_at | timestamptz | default now() |

---

## Quyết định từ Q&A (2026-08-31)

1. **extra_fees cần duyệt**: tenant khai báo → `status='pending'`, admin duyệt/từ chối ở trang
   `(admin)/extra-fees`, sau đó hệ thống tạo `notifications` báo cho tenant kết quả.
2. **Nhiều tenant/phòng**: `users.room_id` không unique, nhiều user cùng room_id đều xem được
   hóa đơn/nhập chỉ số của phòng đó.
3. **Quyền nhập chỉ số**: thêm `billing_config.allow_tenant_meter_input` (per-room), thay vì hard-code
   toàn hệ thống.
4. **Regenerate invoice**: upsert theo `(room_id, month)` nếu `status != 'paid'`; chặn nếu đã `paid`.

## Quyết định từ Q&A (2026-08-31, vòng 2 — đăng ký tài khoản tenant)

5. **Link đăng ký dùng 1 lần, hết hạn 7 ngày**: mỗi link chỉ tạo được đúng 1 tài khoản, admin
   tạo link mới nếu phòng cần thêm tenant (xem [CONTEXT.md](../CONTEXT.md) entry tương ứng).
6. **Tenant tự đặt mật khẩu** khi đăng ký qua link — admin không cần biết/truyền mật khẩu.

## Quyết định từ Q&A (2026-09-13, vòng 3 — ngày chốt tiền + gửi xe)

7. **Ngày chốt tiền theo từng phòng**: `billing_config.billing_day` (1..28, giới hạn 28 để
   tháng 2 cũng luôn có ngày đó). Không có bảng lịch riêng — kỳ hóa đơn suy ra bằng pure
   function `billingMonthFor(billingDay, today)` trong `lib/billing/billing-cycle.ts`.
8. **`parking_requests` không có bước duyệt**: tenant đăng ký → admin thấy ngay ở dashboard +
   nhận `notifications` type `general`. Không thêm type notification mới để khỏi phải đổi
   check constraint của `notifications.type`.

## Quyết định từ Q&A (2026-09-18, vòng 4 — hồ sơ tenant)

9. **Tenant tự sửa `full_name`/`phone`, không thêm cột mới**: trang `/profile` chỉ cho sửa hai
   field đã có sẵn trong `users` — không thêm CMND/địa chỉ/email vì chưa có yêu cầu cụ thể
   (YAGNI). Email vẫn chỉ sửa được qua `auth.users` (ngoài phạm vi bảng này) nếu sau này cần.
   RLS: migration `0007_users_tenant_self_update.sql` thêm policy cho tenant UPDATE dòng của
   chính mình (xem docs/RLS.md § users).

## Quyết định (2026-11-30 — issue #4, kỳ nhập chỉ số của tenant)

10. **Tenant nhập chỉ số theo kỳ chốt, sửa được tới khi có hóa đơn**: kỳ tenant nhập là
    `billingMonthFor(billing_day)` theo ngày giờ Việt Nam — trùng với kỳ admin chốt và tạo hóa
    đơn (trước đây tenant dùng tháng lịch → lệch kỳ). Không thêm cột/bảng; chỉ đổi policy
    UPDATE của `meter_readings`/`water_readings`: migration
    `0008_tenant_update_readings_until_invoiced.sql` cho tenant sửa dòng của phòng mình khi kỳ đó
    chưa có `invoices` (xem docs/RLS.md § meter_readings).

## Quyết định (2026-11-30 — issue #10, tenant: phụ phí + hồ sơ)

11. **Tenant hủy phụ phí đang chờ**: không thêm cột/trạng thái `cancelled` — hủy = xoá dòng
    `extra_fees` (chưa có quyết định của admin nên không cần giữ lịch sử). Migration
    `0009_extra_fees_tenant_cancel.sql` thêm policy DELETE cho tenant (docs/RLS.md § extra_fees).
12. **Liên hệ chủ nhà = `users.phone` của admin**, không thêm cột/bảng; admin sửa ở trang Ngân hàng.
    Tenant thấy họ tên người cùng phòng (không SĐT) — đọc qua `lib/people.ts` (service role).

## Quyết định (2026-12-01 — issue #12, danh sách hóa đơn admin)

13. **`invoices.paid_at`** (migration `0010_invoices_paid_at.sql`): set `now()` khi admin bấm
    "Đã thu", về `null` khi hoàn tác. Hóa đơn đã thu trước migration giữ `null` (không bịa ngày).
    Hoàn tác = đổi lại `unpaid` (không có trạng thái riêng), đồng thời xoá thông báo
    `invoice_paid` của hóa đơn đó để tenant không thấy báo nhầm.

## Bảng: `tenancies` (mới — lượt thuê, Quyết định #14)

Một lượt thuê = một khoảng thời gian một nhóm người thuê ở một phòng, từ lúc admin "Nhận phòng"
tới khi "Trả phòng" (quyết toán cọc). Hóa đơn, chỉ số, phụ phí vẫn gắn theo phòng + kỳ; tenant chỉ
xem được các kỳ nằm trong lượt thuê của mình (docs/RLS.md § tenancies).

| Cột | Kiểu | Ghi chú |
|---|---|---|
| id | uuid PK | |
| room_id | uuid FK → rooms.id on delete cascade | |
| move_in_date | date | ngày vào ở |
| start_month | date | kỳ hóa đơn ĐẦU TIÊN của lượt thuê ("YYYY-MM-01") |
| end_month | date null | kỳ hóa đơn THÁNG cuối (kỳ trước kỳ quyết toán; lượt thuê quyết toán trước 2027-01-01: = kỳ quyết toán); null = đang ở |
| move_out_date | date null | ngày trả phòng |
| deposit_months | int null | 1 hoặc 2 (cọc = giá phòng × số tháng); null = chưa nhập (lượt thuê tạo từ dữ liệu cũ) |
| deposit_amount | numeric null | số tiền cọc (snapshot lúc nhận phòng, admin sửa được) |
| handover_note | text null | ghi chú bàn giao lúc trả phòng |
| settlement_invoice_id | uuid null FK → invoices.id on delete set null | hóa đơn quyết toán |
| created_at | timestamptz | |
| move_out_readings | jsonb null | chỉ số lúc trả phòng `{single\|indoor\|outdoor\|water}` = chỉ số đầu của người thuê sau |
| | | CHECK `end_month is null or end_month >= start_month - 1 tháng` (trả phòng trước khi có kỳ nào) |
| | | UNIQUE (room_id) WHERE end_month IS NULL — mỗi phòng tối đa 1 lượt thuê đang ở |

## Bảng: `tenancy_members` (mới)

Ai thuộc lượt thuê nào — giữ cả người đã đi để họ xem lại hóa đơn của lượt thuê mình.

| Cột | Kiểu | Ghi chú |
|---|---|---|
| tenancy_id | uuid FK → tenancies.id on delete cascade | |
| user_id | uuid FK → users.id on delete cascade | |
| until_month | date null | người rời phòng giữa lượt thuê ("Gỡ khỏi phòng"): chỉ xem tới kỳ này |
| created_at | timestamptz | |
| | | PK (tenancy_id, user_id) |

## Thay đổi `invoices` (Quyết định #14)

| Cột | Kiểu | Ghi chú |
|---|---|---|
| **tenancy_id** | **uuid null FK → tenancies.id on delete set null** | lượt thuê của hóa đơn; null = hóa đơn trước khi có lượt thuê (chỉ admin xem) |
| **kind** | **text default 'monthly'** | `'monthly' \| 'settlement'` (hóa đơn quyết toán khi trả phòng) |

Với `kind = 'settlement'`: `total_amount` = số tenant **còn phải trả thêm** sau khi trừ cọc (0 nếu
được hoàn tiền), `breakdown.settlement` chứa chi tiết (docs/BILLING.md § 9). `qr_url` chỉ có khi
còn phải trả > 0.

## Quyết định (2026-12-08 — lượt thuê, tiền cọc, trả phòng)

14. **Lượt thuê thay cho "phòng" làm ranh giới quyền xem** — trước đây tenant xem mọi hóa đơn/phụ
    phí/chỉ số của phòng (kể cả của người thuê trước). Giờ chỉ các kỳ `start_month..end_month` của
    lượt thuê mình là thành viên (và `<= until_month` nếu rời giữa chừng). Người đã trả phòng vẫn
    đăng nhập và xem lại (chỉ đọc) hóa đơn + quyết toán của lượt thuê mình.
    - Quy trình: admin **Nhận phòng** (ngày vào, cọc 1/2 tháng, kỳ đầu) → tạo link mời (bắt buộc
      phòng đang có lượt thuê) → tenant đăng ký = thành viên lượt thuê → **Trả phòng** (quyết toán)
      → phòng trống → Nhận phòng cho người mới.
    - Quyết toán **không tự tính tiền** kỳ cuối (từ 2027-01-01; trước đó tính đủ tháng) — admin tự nhập. Lượt thuê mới
      bắt đầu được từ chính kỳ quyết toán của lượt trước (Quyết định #16).
    - Dữ liệu cũ (migration 0011): phòng đang có tenant → tạo 1 lượt thuê, `start_month` = kỳ chứa
      ngày đăng ký tài khoản sớm nhất của phòng (theo `billing_day`, giờ VN), thành viên = tenant
      hiện tại, cọc = null (admin nhập sau). Hóa đơn từ kỳ đó gán `tenancy_id`; hóa đơn trước đó để
      null → chỉ admin xem.

## Bảng: `invoice_credits` (mới — khoản trừ cho tenant, Quyết định #15)

Khoản admin thiếu tenant, trừ vào hóa đơn kỳ `month` của phòng (docs/BILLING.md § 5b). Nhập ở màn
Chốt tháng trước khi tạo hóa đơn; khoản trừ được đọc lại mỗi lần tạo/tạo lại hóa đơn kỳ đó. Đã có hóa
đơn kỳ đó thì Chốt tháng không cho thêm/xoá nữa (muốn sửa: thêm/xoá rồi tạo lại hóa đơn ở trang phòng).

| Cột | Kiểu | Ghi chú |
|---|---|---|
| id | uuid PK | |
| room_id | uuid FK → rooms.id on delete cascade | |
| month | date | kỳ được trừ, admin chọn ("YYYY-MM-01") |
| tenancy_id | uuid null FK → tenancies.id on delete set null | lượt thuê của kỳ đó — chỉ trừ cho lượt thuê này |
| name | text not null | VD "Tenant ứng tiền sửa ống nước" |
| amount | numeric not null, check > 0 | số tiền trừ (đồng) |
| created_by | uuid null FK → users.id | |
| created_at | timestamptz | |

## Quyết định (2026-12-10 — khoản trừ cho tenant)

15. **Khoản trừ + trừ tiếp kỳ sau** (migration `0012_invoice_credits.sql`): không lưu "số dư" riêng —
    phần trừ chưa hết nằm trong `invoices.breakdown.credits.carryOut` của hóa đơn kỳ đó và được hóa
    đơn kỳ sau (cùng lượt thuê) đọc làm `carryIn`. Hóa đơn 0 đ tự `paid` (không cần thu), không QR.

## Quyết định (2027-01-01 — tháng quyết toán dùng chung, xoá phòng)

16. **Người thuê mới có hóa đơn ngay trong tháng quyết toán của người cũ** (migration 0013 + 0014).
    - Bỏ UNIQUE (room_id, month) của `invoices`; thay bằng index một phần: 1 hóa đơn **tháng** mỗi phòng + kỳ,
      1 hóa đơn **quyết toán** mỗi lượt thuê. Code không upsert theo (room_id, month) nữa; tìm hóa đơn của
      phòng + kỳ luôn kèm `kind = 'monthly'`.
    - `end_month` = kỳ trước kỳ quyết toán. Hóa đơn quyết toán xem theo thành viên lượt thuê (docs/RLS.md).
    - Chỉ số cuối lưu ở `tenancies.move_out_readings`, không lưu thành chỉ số kỳ quyết toán.
    - `extra_fees.tenancy_id` (uuid null FK → tenancies.id on delete set null): trigger gán lượt thuê đang ở
      khi thêm phụ phí; hóa đơn chỉ lấy phụ phí của đúng lượt thuê (null = dữ liệu cũ, vẫn lấy).
    - Thứ tự chạy: **0013 → deploy code → 0014**. Code cũ vẫn cần UNIQUE cũ để upsert.
17. **Xoá phòng**: phòng đã có hóa đơn → `deleted_at`, chỉ hiện ở trang Lịch sử, giữ mọi dữ liệu, khôi phục
    được; phòng chưa có hóa đơn → xoá hẳn (cascade). Không xoá được khi còn lượt thuê/người thuê. Tên phòng
    không unique nên tạo phòng mới trùng tên phòng đã xoá được; danh sách hóa đơn ghi "(đã xoá)" để phân biệt.
