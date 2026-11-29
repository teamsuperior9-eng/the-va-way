/** A phone showing the partner portal's home screen, drawn from the company's own numbers.
 *  On the portal's home, under "Keep it on your phone". Styles: po-* in (partner)/partner.css. */
export function PortalPhone({ beds, clients, company }: { beds: number; clients: number; company: string }) {
  return (
    <div className="po-phone" aria-hidden="true">
      <div className="po-screen">
        <div className="po-notch" />
        <p className="po-brand">{company}</p>
        <p className="po-hi">Partner portal</p>
        <div className="po-beds"><b>{beds}</b><span>{beds === 1 ? "open bed" : "open beds"}</span><span className="po-wins">{Array.from({ length: Math.min(Math.max(beds, 1), 5) }, (_, i) => <i key={i} className={i < beds ? "lit" : ""} />)}</span></div>
        <div className="po-refer">Refer a client</div>
        <p className="po-lbl">Your clients · {clients}</p>
        {[5, 3, 1].map((s, i) => (
          <div key={i} className="po-client">
            <i style={{ background: ["#119a6c", "#3b6fe0", "#d99a12"][i] }} />
            <span className="po-track">{Array.from({ length: 6 }, (_, j) => <em key={j} className={j < s ? "on" : ""} />)}</span>
          </div>
        ))}
        <div className="po-tabs"><i className="on" /><i /><i /><i /></div>
      </div>
    </div>
  );
}
