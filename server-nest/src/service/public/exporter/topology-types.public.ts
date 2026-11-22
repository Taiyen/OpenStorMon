/** One topology type as the catalog keeps it: a bare label, or a definition that may name the platforms it skips. */
export type TopologyEntry = string | { label: string; excludeHwType?: string[]; [key: string]: unknown };
export type TopologyCatalog = Record<string, TopologyEntry>;

/** The catalog lookup the UI uses (`MetricsWrapper.getTopologies`), passed in so this stays a plain function. */
export type TopologyLookup = (className: string, hwType?: string, subsystem?: string) => TopologyCatalog;

// naming a platform must not hide class-level maps (they're drawn for every platform) — only an explicit exclude removes one
export function topologiesForSubject(lookup: TopologyLookup, className: string, hwType?: string, subsystem?: string): TopologyCatalog {
    if (subsystem || !hwType) {
        return lookup(className, hwType, subsystem) ?? {};
    }
    const ofTheClass = Object.entries(lookup(className) ?? {}).filter(([, entry]) =>
        !(typeof entry === 'object' && Array.isArray(entry.excludeHwType) && entry.excludeHwType.includes(hwType)));
    return { ...Object.fromEntries(ofTheClass), ...(lookup(className, hwType) ?? {}) };
}

export function topologyTypesFromCatalog(topologies: TopologyCatalog): { type: string; label: string }[] {
    return Object.entries(topologies).map(([type, value]) => ({
        type,
        label: typeof value === 'string' ? value : value.label,
    }));
}

/** One map a class's own topology page draws; item_id names the map's own object (a fabric), hw_type its platform. */
export type PageMap = { type: string; label: string; item_id?: string; hw_type?: string };

type PageLike = { tabs?: TabLike[] };
type TabLike = { content?: unknown[]; lazyContent?: string; subTabs?: TabLike[] };

/** What the class's topology page is built with, passed in so the page stays NG's own code. */
export type ClassPageDeps = {
    definition: (className: string) => { topology?: { isRootLevel?: boolean; menuItem?: { url?: string } } } | undefined;
    page: (handler: string, pageType: string) => Promise<PageLike>;
    tab: (handler: string, pageType: string, itemId: string | null, tab: string) => Promise<TabLike>;
    visible: (itemIds: string[]) => Promise<string[]>;
    now?: () => number;
};

const MENU_PAGE_PREFIX = '/api/menu/v1/page/';
const PAGE_MAPS_TTL_MS = 60_000;
const pageMapsCache = new Map<string, { at: number; maps: PageMap[] }>();

// the same split the chat's page tool uses: <handler>/<page>[/<tab>][?item_id=...]
function menuPage(url: string): { handler: string; pageType: string; tab?: string; itemId: string | null } | null {
    const path = url.startsWith(MENU_PAGE_PREFIX) ? url.slice(MENU_PAGE_PREFIX.length) : null;
    if (!path) {
        return null;
    }
    const [route, query] = path.split('?item_id=');
    const [handler, pageType, tab] = route.split('/');
    return handler && pageType ? { handler, pageType, tab, itemId: query || null } : null;
}

function collectMaps(value: unknown, into: PageMap[], depth = 0): void {
    if (depth > 8 || value === null || typeof value !== 'object') {
        return;
    }
    if (Array.isArray(value)) {
        value.forEach((one) => collectMaps(one, into, depth + 1));
        return;
    }
    const box = value as { type?: unknown; topologies?: unknown };
    if (box.type === 'TopologyRequestBox' && Array.isArray(box.topologies)) {
        for (const one of box.topologies as Record<string, unknown>[]) {
            if (typeof one?.type === 'string' && one.type) {
                into.push({
                    type: one.type,
                    label: typeof one.label === 'string' && one.label ? one.label : one.type,
                    ...(typeof one.item_id === 'string' && one.item_id ? { item_id: one.item_id } : {}),
                    ...(typeof one.hw_type === 'string' && one.hw_type ? { hw_type: one.hw_type } : {}),
                });
            }
        }
        return;
    }
    Object.values(value).forEach((one) => collectMaps(one, into, depth + 1));
}

async function readPageMaps(className: string, deps: ClassPageDeps): Promise<PageMap[]> {
    const topology = deps.definition(className)?.topology;
    const at = topology?.isRootLevel && topology.menuItem?.url ? menuPage(topology.menuItem.url) : null;
    if (!at) {
        return [];
    }
    const page = await deps.page(at.handler, at.pageType);
    const maps: PageMap[] = [];
    for (const tab of [...(page?.tabs ?? []), ...(page?.tabs ?? []).flatMap((one) => one.subTabs ?? [])]) {
        const lazy = tab.lazyContent ? menuPage(tab.lazyContent) : null;
        const content = lazy?.tab ? (await deps.tab(lazy.handler, lazy.pageType, lazy.itemId, lazy.tab))?.content : tab.content;
        collectMaps(content ?? [], maps);
    }
    return maps;
}

/** The maps the class's own root topology page draws (LAN, FortiGate, SAN fabrics, ...); [] when it has none or fails. */
export async function classPageMaps(className: string, deps: ClassPageDeps): Promise<PageMap[]> {
    try {
        const now = (deps.now ?? Date.now)();
        const held = pageMapsCache.get(className);
        const maps = held && now - held.at < PAGE_MAPS_TTL_MS ? held.maps : await readPageMaps(className, deps);
        if (maps !== held?.maps) {
            pageMapsCache.set(className, { at: now, maps });
        }
        // the page lists fabrics without asking who may see them, so each caller's own view is applied after the cache
        const ids = [...new Set(maps.map((one) => one.item_id).filter((id): id is string => !!id))];
        const visible = new Set(ids.length ? await deps.visible(ids) : []);
        return maps.filter((one) => !one.item_id || visible.has(one.item_id));
    } catch {
        return [];
    }
}

export function forgetClassPageMaps(): void {
    pageMapsCache.clear();
}

/** The catalog rows, then every page map not already listed (one row per type and object). */
export function withPageMaps(rows: PageMap[], maps: PageMap[], options: { hwType?: string; catalogTypes?: Iterable<string> } = {}): PageMap[] {
    const out = [...rows];
    const seen = new Set(rows.map((one) => `${one.type}\u0000${one.item_id ?? ''}`));
    const catalog = new Set(options.catalogTypes ?? []);
    for (const one of maps) {
        const key = `${one.type}\u0000${one.item_id ?? ''}`;
        // the catalog decides its own maps per platform; a map drawn for one platform only fits that platform
        if (seen.has(key) || (catalog.has(one.type) && !one.item_id) || (options.hwType && one.hw_type && one.hw_type !== options.hwType)) {
            continue;
        }
        seen.add(key);
        out.push(one);
    }
    return out;
}

/** The rows of the types route: a subsystem's own maps as the catalog lists them, else those plus the class page's. */
export async function topologyTypeRows(rows: PageMap[], subject: { class?: string; hw_type?: string; subsystem?: string },
    readMaps: (className: string) => Promise<PageMap[]>, catalogTypes: Iterable<string> = []): Promise<PageMap[]> {
    if (subject.subsystem || !subject.class) {
        return rows;
    }
    return withPageMaps(rows, await readMaps(subject.class), { hwType: subject.hw_type, catalogTypes });
}
