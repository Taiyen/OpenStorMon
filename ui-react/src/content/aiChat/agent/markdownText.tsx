import { XbotNameLink } from "@dto/pyxbot-agent.dto";
import { FC, Fragment, ReactElement, ReactNode } from "react";
import { XbotOnOpenLink } from "./host";
import { inAppPath, NgLink, OutLink } from "./parts";

/**
 * The small piece of markdown a text block may carry: paragraphs, lists, ``` code blocks ``` and inline **strong**, *emphasis* and
 * `code`; nothing else is read.
 * Underscores are left alone on purpose - answers are full of names like cpu_usage_percent.
 * A link is never read from the words, with two exceptions for the manual's own links, which open in a new tab the
 * way a source does: [caption](https://…), drawn as its caption, and a web address written out (http:// or
 * https://). Otherwise only the block's own `links` (names with their object's page) make one.
 */

export interface MarkdownParagraph {
  kind: "p";
  text: string;
}

export interface MarkdownList {
  kind: "ul" | "ol";
  items: string[];
  /** A numbered list's first number when it is not 1: the steps go on after a picture or a note. */
  start?: number;
}

/** A code block of the manual (a command, a file): its lines as written, drawn as one block. */
export interface MarkdownCode {
  kind: "pre";
  lines: string[];
}

export type MarkdownPiece = MarkdownParagraph | MarkdownList | MarkdownCode;

const FENCE = "```";

function isDigit(char: string): boolean {
  return char >= "0" && char <= "9";
}

/** "- item" or "* item" -> "item"; anything else -> null. */
function bulletItem(line: string): string | null {
  return (line.startsWith("- ") || line.startsWith("* ")) ? line.slice(2).trim() : null;
}

/** "12. item" -> 12; anything else -> null. */
function itemNumber(line: string): number | null {
  const digits = /^(\d+)\. /.exec(line);
  return digits ? Number(digits[1]) : null;
}

/** "12. item" -> "item"; anything else -> null. */
function numberedItem(line: string): string | null {
  let at = 0;
  while (at < line.length && isDigit(line[at])) {
    at += 1;
  }
  return at > 0 && line[at] === "." && line[at + 1] === " " ? line.slice(at + 2).trim() : null;
}

export function markdownPieces(markdown: string): MarkdownPiece[] {
  const pieces: MarkdownPiece[] = [];
  let paragraph: string[] = [];
  let list: MarkdownList | null = null;
  // the lines of an open code block: kept as written, nothing in them is read as marks
  let code: string[] | null = null;
  const lines = (markdown || "").split("\n");
  for (let index = 0; index <= lines.length; index += 1) {
    if (code !== null) {
      if (index === lines.length || lines[index].trim().startsWith(FENCE)) {
        pieces.push({ kind: "pre", lines: code });
        code = null;
      } else {
        code.push(lines[index].replace(/\s+$/, ""));
      }
      continue;
    }
    const line = index < lines.length ? lines[index].trim() : "";
    const opensCode = line.startsWith(FENCE);
    const bullet = line ? bulletItem(line) : null;
    const numbered = line && bullet === null ? numberedItem(line) : null;
    const item = bullet ?? numbered;
    const kind: MarkdownList["kind"] = bullet !== null ? "ul" : "ol";
    // A blank line, the end, a code block, or a switch between prose and list closes what was open.
    if (paragraph.length && (!line || item !== null || opensCode)) {
      pieces.push({ kind: "p", text: paragraph.join(" ") });
      paragraph = [];
    }
    if (list && (!line || item === null || list.kind !== kind || opensCode)) {
      pieces.push(list);
      list = null;
    }
    if (opensCode) {
      code = [];
      continue;
    }
    if (!line) {
      continue;
    }
    if (item !== null) {
      if (!list) {
        const first = kind === "ol" ? itemNumber(line) : null;
        list = first !== null && first > 1 ? { kind, items: [], start: first } : { kind, items: [] };
      }
      list.items.push(item);
    } else {
      paragraph.push(line);
    }
  }
  return pieces;
}

