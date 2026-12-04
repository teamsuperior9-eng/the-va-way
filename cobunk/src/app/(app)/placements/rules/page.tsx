import { redirect } from "next/navigation";

// Screening rules live in Members › Rules.
export default function RulesPage() {
  redirect("/settings/member-rules");
}
