import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

const USERNAME_RE = /^[a-zA-Z0-9_]{3,20}$/;

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  let body: { username?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const username = (body.username ?? "").trim();
  if (!USERNAME_RE.test(username)) {
    return NextResponse.json(
      { error: "3–20 characters: letters, numbers, underscores" },
      { status: 400 },
    );
  }

  const admin = createAdminClient();
  const { error } = await admin
    .from("profiles")
    .update({ username })
    .eq("id", user.id);
  if (error) {
    const taken = error.code === "23505" || /duplicate|unique/i.test(error.message);
    return NextResponse.json(
      { error: taken ? "That username is taken" : "Could not save username" },
      { status: 400 },
    );
  }
  return NextResponse.json({ username });
}
