"use client";

import { useParams } from "next/navigation";
import { useStore } from "@/lib/store";
import { SourceEditor } from "@/components/documents/SourceEditor";
import { SentDocument } from "@/components/documents/SentDocument";

/** Documents › a source document (its pages, the fields placed on them and who signs), or one that was sent (where it stands). */
export default function DocumentEditorPage() {
  const { id } = useParams<{ id: string }>();
  const { state } = useStore();
  if (state.docs.some((d) => d.id === id)) return <SentDocument key={id} id={id} />;
  // A fresh editor for each document, so Undo never reaches into the one before.
  return <SourceEditor key={id} id={id} />;
}
