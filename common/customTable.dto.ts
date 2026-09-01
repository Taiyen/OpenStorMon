
import { BasicResponseDTO } from "./basicResponse.dto";
import { CustomTableDataElement } from "./elements/reportItem.elements";

export class CustomTableContentResponseDTO extends BasicResponseDTO {
  data: {
    table_contents: any;
  }
}

export class CustomTablePublicDefinitionDTO {
  tablename: string;
  properties: string[];
}

export class CustomTablePublicDefinitionResponseDTO extends BasicResponseDTO {
  data: CustomTablePublicDefinitionDTO[];
}

export class CustomTableDataRequestDTO {
  item_ids: string[];
  table_definition: CustomTableDataElement;
}