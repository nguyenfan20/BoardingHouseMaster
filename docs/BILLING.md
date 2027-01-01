# BILLING.md — Công thức tính tiền (nguồn sự thật cho `/lib/billing`)

> Đây là bản chi tiết hoá mục 5, PROJECT.md, dùng làm spec cho unit test. Mọi thay đổi công thức
> phải sửa file này trước, rồi mới sửa code + test trong `/lib/billing`.
> Toàn bộ hàm trong `/lib/billing` phải là **pure function** (input → output, không side effect,
> không gọi DB) để test được độc lập.

## 0. Làm tròn tiền (2026-12-09)

Mọi **khoản tiền** trong breakdown (tiền điện gốc, thuế điện, phụ thu 2 đồng hồ, tiền nước) được
làm tròn về **đồng gần nhất** ngay khi tính (`roundVnd = Math.round`, 0,5 làm tròn lên), rồi tổng là
tổng các khoản đã làm tròn — hóa đơn không bao giờ có số lẻ dưới 1 đồng và số in trên hóa đơn khớp
số trên mã QR. Chỉ số kWh/m³ giữ nguyên (có thể lẻ). Trước ngày này thuế 4,5% không làm tròn nên
có hóa đơn ra 4.341.622,5 đ; hóa đơn cũ giữ nguyên snapshot, chỉ hóa đơn tạo/tạo lại sau mới làm tròn.

## 1. Điện — phòng thường (1 đồng hồ, `has_dual_meter = false`)

Input: `{ oldIndex, newIndex, electricityRate, electricityTaxPercent }`

```
consumedKwh   = newIndex - oldIndex
electricity   = roundVnd(consumedKwh * electricityRate)
tax           = roundVnd(electricity * (electricityTaxPercent / 100))
totalElectric = electricity + tax
```

Output breakdown: `{ oldIndex, newIndex, consumedKwh, electricity, tax, totalElectric }`

## 2. Điện — 2 đồng hồ (`has_dual_meter = true`)

Input: `{ indoor: {oldIndex,newIndex}, outdoor: {oldIndex,newIndex}, electricityRate, electricityTaxPercent, dualMeterSurchargePercent }`

```
consumedIndoor  = indoor.newIndex - indoor.oldIndex
consumedOutdoor = outdoor.newIndex - outdoor.oldIndex
consumedKwh     = consumedIndoor + consumedOutdoor
electricity     = roundVnd(consumedKwh * electricityRate)   // "Tiền điện gốc"

// CHỈ MỘT trong hai áp dụng — không cộng cả hai:
if dualMeterSurchargePercent > 0:
    surcharge     = roundVnd(electricity * (dualMeterSurchargePercent / 100))
    totalElectric = electricity + surcharge
    tax = 0
else:
    tax           = roundVnd(electricity * (electricityTaxPercent / 100))
    totalElectric = electricity + tax
    surcharge = 0
```

> **Invariant bắt buộc** (kiểm tra ở tầng validate `billing_config`, không phải ở hàm tính tiền):
> với mỗi phòng, `electricity_tax_percent > 0` VÀ `dual_meter_surcharge_percent > 0` không được
> đồng thời xảy ra. Nếu cả hai đều 0, tổng tiền điện = tiền điện gốc, không cộng gì thêm.

Output breakdown: `{ indoor: {oldIndex,newIndex}, outdoor: {oldIndex,newIndex}, consumedIndoor, consumedOutdoor, consumedKwh, electricity, surcharge, tax, totalElectric }`

## 3. Nước

### 3.1 `per_person`
```
water = numOccupants * waterRate   // waterRate mặc định 150,000
```

### 3.2 `fixed`
```
water = waterRate   // admin đặt cố định cho phòng
```

### 3.3 `per_m3`
```
consumedM3 = newIndex - oldIndex   // từ water_readings
water = roundVnd(consumedM3 * waterRate)   // waterRate mặc định 25,000
```

