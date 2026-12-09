import { createClient } from "@/lib/supabase/server";

/** The signed-in user's email, or undefined for visitors. */
export async function viewerEmail(): Promise<string | undefined> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  return (data?.claims?.email as string | undefined) ?? undefined;
}
