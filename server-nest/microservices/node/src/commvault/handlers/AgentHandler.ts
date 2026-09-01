/**
 * Agent Handler
 * Handles Agents from GET /Agent?clientId={id} endpoint
 */

import { BaseEntityHandler } from '../base/BaseEntityHandler';
import { Entity, ArchitectureMetadata, HealthStatusItem } from '../base/ArchitectureInterfaces';
import { PathBuilder } from '../builders/PathBuilder';

export interface AgentEntity extends Entity {
  id: number;                    // applicationId
  guid?: string;                 // Not available in API, will use composite ID
  appName: string;
  clientId: number;
  clientName: string;
  clientGUID?: string;           // May be available from parent client data
  agentVersion?: string;
  installDate?: number;
  isMarkedDeleted?: boolean;
  commCellId?: number;
}

export class AgentHandler extends BaseEntityHandler<AgentEntity> {
  readonly entityType = 'agent';

  /**
   * Override buildItemId for agents
   * Agents don't have GUID, so we use applicationId only: {hostcfg_id}_agent_{applicationId}
   * Note: client_id is stored in relationships metadata, not in item_id
   */
  buildItemId(entity: AgentEntity, hostcfgId: string): string {
    return `${hostcfgId}_agent_${entity.id}`;
  }

  /**
   * Extract agents from GET /Agent?clientId={id} response
   * Data comes from apiData.agents which is array of responses for each client
   */
  extractEntities(apiData: any): AgentEntity[] {
    const entities: AgentEntity[] = [];

    // Agents come from apiData.agents (collected per client)
    const agentData = apiData?.agents || [];

    for (const clientAgents of agentData) {
      const agentProps = clientAgents.agentProperties || [];

      for (const agentProp of agentProps) {
        const idaEntity = agentProp.idaEntity;
        if (!idaEntity || !idaEntity.applicationId) continue;

        // Filter deleted agents
        if (agentProp.AgentProperties?.isMarkedDeleted === true) continue;

        entities.push({
          id: idaEntity.applicationId,
          appName: idaEntity.appName || '',
          clientId: idaEntity.clientId,
          clientName: idaEntity.clientName || '',
          agentVersion: agentProp.AgentProperties?.agentVersion,
          installDate: agentProp.AgentProperties?.installDate,
          isMarkedDeleted: agentProp.AgentProperties?.isMarkedDeleted,
          commCellId: idaEntity.commCellId
        });
      }
    }

    return entities;
  }

  /**
   * Build parents - agents have client as direct parent
   */
  buildParents(agent: AgentEntity, pathBuilder: PathBuilder): string[] {
    const hostcfgId = pathBuilder.getHostcfgId();

    // Agent parent is simply the client (no items folder in architecture)
    const clientItemId = `${hostcfgId}_client_${agent.clientId}`;

    // Path: root → clients category → client node
    return [...pathBuilder.buildPath(['clients']), clientItemId];
  }

  buildLabel(agent: AgentEntity): string {
    return agent.appName || `Agent-${agent.id}`;
  }

  buildMetadata(agent: AgentEntity): ArchitectureMetadata {
    return {
      role: 'primary',
      object_type: 'agent',
      tabs: ['overview', 'details'],
      relationships: {
        clientId: agent.clientId.toString()
      }
    };
  }

  canHandle(apiData: any): boolean {
    const agents = apiData?.agents;
    if (!agents || !Array.isArray(agents)) return false;

    // Check if any client has agents
    return agents.some(clientAgents =>
      clientAgents.agentProperties && clientAgents.agentProperties.length > 0
    );
  }

  /**
   * Generate configuration from GET /Agent?clientId={id}
   */
  generateConfiguration(apiData: any, hostcfgId: string, timestamp: number): Record<string, any> {
    const result: Record<string, any> = {};
    const agentData = apiData?.agents || [];

    for (const clientAgents of agentData) {
      const agentProps = clientAgents.agentProperties || [];

      for (const agentProp of agentProps) {
        const idaEntity = agentProp.idaEntity;
        if (!idaEntity || !idaEntity.applicationId) continue;

        // Filter deleted agents
        if (agentProp.AgentProperties?.isMarkedDeleted === true) continue;

        // Build item_id using central method (override for composite ID)
        const entity: AgentEntity = {
          id: idaEntity.applicationId,
          appName: idaEntity.appName || '',
          clientId: idaEntity.clientId,
          clientName: idaEntity.clientName || ''
        };
        const itemId = this.buildItemId(entity, hostcfgId);

        result[itemId] = {
          // Basic identification
          application_id: idaEntity.applicationId,
          app_name: idaEntity.appName,
          client_id: idaEntity.clientId,
          client_name: idaEntity.clientName,
          comm_cell_id: idaEntity.commCellId,

          // Agent properties
          agent_version: agentProp.AgentProperties?.agentVersion,
          install_date: agentProp.AgentProperties?.installDate,
          is_marked_deleted: agentProp.AgentProperties?.isMarkedDeleted || false,

          timestamp: timestamp
        };
      }
    }

    return result;
  }

  /**
   * Generate health status
   * Note: Agent health status is NOT directly available from API
   * Heuristic: If agent has active/running jobs, assume it's online
   */
  generateHealthStatus(apiData: any, hostcfgId: string): HealthStatusItem[] {
    const items: HealthStatusItem[] = [];
    const agentData = apiData?.agents || [];

    // Build map of (clientId, applicationId) -> hasActiveJobs
    const agentActiveJobsMap = new Map<string, boolean>();
    const jobs = apiData?.jobs?.jobs || [];
    for (const jobWrapper of jobs) {
      const jobSummary = jobWrapper.jobSummary;
      if (!jobSummary) continue;

      const jobStatus = (jobSummary.status || '').toLowerCase();
      const isRunning = jobStatus === 'running' || jobStatus === 'pending';

      // Check clientId and applicationId from various possible locations
      const clientId = jobSummary.subclient?.clientId ||
        jobSummary.destinationClient?.clientId ||
        jobSummary.clientId;
      const applicationId = jobSummary.subclient?.applicationId ||
        jobSummary.applicationId;

      if (clientId && applicationId && isRunning) {
        const key = `${clientId}_${applicationId}`;
        agentActiveJobsMap.set(key, true);
      }
    }

    for (const clientAgents of agentData) {
      const agentProps = clientAgents.agentProperties || [];

      for (const agentProp of agentProps) {
        const idaEntity = agentProp.idaEntity;
        if (!idaEntity || !idaEntity.applicationId) continue;

        // Filter deleted agents
        if (agentProp.AgentProperties?.isMarkedDeleted === true) continue;

        // Build item_id using central method
        const entity: AgentEntity = {
          id: idaEntity.applicationId,
          appName: idaEntity.appName || '',
          clientId: idaEntity.clientId,
          clientName: idaEntity.clientName || ''
        };
        const itemId = this.buildItemId(entity, hostcfgId);

        // Heuristic: If agent has active jobs, assume it's online
        const key = `${idaEntity.clientId}_${idaEntity.applicationId}`;
        const hasActiveJobs = agentActiveJobsMap.get(key) || false;
        const status: 'ok' | 'warning' | 'error' | 'unknown' = hasActiveJobs ? 'ok' : 'unknown';
        const statusMessage = hasActiveJobs
          ? 'Agent has active jobs (assumed online)'
          : 'Agent status not available from API (no active jobs detected)';

        items.push({
          name: idaEntity.appName || `Agent ${idaEntity.applicationId}`,
          item_id: itemId,
          status: status,
          data: statusMessage
        });
      }
    }

    return items;
  }
}

