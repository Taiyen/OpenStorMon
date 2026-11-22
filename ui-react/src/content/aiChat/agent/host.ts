import {
  XbotAnswerToQuestion, XbotBlock, XbotClaim, XbotDataPage, XbotDataPageError, XbotDataPageRequest,
} from "@dto/pyxbot-agent.dto";
import { XbotBlockTone } from "./tone";

/** Reads one page of a stored result: GET /api/pyxbot/v1/data/{threadId}/{ref}?offset&limit&series_index; blocks never see the address. */
export type XbotLoadPage = (
  threadId: string,
  ref: string,
  query: XbotDataPageRequest,
  signal?: AbortSignal,
) => Promise<XbotDataPage | XbotDataPageError>;

/** `answer` rides with the next turn as answer_to; `shownText` is what the chat shows as the person's own line. */
export type XbotOnAnswer = (answer: XbotAnswerToQuestion, shownText: string) => void;

/** Opens a path inside XorMon behind the chat, e.g. with the router's navigate. */
export type XbotOnOpenLink = (path: string) => void;

/** What the chat hands to an answer. Every one is optional: without it the block simply does less. */
export interface XbotCallbacks {
  /** Without it a table shows its first rows and says how many more there are. */
  loadPage?: XbotLoadPage;
  /** Without it a question's options are shown but cannot be pressed. */
  onAnswer?: XbotOnAnswer;
  /** Without it a link is an ordinary link. */
  onOpenLink?: XbotOnOpenLink;
  /** Asks the answer's question again; without it a failed or stopped answer offers no Try again. */
  onRetry?: () => void;
}

/** What every block component receives next to its block. */
export interface XbotBlockHost extends XbotCallbacks {
  threadId: string;
  /** The message's claims by id, so a block can read what its own claims say; absent/null means the block just says less. */
  claims?: ReadonlyMap<string, XbotClaim> | null;
  /** False when another block of the answer has its own Copy: a text block then offers none, so the answer has one. */
  copyText?: boolean;
  /** The answer is shown enlarged: a table keeps every column, none is said once above it. */
  wide?: boolean;
}

export interface XbotBlockProps<B extends XbotBlock = XbotBlock> {
  block: B;
  host: XbotBlockHost;
  /** How the block's claims set it apart (a refusal, an answer without data, a question); absent means an ordinary block. */
  tone?: XbotBlockTone;
}
