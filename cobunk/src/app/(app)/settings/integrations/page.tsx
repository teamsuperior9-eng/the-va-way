import Link from "next/link";
import { INTEGRATIONS } from "@/lib/settings-data";
import { StripeConnect } from "@/components/StripeConnect";
import { TwilioConnect } from "@/components/contact/TwilioConnect";
import { WebFormSettings } from "@/components/WebFormSettings";
import { ResendSettings } from "@/components/ResendSettings";

export default function IntegrationsPage() {
  const MAIN = ["email", "rentcast", "stripe", "twilio"];
  const main = INTEGRATIONS.filter((i) => MAIN.includes(i.key));
  const rest = INTEGRATIONS.filter((i) => !MAIN.includes(i.key));
  return (
    <div className="flex flex-col gap-5">
      <section className="card dusk flex flex-col gap-2 !border-0">
        <h2 className="text-[22px] text-white">Email, RentCast and Stripe are built in. The rest connect to your own accounts</h2>
        <p className="max-w-[70ch] text-[14.5px] text-[#bcd2cf]">CoBunk sends the emails you write, with replies going to your own email, searches RentCast for houses to lease, and takes rent online through your own Stripe account, so money goes straight from members to you. Texts and calls to house owners go through your own Twilio account.</p>
      </section>
      <div className="grid gap-4 md:grid-cols-2">
        {main.map((i) => i.key === "stripe" ? <StripeConnect key={i.key} /> : i.key === "twilio" ? <TwilioConnect key={i.key} /> : (
          <section key={i.key} className="card flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <h3>{i.name}</h3>
              <span className={`chip ${i.built ? "g" : ""}`}>{i.built ? "Built in" : "Coming next"}</span>
            </div>
            <p className="text-[14px]">{i.does}</p>
            {i.note ? <p className="muted text-[13px]">{i.note}</p> : null}
            {i.built ? <Link className="btn self-start" href={i.built.href}>{i.built.cta}</Link> : <button className="btn self-start" disabled>Connect</button>}
          </section>
        ))}
      </div>
      <WebFormSettings />
      <ResendSettings />
      <section className="card !p-0">
        <div className="overflow-x-auto"><table className="tbl">
          <thead><tr><th>Connection</th><th>What it does</th><th>Arrives</th></tr></thead>
          <tbody>
            {rest.map((i) => (
              <tr key={i.key}><td className="font-semibold">{i.name}</td><td className="text-[13.5px]">{i.does}</td><td><span className="chip">Later</span></td></tr>
            ))}
          </tbody>
        </table></div>
      </section>
    </div>
  );
}
