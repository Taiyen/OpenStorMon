export interface ConfigNode {
  humanLabel: string;
  entityname: string;
  tablename?: string;
  autoInclude?: string[];
  checked: boolean;
}

export type DependencyMap = Record<string, {
  config: ConfigNode;
  parents: Set<string>; // IDs of parent nodes
  children: Set<string>; // IDs of child nodes
}>;

export type ConfPorterDTO = {
  keys?: string[],
  password: string,
  exportAll?: boolean
};