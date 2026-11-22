import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// the folder of the code this test reads (the tests sit in their own folder)

const CODE = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const SRC = path.resolve(CODE, "../..");
// AIChat.tsx is what App mounts; pageContext.ts is also imported by the graph controls.
const ENTRIES = ["AIChat.tsx", "pageContext.ts"].map((name) => path.join(CODE, name));
const IMPORT = /(?:import|export)\s+(?:type\s+)?(?:[^'";]*?\s+from\s+)?["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)/g;

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? sources(full) : /\.tsx?$/.test(entry.name) ? [full] : [];
  });
}

function isTest(file: string): boolean {
  return /\.test\.tsx?$/.test(file);
}

function resolveImport(from: string, spec: string): string | null {
  const base = spec.startsWith(".") ? path.resolve(path.dirname(from), spec)
    : spec.startsWith("src/") ? path.join(SRC, spec.slice(4))
      : spec.startsWith("@dto/") ? path.join(SRC, "common", spec.slice(5))
        : null;
  if (!base) {
    return null;
  }
  const hit = ["", ".ts", ".tsx", "/index.ts", "/index.tsx"].map((ext) => base + ext)
    .find((candidate) => existsSync(candidate) && statSync(candidate).isFile());
  return hit || null;
}

function importsOf(file: string): string[] {
  const text = readFileSync(file, "utf8");
  return [...text.matchAll(IMPORT)].map((match) => match[1] || match[2]);
}

function reachedFrom(entries: string[]): Set<string> {
  const seen = new Set<string>();
  const stack = [...entries];
  while (stack.length) {
    const file = stack.pop();
    if (seen.has(file) || !/\.tsx?$/.test(file)) {
      continue;
    }
    seen.add(file);
    for (const spec of importsOf(file)) {
      const next = resolveImport(file, spec);
      if (next) {
        stack.push(next);
      }
    }
  }
  return seen;
}

describe("chat sources", () => {
  const all = sources(CODE);
  const reached = reachedFrom(ENTRIES);

  it("every module of the chat is reached from what the app mounts", () => {
    const stray = all.filter((file) => !isTest(file) && !reached.has(file));
    expect(stray.map((file) => path.relative(CODE, file))).toEqual([]);
  });

  it("the walk follows imports through the agent renderer", () => {
    expect(reached.has(path.join(CODE, "agent", "XbotAnswer.tsx"))).toBe(true);
    expect(reached.has(path.join(CODE, "agent", "blocks", "TableBlock.tsx"))).toBe(true);
    expect([...reached].some((file) => file.endsWith(path.join("common", "pyxbot-agent.dto.ts")))).toBe(true);
  });

  it("the chat and its tests take their types from the agent contract only", () => {
    const old = all.filter((file) => importsOf(file).includes("@dto/pyxbot.dto"));
    expect(old.map((file) => path.relative(CODE, file))).toEqual([]);
    expect(existsSync(path.join(SRC, "common", "pyxbot.dto.ts"))).toBe(false);
  });
});
