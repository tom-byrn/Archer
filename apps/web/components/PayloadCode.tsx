"use client";

/**
 * A payload's code editor with its format's language. Split from DetailPanel
 * so CodeMirror and the json/yaml/markdown grammars (markdown pulls in html,
 * css and javascript) load only once a payload is on screen.
 */
import { useMemo, useRef } from "react";
import type { PayloadFormat } from "@archer/lang";
import { EditorView } from "@codemirror/view";
import type { Extension } from "@codemirror/state";
import { json } from "@codemirror/lang-json";
import { yaml } from "@codemirror/lang-yaml";
import { markdown } from "@codemirror/lang-markdown";
import { CodeEditor } from "./CodeMirror";

const langFor = (f: PayloadFormat): Extension =>
  f === "json" ? json() : f === "yaml" ? yaml() : f === "markdown" ? markdown() : [];

export interface PayloadCodeProps {
  format: PayloadFormat;
  value: string;
  onChange?: (value: string) => void;
  onBlur?: () => void;
  readOnly?: boolean;
  style?: React.CSSProperties;
}

export function PayloadCode({ format, value, onChange, onBlur, readOnly, style }: PayloadCodeProps) {
  const onBlurRef = useRef(onBlur);
  onBlurRef.current = onBlur;
  const extensions = useMemo<Extension>(
    () => [
      langFor(format),
      EditorView.domEventHandlers({
        blur: () => {
          onBlurRef.current?.();
          return false;
        },
      }),
    ],
    [format],
  );
  return (
    <CodeEditor
      value={value}
      onChange={onChange}
      readOnly={readOnly}
      extensions={extensions}
      lineNumbers={false}
      style={style}
    />
  );
}
