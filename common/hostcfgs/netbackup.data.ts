import { DefaultValue, Required, Unrequired } from "@resolve/hostcfg.metadata";
import { RestDeviceProps } from "./deviceProps";
import { PROTO } from "./hostcfgData.types";

export class NetBackupProps extends RestDeviceProps {
  @Unrequired
  @DefaultValue(PROTO.HTTPS)
  proto = PROTO.HTTPS;
  @Unrequired
  @DefaultValue(false)
  isKey = false;
  @Unrequired
  apiKey: string = undefined;
  @Required
  domainType: NetBackupDomainType = undefined;
  @Required
  domainName: string = undefined;
}

export enum NetBackupDomainType {
  vx = "Veritas private database",
  nt = "Windows workgroup",
  ldap = "Active Directory",
  unixpwd = "UNIX password file"
}