// Đọc lượt thuê (tenancies) dùng chung cho Server Component/Action — docs/SCHEMA.md Quyết định #14.
// Nhận client Supabase từ nơi gọi (admin client, tenant client hoặc service role).
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";

export type Tenancy = Database["public"]["Tables"]["tenancies"]["Row"];
type Client = SupabaseClient<Database>;

/** Lượt thuê đang ở của phòng (end_month null), hoặc null nếu phòng trống. */
export async function getActiveTenancy(supabase: Client, roomId: string): Promise<Tenancy | null> {
  const { data } = await supabase.from("tenancies").select("*").eq("room_id", roomId).is("end_month", null).maybeSingle();
  return data ?? null;
}

/** Lượt thuê (đang ở hoặc đã kết thúc) chứa kỳ `month` của phòng. */
export async function getTenancyForMonth(supabase: Client, roomId: string, month: string): Promise<Tenancy | null> {
  const { data } = await supabase
    .from("tenancies")
    .select("*")
    .eq("room_id", roomId)
    .lte("start_month", month)
    // Lọc end_month trong query: lượt thuê không có kỳ nào (trả phòng sớm) có thể trùng start_month với lượt sau.
    .or(`end_month.is.null,end_month.gte.${month}`)
    .order("start_month", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data ?? null;
}

/** Kỳ cuối của lượt thuê gần nhất đã kết thúc (để lượt thuê mới bắt đầu sau đó). */
export async function getLastEndMonth(supabase: Client, roomId: string): Promise<string | null> {
  const { data } = await supabase
    .from("tenancies")
    .select("end_month")
    .eq("room_id", roomId)
    .not("end_month", "is", null)
    .order("end_month", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data?.end_month ?? null;
}
