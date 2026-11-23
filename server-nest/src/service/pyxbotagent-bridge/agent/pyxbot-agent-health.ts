// turns the agent's GET /v1/health body into Nest's startup log lines; only a few known, size-capped fields are
// read, so nothing arbitrary the page might return ever lands in the log

/** How often the start asks, and how long it waits between tries: the agent is started beside Nest and may be slower. */
export const XBOT_HEALTH_TRIES = 12;
export const XBOT_HEALTH_EVERY_MS = 5_000;
/** How long one health request may take. The page answers from memory, so a slow one means the agent is not up yet. */
export const XBOT_HEALTH_TIMEOUT_MS = 3_000;

/** Longest host (with port) worth printing; anything longer is not a host. */
const MAX_HOST_CHARS = 120;
/** Longest warning sentence of the agent's own worth printing. */
const MAX_WARNING_CHARS = 300;

/** One line for the Nest log, and whether it is a warning. */
export interface XbotHealthLine {
  level: 'log' | 'warn';
  text: string;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** A host as the agent reports it (name or address, maybe a port), or null when the value is anything else. */
function hostOf(value: unknown): string | null {
  if (typeof value !== 'string' || value.length === 0 || value.length > MAX_HOST_CHARS) {
    return null;
  }
  for (const ch of value) {
    const plain = (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || (ch >= '0' && ch <= '9');
    if (!plain && !'.-_:[]'.includes(ch)) {
      return null;
    }
  }
  return value;
}

/** A text on one line: every run of spaces, tabs and line breaks becomes one space, none at either end. */
function oneLine(text: string): string {
  let out = '';
  let gap = false;
  for (const ch of text) {
    if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r') {
      gap = out.length > 0;
      continue;
    }
    if (gap) {
      out += ' ';
      gap = false;
    }
    out += ch;
  }
  return out;
}

/** The agent's own warning, on one line and bounded; the caller only prints it as a warning. */
function warningOf(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const line = oneLine(value);
  if (!line) {
    return null;
  }
  return line.length > MAX_WARNING_CHARS ? `${line.slice(0, MAX_WARNING_CHARS)}...` : line;
}

function storeWords(mode: unknown): string {
  return mode === 'memory' ? 'threads are kept in memory (they are gone when the agent restarts)' : 'the agent has no thread store';
}

/**
 * The lines for the Nest log from a /v1/health body, or null when the body is not the agent's health page
 * (something else answers at that address).
 */
export function describeXbotHealth(body: unknown, url: string): XbotHealthLine[] | null {
  if (!isObject(body) || body.service !== 'pyxbotagent') {
    return null;
  }
  const ng = isObject(body.ng) ? body.ng : null;
  const host = hostOf(ng?.host);
  const store = storeWords(body.store_mode);
  const lines: XbotHealthLine[] = [];

  if (ng) {
    lines.push({
      level: 'log',
      text: `The XBot agent at ${url} reads NG at ${host ?? 'an address it does not name'}, with each user's own `
        + `rights; ${store}`,
    });
  } else {
    lines.push({
      level: 'warn',
      text: `The XBot agent at ${url} has no NG client, so it cannot read any data; ${store}`,
    });
  }

  const warning = warningOf(ng?.warning);
  if (warning) {
    lines.push({ level: 'warn', text: `The XBot agent warns: ${warning}` });
  }
  return lines;
}
