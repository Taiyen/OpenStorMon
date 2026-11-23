import { COLORS, STATUS } from "@const/healthStatus.constants";
import { BOX_TYPE, TABLE_STYLE_CLASS } from "@const/pageResponse.constants";
import { UNIT } from "@const/subsystemMetricsResponse.constants";
import { Status } from "@dto/healthStatus.dto";
import { IStatusDefinition, Item } from "@dto/architecture.dto";
import { classDefinitionLabel, ClassKey } from '@const/class.constants';
import { HwTypeKey } from '@const/hwTypeKey.constants';
import { HsTableBox, HtmlTextBox, LegendBox, MirrorBox, Page, SnapshotBox, TableBox, TextBox } from "@dto/pageResponse.dto";
import { getDataSource } from "@xormon/config/dataSource";
import { HealthStatus as HealthStatusEntity, Status as StatusEntity, StatusType } from '@entity/healthStatus.entity';
import { HealthStatusMirrorRel } from "@entity/healthStatusMirrorRel.entity";
import { ObjectItem } from "@entity/objectItem.entity";
import { User as UserEntity } from "@entity/user.entity";
import { ACLCheck } from "@xormon/service/acl/ACLCheck";
import { App } from "@xormon/service/configuration/App";
import { HealthStatusMirrorService } from "@xormon/service/health_status/healtStatusMirror.service";
import { getStatusDefinitions } from "@xormon/service/metrics/Definitions";
import { User } from "@xormon/service/users/User";
import { Request } from "express";
import { In, IsNull, Not } from "typeorm";
import { HeaderDefinition, Table } from "./Table";
import { URL } from './URL';
import { AlertingGroup } from "@entity/alertingGroup.entity";
import { ItemProperty } from "@entity/itemProperty.entity";
import { CustomGroupWrapper } from "@xormon/service/custom_group/CustomGroupWrapper";
import { ItemGroupWrapper } from "@xormon/service/custom_group/ItemGroupWrapper";
import { AlertType } from "@const/alerting.constants";
import { SnapshotEntity } from "@entity/snapshot.entity";
import { LinuxStatusPage } from "./Linux";
import { PingService } from "../../alerting/ping.service";
import { PingStatus } from "../../../entity/pingStatus.entity";
import { HealthStatusTimelineBoxFactory, HealthStatusTimeLineTabFactory } from "./HealthStatusTimelineBuilder";
import { ITEM_STATUS } from '@const/aclResponse.constants';

export type DeviceStatusBody = {
    id: string;
    health: Status;
    connection: Status;
    data: Status;
    ping: Status;
    healthUpdatedAt?: Date;
    connectionUpdatedAt?: Date;
    dataUpdatedAt?: Date;
    name: string;
    class: string;
    hwTypeLabel: string;
    hwType: string;
    subsystem: string;
    reason?: string;
    parent: string;
    url?: URL;
    link: string;
    ignored: boolean;
    ignore_reason: string;
};

/**
 * Spec for a parent (hierarchy) column shown in multi-parent health status tables.
 * Either a plain subsystem name (label is auto-derived as capitalized subsystem)
 * or an object specifying both subsystem and a custom label (e.g. "Manager" for the device subsystem).
 */
export type ParentColumnSpec = string | { subsystem: string; label?: string; };


export class HealthStatus {
    private objectItemsRepository = getDataSource().getRepository(ObjectItem);
    private healthstatusRepository = getDataSource().getRepository(HealthStatusEntity);
    private mirrorRelRepository = getDataSource().getRepository(HealthStatusMirrorRel);
    private alertingGroupRepository = getDataSource().getRepository(AlertingGroup);
    private itemPropertyRepository = getDataSource().getRepository(ItemProperty);
    private snapshotRepository = getDataSource().getRepository(SnapshotEntity);
    private pingStatusRepository = getDataSource().getRepository(PingStatus);


    public static LAST_DATA_UPDATE_LIMIT = 60 * 60 * 1000 * 1.1; // ms
    private LAST_DATA_UPDATE_LIMIT = HealthStatus.LAST_DATA_UPDATE_LIMIT;
    protected deviceAliasColumn: boolean = false;
    protected linkToItem: boolean = false;
    protected clickableAlias: boolean = true;

    private user: UserEntity;
    private request: Request;
    private aclGroups: number[] = [];

    async getStorageGlobal(): Promise<TableBox> {
        let devices = await this.hsQueryFrame({
            subsystem: 'device',
            hw_type_entity: {
                class: 'storage'
            }
        });

        return await this.generateBasicTable(devices, 'Storage');
    }

    async getStatusByIds(
        deviceIds: string[],
        itemColumnLabel: string = 'Name',
        hsType: StatusType[] = [StatusType.HEALTH],
        includeSubsystemName?: string | { header: string, cell: (subsystem: string) => string; },
        includeParentSubsystem?: string | { header: string, subsystem: string },
        groupId?: string
    ): Promise<TableBox> {
        const device = await this.hsQueryFrame({
            item_id: In(deviceIds)
        },
            true,
            [...hsType, StatusType.CONNECTION]
        );

        return await this.generateBasicTable(device, itemColumnLabel, undefined, groupId, includeParentSubsystem, includeSubsystemName);
    }

    private async getDevicesByParameters(subsystem: string, _class: string, hw_type?: string, includeParentSubsystem?: string | { header: string, subsystem: string }): Promise<ObjectItem[]> {
        return this.hsQueryFrame({
            subsystem: subsystem.toLowerCase(),
            hw_type_entity: {
                class: _class.toLowerCase()
            },
            hw_type: hw_type ? hw_type.toLowerCase() : undefined,
        }, includeParentSubsystem ? true : false
        );
    }

    async getHsTableBoxByParameters(subsystem: string, _class: string, itemName: string, hw_type?: string, includeParentSubsystem?: string): Promise<HsTableBox> {
        let devices = await this.getDevicesByParameters(subsystem, _class, hw_type, includeParentSubsystem);
        return await this.generateBasicTableInHsBox(devices, itemName);
    }

    /**
    * Creates table of basic health status overview using data from health_status table
    * @param {string} subsystem
    * @param {string} _class (Virtualization/Storage/Database... etc.)
    * @param {string} itemName Name/label of a header for a table column containing items (VM/Database/LPAR... etc.)
    * @param {string} hw_type
    * @returns {Table}
    */
    async getStatusByParameters(subsystem: string, _class: string, itemName: string, hw_type?: string, includeParentSubsystem?: string | { header: string, subsystem: string }): Promise<TableBox> {
        let devices = await this.getDevicesByParameters(subsystem, _class, hw_type, includeParentSubsystem);
        return await this.generateBasicTable(devices, itemName, undefined, undefined, includeParentSubsystem);
    }

    /**
    * Creates table of basic health status overview using data from health_status table
    * @param {string} subsystem
    * @param {string} _class (Virtualization/Storage/Database... etc.)
    * @param {string} itemName Name/label of a header for a table column containing items (VM/Database/LPAR... etc.)
    * @param {string} hw_type
    * @param {string} filterByParentId use parent id if you want HS only for it's children
    * @returns {Table}
    */
    async getStatusByParametersParent(subsystem: string, _class: string, itemName: string, hw_type?: string, filterByParentId?: string): Promise<TableBox> {
        let devices = await this.hsQueryFrame({
            subsystem: subsystem.toLowerCase(),
            hw_type_entity: {
                class: _class.toLowerCase()
            },
            hw_type: hw_type ? hw_type.toLowerCase() : undefined,
            parents: {
                parent: filterByParentId ? filterByParentId : undefined
            }
        }, true
        );

        return await this.generateBasicTable(devices, itemName, undefined, undefined, undefined);
    }

