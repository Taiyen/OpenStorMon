import { XbotRelationNode, XbotRelationsBlock, XbotRelationsConfig } from "@dto/pyxbot-agent.dto";
import { FC, useCallback, useMemo } from "react";
import { IconType } from "react-icons";
import { LuBoxes, LuCircleDot, LuContainer, LuDatabase, LuHardDrive, LuMonitor, LuNetwork, LuServer } from "react-icons/lu";
import { relationsExport } from "../exportData";
import { XbotExportBar } from "../ExportBar";
import { humanKindPlatform, numberText } from "../format";
import { XbotBlockProps, XbotOnOpenLink } from "../host";
import { blockNames, namedNodes } from "../markdownText";
import { NgLink } from "../parts";

export interface RelationBranch {
  node: XbotRelationNode;
  /** The kind of the edge that led here from the node above ("runs on"), if it has one. */
  edge: string | null;
  /** True when the edge points from the node above to this one. */
  outward: boolean;
  children: RelationBranch[];
}

export interface RelationTree {
  root: RelationBranch | null;
  /** Nodes no edge connects to the root, listed on their own rather than dropped. */
  loose: XbotRelationNode[];
}

interface Link {
  other: string;
  kind: string | null;
  outward: boolean;
}

function rootNode(nodes: XbotRelationNode[], config: XbotRelationsConfig): XbotRelationNode | null {
  const root = config.root;
  return (root?.item_id ? nodes.find((node) => node.item_id === root.item_id) : undefined)
    ?? (root?.ref ? nodes.find((node) => node.id === root.ref) : undefined)
    ?? nodes.find((node) => node.asked)
    ?? nodes[0]
    ?? null;
}

// Edges are followed either way (undirected BFS); a node reached twice hangs only under the first parent.
export function relationTree(config: XbotRelationsConfig): RelationTree {
  const nodes = (Array.isArray(config.nodes) ? config.nodes : []).filter((node) => typeof node?.id === "string");
  const byId = new Map<string, XbotRelationNode>(nodes.map((node): [string, XbotRelationNode] => [node.id, node]));
  const links = new Map<string, Link[]>();
  const link = (from: string, to: Link) => {
    const list = links.get(from) ?? [];
    list.push(to);
    links.set(from, list);
  };
  for (const edge of Array.isArray(config.edges) ? config.edges : []) {
    if (edge && byId.has(edge.from) && byId.has(edge.to) && edge.from !== edge.to) {
      link(edge.from, { other: edge.to, kind: edge.kind, outward: true });
      link(edge.to, { other: edge.from, kind: edge.kind, outward: false });
    }
  }
  const start = rootNode(nodes, config);
  if (!start) {
    return { root: null, loose: nodes };
  }
  const seen = new Set<string>([start.id]);
  const root: RelationBranch = { node: start, edge: null, outward: true, children: [] };
  const queue: RelationBranch[] = [root];
  // the queue grows while it is walked, and for-of keeps visiting what is pushed onto it
  for (const branch of queue) {
    for (const next of links.get(branch.node.id) ?? []) {
      if (seen.has(next.other)) {
        continue;
      }
      seen.add(next.other);
      const child: RelationBranch = { node: byId.get(next.other), edge: next.kind, outward: next.outward, children: [] };
      branch.children.push(child);
      queue.push(child);
    }
  }
  return { root, loose: nodes.filter((node) => !seen.has(node.id)) };
}

// An icon a kind of object, so a VM, a host, a cluster and a store tell apart at
// a glance; anything else gets a plain dot.
const KIND_ICONS: [RegExp, IconType][] = [
  [/^(vm|lpar|ldom|instance|guest)$/i, LuMonitor],
  [/^(esxi|host|server|node|hypervisor|vios)$/i, LuServer],
  [/^(cluster|pool|resource_pool|datacenter|domain)$/i, LuBoxes],
  [/^(datastore|database|storage|storage_pool)$/i, LuDatabase],
  [/^(volume|lun|disk|vdisk|drive)$/i, LuHardDrive],
  [/^(network|switch|port|interface|vlan|nic)$/i, LuNetwork],
  [/^(container|pod|namespace)$/i, LuContainer],
];

export function kindIcon(kind: string | null | undefined): IconType {
  const key = (kind || "").trim();
  return KIND_ICONS.find(([match]) => match.test(key))?.[1] ?? LuCircleDot;
}

