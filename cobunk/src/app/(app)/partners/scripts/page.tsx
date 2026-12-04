"use client";

import { useEffect } from "react";

/**
 * The playbook used to be its own tab. It now lives inside the agency call workspace, so old
 * bookmarks and agency-record links keep working and land on the same screen as the call queue.
 *
 * The forward runs in the browser on a static page: the same destination as before (the agency and
 * script, then #agency-playbook), and no server render to fail on hosts that can't run Next's
 * request-time module loader.
 */
export default function Page() {
  useEffect(() => {
    const asked = new URLSearchParams(window.location.search);
    const query = new URLSearchParams();
    for (const key of ["agency", "script"]) {
      const value = asked.get(key);
      if (value) query.set(key, value);
    }
    const qs = query.toString();
    window.location.replace(`/partners/calls${qs ? `?${qs}` : ""}#agency-playbook`);
  }, []);
  return null;
}
