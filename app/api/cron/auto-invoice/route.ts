import { NextResponse } from "next/server";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { autoInvoiceMonths, vietnamToday } from "@/lib/billing/billing-cycle";
import { calculateInvoice } from "@/lib/billing/generate-invoice";
import { applyCredits, carryOutOf, rowsOfTenancy } from "@/lib/billing/credits";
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
  const expected = process.env.CRON_SECRET;
  return Boolean(expected) && request.headers.get("authorization") === `Bearer ${expected}`;
}

/** Báo thành viên lượt thuê của kỳ đó, cùng quy tắc với generateInvoiceForRoom. */
async function notifyTenants(
  supabase: ReturnType<typeof createServiceClient>,
  tenancyId: string,
  invoiceId: string,
  month: string,
  totalAmount: number
) {
  const { data: members } = await supabase.from("tenancy_members").select("user_id, until_month").eq("tenancy_id", tenancyId);
  for (const t of (members ?? []).filter((m) => !m.until_month || m.until_month >= month)) {
    await supabase.from("notifications").insert({
      user_id: t.user_id,
      type: "invoice_created",
      title: `Hóa đơn tháng ${formatMonthLabel(month)} đã sẵn sàng`,
      body: totalAmount === 0 ? "Kỳ này không phải trả." : `Tổng tiền ${totalAmount.toLocaleString("vi-VN")} đ.`,
      related_table: "invoices",
      related_id: invoiceId,
    });
  }
}

// ─── Kiểu dữ liệu nội bộ ─────────────────────────────────────────────────

interface RoomResult {
  roomId: string;
  roomName: string;
  status: "created" | "skipped_needs_admin" | "skipped_no_tenancy" | "skipped_missing_meter" | "skipped_missing_water" | "error";
  month: string | null;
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
  const { data: existingInvoices } = await supabase.from("invoices").select("room_id, month").eq("kind", "monthly");
  const invoiceMonths = new Set((existingInvoices ?? []).map((inv) => `${inv.room_id}:${inv.month}`));

  // 3) Lấy thông tin ngân hàng để tạo QR
  const { data: bankInfo } = await supabase.from("bank_info").select("*").limit(1).maybeSingle();

  // 4) Duyệt từng phòng
  for (const room of rooms) {
    const config = configByRoomId.get(room.id);
    if (!config) continue;

    const tenancy = tenancyByRoomId.get(room.id);
    if (!tenancy) {
      results.push({ roomId: room.id, roomName: room.name, status: "skipped_no_tenancy", month: null });
      continue;
    }

    // Kỳ đang chốt + kỳ liền trước nếu còn sót, cũ trước (docs/BILLING.md § 7f). Kỳ nào đủ chỉ số thì lập,
    // kể cả khi chỉ số được nhập sau ngày chốt hoặc đã sang tháng mới.
    const months = autoInvoiceMonths(
      { billingDay: config.billing_day, startMonth: tenancy.start_month, hasInvoice: (m) => invoiceMonths.has(`${room.id}:${m}`) },
      today
    );
    for (const month of months) {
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
        // Kỳ sau đã có hóa đơn thì phần trừ dư không còn chuyển sang được → để admin tự lập, tránh mất khoản trừ.
        if (carryOutOf(breakdown) > 0 && (roomInvoices ?? []).some((inv) => inv.kind === "monthly" && inv.month > month)) {
          results.push({ roomId: room.id, roomName: room.name, status: "skipped_needs_admin", month });
          continue;
        }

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
        await notifyTenants(supabase, tenancy.id, savedInvoice.id, month, breakdown.totalAmount);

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
  }

  const created = results.filter((r) => r.status === "created");
  // Báo quản lý để biết app vừa tự lập hóa đơn nào.
  if (created.length > 0) {
    const { data: admins } = await supabase.from("users").select("id").eq("role", "admin");
    await supabase.from("notifications").insert(
      (admins ?? []).map((a) => ({
        user_id: a.id,
        type: "general",
        title: `Đã tự lập ${created.length} hóa đơn`,
        body: created.map((r) => `${r.roomName} (${formatMonthLabel(r.month!)})`).join(", "),
        related_table: "invoices",
      }))
    );
  }
  const skippedMeter = results.filter((r) => r.status === "skipped_missing_meter");
  const skippedWater = results.filter((r) => r.status === "skipped_missing_water");
  const errors = results.filter((r) => r.status === "error");

  return NextResponse.json({
    ok: true,
    summary: {
      total: rooms.length,
      created: created.length,
      skippedNeedsAdmin: results.filter((r) => r.status === "skipped_needs_admin").length,
      skippedMissingMeter: skippedMeter.length,
      skippedMissingWater: skippedWater.length,
      errors: errors.length,
    },
    results,
  });
}
