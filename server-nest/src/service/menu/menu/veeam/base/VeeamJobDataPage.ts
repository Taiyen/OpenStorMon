import { VeeamJobBasePage } from './VeeamJobBasePage';
import { Request } from 'express';
import { Tab, Box, TextBox } from "@xormon/common/pageResponse.dto";
import { BOX_TYPE, TEXT_STYLE_CLASS } from "@xormon/common/constants/pageResponse.constants";
import { StatusHelper, JobStatusEnum } from '../helpers/StatusHelper';
import { TypeMappings } from '../constants/types';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { MPDefault, TabFactory } from "../../TabFactory";
import { ClassKey } from '@xormon/common/constants/class.constants';
import { Color } from '@const/color.constants';
import { URL } from '../../URL';
import { Table } from '../../Table';
import { UNIT } from '@xormon/common/constants/subsystemMetricsResponse.constants';

const HWTYPE = HwTypeKey.VEEAM;

/**
 * Page for displaying Veeam job data
 */
export class VeeamJobDataPage extends VeeamJobBasePage {

  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
    //console.log(`Initializing VeeamJobDataPage with itemId: ${itemId}`);
  }

  protected getSubsystem(): string {
    return this.constructor.name.replace(/Veeam|data|Page/g, '').toLowerCase();
  }

  protected async renderContent(): Promise<Tab<Box>[]> {
    const subsystemName = this.getSubsystem();
    //console.log(`Rendering content for subsystem: ${subsystemName}, itemId: ${this.itemId}`);

    try {
      const childJobItems = await this.jobRepository.findByParentId(this.itemId);
      //console.log(`Found ${childJobItems?.length || 0} child job items`);

      if (!childJobItems || childJobItems.length === 0) {
        return [{
          title: 'No Data Available',
          content: [{
            type: BOX_TYPE.TextBox,
            text: `No job data available for server ${this.itemId}. Please check if the server exists and has any jobs configured.`,
            styleClass: TEXT_STYLE_CLASS.h3
          } as TextBox]
        }];
      }

      // Create TabFactory for job metrics
      const jobMetricsTabFactory = new TabFactory(ClassKey.BACKUP, HWTYPE, subsystemName, childJobItems.map(item => item.item_id));

      // Create a second TabFactory for job activity
      const childJobActivityItems = await this.jobRepository.findBySubsystem("jobactivity", this.itemId);
      //console.log(`Found ${childJobActivityItems?.length || 0} job activity items`);

      const jobActivityTabFactory = new TabFactory(ClassKey.BACKUP, HWTYPE, "jobactivity", childJobActivityItems.map(item => item.item_id));

      // Add tabs for the job metrics TabFactory
      jobMetricsTabFactory.addTab('Active Jobs', [
        { metric: 'jobs_active', default: MPDefault.AREA_STACKED, color: Color.veeam.job.active }
      ], undefined, undefined, true);

      jobMetricsTabFactory.addTab('Transferred Data', [
        { metric: 'jobs_transferred', default: MPDefault.AREA_STACKED, color: Color.veeam.job.transferred }
      ], undefined, undefined, true);

      const jobMetricsTabs = jobMetricsTabFactory.getTabs();

      // Add tabs for the job activity TabFactory
      jobActivityTabFactory.addTab('Total', [
        { metric: 'jobs_success', default: MPDefault.LINE, color: Color.veeam.job.success },
        { metric: 'jobs_warning', default: MPDefault.LINE, color: Color.veeam.job.warning },
        { metric: 'jobs_fail', default: MPDefault.LINE, color: Color.veeam.job.fail },
        { metric: 'jobs_active', default: MPDefault.LINE, color: Color.veeam.job.active }
      ], undefined, undefined, false);

      // Combine tabs from both TabFactories
      const allTabs = [...jobActivityTabFactory.getTabs(), ...jobMetricsTabs];

      try {
        allTabs.push(await this.createAvgDurationTableTab(childJobItems));
        allTabs.push(await this.createJobTimelineTableTab(childJobItems));
      } catch (tableError) {
        //console.error(`Error creating table tabs: ${tableError.message}`);
        allTabs.push({
          title: 'Error',
          content: [{
            type: BOX_TYPE.TextBox,
            text: `Error creating job tables: ${tableError.message}`,
            styleClass: TEXT_STYLE_CLASS.h3
          } as TextBox]
        });
      }

      return allTabs;
    } catch (error) {
      //console.error(`Error rendering content for ${subsystemName}:`, error);
      return [{
        title: 'Error',
        content: [{
          type: BOX_TYPE.TextBox,
          text: `Error loading job data (VeeamJobDataPage): ${error.message}`,
          styleClass: TEXT_STYLE_CLASS.h3
        } as TextBox]
      }];
    }
  }

  protected async getPageTitle(): Promise<string> {
    const mainItem = await this.jobRepository.findById(this.itemId);
    return mainItem?.label || this.itemId;
  }
}