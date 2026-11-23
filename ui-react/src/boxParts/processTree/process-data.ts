import { ProcessInfo } from "@dto/processSnapshot.dto";

export type { ProcessInfo, ProcessSample } from "@dto/processSnapshot.dto";

export interface ProcessNode extends ProcessInfo {
  key: number;
  children?: ProcessNode[];
}

export function buildProcessTree(list: ProcessInfo[]): ProcessNode[] {
  const byPid = new Map<number, ProcessNode>();
  for (const info of list) byPid.set(info.pid, { ...info, key: info.pid });

  const roots: ProcessNode[] = [];
  for (const node of byPid.values()) {
    const parent = node.ppid && node.ppid !== node.pid ? byPid.get(node.ppid) : undefined;
    if (parent) (parent.children ??= []).push(node);
    else roots.push(node);
  }
  return roots;
}

export function countProcesses(nodes: ProcessNode[]): number {
  return nodes.reduce((sum, n) => sum + 1 + (n.children ? countProcesses(n.children) : 0), 0);
}

export function collectKeys(nodes: ProcessNode[], acc: number[] = []): number[] {
  for (const n of nodes) {
    acc.push(n.key);
    if (n.children) collectKeys(n.children, acc);
  }
  return acc;
}
