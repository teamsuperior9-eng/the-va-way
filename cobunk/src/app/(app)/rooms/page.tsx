import { redirect } from "next/navigation";

// The room board is part of Members now (Beds): one flow for members and the beds they fill.
export default function RoomBoard() {
  redirect("/members/beds");
}
