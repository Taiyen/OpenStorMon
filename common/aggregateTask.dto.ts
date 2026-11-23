export type AggregateType = '5m' | '20m' | '1h' | '6h' | '1d';


export class AggregateTask {
  hwType: string;
  subsystem: string;
  reportTime: string | Date;
  views: AggregateType[];
}