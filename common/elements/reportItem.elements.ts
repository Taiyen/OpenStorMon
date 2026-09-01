import type { MetricValueTypeField, TopInterval, TopOrderByField } from '../constants/reportItem.constants';
import { Status } from '../healthStatus.dto';
import { Box } from '../pageResponse.dto';

export class BaseDataElement {
    interval?: TopInterval | null;
    time_range?: TimeRange | null;
    overrideLabel?: string;
}

export class TimeRange {
    date_from: Date;
    date_to: Date;
}

export class SingleMetricGraphDataElement extends BaseDataElement {
    metric: string;
    stacked?: boolean;
    maxItems?: number;
}

export class MultiMetricGraphDataElement extends BaseDataElement {
    metrics: string[];
    stacked?: boolean;
    maxItems?: number;
}

export class MetricGraphDataElement extends BaseDataElement {
    metrics: string[];
    stacked?: boolean;
    maxItems?: number;
}

export class MetricTableDataElement extends BaseDataElement {
    metrics: string[];
    order_by: MetricValueTypeField;
    sort_by?: {
        metric: string;
        sort_order: 'ASC' | 'DESC';
    };
}

export class CustomTableDataElement extends BaseDataElement {
    tablename?: string;
    properties_key?: string[];
    sort_by?: {
        metric: string;
        sort_order: 'ASC' | 'DESC';
    };
}

export class ConfigurationTableDataElement extends BaseDataElement {
    /** @deprecated */
    properties_key?: string[];
    property_keys?: string[];
    tablePerItem: boolean;
    sort_by?: {
        metric: string;
        sort_order: 'ASC' | 'DESC';
    };
}

/** @todo remove  */
export class CustomGroupTableDataElement {
    metric: string;
    custom_group_id: string;
}

export class HealtStatusTableDataElement {
    subsystem: string;
    item_ids?: string[];
    regex?: string[];
    parent_ids?: string[];
    statuses?: Status[];
    ignore_reason?: string;
}

export class SingleTopTableDataElement extends BaseDataElement {
    metric: string;
    order_by?: TopOrderByField;
    maxItems?: number;
}

export class TopTableDataElement extends BaseDataElement {
    metrics: string[];
    order_by?: TopOrderByField;
}

export class TextDataElement {
    text: string;
    style?: TextStyle;
}

export type textAlignment = 'left' | 'center' | 'right' | 'justify';
export type textDecoration = 'underline' | 'lineThrough' | 'overline';
export type textDecorationStyle = 'dashed' | 'dotted' | 'double' | 'wavy';
export type colorString = string;
export type TextStyle = TextStyleElement | "h1" | "h2" | "h3" | "h4" | null;

export class TextStyleElement {
    fontSize?: number | null;
    lineHeight?: number | null;
    bold?: boolean | null;
    italics?: boolean | null;
    alignment?: textAlignment | null;
    characterSpacing?: number | null;
    color?: colorString | null;
    background?: colorString | null;
    decoration?: textDecoration | null;
    decorationStyle?: textDecorationStyle | null;
    decorationColor?: colorString | null;
    marginTop?: number | null;
    marginRight?: number | null;
    marginBottom?: number | null;
    marginLeft?: number | null;
}

export type ReportItemDataElement = TextDataElement | MetricGraphDataElement | MetricTableDataElement | ConfigurationTableDataElement | HealtStatusTableDataElement | TopTableDataElement | Box;
export type ReportItemDataSingleElement = TextDataElement | SingleMetricGraphDataElement | MetricTableDataElement | ConfigurationTableDataElement | HealtStatusTableDataElement | TopTableDataElement | Box;
