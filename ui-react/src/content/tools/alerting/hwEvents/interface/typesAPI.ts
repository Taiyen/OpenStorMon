import { BasicResponseDTO } from "@dto/basicResponse.dto";

interface DeviceGroupHwAlerting {
  label: string;
  class: string;
  user_id: number;
  mail_groups: MailGroup[];
  device_group_id: string;
  enabled?: boolean;
  hw_type?: string;
  item_group_id?: string;
  _hw_type?: HwType;
  _class?: Class;
  _item_group?: ItemGroup;
}

// export interface FormDeviceGroupHwAlerting extends Omit<DeviceGroupHwAlerting, 'mail_groups' | 'device_group_id'> {
//   mail_groups: number[]
//   regex?: string
//   items?: string[]
//   device_group_id?: string
// }
// export interface UpdateDeviceGroupHwAlerting extends Omit<DeviceGroupHwAlerting, 'mail_groups' | 'device_group_id'> {
//   mail_groups: number[]
//   regex?: string[]
//   items?: string[]
//   device_group_id?: string
// }

// export interface PostDeviceGroupHwAlerting extends Omit<UpdateDeviceGroupHwAlerting, 'item_group_id' | '_hw_type' | '_class' | '_item_group'> {
//   mail_groups: number[]
// }
interface MailGroup {
  mail_group_id: number;
  label: string;
  mails: string[];
  user_id: number;
}

interface HwType {
  hw_type: string;
  label: string;
  class: string;
  hw_type_order: number;
}

interface Class {
  _class: string;
  label: string;
  class_order: number;
}

interface ItemGroup {
  item_group_id: string;
  custom_group_id: string;
  intersection: boolean;
  regex?: string[];
  items?: Item[];
}
interface Item {
  item_group_id: string;
  item_id: string;
  _item: Item2;
}

interface Item2 {
  item_id: string;
  label: string;
  object_id: string;
  hw_type: string;
  subsystem: string;
  hasAgent: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Expression {
  item_id: string;
  label: string;
  hw_type?: string;
  className?: string;
}
// export interface DeviceGroupHwAlertingDTO extends BasicResponseDTO {
//   data?: DeviceGroupHwAlerting
// }
export interface ExpressionHwAlertingDTO extends BasicResponseDTO {
  data?: Expression[];
}