    /**
     * Creates a health status table that includes one or more "parent" hierarchy columns
     * (e.g. Manager / Cloud / Cluster) alongside the standard Status / Item / Last update / Status Reason columns.
     * Each parent cell shows the parent's label and links to that parent's page.
     *
     * Used by Morpheus health status pages. Does NOT modify or share rendering with generateBasicTable
     * to keep zero impact on the other technologies relying on it.
     *
     * @param subsystem item subsystem (cluster/host/vm/...)
     * @param _class device class (virtualization/storage/...)
     * @param itemName label of the item column
     * @param hw_type optional hw_type filter
     * @param parentSpecs ordered list of parent columns to display
     * @param filterByParentId optional parent item_id used to scope the query (e.g. manager itemId at device-level pages)
     */
    async getStatusByParametersWithParents(
        subsystem: string,
        _class: string,
        itemName: string,
        hw_type: string | undefined,
        parentSpecs: ParentColumnSpec[],
        filterByParentId?: string,
    ): Promise<TableBox> {
        let itemIdFilter: string[] | undefined;
        if (filterByParentId) {
            // TypeORM caveat: filtering on a relation in `where` (e.g. parents.parent = manager itemId)
            // also restricts the same relation when it is loaded via `relations`, which would limit
            // device.parents to only the manager record and break the multi-parent column lookup.
            // Resolve this by first picking the candidate item_ids, then re-query with full relations.
            const itemsWithParent = await this.objectItemsRepository.find({
                where: {
                    subsystem: subsystem.toLowerCase(),
                    hw_type_entity: { class: _class.toLowerCase() },
                    hw_type: hw_type ? hw_type.toLowerCase() : undefined,
                    parents: { parent: filterByParentId },
                },
                select: { item_id: true },
            });
            itemIdFilter = itemsWithParent.map(i => i.item_id);
            if (itemIdFilter.length === 0) {
                return this.buildMultiParentTable([], itemName, parentSpecs);
            }
        }

        const whereClause: Record<string, unknown> = itemIdFilter
            ? { item_id: In(itemIdFilter) }
            : {
                subsystem: subsystem.toLowerCase(),
                hw_type_entity: { class: _class.toLowerCase() },
                hw_type: hw_type ? hw_type.toLowerCase() : undefined,
            };
        const devices = await this.hsQueryFrame(whereClause, true);
        return this.buildMultiParentTable(devices, itemName, parentSpecs);
    }

    /**
     * Internal table builder for getStatusByParametersWithParents.
     * Builds header + rows in a single sequential pass so that the layout scales with the number of parent columns.
     */
    private async buildMultiParentTable(
        devices: ObjectItem[],
        itemName: string,
        parentSpecs: ParentColumnSpec[],
    ): Promise<TableBox> {
        const specs = parentSpecs.map(ps => {
            if (typeof ps === 'string') {
                return {
                    subsystem: ps,
                    label: String(ps[0]).toUpperCase() + String(ps).slice(1),
                };
            }
            return {
                subsystem: ps.subsystem,
                label: ps.label ?? String(ps.subsystem[0]).toUpperCase() + String(ps.subsystem).slice(1),
            };
        });

        if (this.request) {
            devices = await ACLCheck.filterObjectItemsWithGroups(await this.getAclGroups(), devices);
        }

        const statusReasonColumn = 'Status Reason';
        // Item column is placed immediately after Status so the monitored entity (VM/Host/Cluster)
        // is the first thing the user sees after the status indicator, followed by the parent
        // hierarchy columns (Manager / Cloud / Cluster / ...).
        const header: HeaderDefinition[] = [
            { value: 'Status', styleClass: TABLE_STYLE_CLASS.healthStatus },
            { value: itemName },
            ...specs.map(s => ({ value: s.label } as HeaderDefinition)),
            { value: 'Last update', number: true, unit: UNIT.timestamp },
            { value: statusReasonColumn, trim: true, trimLength: 80 },
        ];

        const hsTable = new Table();
        for (const columnHeader of header) {
            hsTable.addHeader(columnHeader);
        }

        const url = new URL();
        const score = HealthStatus.getScoreForSorting();
        // Matches the loose typing used by generateBasicTable -- some cells legitimately carry null
        // (e.g. last_update for items without recent data) which is wider than ITableColumn's value type.
        const rows: any[][] = [];

        for (const device of devices) {
            if (!('health_status' in device) || device.health_status === null || device.health_status.length === 0) {
                continue;
            }

            let status: Status = STATUS.UNDEFINED;
            let last_update: Date | string | null = null;
            const hs: HealthStatusEntity = device.health_status[0];
            if (hs && score[hs.status] > score[status]) {
                status = HealthStatus.transformEntityStatus(hs.status);
                last_update = hs.updatedAt !== null && hs.updatedAt !== undefined ? hs.updatedAt : null;
            }

            let statusReason = hs ? hs.data : '';
            if (device.hostcfg_relations && device.hostcfg_relations.find(hostcfg => hostcfg._hostcfg.disabled === true)) {
                status = STATUS.UNKNOWN;
                statusReason = 'Device is disabled';
            } else if (device.hostcfg_relations && device.hostcfg_relations.find(hostcfg => hostcfg._hostcfg.ignore_health_status === true)) {
                status = STATUS.IGNORED;
                const hostcfg = device.hostcfg_relations.find(hostcfg => hostcfg._hostcfg.ignore_health_status === true);
                statusReason = hostcfg._hostcfg.ignore_health_status_reason
                    ? `Ignored: ${hostcfg._hostcfg.ignore_health_status_reason}`
                    : 'Status is ignored';
            } else if (status !== STATUS.CRITICAL && (new Date().getTime() - new Date(last_update).getTime() >= this.LAST_DATA_UPDATE_LIMIT)) {
                status = STATUS.UNKNOWN;
                statusReason = 'No current data';
            }

            const cells: any[] = [];
            cells.push({ order: 0, value: status, bgStatus: status });

            cells.push({
                order: cells.length,
                value: device.label,
                url: url.generateFromObject(
                    device,
                    'health-status',
                    undefined,
                    undefined,
                    null,
                    device.subsystem === 'device' ? 'health-status' : undefined,
                ),
            });

            for (const ps of specs) {
                const rel = device.parents?.find(p => p._parent?.subsystem === ps.subsystem);
                cells.push({
                    order: cells.length,
                    value: rel?._parent?.label ?? '',
                    url: rel ? URL.generate(device.hw_type, ps.subsystem, rel.parent) : null,
                });
            }

            cells.push({
                order: cells.length,
                value: last_update ? new Date(last_update).getTime() / 1000 : null,
            });
            cells.push({
                order: cells.length,
                value: statusReason,
            });

            rows.push(cells);
        }

        // Column order is now: [0] Status, [1] item, [2..] parents, then Last update / Status Reason.
        const itemIdx = 1;
        const firstParentIdx = 2;
        rows.sort((a, b) => {
            const aStatus = score[a[0].value as string] ?? 0;
            const bStatus = score[b[0].value as string] ?? 0;
            if (aStatus !== bStatus) {
                return bStatus - aStatus;
            }
            if (specs.length > 0) {
                const aFirstParent = String(a[firstParentIdx]?.value ?? '');
                const bFirstParent = String(b[firstParentIdx]?.value ?? '');
                const cmp = aFirstParent.localeCompare(bFirstParent, undefined, { numeric: true, sensitivity: 'base' });
                if (cmp !== 0) {
                    return cmp;
                }
            }
            const aItem = String(a[itemIdx]?.value ?? '');
            const bItem = String(b[itemIdx]?.value ?? '');
            return aItem.localeCompare(bItem, undefined, { numeric: true, sensitivity: 'base' });
        });

        hsTable.addRows(rows);
        hsTable.setReload(5);

        return hsTable.generateBox();
    }

    async hsQueryFrame(whereClause, parent?: boolean, hsType: StatusType[] = [StatusType.HEALTH]): Promise<ObjectItem[]> {
        return await this.objectItemsRepository.find({
            where: {
                ...whereClause,
                health_status: {
                    type: In(hsType)
                }
            }, relations: {
                agent_host: {
                    _item: true
                },
                health_status: true,
                hw_type_entity: true,
                hostcfg_relations: {
                    _hostcfg: true
                },
                parents: parent ? {
                    _parent: true
                } : undefined
            }
        });
    }

    async generateBasicTableInHsBox(
        devices: ObjectItem[],
        itemName: string,
        user?: UserEntity,
        path?: string,
        includeParentSubsystem?: string | { header: string, subsystem: string },
        includeSubsystemName?: string | { header: string, cell: (subsystem: string) => string; }
    ): Promise<HsTableBox> {
        const table = await this.generateBasicTable(devices, itemName, user, path, includeParentSubsystem, includeSubsystemName);
        return {
            ...table,
            type: BOX_TYPE.HsTableBox,
            stateTimelineBox: await HealthStatusTimelineBoxFactory.createForSingleType(devices.map(d => d.item_id), StatusType.HEALTH, undefined, undefined, undefined, undefined, undefined, undefined, this.request?.headers?.['x-timezone'] as string)
        };
    }

