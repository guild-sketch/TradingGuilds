"use server";

import { redirect } from "next/navigation";
import { CAPTCHA_FAILED, captchaToken } from "@/lib/captcha";
import { createClient } from "@/lib/supabase/server";

export async function signIn(_: string | null, formData: FormData): Promise<string | null> {
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: String(formData.get("email") ?? "").trim(),
    password: String(formData.get("password") ?? ""),
    options: { captchaToken: captchaToken(formData) },
  });
  if (error) {
    if (error.code === "email_not_confirmed") return "Confirm your email first: open the link we sent when you signed up.";
    if (error.code === "captcha_failed") return CAPTCHA_FAILED;
    if (error.status === 429) return "Too many attempts. Wait a minute and try again.";
    return "Sign-in failed. Check your email and password.";
  }
  redirect("/journal");
}
