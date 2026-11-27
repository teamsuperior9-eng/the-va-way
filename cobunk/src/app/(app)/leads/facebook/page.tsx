import { redirect } from "next/navigation";

// The Facebook finder is part of Leads now: posts show in the one list, searches in Find leads.
export default function FacebookPage() {
  redirect("/leads/find");
}
