"use client";

import { TemplatesView } from "@/components/messages/TemplatesView";
import { LaunchPackContent } from "@/components/automations/LaunchPackContent";

// Every email and text template, then the Launch Pack's scripts (calls, voicemails, tours, DMs),
// which used to sit in Automations & AI › Content.
export default function TemplatesPage() {
  return (
    <div className="flex flex-col gap-4">
      <TemplatesView />
      <LaunchPackContent kinds={["script"]} />
    </div>
  );
}
