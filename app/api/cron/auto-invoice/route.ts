import { NextResponse } from "next/server";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { normalizeBillingDay, billingMonthFor, vietnamToday } from "@/lib/billing/billing-cycle";
import { calculateInvoice } from "@/lib/billing/generate-invoice";
import { applyCredits, rowsOfTenancy } from "@/lib/billing/credits";
import { loadCreditsContext } from "@/lib/invoice-credits";
import { buildInvoiceInput, selectEligibleExtraFees, toExtraFeeItems } from "@/lib/billing/build-invoice-input";
import { buildTransferContent, buildVietQrUrl } from "@/lib/vietqr";
import { formatMonthLabel } from "@/lib/utils";
import type { Database, Json } from "@/types/database";

// ─── Helpers ─────────────────────────────────────────────────────────────────

/**
 * Tạo Supabase client service-role cho API Route.
 * Không dùng `lib/supabase/server.ts` vì createClient() đó cần cookies (Server Component),
 * còn API Route cron thì không có session user — cần bypass RLS hoàn toàn.
 */
function createServiceClient() {
  return createSupabaseClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}

/** Kiểm tra CRON_SECRET trong header để chống gọi trái phép. */
function verifyCronSecret(request: Request): boolean {
  const secret = request.headers.get("authorization")?.replace("Bearer ", "");
  return secret === process.env.CRON_SECRET;
}

/** Ghi notification cho tất cả tenant trong phòng. */
async function notifyTenants(
  supabase: ReturnType<typeof createServiceClient>,
  roomId: string,
  invoiceId: string,
  month: string,
  totalAmount: number
) {
  const { data: tenants } = await supabase.from("users").select("id").eq("room_id", roomId);
  for (const t of tenants ?? []) {
    await supabase.from("notifications").insert({
      user_id: t.id,
      type: "invoice_created",
      title: `Hóa đơn tháng ${formatMonthLabel(month)} đã sẵn sàng`,
      body: `Tổng tiền ${totalAmount.toLocaleString("vi-VN")} đ.`,
      related_table: "invoices",
      related_id: invoiceId,
    });
  }
}

// ─── Kiểu dữ liệu nội bộ ─────────────────────────────────────────────────

interface RoomResult {
  roomId: string;
  roomName: string;
  status: "created" | "skipped_exists" | "skipped_no_tenancy" | "skipped_missing_meter" | "skipped_missing_water" | "error";
  month: string;
  totalAmount?: number;
  error?: string;
}

// ─── Main handler ────────────────────────────────────────────────────────────

