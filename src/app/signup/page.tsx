import type { Metadata } from "next";
import Link from "next/link";
import { AuthCard, authLink } from "@/components/AuthCard";
import { SignupForm } from "./SignupForm";

export const metadata: Metadata = { title: "Create an account · Trading Guild" };

export default function SignupPage() {
  return (
    <AuthCard
      subtitle="A free, private journal, backtester and risk tracker for MES and MNQ. Only you can see what you log."
      footer={<>Already have an account? <Link href="/login" className={authLink}>Sign in</Link></>}
    >
      <SignupForm />
    </AuthCard>
  );
}
