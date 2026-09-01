import { ItemStatus } from '../aclResponse.dto';

export const RULE_TYPE = {
  GRANTED: 'granted',
  CLASS: 'class',
  HWTYPE: 'hwtype',
  ID: 'id',
  SUBSYS: 'subsys',
} as const;

export const ITEM_STATUS = {
  granted: 'granted',
  inherited: 'inherited',
  partial: 'partial',
  denied: 'denied',
} as const;

export const ACCESS_RATING: Record<string, ItemStatus[]> = {
  strict: [ITEM_STATUS.granted],
  relaxed: [ITEM_STATUS.granted, ITEM_STATUS.partial],
} as const;