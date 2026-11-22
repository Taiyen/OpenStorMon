import { describe, expect, it } from "vitest";
import { makeXbotFetch, serverUrl, XbotFetchSetup } from "../xbotFetch";

function server(status: number, body: unknown = {}, baseUrl = "") {
  const asked: { url: string; init: RequestInit }[] = [];
  const said: string[] = [];
  let loggedOut = 0;
  // a warn the setup once had: it must stay unused, the caller says a refusal itself
  const setup = {
    baseUrl: () => baseUrl,
    send: (url, init) => {
      asked.push({ url, init });
      return Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }));
    },
    onUnauthorized: () => void loggedOut++,
    warn: (message: string) => void said.push(message),
  } as XbotFetchSetup;
  return { send: makeXbotFetch(setup), asked, said, loggedOut: () => loggedOut };
}

describe("asking XorMon's server from the chat", () => {
  it("puts the address XorMon runs under before the path, as axios does", async () => {
    const one = server(200, {}, "https://host/xormon/");
    await one.send("/api/pyxbot/v1/suggest", { method: "POST" });
    expect(one.asked[0].url).toBe("https://host/xormon/api/pyxbot/v1/suggest");
    expect(serverUrl("", "/api/x")).toBe("/api/x");
    expect(serverUrl(undefined, "/api/x")).toBe("/api/x");
    expect(serverUrl("/xormon", "/api/x")).toBe("/xormon/api/x");
  });

  it("sends the login cookie, and keeps what the caller asked for", async () => {
    const one = server(200);
    await one.send("/api/x", { method: "POST", keepalive: true });
    expect(one.asked[0].init).toMatchObject({ credentials: "include", method: "POST", keepalive: true });
  });

  it("logs out when the login has ended, and still hands the answer back", async () => {
    const one = server(401, { message: "Unauthorized" });
    const response = await one.send("/api/x");
    expect(one.loggedOut()).toBe(1);
    expect(response.status).toBe(401);
    expect(one.said).toEqual([]);
  });

  it("leaves a licence or demo refusal to the caller, which says it itself: no second toast", async () => {
    // the demo refuses every POST, so a toast here came again on every opening of the chat, every word typed
    const licence = server(402, { message: "License expired" });
    const response = await licence.send("/api/x");
    expect(licence.said).toEqual([]);
    expect(await response.json()).toEqual({ message: "License expired" });
    const demo = server(405, { statusCode: 405, error: "Demo", message: "This action is not available in the demo version" });
    expect((await demo.send("/api/pyxbot/v1/suggest", { method: "POST" })).status).toBe(405);
    expect(demo.said).toEqual([]);
    expect(demo.loggedOut()).toBe(0);
  });

  it("leaves every other answer to the caller", async () => {
    for (const status of [200, 400, 402, 403, 405, 500, 503]) {
      const one = server(status, { message: "x" });
      await one.send("/api/x");
      expect(one.said).toEqual([]);
      expect(one.loggedOut()).toBe(0);
    }
  });
});