    async generateBasicTable(
        devices: ObjectItem[],
        itemName: string,
        user?: UserEntity,
        path?: string,
        includeParentSubsystem?: string | { header: string, subsystem: string },
        includeSubsystemName?: string | { header: string, cell: (subsystem: string) => string; }
    ): Promise<TableBox> {
        if (typeof includeSubsystemName === "string") {
            includeSubsystemName = {
                header: includeSubsystemName,
                cell: (subsystem) => `${subsystem[0].toUpperCase()}${subsystem.slice(1).toLowerCase()}`,
            };
        }

        if (this.request) {
            devices = await ACLCheck.filterObjectItemsWithGroups(await this.getAclGroups(), devices);
        }

        const statusReasonColumn = "Status Reason";

        let rows = [];
        let header: HeaderDefinition[] = includeParentSubsystem ? [
            { value: 'Status', styleClass: TABLE_STYLE_CLASS.healthStatus },
            { value: (typeof includeParentSubsystem === "string")
                    ? String(includeParentSubsystem[0]).toUpperCase() + String(includeParentSubsystem).slice(1)
                    : includeParentSubsystem.header
            },
            { value: itemName },
            { value: 'Last update', number: true, unit: UNIT.timestamp },
            { value: statusReasonColumn, trim: true, trimLength: 80 }
        ] : [
            { value: 'Status', styleClass: TABLE_STYLE_CLASS.healthStatus },
            { value: itemName },
            { value: 'Last update', number: true, unit: UNIT.timestamp },
            { value: statusReasonColumn, trim: true, trimLength: 80 }
        ];

        if (this.deviceAliasColumn) {
            header = includeParentSubsystem ? [
                { value: 'Status', styleClass: TABLE_STYLE_CLASS.healthStatus },
                { value: (typeof includeParentSubsystem === "string")
                    ? String(includeParentSubsystem[0]).toUpperCase() + String(includeParentSubsystem).slice(1)
                    : includeParentSubsystem.header
                },
                { value: "Alias" },
                { value: itemName },
                { value: 'Last update', number: true, unit: UNIT.timestamp },
                { value: statusReasonColumn, trim: true, trimLength: 80 }
            ] : [
                { value: 'Status', styleClass: TABLE_STYLE_CLASS.healthStatus },
                { value: "Alias" },
                { value: itemName },
                { value: 'Last update', number: true, unit: UNIT.timestamp },
                { value: statusReasonColumn, trim: true, trimLength: 80 }
            ];
        }

        if (includeSubsystemName) {
            header.splice(1, 0, { value: includeSubsystemName.header });
        }

        let hsTable = new Table();
        for (const columnHeader of header) {
            hsTable.addHeader(columnHeader);
        }

        const url = new URL();

        const score = HealthStatus.getScoreForSorting();

        for (const device of devices) {

            let status: Status = STATUS.UNDEFINED;
            let last_update;
            if (!('health_status' in device) || device.health_status === null || device.health_status.length === 0) {
                continue;
            }
            let hs: HealthStatusEntity = device.health_status.find(hs => hs.type === "health");    // taking the first element should be enough selecting based on type anyway
            if (hs && score[hs.status] > score[status]) {
                status = HealthStatus.transformEntityStatus(hs.status);
                last_update = hs.updatedAt !== null && hs.updatedAt !== undefined ? hs.updatedAt : null;
            }


            // Bleedthrough is disabled - we don't want child status to affect parent
            //for (const child of device.children) {
            //    if (child._child.health_status) {
            //        if (score[child._child.health_status.status] > score[status]) {
            //            status = this.transformEntityStatus(child._child.health_status.status);
            //            last_update = device.health_status.updatedAt;
            //        }
            //    }
            //}

            let statusReason = hs ? hs.data : '';
            //console.log(JSON.stringify(device, null,2));;
            if (device.hostcfg_relations && device.hostcfg_relations.find(hostcfg => hostcfg._hostcfg.disabled === true)) {
                // checks if device is disabled
                status = STATUS.UNKNOWN;
                statusReason = 'Device is disabled';
            } else if (device.hostcfg_relations && device.hostcfg_relations.find(hostcfg => hostcfg._hostcfg.ignore_health_status === true)) {
                status = STATUS.IGNORED;
                const hostcfg = device.hostcfg_relations.find(hostcfg => hostcfg._hostcfg.ignore_health_status === true);
                statusReason = hostcfg._hostcfg.ignore_health_status_reason ? `Ignored: ${hostcfg._hostcfg.ignore_health_status_reason}` : 'Status is ignored';
            } else if (status !== STATUS.CRITICAL && (new Date().getTime() - new Date(last_update).getTime() >= this.LAST_DATA_UPDATE_LIMIT)) {//(!last_update || (last_update && last_update))) {
                status = STATUS.UNKNOWN;
                statusReason = 'No current data';
            }
            const connectionStatus = device.health_status.find(hs => hs.type === "connection");
            if (connectionStatus && connectionStatus?.status === STATUS.CRITICAL) {
                status = STATUS.UNKNOWN;
            }

            //if (status === STATUS.OK) {
            //    statusReason = '';
            //}
            //status = STATUS.IGNORED;
            let parentRow = {};

            if (includeParentSubsystem) {
                const subsystem = (typeof includeParentSubsystem === "string")
                    ? includeParentSubsystem
                    : includeParentSubsystem.subsystem;
                const parent = device.parents.find(p => p._parent.subsystem === subsystem);
                if (parent) {
                    parentRow = {
                        order: 1,
                        value: parent._parent.label,
                        url: URL.generate(device.hw_type, subsystem, parent.parent, undefined, undefined, path)
                    }
                }
            }

            let defaultRows = includeParentSubsystem ? [
                { order: 0, value: status, bgStatus: status },
                parentRow,
                { order: 2, value: device.label, url: url.generateFromObject(device, 'health-status', path, user, null, device.subsystem === "device" ? 'health-status' : undefined) },
                { order: 3, value: last_update ? new Date(last_update).getTime() / 1000 : null },
                { order: 4, value: statusReason }
            ] : [
                { order: 0, value: status, bgStatus: status },
                { order: 1, value: device.label, url: url.generateFromObject(device, 'health-status', path, user, null, device.subsystem === "device" ? 'health-status' : undefined) },
                { order: 2, value: last_update ? new Date(last_update).getTime() / 1000 : null },
                { order: 3, value: statusReason }
            ];
            if (this.linkToItem) {
                defaultRows = includeParentSubsystem ? [
                    { order: 0, value: status, bgStatus: status },
                    parentRow,
                    { order: 2, value: device.label, url: url.generateFromObject(device, 'health-status', path, user, null, device.subsystem === "device" ? 'health-status' : undefined) },
                    { order: 3, value: last_update ? new Date(last_update).getTime() / 1000 : null },
                    { order: 4, value: statusReason }
                ] : [
                    { order: 0, value: status, bgStatus: status },
                    { order: 1, value: device.label, url: url.generateFromObject(device, 'health-status', path, user, null, device.subsystem === "device" ? 'health-status' : undefined) },
                    { order: 2, value: last_update ? new Date(last_update).getTime() / 1000 : null },
                    { order: 3, value: statusReason }
                ];
            }
            if (this.deviceAliasColumn) {
                let id = "";
                let label = "";

                if (device.hostcfg_relations && device.hostcfg_relations[0]._hostcfg) {
                    let hstcfg_id = device.hostcfg_relations[0]._hostcfg.hostcfg_id;
                    label = device.hostcfg_relations[0]._hostcfg.label;
                    id = hstcfg_id;
                }

                defaultRows = includeParentSubsystem ? [
                    { order: 0, value: status, bgStatus: status },
                    parentRow,
                    { order: 2, value: label, url: url.generateFromObject(device, 'health-status', path, user, null, device.subsystem === "device" ? 'health-status' : undefined) },
                    { order: 3, value: device.label, url: url.generateFromObject(device, 'health-status', path, user, null, device.subsystem === "device" ? 'health-status' : undefined) },
                    { order: 4, value: last_update ? new Date(last_update).getTime() / 1000 : null },
                    { order: 5, value: statusReason }
                ] : [
                    { order: 0, value: status, bgStatus: status },
                    { order: 1, value: label, url: url.generateFromObject(device, 'health-status', path, user, null, device.subsystem === "device" ? 'health-status' : undefined) },
                    { order: 2, value: device.label, url: url.generateFromObject(device, 'health-status', path, user, null, device.subsystem === "device" ? 'health-status' : undefined) },
                    { order: 3, value: last_update ? new Date(last_update).getTime() / 1000 : null },
                    { order: 4, value: statusReason }
                ];
                if (this.linkToItem) {
                    defaultRows = includeParentSubsystem ? [
                        { order: 0, value: status, bgStatus: status },
                        parentRow,
                        { order: 2, value: label, url: this.clickableAlias ? url.generateFromObject(device, 'health-status', path, user, null, device.subsystem === "device" ? 'health-status' : undefined) : "" },
                        { order: 3, value: device.label, url: url.generateFromObject(device, 'health-status', path, user, null, device.subsystem === "device" ? 'health-status' : undefined) },
                        { order: 4, value: last_update ? new Date(last_update).getTime() / 1000 : null },
                        { order: 5, value: statusReason }
                    ] : [
                        { order: 0, value: status, bgStatus: status },
                        { order: 1, value: label, url: this.clickableAlias ? url.generateFromObject(device, 'health-status', path, user, null, device.subsystem === "device" ? 'health-status' : undefined) : "" },
                        { order: 2, value: device.label, url: url.generateFromObject(device, null, path, user, null, device.subsystem === "device" ? 'health-status' : undefined) },
                        { order: 3, value: last_update ? new Date(last_update).getTime() / 1000 : null },
                        { order: 4, value: statusReason }
                    ];
                }
            }
            if (includeSubsystemName) {
                defaultRows.splice(1, 0, { value: includeSubsystemName.cell(device.subsystem) });
            }

            rows.push(defaultRows);

        }

        //rows.sort((a, b) => (score[a[0].value] < score[b[0].value] ? 1 : -1));

        rows.sort(function (a, b) {
            let aliasScore = (b[1].value as string).localeCompare((a[1].value as string), undefined, { numeric: true, sensitivity: 'base' });
            let aScore = score[a[0].value];
            let bScore = score[b[0].value];
            if (aScore > (bScore + aliasScore)) {
                return -1;
            } else if (aScore == (bScore + aliasScore)) {
                return aliasScore ? -1 : 1;
            } else {
                return 1;
            }
        });

        //rows.sort((a, b) => ((score[a[0].value] < score[b[0].value]) ? 1 : -1));
        hsTable.addRows(rows);
        hsTable.setReload(5);

        return hsTable.generateBox();
    }

