"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { buildRegisterUrl, generateInviteToken, INVITE_EXPIRY_DAYS } from "@/lib/invites";
import { calculateInvoice } from "@/lib/billing/generate-invoice";
import { applyCredits, rowsOfTenancy } from "@/lib/billing/credits";
import { loadCreditsContext } from "@/lib/invoice-credits";
import { buildInvoiceInput, selectEligibleExtraFees, toExtraFeeItems } from "@/lib/billing/build-invoice-input";
import { buildTransferContent, buildVietQrUrl } from "@/lib/vietqr";
import { createNotification } from "@/lib/notifications";
import { getActiveTenancy, getTenancyForMonth } from "@/lib/tenancies";
import { formatMonthLabel } from "@/lib/utils";
import type { Json, MeterType } from "@/types/database";

async function getOrigin() {
  const h = await headers();
  const proto = h.get("x-forwarded-proto") ?? "http";
  const host = h.get("host");
  return `${proto}://${host}`;
}

export async function createRoomInvite(roomId: string) {
  const { user } = await requireAdmin();
  const supabase = await createClient();

  // Link mời chỉ có nghĩa khi phòng đang có lượt thuê (người đăng ký = thành viên lượt thuê đó).
  if (!(await getActiveTenancy(supabase, roomId))) {
    throw new Error("Phòng đang trống — bấm “Nhận phòng” trước khi tạo link đăng ký.");
  }

  const token = generateInviteToken();
  const expiresAt = new Date(Date.now() + INVITE_EXPIRY_DAYS * 24 * 60 * 60 * 1000).toISOString();

  const { error } = await supabase.from("room_invites").insert({
    room_id: roomId,
    token,
    created_by: user.id,
    expires_at: expiresAt,
  });
  if (error) throw error;

  revalidatePath(`/rooms/${roomId}`);
  return { url: buildRegisterUrl(token, await getOrigin()) };
}

export async function revokeRoomInvite(inviteId: string, roomId: string) {
  await requireAdmin();
  const supabase = await createClient();

  const { error } = await supabase
    .from("room_invites")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", inviteId)
    .is("used_at", null);
  if (error) throw error;

  revalidatePath(`/rooms/${roomId}`);
}

export interface UpsertReadingResult {
  success: boolean;
  error?: string;
}

/**
 * Admin nhập/sửa chỉ số điện của phòng. Luôn khả dụng, không phụ thuộc
 * `billing_config.allow_tenant_meter_input` — cờ đó chỉ mở thêm quyền cho tenant
 * (docs/SCHEMA.md Quyết định #3), admin thì lúc nào cũng phải nhập/sửa được.
 */
