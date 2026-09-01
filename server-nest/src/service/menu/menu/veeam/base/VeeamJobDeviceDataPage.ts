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
 * Page for displaying Veeam job device data /Server/Jobs/Totals ~ {host}/backup/type/veeam/job-server-totals?
 * Base clase for VeeamJobServerTotalsPage in this case
 */
export class VeeamJobDeviceDataPage extends VeeamJobBasePage {

  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }

  protected getSubsystem(): string {
    //VeeamJobServerTotalsPage
    return this.constructor.name.replace(/Veeam|Page/g, '').toLowerCase();
  }

  protected async renderContent(): Promise<Tab<Box>[]> {
    const subsystemName = this.getSubsystem();

    const childJobItems = await this.jobRepository.findAllJobs(this.itemId);

    //console.log(`childJobItems: ${JSON.stringify(childJobItems, null, 2)}`);

    // Create TabFactory for job metrics
    const jobMetricsTabFactory = new TabFactory(ClassKey.BACKUP, HWTYPE, subsystemName, childJobItems.map(item => item.item_id));

    //console.log(`jobMetricsTabFactory: ${JSON.stringify(jobMetricsTabFactory, null, 2)}`);

    // Create a second TabFactory for job activity
    const childJobActivityItems = await this.jobRepository.findBySubsystem("jobactivity", this.itemId);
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
    jobActivityTabFactory.addTab('Job Activities', [
      { metric: 'jobs_success', default: MPDefault.LINE, color: Color.veeam.job.success },
      { metric: 'jobs_warning', default: MPDefault.LINE, color: Color.veeam.job.warning },
      { metric: 'jobs_fail', default: MPDefault.LINE, color: Color.veeam.job.fail },
      { metric: 'jobs_active', default: MPDefault.LINE, color: Color.veeam.job.active }
    ], undefined, undefined, false);

    // Combine tabs from both TabFactories
    const allTabs = [...jobActivityTabFactory.getTabs(), ...jobMetricsTabs];

    allTabs.push(await this.createAvgDurationTableTab(childJobItems));
    allTabs.push(await this.createJobTimelineTableTab(childJobItems));

    return allTabs;
  }

  protected async getPageTitle(): Promise<string> {
    const mainItem = await this.jobRepository.findById(this.itemId);
    return mainItem?.label || this.itemId;
  }
}