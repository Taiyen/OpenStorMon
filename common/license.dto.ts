import { ILicenseTechnology } from "./backendResponse.dto";
import { BasicResponseDTO } from "./basicResponse.dto";

export class License {
    expirationDate: string;
    technologies: ILicenseTechnology[];
}

export class LicenseResponseDTO extends BasicResponseDTO {
    data: License;
}