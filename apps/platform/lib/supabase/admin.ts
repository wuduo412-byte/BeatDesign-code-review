import { createAdminLocalClient } from "@/lib/local/client";

// 本地实现：替代 service-role 客户端，绕过用户隔离。SERVER-ONLY。
export function createAdminClient() {
  return createAdminLocalClient();
}
