import { BOX_TYPE, GRAPH_INTERVAL, UNIT_PREFIX } from '@xormon/common/constants/pageResponse.constants';
import { SHORTCUT, UNIT } from '@xormon/common/constants/subsystemMetricsResponse.constants';
import { MenuFolder, MenuItem, MenuLink } from '@xormon/common/menuResponse.dto';
import { FourGraphBox, GraphBaseInterval, Metric, MultiGraphBox, Page, Tab } from '@xormon/common/pageResponse.dto';
import { getDataSource } from '@xormon/config/dataSource';
import { ItemRelation } from '@xormon/entity/itemRelation.entity';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { In, Not } from 'typeorm';

// menu folders
class XormonFolder {
    children?: Array<MenuItem>;

    objectItemsRepository = getDataSource().getRepository(ObjectItem);
    itemRelationsRepository = getDataSource().getRepository(ItemRelation);
}

export class ApplicationFolder extends XormonFolder {
    hwType: string = 'application'
}

export class DatabaseFolder extends XormonFolder {
    hwType: string = 'database'
}

export class ApplicationRootFolder extends ApplicationFolder {
    async getChildren() {
        let menuItems = [];

        menuItems.push(new MenuLink('Tasks', this.hwType + '/tasks', 'tasks'));

        this.children = menuItems;

        return menuItems;
    }
}

export class DatabaseRootFolder extends DatabaseFolder {
    async getChildren() {
        let menuItems = [];

        menuItems.push(new MenuLink('Total', this.hwType + '/total', 'total'));
        menuItems.push(new MenuFolder('Technologies', this.hwType + '/technologies?ids=xxx', this.hwType, 'technologies', 'xxx'));

        this.children = menuItems;

        return menuItems;
    }
}

export class DatabaseTechnologiesFolder extends DatabaseFolder {
    async getChildren() {
        let menuItems = [];

        const hwTypes = await this.objectItemsRepository.find({
            where: {
                hw_type: 'database',
                subsystem: 'hw_type',
                label: Not(In(['xormon', 'Application', 'Database'])) // skip self monitoring types
            }
        });

        hwTypes.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));

        for (const hwType of hwTypes) {
            menuItems.push(new MenuLink(hwType.label, this.hwType + '/hw-type?item_id=' + hwType.item_id, 'hw-type', hwType.item_id));
        }

        this.children = menuItems;

        return menuItems;
    }
}

export class DatabasePage {
    hwType: string = 'database';
    page: Page;

    objectItemsRepository = getDataSource().getRepository(ObjectItem);
    itemRelationsRepository = getDataSource().getRepository(ItemRelation);

    async getPath() {
        let root = new DatabaseRootFolder();
        let menuItems = await root.getChildren();
        return menuItems;
    }
}

export class DatabaseTotalPage extends DatabasePage {
    async getPage() {

        const item = await this.objectItemsRepository.findOneBy({hw_type: 'database', subsystem: 'schema'});
        const hwTypes = await this.objectItemsRepository.find({
            where: {
                hw_type: 'database',
                subsystem: 'hw_type'
            }
        });

        let title = 'Database size';

        const metric = {
            metric: 'size',
            unit: UNIT.bytes,
            shortcut: SHORTCUT.bytes,
            label: 'Size',
            type: 'area',
            defaultPrefix: UNIT_PREFIX.gibi,
            defaultPrecision: 2,
            stacked: false,
            order: 0
        } as Metric

        let tabs: Tab[] = [];
        tabs.push({
            title: 'Size',
            content: [
                {
                    type: BOX_TYPE.MultiGraphBox,
                    graphs: [
                        {
                            interval: GRAPH_INTERVAL.month,
                            metrics: [metric],
                            uuids: [item.item_id],
                            aggregated: false,
                        },
                        {
                            interval: GRAPH_INTERVAL.year,
                            metrics: [metric],
                            uuids: [item.item_id],
                            aggregated: false,
                        },
                    ],
                } as MultiGraphBox<GraphBaseInterval>,
                {
                    type: BOX_TYPE.SingleGraphBox,
                    interval: GRAPH_INTERVAL.year,
                    metrics: [{
                      ...metric,
                      stacked: true,    
                    }],
                    uuids: hwTypes.map(item => item.item_id),
                    aggregated: true,
                  } as FourGraphBox,
            ],
        });

        this.page = new Page(title, tabs);
        return this.page;
    }
}

