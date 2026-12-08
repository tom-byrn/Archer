import type { ReactNode } from "react";
import Link from "next/link";
import { formatLoginCode } from "@archer/mcp/cliLogin";
import { LoginCode } from "@/components/LoginCode";

// Where `archer login` ends when the browser can't reach the machine the CLI
// runs on (SSH, a container, a cloud agent): the sign-in redirects here, and
// the page shows its code for the user to paste into the terminal. The code is
// no use without the verifier the CLI kept, and it works once.

export const metadata = {
  title: "Sign in to the CLI · Archer",
  robots: { index: false, follow: false },
  referrer: "no-referrer" as const,
};

type Params = Record<string, string | string[] | undefined>;

const one = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value;

const command = <span className="mono whitespace-nowrap">archer login</span>;

function Frame({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="grid min-h-screen place-items-center bg-bg px-6 py-12">
      <main className="w-full max-w-md">
        <Link href="/" className="font-display rounded-sm text-[30px] leading-none text-ink">
          Archer
        </Link>
        <h1 className="pt-8 text-xl font-medium text-ink">{title}</h1>
        {children}
      </main>
    </div>
  );
}

const lede = "pt-2 text-lg text-ink-2";

export default async function CliCallbackPage({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const code = one(params.code);
  const state = one(params.state);
  const error = one(params.error_description) ?? one(params.error);

  if (code && state)
    return (
      <Frame title="One more step">
        <p className={lede}>Paste this code into the terminal where you ran {command}.</p>
        <LoginCode code={formatLoginCode(code, state)} />
        <p className="pt-6 text-base text-ink-3">
          The code works once. Only paste it into a terminal where you started the sign-in yourself.
        </p>
      </Frame>
    );

  if (error)
    return (
      <Frame title="Sign-in was not completed">
        <p className={lede}>
          {error.replace(/[.\s]+$/, "")}. Run {command} to try again.
        </p>
      </Frame>
    );

  return (
    <Frame title="Nothing to finish here">
      <p className={lede}>
        This page ends a sign-in started with {command} in a terminal. The{" "}
        <Link href="/docs/cli#archer-login" className="text-ink underline underline-offset-2">
          CLI docs
        </Link>{" "}
        have the steps.
      </p>
    </Frame>
  );
}