type Mark = "**" | "*" | "`";

function markAt(text: string, at: number): Mark | null {
  if (text.startsWith("**", at)) {
    return "**";
  }
  if (text[at] === "*" || text[at] === "`") {
    return text[at];
  }
  return null;
}

/** Where an *emphasis* opened before `inside` closes, stepping over a **strong** inside it: "*a **b** c*". */
function emphasisEnd(text: string, inside: number): number {
  let at = inside;
  while (at < text.length) {
    if (text.startsWith("**", at)) {
      const strong = text.indexOf("**", at + 2);
      if (strong < 0) {
        return -1;
      }
      at = strong + 2;
    } else if (text[at] === "*") {
      return at;
    } else {
      at += 1;
    }
  }
  return -1;
}

/**
 * Where the span opened at `at` closes, or -1 when this is not a span at all ("5 * 3"). An *emphasis* may
 * hold a **strong**: "*a **b** c*".
 */
function closingAt(text: string, at: number, mark: Mark): number {
  const inside = at + mark.length;
  if (inside >= text.length || (mark !== "`" && text[inside] === " ")) {
    return -1;
  }
  const end = mark === "*" ? emphasisEnd(text, inside) : text.indexOf(mark, inside);
  if (end <= inside || (mark !== "`" && text[end - 1] === " ")) {
    return -1;
  }
  return end;
}

/** A stretch of a line: plain text, or the inside of one **strong**, *emphasis* or `code` span. */
export interface InlineSpan {
  mark: Mark | null;
  text: string;
}

/** A line cut into its plain stretches and its marked spans, in order. */
export function inlineSpans(text: string): InlineSpan[] {
  const spans: InlineSpan[] = [];
  let plain = "";
  let at = 0;
  while (at < text.length) {
    const mark = markAt(text, at);
    const end = mark ? closingAt(text, at, mark) : -1;
    if (mark && end > 0) {
      if (plain) {
        spans.push({ mark: null, text: plain });
        plain = "";
      }
      spans.push({ mark, text: text.slice(at + mark.length, end) });
      at = end + mark.length;
    } else {
      plain += text[at];
      at += 1;
    }
  }
  if (plain) {
    spans.push({ mark: null, text: plain });
  }
  return spans;
}

// The names of a block's words, found as the chat finds them (server-nest/pyxbotagent compose/pages.py): longest
// first, only where a name stands whole - not inside a longer word, token or name, nor inside quotes of any language
// the answer is said in (the person's own words) - so "SIM - compellent" never links inside "SIM - compellent - 2".
// Names and words are read with their spaces as one, so "app01" never links inside "app01  backup".

/** What joins a name to more of a longer token: "esxi-01" of "esxi-01.lab.local", "vol1" of "vol1/qtree". */
const JOINERS = "-._/:@\\+#";
/** Between two parts of one name, as NG names a second object of a name: "SIM - compellent - 2". */
const DASH = " - ";
/** Names longer than this are never looked for. */
const LONGEST_NAME = 300;
const WORD = /[\p{L}\p{N}_]/u;
const LETTER = /\p{L}/u;
/**
 * A quote that opens the person's own words, and the quotes that close it, in the languages an answer is said in:
 * "…" “…” „…“ „…” ‚…‘ ‚…’ ‘…’ «…» »…« ‹…› ›…‹ 「…」 『…』 (the chat's QUOTES are the same).
 */
const QUOTES: ReadonlyMap<string, string> = new Map([
  ["\"", "\"”"], ["“", "”\""], ["„", "“”\""], ["‚", "‘’"], ["‘", "’"], ["«", "»"], ["»", "«"], ["‹", "›"], ["›", "‹"],
  ["「", "」"], ["『", "』"],
]);
/** A name holding one of these is never looked for: they are marks of the words around it. */
const MARKS = new Set(["*", "`", "\n", ...QUOTES.keys(), ...[...QUOTES.values()].join("")]);
/** Spaces read as one: in a name every run of them (and a line break), in the words every run within a line. */
const NAME_SPACES = /[ \t\r\n\f\v]+/g;
const LINE_SPACES = /[ \t\r\f\v]+/g;

