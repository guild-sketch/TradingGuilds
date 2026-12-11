import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AuthCard, authLink, Notice } from "@/components/AuthCard";
import { ForgotForm } from "./ForgotForm";

export const metadata: Metadata = { title: "Reset your password · Trading Guild" };

export default function ForgotPage({ searchParams }: PageProps<"/forgot">) {
  return (
    <AuthCard subtitle="Enter your email and we'll send a link to set a new password." footer={<Link href="/login" className={authLink}>Back to sign in</Link>}>
      <Suspense fallback={null}>
        <LinkNotice searchParams={searchParams} />
      </Suspense>
      <ForgotForm />
    </AuthCard>
  );
}

async function LinkNotice({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if ((await searchParams).notice !== "link") return null;
  return <Notice tone="error">That reset link has expired, was already used, or was opened in a different browser. Request a new one below and open it in this browser.</Notice>;
}
