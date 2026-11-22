import { CapacityTableBox, CapacityTableColumn, Page, Tab } from "@dto/pageResponse.dto";
import { HttpStatus } from "@nestjs/common";
import { XormonException } from "@xormon/exception/xormon.exception";
import { getDataSource } from "@xormon/config/dataSource";
import { ObjectItem } from "@entity/objectItem.entity";
import { FindOptionsWhere, In } from "typeorm";
import { Request } from "express";
import dayjs from "dayjs";
import { MetricsWrapper } from "@xormon/service/metrics/MetricsWrapper";
import { AnalyzerPredictCapacityResponse, command, Prediction } from "@xormon/service/metrics/Prediction";
import { ACLCheck } from "@xormon/service/acl/ACLCheck";
import { User } from "@xormon/service/users/User";
import { URL } from "./URL";
import { CapacityTable } from "./CapacityTable";
import { TabFactory } from "./TabFactory";
import { ClassKey } from "@const/class.constants";
import { HwTypeKey } from "@const/hwTypeKey.constants";
import { BOX_TYPE, UNIT_PREFIX } from "@const/pageResponse.constants";
import { Virtualization } from "@xormon/service/metrics/class/Virtualization";
import { ItemRelation } from "@entity/itemRelation.entity";
import { AgentMapping } from "@entity/agentMapping.entity";
import { getParentPerItem } from "@xormon/service/metrics/Definitions";
import { MenuItem, MenuLink } from "@dto/menuResponse.dto";
import { Box, HtmlTextBox } from "@dto/pageResponse.dto";

type TrendLevelKey = 'cluster' | 'node' | 'vm';

interface TrendsLevel {
    key: TrendLevelKey;
    label: string;
    itemHeader: string;
    hasRootParent: boolean;
    where: FindOptionsWhere<ObjectItem>[];
}

const TREND_LEVEL_LABELS: Record<'cluster' | 'node' | 'vm', string> = {
    cluster: 'Cluster',
    node: 'Node / Server',
    vm: 'VM',
};

// First-column header per level; node and vm levels additionally show their root parent (Device).
const TREND_LEVEL_ITEM_HEADERS: Record<'cluster' | 'node' | 'vm', string> = {
    cluster: 'Cluster',
    node: 'Server',
    vm: 'VM',
};

const TRENDS_API_URL = '/api/menu/v1/trends';

// Derives the Trends level grouping from IVirtualizationSubsystem.prediction.trendLevel (the
// authoritative per-hw_type/subsystem source of "does this thing have CPU/memory trend data"),
// instead of maintaining a separate hand-curated list that can drift from it.
// When hwType is given, only that hw type's subsystems are considered (per-hw-type Trends page).
function buildLevels(hwType?: string): TrendsLevel[] {
    const trendSubsystems = Virtualization.getTrendSubsystems(hwType);

    return (Object.keys(TREND_LEVEL_LABELS) as TrendLevelKey[]).map(trendLevel => ({
        key: trendLevel,
        label: TREND_LEVEL_LABELS[trendLevel],
        itemHeader: TREND_LEVEL_ITEM_HEADERS[trendLevel],
        hasRootParent: trendLevel !== 'cluster',
        where: trendSubsystems
            .filter(entry => entry.level === trendLevel)
            .map(({ subsystem, hwTypes }) => ({
                subsystem,
                hw_type: In(hwTypes),
            })),
    })).filter(level => level.where.length > 0);
}

export class Trends {

    static async getPage(req: Request, hwType?: string): Promise<Page> {
        const title = hwType ? Virtualization.technology[hwType as HwTypeKey]?.label ?? hwType : 'Trends';
        // Tabs are lazy: the table of a level is built only when its tab is opened (see getTab).
        const tabs: Tab[] = buildLevels(hwType).map(level => ({
            title: level.label,
            content: [],
            lazyContent: `${TRENDS_API_URL}/${hwType ?? 'overview'}/tab/${level.key}`,
        }));

        return new Page(title, tabs);
    }

