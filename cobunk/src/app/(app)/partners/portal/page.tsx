import { redirect } from "next/navigation";

// The Caseworker portal tab is gone: invites are on each agency's card in Referral network, the portal
// itself is under Portals in the menu, and its phone picture is on the portal's home.
export default function PortalPage() {
  redirect("/partners");
}
