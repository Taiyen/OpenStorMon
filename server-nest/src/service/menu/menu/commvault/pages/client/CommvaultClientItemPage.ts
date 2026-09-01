import { CommvaultPage } from '../../base/CommvaultPage';
import { Tab, Box, TextBox } from '@xormon/common/pageResponse.dto';
import { BOX_TYPE } from '@xormon/common/constants/pageResponse.constants';
import { Table, ITableColumn } from '@xormon/service/menu/menu/Table';
import { URL } from '@xormon/service/menu/menu/URL';
import { Request } from 'express';
import { agentSubsystem, instanceSubsystem, clientSubsystem } from '../../config';
import { UNIT } from '@xormon/common/constants/subsystemMetricsResponse.constants';

/**
 * Client Item Page - displays tabs for individual client
 * Tabs: Overview, Agents, Instances, System, Network, Backup, Security & SLA
 */
export class CommvaultClientItemPage extends CommvaultPage {
  constructor(
    itemId?: string,
    request?: Request,
    groupId?: string
  ) {
    super(itemId, request, groupId);
  }

  protected async getPageTitle(): Promise<string> {
    if (!this.itemId) return 'Client';

    const client = await this.repository.getItemWithProperties(this.itemId);
    return client?.label || 'Client';
  }

  protected async renderContent(): Promise<Tab<Box>[]> {
    if (!this.itemId) {
      const errorBox: TextBox = {
        type: BOX_TYPE.TextBox,
        text: 'No client ID provided'
      };
      return [{
        title: 'Error',
        content: [errorBox]
      }];
    }

    const tabs: Tab<Box>[] = [];

    // Tab 1: Overview - using standard view system
    tabs.push(await this.createOverviewTab());

    // Tab 2: Agents - custom table
    tabs.push(await this.createAgentsTab());

    // Tab 3: Instances - custom table with job links
    tabs.push(await this.createInstancesTab());

    // Tab 4-7: Standard configuration tabs
    tabs.push(await this.createConfigTab('system', 'System'));
    tabs.push(await this.createConfigTab('network', 'Network'));
    tabs.push(await this.createConfigTab('backup', 'Backup'));
    tabs.push(await this.createConfigTab('security_sla', 'Security & SLA'));

    return tabs;
  }

  /**
   * Create Overview tab - uses standard view system
   */
  private async createOverviewTab(): Promise<Tab<Box>> {
    const client = await this.repository.getItemWithProperties(this.itemId!);
    const view = clientSubsystem.views.overview;

    if (!client || !view) {
      return {
        title: 'Overview',
        content: [{
          type: BOX_TYPE.TextBox,
          text: 'No data available'
        } as TextBox]
      };
    }

    // Create configuration table using view keys
    const table = new Table();

    for (const key of view.keys) {
      const config = clientSubsystem.configuration[key];
      if (!config) continue;

      const value = client[key];
      const displayValue = this.formatValue(value, config);

      table.addRow([
        { order: 0, value: config.label },
        { order: 1, value: displayValue }
      ]);
    }

    return {
      title: view.title,
      content: [table.generateBox()]
    };
  }

  /**
   * Create Agents tab - custom table
   */
  private async createAgentsTab(): Promise<Tab<Box>> {
    // Find all agents for this client (they are direct children in architecture)
    // this.itemId is the client ID, agents have this as parent
    const agents = await this.repository.findBySubsystem('agent', this.itemId!);

    if (agents.length === 0) {
      return {
        title: 'Agents',
        content: [{
          type: BOX_TYPE.TextBox,
          text: 'No agents found for this client'
        } as TextBox]
      };
    }

    // Load properties for all agents
    const agentIds = agents.map(a => a.item_id);
    const propertiesMap = await this.repository.getPropertiesForItems(agentIds);

    const clientAgents: any[] = agents.map(agent => ({
      ...agent,
      ...propertiesMap[agent.item_id]
    }));

    // Create table using agent subsystem view
    const view = agentSubsystem.views.overview;
    const table = new Table();

    // Add headers
    for (const key of view.keys) {
      const config = agentSubsystem.configuration[key];
      if (!config) continue;

      table.addHeader({
        value: config.label,
        property: key,
        trim: config.trim,
        number: config.number,
        unit: config.unit
      });
    }

    // Add rows
    for (const agent of clientAgents) {
      const row: ITableColumn[] = [];

      for (let i = 0; i < view.keys.length; i++) {
        const key = view.keys[i];
        const config = agentSubsystem.configuration[key];
        const value = agent[key];

        row.push({
          order: i,
          value: this.formatValue(value, config),
          number: config.number
        });
      }

      table.addRow(row);
    }

    return {
      title: view.title,
      content: [table.generateBox()]
    };
  }

