import { ArrayItemType, Description, EnumType, Required, Unrequired } from "@resolve/hostcfg.metadata";
import { AbstractDBDescription, AbstractDBProps, AbstractOldDBProps, IHostcfgDataDescription } from "./deviceProps";
import { DataGuardOld, HostService } from "./hostcfgData.types";

enum DbType {
  Standalone = 'Standalone', RAC = 'RAC Standalone', Multitenant = 'Multitenant', RACMultitenant = 'RAC Multitenant'
}

export class OracledbProps implements Omit<AbstractDBProps, "host"> {
  @Unrequired
  vendor: string = undefined;
  @Required
  device: string = undefined;
  @Unrequired
  created: number = Date.now();
  @Unrequired
  updated: number | null = null;
  @Unrequired
  description: string = undefined;
  @Unrequired
  managementUrl: string = undefined;
  @Required
  instance: string = undefined;
  @Required
  username: string = undefined;
  @Required
  password: string = undefined;
  @Unrequired
  use_whitelist: boolean = false;
  @Unrequired
  dbs: string[] = [''];
  @Unrequired
  @Description("ORACLE_HOME variable, path to sqlplus('/usr/lib/oracle/19.6/client64')")
  driver: string = undefined;
  @Required
  port: number = 1521;
  @Required
  @EnumType(DbType)
  type: string = undefined
  @Required
  @ArrayItemType(HostService)
  hosts: HostService[] = [new HostService()];
  @Unrequired
  @ArrayItemType(HostService)
  dataguard: HostService[] = [new HostService()];
  @Unrequired
  disabled: boolean = undefined;
  @Unrequired
  radio: string = undefined;
  @Unrequired
  main_group_id: string = undefined;
  @Unrequired
  sub_group_id: string = undefined;
  @Unrequired
  licType: string = undefined;
  @Unrequired
  sourceAddress?: string = undefined;
  @Unrequired
  hw_type: string;
}

export class OracledbPropsOld extends AbstractOldDBProps {
  instance: string;
  hosts?: string[];
  services?: string[][];
  port: number;
  type: string;
  username: string;
  password: string;
  dataguard: DataGuardOld[];
}

export const OracledbDataDescription: IHostcfgDataDescription = {
  ...AbstractDBDescription,
  driver: {
    required: true,
    type: "string",
  },
  port: {
    required: true,
    type: "number",
  },
  type: {
    required: true,
    type: "string",
    possibleValues: Object.keys(DbType).map(key => DbType[key])
  },
  hosts: {
    required: true,
    type: "format[]",
    description: "Array of hosts. Add multiple hosts only when using type RAC",
    format: {
      host: {
        required: true,
        type: "string",
      },
      service: {
        required: true,
        type: "string",
      },
      pdbs: {
        required: false,
        type: "string[]",
        description: "Array of pdb services, multitenant type only"
      }
    }
  },
  dataguard: {
    required: false,
    type: "format[]",
    description: "Array of dataguards. Add multiple hosts only when using type RAC",
    format: {
      host: {
        required: false,
        type: "string",
      },
      service: {
        required: false,
        type: "string",
      },
      pdbs: {
        required: false,
        type: "string[]",
        description: "Array of pdb services, multitenant type only"
      }
    }
  },
}