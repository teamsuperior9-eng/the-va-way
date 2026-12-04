import { redirect } from "next/navigation";

// Listings fill rooms, so they live in Open & fill houses › Step 2, List the rooms, now.
export default function MembersListings() {
  redirect("/listings");
}
