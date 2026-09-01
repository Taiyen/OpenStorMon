import { Box, Page, Tab } from "@xormon/common/pageResponse.dto";
import { VeeamPage } from './VeeamPage';
import { Request } from 'express';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { VeeamBackupRepository } from '../repositories/VeeamBackupRepository';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { MPDefault, TabFactory } from '../../TabFactory';
import { ClassKey } from '@xormon/common/constants/class.constants';
import { Color } from '@const/color.constants';

const HWTYPE = HwTypeKey.VEEAM;

/**
 * Base page for displaying Veeam repository details
 */
export abstract class VeeamBaseRepositoryPage extends VeeamPage {
  protected backupRepository: VeeamBackupRepository;

  /**
   * Creates a new instance of VeeamBaseRepositoryPage
   * @param itemId Optional item ID
   * @param request Optional request object
   * @param groupId Optional group ID
   */
  constructor(itemId?: string, request?: Request, groupId?: string) {
    super(itemId, request, groupId);
    this.backupRepository = new VeeamBackupRepository(this.objectItemsRepository);
  }

  /**
   * Gets the subsystem type for this page
   * @returns Subsystem type string
   */
  protected abstract getSubsystem(): string;

  /**
   * Gets the page title
   * @returns Page title
   */
  protected async getPageTitle(): Promise<string> {
    const repository = await this.backupRepository.findBySubsystemAndId(this.getSubsystem(), this.itemId);
    return `Repository Capacity - ${repository?.label || this.itemId}`;
  }

  /**
   * Gets the parent subsystem type based on current subsystem
   * @returns Parent subsystem type
   */
  protected getParentSubsystem(): string {
    const subsystem = this.getSubsystem();
    switch (subsystem) {
      case 'backuprepositoryinfo':
        return 'backuprepository';
      case 'objectstorageinfo':
        return 'cloudrepository';
      case 'scaleoutrepositoryinfo':
        return 'cloudrepository';
      default:
        return subsystem;
    }
  }

  /**
   * Renders the content for the page
   * @returns Promise with tabs containing boxes
   */
  protected async renderContent(): Promise<Tab<Box>[]> {
    // console.log(`Getting repository details for ${this.itemId}`);
    const subsystem = this.getSubsystem();
    const parentSubsystem = this.getParentSubsystem();

    // Get the repository
    const repository = await this.backupRepository.findBySubsystem(parentSubsystem, this.itemId);
    if (!repository) {
      console.error(`Repository ${this.itemId} not found`);
      return [];
    }

    // Create capacity graphs using TabFactory
    // console.log("Click on Items item", subsystem, ' ', this.itemId);

    const tabFactory = new TabFactory(ClassKey.BACKUP, HWTYPE, subsystem, [this.itemId]);

    tabFactory.addTab('Capacity', [
      {
        metric: 'capacity_free',
        color: Color.metric.data.capacity.free,
        default: MPDefault.AREA_STACKED
      },
      {
        metric: 'capacity_used',
        color: Color.metric.data.capacity.used,
        default: MPDefault.AREA_STACKED
      }
    ]);

    tabFactory.addTab('Capacity used %', [
      {
        metric: 'capacity_used_percent',
        color: Color.metric.data.capacity.used,
        default: MPDefault.LINE
      }
    ]);

    return tabFactory.getTabs();
  }
}