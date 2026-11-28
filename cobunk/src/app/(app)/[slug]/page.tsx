import Link from "next/link";
import { notFound } from "next/navigation";
import { LIVE_STAGE, MODULES, SOON_SLUG, moduleHref } from "@/lib/arch";

// Modules that aren't built yet get an honest page: what it will do and when, never a dead end.
export const dynamicParams = false;

export function generateStaticParams() {
  return Object.keys(SOON_SLUG).map((slug) => ({ slug }));
}

export default async function SoonPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const key = SOON_SLUG[slug];
  if (!key) notFound();
  const m = MODULES[key];
  const next = m.next ? MODULES[m.next] : undefined;

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
      <section className="card dusk flex flex-col gap-4 !border-0 !p-7">
        <span className="chip y self-start">Coming in build stage {m.buildStage} of 4</span>
        <h2 className="text-[26px] text-white">What {m.label} will do</h2>
        <ul className="flex flex-col gap-3">
          {(m.plan ?? []).map((line) => (
            <li key={line} className="flex gap-3 text-[15px] text-[#d7e4e3]">
              <span className="win open mt-1" style={{ width: 13 }} aria-hidden="true" />
              {line}
            </li>
          ))}
        </ul>
      </section>
      <aside className="card flex flex-col gap-3 self-start">
        <h3>What you can do now</h3>
        <p className="muted text-sm">Find houses, launch them, fill the rooms and run your homes: those steps are live now.</p>
        <div className="flex flex-col gap-2">
          <Link className="btn pri" href="/today">Go to Today</Link>
          <Link className="btn" href="/rooms">Open the Room board</Link>
          {next && next.buildStage <= LIVE_STAGE ? <Link className="btn" href={moduleHref(next.key)}>{next.label}</Link> : null}
        </div>
      </aside>
    </div>
  );
}
