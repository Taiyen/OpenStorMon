import { HwTypeKey } from "@const/hwTypeKey.constants";
import { BaseDeviceProps } from "@hostcfgs/deviceProps";
import { AbstractDevice } from "./AbstractDevice";

export const deviceHwType: Partial<Record<HwTypeKey, HwTypeStatic<AbstractDevice<BaseDeviceProps>>>> = {}

export interface TypeStatic<T> {
  new(...args: unknown[]): T;
  readonly prototype: T;
}

export type HwTypeStatic<T> = TypeStatic<T> & {
  readonly HW_TYPES: HwTypeKey[];
}

/**
 * Class decorator to find component by vendor device key.
 *
 * Class must have static property HW_TYPES = [ 'hwType' ].
 */
export function DeviceRegisterDecorator<C extends AbstractDevice<BaseDeviceProps>, T extends HwTypeStatic<C>>(ctor: T) {

  if (ctor.HW_TYPES) {
    for (const hwType of ctor.HW_TYPES) {
      deviceHwType[hwType] = ctor;
    }
  }

  return ctor;
}