import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AuthCard, authLink, Notice } from "@/components/AuthCard";
import { Contact } from "@/components/LegalPage";
import { EMAIL_SENDING } from "@/lib/legal";
import { ForgotForm } from "./ForgotForm";

export const metadata: Metadata = { title: "Reset your password · Trading Guild" };

export default function ForgotPage({ searchParams }: PageProps<"/forgot">) {
  if (!EMAIL_SENDING) {
    return (
      <AuthCard subtitle="Forgot your password?" footer={<Link href="/login" className={authLink}>Back to sign in</Link>}>
        <div className="space-y-3 text-sm leading-relaxed text-muted">
          <p>This site can&apos;t send reset emails yet, so a forgotten password can&apos;t be reset from here.</p>
          <p>Try the passwords you saved in your browser or password manager first. If you&apos;re signed in somewhere, you can change your password on the Account page.</p>
          <p>Still locked out? Email <Contact /> from the address on the account.</p>
        </div>
      </AuthCard>
    );
  }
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
