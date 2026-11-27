import "./landing.css";

// The public site has its own styles. The app's styles (Tailwind, cards, buttons) are only loaded inside the app.
export default function MarketingLayout({ children }: { children: React.ReactNode }) {
  return children;
}