    async getDeviceSubsystems(device_id: string, subsystems?: string[]) {
        const items = await this.objectItemsRepository.find({
            where: {
                parents: {
                    parent: device_id
                },
                subsystem: subsystems ? In(subsystems) : In(['node', 'drive', 'port', 'pool', 'volume', 'vdc'])
            }, relations: {
                parents: true,
                health_status: true
            }
        });
        let hsTable = new Table()
            .addHeader({ value: 'Status', styleClass: TABLE_STYLE_CLASS.healthStatus })
            .addHeader({ value: 'Subsystem' })
            .addHeader({ value: 'Name' })
            .addHeader({ value: 'Last update', number: true, unit: UNIT.timestamp })
            .addHeader({ value: 'Status reason', trim: true, trimLength: 80 });


        for (const item of items) {
            if (!('health_status' in item) || item.health_status === null || item.health_status.length === 0) {
                continue;
            }
            let hs = item.health_status.find(hs => hs.type === "health");
            //console.log(item.health_status.status);
            //console.log(item.health_status.status + " " + item.subsystem + " " + item.label + " " + lastTimestamps[item.item_id] + " " + item.health_status.data);
            if (hs) {
                hsTable.addRow([
                    { order: 0, value: hs ? hs.status : STATUS.UNKNOWN, bgStatus: hs ? hs.status : STATUS.UNKNOWN },
                    { order: 1, value: item.subsystem },
                    { order: 2, value: item.label },
                    { order: 3, value: hs.updatedAt !== null ? new Date(hs.updatedAt).getTime() / 1000 : 'unknown' },
                    { order: 4, value: hs ? hs.data : '' }
                ]);
            }
        }
        //cconsole.log(hsTable.generateBox);
        hsTable.setReload(5);
        return hsTable.generateBox();
    }

    /**
    * Creates health status history table
    * @param {string} _class
    * @param {string} subsystem
    * @param {string} hwType
    */
    async getHistory(_class: ClassKey, subsystem: string, hwType?: HwTypeKey, itemLabel?: string) {
        let where = {
            hw_type_entity: {
                class: _class
            },
            subsystem: subsystem
        };
        if (hwType) {
            where['hw_type'] = hwType;
        }
        let items = await this.objectItemsRepository.find({
            where: where,
            relations: {
                hw_type_entity: true,
                health_status_history: true
            },
            take: 50
        });

        // ACL filter
        if (this.request) {
            items = await ACLCheck.filterObjectItemsWithRequest(this.request, items);
        }

        let historyTable = new Table()
            .addHeader({ value: 'Status', styleClass: TABLE_STYLE_CLASS.healthStatus })
            .addHeader({ value: itemLabel ? itemLabel : 'Name' })
            .addHeader({ value: 'Type' })
            .addHeader({ value: 'Created', number: true, unit: UNIT.timestamp })
            .addHeader({ value: 'Ended', number: true, unit: UNIT.timestamp })
            .addHeader({ value: 'Duration (hours)', number: true })
            .addHeader({ value: 'Status reason', trim: true, trimLength: 80 });

        for (const item of items) {
            if (item.health_status_history) {
                for (const history of item.health_status_history) {
                    if (history.silent) {
                        continue;
                    }
                    const created = history.createdAt.getTime() / 1000;
                    const ended = history.endedAt ? history.endedAt.getTime() / 1000 : undefined;

                    historyTable.addRow([
                        { order: 0, value: history.status, bgStatus: history.status },
                        { order: 1, value: item.label, url: URL.generate(item.hw_type, 'health-status', item.item_id) },
                        { order: 2, value: history.type },
                        { order: 3, value: created },
                        { order: 4, value: ended },
                        { order: 5, value: ended ? Math.floor((ended - created) / 60 / 60) : Math.floor(((new Date().getTime() / 1000) - created) / 60 / 60) },
                        { order: 6, value: history.reason ? history.reason : '' }
                    ]);
                }
            }
        }

        historyTable.sortByIndex(3);

        return historyTable.generateBox();

    }
    getMirrors() {
        return new MirrorBox();
    }

    getSnapshots() {
        return new SnapshotBox();
    }

    async getSnapshotsById(item_id: string): Promise<SnapshotBox> {
        const snapshots = await this.snapshotRepository.find({
            where: {
                source_hostcfg_id: item_id
            },
            relations: {
                _source_hostcfg: true,
                _source_item: true,
                _target_item: true,
            }
        });

        if (snapshots.length) {
            const snapshotBox = new SnapshotBox();
            snapshotBox.snapshots = HealthStatusMirrorService.mapSnapshots(snapshots).snapshots;
            return snapshotBox;
        }

        return null;
    }

    async getMirrorsById(item_id: string) {
        const mirrors = await this.mirrorRelRepository.find({
            where: [
                {
                    source_hostcfg_id: item_id
                },
                {
                    target_hostcfg_id: item_id
                }
            ],
            relations: {
                _consistency_group: true,
                _sourceMirror: {
                    _item: true
                },
                _targetMirror: {
                    _item: true
                }
            }
        });

        if (mirrors.length) {
            const mirrorBox = new MirrorBox();
            mirrorBox.mirrors = HealthStatusMirrorService.mapMirrors(mirrors);
            return mirrorBox;
        }
        return null;
    }

