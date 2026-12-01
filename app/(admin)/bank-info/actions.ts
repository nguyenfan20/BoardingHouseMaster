"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { normalizeVnPhone } from "@/lib/contact";
import { findBank } from "@/lib/banks";
import { normalizeAccountName } from "@/lib/text";

export interface UpsertBankInfoInput {
  id?: string;
  bankCode: string;
  accountNo: string;
  accountName: string;
}

export interface UpsertBankInfoResult {
  success: boolean;
  error?: string;
}

/**
 * Lưu tài khoản nhận tiền cho QR (issue #14). Ngân hàng phải nằm trong danh sách `lib/banks.ts`
 * (lưu BIN), trừ khi giữ nguyên mã cũ đã lưu; STK chỉ chữ số; tên chủ TK chuẩn hoá IN HOA không dấu.
 */
export async function upsertBankInfo(input: UpsertBankInfoInput): Promise<UpsertBankInfoResult> {
  await requireAdmin();
  const supabase = await createClient();

  const bank = findBank(input.bankCode);
  let bankCode = bank?.bin ?? null;
  if (!bankCode && input.id) {
    // Mã cũ không có trong danh sách (VD ngân hàng hiếm) — cho giữ nguyên, không cho nhập mã mới tuỳ ý.
    const { data: current } = await supabase.from("bank_info").select("bank_code").eq("id", input.id).maybeSingle();
    if (current && current.bank_code === input.bankCode) bankCode = current.bank_code;
  }
  if (!bankCode) return { success: false, error: "Vui lòng chọn ngân hàng trong danh sách." };

  const accountNo = input.accountNo.replace(/\s+/g, "");
  if (!/^\d{6,19}$/.test(accountNo)) return { success: false, error: "Số tài khoản chỉ gồm chữ số (6–19 số)." };
  const accountName = normalizeAccountName(input.accountName);
  if (!accountName) return { success: false, error: "Vui lòng nhập tên chủ tài khoản." };

  const { error } = await supabase.from("bank_info").upsert({
    id: input.id,
    bank_code: bankCode,
    account_no: accountNo,
    account_name: accountName,
    is_active: true,
  });
  if (error) return { success: false, error: "Không thể lưu thông tin ngân hàng. Vui lòng thử lại." };

  revalidatePath("/bank-info");
  return { success: true };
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
