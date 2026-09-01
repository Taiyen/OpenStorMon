/**
 * IBM TS3500 Device Topology Page
 *
 * Returns TopologyRequestBox for tape topology visualization.
 * Actual topology building happens in Topology.ts 'tape-topology-v2' method.
 */

import { Box, Tab, TopologyRequestBox, TopologyRequestItem } from '@xormon/common/pageResponse.dto';
import { Request } from 'express';

import { TapeLibrarySectionPage } from '@xormon/service/menu/menu/tapelibrary/base/TapeLibrarySectionPage';
import { TapeLibraryMenuType } from '@xormon/service/menu/menu/tapelibrary/constants/types';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';

/**
 * IBM TS3500 Device Topology Page
 * Returns TopologyRequestBox which triggers topology building via API
 */
export class Ibmts3500DevicetopologyPage extends TapeLibrarySectionPage {
  public readonly hwType = HwTypeKey.IBMTS3500;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, TapeLibraryMenuType.TOPOLOGY, group_id);
  }

  protected getHwType(): string {
    return this.hwType;
  }

  protected async getPageTitle(): Promise<string> {
    return `IBM TS3500 Device Topology - ${this.itemId}`;
  }

  /**
   * Override getContent to return TopologyRequestBox (correct flow)
   */
  async getContent(): Promise<Tab<Box>[]> {
    const tabs: Tab<Box>[] = [];

    // Create multiple topology options for IBM TS4500
    const topologies: TopologyRequestItem[] = [
      {
        label: "Drives - Ports",  // Original Drives <-> Ports topology
        type: "tape-topology-v2",
        item_id: this.itemId,
        hw_type: this.hwType
      },
      {
        label: "SAN - Tape",      // SAN/Port -> Tape/Port topology
        type: "switch-tape",
        item_id: this.itemId,
        hw_type: this.hwType
      }
    ];

    const topologyBox = new TopologyRequestBox();
    topologyBox.topologies = topologies;

    tabs.push({
      title: 'Topology',
      content: [topologyBox]
    });

    return tabs;
  }
}
