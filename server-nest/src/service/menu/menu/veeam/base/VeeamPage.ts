import { HwTypeKey } from '@const/hwTypeKey.constants';
import { Newable } from "@dto/menuResponse.dto";
import { Box, Page, Tab } from "@dto/pageResponse.dto";
import { AbstractFolder, AbstractPage } from "../../AbstractMenu";
import { VeeamRootFolder } from '../folders/VeeamRootFolder';
import { Request } from 'express';

const HWTYPE = HwTypeKey.VEEAM;

/**
 * Base page for all Veeam pages
 */
export abstract class VeeamPage extends AbstractPage {
  hwType: string = HwTypeKey.VEEAM;
  rootFolder: Newable<AbstractFolder> = VeeamRootFolder;
  withItemId: boolean = true;

  /**
   * Renders the content for the page
   * @returns Promise with tabs containing boxes
   */
  protected abstract renderContent(): Promise<Tab<Box>[]>;

  /**
   * Gets the page title
   * @returns Page title
   */
  protected abstract getPageTitle(): Promise<string>;

  /**
   * Renders the page
   * @returns Promise with page object
   */
  async getPage(): Promise<Page> {
    const content = await this.renderContent();
    const title = await this.getPageTitle();
    return new Page(title, content);
  }
}