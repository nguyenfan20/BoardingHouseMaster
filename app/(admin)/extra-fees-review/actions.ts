"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createNotification } from "@/lib/notifications";

export async function reviewExtraFee(
  feeId: string,
  decision: "approved" | "rejected",
  amount?: number
): Promise<{ success: boolean; error?: string }> {
  const { user } = await requireAdmin();
  // Duyệt mà không có số tiền thì calculateInvoice bỏ qua phụ phí → mất khoản thu mà không ai biết.
  if (decision === "approved" && (amount == null || !Number.isFinite(amount) || amount < 0)) {
    return { success: false, error: "Nhập số tiền trước khi duyệt." };
  }
  const supabase = await createClient();

  const updateData: {
    status: "approved" | "rejected";
    reviewed_by: string;
    reviewed_at: string;
    amount?: number;
  } = {
    status: decision,
    reviewed_by: user.id,
    reviewed_at: new Date().toISOString(),
  };

  if (decision === "approved") {
    updateData.amount = amount;
  }

  const { data: fee, error } = await supabase
    .from("extra_fees")
    .update(updateData)
    .eq("id", feeId)
    .in("status", ["pending", "declared"])
    .select()
    .single();
  if (error || !fee) return { success: false, error: "Không thể cập nhật phụ phí. Tải lại trang rồi thử lại." };

  if (fee.created_by) {
    await createNotification({
      userId: fee.created_by,
      type: decision === "approved" ? "extra_fee_approved" : "extra_fee_rejected",
      title: decision === "approved" ? `Phụ phí "${fee.fee_name}" đã được duyệt` : `Phụ phí "${fee.fee_name}" bị từ chối`,
      relatedTable: "extra_fees",
      relatedId: fee.id,
    });
  }

  revalidatePath("/extra-fees-review");
  revalidatePath("/closing");
  return { success: true };
}