    async getGlobalStatus(_class: string = undefined, _hwType: string = undefined, statusSubsystems: string[] = undefined, customIDs?: string[]): Promise<DeviceStatusBody[]> {

        let statusDefinitions: IStatusDefinition;
        if (!statusSubsystems) {
            statusDefinitions = getStatusDefinitions(_class, _hwType);
            statusSubsystems = Object.values(statusDefinitions).map(definition => definition.explicit);
        }

        const hsTableDump: HealthStatusEntity[] = await this.healthstatusRepository.find({
            where: {
                _item: {
                    subsystem: customIDs ? undefined : In(statusSubsystems),
                    item_id: customIDs ? In(customIDs) : undefined,
                    hw_type: Not(In(['linux', 'windows', 'docker', 'solaris', 'as400'])) //architecture service agentHwTypes
                }
            },
            relations: {
                _item: {
                    hw_type_entity: {
                        _class: true
                    },
                    hostcfg_relations: {
                        _hostcfg: true
                    }
                }
            },
        });
        //console.log(JSON.stringify(lol,undefined,2));

        const ids = (hsTableDump.map(hs => hs.item_id));
        const uniqueIds = ids.filter((value, index) => ids.indexOf(value) === index);
        const groupIds = await this.getAclGroups();
        const cleanItemIds = customIDs ? customIDs :
            (groupIds !== undefined ? await ACLCheck.filterItemIdsByRating(groupIds, uniqueIds, [ITEM_STATUS.granted]) : []);

        let statuses: DeviceStatusBody[] = [];
        for (const item_id of cleanItemIds) {
            const deviceStatuses: HealthStatusEntity[] = hsTableDump.filter(value => value.item_id === item_id);

            if (!deviceStatuses || deviceStatuses.length < 1) {
                continue;
            }

            const device: ObjectItem = deviceStatuses[0]._item;

            if (statusDefinitions && statusDefinitions[device.hw_type]?.explicit !== device.subsystem) {
                continue;
            }

            const hostcfg = device?.hostcfg_relations[0]?._hostcfg;
            let deviceStatus: DeviceStatusBody = {
                id: item_id,
                health: STATUS.UNDEFINED,
                connection: STATUS.UNDEFINED,
                data: STATUS.UNDEFINED,
                ping: STATUS.UNDEFINED,
                healthUpdatedAt: null,
                connectionUpdatedAt: null,
                dataUpdatedAt: null,
                name: device.label,
                class: device.hw_type_entity._class.label ? device.hw_type_entity._class.label : "unknown",
                hwTypeLabel: device.hw_type_entity.label ? device.hw_type_entity.label : device.hw_type,
                hwType: device.hw_type,
                subsystem: device.subsystem,
                parent: hostcfg ? hostcfg.label : "",
                reason: "",
                link: (hostcfg && hostcfg.data['managementUrl']) ? hostcfg.data['managementUrl'] : undefined,
                ignored: hostcfg?.ignore_health_status,
                ignore_reason: hostcfg?.ignore_health_status_reason,
            };

            const statusTypes = ['health', 'connection', 'data'];
            for (const statusType of statusTypes) {
                const currentDeviceStatus = deviceStatuses.find(s => s.type === statusType);

                // checks if device is disabled
                if (device.hostcfg_relations && device.hostcfg_relations.find(hostcfg => hostcfg._hostcfg.disabled === true)) {
                    deviceStatus.health = STATUS.UNKNOWN;
                    deviceStatus.data = STATUS.UNKNOWN;
                    deviceStatus.connection = STATUS.UNKNOWN;
                    deviceStatus.reason = 'Device is disabled';
                    continue;
                }

                if (currentDeviceStatus) {
                    deviceStatus[statusType] = currentDeviceStatus?.status ? currentDeviceStatus.status : STATUS.UNKNOWN;
                    deviceStatus[`${statusType}UpdatedAt`] = currentDeviceStatus?.updatedAt !== null ? currentDeviceStatus.updatedAt : null;
                    if (deviceStatus[statusType] !== STATUS.CRITICAL && this.isLastUpdateOld(deviceStatus[`${statusType}UpdatedAt`])) {
                        deviceStatus[statusType] = STATUS.UNKNOWN;
                    }
                    if (deviceStatus[statusType] !== STATUS.OK) {
                        deviceStatus.reason += currentDeviceStatus?.data ? currentDeviceStatus?.data + "\n" : "\n";
                    }
                }

                if (statusType === "health" && statusDefinitions && statusDefinitions[deviceStatus.hwType].calculated) {
                    const childrenHealth: ObjectItem[] = await this.objectItemsRepository.find({
                        where: {
                            parents: {
                                _parent: {
                                    item_id: deviceStatus.id
                                }
                            },
                            subsystem: In(statusDefinitions[deviceStatus.hwType].calculated),
                            health_status: {
                                type: In([StatusType.HEALTH]),
                            },
                        },
                        relations: {
                            parents: {
                                _parent: true
                            },
                            health_status: true
                        }
                    });

                    for (const child of childrenHealth) {
                        if ('health_status' in child && child.health_status && child.health_status.length) {
                            if (!deviceStatus.health || deviceStatus.health === STATUS.UNDEFINED) {
                                deviceStatus.health = child.health_status[0].status;
                                deviceStatus.healthUpdatedAt = child.health_status[0].updatedAt;
                            }
                            let currentHS = child.health_status[0];
                            if (currentHS && (currentHS?.status === STATUS.CRITICAL || currentHS?.status === STATUS.WARNING)) {
                                if (deviceStatus.health !== STATUS.CRITICAL) {
                                    deviceStatus.health = currentHS.status;
                                    deviceStatus.healthUpdatedAt = currentHS.updatedAt;
                                }
                                const detail = typeof currentHS.data === 'string' ? currentHS.data.trim() : '';
                                const reason = detail || `${child.subsystem}: ${currentHS.status === STATUS.CRITICAL ? 'Critical' : 'Warning'}`;
                                if (!deviceStatus.reason.split('\n').includes(reason)) {
                                    deviceStatus.reason += `${reason}\n`;
                                }
                            }
                        }
                    }
                    if (deviceStatus.health !== STATUS.CRITICAL && this.isLastUpdateOld(deviceStatus.healthUpdatedAt)) {
                        deviceStatus.health = STATUS.UNKNOWN;
                    }
                }

                if (deviceStatus.connection === STATUS.CRITICAL) {
                    deviceStatus.health = STATUS.UNKNOWN;
                }

                if (deviceStatus.ignored) {
                    deviceStatus.health = STATUS.IGNORED;
                    deviceStatus.data = STATUS.IGNORED;
                    deviceStatus.connection = STATUS.IGNORED;
                    deviceStatus.reason = deviceStatus.reason;
                    deviceStatus.ignore_reason = deviceStatus.ignore_reason;
                }
            }

            //console.log(JSON.stringify(deviceStatus,undefined,2));

            let url;
            const idClasses = [classDefinitionLabel[ClassKey.STORAGE], classDefinitionLabel[ClassKey.SAN], classDefinitionLabel[ClassKey.SERVERSP], classDefinitionLabel[ClassKey.BACKUP], classDefinitionLabel[ClassKey.TAPE]];
            if (idClasses.includes(deviceStatus.class)) {
                url = URL.generate(deviceStatus.hwType, 'health-status', deviceStatus.id);
            } else {
                // :(
                if (classDefinitionLabel[ClassKey.SERVERSP] && deviceStatus.hwType == "hpeoneview") {
                    url = URL.generate(deviceStatus.hwType, 'global-health-status');
                } else {
                    url = URL.generate(deviceStatus.hwType, 'health-status');
                }
            }
            deviceStatus.url = url;
            statuses.push(deviceStatus);
        }

        return statuses;
    }


    async getGlobalStatusHsBox(type: 'all' | 'Health' | 'Connection' | 'Data' | 'Ping' = 'all', deviceStatuses: DeviceStatusBody[], unifiedDevices: boolean = true, addLegend: boolean = false): Promise<HsTableBox> {
        const timezone = this.request?.headers?.['x-timezone'] as string;
        return {
            ...HealthStatus.getGlobalStatusTable(type, deviceStatuses, unifiedDevices),
            type: BOX_TYPE.HsTableBox,
            legendBox: HealthStatus.getLegendBox(type),
            stateTimelineBox: type === 'all'
                ? await HealthStatusTimelineBoxFactory.createAllTypesForItemIds(deviceStatuses.map(ds => ds.id), undefined, undefined, undefined, undefined, undefined, undefined, timezone)
                : await HealthStatusTimelineBoxFactory.createForItemIds(deviceStatuses.map(ds => ds.id), [type.toLocaleLowerCase() as StatusType], undefined, undefined, undefined, undefined, undefined, undefined, timezone),
        };
    }

