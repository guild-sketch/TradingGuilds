import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Notice } from "@/components/AuthCard";
import { Nav } from "@/components/Nav";
import { EMAIL_SENDING } from "@/lib/legal";
import { megabytes, STORAGE_QUOTA_MB } from "@/lib/storage-limits";
import { createClient } from "@/lib/supabase/server";
import { fmtDateTime } from "@/lib/time";
import { PasswordForm } from "../reset-password/PasswordForm";
import { DeleteForm } from "./DeleteForm";

export const metadata: Metadata = { title: "Account · Trading Guild" };

export default function AccountPage({ searchParams }: PageProps<"/account">) {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 p-6">
      <Suspense fallback={<p className="text-subtle">Loading…</p>}>
        <Account searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

const card = "border border-line bg-glass p-5";
const heading = "mb-3 font-display text-[11px] uppercase tracking-[0.18em] text-ice";

async function Account({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const supabase = await createClient();
  const [{ data: userData }, { data: admin }, { data: used, error: usedError }, sp] = await Promise.all([
    supabase.auth.getUser(), supabase.rpc("is_admin"), supabase.rpc("my_storage_used"), searchParams,
  ]);
  const user = userData.user;
  const email = user?.email;
  const agreed = user?.user_metadata?.accepted_terms_at as string | undefined;

  return (
    <>
      <Nav email={email} />
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-wider">Account</h1>
          <p className="mt-2 text-muted">{email}{user?.created_at && <> · member since {fmtDateTime(user.created_at, { dateStyle: "medium" })}</>}</p>
        </div>
        <form action="/auth/signout" method="post">
          <button className="border border-line-strong px-4 py-1.5 font-display text-[10px] uppercase tracking-widest text-muted hover:text-fg">Sign out</button>
        </form>
      </div>
      {sp.notice === "password" && <div className="mb-6 max-w-xl"><Notice>Your password has been changed.</Notice></div>}

      <div className="grid gap-6 lg:grid-cols-2">
        <section className={card}>
          <h2 className={heading}>Change password</h2>
          <div className="max-w-sm"><PasswordForm label="Change password" /></div>
          {!EMAIL_SENDING && <p className="mt-3 max-w-sm text-xs text-subtle">There&apos;s no password reset by email yet, so keep your password in a password manager.</p>}
        </section>

        <section className={`${card} space-y-4 text-sm text-muted`}>
          <h2 className={heading}>Your data</h2>
          <p>Everything you log is private to your account. The database itself refuses to show it to anyone else.</p>
          <ul className="space-y-1.5">
            <li><a href="/account/backup" className="text-ice-light hover:text-fg">Download everything (JSON backup)</a> <span className="text-subtle">· every record you&apos;ve saved, in one file</span></li>
            <li><Link href="/journal/export" className="text-ice-light hover:text-fg">Download your trades (CSV)</Link> <span className="text-subtle">· opens in a spreadsheet</span></li>
          </ul>
          {!usedError && typeof used === "number" && <StorageUse used={used} owner={admin === true} />}
          <p>
            Read the <Link href="/privacy" className="text-ice-light hover:text-fg">Privacy Policy</Link>, <Link href="/terms" className="text-ice-light hover:text-fg">Terms of Use</Link> and <Link href="/disclaimer" className="text-ice-light hover:text-fg">Risk Disclosure</Link>.
            {agreed && <> You agreed to the terms on {fmtDateTime(agreed, { dateStyle: "medium" })}.</>}
          </p>
        </section>
      </div>

      <section className="mt-10 max-w-2xl border border-loss/30 p-5">
        <h2 className="mb-2 font-display text-[11px] uppercase tracking-[0.18em] text-loss">Delete account</h2>
        {admin === true ? (
          <p className="text-sm text-muted">This is the site owner&apos;s account. It runs the shared Resources page, so it can&apos;t be deleted from here.</p>
        ) : (
          <>
            <p className="mb-4 text-sm text-muted">
              This permanently deletes your account and everything in it: trades, screenshots, reviews, playbook, backtests, market data and account rules. It can&apos;t be undone. Download your trades first if you want to keep them.
            </p>
            <DeleteForm />
          </>
        )}
      </section>
    </>
  );
}

/** Screenshots and bar files against the member's share of the site's storage. */
function StorageUse({ used, owner }: { used: number; owner: boolean }) {
  if (owner) return <p>Files: {megabytes(used)} used <span className="text-subtle">(site owner, no cap)</span>.</p>;
  const pct = Math.min(100, (used / (STORAGE_QUOTA_MB * 1024 * 1024)) * 100);
  return (
    <div>
      <p>Files: {megabytes(used)} of {STORAGE_QUOTA_MB} MB used <span className="text-subtle">(screenshots and bar data)</span></p>
      <div className="mt-1.5 h-1.5 max-w-xs bg-white/10" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)} aria-label="Storage used">
        <div className={pct >= 90 ? "h-full bg-loss" : "h-full bg-ice"} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
