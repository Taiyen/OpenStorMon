import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { Newable } from "@xormon/common/menuResponse.dto";
import { Box, Page, Tab } from "@xormon/common/pageResponse.dto";
import { UniversalGroupAbstractFolder, UniversalGroupAbstractPage } from "../../AbstractMenu";
import { Request } from 'express';
import { TapeLibraryRootFolder } from '../folders/TapeLibraryRootFolder';

export abstract class TapeLibraryPage extends UniversalGroupAbstractPage {
  // hwType must be defined by concrete implementations as class property
  public abstract readonly hwType: string;
  withItemId: boolean = true;
  // Unified tape root (groups + all tape devices), mirrors LAN/SAN.
  // Resolved lazily in getPath to avoid a circular import with Tape.ts.
  rootFolder: Newable<UniversalGroupAbstractFolder> = TapeLibraryRootFolder;

  constructor(itemId?: string, request?: Request, groupId?: string) {
    super(itemId, request, groupId);
    //console.log('[TapeLibraryPage] constructor', itemId);
  }

  // Override getPath to use the unified TapeRootFolder (kills the per-hw
  // split-brain root): menu tree and getpath now share the same root, and
  // server-group folders are traversed exactly like LAN/SAN.
  async getPath() {
    const { TapeRootFolder } = require('../../Tape');
    this.rootFolder = TapeRootFolder;
    return super.getPath();
  }

  /**
   * Renders the content for the page
   * @returns Promise with tabs containing boxes
   */
  protected abstract getContent(): Promise<Tab<Box>[]>;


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
    const content = await this.getContent();
    const title = await this.getPageTitle();
    return new Page(title, content);
  }
}