Output breakdown: `{ calcType, waterRate, numOccupants?, consumedM3?, water }`

## 4. Extra fees

Chỉ cộng các dòng `extra_fees` có `status = 'approved'` trong tháng đó.

```
extraFeesTotal = sum(fee.amount for fee in extraFees if fee.status == 'approved')
```

Output breakdown: `{ items: [{feeName, amount, note}], extraFeesTotal }`

## 5. Tổng hóa đơn

```
totalAmount = basePrice + totalElectric + water + otherFeesTotal + extraFeesTotal
```

## 5b. Khoản trừ cho tenant + trừ tiếp kỳ sau (2026-12-10)

"Khoản trừ" = tiền admin **thiếu** tenant (VD tenant ứng tiền sửa chữa, admin hoàn tiền), nhập ở
màn Chốt tháng theo phòng + kỳ (bảng `invoice_credits`). Pure function `applyCredits` trong
`lib/billing/credits.ts`, chạy SAU `calculateInvoice`:

```
subtotal     = totalAmount ở mục 5 (tiền phải trả trước khi trừ)
creditsTotal = sum(invoice_credits.amount của room + kỳ)
carryIn      = credits.carryOut của hóa đơn kỳ TRƯỚC gần nhất cùng lượt thuê (0 nếu không có)
net          = subtotal - creditsTotal - carryIn
totalAmount  = max(net, 0)        // số tenant phải trả kỳ này → invoices.total_amount
carryOut     = max(-net, 0)       // phần trừ chưa hết → trừ tiếp vào kỳ sau
```

- `totalAmount = 0` → không có QR; hóa đơn tự ghi `status = 'paid'` ("không cần thu", `paid_at` =
  lúc tạo) để không lọt vào "còn nợ"; vẫn tạo lại được (không có tiền nào đã thu).
- Breakdown thêm `credits: { items, creditsTotal, carryIn, subtotal, net, carryOut }` (chỉ có khi
  `creditsTotal > 0` hoặc `carryIn > 0`).
- Admin **chọn tháng** được trừ (2027-01-01): từ kỳ đầu lượt thuê trở đi, kể cả tháng chưa tới; không chọn
  được kỳ đã thu tiền hoặc đã quyết toán (`creditsLockedMonths`).
- Chỉ trừ khoản của đúng lượt thuê (`rowsOfTenancy`): khoản đặt cho tháng sau của người đã trả phòng
  không rơi sang người thuê kế tiếp.
- Quyết toán trả phòng (§ 9): khoản trừ chưa dùng + phần còn dư được cộng vào tiền hoàn cọc, không mất.
- Tạo lại hóa đơn một kỳ cũ KHÔNG tự cập nhật `carryIn` của các kỳ sau đã tạo — tạo lại cả các kỳ sau
  nếu cần (chấp nhận được: hiếm, admin thấy rõ dòng "Trừ tiếp từ kỳ trước" trên hóa đơn).

## 6. Cấu trúc `invoices.breakdown` (JSON lưu trong DB)

```jsonc
{
  "basePrice": 2500000,
  "electricity": { /* output mục 1 hoặc mục 2, kèm field "meterType": "single" | "dual" */ },
  "water": { /* output mục 3 */ },
  "extraFees": { /* output mục 4 */ },
  "totalAmount": 3120000,
  "ratesSnapshot": {
    "electricityRate": 3500,
    "electricityTaxPercent": 4.5,
    "dualMeterSurchargePercent": 0,
    "waterRate": 150000
  }
}
```

> Snapshot toàn bộ đơn giá tại thời điểm generate — để sau này đổi `electricity_rate` trong
> `billing_config` không làm sai lệch hóa đơn cũ đã tạo.

## 7. `generate-invoice.ts` — luồng tổng hợp

