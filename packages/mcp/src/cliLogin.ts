// `archer login` where the browser can't reach the CLI (SSH, a container, a
// cloud shell): the sign-in comes back to a page of the app, which shows a code
// for the user to paste into the terminal. The app builds the code and the CLI
// reads it, so both use this module.

/** The app's page for it: the OAuth redirect address of such a sign-in. */
export const CLI_CALLBACK_PATH = "/cli/callback";

/** The authorization code and the sign-in's `state`, as one thing to paste. */
export const formatLoginCode = (code: string, state: string): string => `${code}.${state}`;

/**
 * What the user pasted: the code the page shows, or the page's whole address
 * (people copy the address bar). Undefined when it is neither. The state is
 * base64url, so it holds no dot and the last one is the separator.
 */
export function parseLoginCode(pasted: string): { code: string; state: string } | undefined {
  const text = pasted.trim();
  if (/^https?:\/\//i.test(text)) {
    let url: URL;
    try {
      url = new URL(text);
    } catch {
      return undefined;
    }
    const code = url.searchParams.get("code");
    const state = url.searchParams.get("state");
    return code && state ? { code, state } : undefined;
  }
  const at = text.lastIndexOf(".");
  if (at <= 0 || at === text.length - 1 || /\s/.test(text)) return undefined;
  return { code: text.slice(0, at), state: text.slice(at + 1) };
}
