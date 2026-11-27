import Link from "next/link";
import { INTEGRATIONS } from "@/lib/settings-data";

export default function IntegrationsPage() {
  const MAIN = ["stripe", "twilio", "email"];
  const main = INTEGRATIONS.filter((i) => MAIN.includes(i.key));
  const rest = INTEGRATIONS.filter((i) => !MAIN.includes(i.key));
  return (
    <div className="flex flex-col gap-5">
      <section className="card dusk flex flex-col gap-2 !border-0">
        <h2 className="text-[22px] text-white">Email is built in. The rest connect to your own accounts</h2>
        <p className="max-w-[70ch] text-[14.5px] text-[#bcd2cf]">CoBunk sends the emails you write, with replies going to your own email. Payments and texts will use your own Stripe and Twilio accounts, so money and messages go straight between you and your members.</p>
      </section>
      <div className="grid gap-4 lg:grid-cols-3">
        {main.map((i) => (
          <section key={i.key} className="card flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <h3>{i.name}</h3>
              <span className={`chip ${i.key === "email" ? "g" : ""}`}>{i.key === "email" ? "Built in" : "Coming next"}</span>
            </div>
            <p className="text-[14px]">{i.does}</p>
            {i.note ? <p className="muted text-[13px]">{i.note}</p> : null}
            {i.key === "email" ? <Link className="btn self-start" href="/inbox/sent">See sent email</Link> : <button className="btn self-start" disabled>Connect</button>}
          </section>
        ))}
      </div>
      <section className="card !p-0">
        <table className="tbl">
          <thead><tr><th>Connection</th><th>What it does</th><th>Arrives</th></tr></thead>
          <tbody>
            {rest.map((i) => (
              <tr key={i.key}><td className="font-semibold">{i.name}</td><td className="text-[13.5px]">{i.does}</td><td><span className="chip">Later</span></td></tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