export class DatabaseHwtypePage extends DatabasePage {
    itemId: string;

    constructor(itemId: string) {
      super();
      this.itemId = itemId;
    }

    async getPage() {

        const item = await this.objectItemsRepository.findOne({
            where: {
                item_id: this.itemId,
                children: {
                    _child: {
                        subsystem: 'subsystem'
                    }
                }
            },
            relations: {
                children: {
                    _child: true
                }
            }
        });

        let title = 'Technology size';

        const metric = {
            metric: 'size',
            unit: UNIT.bytes,
            shortcut: SHORTCUT.bytes,
            label: 'Size',
            type: 'area',
            defaultPrefix: UNIT_PREFIX.gibi,
            defaultPrecision: 2,
            stacked: false,
            order: 0
        } as Metric

        let tabs: Tab[] = [];
        tabs.push({
            title: 'Size',
            content: [
                {
                    type: BOX_TYPE.MultiGraphBox,
                    graphs: [
                        {
                            interval: GRAPH_INTERVAL.month,
                            metrics: [metric],
                            uuids: [item.item_id],
                            aggregated: false,
                        },
                        {
                            interval: GRAPH_INTERVAL.year,
                            metrics: [metric],
                            uuids: [item.item_id],
                            aggregated: false,
                        },
                    ],
                } as MultiGraphBox<GraphBaseInterval>,
                {
                    type: BOX_TYPE.SingleGraphBox,
                    interval: GRAPH_INTERVAL.year,
                    metrics: [{
                      ...metric,
                      stacked: true,    
                    }],
                    uuids: item.children.map(child => child.child),
                    aggregated: true,
                  } as FourGraphBox,
            ],
        });

        this.page = new Page(title, tabs);
        return this.page;
    }
}

export class ApplicationPage {
    hwType: string = 'application';
    page: Page;

    objectItemsRepository = getDataSource().getRepository(ObjectItem);
    itemRelationsRepository = getDataSource().getRepository(ItemRelation);

    async getPath() {
        let root = new ApplicationRootFolder();
        let menuItems = await root.getChildren();
        return menuItems;
    }
}

export class ApplicationTasksPage extends ApplicationPage {
    async getPage() {

        const itemIds = (await this.objectItemsRepository.findBy({
            hw_type: 'application',
            subsystem: 'task'
        })).map(item => item.item_id)

        let title = 'Tasks monitoring';

        const metric = {
            metric: 'duration',
            unit: UNIT.second,
            shortcut: SHORTCUT.second,
            label: 'Duration',
            type: 'line',
            stacked: false,
            order: 0
        } as Metric

        let tabs: Tab[] = [];
        tabs.push({
            title: 'Tasks Duration',
            content: [
                {
                    type: BOX_TYPE.MultiGraphBox,
                    graphs: [
                        {
                            interval: GRAPH_INTERVAL.week,
                            metrics: [metric],
                            uuids: itemIds,
                            aggregated: true,
                            minInterval: 0
                        },
                        {
                            interval: GRAPH_INTERVAL.month,
                            metrics: [metric],
                            uuids: itemIds,
                            aggregated: true,
                            minInterval: 0
                        },
                        {
                            interval: GRAPH_INTERVAL.year,
                            metrics: [metric],
                            uuids: itemIds,
                            aggregated: true,
                            minInterval: 0
                        },
                    ],
                } as MultiGraphBox<GraphBaseInterval>,
            ],
        });

        this.page = new Page(title, tabs);
        return this.page;
    }
}