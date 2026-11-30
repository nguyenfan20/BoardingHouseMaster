"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { normalizeVnPhone } from "@/lib/contact";

export interface UpsertBankInfoInput {
  id?: string;
  bankCode: string;
  accountNo: string;
  accountName: string;
}

export async function upsertBankInfo(input: UpsertBankInfoInput) {
  await requireAdmin();
  const supabase = await createClient();

  const { error } = await supabase.from("bank_info").upsert({
    id: input.id,
    bank_code: input.bankCode,
    account_no: input.accountNo,
    account_name: input.accountName,
    is_active: true,
  });
  if (error) throw error;

  revalidatePath("/bank-info");
}

export interface UpdateMyContactResult {
  success: boolean;
  error?: string;
}

/**
 * Admin sửa họ tên/SĐT của chính mình — hiển thị cho tenant ở trang Hồ sơ làm "Liên hệ chủ nhà"
 * (issue #10). Chỉ ghi 2 field này, không đụng role/room_id.
 */
export async function updateMyContact(fullName: string, phone: string): Promise<UpdateMyContactResult> {
  const { user } = await requireAdmin();
  const trimmedPhone = phone.trim();
  if (trimmedPhone && !normalizeVnPhone(trimmedPhone)) {
    return { success: false, error: "Số điện thoại không hợp lệ (cần 10 số, VD 0912 345 678)." };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("users")
    .update({ full_name: fullName.trim() || null, phone: trimmedPhone || null })
    .eq("id", user.id);
  if (error) return { success: false, error: "Không thể lưu. Vui lòng thử lại." };

  revalidatePath("/bank-info");
  revalidatePath("/profile");
  return { success: true };
}