    static getGlobalStatusTable(type: 'all' | 'Health' | 'Connection' | 'Data' | 'Ping' = 'all', deviceStatuses: DeviceStatusBody[], unifiedDevices: boolean = true) {
        let rows = [];
        let header;
        if (type !== 'all') {
            header = [
                { value: type, styleClass: TABLE_STYLE_CLASS.healthStatus },
                { value: 'Last update', number: true, unit: UNIT.timestamp },
                { value: "Name" },
                { value: "Parent" },
                { value: "Class" },
                { value: "HW Type" },
                { value: "Mgmt" },
                { value: 'Status reason', trim: true, trimLength: 80 }
            ];
        } else {
            if (unifiedDevices) {
                header = [
                    { value: 'Health', styleClass: TABLE_STYLE_CLASS.healthStatus },
                    { value: 'Connection', styleClass: TABLE_STYLE_CLASS.healthStatus },
                    { value: 'Data', styleClass: TABLE_STYLE_CLASS.healthStatus },
                    //{ value: 'Last Health update', number: true, unit: UNIT.timestamp },
                    //{ value: 'Last Connection update', number: true, unit: UNIT.timestamp },
                    { value: 'Last Data update', number: true, unit: UNIT.timestamp },
                    { value: "Name" },
                    { value: "HW Type" },
                    { value: "Mgmt" },
                    { value: 'Status reason', trim: true, trimLength: 80 }
                ];
            } else {
                header = [
                    { value: 'Health', styleClass: TABLE_STYLE_CLASS.healthStatus },
                    { value: 'Connection', styleClass: TABLE_STYLE_CLASS.healthStatus },
                    { value: 'Data', styleClass: TABLE_STYLE_CLASS.healthStatus },
                    //{ value: 'Last Health update', number: true, unit: UNIT.timestamp },
                    //{ value: 'Last Connection update', number: true, unit: UNIT.timestamp },
                    //{ value: 'Last Data update', number: true, unit: UNIT.timestamp },
                    { value: "Name" },
                    { value: "Parent" },
                    { value: "Class" },
                    { value: "HW Type" },
                    { value: "Mgmt" },
                    { value: 'Status reason', trim: true, trimLength: 80 }
                ];
            }
        }

        let hsTable = new Table();
        for (const columnHeader of header) {
            hsTable.addHeader(columnHeader);
        }
        const score = HealthStatus.getScoreForSorting();

        for (const deviceStatus of deviceStatuses) {
            if (deviceStatus.ignored) {
                continue;
            }
            let defaultRow;
            if (type !== 'all') {
                const lcType = type.toLocaleLowerCase();
                const displayReason = (deviceStatus[lcType] === STATUS.OK ? "" : deviceStatus.reason);

                defaultRow = [
                    { order: 0, value: [deviceStatus[lcType]], bgStatus: deviceStatus[lcType] },
                    { order: 1, value: deviceStatus[`${lcType}UpdatedAt`] ? new Date(deviceStatus[`${lcType}UpdatedAt`]).getTime() / 1000 : null },
                    { order: 2, value: deviceStatus.name, url: deviceStatus.url },
                    { order: 3, value: deviceStatus.parent, url: deviceStatus.url },
                    { order: 4, value: deviceStatus.class },
                    { order: 5, value: deviceStatus.hwTypeLabel },
                    { order: 6, value: deviceStatus.link ? 'link' : '', url: deviceStatus.link ? deviceStatus.link : ' ' },
                    { order: 7, value: displayReason }
                ];
            } else {
                if (unifiedDevices) {
                    defaultRow = [
                        { order: 0, value: [deviceStatus.health], bgStatus: deviceStatus.health },
                        { order: 1, value: [deviceStatus.connection], bgStatus: deviceStatus.connection },
                        { order: 2, value: [deviceStatus.data], bgStatus: deviceStatus.data },
                        //{ order: 3, value: deviceStatus.healthUpdatedAt ? new Date(deviceStatus.healthUpdatedAt).getTime() / 1000 : null },
                        //{ order: 5, value: deviceStatus.lastConnection ? new Date(deviceStatus.lastConnection).getTime() / 1000 : null },
                        { order: 3, value: deviceStatus.dataUpdatedAt ? new Date(deviceStatus.dataUpdatedAt).getTime() / 1000 : null },
                        { order: 4, value: deviceStatus.name, url: deviceStatus.url },
                        { order: 6, value: deviceStatus.hwTypeLabel },
                        { order: 7, value: deviceStatus.link ? 'link' : '', url: deviceStatus.link ? deviceStatus.link : ' ' },
                        { order: 8, value: deviceStatus.reason }
                    ];
                } else {
                    defaultRow = [
                        { order: 0, value: [deviceStatus.health], bgStatus: deviceStatus.health },
                        { order: 1, value: [deviceStatus.connection], bgStatus: deviceStatus.connection },
                        { order: 2, value: [deviceStatus.data], bgStatus: deviceStatus.data },
                        { order: 3, value: deviceStatus.name, url: deviceStatus.url },
                        { order: 4, value: deviceStatus.parent, url: deviceStatus.url },
                        { order: 5, value: deviceStatus.class },
                        { order: 6, value: deviceStatus.hwTypeLabel },
                        { order: 7, value: deviceStatus.link ? 'link' : '', url: deviceStatus.link ? deviceStatus.link : ' ' },
                        { order: 8, value: deviceStatus.reason }
                    ];
                }
            }

            rows.push(defaultRow);

        }


        if (type !== 'all') {
            rows.sort(function (a, b) {
                let aliasScore = (b[2].value[0] as string).localeCompare((a[2].value[0] as string), undefined, { numeric: true, sensitivity: 'base' });
                let aScore = score[a[0].value[0]];
                let bScore = score[b[0].value[0]];
                if (aScore > (bScore + aliasScore)) {
                    return -1;
                } else if (aScore == (bScore + aliasScore)) {
                    return aliasScore ? -1 : 1;
                } else {
                    return 1;
                }
            });
            rows.sort((a, b) => ((score[a[0].value[0]] < score[b[0].value[0]]) ? 1 : -1));
        } else {
            const labelIndex = unifiedDevices ? 4 : 3;
            rows.sort(function (a, b) {
                let aliasScore = (a[labelIndex].value[0] as string).localeCompare((b[labelIndex].value[0] as string), undefined, { numeric: true, sensitivity: 'base' });
                let aScore = (score[a[0].value[0]] + score[a[1].value[0]] + score[a[2].value[0]]);
                let bScore = (score[b[0].value[0]] + score[b[1].value[0]] + score[b[2].value[0]]);

                return aScore > (bScore + aliasScore) ? -1 : 1;
            });
        }

        hsTable.addRows(rows);
        hsTable.setReload(5);
        hsTable.setBoxExport("health-status");
        return hsTable.generateBox();
    }


    async getCustomStatusTableHsBox(_class: string, _hwType: string, _subsystem: string): Promise<HsTableBox> {
        const deviceStatuses: DeviceStatusBody[] = await this.getGlobalStatus(_class, _hwType, [_subsystem]);

        // NOTE TODO: change this call?
        // Used only to get server health state
        // NOTE: make more customizable
        let devices = await this.hsQueryFrame({
            subsystem: _subsystem,
            hw_type_entity: {
                class: _class.toLowerCase()
            },
            hw_type: _hwType
        });

        let idServerState = {};
        devices.forEach(function (item) {
            idServerState[item.item_id] = item.health_status;
        });

        let hsTable = new Table();
        let rows = [];

        let header = [
            { value: 'Health', styleClass: TABLE_STYLE_CLASS.healthStatus },
            { value: 'Connection', styleClass: TABLE_STYLE_CLASS.healthStatus },
            { value: 'Data', styleClass: TABLE_STYLE_CLASS.healthStatus },
            { value: 'Server' },
            { value: 'State' },
            { value: 'Last update', number: true, unit: UNIT.timestamp },
            { value: 'Status reason', trim: true, trimLength: 80 }
        ];

        for (const columnHeader of header) {
            hsTable.addHeader(columnHeader);
        }

        function isAgentItemId(IdToCheck: string): boolean {
            const agentPrefixes: string[] = [
                'Linux_',
                'power_',
                'cloud_power_',
                'skytap_',
                'Solaris_',
                'domain_',
                'as400_',
            ];
            for (let agentPrefix of agentPrefixes) {
                if (IdToCheck.startsWith(agentPrefix)) {
                    return true;
                }
            }
            return false;
        }

        for (const deviceStatus of deviceStatuses) {

            if (!(deviceStatus.hwType == _hwType)) {
                // some issue in loaded device statuses
                continue;
            }

            //if (isAgentItemId(deviceStatus.id)) {
            //    continue;
            //}

            let serverState = "";
            if (deviceStatus.id in idServerState) {
                serverState = idServerState[deviceStatus.id][0].data;
            }

            // Keep time of the last data update (health as backup) for now.
            let lastUpdate = deviceStatus.dataUpdatedAt ? deviceStatus.dataUpdatedAt : deviceStatus.healthUpdatedAt;

            let lastUpdateDate = lastUpdate ? new Date(lastUpdate).getTime() / 1000 : null;

            // Custom message check
            // HMC message - add link to enable data collection
            let statusRow = {};
            if (/Long term monitor is not enabled/.test(deviceStatus.reason)) {
                statusRow = { order: 6, value: [deviceStatus.reason.replace(/\.?\s*?(\n\s*)?$/, ""), "follow documentation to enable it."], url: [null, 'https://xormon.com/IBM-Power-monitoring-installation.php'] };
            } else {
                statusRow = { order: 6, value: deviceStatus.reason };
            }

            let defaultRow = [
                { order: 0, value: [deviceStatus.health, ` - ${deviceStatus.healthUpdatedAt}`], bgStatus: deviceStatus.health },
                { order: 1, value: [deviceStatus.connection, ` - ${deviceStatus.connectionUpdatedAt}`], bgStatus: deviceStatus.connection },
                { order: 2, value: [deviceStatus.data, ` - ${deviceStatus.dataUpdatedAt}`], bgStatus: deviceStatus.data },
                { order: 3, value: deviceStatus.name, url: URL.generate(_hwType, _subsystem, deviceStatus.id) },
                { order: 4, value: serverState },
                { order: 5, value: lastUpdateDate },
                statusRow // order 6, change to value only
            ];

            rows.push(defaultRow);

        }


        const score = HealthStatus.getScoreForSorting();
        score.ok = 2;
        score.unknown = 0;
        score.ignored = 0;
        score.undefined = 0;

        rows.sort(function (a, b) {
            let aliasScore = (a[3].value[0] as string).localeCompare((b[3].value[0] as string), undefined, { numeric: true, sensitivity: 'base' });
            let aScore = (score[a[0].value[0]] + score[a[1].value[0]] + score[a[2].value[0]]);
            let bScore = (score[b[0].value[0]] + score[b[1].value[0]] + score[b[2].value[0]]);

            return aScore > (bScore + aliasScore) ? -1 : 1;
        });

        hsTable.addRows(rows);
        hsTable.setReload(5);
        return {
            ...hsTable.generateBox(),
            type: BOX_TYPE.HsTableBox,
            legendBox: undefined,
            stateTimelineBox: await HealthStatusTimelineBoxFactory.createAllTypesForItemIds(deviceStatuses.map(ds => ds.id), undefined, undefined, undefined, undefined, undefined, undefined, this.request?.headers?.['x-timezone'] as string)
        };
    }


