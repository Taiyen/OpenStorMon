import { HostcfgLimits } from '../backendResponse.dto';
import { HostCfgDTO } from '../hostCfgResponse.dto';

const isExceeded = (limit: number | undefined, count: number): boolean => limit !== undefined && limit !== -1 && count >= limit;

// the most specific limit wins: subtype -> hw_type -> class
// hostcfgs are expected to be of the given class
export const isOverLimit = (limits: HostcfgLimits, hostcfgs: HostCfgDTO[], _class: string, hwType?: string, subType?: string): boolean => {
  // filter out disabled hostcfgs
  hostcfgs = hostcfgs.filter(h => h.disabled === false);

  const classLimits = limits[_class];
  if (!classLimits) {
    return false;
  }

  const hwTypeLimits = hwType ? classLimits.hwTypes?.[hwType] : undefined;
  const subTypeLimit = subType ? hwTypeLimits?.types?.[subType] : undefined;

  if (subType && subTypeLimit !== undefined) {
    // subtype limit
    const count = hostcfgs.filter(hostcfg => hostcfg.hw_type === hwType && hostcfg.data['licType']?.toLowerCase() === subType.toLowerCase()).length;
    return isExceeded(subTypeLimit, count);
  }
  if (hwTypeLimits) {
    // hw_type limit
    const count = hostcfgs.filter(hostcfg => hostcfg.hw_type === hwType).length;
    return isExceeded(hwTypeLimits.limit, count) || hwTypeLimits.limit === -1 && !!hwTypeLimits.softLimit?.exceeded;
  }
  // class limit
  if (classLimits.hwTypes) {
    // filter out hostcfgs that have a specific hw_type limit
    const filteredHostcfgs = hostcfgs.filter(hostcfg => !Object.keys(classLimits.hwTypes).includes(hostcfg.hw_type));
    return isExceeded(classLimits.limit, filteredHostcfgs.length) || classLimits.limit === -1 && !!classLimits.softLimit?.exceeded;
  }
  return isExceeded(classLimits.limit, hostcfgs.length) || classLimits.limit === -1 && !!classLimits.softLimit?.exceeded;
};

// true when the rule governing the hw_type (or the class) has no hard limit, so only its soft limit can be exceeded
export const hasSoftLimitOnly = (limits: HostcfgLimits, _class: string, hwType?: string): boolean =>
  ((hwType ? limits[_class]?.hwTypes?.[hwType] : undefined) ?? limits[_class])?.limit === -1;
