import { TapeLibraryEventsPage } from '../../../tapelibrary/pages/events/TapeLibraryEventsPage';
import { Request } from 'express';
import { HwTypeKey } from '@const/hwTypeKey.constants';
import { TS4500EventsDataLoader } from '../../data-loaders/TS4500EventsDataLoader';
import { TapeSubsystemConfigurationHelper } from '../../../tapelibrary/helpers/TapeSubsystemConfigurationHelper';
import { Table } from '@menu/menu/Table';
import { Box, Tab, TextBox } from '@dto/pageResponse.dto';
import { BOX_TYPE, TEXT_STYLE_CLASS } from '@const/pageResponse.constants';

/**
 * IBM TS4500 Events All Page
 */
export class Ibmts4500EventsallPage extends TapeLibraryEventsPage {
  public readonly hwType: string = HwTypeKey.IBMTS4500;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, group_id);
  }

  protected async loadProcessedEventsData(): Promise<any[]> {
    const deviceInfo = await this.repository.getDeviceInfo(this.itemId);
    const deviceId = deviceInfo?.device_id || this.itemId;
    const loader = new TS4500EventsDataLoader(this.repository);
    return loader.loadAllByDevice(deviceId);
  }

  protected addEventsTableHeaders(table: Table): void {
    const view = TapeSubsystemConfigurationHelper.getView(this.hwType, 'event', 'details');
    const columns = view
      ? TapeSubsystemConfigurationHelper.getColumnsByKeys(this.hwType, 'event', view.keys)
      : [];
    if (columns.length) {
      TapeSubsystemConfigurationHelper.addHeaders(table, columns);
    } else {
      super.addEventsTableHeaders(table);
    }
  }

  protected addEventTableRow(table: Table, event: any): void {
    const view = TapeSubsystemConfigurationHelper.getView(this.hwType, 'event', 'details');
    const columns = view
      ? TapeSubsystemConfigurationHelper.getColumnsByKeys(this.hwType, 'event', view.keys)
      : [];
    if (columns.length) {
      table.addRow(TapeSubsystemConfigurationHelper.buildRow(event, columns));
      return;
    }
    super.addEventTableRow(table, event);
  }
}