"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export async function signIn(_: string | null, formData: FormData): Promise<string | null> {
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: String(formData.get("email") ?? "").trim(),
    password: String(formData.get("password") ?? ""),
  });
  if (error) {
    if (error.code === "email_not_confirmed") return "Confirm your email first: open the link we sent when you signed up.";
    if (error.status === 429) return "Too many attempts. Wait a minute and try again.";
    return "Sign-in failed. Check your email and password.";
  }
  redirect("/journal");
}
