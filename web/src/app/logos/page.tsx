import type { Metadata } from "next";
import { WordmarkInline } from "@/components/brand";
import { DoorwayMark, type DoorInner } from "@/components/logos";
import { PLACEMENTS } from "@/components/logo-type";

// What could stand in the door's light instead of the F.
const INNERS: { key: DoorInner; name: string; idea: string }[] = [
  { key: "f", name: "The F (before)", idea: "The light's shadows draw the F of Fortwell. A hidden letter you notice the second time." },
  { key: "bed", name: "A bed", idea: "A twin bed, side on, in the light: your room is in here. Says what we offer without a word." },
  { key: "key", name: "A key", idea: "An upright key: move-in ready, the keys are yours." },
  { key: "steps", name: "Steps (now)", idea: "Three stairs climbing into the light: a step up, a fresh start." },
  { key: "lamp", name: "A lamp", idea: "A lit lamp with a terracotta shade: someone left the light on for you." },
  { key: "sun", name: "Sunrise", idea: "A terracotta sun coming up on the floor line: a new day, a place to land." },
  { key: "house", name: "A house", idea: "A small house standing in the doorway, its own little door lit." },
  { key: "none", name: "Just the light", idea: "Nothing in the way: the door open and the light pouring out. Cleanest as an app icon." },
];

// Internal page for choosing how the name sits around the doorway mark. Not linked from the site and not indexed.
export const metadata: Metadata = { title: "Logo options", robots: { index: false, follow: false } };

type Lockup = (p: { size?: number; tone?: "ink" | "paper" }) => React.ReactNode;

function Card({
  n,
  name,
  idea,
  Lockup,
  closeUp,
}: {
  n: number;
  name: string;
  idea: string;
  Lockup: Lockup;
  closeUp?: React.ReactNode;
}) {
  return (
    <section className="overflow-hidden rounded-[24px] bg-card ring-1 ring-line">
      {closeUp}
      {/* in the white header, desktop size */}
      <div className="flex h-28 items-center bg-white px-8 shadow-[0_1px_0_rgba(23,37,29,.08)]">
        <Lockup size={46} />
      </div>
      {/* over the hero photo, where the header starts out transparent */}
      <div className="relative flex h-44 items-center overflow-hidden px-8">
        {/* eslint-disable-next-line @next/next/no-img-element -- static preview backdrop */}
        <img src="/hero/front-door.webp" alt="" className="absolute inset-0 h-full w-full object-cover" />
        <div className="absolute inset-0 bg-[linear-gradient(90deg,rgba(17,28,22,.75),rgba(17,28,22,.2))]" />
        <div className="relative">
          <Lockup size={52} tone="paper" />
        </div>
      </div>
      {/* phone header and footer, small */}
      <div className="grid grid-cols-2 border-t border-line">
        <div className="flex h-20 items-center bg-white px-5">
          <Lockup size={32} />
        </div>
        <div className="flex h-20 items-center bg-forest px-5">
          <Lockup size={32} tone="paper" />
        </div>
      </div>
      <div className="flex items-baseline gap-4 border-t border-line px-8 pb-6 pt-5">
        <p className="font-mono text-sm text-muted">{String(n).padStart(2, "0")}</p>
        <div>
          <h2 className="text-xl font-bold tracking-[-0.03em]">{name}</h2>
          <p className="mt-1 text-sm text-muted">{idea}</p>
        </div>
      </div>
    </section>
  );
}

/** The mark large on cream and on green, then at app-icon and favicon size. */
function CloseUp({ inner }: { inner: DoorInner }) {
  return (
    <div className="flex items-center gap-6 border-b border-line bg-paper px-8 py-6">
      <DoorwayMark size={96} inner={inner} />
      <span className="grid place-items-center rounded-[20px] bg-forest p-4">
        <DoorwayMark size={64} tone="paper" inner={inner} />
      </span>
      <span className="ml-auto flex items-end gap-3 rounded-xl bg-white px-3 py-2">
        <DoorwayMark size={16} inner={inner} />
        <DoorwayMark size={32} inner={inner} />
      </span>
    </div>
  );
}

export default function LogosPage() {
  return (
    <main className="wrap py-14">
      <p className="eyebrow text-terra">Fortwell Living · inside the door</p>
      <h1 className="mt-4 text-[clamp(2.6rem,5vw,4.5rem)] font-bold">
        What stands <span className="font-serif font-normal italic text-terra">in the light?</span>
      </h1>
      <p className="mt-3 max-w-2xl text-lg text-muted">
        The logo with eight choices for what sits inside the open door. Each one close up, in the white
        header, over the hero photo, in a phone header and on the green footer.
      </p>
      <div className="mt-10 grid gap-6 lg:grid-cols-2">
        {INNERS.map((o, i) => (
          <Card
            key={o.key}
            n={i + 1}
            name={o.name}
            idea={o.idea}
            closeUp={<CloseUp inner={o.key} />}
            Lockup={(p) => <WordmarkInline {...p} inner={o.key} />}
          />
        ))}
      </div>

      <p className="eyebrow mt-24 text-terra">Fortwell Living · logo type</p>
      <h2 className="mt-4 text-[clamp(2.2rem,4vw,3.5rem)] font-bold">
        Same door, <span className="font-serif font-normal italic text-terra">ten ways</span> to set the name.
      </h2>
      <p className="mt-3 max-w-2xl text-lg text-muted">
        Each one in the white header, over the hero photo, in a phone header and on the green footer.
      </p>
      <div className="mt-10 grid gap-6 lg:grid-cols-2">
        {PLACEMENTS.map((p, i) => (
          <Card key={p.key} n={i + 1} name={p.name} idea={p.idea} Lockup={p.Lockup} />
        ))}
      </div>
    </main>
  );
}
