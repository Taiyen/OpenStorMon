import { HwTypeKey } from '@const/hwTypeKey.constants';
import { Box, Page, Tab } from "@dto/pageResponse.dto";
import { VeeamPage } from '../../base/VeeamPage';
import { VeeamBackupRepository } from '../../repositories/VeeamBackupRepository';
import { Request } from 'express';
import { MPDefault, TabFactory } from '../../../TabFactory';
import { ClassKey } from '@const/class.constants';
import { Color } from '@const/color.constants';

const HWTYPE = HwTypeKey.VEEAM;

export class VeeamRepositorycapacityPage extends VeeamPage {
  protected backupRepository: VeeamBackupRepository;

  constructor(itemId: string, request: Request, groupId?: string) {
    super(itemId, request, groupId);
    this.backupRepository = new VeeamBackupRepository(this.objectItemsRepository);
  }

  protected async getPageTitle(): Promise<string> {
    return 'Repository Capacity';
  }

  protected async renderContent(): Promise<Tab<Box>[]> {
    // console.log(`[VeeamRepositorycapacityPage.renderContent] Starting with itemId: ${this.itemId}`);

    try {
      const repositories = await this.backupRepository.findByParentId(String(this.itemId));
      if (!repositories || repositories.length === 0) {
        // console.log(`[VeeamRepositorycapacityPage.renderContent] No repositories found under ${this.itemId}`);
        return [];
      }

      const infoItems = [];
      for (const repo of repositories) {
        let infoSubsystem;
        if (repo.subsystem === 'backuprepository') {
          infoSubsystem = 'backuprepositoryinfo';
        } else if (repo.subsystem === 'cloudrepository') {
          const objectStorageInfo = await this.backupRepository.findBySubsystem('objectstorageinfo', repo.item_id);
          const scaleoutInfo = await this.backupRepository.findBySubsystem('scaleoutrepositoryinfo', repo.item_id);
          infoItems.push(...objectStorageInfo, ...scaleoutInfo);
          continue;
        }

        if (infoSubsystem) {
          const info = await this.backupRepository.findBySubsystem(infoSubsystem, repo.item_id);
          infoItems.push(...info);
        }
      }

      // console.log(`[VeeamRepositorycapacityPage.renderContent] Found ${infoItems.length} info items`);

      if (infoItems.length === 0) {
        // console.log(`[VeeamRepositorycapacityPage.renderContent] No info items found`);
        return [];
      }

      // Create tabs for capacity metrics
      const tabFactory = new TabFactory(
        ClassKey.BACKUP,
        HWTYPE,
        infoItems[0].subsystem,
        infoItems.map(info => String(info.item_id))
      );

      tabFactory.addTab("Capacity Free",
        { metric: "capacity_free", color: Color.metric.data.capacity.free, default: MPDefault.AREA_STACKED },
        { label: "Capacity Free", setAggregated: true }
      );
      tabFactory.addTab("Capacity Used",
        { metric: "capacity_used", color: Color.metric.data.capacity.used, default: MPDefault.AREA_STACKED },
        { label: "Capacity Used", setAggregated: true }
      );
      tabFactory.addTab("Capacity Total",
        { metric: "capacity_total", color: Color.metric.data.capacity.total, default: MPDefault.AREA_STACKED },
        { label: "Capacity Total", setAggregated: true }
      );
      tabFactory.addTab("Capacity Used %",
        { metric: "capacity_used_percent", color: Color.metric.secondary, default: MPDefault.LINE },
        { label: "Capacity Used %", setAggregated: true }
      );

      const tabs = tabFactory.getTabs();
      // console.log(`[VeeamRepositorycapacityPage.renderContent] Created ${tabs.length} tabs`);

      return tabs;
    } catch (error) {
      console.error(`[VeeamRepositorycapacityPage.renderContent] Error: ${error.message}`);
      return [];
    }
  }
}