import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { Newable } from '@xormon/common/menuResponse.dto';
import { Box, Page, Tab } from '@xormon/common/pageResponse.dto';
import { AbstractFolder, AbstractPage } from '../../AbstractMenu';
import { MorpheusRootFolder } from '../folders/MorpheusRootFolder';
import { Request } from 'express';

export abstract class MorpheusPage extends AbstractPage {
  hwType: string = HwTypeKey.MORPHEUS;
  rootFolder: Newable<AbstractFolder> = MorpheusRootFolder;
  withItemId: boolean = true;

  constructor(itemId?: string, request?: Request, groupId?: string) {
    super(itemId, request, groupId);
  }

  protected abstract renderContent(): Promise<Tab<Box>[]>;

  protected abstract getPageTitle(): Promise<string>;

  async getPage(): Promise<Page> {
    const content = await this.renderContent();
    const title = await this.getPageTitle();
    return new Page(title, content);
  }
}