    //Lazy tabs were considered, but I found them unnecessary as it would call the same query anyway
    async getGlobalStatusPage(): Promise<Page> {

        let page: Page = {
            title: "Global status",
            tabs: [],
        };

        const help = {
            text: 'How it works?',
            url: 'https://xormon.com/healthstatus.php'
        };
        let statuses: DeviceStatusBody[] = await this.getGlobalStatus();
        page.tabs.push({
            title: 'Summary',
            content: [await this.getGlobalStatusHsBox('all', statuses, false, true)],
            help: help
        });
        page.tabs.push({
            title: 'Health',
            content: [await this.getGlobalStatusHsBox("Health", statuses, false, true)],
            help: help
        });
        page.tabs.push({
            title: 'Connection',
            content: [await this.getGlobalStatusHsBox("Connection", statuses, false, true)],
            help: help
        });
        page.tabs.push({
            title: 'Data',
            content: [await this.getGlobalStatusHsBox("Data", statuses, false, true)],
            help: help
        });

        page.tabs.push({
            title: 'Ping',
            content: [
                HealthStatus.getLegendBox("Ping"),
                (await this.getPingStatusTable()),
                {
                    type: BOX_TYPE.HtmlTextBox,
                    html: `Select VMs to be ping via setting up "<a href="https://xormon.com/ping-test.php" target="_blank">Ping</a>" alerting rules: UI &#10145; settings &#10145; Alerting &#10145; <a href="/settings/tools/alerting">Ping</a>
                      <br>
                      To exclude hosts and networks, use "Exclude" rules in each configured alert.
                      `
                } as HtmlTextBox,
            ],
            help: {
                text: "How it works?",
                url: 'https://xormon.com/ping-test.php'
            }
        });
        const osStatusPPage = await new LinuxStatusPage(null, this.request).getPage(true);
        page.tabs.push({
            title: 'OS Agent',
            content: osStatusPPage.tabs[0].content,
        });

        return page;
    }

    public static getLegendBox(type: 'all' | 'Health' | 'Connection' | 'Data' | 'Ping' = 'all') {
        let healthStatusLegendBox: LegendBox = {
            type: BOX_TYPE.LegendBox,
            sections: [
                {
                    label: "Health Status",
                    items: [
                        {
                            label: 'Critical',
                            color: COLORS[StatusEntity.ERROR],
                        },
                        {
                            label: 'Warning',
                            color: COLORS[StatusEntity.WARNING],
                        },
                        {
                            label: 'Unknown',
                            color: COLORS[StatusEntity.UNKNOWN],
                        },
                        {
                            label: 'OK',
                            color: COLORS[StatusEntity.OK],
                        },
                        {
                            label: 'Undefined',
                            color: COLORS[StatusEntity.IGNORED],
                        },
                    ],
                },
            ],
            description: {
                type: BOX_TYPE.HtmlTextBox,
                html: '',
            }
        };

        let descriptions = {
            'all': `
                    <b>Health</b><br>
                    The status reported by the device itself.
                    <br>
                    <b>Connection</b><br>
                    Communication status between OpenStorMon and the device
                    <br>
                    <b>Data</b><br>
                    Shows whether the device is sending data and indicates whether the data is current.`,
            'Health': `
                    <b>Health</b><br>
                    The status reported by the device itself.
                    <br>
                    `,
            'Connection': `
                    <b>Connection</b><br>
                    Communication status between OpenStorMon and the device
                    <br>
                    `,
            'Data': `
                    <b>Data</b><br>
                    Shows whether the device is sending data and indicates whether the data is current.
                    <br>
                    `,
            'Ping': `
                    <b>Ping</b><br>
                    Shows whether the device is open to be contacted by the server.
                    <br>
                    `,
        };

        healthStatusLegendBox.description.html = descriptions[type];

        return healthStatusLegendBox;
    }
    /*
     tabs.push({
      title: 'SAN In',
      lazyContent: createLazyContentURL('san', 'heatmap', 'in')
     });


        export class SanHeatmapPage extends Page {
            title: string = 'Heatmap';

            async getTab(tab: string) {
              if (tab === 'in') {
                return {
                  title: 'SAN In',
                  content: [],

                  ]
                }
              } else {
                throw new NotFoundException();
              }
            }
    */
    isLastUpdateOld(timestamp) {
        if (App.isDemo()) {
            return false;
        }
        if (timestamp) {
            return (new Date().getTime() - new Date(timestamp).getTime() > this.LAST_DATA_UPDATE_LIMIT);
        } else {
            return 1;
        }
    }

    /**
    * Transform Entity Enum to Status
    */
    static transformEntityStatus(status: StatusEntity): Status {
        if (status === StatusEntity.ERROR) {
            return STATUS.CRITICAL;
        } else {
            return STATUS[status.toUpperCase()];
        }
    }

    static getScoreForSorting() {
        return {
            [STATUS.UNDEFINED]: 1,
            [STATUS.IGNORED]: 1,
            [STATUS.UNSUPPORTED]: 2,
            [STATUS.UNKNOWN]: 6,
            [STATUS.OK]: 4,
            [STATUS.WARNING]: 18,
            [STATUS.CRITICAL]: 60,
        };
    }

    setAcl(request: Request) {
        this.request = request;

        return this;
    }

    setUser(user: UserEntity) {
        this.user = user;

        return this;
    }

    async getUser(request: Request = undefined, userId: number = undefined) {
        if (userId) {
            this.user = await User.getUserById(userId, true);
        } else if (request) {
            this.user = await User.getUserByRequest(request, true);
        }

        return this.user;
    }

    setAclGroups(aclGroups: number[]) {
        this.aclGroups = aclGroups;
        return this;
    }

    async getAclGroups() {
        if (this.aclGroups && this.aclGroups.length > 0) {
            return this.aclGroups;
        }

        if (!this.user) {
            this.setUser(await this.getUser(this.request));
        }

        this.setAclGroups(this.user.groups.map((group) => group.group_id));

        return this.aclGroups;
    }

    useDeviceAliasColumn(deviceAliasColumn: boolean) {
        this.deviceAliasColumn = deviceAliasColumn;

        return this;
    }

    useLinkToItem(linkToItem: boolean) {
        this.linkToItem = linkToItem;

        return this;
    }

