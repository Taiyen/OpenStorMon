import { TapeLibrarySectionPage } from '../../../tapelibrary/base/TapeLibrarySectionPage';
import { TapeLibraryMenuType } from '../../../tapelibrary/constants/types';
import { TapeLibraryRepository } from '../../../tapelibrary/repositories/TapeLibraryRepository';
import { Request } from 'express';
import { Tab, Box } from '@dto/pageResponse.dto';
import { HwTypeKey } from '@const/hwTypeKey.constants';
import { ClassKey } from '@const/class.constants';
import { TabFactory, MPDefault } from '../../../TabFactory';
import { Color } from '@const/color.constants';

/**
 * Quantum Scalar Drive Totals Page
 * Displays throughput and activity metrics for drives
 * Shows read/write data rates, compression metrics, mounts and cleaning operations
 */
export class QuantumScalarDrivestotalsPage extends TapeLibrarySectionPage {
  hwType: string;
  protected repository: TapeLibraryRepository;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, TapeLibraryMenuType.TOTALS, group_id);
    this.hwType = HwTypeKey.QUANTUMSCALAR;
    this.repository = new TapeLibraryRepository(this.objectItemsRepository);
  }

  /**
   * Get page title with drive information
   * @returns Promise with page title
   */
  protected async getPageTitle(): Promise<string> {
    try {
      const driveInfo = await this.repository.getItemInfo(this.itemId);
      return `Quantum Scalar Drive Totals - ${driveInfo?.label || this.itemId}`;
    } catch (error) {
      return `Quantum Scalar Drive Totals - ${this.itemId}`;
    }
  }

  /**
   * Get content with totals graphs for drives
   * @returns Promise with tabs containing totals graphs
   */
  protected async getContent(): Promise<Tab<Box>[]> {
    try {
      // const deviceInfo = await this.repository.getDeviceInfo(this.itemId);
      // if (!deviceInfo?.device_id) {
      //   //console.warn(`[Ibmts4500DrivestotalsPage.getContent] No device info found for ${this.itemId}`);
      //   return null;
      // }
      // //console.log(`[Ibmts4500DrivestotalsPage.getContent] deviceInfo: ${JSON.stringify(deviceInfo)}`);

      // const deviceId = deviceInfo.device_id;
      const driveIds = await this.repository.getItemIdsBySubsystem(this.itemId, 'drive', this.hwType);

      // Create TabFactory for drive subsystem with single item
      const tabFactory = new TabFactory(
        ClassKey.TAPE,
        HwTypeKey.QUANTUMSCALAR,
        'drive',
        driveIds
      );

      // Write tab - throughput data with 1h interval
      tabFactory.addTabWithInterval("Write",
        { metric: "write_max", color: Color.metric.primary, default: MPDefault.LINE },
        60,
        { label: "Write", setAggregated: true }
      );

      // Read tab - throughput data with 1h interval
      tabFactory.addTabWithInterval("Read",
        { metric: "read_max", color: Color.metric.primary, default: MPDefault.LINE },
        60,
        { label: "Read", setAggregated: true }
      );

      // Data Rate tab - combined read + write throughput with 1h interval
      tabFactory.addTabWithInterval("Data",
        { metric: "data_rate_max", color: Color.metric.primary, default: MPDefault.LINE },
        60,
        { label: "Data", setAggregated: true }
      );

      // Mounts tab - count metric with 1h interval
      tabFactory.addTabWithInterval("Mounts",
        { metric: "mounts_max", color: Color.metric.primary, default: MPDefault.LINE },
        60,
        { label: "Mounts", setAggregated: true }
      );

      //  // Create separate TabFactory for logicallibrary subsystem
      // const logicalLibraryTabFactory = new TabFactory(
      //   ClassKey.TAPE,
      //   HwTypeKey.QUANTUMSCALAR,
      //   'logicallibrary',
      //   [this.itemId] // Use current itemId for logicallibrary data
      // );

      // logicalLibraryTabFactory.addTab("Drive Totals",
      //   [
      //     { metric: "drives_total", color: Color.palette.black, default: MPDefault.LINE },
      //     { metric: "drives_with_cartridge", color: Color.palette.redDark, default: MPDefault.LINE }
      //   ],
      //   "Drive Totals", undefined, false
      // );

      // Merge tabs from both factories
      const mainTabs = tabFactory.getTabs();
      //const logicalLibraryTabs = logicalLibraryTabFactory.getTabs();
      return [...mainTabs];

    } catch (error) {
      return [];
    }
  }
}
