import { redirect } from "next/navigation";

// Posting rooms is part of Open & fill houses › Step 2, List the rooms.
export default function PostOnFacebookPage() {
  redirect("/listings");
}
