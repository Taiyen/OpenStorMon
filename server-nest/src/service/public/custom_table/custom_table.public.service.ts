import { Injectable } from "@nestjs/common";
import { ClassKey } from "@xormon/common/constants/class.constants";
import { MetricsWrapper } from "@xormon/service/metrics/MetricsWrapper";
import { CustomTableDataElement } from "@xormon/common/elements/reportItem.elements";
import { CustomTablePublicDefinitionDTO } from "@xormon/common/customTable.dto";

@Injectable()
export class CustomTablePublicService {
  getCustomTableDefinitions(_class: ClassKey, hwType: string, subsystem: string): CustomTablePublicDefinitionDTO[]{
    const definitions = MetricsWrapper.getCustomTableDefinitions(_class, hwType, subsystem);
    const result: CustomTablePublicDefinitionDTO[] = [];
    for (const [tablename, def] of Object.entries(definitions)) {
      result.push({
        tablename,
        properties: def?.properties.map((property) => Object.keys(property)[0]),
      });
    }
    return result;
  }

  async getCustomTableData(_class: ClassKey, hwType: string, subsystem: string, itemIds: string[], tableDefinition: CustomTableDataElement) {
    return MetricsWrapper.getCustomTableData(_class, hwType, subsystem, itemIds, tableDefinition);
  }
}