    static async getTab(req: Request, hwType: string | undefined, levelKey: string): Promise<Tab> {
        const level = buildLevels(hwType).find(candidate => candidate.key === levelKey);
        if (!level) {
            throw new XormonException('Unknown Trends tab', HttpStatus.NOT_FOUND, levelKey);
        }
        const user = await User.getUserByRequest(req, true);
        const groupIds = user.groups.map(group => group.group_id);
        const isAnalyzerActive = await Prediction.isAnalyzerActive();

        const tabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.VMWARE, 'cluster', []);
        const boxes = await this.buildLevelTable(level, groupIds, hwType, isAnalyzerActive);
        tabFactory.addContentTab(level.label, boxes ?? [this.getNoteBox(false), { type: BOX_TYPE.HtmlTextBox, html: 'No data available.' } as HtmlTextBox]);
        return tabFactory.getTabs()[0];
    }

    // General note shown on top of every Trends tab. Trends use the same overnight-generated data as Advisor,
    // so the text matches Advisor's "last day" note.
    private static getNoteBox(usesAgentMemory: boolean): HtmlTextBox {
        const dataDay = dayjs().startOf('day').subtract(1, 'day').format('YYYY-MM-DD');
        return {
            type: BOX_TYPE.HtmlTextBox,
            html: `Based on data from ${dataDay} (last day)`
                + (usesAgentMemory ? '. Note: Memory is based on the <a href="https://xormon.com/server/monitoring/Linux/Linux-agent.php" target="_blank">OS agent</a>' : '')
                + "<br>The data generation process runs overnight on a daily schedule. If you don't see the advice now, please check back tomorrow.",
        } as HtmlTextBox;
    }

    // Mirrors Topology.getTopologyMenuTree(): builds the left-side "Trends" menu tree from
    // the same Virtualization.technology data buildLevels() uses, restricted to hw types that
    // are actually active for the current tenant (rootItems, from menu.controller#getRoot).
    static getTrendsMenuTree(rootItems: MenuItem[]): MenuItem[] {
        const isActiveMap: Record<string, boolean> = {};
        for (const rootItem of rootItems) {
            for (const child of rootItem.children ?? []) {
                if (child.hwType) {
                    isActiveMap[child.hwType] = true;
                }
            }
        }

        // Last URL segment must be distinct from the folder's own route segment ('trends'),
        // matching the '<parent>/overview' convention used by every other hw-type folder
        // (e.g. Vmware.ts, Nutanix.ts) - otherwise the frontend's derived leaf path collides
        // with the Trends folder's own route path and clicking it shows the parent Tools menu.
        const overview = new MenuLink('Overview', 'trends/overview', 'overview');
        overview.url = `${TRENDS_API_URL}/overview`;

        const links = Object.entries(Virtualization.technology)
            .filter(([hwType, techDef]) =>
                isActiveMap[hwType] &&
                Object.values(techDef.subsystems ?? {}).some(definition => definition.prediction?.trendLevel))
            .map(([hwType, techDef]) => {
                const link = new MenuLink(techDef.label ?? hwType, 'trends/' + hwType, 'trends', hwType);
                link.url = `${TRENDS_API_URL}/${hwType}`;
                return link;
            })
            .sort((a, b) => a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' }));

        return [overview, ...links];
    }

    // Each hw_type/subsystem uses its own metric column names for CPU/memory usage and capacity
    // (defined on IVirtualizationSubsystem.prediction.cpu/.memory, mirroring the storage .capacity convention).
    // Items are resolved per hw_type+subsystem, but groups sharing the same metric definition are sent as one bulk
    // (one totals query and one Analyzer request each), and mapped OS agents are resolved once for all groups.
    private static async computeMetricPredictions(
        items: ObjectItem[],
        metricKey: 'cpu' | 'memory',
        isAnalyzerActive: boolean,
    ): Promise<Map<string, { label: string; url: string; days70: string | number | null; days100: string | number | null; total: number | null; }>> {
        const predictCommand: command = metricKey === 'cpu' ? 'predict_cpu' : 'predict_memory';

        type Definition = { metric: string; maxMetric?: string; maxValue?: number; viaAgent?: boolean; };
        type Group = { definition: Definition; classKey: ClassKey; hwType: string; subsystem: string; items: ObjectItem[]; tabLabel?: string; };
        type Bulk = { definition: Definition; items: ObjectItem[]; };

        const groups = new Map<string, Group | null>();
        for (const item of items) {
            const key = `${item.hw_type}::${item.subsystem}`;
            if (!groups.has(key)) {
                const classKey = (item.hw_type_entity?.class as ClassKey) ?? ClassKey.VIRTUALIZATION;
                const definition = (MetricsWrapper.getSubsystemDefinition(classKey, item.hw_type, item.subsystem) as any)?.prediction?.[metricKey];
                groups.set(key, definition?.metric && (definition?.maxMetric || definition?.maxValue !== undefined)
                    ? { definition, classKey, hwType: item.hw_type, subsystem: item.subsystem, items: [] }
                    : null); // no known metric mapping for this hw_type/subsystem - skip rather than guess
            }
            groups.get(key)?.items.push(item);
        }
        const activeGroups = [...groups.values()].filter((group): group is Group => group !== null);

        // viaAgent: metrics live on the mapped OS agent item, so predict and read totals there and
        // re-key by the mapped item; items without a mapped agent stay empty. Resolved once for all groups.
        const { agentItems: allAgentItems, itemIdsByAgentId } = await Prediction.resolveMappedAgents(
            activeGroups.filter(group => group.definition.viaAgent).flatMap(group => group.items));
        const agentItemsById = new Map(allAgentItems.map(item => [item.item_id, item]));

        // Bulk = all groups with an identical metric definition; their items go to the Analyzer together.
        const bulks = new Map<string, Bulk>();
        for (const group of activeGroups) {
            const { metric, maxMetric, maxValue, viaAgent } = group.definition;
            const key = [metric, maxMetric, maxValue, viaAgent ? 1 : 0].join('|');
            if (!bulks.has(key)) {
                bulks.set(key, { definition: group.definition, items: [] });
            }
            const ownIds = new Set(group.items.map(item => item.item_id));
            const bulkItems = viaAgent
                ? [...itemIdsByAgentId.entries()]
                    .filter(([, mappedIds]) => mappedIds.some(id => ownIds.has(id)))
                    .map(([agentId]) => agentItemsById.get(agentId))
                    .filter((item): item is ObjectItem => !!item)
                : group.items;
            bulks.get(key)!.items.push(...bulkItems);
        }

        const bulkResults = new Map<Bulk, { predictions: AnalyzerPredictCapacityResponse; totals: Record<string, Record<string, number>>; }>();
        await Promise.all([...bulks.values()].map(async bulk => {
            const { metric, maxMetric, maxValue } = bulk.definition;
            const bulkItems = [...new Map(bulk.items.map(item => [item.item_id, item])).values()];
            const [predictions, totals] = await Promise.all([
                isAnalyzerActive && bulkItems.length > 0
                    ? Prediction.getCapacityTableData(bulkItems, metric, maxMetric, predictCommand, maxValue)
                    : Promise.resolve({} as AnalyzerPredictCapacityResponse),
                // Total capacity ceiling per item - same value used as the analyzer's "max" input for
                // this prediction, but not returned by it, so it's resolved independently here.
                maxValue === undefined && bulkItems.length > 0
                    ? new MetricsWrapper([maxMetric!], bulkItems.map(item => item.item_id)).getLastValuesFromTable() as Promise<Record<string, Record<string, number>>>
                    : Promise.resolve({} as Record<string, Record<string, number>>),
            ]);
            bulkResults.set(bulk, { predictions, totals });
        }));

        const result: Map<string, { label: string; url: string; days70: string | number | null; days100: string | number | null; total: number | null; }> = new Map();

        for (const group of activeGroups) {
            const { metric, maxMetric, maxValue, viaAgent } = group.definition;
            const bulk = bulks.get([metric, maxMetric, maxValue, viaAgent ? 1 : 0].join('|'))!;
            const { predictions, totals } = bulkResults.get(bulk)!;
            const toItemIds = (id: string): string[] => viaAgent ? itemIdsByAgentId.get(id) ?? [] : [id];
            const predictionData: AnalyzerPredictCapacityResponse = {};
            const totalsWrapper: Record<string, Record<string, number>> = {};
            for (const [id, value] of Object.entries(predictions)) {
                for (const itemId of toItemIds(id)) {
                    predictionData[itemId] = value;
                }
            }
            for (const [id, value] of Object.entries(totals)) {
                for (const itemId of toItemIds(id)) {
                    totalsWrapper[itemId] = value;
                }
            }
            const tabLabel = MetricsWrapper.findTabLabelByMetric(group.classKey, group.hwType, group.subsystem, metric);

            for (const item of group.items) {
                result.set(item.item_id, {
                    label: item.label,
                    url: URL.generate(item.hw_type, item.subsystem, tabLabel ? item.item_id + "#tab=" + tabLabel : item.item_id),
                    days70: predictionData[item.item_id]?.['time_to_less'] ?? null,
                    days100: predictionData[item.item_id]?.['time_to_full'] ?? null,
                    total: maxValue !== undefined ? maxValue : totalsWrapper[item.item_id]?.[maxMetric!] ?? null,
                });
            }
        }

        return result;
    }

    // Resolves each item's direct parent (e.g. the host/frame owning a VM or cluster)
    // via the item_relations join table, batched into a single query for all items on the level.
    // Datacenters have no page of their own, so the label stays but the link points one level up the hierarchy.
    private static async computeParentDevices(itemIds: string[]): Promise<Map<string, { label: string; url: string }>> {
        const queryParents = (children: string[]) => getDataSource()
            .getRepository(ItemRelation)
            .createQueryBuilder('item_relations')
            .select([
                'object_items.item_id as item_id',
                'object_items.hw_type as hw_type',
                'object_items.subsystem as subsystem',
                'object_items.label as label',
                'item_relations.child as child',
            ])
            .innerJoin('object_items', 'object_items', 'item_relations.parent = object_items.item_id')
            .where('item_relations.child IN (:...children)', { children })
            .getRawMany<{ item_id: string; hw_type: string; subsystem: string; label: string; child: string; }>();

        const parents = await queryParents(itemIds);
        const datacenterIds = [...new Set(parents.filter(parent => parent.subsystem === 'datacenter').map(parent => parent.item_id))];
        const grandParentsByDatacenter = new Map<string, { item_id: string; hw_type: string; subsystem: string; label: string; }>();
        if (datacenterIds.length > 0) {
            for (const grandParent of await queryParents(datacenterIds)) {
                grandParentsByDatacenter.set(grandParent.child, grandParent);
            }
        }

        const result = new Map<string, { label: string; url: string }>();
        for (const direct of parents) {
            // Server groups are only a menu folder, not a real parent - leave the cell empty.
            if (direct.subsystem === 'group') {
                continue;
            }
            const target = direct.subsystem === 'datacenter' ? grandParentsByDatacenter.get(direct.item_id) : direct;
            result.set(direct.child, {
                label: direct.label,
                url: target && target.subsystem !== 'group' ? URL.generate(target.hw_type, target.subsystem, target.item_id) : undefined,
            });
        }
        return result;
    }

    // Resolves each item's root parent (the owning "device", e.g. the host/frame of a server or VM)
    // using the same rules as the rest of the app (getParentPerItem).
    private static async computeRootParents(itemIds: string[]): Promise<Map<string, { label: string; url: string }>> {
        const itemsWithParents = await getDataSource().getRepository(ObjectItem).find({
            where: { item_id: In(itemIds) },
            relations: { parents: { _parent: true } },
        });

        const result = new Map<string, { label: string; url: string }>();
        for (const [itemId, root] of Object.entries(getParentPerItem(itemsWithParents))) {
            result.set(itemId, { label: root.label, url: URL.generate(root.hw_type, root.subsystem, root.item_id) });
        }
        return result;
    }

    private static async buildLevelTable(level: TrendsLevel, groupIds: number[], hwType: string | undefined, isAnalyzerActive: boolean): Promise<Box[] | null> {
        const isOverview = !hwType;
        let items = await getDataSource().getRepository(ObjectItem).find({
            where: level.where,
            relations: { hw_type_entity: true },
        });
        items = await ACLCheck.filterObjectItemsWithGroups(groupIds, items);

        // Overview: OS agents mapped to a VM/LPAR already supply that VM's memory (viaAgent), so listing
        // them again as servers would duplicate the VM. Unmapped agents (real servers) stay.
        if (isOverview && items.length > 0) {
            const mappedAgentIds = new Set((await getDataSource().getRepository(AgentMapping).find({
                where: { agent_id: In(items.map(item => item.item_id)) },
            })).map(mapping => mapping.agent_id));
            items = items.filter(item => !mappedAgentIds.has(item.item_id));
        }

        if (items.length === 0) {
            return null;
        }

        const itemsById = new Map(items.map(item => [item.item_id, item]));

        const [cpuData, memData] = await Promise.all([
            this.computeMetricPredictions(items, 'cpu', isAnalyzerActive),
            this.computeMetricPredictions(items, 'memory', isAnalyzerActive),
        ]);

        const itemIds = new Set([...cpuData.keys(), ...memData.keys()]);
        const parentDevices = await this.computeParentDevices(Array.from(itemIds));
        const rootParents = level.hasRootParent ? await this.computeRootParents(Array.from(itemIds)) : new Map<string, { label: string; url: string }>();
        const rows: CapacityTableColumn[][] = [];

        for (const itemId of itemIds) {
            const cpu = cpuData.get(itemId);
            const mem = memData.get(itemId);
            const label = cpu?.label ?? mem?.label ?? '';
            const url = cpu?.url ?? mem?.url;
            const parentDevice = parentDevices.get(itemId);
            const rootParent = rootParents.get(itemId);
            const hwTypeLabel = itemsById.get(itemId)?.hw_type_entity?.label;

            const row: CapacityTableColumn[] = [
                { order: 0, value: label, url },
                { order: 1, value: cpu?.days70 ?? null } as CapacityTableColumn,
                { order: 2, value: cpu?.days100 ?? null } as CapacityTableColumn,
                { order: 3, value: cpu?.total ?? null } as CapacityTableColumn,
                { order: 4, value: mem?.days70 ?? null } as CapacityTableColumn,
                { order: 5, value: mem?.days100 ?? null } as CapacityTableColumn,
                { order: 6, value: mem?.total ?? null } as CapacityTableColumn,
            ];
            row.splice(1, 0, { order: 1, value: parentDevice?.label ?? '', url: parentDevice?.url });
            if (level.hasRootParent) {
                row.splice(2, 0, { order: 2, value: rootParent?.label ?? '', url: rootParent?.url });
            }
            if (isOverview) {
                row.splice(1, 0, { order: 1, value: hwTypeLabel ?? '' });
            }
            row.forEach((column, index) => column.order = index);
            rows.push(row);
        }

        if (rows.length === 0) {
            return null;
        }

        const table = new CapacityTable(`trends-${level.label}`);
        table.addHeader({ value: level.itemHeader });
        if (isOverview) {
            table.addHeader({ value: 'HW Type' });
        }
        table.addHeader({ value: 'Parent' });
        if (level.hasRootParent) {
            table.addHeader({ value: 'Device' });
        }
        table.addHeader({ value: 'Days to 70%', wrappedValue: 'Days\nto 70%', parentHeader: 'CPU' });
        table.addHeader({ value: 'Days to 100%', wrappedValue: 'Days\nto 100%', parentHeader: 'CPU' });
        table.addHeader({ value: 'Total', wrappedValue: 'Total\n', number: true, decimal: 0, shortcut: 'Core', parentHeader: 'CPU' });
        table.addHeader({ value: 'Days to 70%', wrappedValue: 'Days\nto 70%', parentHeader: 'Memory' });
        table.addHeader({ value: 'Days to 100%', wrappedValue: 'Days\nto 100%', parentHeader: 'Memory' });
        table.addHeader({ value: 'Total', wrappedValue: 'Total\n', number: true, prefix: UNIT_PREFIX.gibi, decimal: 1, shortcut: 'B', parentHeader: 'Memory' });

        const cpu70Index = 2 + (isOverview ? 1 : 0) + (level.hasRootParent ? 1 : 0);
        const mem70Index = cpu70Index + 3;
        rows.sort((a, b) => this.compareDaysToFill(
            this.earliestDaysToFill(a[cpu70Index].value, a[mem70Index].value),
            this.earliestDaysToFill(b[cpu70Index].value, b[mem70Index].value),
        ));
        table.addRows(rows);

        // disable dash import
        table.noDashboard();

        const boxes: Box[] = [];
        // Same note as Advisor: memory of agent-backed items comes from the mapped OS agent, not the hypervisor.
        const usesAgentMemory = items.some(item => {
            const classKey = (item.hw_type_entity?.class as ClassKey) ?? ClassKey.VIRTUALIZATION;
            return (MetricsWrapper.getSubsystemDefinition(classKey, item.hw_type, item.subsystem) as any)?.prediction?.memory?.viaAgent;
        });
        boxes.push(this.getNoteBox(usesAgentMemory));
        boxes.push(table.generateBox());
        if (!isAnalyzerActive) {
            boxes.push(Prediction.analyzerTextBox['not-active']);
        }
        return boxes;
    }

    // Picks the sooner-to-fill of the two 70%-threshold predictions (CPU, Memory) for row sorting,
    // falling back to whichever one is present when the other metric has no prediction at all.
    private static earliestDaysToFill(cpuDays70: number | string, memDays70: number | string): number | string {
        if (cpuDays70 == null) return memDays70;
        if (memDays70 == null) return cpuDays70;
        return this.compareDaysToFill(cpuDays70, memDays70) <= 0 ? cpuDays70 : memDays70;
    }

    // Null/missing predictions sort last, ">Year" sorts after any finite number, otherwise ascending numeric
    // (soonest to fill first) - values may be a number, the string ">Year", or null when no prediction exists yet.
    private static compareDaysToFill(a: number | string, b: number | string): number {
        if (a == null && b == null) return 0;
        if (a == null) return 1;
        if (b == null) return -1;
        if (a === '>Year' && b === '>Year') return 0;
        if (a === '>Year') return 1;
        if (b === '>Year') return -1;
        return Number(a) - Number(b);
    }
}
