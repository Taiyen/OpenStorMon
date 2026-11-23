import { XMLParser } from "fast-xml-parser";
import * as https from "https";
import type { ConcurrencyLimit } from "../helpers/ConcurrencyLimiter";
import type { PaloAltoProps, TaskInfo } from "../Types";

type KeygenResponse = { statusCode?: number; message?: string; error?: string };
export type PanOsKeygenTransport = (url: string, body: string) => Promise<KeygenResponse>;

function messageText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (["string", "number", "boolean"].includes(typeof value)) return String(value).trim();
  if (Array.isArray(value)) return value.map(messageText).filter(Boolean).join("; ");
  if (typeof value !== "object") return "";

  const message = value as Record<string, unknown>;
  return messageText(message.line) || messageText(message["#text"]);
}

function keygenErrorMessage(envelope: Record<string, unknown>, fallback?: string): string {
  const result = envelope.result && typeof envelope.result === "object" && !Array.isArray(envelope.result)
    ? envelope.result as Record<string, unknown>
    : undefined;
  return messageText(result?.msg) || messageText(envelope.msg) || fallback || "PAN-OS API key generation failed";
}

export class PanOsAuthenticationError extends Error {
  constructor(
    message: string,
    readonly httpStatus?: number,
    readonly apiCode?: string
  ) {
    super(message);
    this.name = "PanOsAuthenticationError";
  }
}

/** Exchanges credentials for the temporary key used by XML and REST APIs. */
export async function resolvePanOsApiKey(
  data: PaloAltoProps,
  apiLimit?: ConcurrencyLimit,
  transport: PanOsKeygenTransport = requestApiKey
): Promise<string> {
  if ((data.authType || "api_key") === "api_key") {
    const key = data.apiKey?.trim();
    if (!key) throw new PanOsAuthenticationError("PAN-OS API key is required", 401);
    return key;
  }

  const username = data.apiUsername?.trim();
  const password = data.apiPassword;
  if (!username) throw new PanOsAuthenticationError("PAN-OS API username is required", 401);
  if (!password) throw new PanOsAuthenticationError("PAN-OS API password is required", 401);

  const body = new URLSearchParams({ type: "keygen", user: username, password }).toString();
  const request = () => transport(`https://${data.host}:${data.port || 443}/api/`, body);
  const response = apiLimit ? await apiLimit(request) : await request();
  const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "", trimValues: true });
  let envelope: Record<string, unknown>;
  try {
    const parsed = parser.parse(String(response.message || ""));
    envelope = parsed?.response || {};
  } catch (error) {
    throw new PanOsAuthenticationError(
      `PAN-OS key generation returned malformed XML: ${error instanceof Error ? error.message : String(error)}`,
      response.statusCode
    );
  }
  const result = envelope.result as Record<string, unknown> | undefined;
  const key = String(result?.key || "").trim();
  const apiCode = envelope.code === undefined ? undefined : String(envelope.code);
  if ((response.statusCode || 0) < 200 || (response.statusCode || 0) >= 300 || envelope.status !== "success" || !key) {
    // Read only known error nodes; the raw response can contain the generated key.
    const message = keygenErrorMessage(envelope, response.error);
    const context = `(HTTP ${response.statusCode ?? "unknown"}, API code ${apiCode ?? "unknown"})`;
    throw new PanOsAuthenticationError(`${message} ${context}`, response.statusCode, apiCode);
  }
  return key;
}

/** PAN-OS keygen uses a form-encoded POST and returns the key in XML. */
function requestApiKey(url: string, body: string): Promise<KeygenResponse> {
  return new Promise((resolve, reject) => {
    const request = https.request(url, {
      method: "POST",
      agent: new https.Agent({ rejectUnauthorized: false }),
      headers: {
        Accept: "application/xml",
        "Content-Type": "application/x-www-form-urlencoded",
        "Content-Length": Buffer.byteLength(body).toString(),
      },
      timeout: 30_000,
    }, response => {
      let responseBody = "";
      response.setEncoding("utf8");
      response.on("data", chunk => { responseBody += chunk; });
      response.on("end", () => resolve({ statusCode: response.statusCode, message: responseBody }));
    });
    request.on("error", error => reject(new PanOsAuthenticationError(`PAN-OS key generation failed: ${error.message}`)));
    request.on("timeout", () => request.destroy(new Error("PAN-OS key generation timed out")));
    request.write(body);
    request.end();
  });
}

export function panOsAuthenticationHeaders(data: PaloAltoProps): Record<string, string> {
  const apiKey = data.apiKey?.trim();
  if (!apiKey) throw new PanOsAuthenticationError("PAN-OS API key is required", 401);
  return { "X-PAN-KEY": apiKey };
}

export function panOsAuthenticationLabel(data: PaloAltoProps): string {
  return (data.authType || "api_key") === "credentials"
    ? "Username / Password → temporary API key"
    : "API Key · X-PAN-KEY";
}

export function withoutPanOsSecrets(taskInfo: TaskInfo): TaskInfo {
  const { apiKey: _apiKey, apiPassword: _apiPassword, ...data } = taskInfo.data;
  return { ...taskInfo, data };
}

export function withPanOsApiKey(taskInfo: TaskInfo, apiKey: string): TaskInfo {
  const { apiPassword: _apiPassword, ...data } = taskInfo.data;
  return { ...taskInfo, data: { ...data, authType: "api_key", apiKey } };
}
