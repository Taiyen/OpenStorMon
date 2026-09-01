import { BasicResponseDTO } from './basicResponse.dto';

export class VendorModelDTO {
  model_key: string;
  vendor_key: string;
  class: string;
  label: string;
  help_url?: string;
  hw_type?: string;
}

export class VendorDTO {
  vendor_key: string;
  vendor_label: string;
}

export class VendorWithModelsDTO {
  vendor_key: string;
  vendor_label: string;
  models?: VendorModelDTO[];
}

export class VendorsResponseDTO extends BasicResponseDTO {
  data: VendorDTO[];
}

export class VendorsWithModelsResponseDTO extends BasicResponseDTO {
  data: VendorWithModelsDTO[];
}

export class VendorModelsResponseDTO extends BasicResponseDTO {
  data: VendorModelDTO[];
}