/** The platform every node shares, said once above the tree ("VMware"); "" when they differ. */
export function sharedPlatform(nodes: XbotRelationNode[]): string {
  const names = new Set(nodes.map((node) => humanKindPlatform({ ...node, kind: null, kind_label: null })));
  return names.size === 1 ? [...names][0] : "";
}

const MUTED_HOVER = "Greyed: shown only for context";
const NO_PAGE_HOVER = "No page in XorMon";

const NodeLine: FC<{ node: XbotRelationNode; samePlatform: boolean; onOpen?: XbotOnOpenLink }> = ({ node, samePlatform, onOpen }) => {
  const Icon = kindIcon(node.kind);
  const what = samePlatform ? humanKindPlatform({ ...node, platform: null, platform_label: null }) : humanKindPlatform(node);
  const className = ["xm-xbot-node", node.asked ? "is-asked" : "", node.muted ? "is-muted" : ""].filter(Boolean).join(" ");
  return <span className={className} title={node.muted ? MUTED_HOVER : undefined}>
    <Icon aria-hidden="true" className="xm-xbot-node-icon" />
    {node.link
      ? <NgLink path={node.link} onOpen={onOpen}>{node.label}</NgLink>
      : <span className="xm-xbot-node-plain" title={NO_PAGE_HOVER}>{node.label}</span>}
    {what ? <span className="xm-xbot-muted">{what}</span> : null}
  </span>;
};

const Branch: FC<{ branch: RelationBranch; samePlatform: boolean; onOpen?: XbotOnOpenLink }> = ({ branch, samePlatform, onOpen }) => (
  <li>
    {/* the relation is read before the name: "runs on esx-07", or "← hosts app01" against the edge's direction */}
    <span className="xm-xbot-edge-word">{branch.edge ? (branch.outward ? branch.edge : `← ${branch.edge}`) : ""}</span>
    <NodeLine node={branch.node} samePlatform={samePlatform} onOpen={onOpen} />
    {branch.children.length ? <ul>
      {branch.children.map((child) => <Branch key={child.node.id} branch={child} samePlatform={samePlatform} onOpen={onOpen} />)}
    </ul> : null}
  </li>
);

/** What an object is connected to (hosts, clusters, storage ...), as a tree from the object itself. */
export const RelationsBlock: FC<XbotBlockProps<XbotRelationsBlock>> = ({ block, host }) => {
  const config = block.config;
  const { threadId, loadPage } = host;
  const tree = useMemo(() => relationTree(config), [config]);
  // The file lists every related object the result holds, not only the ones in the tree.
  const collect = useCallback(
    (signal: AbortSignal) => relationsExport(block, tree, { threadId, loadPage }, { signal }),
    [block, tree, threadId, loadPage],
  );
  const shown = Array.isArray(config.nodes) ? config.nodes.length : 0;
  const total = config.data_ref?.total ?? shown;
  if (!tree.root) {
    return <div className="xm-xbot-fallback">{namedNodes(block.fallback_text, blockNames(block, host.onOpenLink))}</div>;
  }
  // The platform once above, a tree with its lines, an icon a kind, the relation before the name.
  const nodes = Array.isArray(config.nodes) ? config.nodes : [];
  const platform = sharedPlatform(nodes);
  return <div className="xm-xbot-relations">
    {platform ? <div className="xm-xbot-muted">{platform}</div> : null}
    <ul className="xm-xbot-tree xm-xbot-tree-lines">
      <li>
        <NodeLine node={tree.root.node} samePlatform={Boolean(platform)} onOpen={host.onOpenLink} />
        {tree.root.children.length ? <ul>
          {tree.root.children.map((child) => <Branch key={child.node.id} branch={child} samePlatform={Boolean(platform)} onOpen={host.onOpenLink} />)}
        </ul> : null}
      </li>
    </ul>
    {tree.loose.length ? <div className="xm-xbot-loose">
      <span className="xm-xbot-muted">Also related:</span>
      {tree.loose.map((node) => <NodeLine key={node.id} node={node} samePlatform={Boolean(platform)} onOpen={host.onOpenLink} />)}
    </div> : null}
    {total > shown ? <div className="xm-xbot-muted">{`Showing ${numberText(shown)} of ${numberText(total)} related objects.`}</div> : null}
    <XbotExportBar collect={collect} name={block.title || `Related to ${tree.root.node.label}`} />
  </div>;
};