export async function GET(request: Request) {
  if (!verifyCronSecret(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabase = createServiceClient();
  // Ngày lịch VN, cùng cách tính kỳ với admin/tenant (docs/BILLING.md § 7b).
  const today = vietnamToday();
  const results: RoomResult[] = [];

  // 1) Lấy tất cả phòng active + cấu hình tính tiền
  const { data: rooms } = await supabase
    .from("rooms")
    .select("id, name, base_price, num_occupants, is_active")
    .eq("is_active", true);

  const { data: configs } = await supabase.from("billing_config").select("*");

  if (!rooms || !configs) {
    return NextResponse.json({ error: "Không thể đọc dữ liệu phòng / cấu hình." }, { status: 500 });
  }

  const configByRoomId = new Map(configs.map((c) => [c.room_id, c]));
  // Lượt thuê đang ở — phòng trống không tạo hóa đơn (docs/SCHEMA.md Quyết định #14).
  const { data: activeTenancies } = await supabase.from("tenancies").select("id, room_id, start_month").is("end_month", null);
  const tenancyByRoomId = new Map((activeTenancies ?? []).map((t) => [t.room_id, t]));

  // 2) Lấy danh sách hóa đơn đã có để kiểm tra trùng
  const { data: existingInvoices } = await supabase.from("invoices").select("room_id, month, status").eq("kind", "monthly");
  const invoiceMap = new Map((existingInvoices ?? []).map((inv) => [`${inv.room_id}:${inv.month}`, inv]));

  // 3) Lấy thông tin ngân hàng để tạo QR
  const { data: bankInfo } = await supabase.from("bank_info").select("*").limit(1).maybeSingle();

  // 4) Duyệt từng phòng
  for (const room of rooms) {
    const config = configByRoomId.get(room.id);
    if (!config) continue;

    const billingDay = normalizeBillingDay(config.billing_day);
    const month = billingMonthFor(billingDay, today);

    // Chưa tới ngày chốt → bỏ qua (billingMonthFor đã xử lý: nếu chưa tới ngày chốt,
    // tháng trả về là tháng trước — nhưng ta chỉ tạo hóa đơn nếu hôm nay >= ngày chốt)
    if (today.getDate() < billingDay) {
      // Tuy nhiên cần kiểm tra thêm: nếu ngày chốt > số ngày trong tháng hiện tại
      // (VD: ngày chốt 31 nhưng tháng chỉ có 30 ngày), thì vẫn coi như đã tới
      const daysInCurrentMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
      if (billingDay > daysInCurrentMonth && today.getDate() >= daysInCurrentMonth) {
        // OK — tới ngày cuối tháng rồi, coi như đã tới ngày chốt
      } else {
        continue;
      }
    }

    const tenancy = tenancyByRoomId.get(room.id);
    if (!tenancy || month < tenancy.start_month) {
      results.push({ roomId: room.id, roomName: room.name, status: "skipped_no_tenancy", month });
      continue;
    }

    // Đã có hóa đơn cho kỳ này?
    const existingKey = `${room.id}:${month}`;
    const existing = invoiceMap.get(existingKey);
    if (existing) {
      results.push({ roomId: room.id, roomName: room.name, status: "skipped_exists", month });
      continue;
    }

    // ── Chuẩn bị dữ liệu tính hóa đơn ──

    try {
      // Đọc chỉ số + phụ phí, ghép input bằng lib/billing/build-invoice-input.ts — cùng logic
      // với generateInvoiceForRoom (docs/BILLING.md § 7).
      const [{ data: meterReadings }, { data: waterReading }, { data: allApprovedFees }, { data: roomInvoices }] =
        await Promise.all([
          supabase.from("meter_readings").select("*").eq("room_id", room.id).eq("month", month),
          supabase.from("water_readings").select("*").eq("room_id", room.id).eq("month", month).maybeSingle(),
          supabase
            .from("extra_fees")
            .select("id, fee_name, amount, note, status, month, invoice_id, tenancy_id")
            .eq("room_id", room.id)
            .eq("status", "approved")
            .lte("month", month),
          supabase.from("invoices").select("id, month, status, kind").eq("room_id", room.id),
        ]);

      const eligibleFees = selectEligibleExtraFees(rowsOfTenancy(allApprovedFees ?? [], tenancy.id), roomInvoices ?? [], month);
      const built = buildInvoiceInput({
        room,
        config,
        meterReadings: meterReadings ?? [],
        waterReading: waterReading ?? null,
        extraFees: toExtraFeeItems(eligibleFees, month),
      });
      if (!built.ok) {
        results.push({
          roomId: room.id,
          roomName: room.name,
          status: built.missing === "meter" ? "skipped_missing_meter" : "skipped_missing_water",
          month,
        });
        continue;
      }

      // ── Tính hóa đơn ──
      // Khoản trừ cho tenant + phần trừ chuyển từ kỳ trước (docs/BILLING.md § 5b).
      const credits = await loadCreditsContext(supabase, room.id, month, tenancy.id);
      const breakdown = applyCredits(calculateInvoice(built.input), credits.items, credits.carryIn);
      const nothingToPay = breakdown.totalAmount === 0;

      const qrUrl = bankInfo && !nothingToPay
        ? buildVietQrUrl({
            bankCode: bankInfo.bank_code,
            accountNo: bankInfo.account_no,
            accountName: bankInfo.account_name,
            amount: breakdown.totalAmount,
            addInfo: buildTransferContent(room.name, month),
          })
        : null;

      // ── Lưu hóa đơn ──
      const { data: savedInvoice, error: saveError } = await supabase
        .from("invoices")
        .insert(
          {
            room_id: room.id,
            month,
            breakdown: breakdown as unknown as Json,
            total_amount: breakdown.totalAmount,
            qr_url: qrUrl,
            tenancy_id: tenancy.id,
            kind: "monthly",
            status: nothingToPay ? "paid" : "unpaid",
            paid_at: nothingToPay ? new Date().toISOString() : null,
          }
        )
        .select("id")
        .single();

      if (saveError || !savedInvoice) {
        results.push({
          roomId: room.id,
          roomName: room.name,
          status: "error",
          month,
          error: saveError?.message ?? "Không thể lưu hóa đơn.",
        });
        continue;
      }

      // Gắn invoice_id cho extra_fees
      const eligibleFeeIds = eligibleFees.map((f) => f.id);
      if (eligibleFeeIds.length > 0) {
        await supabase.from("extra_fees").update({ invoice_id: savedInvoice.id }).in("id", eligibleFeeIds);
      }

      // Thông báo tenant
      await notifyTenants(supabase, room.id, savedInvoice.id, month, breakdown.totalAmount);

      results.push({
        roomId: room.id,
        roomName: room.name,
        status: "created",
        month,
        totalAmount: breakdown.totalAmount,
      });
    } catch (err) {
      results.push({
        roomId: room.id,
        roomName: room.name,
        status: "error",
        month,
        error: err instanceof Error ? err.message : "Unknown error",
      });
    }
  }

  const created = results.filter((r) => r.status === "created");
  const skippedMeter = results.filter((r) => r.status === "skipped_missing_meter");
  const skippedWater = results.filter((r) => r.status === "skipped_missing_water");
  const errors = results.filter((r) => r.status === "error");

  return NextResponse.json({
    ok: true,
    summary: {
      total: rooms.length,
      created: created.length,
      skippedExists: results.filter((r) => r.status === "skipped_exists").length,
      skippedMissingMeter: skippedMeter.length,
      skippedMissingWater: skippedWater.length,
      errors: errors.length,
    },
    results,
  });
}
