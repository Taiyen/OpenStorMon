/**
 * QuantumScalar RAS Ticket Handler
 * Processes RAS (Reliability, Availability, Serviceability) ticket management
 * Based on Figure 183: RASTicketList and Figure 184: RASTicket schemas
 * Uses /aml/system/ras/tickets endpoint data
 *
 * NOTE: RAS tickets are the primary notification system in Quantum Scalar
 */

import {
  BaseComponentHandler,
  TapeLibraryData,
  TapeComponentType,
  TapeArchitectureItem
} from '../../../tape-core';
import { generateQuantumScalarItemId } from '../../utils/QuantumScalarUtils';
import { HealthStatusItem } from '../../../tape-core/base/ComponentHandler';
import { ParentManager } from './QuantumScalarRobotHandler';

/**
 * Handler for QuantumScalar RAS tickets
 */
export class QuantumScalarRasTicketHandler extends BaseComponentHandler {
  public readonly componentType: TapeComponentType = 'ras_tickets';
  private additionalData: any = {};
  private parentManager?: ParentManager;

  constructor(additionalData?: any) {
    super();
    this.additionalData = additionalData || {};
  }

  /**
   * Set additional data for handler
   */
  public setAdditionalData(additionalData: any): void {
    this.additionalData = additionalData;
  }

  public setParentManager(parentManager: ParentManager): void {
    this.parentManager = parentManager;
  }

  /**
   * Validate RAS ticket data from /aml/system/ras/tickets endpoint
   */
  public validateData(data: TapeLibraryData): boolean {
    return super.validateData(data) &&
      this.additionalData.systemRasTickets &&
      Array.isArray(this.additionalData.systemRasTickets);
  }

  /**
   * Process RAS ticket configuration based on Figure 183/184 schemas
   */
  public processComponent(data: TapeLibraryData, hostcfgId: string, timestamp: number): Record<string, any> {
    const result: Record<string, any> = {};

    if (!this.validateData(data)) {
      return result;
    }

    // Use systemRasTickets from /aml/system/ras/tickets endpoint
    const rasTickets = this.additionalData.systemRasTickets || [];

    rasTickets.forEach(rasTicket => {
      const rasTicketId = generateQuantumScalarItemId(hostcfgId, 'ras_ticket', rasTicket.ticketId);

      result[rasTicketId] = {
        timestamp,
        type: 'ras_ticket',

        // Basic identification from Figure 183/184 (from overview)
        ticketId: rasTicket.ticketId,
        description: rasTicket.description,
        opened: rasTicket.opened,
        closed: rasTicket.closed,
        eventCode: rasTicket.eventCode,
        serialNumber: rasTicket.serialNumber,
        state: this.mapRasTicketState(rasTicket.state),

        // Quantum Scalar specific RAS ticket information (from quantumScalar)
        internalTicketId: rasTicket.ticketId, // internal ticket identifier
        ticketDescription: rasTicket.description, // ticket description
        groupStatus: rasTicket.groupStatus || {},
        duplicates: rasTicket.duplicates || 0,
        lastUpdate: rasTicket.lastUpdate,
        powerOnHours: rasTicket.powerOnHours,
        moveCount: rasTicket.moveCount,
        temperature: rasTicket.temperature,
        humidity: rasTicket.humidity,
        repairLink: rasTicket.repairLink,
        serviceUser: rasTicket.serviceUser === 'true',

        // Available operations according to API
        operations: this.getRasTicketOperations(),

        // Ticket lifecycle (from lifecycle)
        lifecycle_opened: rasTicket.opened, // prefixed to avoid duplicate
        lifecycle_closed: rasTicket.closed, // prefixed to avoid duplicate
        lifecycle_lastUpdate: rasTicket.lastUpdate, // prefixed to avoid duplicate
        lifecycle_state: this.mapRasTicketState(rasTicket.state), // prefixed to avoid duplicate
        lifecycle_duration: rasTicket.closed !== '1970-01-01 00:00:00 +0000' && rasTicket.closed ?
          new Date(rasTicket.closed).getTime() - new Date(rasTicket.opened).getTime() :
          Date.now() - new Date(rasTicket.opened).getTime(),

        // Customer-focused summary (from summary)
        summary_ticketId: rasTicket.ticketId, // prefixed to avoid duplicate
        summary_state: this.mapRasTicketState(rasTicket.state), // prefixed to avoid duplicate
        isOpen: rasTicket.state === '4', // State 4 = Opened
        severity: this.mapGroupStatusSeverity(rasTicket.groupStatus),
        component: rasTicket.serialNumber,
        summary_message: this.generateRealisticMessage(rasTicket),
      };
    });

    return result;
  }

