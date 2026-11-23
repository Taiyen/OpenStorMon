import { transformSync } from "@babel/core";
import reactCompiler from "babel-plugin-react-compiler";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// The build runs every component through the React Compiler (config.base.ts), which skips a component it cannot read
// without a word: that component then draws afresh on every change around it. A default in destructured props
// (`{ wide = false }`) is one such thing in this Babel; the default goes in the body instead (`wide ?? false`).

// the folder of the code this test reads (the tests sit in their own folder)

const CODE = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

/** What the compiler said it could not do in a file: one line per skipped function, empty when all compiled. */
function skipped(file: string): string[] {
  const said: string[] = [];
  const logger = {
    logEvent: (_file: string | null, event: { kind: string; fnName?: string | null; detail?: unknown }) => {
      if (event.kind === "CompileError" || event.kind === "CompileSkip" || event.kind === "PipelineError") {
        said.push(`${event.fnName ?? "?"}: ${String((event.detail as { reason?: string } | undefined)?.reason ?? event.kind)}`);
      }
    },
  };
  transformSync(readFileSync(path.join(CODE, file), "utf8"), {
    filename: file,
    babelrc: false,
    configFile: false,
    parserOpts: { plugins: ["jsx", "typescript"] },
    plugins: [[reactCompiler, { logger, panicThreshold: "none" }]],
  });
  return said;
}

describe("the chat's components, as the React Compiler reads them", () => {
  it.each([
    "agent/XbotAnswer.tsx",
    "agent/XbotAnswerTools.tsx",
    "agent/tone.tsx",
    "suggestions/SuggestionList.tsx",
    "components/AIChatPopover.tsx",
    "components/XbotHint.tsx",
    "AIChat.tsx",
  ])("compiles every component of %s", (file) => {
    expect(skipped(file)).toEqual([]);
  });
});