export async function upsertMeterReadingAsAdmin(
  roomId: string,
  month: string,
  meterType: MeterType,
  oldIndex: number,
  newIndex: number
): Promise<UpsertReadingResult> {
  await requireAdmin();
  if (newIndex < oldIndex) {
    return { success: false, error: "Chỉ số mới không được nhỏ hơn chỉ số cũ." };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("meter_readings").upsert(
    {
      room_id: roomId,
      month,
      meter_type: meterType,
      old_index: oldIndex,
      new_index: newIndex,
      recorded_by: "admin",
    },
    { onConflict: "room_id,month,meter_type" }
  );
  if (error) return { success: false, error: "Không thể lưu chỉ số điện. Vui lòng thử lại." };

  revalidatePath(`/rooms/${roomId}`);
  revalidatePath("/meter-input");
  return { success: true };
}

/** Chỉ dùng khi `water_calc_type = 'per_m3'`. */
export async function upsertWaterReadingAsAdmin(
  roomId: string,
  month: string,
  oldIndex: number,
  newIndex: number
): Promise<UpsertReadingResult> {
  await requireAdmin();
  if (newIndex < oldIndex) {
    return { success: false, error: "Chỉ số nước mới không được nhỏ hơn chỉ số cũ." };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("water_readings").upsert(
    { room_id: roomId, month, old_index: oldIndex, new_index: newIndex },
    { onConflict: "room_id,month" }
  );
  if (error) return { success: false, error: "Không thể lưu chỉ số nước. Vui lòng thử lại." };

  revalidatePath(`/rooms/${roomId}`);
  revalidatePath("/meter-input");
  return { success: true };
}

export interface GenerateInvoiceResult {
  success: boolean;
  error?: string;
  totalAmount?: number;
}

export async function generateInvoiceForRoom(roomId: string, month: string): Promise<GenerateInvoiceResult> {
  await requireAdmin();
  const supabase = await createClient();

  const { data: room } = await supabase.from("rooms").select("*").eq("id", roomId).single();
  const { data: config } = await supabase.from("billing_config").select("*").eq("room_id", roomId).single();
  if (!room || !config) return { success: false, error: "Thiếu thông tin phòng hoặc cấu hình tính tiền." };

  const { data: existing } = await supabase
    .from("invoices")
    .select("id, status, total_amount")
    .eq("room_id", roomId)
    .eq("month", month)
    .eq("kind", "monthly")
    .maybeSingle();
  // Hóa đơn 0 đ tự "paid" (không cần thu, § 5b) → vẫn cho tạo lại vì chưa thu đồng nào.
  if (existing?.status === "paid" && existing.total_amount > 0) {
    return { success: false, error: "Hóa đơn tháng này đã thanh toán — không thể tạo lại." };
  }

  // Hóa đơn thuộc lượt thuê chứa kỳ này (tenant chỉ xem được kỳ trong lượt thuê của mình).
  const tenancy = await getTenancyForMonth(supabase, roomId, month);
  if (!tenancy) {
    return {
      success: false,
      error: `Kỳ ${formatMonthLabel(month)} không thuộc lượt thuê nào — phòng trống hoặc trước ngày nhận phòng.`,
    };
  }

  // Quyết toán cũ (trước 2027-01-01) đã tính đủ kỳ này cho người thuê đó → không lập thêm hóa đơn tháng.
  const { data: settled } = await supabase
    .from("invoices")
    .select("id")
    .eq("tenancy_id", tenancy.id)
    .eq("month", month)
    .eq("kind", "settlement")
    .maybeSingle();
  if (settled) return { success: false, error: "Kỳ này đã nằm trong hóa đơn quyết toán trả phòng." };

  const [{ data: meterReadings }, { data: waterReading }, { data: allApprovedFees }, { data: roomInvoices }] =
    await Promise.all([
      supabase.from("meter_readings").select("*").eq("room_id", roomId).eq("month", month),
      supabase.from("water_readings").select("*").eq("room_id", roomId).eq("month", month).maybeSingle(),
      // Phụ phí đã duyệt từ kỳ này trở về trước — selectEligibleExtraFees chọn cái nào vào kỳ này.
      supabase
        .from("extra_fees")
        .select("id, fee_name, amount, note, status, month, invoice_id, tenancy_id")
        .eq("room_id", roomId)
        .eq("status", "approved")
        .lte("month", month),
      supabase.from("invoices").select("id, month, status, kind").eq("room_id", roomId),
    ]);

  // Ghép input + chọn phụ phí: lib/billing/build-invoice-input.ts (docs/BILLING.md § 7).
  const eligibleFees = selectEligibleExtraFees(rowsOfTenancy(allApprovedFees ?? [], tenancy.id), roomInvoices ?? [], month);
  const built = buildInvoiceInput({
    room,
    config,
    meterReadings: meterReadings ?? [],
    waterReading: waterReading ?? null,
    extraFees: toExtraFeeItems(eligibleFees, month),
  });
  if (!built.ok) return { success: false, error: built.error };

  // Khoản trừ cho tenant + phần trừ chuyển từ kỳ trước (docs/BILLING.md § 5b).
  const credits = await loadCreditsContext(supabase, roomId, month, tenancy.id);
  const breakdown = applyCredits(calculateInvoice(built.input), credits.items, credits.carryIn);
  const nothingToPay = breakdown.totalAmount === 0;

  const { data: bankInfo } = await supabase.from("bank_info").select("*").limit(1).maybeSingle();
  // Không có gì phải trả → không QR (yêu cầu chủ dự án).
  const qrUrl = bankInfo && !nothingToPay
    ? buildVietQrUrl({
        bankCode: bankInfo.bank_code,
        accountNo: bankInfo.account_no,
        accountName: bankInfo.account_name,
        amount: breakdown.totalAmount,
        addInfo: buildTransferContent(room.name, month),
      })
    : null;

  const row = {
    room_id: roomId,
    month,
    breakdown: breakdown as unknown as Json,
    total_amount: breakdown.totalAmount,
    qr_url: qrUrl,
    tenancy_id: tenancy.id,
    kind: "monthly",
    // 0 đ → "không cần thu" (paid ngay) để không lọt vào "còn nợ"; có tiền → chưa thu.
    status: nothingToPay ? "paid" : "unpaid",
    paid_at: nothingToPay ? new Date().toISOString() : null,
  };
  // Không upsert: UNIQUE (room, kỳ) chỉ còn cho hóa đơn tháng (index một phần, migration 0013) — trùng thì insert lỗi.
  const { data: savedInvoice, error } = await (existing
    ? supabase.from("invoices").update(row).eq("id", existing.id).select("id").single()
    : supabase.from("invoices").insert(row).select("id").single());

  if (error || !savedInvoice) return { success: false, error: "Không thể lưu hóa đơn. Vui lòng thử lại." };

  // Gắn invoice_id cho các phụ phí đã được đưa vào hóa đơn này
  const eligibleFeeIds = eligibleFees.map((f) => f.id);
  if (eligibleFeeIds.length > 0) {
    await supabase
      .from("extra_fees")
      .update({ invoice_id: savedInvoice.id })
      .in("id", eligibleFeeIds);
  }

  // Chỉ báo khi hóa đơn được tạo MỚI, không báo lại mỗi lần admin bấm cập nhật
  // (docs/NOTIFICATIONS.md § Khi nào tạo notification).
  if (!existing) {
    try {
      // Thành viên lượt thuê của kỳ này (không phải "ai đang ở phòng") — docs/SCHEMA.md Quyết định #14.
      const { data: members } = await supabase
        .from("tenancy_members")
        .select("user_id, until_month")
        .eq("tenancy_id", tenancy.id);
      const tenants = (members ?? [])
        .filter((m) => !m.until_month || m.until_month >= month)
        .map((m) => ({ id: m.user_id }));
      for (const t of tenants) {
        await createNotification({
          userId: t.id,
          type: "invoice_created",
          title: `Hóa đơn tháng ${formatMonthLabel(month)} đã sẵn sàng`,
          body: nothingToPay
            ? `Kỳ này không phải trả (đã trừ khoản quản lý thiếu bạn)${
                breakdown.credits?.carryOut ? `, còn ${breakdown.credits.carryOut.toLocaleString("vi-VN")} đ trừ tiếp kỳ sau` : ""
              }.`
            : `Tổng tiền ${breakdown.totalAmount.toLocaleString("vi-VN")} đ.`,
          relatedTable: "invoices",
          relatedId: savedInvoice.id,
        });
      }
    } catch {
      // Non-blocking
    }
  }

  revalidatePath(`/rooms/${roomId}`);
  revalidatePath("/invoices");
  return { success: true, totalAmount: breakdown.totalAmount };
}

// markInvoicePaid / undoInvoicePaid: chuyển sang app/(admin)/room-invoices/actions.ts (issue #12)
// để danh sách hóa đơn, chi tiết hóa đơn và trang phòng dùng chung.

export async function listRoomInvites(roomId: string) {
  await requireAdmin();
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("room_invites")
    .select("*")
    .eq("room_id", roomId)
    .order("created_at", { ascending: false });
  if (error) throw error;

  return data;
}
