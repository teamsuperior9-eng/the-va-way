import type { Metadata } from "next";
import Landing from "./Landing";

export const metadata: Metadata = {
  title: { absolute: "CoBunk · The CRM for rent-by-the-room operators" },
  description: "Find houses, sign landlords, fill every bed and collect rent, in one place built for rent-by-the-room operators. Every lit window is a filled bed.",
};

export default function Home() {
  return <Landing />;
}
