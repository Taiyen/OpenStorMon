import { IMetric } from '@dto/architecture.dto';
import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { Export } from '@dto/exporter.dto';

import type { JSX } from "react";

export interface DataValues {
  label: string
  format: string
  type: string
  hw_type: string
  subsystem: string
  metric: string
  uuids: string[]
  time: { start: Date; end: Date }
  regex: string
  operator: string
  value: number
  interval: boolean
  mail: string
  hwTypeName: string
  subsystemName: string
}

export interface DataRegex {
  hw_type?: string
  subsystem?: string
  regex: string
}

export interface ClassesArray {
  label: string
  class: string
}
export interface HwTypesArray {
  hw_type: string
  label: string
}
export interface DevicesArray {
  label: string
  item_id: string
  hw_type: string
}
export interface DevicesOptions {
  label?: string
  value?: string
  hw_type: string
}

export interface SubsystemsArray {
  label: string
  subsystem: string
}

export interface IntervalArray {
  label: string
  value: boolean
}

export interface Items {
  label: string
  item_id: string
  parents: ParentItems[]
}

export interface ParentItems {
  item_id: string
  label: string
  hw_type: HwTypeItems
}

export enum HwTypeItems {
  Postgres = 'postgres',
}

export interface InterfaceDataExport extends Export {
  spin?: boolean
}

export interface IProperties {
  property_name: string
  label: string
  isMandatory?: boolean;
}

export type MyIMetric = {
  label: JSX.Element
} & IMetric

export class IExporterDetailResponseDTO extends BasicResponseDTO {
  data: Export
}