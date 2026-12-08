"use client";

import { useState } from "react";
import { Button, Icon, SwapIcon } from "./ui";

/** The code `archer login` asks for, with a button that copies it. */
export function LoginCode({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    void navigator.clipboard.writeText(code).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  };
  return (
    <div className="pt-6">
      <output
        aria-label="Sign-in code"
        className="mono block select-all break-all rounded-md border border-line bg-surface-2 px-3 py-2.5 text-base text-ink"
      >
        {code}
      </output>
      <div className="pt-3">
        <Button
          variant="primary"
          size="lg"
          icon={<SwapIcon swapped={copied} from={<Icon.Copy />} to={<Icon.Check />} />}
          onClick={copy}
        >
          Copy code
        </Button>
        <span role="status" className="sr-only">
          {copied ? "Copied" : ""}
        </span>
      </div>
    </div>
  );
}
