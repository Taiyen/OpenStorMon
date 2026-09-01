import { Box, Page, Tab, MultiGraphBox } from "@xormon/common/pageResponse.dto";
import { VeeamPage } from './VeeamPage';
import { Request } from 'express';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { VeeamBackupRepository } from '../repositories/VeeamBackupRepository';
import { BOX_TYPE, METRIC_AGGREGATE } from '@xormon/common/constants/pageResponse.constants';
import { ClassKey } from '@xormon/common/constants/class.constants';
import { GraphBuilder } from '../../GraphBuilder';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { VeeamProtectedDataRepository } from '../repositories/VeeamProtectedDataRepository';
import { DataType, RepositorySubsystem } from '../constants/enums';
import { Color } from '@const/color.constants';
import { JOB_TYPES } from '../folders/jobs/VeeamJobsFolder';
import { Table } from '../../Table';

const HWTYPE = HwTypeKey.VEEAM;

/**
 * Base class for Veeam overview pages
 * Contains shared functionality for creating graphs and displaying data
 */
export abstract class VeeamOverviewBase extends VeeamPage {
  protected backupRepository: VeeamBackupRepository;
  protected protectedDataRepository: VeeamProtectedDataRepository;

  constructor(itemId?: string, request?: Request, groupId?: string) {
    super(itemId, request, groupId);
    this.backupRepository = new VeeamBackupRepository(this.objectItemsRepository);
    this.protectedDataRepository = new VeeamProtectedDataRepository(this.objectItemsRepository);
  }

  /**
   * Abstract method to get items for graphs
   * Each implementation should return object with IDs for different types of graphs
   */
  protected abstract getGraphItems(): Promise<{
    backup: string[],
    tenant: string[],
    jobs: string[],
    scaleout: string[],
    objectstorage: string[]
  }>;

  /**
   * Abstract method to render the page content
   * Each implementation should override this method to provide specific content
   * @returns Promise with tabs array containing content boxes
   */
  protected abstract renderContent(): Promise<Tab<Box>[]>;
}