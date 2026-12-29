import { createServerLocalClient } from "@/lib/local/client";

// 本地实现：替代 @supabase/ssr 的请求绑定客户端。调用签名保持不变。
export async function createClient(admin=false) {
  return await createServerLocalClient(admin);
}
