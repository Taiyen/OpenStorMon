import { ToolDefinition } from './ToolDefinition';
import { MenuHandler } from '../../menu/MenuHandler';
import { Request } from 'express';

export const PageTool: ToolDefinition = {
  NAME: 'page',
  DESCRIPTION: 'Finding and processing information from an open page',
  INPUT_SCHEMA: {
    type: 'object',
    properties: {
      object: {
        type: 'string',
        description: `Object on the page, e.g.: graph, table`,
      }
    },
    required: ['object'],
  },
  execute: async (input: { [key: string]: string | string[] }, url: string, request: Request): Promise<string> => {
    if (!url) {
        return 'No URL provided. Please provide a valid URL to process the page.';
    }

    if (!url.includes('/api')) {
      return 'No information can be retrieved for this page.';
    }

    const { handler, pageType, tab, itemId } = parseUrl(url);
    const menuHandler = new MenuHandler(handler, request);
    const page = await menuHandler.getPage(pageType, itemId);
    for (const tabIndex in page.tabs) {
        if (page.tabs[tabIndex].lazyContent) {
            const lazyUrlParsed = parseUrl(page.tabs[tabIndex].lazyContent);
            const lazyMenuHandler = new MenuHandler(lazyUrlParsed.handler, request);
            const lazyPage = await lazyMenuHandler.getTab(lazyUrlParsed.pageType, lazyUrlParsed.itemId, lazyUrlParsed.tab);
            page.tabs[tabIndex].content = lazyPage.content;
            page.tabs[tabIndex].lazyContent = undefined;
        }
    }


    return 'Data from this page where you should look for information: ' + JSON.stringify(page);
  },
};

export const parseUrl = (url: string): { handler: string, pageType: string, tab: string, itemId: string } => {
  url = url.replace("/api/menu/v1/page/", "");
  const urlParts = url.split('/');
  console.log(urlParts);
  return {
    handler: urlParts[0],
    pageType: urlParts[1].split('?item_id')[0],
    itemId: url.split('?item_id=')[1],
    tab: urlParts[2]?.split('?item_id')[0]
  };
}