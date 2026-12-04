import { redirect } from "next/navigation";

// The waitlist is part of Members now (Flow).
export default function WaitlistPage() {
  redirect("/members");
}
