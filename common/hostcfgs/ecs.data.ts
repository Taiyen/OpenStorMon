import { ArrayItemType, Required, Unrequired } from "@resolve/hostcfg.metadata";
import { BaseDeviceProps, OldDeviceProps } from "./deviceProps";

export class Vdc {
    @Required
    alias: string = undefined;
    @Required
    node1: string = undefined;
    @Unrequired
    node2: string = undefined;
    @Required
    username: string = undefined;
    @Required
    password: string = undefined;
}

export class OldVdc {
    alias: string;
    host1: string;
    host2: string;
    username: string;
    password: string;

    public static portVdc(oldVdc: OldVdc): Vdc {
        return {
            password: oldVdc.password,
            username: oldVdc.username,
            alias: oldVdc.alias,
            node1: oldVdc.host1,
            node2: oldVdc.host2
        }
    }
}

export class EcsProps extends BaseDeviceProps {
    @Required
    @ArrayItemType(Vdc)
    vdc: Vdc[] = [];
}

export class EcsPropsOld extends OldDeviceProps {
    vdc: OldVdc[];
}