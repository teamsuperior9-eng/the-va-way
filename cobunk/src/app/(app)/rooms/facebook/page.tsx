import { redirect } from "next/navigation";

// Posting rooms is part of Members now (Listings).
export default function PostOnFacebookPage() {
  redirect("/members/listings");
}
