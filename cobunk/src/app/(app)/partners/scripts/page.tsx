import { redirect } from "next/navigation";

/**
 * The playbook used to be its own tab. It now lives inside the agency call workspace, so old
 * bookmarks and agency-record links keep working and land on the same screen as the call queue.
 */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const query = new URLSearchParams();
  for (const key of ["agency", "script"]) {
    const value = params[key];
    const first = Array.isArray(value) ? value[0] : value;
    if (first) query.set(key, first);
  }
  const qs = query.toString();
  redirect(`/partners/calls${qs ? `?${qs}` : ""}#agency-playbook`);
}
