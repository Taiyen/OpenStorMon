import { ArrayItemType, Required } from "@resolve/hostcfg.metadata";
import { v4 as uuidv4 } from 'uuid';
import { BaseDeviceProps, IHostcfgDataDescription, SnmpStorageDeviceDescription, SnmpStorageDeviceProps } from "./deviceProps";

export class Server extends SnmpStorageDeviceProps {
  @Required
  alias: string = undefined;
  @Required
  serverId: string = uuidv4();
}

export class ExaGridProps extends BaseDeviceProps {
  @Required
  @ArrayItemType(Server)
  server: Server[] = [];
}

export const ExaGridDataDescription: IHostcfgDataDescription = {
  ...SnmpStorageDeviceDescription
}
