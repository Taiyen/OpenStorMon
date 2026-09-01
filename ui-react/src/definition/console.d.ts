type Topology = 'EDGE_ROWS' | 'POSITIONING' | 'API_CORRECTION' | 'WARNING' | 'PROCESS' | 'SORT' | 'LIFT';
type ConsoleTagType = Topology;

declare interface Console {
  tag(type: ConsoleTagType | (string & {}), ...msg: unknown[]): void;
}
