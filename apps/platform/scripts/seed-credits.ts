// Grant mock credits to a user (alpha seeding). Server-side via the grant RPC.
// Usage: set -a; source .env.local; set +a
//        npx tsx scripts/seed-credits.ts <email> [amount=1000]
//   (or set ADMIN_EMAIL instead of passing <email>)
import { createAdminClient } from "@/lib/supabase/admin";

const EMAIL = process.argv[2] ?? process.env.ADMIN_EMAIL;
const AMOUNT = Number(process.argv[3] ?? 1000);

if (!EMAIL) {
  console.error(
    "Usage: npx tsx scripts/seed-credits.ts <email> [amount=1000]\n" +
      "       (or set ADMIN_EMAIL). The user must have signed in once.",
  );
  process.exit(1);
}
if (!Number.isInteger(AMOUNT) || AMOUNT <= 0) {
  console.error(`Invalid amount: ${process.argv[3]} (expected a positive integer)`);
  process.exit(1);
}

async function main() {
  const admin = createAdminClient();

  const { data: prof } = await admin
    .from("profiles")
    .select("id, credit_balance")
    .eq("email", EMAIL)
    .single();

  if (!prof) {
    console.error(`No profile for ${EMAIL} — sign in once first.`);
    process.exit(1);
  }

  const { data: newBalance, error } = await admin.rpc("grant_credits", {
    p_user: prof.id,
    p_amount: AMOUNT,
    p_description: "alpha seed",
  });

  if (error) {
    console.error("grant failed:", error.message);
    process.exit(1);
  }

  console.log(
    `Granted ${AMOUNT} to ${EMAIL}. Balance: ${prof.credit_balance} -> ${newBalance}`,
  );
}

main();
