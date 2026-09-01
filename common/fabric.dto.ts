import { BasicResponseDTO } from './basicResponse.dto';

export class SaveFabric {
  label: string;
}

export class Fabric extends SaveFabric {
  fabric_id: string;
}

export class FabricResponseDTO extends BasicResponseDTO {
  data: Fabric;
}

export class FabricsResponseDTO extends BasicResponseDTO {
  data: Fabric[];
}
