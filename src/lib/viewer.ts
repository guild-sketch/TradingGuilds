import { createClient } from "@/lib/supabase/server";

/** The signed-in user's email, or undefined for visitors. */
export async function viewerEmail(): Promise<string | undefined> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  return (data?.claims?.email as string | undefined) ?? undefined;
}

/**
 * Whether the signed-in user is a site admin (the site's owner). Admins edit the shared
 * Resources page and see owner-only extras. Anyone else, and any error, counts as not.
 */
export async function viewerIsAdmin(): Promise<boolean> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("is_admin");
  return !error && data === true;
}
