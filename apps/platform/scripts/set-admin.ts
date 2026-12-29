// Promote a user to admin.
// Usage: set -a; source .env.local; set +a
//        npx tsx scripts/set-admin.ts <email>   (or set ADMIN_EMAIL)
import { createAdminClient } from "@/lib/supabase/admin";

const EMAIL = process.argv[2] ?? process.env.ADMIN_EMAIL;

if (!EMAIL) {
  console.error(
    "Usage: npx tsx scripts/set-admin.ts <email>\n" +
      "       (or set ADMIN_EMAIL). The user must have signed in once.",
  );
  process.exit(1);
}

async function main() {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("profiles")
    .update({ role: "admin" })
    .eq("email", EMAIL)
    .select("email, role")
    .single();
  if (error) {
    console.error("failed:", error.message);
    process.exit(1);
  }
  console.log(`Set ${data.email} -> role=${data.role}`);
}

main();
