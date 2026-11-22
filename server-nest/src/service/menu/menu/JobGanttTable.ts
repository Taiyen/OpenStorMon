import { Help, StateTimelineStateConfig } from "@dto/pageResponse.dto";
import { getDataSource } from "@xormon/config/dataSource";
import { ObjectItem } from "@entity/objectItem.entity";
import { In } from "typeorm";
import { GanttTableBase } from "./GanttTableBase";
import { HwTypeKey } from '@const/hwTypeKey.constants';
import { URL } from "./URL";
import { Color } from '@const/color.constants';

function getTimelineStateName(stateNumber: number): string {
  const stateMap: Record<number, string> = {
    0: 'not active',
    1: 'running',
    2: 'pending',
    3: 'suspended'
  };
  return stateMap[stateNumber] || 'not active';
}

function getTimelineStateColor(stateNumber: number): string {
  const colorMap: Record<number, string> = {
    0: Color.job.status.notActive,
    1: Color.job.status.running,
    2: Color.job.status.pending,
    3: Color.job.status.suspended
  };
  return colorMap[stateNumber] || Color.job.status.notActive;
}

export interface JobGanttGroup {
  metric: string;
  label: string;
}

export class JobGanttTable extends GanttTableBase<number> {
  private groups: JobGanttGroup[] = [];

  constructor(groups: JobGanttGroup[], startEnd: any, itemLabel?: string, intervalMinutes: number = 5) {
    super(startEnd, itemLabel, intervalMinutes);
    this.groups = groups;
  }

  private async loadJobTimelineData(itemIds: string[], startTime: number, endTime: number): Promise<any> {
    try {
      const repository = getDataSource().getRepository('metrics.metrics_commvault_jobtimeline');

      const startDate = new Date(startTime * 1000);
      const endDate = new Date(endTime * 1000);

      const query = repository
        .createQueryBuilder('timeline')
        .select(['timeline.time', 'timeline.item_id', 'timeline.job_status', 'timeline.job_name'])
        .where('timeline.item_id IN (:...itemIds)', { itemIds })
        .andWhere('timeline.time >= :startDate', { startDate })
        .andWhere('timeline.time <= :endDate', { endDate })
        .orderBy('timeline.time', 'ASC');

      const results = await query.getRawMany();

      const metricsData: any = {};

      for (const row of results) {
        const itemId = row.timeline_item_id;
        const timestamp = new Date(row.timeline_time).toISOString();

        if (!metricsData[itemId]) {
          metricsData[itemId] = {};
        }

        metricsData[itemId][timestamp] = {
          job_status: row.timeline_job_status,
          job_name: row.timeline_job_name
        };
      }

      return metricsData;

    } catch (error) {
      console.error('[JobGanttTable] Error loading job timeline data:', error);
      return {};
    }
  }

  protected async loadData(itemIds: string[], startTime: number, endTime: number): Promise<any> {
    return await this.loadJobTimelineData(itemIds, startTime, endTime);
  }

  protected normalizeNumberToState(stateNumber: number): string {
    return getTimelineStateName(stateNumber);
  }

  protected getStateColor(state: string): string {
    const stateMap: Record<string, number> = {
      'not active': 0,
      'running': 1,
      'pending': 2,
      'suspended': 3
    };
    const stateNumber = stateMap[state] || 0;
    return getTimelineStateColor(stateNumber);
  }

  protected getStateConfig(): StateTimelineStateConfig<number> {
    const states = [0, 1, 2, 3] as const;
    const legendData = this.generateLegend();

    const info: Record<number, { color: string; label: string; text: string; tooltip?: string }> = {};

    legendData.forEach((item, index) => {
      info[index] = {
        color: item.color,
        label: item.state,
        text: item.description,
        tooltip: `# is ${item.state}`
      };
    });

    return {
      states,
      legend: {
        title: 'Job Status',
        description: 'Legend for Commvault job statuses'
      },
      info
    };
  }

  protected async getItemLabels(): Promise<Record<string, string>> {
    const items = await getDataSource().getRepository(ObjectItem).find({
      where: { item_id: In(this.itemIds) },
      relations: { hw_type_entity: true }
    });

    const labels: Record<string, string> = {};
    items.forEach(item => {
      labels[item.item_id] = item.label || item.item_id;
    });

    return labels;
  }

  protected extractState(data: any): number {
    return data['job_status'] ?? 0;
  }

  protected extractTooltipValue(data: any): string | undefined {
    // For jobs, use job_name as tooltip value (device name where job runs)
    return data['job_name'] || undefined;
  }

  protected async getItemUrls(): Promise<Record<string, string>> {
    const items = await getDataSource().getRepository(ObjectItem).find({
      where: { item_id: In(this.itemIds) },
      relations: { hw_type_entity: { _class: true } }
    });

    const urls: Record<string, string> = {};

    for (const item of items) {
      // Get class and hw_type for frontend URL
      const classKey = item.hw_type_entity?._class?._class || 'backup';
      const hwType = item.hw_type_entity?.hw_type || HwTypeKey.COMMVAULT;
      const subsystem = item.subsystem || 'job';

      // Generate frontend URL: /{class}/type/{hw_type}/{subsystem}?item_id={item_id}
      urls[item.item_id] = `/${classKey}/type/${hwType}/${subsystem}?item_id=${item.item_id}`;
    }

    return urls;
  }

  normalizeStatusToNumber(status: string): number {
    const statusMap: Record<string, number> = {
      'not active': 0,
      'running': 1,
      'pending': 2,
      'waiting': 2,
      'queued': 2,
      'suspended': 3
    };
    return statusMap[status?.toLowerCase()] || 0;
  }

  generateLegend(): { state: string; color: string; description: string }[] {
    return [
      { state: 'not active', color: this.getStateColor('not active'), description: 'Job is not active (completed, failed, or not started)' },
      { state: 'running', color: this.getStateColor('running'), description: 'Job is actively running' },
      { state: 'pending', color: this.getStateColor('pending'), description: 'Job is waiting to run (pending/queued/waiting)' },
      { state: 'suspended', color: this.getStateColor('suspended'), description: 'Job is suspended or interrupted' }
    ];
  }

  generateHelpWithLegend(): Help {
    const legendData = this.generateLegend();

    const jobGanttLegend = {
      type: 'jobOperationalStatus',
      label: 'Job Status',
      text: 'Legend for Commvault job statuses',
      statuses: legendData.map(legend => ({
        color: legend.color,
        label: legend.state,
        text: legend.description
      }))
    };

    const help: Help = {
      text: JSON.stringify(jobGanttLegend),
      url: ''
    };

    return help;
  }
}
