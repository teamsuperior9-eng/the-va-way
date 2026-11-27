import { INTEGRATIONS } from "@/lib/settings-data";

export default function IntegrationsPage() {
  const MAIN = ["stripe", "twilio", "email"];
  const main = INTEGRATIONS.filter((i) => MAIN.includes(i.key));
  const rest = INTEGRATIONS.filter((i) => !MAIN.includes(i.key));
  return (
    <div className="flex flex-col gap-5">
      <section className="card dusk flex flex-col gap-2 !border-0">
        <h2 className="text-[22px] text-white">Nothing is connected yet</h2>
        <p className="max-w-[70ch] text-[14.5px] text-[#bcd2cf]">Each connection uses your own account, so money and messages go straight between you and your members. Connecting Stripe, Twilio, email and calendar arrives with cloud accounts; the rest comes in build stage 4. Until then, CoBunk keeps everything in this browser.</p>
      </section>
      <div className="grid gap-4 lg:grid-cols-3">
        {main.map((i) => (
          <section key={i.key} className="card flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <h3>{i.name}</h3>
              <span className="chip">{i.stage === 3 ? "With cloud accounts" : "Build stage 4"}</span>
            </div>
            <p className="text-[14px]">{i.does}</p>
            {i.note ? <p className="muted text-[13px]">{i.note}</p> : null}
            <button className="btn self-start" disabled>Connect</button>
          </section>
        ))}
      </div>
      <section className="card !p-0">
        <table className="tbl">
          <thead><tr><th>Connection</th><th>What it does</th><th>Arrives</th></tr></thead>
          <tbody>
            {rest.map((i) => (
              <tr key={i.key}><td className="font-semibold">{i.name}</td><td className="text-[13.5px]">{i.does}</td><td><span className="chip">{i.stage === 3 ? "With cloud accounts" : "Build stage 4"}</span></td></tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
