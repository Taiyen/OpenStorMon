import { XbotCitation, XbotTextBlock } from "@dto/pyxbot-agent.dto";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { pictureCaptions, splitCitations, TextBlock } from "../agent/blocks/TextBlock";
import { addressStretches, foldMarkdown, linkStretches, markdownPieces, markdownPlainText } from "../agent/markdownText";

// an answer from the manual: its commands as code blocks, its source apart from the addresses it links to, its
// pictures with the manual's own captions

const THREAD = "3b0f8c2e-6d41-4a57-9f0e-2c7d1a5b8e90";
const ROUTE = "/api/pyxbot/v1/doc-image/";

function draw(config: XbotTextBlock["config"]): string {
  const block: XbotTextBlock = {
    id: "b_1", type: "text", state: "ready", title: "Install Backup › Veeam ONE", fallback_text: "", claim_ids: [],
    badges: [], error: null, tone: null, config,
  };
  return renderToStaticMarkup(createElement(TextBlock, { block, host: { threadId: THREAD, wide: true } }));
}

describe("a code block of the manual", () => {
  const markdown = "Run on the server:\n\n```\n# chmod 755 run.sh\n  ./run.sh --all\n```\n\n- then test";

  it("is one piece, its lines as written and nothing in them read as marks", () => {
    expect(markdownPieces(markdown)).toEqual([
      { kind: "p", text: "Run on the server:" },
      { kind: "pre", lines: ["# chmod 755 run.sh", "  ./run.sh --all"] },
      { kind: "ul", items: ["then test"] },
    ]);
    expect(markdownPlainText(markdown)).toBe("Run on the server:\n\n# chmod 755 run.sh\n  ./run.sh --all\n\n- then test");
  });

  it("is drawn as a pre block", () => {
    expect(draw({ markdown, citations: [] })).toContain('<pre class="xm-xbot-pre"><code># chmod 755 run.sh\n  ./run.sh --all</code></pre>');
  });

  it("left open at the end still holds its lines", () => {
    expect(markdownPieces("```\nls -l")).toEqual([{ kind: "pre", lines: ["ls -l"] }]);
  });
});

describe("a folded answer", () => {
  it("never ends on a heading with nothing under it", () => {
    const text = `${"Intro words that explain the page. ".repeat(10)}\n\n**XorMon configuration**\n\n`
      + `${"Open Settings and add the device, then press Test. ".repeat(5)}`;
    const fold = foldMarkdown(text, 380);
    expect(fold?.shown.endsWith("**XorMon configuration**")).toBe(false);
    expect(fold?.paragraphs).toBe(2);
  });

  it("keeps a code block whole and counts it", () => {
    const text = `${"Words. ".repeat(60)}\n\n\`\`\`\n${"line\n".repeat(30)}\`\`\``;
    expect(foldMarkdown(text, 300)).toMatchObject({ paragraphs: 1 });
  });
});

describe("the sources of an answer", () => {
  const page: XbotCitation = { title: "Install Backup › Veeam ONE", url: "https://xormon.com/install-backup.php#Veeam" };
  const linked: XbotCitation = { title: "Veeam B&R REST API", url: "https://xormon.com/install-backup.php#VeeamRESTAPI", kind: "link" };

  it("keep the page apart from the addresses the quoted text links to", () => {
    expect(splitCitations([page, linked])).toEqual({ sources: [page], linked: [linked] });
    const html = draw({ markdown: "Allow port 1239.", citations: [page, linked] });
    expect(html).toContain('aria-label="Sources"');
    expect(html).toContain("Source:</span>");
    expect(html).toContain('aria-label="Links in the text"');
    expect(html.indexOf("Install Backup › Veeam ONE")).toBeLessThan(html.indexOf("Veeam B&amp;R REST API"));
  });
});

