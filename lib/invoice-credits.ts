// Đọc khoản trừ cho tenant của một kỳ + phần trừ chuyển từ kỳ trước — docs/BILLING.md § 5b.
// Dùng chung cho generateInvoiceForRoom, cron, quyết toán và màn Chốt tháng.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { carryOutOf, creditsOfTenancy, type CreditItem } from "@/lib/billing/credits";

type Client = SupabaseClient<Database>;

export interface CreditsContext {
  items: CreditItem[];
  carryIn: number;
}

/**
 * `items`: khoản trừ của phòng ở kỳ `month`. `carryIn`: carryOut của hóa đơn kỳ TRƯỚC gần nhất cùng
 * lượt thuê (khác lượt thuê thì không chuyển — người thuê mới không hưởng phần trừ của người cũ).
 */
export async function loadCreditsContext(
  supabase: Client,
  roomId: string,
  month: string,
  tenancyId: string | null
): Promise<CreditsContext> {
  const [{ data: credits }, previous] = await Promise.all([
    supabase.from("invoice_credits").select("name, amount, tenancy_id").eq("room_id", roomId).eq("month", month).order("created_at"),
    tenancyId
      ? supabase
          .from("invoices")
          .select("breakdown")
          .eq("tenancy_id", tenancyId)
          .lt("month", month)
          .order("month", { ascending: false })
          .limit(1)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  return {
    items: creditsOfTenancy(credits ?? [], tenancyId).map((c) => ({ name: c.name, amount: Number(c.amount) })),
    carryIn: carryOutOf(previous.data?.breakdown ?? null),
  };
}
