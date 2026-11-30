import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/page-header";
import { BillingConfigForm } from "./billing-config-form";

export const dynamic = "force-dynamic";

export default async function BillingConfigDetailPage({ params }: { params: Promise<{ roomId: string }> }) {
  const { roomId } = await params;
  const supabase = await createClient();

  const { data: room } = await supabase.from("rooms").select("id, name").eq("id", roomId).single();
  if (!room) notFound();

  const { data: config } = await supabase.from("billing_config").select("*").eq("room_id", roomId).single();
  if (!config) notFound();

  return (
    <div className="max-w-xl space-y-6">
      <PageHeader
        back={{ href: "/billing-config", label: "Cấu hình tính tiền" }}
        title={`Cấu hình tính tiền — ${room.name}`}
      />
      <BillingConfigForm roomId={roomId} config={config} />
    </div>
  );
}
