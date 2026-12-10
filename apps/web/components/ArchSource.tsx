"use client";

import { useMemo } from "react";
import { archLanguage } from "@/lib/archLanguage";
import { CodeEditor } from "./CodeMirror";

/** A read-only `.arch` source view; its own module so CodeMirror loads only when it's shown. */
export function ArchSource({ value, className }: { value: string; className?: string }) {
  const extensions = useMemo(() => [archLanguage()], []);
  return <CodeEditor value={value} readOnly extensions={extensions} className={className} />;
}
