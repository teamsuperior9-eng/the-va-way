import type { Metadata } from "next";
import "./form.css";

export const metadata: Metadata = { title: { absolute: "Contact us" }, robots: { index: false, follow: false } };

/**
 * The website contact form that companies embed on their own sites (cobunk.com/form/{orgId}).
 * Its own small stylesheet: no app styles, no header or footer, a see-through background.
 */
export default function FormLayout({ children }: { children: React.ReactNode }) {
  return children;
}
