import ProvidersAdminPanel from "@/components/app/providers-admin";
import { requireAdmin } from "@/lib/session";

export const metadata = { title: "渠道管理 · AI 视觉创作平台" };

export default async function ProvidersPage() {
  await requireAdmin("/admin/channels");
  return <ProvidersAdminPanel channels />;
}
