import { getDataSource } from '@xormon/config/dataSource';
import { LogAix } from '@xormon/entity/logAix.entity';
import { Table } from './Table';
import { LogRequestBox, Page, Tab, TableBox } from '@xormon/common/pageResponse.dto';
import { UNIT } from '@xormon/common/constants/subsystemMetricsResponse.constants';
import { URL } from './URL';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { Any, In } from 'typeorm';
import { AgentMapping } from '@xormon/entity/agentMapping.entity';
import { Request } from 'express';
import { ACLCheck } from '@xormon/service/acl/ACLCheck';
import { BOX_TYPE } from '@xormon/common/constants/pageResponse.constants';
import { Log } from '@xormon/entity/log.entity';
import { Settings } from "../../configuration/Settings";

export class LogWrapper {

    public static LOG_PAGE_TITLE = "Agent Error Log";

    // deprecated
    static async aixTable(request: Request, hw_type: string, itemId?: string): Promise<TableBox> {

        let agentId: string;
        if (itemId) {
            agentId = (await getDataSource().getRepository(AgentMapping).findOneBy({
                item_id: itemId
            }))?.agent_id;

            if (!agentId) {
                return null;
            }
        }

        const logs = await getDataSource().getRepository(LogAix).find({
            where: {
                item_id: agentId ?? undefined
            }, order: {
                time: 'DESC'
            }
        });

        const uniqueIds = logs.filter((obj, index, self) =>
            index === self.findIndex((t) => t.item_id === obj.item_id)
        ).map((obj) => obj.item_id);

        let lparItems = await getDataSource().getRepository(ObjectItem).find({
            relations: {
                agent: true,
                parents: {
                    _parent: true
                }
            }, where: {
                hw_type: itemId ? undefined : hw_type,
                agent: {
                    agent_id: In(uniqueIds)
                }
            }
        });

        // what to do with skytap?
        if (!itemId && request && ['power', 'ibmcloud'].includes(hw_type)) {
            // filter by LPAR ACL rules
            lparItems = await ACLCheck.filterObjectItemsWithRequest(request, lparItems);
        }

        const agentMapping: { [key: string]: ObjectItem } = {};
        for (const item of lparItems) {
            const agentId = item.agent.agent_id;
            agentMapping[agentId] = item;
        }

        if (logs.length === 0) {
            return null;
        }

        let table = new Table()
            .addHeader({ value: 'Time', number: true, unit: UNIT.timestamp })
            .addHeader({ value: 'LPAR' })
            .addHeader({ value: 'Server' })
            .addHeader({ value: 'Label' })
            .addHeader({ value: 'Resource Name' })
            .addHeader({ value: 'Resource Type' })
            .addHeader({ value: 'Description' })
            .addHeader({ value: 'Sense Data' });

        for (const log of logs) {

            let item, parent: ObjectItem;
            if (agentMapping[log.item_id]) {
                item = agentMapping[log.item_id];
                parent = item.parents?.find(p => p._parent?.subsystem === 'server')?._parent;
            }
            if (!item) {
                continue;
            }
            table.addRow([
                { order: 0, value: log.time.getTime() / 1000 },
                { order: 1, value: item ? item.label : '', url: item ? URL.generate(hw_type, 'vm', item.item_id) : undefined },
                { order: 1, value: parent ? parent.label : '', url: parent ? URL.generate(hw_type, 'server', parent.item_id) : undefined },
                { order: 2, value: log.label },
                { order: 3, value: log.resource_name },
                { order: 4, value: log.resource_type },
                { order: 5, value: log.description },
                { order: 6, value: log.sense_data ? Object.entries(log.sense_data).map(([key, val]) => `"${key}": ${JSON.stringify(val, null, 2)}`).join('\n'): "",},
            ]);
        }

        return await table.generateBox();
    }

    static async checkOsAgentLogPage(hwType: string): Promise<boolean> {
         let items = await getDataSource().getRepository(ObjectItem).find({
            relations: {
                agent: true
            },
            where: {
                hw_type: hwType,
            }
        });
        const agentIds = items.filter(item => item.agent && item.agent.agent_id).map(i => i.agent.agent_id);

        const linuxLogs = (await getDataSource().getRepository(Log).findOne({
            where: {
                item_id: Any(agentIds)
            }
        })) !== null

        if (hwType !== 'power') {
            return linuxLogs;
        }

        return linuxLogs || (await getDataSource().getRepository(LogAix).findOne({
            where: {
                item_id: Any(agentIds)
            }
        })) !== null;
    }

    static async generateOsAgentLogPage(hwType: string): Promise<Page> {

        const settings = await Settings.get({
            keys: ['GLOB_LOG_INTERVAL']
        });
        const logInterval = settings['GLOB_LOG_INTERVAL']
            ? parseInt(settings['GLOB_LOG_INTERVAL'])
            : undefined;

        let items = await getDataSource().getRepository(ObjectItem).find({
            relations: hwType === 'linux' ? {
                agent_host: true
            } : {
                agent: true
            },
            where: {
                hw_type: hwType,
            }
        });

        items = hwType === 'linux'
            ? items.filter(item => !item.agent_host)
            : items.filter(item => item.agent && item.agent.agent_id)

        if (hwType !== 'linux' && items.length === 0) {
            return null;
        }

        let tabs: Tab[];
        if (hwType === 'power') {
            tabs = [{
                title: 'AIX',
                content: [{
                    type: BOX_TYPE.LogRequestBox,
                    item_ids: items.map(item => item.agent.agent_id),
                    show: {
                        item: true,
                        parent: true,
                        severity: true
                    },
                    source: 'aix',
                    interval: logInterval === undefined ? 'day' : undefined,
                    lastSeconds: logInterval
                } as LogRequestBox],
                help: {
                    url: "https://xormon.com/error-log-monitoring.php",
                    text: "How it works?",
                },
            }, {
                title: 'Linux',
                content: [{
                    type: BOX_TYPE.LogRequestBox,
                    item_ids: items.map(item => item.agent.agent_id),
                    show: {
                        item: true,
                        parent: true,
                        severity: true
                    },
                    source: 'linux',
                    interval: logInterval === undefined ? 'day' : undefined,
                    lastSeconds: logInterval
                } as LogRequestBox],
            }];
        } else {
            tabs = [{
                title: 'Logs',
                content: [{
                    type: BOX_TYPE.LogRequestBox,
                    item_ids: hwType === 'linux'
                        ? items.map(item => item.item_id)
                        : items.map(item => item.agent.agent_id),
                    show: {
                        item: true,
                        parent: hwType !== 'linux',
                        severity: true
                    },
                    source: 'linux',
                    interval: logInterval === undefined ? 'day' : undefined,
                    lastSeconds: logInterval
                } as LogRequestBox],
            }];
        }

        return new Page(this.LOG_PAGE_TITLE, tabs);
    }

    static async generateLogPage(title: string, itemIds: string[], showParent: boolean = false): Promise<Page> {
        const settings = await Settings.get({
            keys: ['GLOB_LOG_INTERVAL']
        });
        const logInterval = settings['GLOB_LOG_INTERVAL']
            ? parseInt(settings['GLOB_LOG_INTERVAL'])
            : undefined;

        let tabs: Tab[];
        tabs = [{
            title: 'Logs',
            content: [{
                type: BOX_TYPE.LogRequestBox,
                item_ids: itemIds,
                show: {
                    item: true,
                    parent: showParent,
                    severity: true
                },
                source: 'custom',
                interval: logInterval === undefined ? 'day' : undefined,
                lastSeconds: logInterval
            } as LogRequestBox],
        }];
        return new Page(title, tabs);
    }
}