import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth";
import { Card, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { BankInfoForm } from "./bank-info-form";
import { ContactForm } from "./contact-form";

export const dynamic = "force-dynamic";

export default async function AdminBankInfoPage() {
  const supabase = await createClient();
  const [{ data: bankInfo }, me] = await Promise.all([
    supabase.from("bank_info").select("*").limit(1).maybeSingle(),
    getCurrentProfile(),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader title="Ngân hàng & liên hệ" description="Tài khoản nhận tiền trên mã QR và số điện thoại người thuê dùng để liên hệ bạn." />
      <div className="grid items-start gap-6 xl:grid-cols-2">
      <Card as="section">
        <CardHeader title="Tài khoản nhận tiền" description="Dùng để tạo mã QR chuyển khoản trên hóa đơn (VietQR)." />
        <BankInfoForm bankInfo={bankInfo} />
      </Card>
      <Card as="section">
        <CardHeader
          title="Liên hệ hiển thị cho người thuê"
          description="Hiện ở trang Hồ sơ của người thuê với nút Gọi và Nhắn Zalo."
        />
        <ContactForm fullName={me?.profile.full_name ?? ""} phone={me?.profile.phone ?? ""} />
      </Card>
      </div>
    </div>
  );
}
