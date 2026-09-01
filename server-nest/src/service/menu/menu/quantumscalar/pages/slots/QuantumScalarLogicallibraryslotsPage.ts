import { AbstractTapeLibraryPage } from '../../../tapelibrary/base/AbstractTapeLibraryPage';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { Tab, Box, SummaryBox, TextBox, Page } from '@xormon/common/pageResponse.dto';
import { TapeLibraryRepository } from '../../../tapelibrary/repositories/TapeLibraryRepository';
import { Request } from 'express';

export class QuantumScalarLogicallibraryslotsPage extends AbstractTapeLibraryPage {
  protected repository: TapeLibraryRepository;

  constructor(itemId: string, request: Request, groupId?: string) {
    super(HwTypeKey.QUANTUMSCALAR, itemId, request, groupId);
    this.repository = new TapeLibraryRepository(this.objectItemsRepository);
  }

  async getPage(): Promise<Page> {
    //console.log(`[QuantumScalarLogicallibraryslotsPage] Getting page for itemId: ${this.itemId}`);

    try {
      const slots = await this.getSlotsInfo();
      const logicalLibrary = await this.getLogicalLibraryInfo();

      const tabs: Tab<Box>[] = [
        {
          title: 'Logical Library Slots',
          content: [
            {
              type: 'SummaryBox',
              sections: [
                {
                  section: 'Logical Library Information',
                  data: [
                    { label: 'Logical Library Name', value: [logicalLibrary.libraryName] },
                    { label: 'Logical Library ID', value: [logicalLibrary.libraryId] },
                    { label: 'Parent Library', value: [logicalLibrary.parentLibrary] }
                  ]
                },
                {
                  section: 'Slots Summary',
                  data: [
                    { label: 'Total Slots', value: [slots.totalSlots] },
                    { label: 'Assigned Slots', value: [slots.assignedSlots] },
                    { label: 'Available Slots', value: [slots.availableSlots] },
                    { label: 'Utilization %', value: [`${slots.utilizationPercent}%`] }
                  ]
                },
                {
                  section: 'Slot Types',
                  data: [
                    { label: 'Storage Slots', value: [slots.storageSlots] },
                    { label: 'IE Slots', value: [slots.ieSlots] },
                    { label: 'Cleaning Slots', value: [slots.cleaningSlots] }
                  ]
                }
              ],
              content: []
            } as SummaryBox
          ]
        }
      ];

      return {
        title: 'Quantum Scalar Logical Library Slots',
        tabs: tabs
      };
    } catch (error) {
      console.error(`[QuantumScalarLogicallibraryslotsPage] Error getting page:`, error);
      throw error;
    }
  }

  async getContent(): Promise<Tab<Box>[]> {
    const page = await this.getPage();
    return page.tabs;
  }

  async getPageTitle(): Promise<string> {
    return 'Quantum Scalar Logical Library Slots';
  }

  private async getSlotsInfo(): Promise<any> {
    try {
      const components = await this.repository.getFrameComponents(this.itemId, 'slot');
      const config = await this.repository.getConfiguration(this.itemId, this.hwType);
      const configData = Array.isArray(config) ? config[0] || {} : config;

      const totalSlots = components.length;
      const storageSlots = configData?.capacity?.storageSlotCount || 0;
      const ieSlots = configData?.capacity?.ieSlotCount || 0;
      const cleaningSlots = configData?.capacity?.cleaningSlotCount || 0;
      const assignedSlots = configData?.capacity?.assignedStorageSlotCount || 0;
      const availableSlots = totalSlots - assignedSlots;
      const utilizationPercent = totalSlots > 0 ? Math.round((assignedSlots / totalSlots) * 100) : 0;

      return {
        totalSlots,
        storageSlots,
        ieSlots,
        cleaningSlots,
        assignedSlots,
        availableSlots,
        utilizationPercent
      };
    } catch (error) {
      console.error(`[QuantumScalarLogicallibraryslotsPage] Error getting slots info:`, error);
      return {
        totalSlots: 0,
        storageSlots: 0,
        ieSlots: 0,
        cleaningSlots: 0,
        assignedSlots: 0,
        availableSlots: 0,
        utilizationPercent: 0
      };
    }
  }

  private async getLogicalLibraryInfo(): Promise<any> {
    try {
      const logicalLibraries = await this.repository.getLogicalLibraries(this.itemId);
      const logicalLibrary = logicalLibraries.find(ll => ll.logicalLibraryId === this.itemId);

      return {
        libraryName: logicalLibrary?.logicalLibraryName || 'N/A',
        libraryId: logicalLibrary?.logicalLibraryId || 'N/A',
        parentLibrary: logicalLibrary?.parentLibraryId || 'N/A'
      };
    } catch (error) {
      console.error(`[QuantumScalarLogicallibraryslotsPage] Error getting logical library info:`, error);
      return {
        libraryName: 'N/A',
        libraryId: 'N/A',
        parentLibrary: 'N/A'
      };
    }
  }
}