import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AuthCard, authLink, Notice } from "@/components/AuthCard";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = { title: "Sign in · Trading Guild" };

const NOTICES: Record<string, { tone: "info" | "error"; text: string }> = {
  deleted: { tone: "info", text: "Your account and everything in it has been deleted." },
  link: { tone: "error", text: "That link has expired, was already used, or was opened in a different browser. If you were confirming your email, try signing in. It may have worked." },
};

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <AuthCard
      subtitle="Sign in to your journal."
      footer={<>New here? <Link href="/signup" className={authLink}>Create a free account</Link></>}
    >
      <Suspense fallback={null}>
        <LinkNotice searchParams={searchParams} />
      </Suspense>
      <LoginForm />
    </AuthCard>
  );
}

async function LinkNotice({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const n = NOTICES[String((await searchParams).notice ?? "")];
  return n ? <Notice tone={n.tone}>{n.text}</Notice> : null;
}
