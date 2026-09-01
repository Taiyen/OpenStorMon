import { Tab, EventRequestBox, TextBox } from '@xormon/common/pageResponse.dto';
import { MetricsWrapper } from "../../metrics/MetricsWrapper";
import { ClassKey } from "@xormon/common/constants/class.constants";
import { BOX_TYPE } from "@xormon/common/constants/pageResponse.constants";
import { text } from "stream/consumers";

export class EventWrapper {
  static async generateTab(_class: ClassKey, hwType: string, subsystem: string, type: string, itemIds?: string[], tabLabel?: string): Promise<Tab> {
    const eventTables = MetricsWrapper.getEventTables(_class, hwType, subsystem);
    const eventTable = eventTables.find(table => table.type === type);
    if (!eventTable) {
      return {
        title: tabLabel || "Events",
        content: [{
          type: BOX_TYPE.TextBox,
          text: `No event table of type '${type}' found.`,
        } as TextBox],
      };
    }

    return {
      title: tabLabel || eventTable.label,
      content: [{
        type: BOX_TYPE.TextBox,
        text: `"Normal" events are not displayed.`,
      } as TextBox, {
        type: BOX_TYPE.EventRequestBox,
        item_ids: itemIds,
        event_type: type,
        columns: eventTable.columns
      } as EventRequestBox],
    };
  }
}