/** A name as the words say it: its spaces (and any line break) as one, none at its ends. */
export function oneName(name: string): string {
  return name.replace(NAME_SPACES, " ").replace(/^ | $/g, "");
}

function isWord(char: string | undefined): boolean {
  return char !== undefined && char !== "" && WORD.test(char);
}

function isJoiner(char: string): boolean {
  return char.length === 1 && JOINERS.includes(char);
}

function lookedFor(name: string): boolean {
  return name.length >= 2 && name.length <= LONGEST_NAME && name === name.trim() && LETTER.test(name)
    && ![...name].some((char) => MARKS.has(char));
}

/** True when text[start, end) is all of a name where it stands, not a piece of a longer word, token or name. */
export function wholeAt(text: string, start: number, end: number): boolean {
  const before = start > 0 ? text[start - 1] : "";
  const after = end < text.length ? text[end] : "";
  if (isWord(before) || isWord(after)) {
    return false;
  }
  if ((isJoiner(before) && start > 1 && isWord(text[start - 2])) || (isJoiner(after) && isWord(text[end + 1]))) {
    return false;
  }
  if (text.startsWith(DASH, end) && isWord(text[end + DASH.length])) {
    return false;
  }
  return !(start > DASH.length && text.slice(start - DASH.length, start) === DASH && isWord(text[start - DASH.length - 1]));
}

type Stretch = [number, number];

/**
 * The stretches between quotes (QUOTES: each opening quote is closed only by its own), line by line: the person's own
 * words said back. A quote left open quotes the rest of its line.
 */
export function quotedStretches(text: string): Stretch[] {
  const stretches: Stretch[] = [];
  let opened: { at: number; closers: string } | null = null;
  for (let at = 0; at < text.length; at += 1) {
    const char = text[at];
    if (char === "\n") {
      if (opened !== null) {
        stretches.push([opened.at, at]);
      }
      opened = null;
    } else if (opened === null) {
      const closers = QUOTES.get(char);
      opened = closers === undefined ? null : { at, closers };
    } else if (opened.closers.includes(char)) {
      stretches.push([opened.at, at + 1]);
      opened = null;
    }
  }
  if (opened !== null) {
    stretches.push([opened.at, text.length]);
  }
  return stretches;
}

function crosses(start: number, end: number, stretches: readonly (readonly [number, number, ...unknown[]])[]): boolean {
  return stretches.some(([from, to]) => start < to && from < end);
}

/** A stretch of words: plain, or a name with the in-app page it opens (null: drawn as the plain name it is). */
export interface NameStretch {
  text: string;
  link: string | null;
}

/**
 * The words cut into plain stretches and the names of `links`, each found where it stands whole, longest first. The
 * words come back with every run of spaces as one (a page draws them so anyway), the names are read the same way.
 */