    useClickableAlias(clickableAlias: boolean) {
        this.clickableAlias = clickableAlias;

        return this;
    }

    async generatePingTable(devices: ObjectItem[], agItems): Promise<TableBox> {
        //if (this.request) {
        //    devices = await ACLCheck.filterObjectItemsWithGroups(await this.getAclGroups(), devices);
        //}

        const statusReasonColumn = "IP Address";

        let rows = [];
        let header: HeaderDefinition[] = [
            { value: 'Status', styleClass: TABLE_STYLE_CLASS.healthStatus },
            { value: 'Last update', number: true, unit: UNIT.timestamp },
            { value: "Name" },
            { value: "Parent" },
            { value: "HW Type" },
            { value: "Alerting Groups" },
            { value: statusReasonColumn, trim: true, trimLength: 80 }
        ];

        let hsTable = new Table();
        for (const columnHeader of header) {
            hsTable.addHeader(columnHeader);
        }

        const url = new URL();

        const score = HealthStatus.getScoreForSorting();

        for (const device of devices) {

            if (!('ping_status' in device) || device.ping_status === null || device.ping_status.length === 0) {
                continue;
            }
            for (const hs of device.ping_status) {

                let id = "";
                let label = "";

                if (device.hostcfg_relations && device?.hostcfg_relations[0]?._hostcfg) {
                    let hstcfg_id = device.hostcfg_relations[0]?._hostcfg.hostcfg_id;
                    label = device?.hostcfg_relations[0]?._hostcfg.label;
                    id = hstcfg_id;
                }

                let item = device;
                if (item?.agent_host && item.agent_host?._item) {
                    item = item.agent_host?._item;
                }

                const defaultRow = [
                    { order: 0, value: hs.status, bgStatus: hs.status },
                    { order: 1, value: hs.updatedAt ? new Date(hs.updatedAt).getTime() / 1000 : null },
                    { order: 2, value: device.label, url: url.generateFromObject(item, null, undefined, undefined, null, device.subsystem === "device" ? 'health-status' : undefined) },
                    { order: 3, value: label, url: this.clickableAlias ? url.generateFromObject(device, 'health-status', undefined, undefined, null, undefined) : "" },
                    { order: 4, value: device?.hw_type_entity?.label ? device.hw_type_entity.label : device.hw_type },
                    { order: 5, value: agItems.get(device.item_id).join(", "), url: "/settings/tools/alerting" },
                    { order: 6, value: hs.ip_address }
                ];
                rows.push(defaultRow);
            }
        }

        //rows.sort((a, b) => (score[a[0].value] < score[b[0].value] ? 1 : -1));

        rows.sort(function (a, b) {
            let aliasScore = (b[2].value as string).localeCompare((a[2].value as string), undefined, { numeric: true, sensitivity: 'base' });
            let aScore = score[a[0].value];
            let bScore = score[b[0].value];
            if (aScore > (bScore + aliasScore)) {
                return -1;
            } else if (aScore == (bScore + aliasScore)) {
                return aliasScore ? -1 : 1;
            } else {
                return 1;
            }
        });

        //rows.sort((a, b) => ((score[a[0].value] < score[b[0].value]) ? 1 : -1));
        hsTable.addRows(rows);
        hsTable.setReload(5);
        hsTable.setBoxExport("health-status-ping");

        return hsTable.generateBox();
    }


    //TODO: fix this absolute mess and actually reuse ip filtering
    //TODO: find a way to reduce the amount of db calls
    async getPingStatusTable() {

        if (this.request && !this.user) {
            this.setUser(await this.getUser(this.request));
        }

        const groupIds = (await this.getAclGroups()).filter(id => id);
        const alertingGroups = await this.alertingGroupRepository.find({
            where: [{
                alertType: AlertType.PING,
                disabled: false,
                group_id: groupIds.length > 0 ? In(groupIds) : -1
            },
            {
                alertType: AlertType.PING,
                disabled: false,
                group_id: IsNull(),
                user_id: this.user ? this.user.user_id : -1
            }]
        });
        let agItems = new Map();
        let allowedIps: string[] = [];

        for (const alertingGroup of alertingGroups) {
            let currentItems: Item[] = [];
            if (alertingGroup.custom_group_id) {
                currentItems = (await CustomGroupWrapper.getItems(alertingGroup.custom_group_id, true));
            } else {
                currentItems = (await ItemGroupWrapper.getItems(alertingGroup.item_group_id, "alerting", true));
            }
            let currentIpAddresses = [];
            if (alertingGroup.hw_type === 'customip') {
                currentIpAddresses = PingService.ipsToItemProperties([alertingGroup]);
            } else {
                currentIpAddresses = await this.itemPropertyRepository.find({
                    select: ['item_id', 'property_value'],
                    where: {
                        item_id: In(currentItems.map(item => item.item_id)),
                        property_name: 'ip_address'
                    },
                });
            }

            for (const itemProperty of currentIpAddresses) {
                let newIps: string[] = [];
                const ips: string[] = itemProperty.property_value.split(",");
                itemProperty.property_value = "";
                for (const ip of ips) {
                    let canUseIp = filterIpPerSubnet(ip, alertingGroup.excludeSubnets);
                    if (canUseIp) {
                        newIps.push(ip);
                    }
                }
                itemProperty.property_value = newIps.join(",");

                const agLabels = agItems.get(itemProperty.item_id);
                if (!agLabels && itemProperty.property_value !== "") {
                    allowedIps.push(...newIps);
                    agItems.set(itemProperty.item_id, [alertingGroup.label]);
                } else if (agLabels && !agLabels.includes(alertingGroup.label)) {
                    agItems.set(itemProperty.item_id, [...agLabels, alertingGroup.label]);
                }
            }
        }

        const itemIds = Array.from(agItems.keys());

        let devices = await this.objectItemsRepository.find({
            where: {
                item_id: In(itemIds),
                ping_status: {
                    item_id: In(itemIds),
                    ip_address: In(allowedIps)
                }
            },
            relations: {
                agent_host: {
                    _item: true
                },
                ping_status: true,
                hw_type_entity: true,
                hostcfg_relations: {
                    _hostcfg: true
                },
                parents: {
                    _parent: true
                }
            }
        });

        return await this.generatePingTable(devices, agItems);

    }
}

export function filterIpPerSubnet(ipAddress: string, subnets: string[]): boolean {

    if (!subnets || subnets.length < 1) {
        return true;
    }

    for (const subnet of subnets) {
        let ipPassed = false;

        const subnetIp: string = subnet.split("/")[0];
        const subnetIpParts: string[] = subnetIp?.split(".");
        const postfix: number = +(subnet.split("/"))[1];
        if (subnetIpParts.length === 4 || postfix) {
            const complete = Math.floor(postfix / 8);
            const incomplete = postfix % 8;
            let mask = 0;
            let startVal = 256;
            for (let i = 0; i < incomplete; i++) {
                startVal = startVal / 2;
                mask += startVal;
            }
            mask = 256 - mask;
            const ip: string = ipAddress;
            const ipParts = ip.split(".");
            if (complete >= 4) {
                if (ip.includes(subnetIp)) {
                    return false;
                }
            }
            //                        console.log(`
            //                        complete      ${complete}
            //                        incomplete    ${incomplete}
            //                        mask          ${mask}
            //                        ipParts       ${ipParts}
            //                        subnetIpParts ${subnetIpParts}
            //                            `);
            for (let i = 0; i <= complete; i++) {
                //                                console.log(` FORLOOP
                //                                ipPassed                                                 ${ipPassed}
                //                                i                                                        ${i}}
                //                                ipParts[complete]                                        ${Number(ipParts[complete])}
                //                                mask                                                     ${mask}
                //                                subnetIpParts[complete]                                  ${Number(subnetIpParts[complete])}
                //                                i >= complete                                            ${i >= complete}
                //                                ipParts[i                                                ${ipParts[i]}
                //                                subnetIpParts[i]                                         ${subnetIpParts[i]}
                //                                `);
                if (i < complete && ipParts[i] === subnetIpParts[i]) {
                    //console.log("FIRST");
                    continue;
                } else if (ipPassed === false && i == complete && Number(ipParts[complete]) <= Number(subnetIpParts[complete]) + mask
                    && Number(ipParts[complete]) >= Number(subnetIpParts[complete])) {
                    //console.log("SECOND");
                    ipPassed = false;
                } else {
                    //console.log("THIRD");
                    ipPassed = true;
                }
            }
        }


        if (!ipPassed) {
            return ipPassed;
        }
    }

    return true;
}
