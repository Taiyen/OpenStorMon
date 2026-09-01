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
 * IBM TS4500 Device Totals Page
 * Displays throughput and activity metrics for tape library device
 * Shows read/write data rates, compression metrics, and mount/import/export counts
 */
export class Ibmts4500DevicetotalsPage extends TapeLibrarySectionPage {
  hwType: string;
  protected repository: TapeLibraryRepository;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, TapeLibraryMenuType.TOTALS, group_id);
    this.hwType = HwTypeKey.IBMTS4500;
    this.repository = new TapeLibraryRepository(this.objectItemsRepository);
  }

  /**
   * Get page title with device information
   * @returns Promise with page title
   */
  protected async getPageTitle(): Promise<string> {
    try {
      const libraryInfo = await this.repository.getLibraryInfo(this.itemId);
      return `IBM TS4500 Device Totals - ${libraryInfo.libraryName || this.itemId}`;
    } catch (error) {
      return `IBM TS4500 Device Totals - ${this.itemId}`;
    }
  }

  /**
   * Get content with totals graphs for device
   * @returns Promise with tabs containing totals graphs
   */
  protected async getContent(): Promise<Tab<Box>[]> {
    try {
      const deviceIds = [this.itemId];

      // Create TabFactory for device subsystem with single item
      const tabFactory = new TabFactory(
        ClassKey.TAPE,
        HwTypeKey.IBMTS4500,
        'device',
        deviceIds
      );

      // Write tab - throughput data with 1h interval
      tabFactory.addTabWithInterval("Write",
        { metric: "write_max", color: Color.metric.primary, default: MPDefault.LINE },
        60,
        "Write", undefined, false
      );

      // Read tab - throughput data with 1h interval
      tabFactory.addTabWithInterval("Read",
        { metric: "read_max", color: Color.metric.primary, default: MPDefault.LINE },
        60, // Use 1h data
        "Read", undefined, false
      );

      // Data Rate tab - combined read + write throughput with 1h interval
      tabFactory.addTabWithInterval("Data",
        { metric: "data_rate_max", color: Color.metric.primary, default: MPDefault.LINE },
        60,
        "Data", undefined, false
      );

      // Compressed Write tab - throughput data with 1h interval
      tabFactory.addTabWithInterval("Compressed Write",
        { metric: "compressed_data_write_max", color: Color.metric.primary, default: MPDefault.LINE },
        60,
        "Compressed Write", undefined, false
      );

      // Compression Ratio tab - ratio metric with 1h interval
      tabFactory.addTabWithInterval("Compression Ratio",
        { metric: "compression_ratio_max", color: Color.metric.primary, default: MPDefault.LINE },
        60,
        "Compression Ratio", undefined, false
      );

      // Mounts tab - count metric with 1h interval
      tabFactory.addTabWithInterval("Mounts",
        { metric: "mounts_max", color: Color.metric.primary, default: MPDefault.LINE },
        60,
        "Mounts", undefined, false
      );

      // Imports tab - count metric with 1h interval
      tabFactory.addTabWithInterval("Imports",
        { metric: "imports_max", color: Color.metric.primary, default: MPDefault.LINE },
        60,
        "Imports", undefined, false
      );

      // Exports tab - count metric with 1h interval
      tabFactory.addTabWithInterval("Exports",
        { metric: "exports_max", color: Color.metric.primary, default: MPDefault.LINE },
        60,
        "Exports", undefined, false
      );

      // Drive Totals tab
      tabFactory.addTab("Drive Totals",
        [
          { metric: "drives_total", color: Color.metric.data.capacity.total, default: MPDefault.LINE },
          { metric: "drives_with_cartridge", color: Color.metric.data.capacity.used, default: MPDefault.LINE }
        ],
        "Drive Totals", undefined, false
      )

      return tabFactory.getTabs();

    } catch (error) {
      return [];
    }
  }
}