export function nameStretches(given: string, links: readonly XbotNameLink[] | null | undefined): NameStretch[] {
  const pages = new Map<string, string | null>();
  for (const one of Array.isArray(links) ? links : []) {
    const name = typeof one?.text === "string" ? oneName(one.text) : "";
    if (lookedFor(name) && !pages.has(name)) {
      // only a path inside XorMon is a link (inAppPath); anything else holds its name unlinked
      pages.set(name, inAppPath(typeof one.link === "string" ? one.link : null));
    }
  }
  if (!given) {
    return [];
  }
  const text = given.replace(LINE_SPACES, " ");
  const quoted = quotedStretches(text);
  const taken: [number, number, string][] = [];
  const order = [...pages.keys()].sort((one, other) => other.length - one.length || (one < other ? -1 : one > other ? 1 : 0));
  for (const name of order) {
    for (let at = text.indexOf(name); at >= 0; at = text.indexOf(name, at + 1)) {
      const end = at + name.length;
      if (wholeAt(text, at, end) && !crosses(at, end, quoted) && !crosses(at, end, taken)) {
        taken.push([at, end, name]);
      }
    }
  }
  taken.sort((one, other) => one[0] - other[0]);
  const stretches: NameStretch[] = [];
  const plain = (words: string) => {
    const last = stretches[stretches.length - 1];
    if (last?.link === null) {
      last.text += words;
    } else if (words) {
      stretches.push({ text: words, link: null });
    }
  };
  let at = 0;
  for (const [start, end, name] of taken) {
    plain(text.slice(at, start));
    const link = pages.get(name) ?? null;
    if (link) {
      stretches.push({ text: text.slice(start, end), link });
    } else {
      plain(text.slice(start, end));
    }
    at = end;
  }
  plain(text.slice(at));
  return stretches;
}

/** The names a block's words link (its `links`) and how a link opens; without links the words are drawn as they are. */
export interface XbotPageNames {
  links?: readonly XbotNameLink[] | null;
  onOpen?: XbotOnOpenLink;
}

/** The names of any block's words (its config's `links`: title, sentence, text or question), with how a link opens. */
export function blockNames(block: { config?: unknown } | null | undefined, onOpen?: XbotOnOpenLink): XbotPageNames {
  const config = block?.config as { links?: unknown } | null | undefined;
  const links = config && typeof config === "object" && Array.isArray(config.links) ? config.links as XbotNameLink[] : null;
  return { links, onOpen };
}

/** Plain words with the names of `names` drawn as in-app links, the way a table's names are. */
export function namedNodes(text: string, names?: XbotPageNames | null): ReactNode[] {
  if (!names?.links?.length) {
    return [text];
  }
  return nameStretches(text, names.links).map((stretch, key) => (stretch.link
    ? <NgLink key={key} path={stretch.link} onOpen={names.onOpen} className="xm-xbot-name-link">{stretch.text}</NgLink>
    : stretch.text));
}

/** A link of the manual: [caption](http(s) address); the agent writes its address with no parentheses or spaces. */
const MARKDOWN_LINK = /\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g;

/** A stretch of words: plain, or a link the words say ([caption](address) or the address itself). */
export interface LinkStretch {
  text: string;
  url: string | null;
}

/** The words cut into plain stretches and the links they say: [caption](address) first, then written-out addresses. */
export function linkStretches(text: string): LinkStretch[] {
  const stretches: LinkStretch[] = [];
  let at = 0;
  for (const found of text.matchAll(MARKDOWN_LINK)) {
    const start = found.index ?? 0;
    stretches.push(...addressStretches(text.slice(at, start)));
    stretches.push({ text: found[1], url: found[2] });
    at = start + found[0].length;
  }
  stretches.push(...addressStretches(text.slice(at)));
  return stretches.filter((stretch) => stretch.text);
}

/** The words with each [caption](address) said as its caption alone, or for a mail as "caption (address)". */
function withoutLinkMarks(text: string, addresses: boolean): string {
  return text.replace(MARKDOWN_LINK, addresses ? "$1 ($2)" : "$1");
}

