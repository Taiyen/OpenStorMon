/**
 * IBM TS4300 Device Topology Page
 *
 * Returns TopologyRequestBox for tape topology visualization.
 * Actual topology building happens in Topology.ts 'tape-topology-v2' method.
 */

import { Box, Tab } from '@xormon/common/pageResponse.dto';
import { Request } from 'express';

import { TapeLibrarySectionPage } from '@xormon/service/menu/menu/tapelibrary/base/TapeLibrarySectionPage';
import { TapeLibraryMenuType } from '@xormon/service/menu/menu/tapelibrary/constants/types';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { Topology } from '../../../Topology';

/**
 * IBM TS4300 Device Topology Page
 * Uses Topology.getTopologyRequestTab() to automatically load topology options from metadata
 */
export class Ibmts4300DevicetopologyPage extends TapeLibrarySectionPage {
  public readonly hwType = HwTypeKey.IBMTS4300;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, TapeLibraryMenuType.TOPOLOGY, group_id);
  }

  protected getHwType(): string {
    return this.hwType;
  }

  protected async getPageTitle(): Promise<string> {
    return `IBM TS4300 Device Topology - ${this.itemId}`;
  }

  /**
   * Get content using unified topology metadata
   */
  async getContent(): Promise<Tab<Box>[]> {
    // Use Topology.getTopologyRequestTab() to load topologies from metadata
    const topologyTab = await Topology.getTopologyRequestTab(
      this.hwType,
      undefined,
      this.itemId,
      'Topology'
    );

    return [topologyTab];
  }
}
