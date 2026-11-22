import axios from "axios";

// The chat and the AI settings ask the server with fetch, not axios (src/util/apiCalls.ts): the chat's answer
// arrives as a stream, which axios cannot read in a browser. So this does for them what axios and its interceptors
// (auth.service.tsx) do for the rest of XorMon: the server's address in front of the path (XorMon may run under a
// prefix such as /xormon), the login cookie and logging out when the login has ended. Everything else - a refused
// question, a failed model check, a licence or demo refusal - stays for the caller to say: every caller already says
// or absorbs it, so a second toast here would only repeat it (the demo refuses every POST, starters and typing too).

export type XbotSend = (path: string, init?: RequestInit) => Promise<Response>;

export interface XbotFetchSetup {
  /** What stands before every path (axios.defaults.baseURL, i.e. GLOB.SERVER_URL); "" in development. */
  baseUrl: () => string | undefined;
  send: (url: string, init: RequestInit) => Promise<Response>;
  /** The login has ended. */
  onUnauthorized: () => void;
}

/** The base and the path joined with one slash between them, as axios joins them. */
export function serverUrl(base: string | undefined, path: string): string {
  if (!base || !path.startsWith("/")) {
    return path;
  }
  return `${base.replace(/\/+$/, "")}/${path.replace(/^\/+/, "")}`;
}

/** A JSON object (not an array, not null): the shape every answer of the server comes in. */
export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The answer's JSON, or undefined when it has none or it does not read. */
export async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return undefined;
  }
}

/** A trimmed string, or "" for anything else. */
export function textOf(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/** The trimmed `message` of a JSON object, or "": NG's own error page says itself so, and so does a refusal's error. */
export function messageOf(value: unknown): string {
  return isObject(value) ? textOf(value.message) : "";
}

/** The sentence of a refusal's error object ({ error: { message } }), or "". */
export function errorMessageOf(payload: unknown): string {
  return isObject(payload) ? messageOf(payload.error) : "";
}

export function makeXbotFetch(setup: XbotFetchSetup): XbotSend {
  return async (path, init = {}) => {
    const response = await setup.send(serverUrl(setup.baseUrl(), path), { credentials: "include", ...init });
    if (response.status === 401) {
      setup.onUnauthorized();
    }
    return response;
  };
}

/** XorMon's server, as axios asks it. GLOB is loaded only when needed, so tests never load the app. */
export const xbotFetch: XbotSend = makeXbotFetch({
  baseUrl: () => axios.defaults.baseURL,
  send: (url, init) => fetch(url, init),
  onUnauthorized: () => void import("src/util/Glob").then(({ GLOB }) => GLOB.authService.logOut()).catch(() => undefined),
});

/** A path on XorMon's server (a manual picture's src), with the prefix XorMon runs under. */
export function xbotServerPath(path: string): string {
  return serverUrl(axios.defaults.baseURL, path);
}

/** A request that got no answer because it was stopped. */
export interface XbotAborted {
  kind: "aborted";
}
export const ABORTED: XbotAborted = { kind: "aborted" };

/** A GET for a JSON answer. */
export function getJson(signal?: AbortSignal): RequestInit {
  return { method: "GET", headers: { Accept: "application/json" }, signal };
}

/** A POST of `body` as JSON (no body when it is undefined), for an answer of the type `accept`. */
export function postJson(body: unknown, signal?: AbortSignal, accept = "application/json"): RequestInit {
  return body === undefined
    ? { method: "POST", headers: { Accept: accept }, signal }
    : { method: "POST", headers: { "Content-Type": "application/json", Accept: accept }, body: JSON.stringify(body), signal };
}

/** Never rejects: null when no answer came - the signal then says whether it was stopped or the server was not reached. */
export async function askXbot(path: string, init: RequestInit, send: XbotSend = xbotFetch): Promise<Response | null> {
  try {
    return await send(path, init);
  } catch {
    return null;
  }
}
