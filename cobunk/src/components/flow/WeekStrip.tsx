// The next 7 days in one strip: move-ins, move-outs, tours, rent due, bills, lease ends and tasks
// (command-center.ts › weekAhead, from the calendar). Scrolls sideways on a phone.

import Link from "next/link";
import type { Day } from "@/lib/command-center";
import type { CalKind } from "@/lib/types";

const DOT: Record<CalKind, string> = { money: "#d9a520", tour: "#4a63c8", move: "#1f9e6e", safe: "#d1493a", care: "#8a96a3" };
const SHOW = 4;

export function WeekStrip({ days, today }: { days: Day[]; today: string }) {
  return (
    <div className="-mx-1 overflow-x-auto px-1 pb-1">
      <ol className="grid min-w-[760px] grid-cols-7 gap-2">
        {days.map((d) => {
          const date = new Date(`${d.date}T12:00:00`);
          const isToday = d.date === today;
          return (
            <li key={d.date} className={`flex min-h-[132px] flex-col gap-1.5 rounded-[14px] border p-2.5 ${isToday ? "border-[var(--acc)] bg-[#f2faf6]" : "border-[var(--line)] bg-white"}`}>
              <div className="flex items-baseline justify-between">
                <b className="text-[13px]">{isToday ? "Today" : date.toLocaleDateString("en-US", { weekday: "short" })}</b>
                <span className="faint text-[12px]">{date.toLocaleDateString("en-US", { month: "short", day: "numeric" })}</span>
              </div>
              {d.items.slice(0, SHOW).map((i) => {
                const body = (
                  <>
                    <span className="mt-[5px] h-[7px] w-[7px] flex-none rounded-full" style={{ background: DOT[i.kind] }} aria-hidden />
                    <span className="line-clamp-2">{i.time ? <b>{i.time} </b> : null}{i.title}</span>
                  </>
                );
                return i.href ? (
                  <Link key={i.id} href={i.href} className="flex gap-1.5 rounded-[8px] text-[12px] leading-snug text-[#24363b] no-underline hover:bg-[#f4f8f6]">{body}</Link>
                ) : <span key={i.id} className="flex gap-1.5 text-[12px] leading-snug text-[#24363b]">{body}</span>;
              })}
              {d.items.length > SHOW ? <Link className="faint mt-auto text-[12px] underline" href="/calendar">+{d.items.length - SHOW} more</Link> : null}
              {!d.items.length ? <span className="faint mt-auto text-[12px]">Nothing booked</span> : null}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
