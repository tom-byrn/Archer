import { describe, expect, it } from "vitest";
import { CLI_CALLBACK_PATH, formatLoginCode, parseLoginCode } from "../src/cliLogin";

describe("the code archer login takes", () => {
  it("round-trips a code and state, whatever the code holds", () => {
    for (const code of ["MME0NJU4YTQTODFL", "eyJhbGci.eyJzdWIi.c2ln", "a-b_c~d"]) {
      const state = "wer1cGO2AaYwpp38d5_Hpg";
      expect(parseLoginCode(formatLoginCode(code, state))).toEqual({ code, state });
    }
  });

  it("forgives the whitespace of a paste", () => {
    expect(parseLoginCode("  abc.state\n")).toEqual({ code: "abc", state: "state" });
  });

  it("reads the callback page's address too", () => {
    const url = `https://tryarcher.dev${CLI_CALLBACK_PATH}?code=abc&iss=https%3A%2F%2Fclerk.tryarcher.dev&state=xyz`;
    expect(parseLoginCode(url)).toEqual({ code: "abc", state: "xyz" });
    expect(parseLoginCode("http://localhost:44373/callback?code=abc&state=xyz")).toEqual({ code: "abc", state: "xyz" });
  });

  it("rejects what is neither", () => {
    for (const text of ["", "hello", ".state", "code.", "two words.state", "https://tryarcher.dev/cli/callback?error=access_denied&state=xyz", "http://"])
      expect(parseLoginCode(text)).toBeUndefined();
  });
});
