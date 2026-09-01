import { AbstractTapeLibraryPage } from '../../../tapelibrary/base/AbstractTapeLibraryPage';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { Tab, Box, SummaryBox, TextBox, Page } from '@xormon/common/pageResponse.dto';
import { TapeLibraryRepository } from '../../../tapelibrary/repositories/TapeLibraryRepository';
import { Request } from 'express';

export class QuantumScalarRoboticaccessorsconfigurationPage extends AbstractTapeLibraryPage {
  protected repository: TapeLibraryRepository;

  constructor(itemId: string, request: Request, groupId?: string) {
    super(HwTypeKey.QUANTUMSCALAR, itemId, request, groupId);
    this.repository = new TapeLibraryRepository(this.objectItemsRepository);
  }

  async getPage(): Promise<Page> {
    // console.log(`[QuantumScalarRoboticaccessorsconfigurationPage] Getting page for itemId: ${this.itemId}`);

    try {
      const accessors = await this.getAccessorsInfo();

      const tabs: Tab<Box>[] = [
        {
          title: 'Robotic Accessors Configuration',
          content: [
            {
              type: 'SummaryBox',
              sections: [
                {
                  section: 'Accessors Summary',
                  data: [
                    { label: 'Total Accessors', value: [accessors.totalAccessors] },
                    { label: 'Online Accessors', value: [accessors.onlineAccessors] },
                    { label: 'Offline Accessors', value: [accessors.offlineAccessors] },
                    { label: 'Error Accessors', value: [accessors.errorAccessors] }
                  ]
                },
                {
                  section: 'Performance Statistics',
                  data: [
                    { label: 'Average Moves per Hour', value: [accessors.averageMovesPerHour] },
                    { label: 'Total Moves Today', value: [accessors.totalMovesToday] },
                    { label: 'Success Rate', value: [`${accessors.successRate}%`] }
                  ]
                }
              ],
              content: []
            } as SummaryBox
          ]
        }
      ];

      return {
        title: 'Quantum Scalar Robotic Accessors Configuration',
        tabs: tabs
      };
    } catch (error) {
      // console.error(`[QuantumScalarRoboticaccessorsconfigurationPage] Error getting page:`, error);
      throw error;
    }
  }

  async getContent(): Promise<Tab<Box>[]> {
    const page = await this.getPage();
    return page.tabs;
  }

  async getPageTitle(): Promise<string> {
    return 'Quantum Scalar Robotic Accessors Configuration';
  }

  private async getAccessorsInfo(): Promise<any> {
    try {
      const components = await this.repository.getFrameComponents(this.itemId, 'roboticAccessor');

      const totalAccessors = components.length;
      const onlineAccessors = components.filter(c => c.status === 'healthy').length;
      const offlineAccessors = components.filter(c => c.status === 'unknown').length;
      const errorAccessors = components.filter(c => c.status === 'critical').length;

      // Placeholder performance data
      const averageMovesPerHour = totalAccessors > 0 ? Math.round(100 / totalAccessors) : 0;
      const totalMovesToday = totalAccessors * 24 * averageMovesPerHour;
      const successRate = totalAccessors > 0 ? 95 : 0; // Placeholder

      return {
        totalAccessors,
        onlineAccessors,
        offlineAccessors,
        errorAccessors,
        averageMovesPerHour,
        totalMovesToday,
        successRate
      };
    } catch (error) {
      // console.error(`[QuantumScalarRoboticaccessorsconfigurationPage] Error getting accessors info:`, error);
      return {
        totalAccessors: 0,
        onlineAccessors: 0,
        offlineAccessors: 0,
        errorAccessors: 0,
        averageMovesPerHour: 0,
        totalMovesToday: 0,
        successRate: 0
      };
    }
  }
}