```
generateInvoice(roomId, month):
  1. Đọc billing_config, room (base_price, num_occupants)
  2. Đọc meter_readings của room+month (1 hoặc 2 dòng tuỳ has_dual_meter)
  3. Nếu water_calc_type == 'per_m3': đọc water_readings của room+month
  4. Đọc extra_fees của room+month có status = 'approved'
  5. Tính theo mục 1-5 ở trên → breakdown, totalAmount
  6. Build qr_url qua lib/vietqr.ts: amount=totalAmount, addInfo=buildTransferContent(tên phòng, month)
  7. Upsert vào invoices theo (room_id, month):
     - nếu invoice cũ tồn tại và status = 'paid' → throw lỗi, không ghi đè
     - ngược lại → upsert breakdown/total_amount/qr_url, giữ status hiện có (không tự đổi paid→unpaid)
```

Bước 2-4 + chọn phụ phí là pure function trong `lib/billing/build-invoice-input.ts` (tách ra
2026-12-01, issue #11 — trước đó viết lặp trong Server Action và cron), dùng chung cho
`generateInvoiceForRoom`, cron `/api/cron/auto-invoice` và tiền **dự tính** ở màn Chốt tháng:

```
selectEligibleExtraFees(approvedFees, roomInvoices, month) -> fee rows được đưa vào kỳ `month`:
  - bỏ fee đã nằm trong hóa đơn ĐÃ THANH TOÁN
  - fee.month == month → lấy
  - fee.month <  month → lấy nếu chưa gắn hóa đơn nào hoặc hóa đơn tháng đó đã thanh toán (chuyển kỳ)
toExtraFeeItems(eligibleFees, month) -> ExtraFeeItem[] (fee chuyển kỳ thêm hậu tố "(T MM/YYYY)" + ghi chú)
buildInvoiceInput({ room, config, meterReadings, waterReading, extraFees })
  -> { ok: true, input: CalculateInvoiceInput } | { ok: false, missing: "meter" | "water", error }
```

Không đổi công thức nào ở mục 1-6 — chỉ dời chỗ code.

## 7e. Cảnh báo điện tăng bất thường (màn Chốt tháng)

`isConsumptionSpike(current, previous, threshold = 0.5)` trong `lib/billing/meter-reading.ts`:
true khi kỳ trước có tiêu thụ > 0 và kỳ này tăng **hơn** 50% (`current > previous × 1.5`).
Kỳ trước = 0 hoặc không có → không cảnh báo (không có mốc so sánh). Chỉ là cảnh báo hiển thị,
không chặn lưu/tạo hóa đơn.

## 7b. Kỳ tính tiền theo ngày chốt riêng của phòng

`billing_config.billing_day` (1..28) là ngày trong tháng mà phòng đó được chốt số và lập hóa đơn.
Pure function trong `lib/billing/billing-cycle.ts`:

```
billingMonthFor(billingDay, today) -> "YYYY-MM-01"
  today.getDate() >= billingDay  → kỳ = tháng của today
  today.getDate() <  billingDay  → kỳ = tháng trước (kỳ hiện tại chưa tới ngày chốt)
normalizeBillingDay(day) -> kẹp về 1..28 (28 để tháng 2 cũng luôn có ngày này)
```

`today` mặc định là `vietnamToday()` — ngày lịch ở Việt Nam (UTC+7), không phụ thuộc múi giờ
của máy chạy code. Server (Vercel, UTC) và trình duyệt (giờ VN) nhờ đó luôn ra cùng một kỳ, kể cả
00:00–07:00 giờ VN đúng ngày chốt.

Dùng ở các nơi sau (không ảnh hưởng công thức tiền, chỉ chọn `month`):
- Form "Tạo / cập nhật hóa đơn" và form nhập chỉ số ở `(admin)/rooms/[roomId]` — giá trị mặc định của ô tháng.
- Dashboard admin — liệt kê phòng đã tới ngày chốt mà kỳ đó chưa có `invoices`.
- Trang `/meter-input` của tenant và Server Action `submitTenantReadings` — kỳ tenant nhập chỉ số.
- Cron `/api/cron/auto-invoice`.

## 7c. Quy tắc nhập chỉ số

Pure function trong `lib/billing/meter-reading.ts`, dùng chung admin + tenant:

```
previousNewIndex(rows, month) -> new_index của kỳ gần nhất trước `month` (rows đã lọc cùng loại đồng hồ; cùng kỳ lấy số lớn hơn), undefined nếu không có
handoverRows(tenancies, key) -> chỉ số lúc trả phòng của các lượt thuê trước, ghép vào rows ở trên
validateMeterReading(old, new) -> null nếu hợp lệ; lỗi nếu không phải số, âm, hoặc new < old
```

Tenant: ô "chỉ số cũ" tự điền bằng `previousNewIndex` và khoá lại; chỉ cho tự nhập khi chưa có kỳ trước.

## 7f. Kỳ bị sót hóa đơn

`missedBillingMonth` trả kỳ LIỀN TRƯỚC kỳ đang chốt nếu lượt thuê đang ở đã bắt đầu từ kỳ đó mà chưa có hóa
đơn tháng. Tổng quan nhắc ở "Cần tạo hóa đơn"; lập bằng cách chọn lại tháng ở trang phòng, tab Kỳ này.

Cron `/api/cron/auto-invoice` (mỗi ngày 7:00 giờ VN) xét `autoInvoiceMonths` = kỳ bị sót + kỳ đang chốt, kỳ nào
đủ chỉ số thì lập và báo người thuê + quản lý. Không tự lập kỳ cũ nếu còn phần trừ dư mà kỳ sau đã có hóa đơn.

## 7d. Hóa đơn quá hạn

Schema không có cột hạn thanh toán. Quy ước: hóa đơn **quá hạn** khi còn `unpaid` mà phòng đã
sang kỳ chốt mới — `isInvoiceOverdue(invoice, billingDay, today)` trong
`lib/billing/billing-cycle.ts`, tức `invoice.month < billingMonthFor(billingDay, today)`.
VD chốt ngày 10: hóa đơn kỳ 11/2026 chưa trả sẽ thành quá hạn từ 10/12/2026. Dùng ở khối
"Việc cần làm" trên dashboard admin; không ảnh hưởng số tiền.

## 8. Unit test bắt buộc (trước khi build UI — mục 9.4 PROJECT.md)

File `lib/billing/__tests__/`:
- `calculate-electricity.test.ts`: phòng thường có thuế; 2 đồng hồ + phụ thu (mặt bằng); 2 đồng hồ + thuế (phòng thường 2 đồng hồ); trường hợp cả hai = 0.
- `calculate-water.test.ts`: cả 3 loại `per_person` / `fixed` / `per_m3`.
- `generate-invoice.test.ts`: tổng hợp đầy đủ, có/không extra_fees pending bị loại, upsert khi đã có invoice unpaid, chặn khi invoice đã paid.
- `billing-cycle.test.ts`: kẹp `billing_day`, kỳ trước/sau ngày chốt, lùi qua mốc năm, `vietnamToday` (00:00–07:00 giờ VN, qua năm), `isInvoiceOverdue`.
- `meter-reading.test.ts`: chỉ số cũ lấy từ kỳ trước gần nhất, validate chỉ số, `isConsumptionSpike`.
- `credits.test.ts`: trừ một phần, trừ hết + chuyển kỳ sau, nhận phần chuyển từ kỳ trước, không có khoản trừ.
- `settlement.test.ts`: kỳ quyết toán / kỳ đầu lượt thuê, không đè hóa đơn đã có, khoản trừ còn lại, hoàn cọc, còn nợ, trừ hóa đơn chưa thu.
- `build-invoice-input.test.ts`: chọn phụ phí (cùng kỳ / chuyển kỳ / đã thanh toán), thiếu chỉ số điện/nước, 1 và 2 đồng hồ, các kiểu tính nước.

## 9. Quyết toán khi trả phòng (hóa đơn `kind = 'settlement'`)

Pure function `lib/billing/settlement.ts`:

```
settlementMonthFor(billingDay, moveOutDate) = kỳ ngay SAU billingMonthFor(billingDay, moveOutDate)
  // kỳ M lập vào ngày chốt của tháng M, tính phần đã dùng tới ngày chốt đó;
  // phần từ ngày chốt gần nhất tới ngày trả phòng thuộc kỳ kế tiếp.
firstMonthForMoveIn(billingDay, moveInDate, previousEndMonth?) =
  max(kỳ sau billingMonthFor(billingDay, moveInDate), kỳ sau previousEndMonth)

settlementSlot(billingDay, moveOutDate, startMonth, invoiceMonths) =
  max(settlementMonthFor(...), startMonth, kỳ sau mỗi hóa đơn THÁNG đã có)
  // end_month của lượt thuê = kỳ ngay trước đó → người thuê sau bắt đầu được từ chính kỳ này

outstandingCredits({ tenancyId, startMonth, credits, roomInvoices }) -> { items, carryIn }
  items   = khoản trừ (§ 5b) của lượt thuê, ở các kỳ CHƯA có hóa đơn (kể cả tháng sau ngày trả phòng)
  carryIn = credits.carryOut của hóa đơn gần nhất trong lượt thuê

calculateSettlement({ handoverItems, credits, carryIn, unpaidInvoices, depositAmount }):
  handoverTotal  = sum(handoverItems.amount)          // các khoản ADMIN TỰ NHẬP: tiền phòng, điện, vệ sinh...
  unpaidTotal    = sum(unpaidInvoices.amount)         // hóa đơn cũ chưa thu, nếu admin chọn trừ vào cọc
  creditsTotal   = sum(credits.amount) + carryIn      // admin còn thiếu tenant
  totalCharges   = handoverTotal + unpaidTotal
  balance        = depositAmount + creditsTotal - totalCharges
  refundAmount   = max(balance, 0)                    // hoàn lại cho tenant
  owedAmount     = max(-balance, 0)                   // tenant còn phải trả → invoices.total_amount, có QR
```

- **Không tự cộng kỳ cuối** (2027-01-01): tiền phòng, điện, nước, chi phí cố định của tháng trả phòng KHÔNG
  tự tính; admin nhập khoản nào thì thu khoản đó. Chỉ số cuối không bắt buộc, chỉ lưu làm chỉ số đầu cho
  người thuê sau.
- Phụ phí đã duyệt chưa vào hóa đơn nào: hộp thoại gợi ý để admin bấm thêm, không tự cộng. Dù có thêm hay
  không, phụ phí được gắn vào hóa đơn quyết toán để không rơi sang hóa đơn người thuê sau.
- Hóa đơn cũ chưa thu được trừ vào cọc → đánh dấu `paid` (`paid_at` = lúc quyết toán) và ghi id vào
  `breakdown.settlement.unpaidInvoices`.
- `breakdown` = `{ settlement: { depositAmount, depositMonths, moveOutDate, handoverItems, handoverTotal,
  unpaidInvoices, unpaidTotal, creditItems, creditsTotal, totalCharges, refundAmount, owedAmount,
  handoverNote } }` — không có `electricity`/`water`/`basePrice`. Quyết toán cũ (trước 2027-01-01) có thêm
  breakdown kỳ cuối + `finalPeriodTotal`; `InvoiceCard` vẫn hiện đúng cả hai dạng.
- Doanh thu trên dashboard cộng `total_amount` → kỳ quyết toán chỉ tính phần còn phải trả thêm
  (phần trừ vào cọc không cộng lại), chấp nhận được vì cọc là tiền đã thu từ trước.
