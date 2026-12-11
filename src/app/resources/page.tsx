import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { Nav } from "@/components/Nav";
import { ResourceAdmin, ResourceForm, TermAdmin, TermForm, type ResourceRow, type TermRow } from "@/components/ResourceEditors";
import { dayKey } from "@/lib/calendar";
import { parseNtTime } from "@/lib/ninjatrader";
import { getChannelUploads, getVideoMeta } from "@/lib/sources";
import { createClient } from "@/lib/supabase/server";
import { APP_TIMEZONE } from "@/lib/time";
import { viewerIsAdmin } from "@/lib/viewer";
import { thumbnail, videoId } from "@/lib/youtube";

export const metadata: Metadata = {
  title: "Resources · Trading Guild",
  description: "A free, curated guide for MES and MNQ futures traders: videos, channels, a fractal model glossary and contract specs.",
};

type Row = ResourceRow & { kind: "channel" | "video" | "link" };

export default function ResourcesPage() {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 p-6">
      <Suspense fallback={<p className="text-subtle">Loading…</p>}>
        <Resources />
      </Suspense>
    </main>
  );
}

async function Resources() {
  const supabase = await createClient();
  const [{ data: claims }, { data: res }, { data: terms }] = await Promise.all([
    supabase.auth.getClaims(),
    supabase.from("resources").select("id, kind, url, title, author, topic, note, position").order("position").order("created_at"),
    supabase.from("glossary_terms").select("id, term, definition, position").order("position").order("term"),
  ]);
  const email = claims?.claims?.email as string | undefined;
  const editable = !!email && (await viewerIsAdmin()); // the database enforces this too
  const rows = (res ?? []) as Row[];

  // Topics in the order of their first resource
  const topics: [string, Row[]][] = [];
  for (const r of rows) {
    const t = topics.find(([name]) => name === r.topic);
    if (t) t[1].push(r); else topics.push([r.topic, [r]]);
  }
  const topicNames = topics.map(([t]) => t);

  return (
    <>
      <Nav email={email} />
      <section className="mb-12">
        <h1 className="text-3xl font-bold tracking-wider">Resources</h1>
        <p className="mt-3 max-w-2xl text-muted">
          A free, hand-picked guide for traders learning to trade MES and MNQ futures with the fractal model.
          Videos, channels, the vocabulary, and the contract details in one place.
        </p>
      </section>

      {editable && (
        <section className="mb-12 space-y-3">
          <SectionTitle>Add a resource</SectionTitle>
          <ResourceForm topics={topicNames} />
        </section>
      )}

      <div className="space-y-14">
        {topics.length === 0 && <p className="text-subtle">No resources yet.</p>}
        {topics.map(([topic, items]) => (
          <section key={topic} className="space-y-5">
            <SectionTitle>{topic}</SectionTitle>
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {items.map((r) => (
                <article key={r.id} className="flex flex-col border border-line bg-glass">
                  {r.kind === "video" ? <VideoCard r={r} /> : r.kind === "channel" ? <ChannelCard r={r} /> : <LinkCard r={r} />}
                  {editable && <div className="px-4 pb-4"><ResourceAdmin resource={r} topics={topicNames} /></div>}
                </article>
              ))}
            </div>
          </section>
        ))}

        <section className="space-y-5">
          <SectionTitle>Glossary</SectionTitle>
          {(terms ?? []).length === 0 && <p className="text-sm text-subtle">No terms yet.</p>}
          <dl className={(terms ?? []).length ? "divide-y divide-line border border-line bg-glass" : "hidden"}>
            {((terms ?? []) as TermRow[]).map((t) => (
              <div key={t.id} className="grid gap-1 px-5 py-4 md:grid-cols-[220px_1fr] md:gap-6">
                <dt className="font-display text-xs font-semibold uppercase tracking-[0.12em] text-ice-light">{t.term}</dt>
                <dd className="text-sm text-muted">{t.definition}{editable && <TermAdmin term={t} />}</dd>
              </div>
            ))}
          </dl>
          {editable && <TermForm />}
        </section>

        <Suspense fallback={null}>
          <ContractSpecs />
        </Suspense>

        <p className="border-t border-line pt-6 text-xs text-subtle">
          Not affiliated with any creator or firm listed. Educational content only, not financial advice. Futures trading carries substantial risk of loss.
        </p>
      </div>
    </>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return <h2 className="flex items-center gap-3 text-sm font-semibold tracking-[0.15em] before:h-3 before:w-0.5 before:bg-ice">{children}</h2>;
}

async function VideoCard({ r }: { r: Row }) {
  const id = videoId(r.url)!;
  const meta = await getVideoMeta(r.url); // cached for weeks; also gives the channel link
  const title = r.title ?? meta?.title ?? "YouTube video";
  const author = r.author ?? meta?.author ?? "";
  return (
    <div className="group flex flex-1 flex-col">
      <a href={r.url} target="_blank" rel="noreferrer" className="relative block aspect-video overflow-hidden bg-ink">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={thumbnail(id)} alt="" loading="lazy" className="h-full w-full object-cover opacity-85 transition-opacity group-hover:opacity-100" />
        <span className="absolute bottom-2 right-2 bg-black/80 px-2 py-0.5 font-display text-[9px] uppercase tracking-widest">▶ Watch</span>
      </a>
      <div className="flex-1 p-4">
        <a href={r.url} target="_blank" rel="noreferrer" className="text-sm font-medium leading-snug hover:text-ice-light">{title}</a>
        {author && (
          meta?.authorUrl ? (
            <a href={meta.authorUrl} target="_blank" rel="noreferrer" className="mt-1 block text-xs text-subtle hover:text-ice-light">{author} · Channel ↗</a>
          ) : <p className="mt-1 text-xs text-subtle">{author}</p>
        )}
        {r.note && <p className="mt-2 text-sm text-muted">{r.note}</p>}
      </div>
    </div>
  );
}

async function ChannelCard({ r }: { r: Row }) {
  const uploads = await getChannelUploads(r.url);
  return (
    <div className="flex flex-1 flex-col p-4">
      <div className="font-display text-[9px] uppercase tracking-[0.2em] text-ice">Channel</div>
      <a href={r.url} target="_blank" rel="noreferrer" className="mt-1 text-lg font-semibold hover:text-ice-light">{r.title ?? r.url}</a>
      {r.note && <p className="mt-2 text-sm text-muted">{r.note}</p>}
      <a href={r.url} target="_blank" rel="noreferrer" className="mt-3 inline-block w-fit border border-ice/60 px-3 py-1.5 font-display text-[9px] uppercase tracking-widest text-ice-light transition-colors hover:bg-ice hover:text-fg">Visit channel ↗</a>
      {uploads.length > 0 && (
        <>
          <div className="mt-4 font-display text-[9px] uppercase tracking-[0.2em] text-subtle">Latest uploads</div>
          <ul className="mt-2 space-y-2">
            {uploads.map((u) => (
              <li key={u.link}>
                <a href={u.link} target="_blank" rel="noreferrer" className="flex gap-3 hover:text-ice-light">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {u.id && <img src={thumbnail(u.id)} alt="" loading="lazy" className="aspect-video w-24 shrink-0 object-cover" />}
                  <span className="line-clamp-2 text-xs">{u.title}</span>
                </a>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function LinkCard({ r }: { r: Row }) {
  let host = "";
  try { host = new URL(r.url).hostname.replace(/^www\./, ""); } catch {}
  return (
    <a href={r.url} target="_blank" rel="noreferrer" className="group flex flex-1 flex-col p-4">
      <div className="font-display text-[9px] uppercase tracking-[0.2em] text-ice">{r.author ?? host}</div>
      <h3 className="mt-1 text-sm font-medium group-hover:text-ice-light">{r.title} ↗</h3>
      {r.note && <p className="mt-2 text-sm text-muted">{r.note}</p>}
    </a>
  );
}

async function ContractSpecs() {
  await connection();
  const [y, m, d] = dayKey(new Date().toISOString(), APP_TIMEZONE).split("-").map(Number);
  const ct = (t: string) => parseNtTime(`${m}/${d}/${y} ${t}`, "America/Chicago")!;
  const az = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { timeZone: APP_TIMEZONE, hour: "numeric", minute: "2-digit" });
  const open = az(ct("5:00:00 PM"));
  const close = az(ct("4:00:00 PM"));
  const specs = [
    ["Contract", "Micro E-mini S&P 500 (MES)", "Micro E-mini Nasdaq-100 (MNQ)"],
    ["Tick size", "0.25 index points", "0.25 index points"],
    ["Tick value", "$1.25", "$0.50"],
    ["Point value", "$5.00", "$2.00"],
    ["Contract size", "$5 × S&P 500 index", "$2 × Nasdaq-100 index"],
  ];
  return (
    <section className="space-y-5">
      <SectionTitle>MES and MNQ quick reference</SectionTitle>
      <div className="overflow-x-auto border border-line bg-glass">
        <table className="w-full text-sm">
          <tbody className="divide-y divide-line">
            {specs.map(([k, a, b], i) => (
              <tr key={k} className={i === 0 ? "font-display text-[10px] uppercase tracking-[0.15em] text-subtle" : ""}>
                <td className="px-5 py-3 text-muted">{i === 0 ? "" : k}</td>
                <td className="px-5 py-3">{a}</td>
                <td className="px-5 py-3">{b}</td>
              </tr>
            ))}
            <tr>
              <td className="px-5 py-3 text-muted">Trading hours</td>
              <td className="px-5 py-3" colSpan={2}>
                Sunday to Friday, {open} to {close} Arizona time (5:00 PM to 4:00 PM CT), with a daily one-hour break.
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p className="text-xs text-subtle">Specs from CME Group contract listings. Check <a className="hover:text-fg" href="https://www.cmegroup.com/markets/equities/sp/micro-e-mini-sandp-500.contractSpecs.html" target="_blank" rel="noreferrer">CME Group</a> before relying on them.</p>
    </section>
  );
}
