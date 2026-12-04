import { redirect } from "next/navigation";

// Member rules are setup, done once: they live in Settings now.
export default function MembersRules() {
  redirect("/settings/member-rules");
}
