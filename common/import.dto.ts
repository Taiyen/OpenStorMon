import { BasicResponseDTO } from "./basicResponse.dto";
import { HostCfgDTO } from "./hostCfgResponse.dto";

export class ImportAuth {
    url: string;
    type: string;
    username: string;
    password: string;
    passphrase: string;
    fileName: string;
}

export class LparStorImportAuth {
    lparAuth?: ImportAuth;
    storAuth?: ImportAuth;
}


export class ImportResult {
    unsupportedDevices?: HostCfgDTO[];
    alreadyExistingConfiguration?: HostCfgDTO[];
    insertedDevices?: HostCfgDTO[];
}

export class ImportResultRespnse extends BasicResponseDTO{
    data?: ImportResult;
}