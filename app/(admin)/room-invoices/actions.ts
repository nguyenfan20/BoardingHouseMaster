"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { createClient, createServiceRoleClient } from "@/lib/supabase/server";
import { createNotification } from "@/lib/notifications";
import { formatMonthLabel } from "@/lib/utils";

/**
 * Gửi (nhắc) hóa đơn cho các tenant trong phòng CHƯA xem: tạo thêm thông báo `invoice_created`.
 * "Đã xem" = tenant có thông báo của hóa đơn này với is_read = true (mở hóa đơn cũng đánh dấu đọc).
 */
export async function sendInvoiceToUnseenTenants(invoiceId: string): Promise<{ success: boolean; sent: number; error?: string }> {
  await requireAdmin();
  // Service role vì RLS chỉ cho mỗi user đọc thông báo của chính mình.
  const supabase = createServiceRoleClient();

  const { data: invoice } = await supabase
    .from("invoices")
    .select("id, room_id, month, total_amount, status, kind, tenancy_id")
    .eq("id", invoiceId)
    .single();
  if (!invoice) return { success: false, sent: 0, error: "Không tìm thấy hóa đơn." };
  if (invoice.status !== "unpaid") {
    return { success: false, sent: 0, error: "Hóa đơn đã thanh toán, không cần gửi lại." };
  }

  const [recipients, { data: seen }] = await Promise.all([
    // Người của lượt thuê trên hóa đơn — kỳ quyết toán có thể đã có người thuê mới ở phòng.
    invoiceRecipients(supabase, invoice),
    supabase
      .from("notifications")
      .select("user_id")
      .eq("related_table", "invoices")
      .eq("related_id", invoiceId)
      .eq("is_read", true),
  ]);
  const seenIds = new Set((seen ?? []).map((n) => n.user_id));
  const unseen = recipients.filter((id) => !seenIds.has(id));

  for (const userId of unseen) {
    await createNotification({
      userId,
      type: "invoice_created",
      title:
        invoice.kind === "settlement" ? "Quyết toán trả phòng đã sẵn sàng" : `Hóa đơn tháng ${formatMonthLabel(invoice.month)} đã sẵn sàng`,
      body: `Tổng tiền ${invoice.total_amount.toLocaleString("vi-VN")} đ.`,
      relatedTable: "invoices",
      relatedId: invoice.id,
    });
  }

  revalidatePath("/room-invoices");
  return { success: true, sent: unseen.length };
}

export interface PaidActionResult {
  success: boolean;
  error?: string;
}

/**
 * Ai nhận thông báo về một hóa đơn: thành viên lượt thuê của hóa đơn (kể cả người ĐÃ trả phòng —
 * hóa đơn quyết toán là của họ), trừ người rời phòng trước kỳ đó (`until_month`). Hóa đơn chưa gắn
 * lượt thuê (dữ liệu cũ) → tenant đang ở phòng như trước.
 */
async function invoiceRecipients(
  supabase: Awaited<ReturnType<typeof createClient>>,
  invoice: { room_id: string; month: string; tenancy_id: string | null }
): Promise<string[]> {
  if (invoice.tenancy_id) {
    const { data: members } = await supabase
      .from("tenancy_members")
      .select("user_id, until_month")
      .eq("tenancy_id", invoice.tenancy_id);
    return (members ?? []).filter((m) => !m.until_month || m.until_month >= invoice.month).map((m) => m.user_id);
  }
  const { data: tenants } = await supabase.from("users").select("id").eq("room_id", invoice.room_id).eq("role", "tenant");
  return (tenants ?? []).map((t) => t.id);
}

function revalidateInvoicePages(roomId: string, invoiceId: string) {
  revalidatePath(`/rooms/${roomId}`);
  revalidatePath("/room-invoices");
  revalidatePath(`/room-invoices/${invoiceId}`);
  revalidatePath("/dashboard");
  revalidatePath("/closing");
  revalidatePath("/invoices");
}

/**
 * Xác nhận đã thu tiền: status = paid, paid_at = now() (migration 0010), báo cho tenant của phòng.
 * Chỉ đổi khi đang `unpaid` — bấm 2 lần không gửi 2 thông báo.
 */
export async function markInvoicePaid(invoiceId: string): Promise<PaidActionResult> {
  await requireAdmin();
  const supabase = await createClient();

  const { data: invoice, error } = await supabase
    .from("invoices")
    .update({ status: "paid", paid_at: new Date().toISOString() })
    .eq("id", invoiceId)
    .eq("status", "unpaid")
    .select("id, room_id, month, total_amount, kind, tenancy_id")
    .maybeSingle();
  if (error) return { success: false, error: "Không thể cập nhật hóa đơn. Vui lòng thử lại." };
  if (!invoice) return { success: false, error: "Hóa đơn không tồn tại hoặc đã được ghi nhận thanh toán." };

  try {
    for (const userId of await invoiceRecipients(supabase, invoice)) {
      await createNotification({
        userId,
        type: "invoice_paid",
        title:
          invoice.kind === "settlement"
            ? "Đã hoàn tất quyết toán trả phòng"
            : `Hóa đơn tháng ${formatMonthLabel(invoice.month)} đã thanh toán`,
        body:
          invoice.kind === "settlement"
            ? "Quản lý đã xác nhận hoàn tất quyết toán tiền cọc."
            : `Hóa đơn số tiền ${invoice.total_amount.toLocaleString("vi-VN")} đ đã được xác nhận thanh toán.`,
        relatedTable: "invoices",
        relatedId: invoice.id,
      });
    }
  } catch {
    // Non-blocking
  }

  revalidateInvoicePages(invoice.room_id, invoice.id);
  return { success: true };
}

/**
 * Hoàn tác "đã thu" (bấm nhầm): về `unpaid`, paid_at = null, xoá thông báo `invoice_paid` đã gửi
 * cho hóa đơn này để tenant không thấy báo nhầm (docs/SCHEMA.md Quyết định #13).
 */
export async function undoInvoicePaid(invoiceId: string): Promise<PaidActionResult> {
  await requireAdmin();
  const supabase = await createClient();

  const { data: invoice, error } = await supabase
    .from("invoices")
    .update({ status: "unpaid", paid_at: null })
    .eq("id", invoiceId)
    .eq("status", "paid")
    .select("id, room_id")
    .maybeSingle();
  if (error || !invoice) return { success: false, error: "Không hoàn tác được. Vui lòng tải lại trang." };

  try {
    // Service role: RLS chỉ cho mỗi user xoá/đọc thông báo của chính mình.
    await createServiceRoleClient()
      .from("notifications")
      .delete()
      .eq("related_table", "invoices")
      .eq("related_id", invoiceId)
      .eq("type", "invoice_paid");
  } catch {
    // Non-blocking — hóa đơn đã về unpaid là đủ.
  }

  revalidateInvoicePages(invoice.room_id, invoice.id);
  return { success: true };
}