  /**
   * Create Instances tab - custom table with job links
   */
  private async createInstancesTab(): Promise<Tab<Box>> {
    // Find all instances for this client (they are direct children in architecture)
    // this.itemId is the client ID, instances have this as parent
    const instances = await this.repository.findBySubsystem('instance', this.itemId!);

    if (instances.length === 0) {
      return {
        title: 'Instances',
        content: [{
          type: BOX_TYPE.TextBox,
          text: 'No instances found for this client'
        } as TextBox]
      };
    }

    // Load properties for all instances
    const instanceIds = instances.map(i => i.item_id);
    const propertiesMap = await this.repository.getPropertiesForItems(instanceIds);

    const clientInstances: any[] = instances.map(instance => ({
      ...instance,
      ...propertiesMap[instance.item_id]
    }));

    // Create table using instance subsystem view
    const view = instanceSubsystem.views.overview;
    const table = new Table();

    // Add headers
    for (const key of view.keys) {
      const config = instanceSubsystem.configuration[key];
      if (!config) continue;

      table.addHeader({
        value: config.label,
        property: key,
        trim: config.trim,
        number: config.number,
        unit: config.unit,
        styleClass: config.styleClass
      });
    }

    // Add rows
    for (const instance of clientInstances) {
      const row: ITableColumn[] = [];

      for (let i = 0; i < view.keys.length; i++) {
        const key = view.keys[i];
        const config = instanceSubsystem.configuration[key];
        const value = instance[key];

        // Special handling for last_backup_status - add link to job if jobId exists
        if (key === 'last_backup_status' && instance.last_backup_job_id) {
          const jobUrl = await this.generateJobUrl(instance.last_backup_job_id);
          row.push({
            order: i,
            value: this.formatValue(value, config),
            url: jobUrl ? [jobUrl] : undefined,
            bgStatus: this.getHealthStatusFromBackupStatus(value) as any
          });
        } else if (config.styleClass) {
          // Apply health status coloring for status fields
          row.push({
            order: i,
            value: this.formatValue(value, config),
            number: config.number,
            bgStatus: this.getHealthStatusFromValue(value, key) as any
          });
        } else {
          row.push({
            order: i,
            value: this.formatValue(value, config),
            number: config.number
          });
        }
      }

      table.addRow(row);
    }

    return {
      title: view.title,
      content: [table.generateBox()]
    };
  }

  /**
   * Create configuration tab using view system
   */
  private async createConfigTab(viewKey: string, title: string): Promise<Tab<Box>> {
    const client = await this.repository.getItemWithProperties(this.itemId!);
    const view = clientSubsystem.views[viewKey];

    if (!client || !view) {
      return {
        title: title,
        content: [{
          type: BOX_TYPE.TextBox,
          text: 'No data available'
        } as TextBox]
      };
    }

    // Create configuration table using view keys
    const table = new Table();

    for (const key of view.keys) {
      const config = clientSubsystem.configuration[key];
      if (!config) continue;

      const value = client[key];
      const displayValue = this.formatValue(value, config);

      table.addRow([
        { order: 0, value: config.label },
        { order: 1, value: displayValue }
      ]);
    }

    return {
      title: view.title,
      content: [table.generateBox()]
    };
  }

  /**
   * Format value based on configuration
   */
  private formatValue(value: any, config: any): string {
    if (value === null || value === undefined || value === '') {
      return 'N/A';
    }

    // Handle numbers
    if (config.number && typeof value !== 'number') {
      const num = parseFloat(value);
      if (isNaN(num)) return 'N/A';
      value = num;
    }

    // Handle timestamps
    if (config.unit === UNIT.timestamp) {
      // Frontend will handle timestamp formatting
      return value.toString();
    }

    // Handle bytes
    if (config.unit === UNIT.bytes) {
      // Frontend will handle bytes formatting
      return value.toString();
    }

    // Handle booleans
    if (typeof value === 'boolean') {
      return value ? 'Yes' : 'No';
    }

    return value.toString();
  }

  /**
   * Generate URL for job based on job ID
   * Finds job in database and generates URL based on its type
   */
  private async generateJobUrl(jobId: number | string): Promise<string | null> {
    try {
      // Find job by ID in all job subsystems
      const jobSubsystems = [
        'vmbackup', 'sqlbackup', 'oraclebackup', 'filesystembackup',
        'exchangebackup', 'mysqlbackup', 'postgresqlbackup',
        'activedirectorybackup', 'sapbackup', 'microsoft365backup',
        'hypervbackup', 'sharepointbackup', 'otherbackup'
      ];

      for (const subsystem of jobSubsystems) {
        const jobs = await this.repository.findBySubsystem(subsystem, this.getDeviceId());

        for (const job of jobs) {
          const props = await this.repository.getPropertiesForItem(job.item_id);
          if (props.job_id === jobId.toString()) {
            // Found the job! Generate URL
            return URL.generate(this.hwType, subsystem, job.item_id);
          }
        }
      }

      return null;
    } catch (error) {
      console.error(`[CommvaultClientItemPage] Error generating job URL for job ${jobId}:`, error);
      return null;
    }
  }

  /**
   * Get health status color from backup status value
   */
  private getHealthStatusFromBackupStatus(status: string | null): 'ok' | 'warning' | 'error' | 'unknown' {
    if (!status) return 'unknown';

    const statusLower = status.toLowerCase();

    if (statusLower === 'completed') return 'ok';
    if (statusLower.includes('warning')) return 'warning';
    if (statusLower.includes('failed') || statusLower === 'never_backed_up') return 'error';

    return 'unknown';
  }

  /**
   * Get health status from generic value (for status, sla_status fields)
   */
  private getHealthStatusFromValue(value: string | null, key: string): 'ok' | 'warning' | 'error' | 'unknown' {
    if (!value) return 'unknown';

    const valueLower = value.toLowerCase();

    // Instance status
    if (key === 'status') {
      if (valueLower === 'ready') return 'ok';
      if (valueLower === 'not_ready') return 'error';
    }

    // SLA status
    if (key === 'sla_status') {
      if (valueLower === 'met_sla') return 'ok';
      if (valueLower === 'might_miss_sla') return 'warning';
      if (valueLower === 'missed_sla') return 'error';
    }

    // Last backup status
    if (key === 'last_backup_status') {
      return this.getHealthStatusFromBackupStatus(value);
    }

    return 'unknown';
  }
}

