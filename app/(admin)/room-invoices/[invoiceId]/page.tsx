import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { InvoiceCard } from "@/components/invoice-card";
import { PageHeader } from "@/components/ui/page-header";
import { formatMonthLabel } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function AdminInvoiceDetailPage({ params }: { params: Promise<{ invoiceId: string }> }) {
  const { invoiceId } = await params;
  const supabase = await createClient();

  const { data: invoice } = await supabase.from("invoices").select("*").eq("id", invoiceId).single();
  if (!invoice) notFound();
  const { data: room } = await supabase.from("rooms").select("name").eq("id", invoice.room_id).single();

  return (
    <div className="max-w-2xl space-y-4">
      <PageHeader
        back={{ href: "/room-invoices", label: "Danh sách hóa đơn" }}
        title={`Hóa đơn ${room?.name ?? ""} · Tháng ${formatMonthLabel(invoice.month)}`}
      />
      <InvoiceCard invoice={invoice} roomName={room?.name} />
    </div>
  );
}
