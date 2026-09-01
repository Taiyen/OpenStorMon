import { TapeLibrarySectionPage } from '../../../tapelibrary/base/TapeLibrarySectionPage';
import { TapeLibraryMenuType } from '../../../tapelibrary/constants/types';
import { TapeLibraryRepository } from '../../../tapelibrary/repositories/TapeLibraryRepository';
import { Request } from 'express';
import { Tab, Box } from '@xormon/common/pageResponse.dto';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { ClassKey } from '@xormon/common/constants/class.constants';
import { TabFactory, MPDefault } from '../../../TabFactory';
import { Color } from '@const/color.constants';

/**
 * Quantum Scalar Device Totals Page
 * Displays drive write mounts metrics for Quantum Scalar tape library device
 */
export class QuantumScalarDevicetotalsPage extends TapeLibrarySectionPage {
  hwType: string;
  protected repository: TapeLibraryRepository;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, TapeLibraryMenuType.TOTALS, group_id);
    this.hwType = HwTypeKey.QUANTUMSCALAR;
    this.repository = new TapeLibraryRepository(this.objectItemsRepository);
  }

  /**
   * Get page title with device information
   * @returns Promise with page title
   */
  protected async getPageTitle(): Promise<string> {
    try {
      const libraryInfo = await this.repository.getLibraryInfo(this.itemId);
      return `Quantum Scalar Device Totals - ${libraryInfo.libraryName || this.itemId}`;
    } catch (error) {
      return `Quantum Scalar Device Totals - ${this.itemId}`;
    }
  }

  /**
   * Get content with totals graphs for device - drive write mounts only
   * @returns Promise with tabs containing totals graphs
   */
  protected async getContent(): Promise<Tab<Box>[]> {
    try {
      const deviceIds = [this.itemId];

      // Create TabFactory for device subsystem with single item
      const tabFactory = new TabFactory(
        ClassKey.TAPE,
        HwTypeKey.QUANTUMSCALAR,
        'device',
        deviceIds
      );

      // Write tab - throughput data with 1h interval
      tabFactory.addTabWithInterval("Write",
        { metric: "write_max", color: Color.metric.primary, default: MPDefault.LINE },
        60,
        "Write", undefined, false
      );

      tabFactory.addTabWithInterval("Read",
        { metric: "read_max", color: Color.metric.primary, default: MPDefault.LINE },
        60,
        "Read", undefined, false
      );

      // Mounts tab - count metric with 1h interval
      tabFactory.addTabWithInterval("Mounts",
        { metric: "mounts_max", color: Color.metric.primary, default: MPDefault.LINE },
        60,
        "Mounts", undefined, false
      );

      return tabFactory.getTabs();

    } catch (error) {
      return [];
    }
  }
}
