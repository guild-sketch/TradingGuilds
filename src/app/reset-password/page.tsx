import type { Metadata } from "next";
import { AuthCard } from "@/components/AuthCard";
import { PasswordForm } from "./PasswordForm";

export const metadata: Metadata = { title: "Set a new password · Trading Guild" };

/** Reached from a reset email: the link has already signed the member in. */
export default function ResetPasswordPage() {
  return (
    <AuthCard subtitle="Choose a new password for your account.">
      <PasswordForm then="account" />
    </AuthCard>
  );
}
