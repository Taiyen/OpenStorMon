import { XbotCitation, XbotTextBlock } from "@dto/pyxbot-agent.dto";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { manualPictureAddress, manualPictures, MOST_PICTURES, pictureCaption, TextBlock } from "../agent/blocks/TextBlock";

// pictures of a manual passage: drawn under the text, fetched only from the product's own picture route

const THREAD = "3b0f8c2e-6d41-4a57-9f0e-2c7d1a5b8e90";
const ROUTE = "/api/pyxbot/v1/doc-image/";
const FIRST = `${ROUTE}telegram-alerting-1.jpg`;
const SECOND = `${ROUTE}telegram-alerting-2.jpg`;
const PAGE: XbotCitation = { title: "Alerting Integrations", url: null };

function textBlock(images: unknown, citations: XbotCitation[] = [PAGE]): XbotTextBlock {
  return {
    id: "b_1", type: "text", state: "ready", title: "Alerting Integrations", fallback_text: "", claim_ids: [], badges: [],
    error: null, tone: null,
    config: { markdown: "Telegram alerts are set up in the alerting integrations.", citations, images: images as string[] },
  };
}

function draw(block: XbotTextBlock): string {
  return renderToStaticMarkup(createElement(TextBlock, { block, host: { threadId: THREAD } }));
}

describe("the pictures of a passage of the manual", () => {
  it("are drawn small under the sentences and above the sources, in the passage's order, fetched lazily", () => {
    const html = draw(textBlock([FIRST, SECOND]));
    expect(html).toContain('alt="Picture 1 of 2 from the manual: Alerting Integrations"');
    expect(html).toContain('alt="Picture 2 of 2 from the manual: Alerting Integrations"');
    expect(html).toContain(`src="${FIRST}"`);
    expect(html.match(/<img [^>]*loading="lazy"/g)).toHaveLength(2);
    expect(html.indexOf(`src="${FIRST}"`)).toBeLessThan(html.indexOf(`src="${SECOND}"`));
    expect(html.indexOf("Telegram alerts")).toBeLessThan(html.indexOf("<figure"));
    expect(html.lastIndexOf("</figure>")).toBeLessThan(html.indexOf('aria-label="Sources"'));
  });

  it("are named once over the row, and each opens large in the page with a press", () => {
    const html = draw(textBlock([FIRST, SECOND]));
    expect(html).toContain(">2 pictures from the manual: Alerting Integrations</figcaption>");
    // the preview is antd's: each small picture is a button a press or Enter opens
    expect(html.match(/class="ant-image[^"]*" role="button" tabindex="0"/g)).toHaveLength(2);
  });

  it("are fetched only from the manual's picture route, never from an address that leads elsewhere", () => {
    expect(manualPictureAddress(FIRST)).toBe(FIRST);
    expect(manualPictureAddress(`  ${FIRST}  `)).toBe(FIRST);
    expect(manualPictureAddress(`${ROUTE}AIX-monitoring/AIX-monitoring-summary.jpg`)).toBe(`${ROUTE}AIX-monitoring/AIX-monitoring-summary.jpg`);
    const elsewhere = [
      "/api/pyxbot/v1/data/t/r_1",
      "https://xormon.com/wp-content/uploads/telegram-alerting-1.jpg",
      "//evil.example/telegram-alerting-1.jpg",
      "/\\evil.example/telegram-alerting-1.jpg",
      `${ROUTE}../../v1/data/t/r_1`,
      `${ROUTE}%2e%2e/%2e%2e/v1/data/t/r_1`,
      ROUTE,
      "telegram-alerting-1.jpg",
      "",
      42,
      null,
      undefined,
    ];
    for (const address of elsewhere) {
      expect(manualPictureAddress(address)).toBeNull();
    }
    const html = draw(textBlock(elsewhere));
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<figure");
  });

  it("leave a block without pictures as it was: its sentences and its sources, nothing more", () => {
    for (const images of [undefined, [], "telegram-alerting-1.jpg"]) {
      const html = draw(textBlock(images));
      expect(html).toContain("Telegram alerts are set up");
      expect(html).toContain(">Alerting Integrations<");
      expect(html).not.toContain("<img");
      expect(html).not.toContain("<figure");
    }
  });

  it("are each shown once, and never more than the answer may carry", () => {
    expect(manualPictures([FIRST, FIRST, SECOND])).toEqual([FIRST, SECOND]);
    const many = Array.from({ length: MOST_PICTURES + 3 }, (_, at) => `${ROUTE}telegram-alerting-${at + 1}.jpg`);
    expect(manualPictures(many)).toHaveLength(MOST_PICTURES);
    expect(manualPictures(many)[0]).toBe(many[0]);
  });

  it("name the page they come from only when the block cites one page", () => {
    expect(pictureCaption(0, 1, [PAGE])).toBe("Picture from the manual: Alerting Integrations");
    expect(pictureCaption(1, 3, [PAGE, PAGE])).toBe("Picture 2 of 3 from the manual: Alerting Integrations");
    expect(pictureCaption(0, 2, [PAGE, { title: "AIX Monitoring Agent", url: null }])).toBe("Picture 1 of 2 from the manual");
    expect(pictureCaption(0, 1, [])).toBe("Picture from the manual");
  });
});