  /**
   * Get architecture items for RAS tickets
   */
  public getArchitectureItems(
    data: TapeLibraryData,
    hostcfgId: string,
    hwType: string
  ): TapeArchitectureItem[] {
    const items: TapeArchitectureItem[] = [];

    if (!this.validateData(data)) {
      return items;
    }

    // Use systemRasTickets from /aml/system/ras/tickets endpoint
    const rasTickets = this.additionalData.systemRasTickets || [];

    rasTickets.forEach(rasTicket => {
      const rasTicketId = generateQuantumScalarItemId(hostcfgId, 'ras_ticket', rasTicket.ticketId);
      const state = this.mapRasTicketState(rasTicket.state);
      const severity = this.mapGroupStatusSeverity(rasTicket.groupStatus);
      const label = `RAS Ticket #${rasTicket.ticketId} (${state}) - ${severity}`;
      // Use centralized parent management if available, fallback to Events & RAS structure
      const parents = this.parentManager
        ? this.parentManager.getComponentParents('ras_ticket', hostcfgId, rasTicket)
        : [hostcfgId, `library_${hostcfgId}_id`, `events_ras_${hostcfgId}_id`]; // Fallback

      items.push(this.createArchitectureItem(
        hostcfgId,
        hwType,
        rasTicketId,
        label,
        parents,
        'ras_ticket'
      ));
    });

    return items;
  }

  /**
   * Generate performance metrics for RAS tickets
   * Only basic operational status, no advanced analytics
   */
  public generatePerformance(data: TapeLibraryData, hostcfgId: string, timestamp: string): Record<string, any> {
    // Performance metrics generation disabled - returning empty object
    return {};
  }

  public generateHealthStatus(data: TapeLibraryData, hostcfgId: string): HealthStatusItem[] {
    return []; // RAS Tickets don't have health status in original QuantumScalar collector
  }

  /**
   * Map RAS ticket state according to Figure 184
   * States: 4(Opened), 16(Closed), 32(Verified), 64(Suspended)
   */
  private mapRasTicketState(state: any): string {
    const stateValue = parseInt(state);
    switch (stateValue) {
      case 4: return 'Opened';
      case 16: return 'Closed';
      case 32: return 'Verified';
      case 64: return 'Suspended';
      default: return 'Unknown';
    }
  }

  /**
   * Map group status severity according to Figure 183/184
   * Status values: 4(Failed), 8(Degraded), 16(Warning), 32(Attention), 64(Informational)
   */
  private mapGroupStatusSeverity(groupStatus: any): string {
    if (!groupStatus || !groupStatus.status) return 'Unknown';

    const status = parseInt(groupStatus.status);
    switch (status) {
      case 4: return 'Critical'; // Failed
      case 8: return 'Major';    // Degraded
      case 16: return 'Warning'; // Warning
      case 32: return 'Minor';   // Attention
      case 64: return 'Info';    // Informational
      default: return 'Unknown';
    }
  }

  /**
   * Get available RAS ticket operations according to API
   */
  private getRasTicketOperations(): Record<string, boolean> {
    return {
      acknowledge: true,              // POST /aml/system/notifications/tickets/{id}/acknowledge
      close: true,                    // POST /aml/system/notifications/tickets/{id}/close
      reopen: true,                   // POST /aml/system/notifications/tickets/{id}/reopen
      update: true,                   // PUT /aml/system/notifications/tickets/{id}
      emailConfiguration: true,       // PUT /aml/system/notifications/email
      severityFilter: true,           // GET/PUT /aml/system/notifications/severity
    };
  }

  /**
   * Generate realistic RAS ticket message based on Figure 183/184 schema
   */
  protected generateRealisticMessage(rasTicket: any): string {
    const state = this.mapRasTicketState(rasTicket.state);
    const severity = this.mapGroupStatusSeverity(rasTicket.groupStatus);

    if (rasTicket.state === '16') {      // Closed
      return `RAS Ticket #${rasTicket.ticketId} (${severity}) is closed - ${rasTicket.description}`;
    }
    if (rasTicket.state === '32') {      // Verified
      return `RAS Ticket #${rasTicket.ticketId} (${severity}) is verified - ${rasTicket.description}`;
    }
    if (rasTicket.state === '64') {      // Suspended
      return `RAS Ticket #${rasTicket.ticketId} (${severity}) is suspended - ${rasTicket.description}`;
    }
    if (rasTicket.state === '4') {       // Opened
      return `RAS Ticket #${rasTicket.ticketId} (${severity}) is open - ${rasTicket.description}`;
    }
    return `RAS Ticket #${rasTicket.ticketId} (${severity}) state: ${state} - ${rasTicket.description}`;
  }


}