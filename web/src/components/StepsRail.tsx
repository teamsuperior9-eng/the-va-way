import { STEPS } from "@/content/site";

// "How it works" as the mockup draws it: a plain four-card row on paper, each card with its number,
// when it happens, and what it takes. The #how anchor sits on the section itself now, so a cold
// /#how load lands under the fixed header without any scroll repair.
export default function StepsRail() {
  return (
    <section id="how" className="scroll-mt-28 py-24 lg:py-32">
      <div className="wrap">
        <p className="flex items-center gap-2.5 text-[0.7rem] font-bold uppercase tracking-[0.2em] text-terra">
          <span className="h-px w-[22px] bg-current opacity-50" aria-hidden="true" />
          How it works
        </p>
        <h2 className="mt-5 max-w-[24ch] text-[clamp(2.2rem,3.9vw,3.1rem)] font-extrabold leading-[1.02] tracking-[-0.04em]">
          From &ldquo;hi&rdquo; to your keys, in about a{" "}
          <span className="font-serif font-normal italic text-terra">week.</span>
        </h2>
        <ol className="mt-11 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((s, i) => (
            <li
              key={s.t}
              className="rounded-[18px] border border-line/60 bg-white p-6 shadow-soft"
            >
              <p className="font-serif text-2xl italic leading-none text-terra">
                {String(i + 1).padStart(2, "0")}
              </p>
              <p className="mt-3.5 text-[0.68rem] font-semibold uppercase tracking-[0.15em] text-muted">
                {s.when}
              </p>
              <h3 className="mt-1.5 text-[1.02rem] font-bold tracking-[-0.02em]">{s.t}</h3>
              <p className="mt-2 text-[0.88rem] leading-relaxed text-muted">{s.d}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
