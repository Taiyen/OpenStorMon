import { ClassKey } from "../constants/class.constants";
import { IMetric } from './../architecture.dto';
export class AlertIntegrations {
    snmp: boolean;
    servicenow: boolean;
}

export const pingMetric: IMetric = {
    metric: "ping_status",
    label: "Ping",
    longLabel: "Ping Status",
    unit: '',
    unitLabel: "",
    shortcut: '',
    minInterval: 5
};

export const OneMinutePingClasses: string[] = [ClassKey.SAN.toString().toLowerCase(), ClassKey.LAN.toString().toLowerCase(), ClassKey.STORAGE.toString().toLowerCase(), 'xormon'];
export const OneMinutePingSubsystems: string[] = ['vm'];

export interface PredictionRequestBody {
    item_id: string,
    table: string,
    metric: string,
    model: string,
    threshold: number,
    days_to_threshold: number,
    schema: string,
}

export interface AnomalyResponseBody {
    result: {
        /*Value: {
            [time: number]: number
        },
        labels: {
            [time: number]: boolean
        },*/
        Value: Record<number, boolean>,
        labels: Record<number, boolean>;
    },
    item_id?: string,
    msg: string;
}

export interface AnomalyResponse {
    body: AnomalyResponseBody[],
    msg: string,
    error_code: number,
}

export interface PredictionResponseBody {
    triggered: boolean,
    request: PredictionRequestBody,
    prediction: Record<string, number | string>,
    data: Record<string, number | string>,
}

export interface PredictionResponse {
    body: PredictionResponseBody[],
    msg: string,
    error_code: number,
}