describe("the pictures of an answer", () => {
  it("carry the manual's own caption", () => {
    const images = [`${ROUTE}a.jpg`, `${ROUTE}b.jpg`, "https://elsewhere.example/c.jpg"];
    expect(pictureCaptions(images, ["SAN port alerting", "", "Elsewhere"])).toEqual({ [`${ROUTE}a.jpg`]: "SAN port alerting" });
    const html = draw({ markdown: "Alert modes.", citations: [], images: images.slice(0, 2), image_captions: ["SAN port alerting", ""] });
    expect(html).toContain('alt="SAN port alerting"');
    expect(html).toContain('alt="Picture 2 of 2 from the manual"');
  });
});

describe("numbered steps of the manual", () => {
  it("go on with their own number when a note stands between them", () => {
    const pieces = markdownPieces("1. Create a user.\n\nThe role must be Monitor.\n\n2. Create a tenant user.\n3. Test it.");
    expect(pieces[2]).toEqual({ kind: "ol", items: ["Create a tenant user.", "Test it."], start: 2 });
    expect(draw({ markdown: "1. One.\n\nA note.\n\n2. Two.", citations: [] })).toContain('<ol start="2">');
  });
});

describe("a folded answer and its labels", () => {
  it("never ends on a list item that only announces what follows", () => {
    const text = `${"Docker hosts run XorMon in a container. ".repeat(9)}\n\n- Back up the volumes.\n- Upgrade to the latest version:\n\n\`\`\`\n${"docker compose pull\n".repeat(12)}\`\`\``;
    const fold = foldMarkdown(text, 420);
    expect(fold?.shown.endsWith("Upgrade to the latest version:")).toBe(false);
    expect(fold?.shown.endsWith("- Back up the volumes.")).toBe(true);
    expect(fold).toMatchObject({ items: 1, paragraphs: 1 });
  });
});

describe("web addresses in the words", () => {
  it("open as links; a pattern to fill in and the sentence's own marks do not", () => {
    expect(addressStretches("Download it at https://www.dell.com/support/home/. Then log in.")).toEqual([
      { text: "Download it at ", url: null },
      { text: "https://www.dell.com/support/home/", url: "https://www.dell.com/support/home/" },
      { text: ". Then log in.", url: null },
    ]);
    expect(addressStretches("Open https://<appliance IP>/ now").every((stretch) => stretch.url === null)).toBe(true);
    expect(addressStretches("URL https://api.telegram.org/bot<TOKEN>/getUpdates").every((stretch) => stretch.url === null)).toBe(true);
    const html = draw({ markdown: "- UEM CLI download https://www.dell.com/support/home/ for users", citations: [] });
    expect(html).toContain('<a href="https://www.dell.com/support/home/" target="_blank" rel="noopener noreferrer">');
    expect(draw({ markdown: "Run `curl https://x.example/a`", citations: [] })).not.toContain("<a ");
  });
});

describe("links of the manual in the words", () => {
  const markdown = "Upgrade Node.js first, see [Node.js v24 upgrade docu](https://xormon.com/upgrade-nodejs-v24.php).";

  it("open as their caption, the address said nowhere twice", () => {
    expect(linkStretches(markdown)).toEqual([
      { text: "Upgrade Node.js first, see ", url: null },
      { text: "Node.js v24 upgrade docu", url: "https://xormon.com/upgrade-nodejs-v24.php" },
      { text: ".", url: null },
    ]);
    const html = draw({ markdown, citations: [] });
    expect(html).toContain('<a href="https://xormon.com/upgrade-nodejs-v24.php" target="_blank" rel="noopener noreferrer">Node.js v24 upgrade docu</a>');
    expect(html).not.toContain("](");
    expect(html.match(/upgrade-nodejs-v24\.php/g)).toHaveLength(1);
  });

  it("keep their address in a mail", () => {
    expect(markdownPlainText(markdown)).toBe("Upgrade Node.js first, see Node.js v24 upgrade docu (https://xormon.com/upgrade-nodejs-v24.php).");
  });

  it("are words when they lead nowhere on the web", () => {
    expect(linkStretches("see [MCP](#mcp) or [x](javascript:alert)").every((stretch) => stretch.url === null)).toBe(true);
  });
});
