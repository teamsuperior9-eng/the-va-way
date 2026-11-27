import Link from "next/link";
import "./globals.css";

export default function NotFound() {
  return (
    <div className="loading flex-col">
      <span className="win open" style={{ width: 28 }} aria-hidden="true" />
      <h1 className="text-[26px]">This room is empty.</h1>
      <p className="muted">The page you were looking for isn&apos;t here.</p>
      <Link href="/today" className="btn pri">Back to Today</Link>
    </div>
  );
}
