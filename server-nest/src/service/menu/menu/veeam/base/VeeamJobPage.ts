import { VeeamJobBasePage } from './VeeamJobBasePage';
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
import { Request } from 'express';
const HWTYPE = HwTypeKey.VEEAM;

/**
 * Page for displaying Veeam job information
 */
export class VeeamJobPage extends VeeamJobBasePage {
  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
    //console.log(`Initializing VeeamJobPage with itemId: ${itemId}`);
  }

  protected getSubsystem(): string {
    return this.constructor.name.replace('Veeam', '').replace('Page', '').toLowerCase();
  }

  protected async renderContent(): Promise<Tab<Box>[]> {
    const subsystemName = this.getSubsystem();
    //console.log(`Rendering content for subsystem: ${subsystemName}`);

    try {
      // Load job data and fill basic table
      const parentRelations = await this.itemRelationsRepository.find({
        where: {
          child: this.itemId
        }
      });

      if (!parentRelations || parentRelations.length === 0) {
        return [{
          title: 'Job Timeline',
          content: [{
            type: BOX_TYPE.TextBox,
            text: `No job data available for server ${this.itemId}.`,
            styleClass: TEXT_STYLE_CLASS.h3
          } as TextBox]
        }];
      }

      let jobData = null;
      let serverId = null;

      // Try each parent until we find one with valid job data
      for (const relation of parentRelations) {
        const currentServerId = relation.parent;
        const currentJobData = await this.protectedDataRepository.getJobData(currentServerId);

        //console.log(`Checking job data for server ${currentServerId} and itemId ${this.itemId}: ${JSON.stringify(currentJobData)}`);

        if (currentJobData && currentJobData.items) {
          jobData = currentJobData;
          serverId = currentServerId;
          break;
        }
      }

      if (!jobData || !serverId) {
        return [{
          title: 'Job Timeline',
          content: [{
            type: BOX_TYPE.TextBox,
            text: `No valid job data found in any parent server for ${this.itemId}.`,
            styleClass: TEXT_STYLE_CLASS.h3
          } as TextBox]
        }];
      }

      // Create TabFactory for job metrics using the main job ID
      const jobMetricsTabFactory = new TabFactory(ClassKey.BACKUP, HWTYPE, subsystemName, [this.itemId]);

      // Create a second TabFactory for job activity using the main job ID
      const jobActivityTabFactory = new TabFactory(ClassKey.BACKUP, HWTYPE, subsystemName, [this.itemId]);

      // Add tabs for the job metrics TabFactory
      jobMetricsTabFactory.addTab('Job Active', [
        { metric: 'jobs_active', default: MPDefault.AREA, color: Color.veeam.job.active }
      ], undefined, undefined, false);

      jobMetricsTabFactory.addTab('Job Success', [
        { metric: 'jobs_success', default: MPDefault.AREA, color: Color.veeam.job.success }
      ], undefined, undefined, false);

      jobMetricsTabFactory.addTab('Job Warning', [
        { metric: 'jobs_warning', default: MPDefault.AREA, color: Color.veeam.job.warning }
      ], undefined, undefined, false);

      jobMetricsTabFactory.addTab('Job Failed', [
        { metric: 'jobs_fail', default: MPDefault.AREA, color: Color.veeam.job.fail }
      ], undefined, undefined, false);

      jobMetricsTabFactory.addTab('Transferred Data', [
        { metric: 'jobs_transferred', default: MPDefault.AREA, color: Color.veeam.job.transferred }
      ], undefined, undefined, false);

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

      // Check if jobData is not null before accessing its properties
      if (jobData && jobData.items) {
        const job = jobData.items.find(j => j.item_id === this.itemId);

        if (job) {
          const objectItem: ObjectItem = {
            object_id: job.item_id,
            hw_type: HWTYPE,
            ...job
          };
          allTabs.push(await this.createAvgDurationTableTab([objectItem], serverId, "Avg Duration"));
          allTabs.push(await this.createJobTimelineTableTab([objectItem], serverId, "Job Timeline"));
        }
      } else {
        // Add a message tab if job data is not available
        allTabs.push({
          title: 'Job Data',
          content: [{
            type: BOX_TYPE.TextBox,
            text: `No job data available for server ${serverId}. Please check if the server exists and has any jobs configured.`,
            styleClass: TEXT_STYLE_CLASS.h3
          } as TextBox]
        });
      }

      return allTabs;
    } catch (error) {
      return [{
        title: 'Error',
        content: [{
          type: BOX_TYPE.TextBox,
          text: `Error loading job data (VeeamJobPage): ${error.message}`,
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