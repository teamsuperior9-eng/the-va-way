"use client";

import { useParams } from "next/navigation";
import { SourceEditor } from "@/components/documents/SourceEditor";

/** Documents › a source document: its pages, the fields placed on them and who signs. */
export default function DocumentEditorPage() {
  const { id } = useParams<{ id: string }>();
  return <SourceEditor id={id} />;
}
