import { redirect } from "next/navigation";

// Photos & listing is part of Open & fill houses › Step 2, List the rooms, now.
export default async function LaunchListing({ searchParams }: { searchParams: Promise<{ [key: string]: string | string[] | undefined }> }) {
  const launch = (await searchParams).launch;
  redirect(typeof launch === "string" && launch ? `/listings?launch=${encodeURIComponent(launch)}` : "/listings");
}