/** A web address written out, up to a space or a mark that ends it in prose. */
const WEB_ADDRESS = /https?:\/\/[^\s<>"'`()[\]{}]+/g;
/** Sentence marks right after an address belong to the sentence: "see https://xormon.com." */
const SENTENCE_END = /[.,;:!?]+$/;

/** A stretch of words: plain, or a web address said in them. */
export interface AddressStretch {
  text: string;
  url: string | null;
}

/**
 * The words cut into plain stretches and the web addresses said in them. An address that goes on with a "<" is a
 * pattern to fill in ("https://<appliance IP>/", ".../bot<TOKEN>/getUpdates"), no page anyone can open: it stays words.
 */
export function addressStretches(text: string): AddressStretch[] {
  const stretches: AddressStretch[] = [];
  let at = 0;
  for (const found of text.matchAll(WEB_ADDRESS)) {
    const url = found[0].replace(SENTENCE_END, "");
    const start = found.index ?? 0;
    const end = start + url.length;
    if (text[start + found[0].length] === "<" || url.length <= "https://".length) {
      continue;
    }
    if (start > at) {
      stretches.push({ text: text.slice(at, start), url: null });
    }
    stretches.push({ text: url, url });
    at = end;
  }
  if (at < text.length) {
    stretches.push({ text: text.slice(at), url: null });
  }
  return stretches;
}

/** Plain words with their web addresses as links out and the names of `names` as in-app links. */
function wordNodes(text: string, names?: XbotPageNames | null): ReactNode[] {
  const linked = Boolean(names?.links?.length);
  return linkStretches(text).map((stretch, key) => (stretch.url
    ? <OutLink key={key} url={stretch.url}>{stretch.text}</OutLink>
    : <Fragment key={key}>{linked ? namedNodes(stretch.text, names) : stretch.text}</Fragment>));
}

export function inlineNodes(text: string, names?: XbotPageNames | null): ReactNode[] {
  const linked = Boolean(names?.links?.length);
  return inlineSpans(text).map((span, key) => {
    if (span.mark === null) {
      if (span.text.includes("://")) {
        return <Fragment key={key}>{wordNodes(span.text, names)}</Fragment>;
      }
      return linked ? <Fragment key={key}>{namedNodes(span.text, names)}</Fragment> : span.text;
    }
    if (span.mark === "`") {
      return <code key={key}>{span.text}</code>;
    }
    // the inside of a span is read again, so "*a **b** c*" is emphasis holding a strong; its names are linked alike
    const inside = inlineNodes(span.text, names);
    return span.mark === "**" ? <strong key={key}>{inside}</strong> : <em key={key}>{inside}</em>;
  });
}

function plainLine(text: string, addresses = false): string {
  // only the inside of a strong or an emphasis is read again: plain text and code are words already; a link says
  // its caption, and in a mail its address after it
  return inlineSpans(text)
    .map((span) => (span.mark === "*" || span.mark === "**" ? plainLine(span.text, addresses)
      : span.mark === null ? withoutLinkMarks(span.text, addresses) : span.text))
    .join("");
}

/** A line's words without its marks: "**Peak load:** 45 %" reads "Peak load: 45 %" in a title. */
export function plainMarks(text: string): string {
  return plainLine(text || "").trim();
}

/** "Label: value" - a short label, no brackets, a value after the colon. */
const PROPERTY_ITEM = /^([^:[\]()]{1,40}):\s+(.+)$/;

/** A property's value is short; "Days to Threshold: alert if the prediction reaches…" is prose. */
const PROPERTY_VALUE_MAX = 120;

/**
 * The bullets as label/value pairs when they are an item's properties: at least three, nearly all of
 * them "Label: value", none of the values a sentence. Null for an ordinary list.
 */
export function propertyPairs(items: string[]): [string, string][] | null {
  if (items.length < 3) {
    return null;
  }
  const plain = items.map((item) => plainMarks(item));
  const pairs = plain.map((item) => PROPERTY_ITEM.exec(item));
  if (pairs.filter(Boolean).length < Math.ceil(items.length * 0.8)) {
    return null;
  }
  if (pairs.some((m, i) => (m ? m[2] : plain[i]).trim().length > PROPERTY_VALUE_MAX)) {
    return null;
  }
  return pairs.map((m, i) => (m ? [m[1].trim(), m[2].trim()] : ["", plain[i].trim()]));
}

/** What a folded text leaves out, counted so its button can say it: "Show 2 more steps". */
export interface MarkdownFold {
  /** The pieces shown while folded, written as markdown again. */
  shown: string;
  /** Items of a numbered list left out. */
  steps: number;
  /** Items of a bulleted list left out. */
  items: number;
  paragraphs: number;
}

/** A list item that only announces what follows it: "Upgrade to the latest version:" or "**Linux RedHat**". */
function isLabelItem(item: string | undefined): boolean {
  const text = (item ?? "").trim();
  return text.endsWith(":") || /^\*\*[^*]+\*\*:?$/.test(text);
}

/** A paragraph that is a bold line alone: how a passage of the manual draws its headings. */
function isHeadingLine(piece: MarkdownPiece): boolean {
  return piece.kind === "p" && /^\*\*[^*]+\*\*$/.test(piece.text.trim());
}

/** A rest shorter than this is shown with the text: a button for one short sentence costs more than it saves. */
const FOLD_REST_MIN = 120;

/** A list's items as markdown writes them, one per line: "- item", "2. item". */
function listLines(piece: MarkdownList, line: (item: string) => string = (item) => item): string {
  return piece.items.map((item, index) => `${piece.kind === "ul" ? "-" : `${(piece.start ?? 1) + index}.`} ${line(item)}`).join("\n");
}

function pieceMarkdown(piece: MarkdownPiece): string {
  if (piece.kind === "p") {
    return piece.text;
  }
  if (piece.kind === "pre") {
    return [FENCE, ...piece.lines, FENCE].join("\n");
  }
  return listLines(piece);
}

/**
 * The text cut to about `limit` characters, only ever after a whole paragraph or a whole list item, so no
 * step is cut in half; at least the first paragraph or item stays. Null when it is short enough to show whole.
 */
export function foldMarkdown(markdown: string, limit: number): MarkdownFold | null {
  const pieces = markdownPieces(markdown);
  const size = (text: string) => plainLine(text).length;
  const shown: MarkdownPiece[] = [];
  let used = 0;
  let rest: MarkdownPiece[] | null = null;
  for (let index = 0; index < pieces.length && rest === null; index += 1) {
    const piece = pieces[index];
    const parts = piece.kind === "p" ? [piece.text] : piece.kind === "pre" ? [piece.lines.join("\n")] : piece.items;
    let taken = 0;
    while (taken < parts.length && (used === 0 || used + size(parts[taken]) <= limit)) {
      used += size(parts[taken]);
      taken += 1;
    }
    if (taken === parts.length) {
      shown.push(piece);
      continue;
    }
    // a paragraph or a code block is never split, so a list is the only piece cut part way
    if (piece.kind === "p" || piece.kind === "pre") {
      rest = [piece, ...pieces.slice(index + 1)];
      continue;
    }
    if (taken) {
      shown.push({ ...piece, items: piece.items.slice(0, taken) });
    }
    rest = [{ ...piece, items: piece.items.slice(taken), start: (piece.start ?? 1) + taken }, ...pieces.slice(index + 1)];
  }
  // a heading or a label shown with nothing under it says less than nothing: it goes with what it heads
  while (rest && shown.length > 0) {
    const last = shown[shown.length - 1];
    if (last.kind === "p" && shown.length > 1 && isHeadingLine(last)) {
      rest = [...shown.splice(-1), ...rest];
    } else if ((last.kind === "ul" || last.kind === "ol") && isLabelItem(last.items[last.items.length - 1])
      && (last.items.length > 1 || shown.length > 1)) {
      const moved = last.items[last.items.length - 1];
      const start = (last.start ?? 1) + last.items.length - 1;
      const kept = last.items.slice(0, -1);
      if (kept.length) {
        shown[shown.length - 1] = { ...last, items: kept };
      } else {
        shown.pop();
      }
      rest = [{ kind: last.kind, items: [moved], ...(last.kind === "ol" && start > 1 ? { start } : {}) }, ...rest];
    } else {
      break;
    }
  }
  if (!rest || rest.reduce((sum, piece) => sum + size(pieceMarkdown(piece)), 0) < FOLD_REST_MIN) {
    return null;
  }
  const left = rest;
  const count = (kinds: MarkdownPiece["kind"][]) => left
    .filter((piece) => kinds.includes(piece.kind))
    .reduce((sum, piece) => sum + (piece.kind === "ul" || piece.kind === "ol" ? piece.items.length : 1), 0);
  return {
    shown: shown.map(pieceMarkdown).join("\n\n"),
    steps: count(["ol"]),
    items: count(["ul"]),
    paragraphs: count(["p", "pre"]),
  };
}

/** "Show 2 more steps and 1 paragraph": what the folded text's button opens. */
export function foldButtonText(fold: MarkdownFold): string {
  const words = ([[fold.steps, "step"], [fold.items, "item"], [fold.paragraphs, "paragraph"]] as const)
    .filter(([count]) => count > 0)
    .map(([count, word]) => `${count} ${word}${count === 1 ? "" : "s"}`);
  return words.length ? `Show ${words[0].replace(" ", " more ")}${words.slice(1).map((word) => ` and ${word}`).join("")}` : "Show all";
}

/** "1,024 MB" is one number with a thousands mark, not a list; "10.0.0.1,10.0.0.2" is a list. */
const THOUSANDS = /(^|\s)\d{1,3}(,\d{3})+(?!\d)/;

/**
 * A property's value as the several values it lists, one per line ("192.0.2.10,192.0.2.11"); null for one
 * value. Two values are split only when written without a space, as a machine writes them ("Linux, 64-bit" stays).
 */
export function valueLines(value: string): string[] | null {
  const parts = value.split(/,\s*/).map((part) => part.trim());
  if (parts.length < 2 || THOUSANDS.test(value) || parts.some((part) => !part || part.length > 60)) {
    return null;
  }
  return parts.length >= 3 || !/,\s/.test(value) ? parts : null;
}

/** The sentences as plain text for a mail or a ticket: marks gone, paragraphs apart, list items one per line. */
export function markdownPlainText(markdown: string): string {
  return markdownPieces(markdown).map((piece) => (piece.kind === "p" ? plainLine(piece.text, true)
    : piece.kind === "pre" ? piece.lines.join("\n") : listLines(piece, (item) => plainLine(item, true)))).join("\n\n");
}

export function codeView(piece: MarkdownCode, key: number): ReactElement {
  return <pre key={key} className="xm-xbot-pre"><code>{piece.lines.join("\n")}</code></pre>;
}

function pieceView(piece: MarkdownPiece, key: number, names?: XbotPageNames | null): ReactElement {
  if (piece.kind === "p") {
    return <p key={key}>{inlineNodes(piece.text, names)}</p>;
  }
  if (piece.kind === "pre") {
    return codeView(piece, key);
  }
  // An item's properties are drawn as the property card, not as a list of bullets.
  const pairs = piece.kind === "ul" ? propertyPairs(piece.items) : null;
  if (pairs) {
    return <dl key={key} className="xm-xbot-sheet">
      {pairs.map(([label, value], index) => <div key={index} className="xm-xbot-sheet-row">
        <dt>{label}</dt>
        {/* a property's value may name an object ("Host: esxi-07.lab"): linked as in the sentences */}
        <dd>{valueLines(value)?.map((part, at) => <span key={at} className="xm-xbot-sheet-item">{namedNodes(part, names)}</span>)
          ?? namedNodes(value, names)}</dd>
      </div>)}
    </dl>;
  }
  return listView(piece, key, names);
}

/** A list drawn as one, each item's names linked. */
export function listView(piece: MarkdownList, key: number, names?: XbotPageNames | null): ReactElement {
  const items = piece.items.map((item, index) => <li key={index}>{inlineNodes(item, names)}</li>);
  return piece.kind === "ul" ? <ul key={key}>{items}</ul> : <ol key={key} start={piece.start}>{items}</ol>;
}

export const MarkdownText: FC<{ markdown: string; names?: XbotPageNames | null }> = ({ markdown, names }) => (
  <div className="xm-xbot-markdown">{markdownPieces(markdown).map((piece, key) => pieceView(piece, key, names))}</div>
);
