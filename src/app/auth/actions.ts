"use server";

import { redirect } from "next/navigation";
import { passwordProblem } from "@/lib/auth-helpers";
import { CAPTCHA_FAILED, captchaToken } from "@/lib/captcha";
import { EMAIL_SENDING, TERMS_VERSION } from "@/lib/legal";
import { siteOrigin } from "@/lib/site-origin";
import { createClient } from "@/lib/supabase/server";

export type AuthState = { error?: string; done?: string; email?: string } | null;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function signUp(_: AuthState, fd: FormData): Promise<AuthState> {
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  const password = String(fd.get("password") ?? "");
  if (!EMAIL.test(email) || email.length > 254) return { error: "Enter a valid email address.", email };
  const pw = passwordProblem(password);
  if (pw) return { error: pw, email };
  if (fd.get("agree") !== "on") return { error: "Please confirm you are 18 or older and agree to the Terms and Privacy Policy.", email };
  // Honeypot: people never see this field, simple bots fill it in.
  if (String(fd.get("company") ?? "") !== "") return { error: "Couldn't create the account. Please try again.", email };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: `${await siteOrigin()}/auth/confirm?next=/journal`,
      captchaToken: captchaToken(fd),
      data: { terms_version: TERMS_VERSION, accepted_terms_at: new Date().toISOString(), age_18_plus: true },
    },
  });
  if (error) {
    if (error.code === "signup_disabled") return { error: "Sign-ups are closed right now.", email };
    if (error.code === "captcha_failed") return { error: CAPTCHA_FAILED, email };
    if (error.code === "weak_password") return { error: "Choose a stronger password.", email };
    if (error.code === "user_already_exists" || error.code === "email_exists") return { error: "There's already an account with that email. Sign in instead.", email };
    if (error.code === "over_email_send_rate_limit" || error.status === 429) return { error: "Too many sign-ups just now. Please try again in a little while.", email };
    return { error: "Couldn't create the account. Please try again.", email };
  }
  // With email confirmation off, Supabase signs the new member straight in.
  if (data.session) redirect("/journal");
  // Supabase still wants a confirmation email, which this site can't send yet.
  if (!EMAIL_SENDING) return { error: "Your account was created but can't be opened yet. Please try again later.", email };
  // Otherwise the same message whether or not the address already had an account.
  return { done: `Check ${email} for a link to confirm your address, then sign in.` };
}

export async function requestReset(_: AuthState, fd: FormData): Promise<AuthState> {
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  if (!EMAIL.test(email)) return { error: "Enter a valid email address.", email };
  if (!EMAIL_SENDING) return { error: "Password reset by email isn't switched on yet.", email };
  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${await siteOrigin()}/auth/confirm?next=/reset-password`, captchaToken: captchaToken(fd) });
  if (error && (error.code === "over_email_send_rate_limit" || error.status === 429))
    return { error: "Too many requests just now. Please try again in a little while.", email };
  return { done: `If ${email} has an account, a reset link is on its way. Open it in this browser.` };
}

/** Sets a new password for the signed-in user: after a reset link, or from the Account page. */
export async function setPassword(_: AuthState, fd: FormData): Promise<AuthState> {
  const password = String(fd.get("password") ?? "");
  const pw = passwordProblem(password);
  if (pw) return { error: pw };
  if (password !== String(fd.get("confirm") ?? "")) return { error: "The two passwords don't match." };
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims) return { error: "Your reset link has expired. Request a new one." };
  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    if (error.code === "same_password") return { error: "That's your current password. Choose a new one." };
    if (error.code === "weak_password") return { error: "Choose a stronger password." };
    if (error.code === "reauthentication_needed") return { error: "For safety, sign out, sign in again, then change your password." };
    return { error: "Couldn't change the password. Please try again." };
  }
  if (fd.get("then") === "account") redirect("/account?notice=password");
  return { done: "Password changed." };
}

/**
 * Deletes the signed-in member's account: their files first (Supabase won't delete a user who
 * still owns files), then the account, which takes every row with it.
 */
export async function deleteMyAccount(_: AuthState, fd: FormData): Promise<AuthState> {
  if (String(fd.get("confirm") ?? "").trim() !== "DELETE") return { error: "That didn't match. Type DELETE in capitals." };
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const uid = claims?.claims?.sub;
  if (!uid) return { error: "You're signed out. Sign in and try again." };
  const { data: admin } = await supabase.rpc("is_admin");
  if (admin === true) return { error: "This is the site's owner account, so it can't be deleted from here." };

  for (const bucket of ["screenshots", "market-data"]) {
    const paths: string[] = [];
    const { data: top, error } = await supabase.storage.from(bucket).list(uid, { limit: 1000 });
    if (error) return { error: "Couldn't remove your files. Nothing was deleted; please try again." };
    for (const item of top ?? []) {
      if (item.id) { paths.push(`${uid}/${item.name}`); continue; }
      const { data: inner } = await supabase.storage.from(bucket).list(`${uid}/${item.name}`, { limit: 1000 });
      for (const f of inner ?? []) if (f.id) paths.push(`${uid}/${item.name}/${f.name}`);
    }
    for (let i = 0; i < paths.length; i += 100) {
      const { error: rmError } = await supabase.storage.from(bucket).remove(paths.slice(i, i + 100));
      if (rmError) return { error: "Couldn't remove all of your files. Please try again." };
    }
  }

  const { error } = await supabase.rpc("delete_my_account");
  if (error) return { error: "Couldn't delete the account. Your files are gone, but your journal is still here. Please try again, or contact us." };
  await supabase.auth.signOut({ scope: "local" });
  redirect("/login?notice=deleted");
}
