import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  DashboardGraph, DashboardType,
  UpdateDashboardDTO,
  UpdateDashboardFolderDTO,
  UpdateDashboardItemDTO,
  UpdateDashboardGroupDTO,
  CreateDashboardItemDTO,
  CreateDashboardCustomGraphDTO,
  DashboardCustomGraph,
  DashboardCustomGraphPreview,
  DashboardTreeItem,
  DashboardGraphOptions,
  ApplyTemplateDTO,
  CreateDashboardAlertDTO
} from '@dto/dashboard.dto';
import { ChartType, GraphInterval, MetricAggregate } from '@dto/pageResponse.dto';
import { getDataSource } from '@xormon/config/dataSource';
import { Dashboard } from '@entity/dashboard.entity';
import { DashboardFolder } from '@entity/dashboardFolder.entity';
import { DashboardItem as DashboardItemEntity } from '@entity/dashboardItem.entity';
import { DashboardGroup } from '@entity/dashboardGroup.entity';
import { User } from '@entity/user.entity';
import { FindManyOptions, FindOneOptions, FindOptionsWhere, In, IsNull, MoreThanOrEqual, Not, Repository, TreeRepository } from 'typeorm';
import { PM } from '../configuration/PM';
import { User as UserWrapper } from '../users/User';
import { Request } from 'express';
import { Group } from '@entity/group.entity';
import { DashboardPageItem } from "../../entity/dashboardPageItem.entity";
import { DashboardCustomGraph as DashboardCustomGraphEntity } from "../../entity/dashboardCustomGraph.entity";
import { ItemGroupWrapper } from "../custom_group/ItemGroupWrapper";
import { ItemGroupWithLabels } from "../../common/customGroup.dto";
import { XormonException } from "../../exception/xormon.exception";
import { DashboardCustomGraphMetric } from "../../entity/dashboardCustomGraphMetrics.entity";
import { ObjectItem } from "../../entity/objectItem.entity";
import { MetricsWrapper } from "../metrics/MetricsWrapper";
import { ClassKey } from "../../common/constants/class.constants";
import { GRAPH_INTERVAL } from "../../common/constants/pageResponse.constants";
import { URL } from '@xormon/service/menu/menu/URL';
import { DashboardAlert } from "../../entity/dashboardAlert.entity";
import { AlertingGroup } from "../../entity/alertingGroup.entity";

class StoreGraph {
  width: number;
  height: number;
  dashboard_group_id: string;
  tab: string;
  interval: GraphInterval;
  url: string;
}

class StoreGroup {
  label: string;
  width: number;
  height: number;
  dashboard_id: string;
}

class StoreDashboard {
  label: string;
  parent: DashboardFolder;
  type: DashboardType;
}

class StoreFolder {
  label: string;
  type: DashboardType;
  parent: string;
  group_id?: number;
}

@Injectable()
export class DashboardService {

  constructor(
    @InjectRepository(Dashboard) private dashboardsRepository: Repository<Dashboard>,
    @InjectRepository(DashboardFolder) private dashboardFoldersRepository: TreeRepository<DashboardFolder>,
    @InjectRepository(DashboardItemEntity) private dashboardItemsRepository: TreeRepository<DashboardItemEntity>,
    @InjectRepository(DashboardGroup) private dashboardGroupsRepository: TreeRepository<DashboardGroup>,
    @InjectRepository(DashboardCustomGraphEntity) private dashboardCustomGraphsRepository: Repository<DashboardCustomGraphEntity>,
    @InjectRepository(DashboardCustomGraphMetric) private dashboardCustomGraphMetricsRepository: Repository<DashboardCustomGraphMetric>,
    @InjectRepository(DashboardAlert) private dashboardAlertsRepository: Repository<DashboardAlert>
  ) { }

  async getDashboardsByFolderIds(dashboardFolderIds: string[]): Promise<Dashboard[]> {
    return await this.dashboardsRepository.findBy({ parent: In(dashboardFolderIds) });
  }

  async getDashboards(parent: string, user_id?: number, group_ids?: number[]): Promise<Dashboard[]> {
    if (parent) {
      return await this.dashboardsRepository.find({
        where: {
          parent: {
            dashboard_folder_id: parent
          },
          user_id: user_id && !group_ids
            ? user_id
            : undefined,
          group_id: group_ids
            ? In(group_ids)
            : IsNull()
        }, relations: {
          parent: true
        }
      });
    } else {
      return await this.getRootDashboards(user_id);
    }
  }

  async getRootDashboardFolders(user_id?: number, group_ids?: number[]): Promise<DashboardFolder[]> {
    if (user_id || group_ids) {
      return await this.dashboardFoldersRepository.find({
        where: {
          parent: IsNull(),
          user_id: user_id && !group_ids
            ? user_id
            : undefined,
          group_id: group_ids
            ? In(group_ids)
            : IsNull()
        }
      });
    }
    return await this.dashboardFoldersRepository.createQueryBuilder('dashboardFolders').where('dashboardFolders.parent is null').getMany();
  }

  async getRootDashboards(user_id: number, withGroups: boolean = false, groupIds?: number[]): Promise<Dashboard[]> {
    const where: FindOptionsWhere<Dashboard>[] = [{
      parent: IsNull(),
      user_id: user_id,
      group_id: IsNull()
    }];

    if (groupIds && groupIds.length > 0) {
      where.push({
        parent: IsNull(),
        group_id: In(groupIds)
      });
    }

    return await this.dashboardsRepository.find({
      where: where, relations: withGroups ? { dashboard_groups: true } : undefined
    });
  }

  async getRootGroupDashboards(group_ids: number[]): Promise<Dashboard[]> {
    return await this.dashboardsRepository.find({
      where: {
        parent: IsNull(),
        group_id: In(group_ids)
      }
    });
  }

  async getAllDashboards(user_id?: number): Promise<Dashboard[]> {
    return await this.dashboardsRepository.find({
      where: {
        user_id: user_id ? user_id : undefined
      }
    });
  }

  async getTree(userId: number): Promise<DashboardTreeItem[]> {
    const data: DashboardTreeItem[] = [];

    const userGroups = await getDataSource().getRepository(Group).findBy({ _users: { user_id: userId } });
    const rootDashboards = await this.getRootDashboards(userId, true, userGroups.map(g => g.group_id));
    for (const rootDashboard of rootDashboards.filter(d => d.group_id === null)) {
      data.push({
        label: rootDashboard.label,
        type: 'dashboard',
        id: rootDashboard.dashboard_id,
        children: rootDashboard.dashboard_groups
          ? rootDashboard.dashboard_groups.map(group => ({
            label: group.label,
            type: 'group',
            id: group.dashboard_group_id
          }))
          : []
      });
    }

    const handleFolder = (folder: DashboardFolder): DashboardTreeItem => {
      const children = folder.children && folder.children.length > 0
        ? folder.children.map(child => handleFolder(child))
        : [];

      if (folder.dashboards && folder.dashboards.length > 0) {
        folder.dashboards.forEach(dashboard => {
          children.push({
            label: dashboard.label,
            type: 'dashboard',
            id: dashboard.dashboard_id,
            children: dashboard.dashboard_groups && dashboard.dashboard_groups.length > 0
              ? dashboard.dashboard_groups.map(group => ({
                label: group.label,
                type: 'group',
                id: group.dashboard_group_id
              }))
              : []
          });
        });
      }

      return {
        label: folder.label,
        id: folder.dashboard_folder_id,
        type: 'folder',
        children: children
      };
    };

    const folders = await this.getAllFolders(userId, userGroups.map(g => g.group_id), true);

    for (const folder of folders.filter(f => f.group_id === null)) {
      data.push(handleFolder(folder));
    }

    for (const group of userGroups) {
      let children = [];
      for (const rootDashboard of rootDashboards.filter(d => d.group_id === group.group_id)) {
        children.push({
          label: rootDashboard.label,
          type: 'dashboard',
          id: rootDashboard.dashboard_id,
          children: rootDashboard.dashboard_groups && rootDashboard.dashboard_groups.length > 0
            ? rootDashboard.dashboard_groups.map(group => ({
              label: group.label,
              type: 'group',
              id: group.dashboard_group_id
            }))
            : []
        });
      }

      for (const folder of folders.filter(f => f.group_id === group.group_id)) {
        children.push(handleFolder(folder));
      }

      data.push({
        label: group.name,
        type: 'user_group',
        id: `${group.group_id}`,
        children: children
      });
    }

    return data;
  }

  async getAllFolders(userId?: number, groupIds?: number[], withDashboards?: boolean): Promise<DashboardFolder[]> {
    let relations = [];
    if (withDashboards) {
      relations.push('dashboards');
      relations.push('dashboards.dashboard_groups');
    }

    let trees = await getDataSource().getTreeRepository(DashboardFolder).findTrees({ relations: relations });

    if (userId) {
      if (groupIds && groupIds.length > 0) {
        trees = trees
          .filter(tree => tree.user_id === userId || groupIds.includes(tree.group_id));
      } else {
        trees = trees
          .filter(tree => tree.user_id === userId);
      }

      // remove created_by
      const removeUserData = (folder: DashboardFolder) => {
        delete folder.created_by;
        if (folder.children) {
          folder.children.forEach(child => removeUserData(child));
        }
      };

      trees.forEach(tree => removeUserData(tree));
    }

    return trees;
  }

  async getFolders(parent: DashboardFolder): Promise<DashboardFolder> {
    return await this.dashboardFoldersRepository.findDescendantsTree(parent);
  }

  async getParentsFolders(parent: DashboardFolder): Promise<DashboardFolder> {
    return await getDataSource().getTreeRepository(DashboardFolder).findAncestorsTree(parent);
  }

  async getChildrenFolders(parent: DashboardFolder): Promise<DashboardFolder[]> {
    return await getDataSource().getTreeRepository(DashboardFolder).findDescendants(parent);
  }

  async getParentsIds(parent: DashboardFolder): Promise<string[]> {
    return this.findInParent(await this.getParentsFolders(parent));
  }

  findInParent(parent: DashboardFolder) {
    let ids: string[] = [parent.dashboard_folder_id];
    if (parent.parent) {
      ids = ids.concat(this.findInParent(parent.parent));
    }
    return ids;
  }

  async getPath(dashboard_folder: DashboardFolder) {
    const folder = await this.getParentsFolders(dashboard_folder);
    if (folder) {
      let path = await this.findNextPath(folder);
      return '/' + path.split('/').reverse().join('/');
    } else {
      return '/';
    }
  }

  async findNextPath(folder: DashboardFolder) {
    let path = folder.label;
    if (folder.parent) {
      path += '/' + (await this.findNextPath(folder.parent));
    }
    return path;
  }

  getFullPath(folder: DashboardFolder) {
    const getNextLevel = (folder: DashboardFolder, path: string): string => {
      path = `${folder.label}` + (path ? `/${path}` : '');
      if (folder.parent) {
        return getNextLevel(folder.parent, path);
      } else {
        return path;
      }
    };
    return '/' + (folder ? getNextLevel(folder, '') : '');
  }

  async getFolder(dashboard_folder_id: string): Promise<DashboardFolder> {
    return await this.dashboardFoldersRepository.findOneBy({ dashboard_folder_id: dashboard_folder_id });
  }

  async getAllGroups(): Promise<DashboardGroup[]> {
    return await this.dashboardGroupsRepository.find();
  }

  async getDashboardFolders(parent: DashboardFolder, user_id?: number, group_ids?: number[]): Promise<DashboardFolder[]> {
    return parent
      ? await this.dashboardFoldersRepository.find({
        where: {
          parent: {
            dashboard_folder_id: parent.dashboard_folder_id
          },
          user_id: user_id && !group_ids
            ? user_id
            : undefined,
          group_id: group_ids
            ? In(group_ids)
            : IsNull()
        }, relations: {
          parent: true
        }
      })
      : await this.getRootDashboardFolders(user_id ? user_id : undefined, group_ids ? group_ids : undefined);
  }

  async getDashboardDefault(userId: number): Promise<Dashboard> {
    return await this.dashboardsRepository.findOne({
      where: {
        users: {
          user_id: userId
        }
      }, relations: {
        users: true
      }
    });
  }

  async setDefault(dashboard_id: string, user_id: number): Promise<boolean> {
    return (await getDataSource().getRepository('User').update(user_id, { dashboard_id: dashboard_id })).affected === 1;
  }

  async getDashboard(dashboard_id: string, withRelations: boolean = true): Promise<Dashboard> {
    return await this.dashboardsRepository.findOne({
      where: { dashboard_id: dashboard_id },
      relations: withRelations
        ? { dashboard_groups: { dashboard_items: true }, parent: true }
        : undefined
    });
  }

  async getDashboardByGroup(dashboard_group_id: string): Promise<Dashboard> {
    return await this.dashboardsRepository.findOne({
      where: {
        dashboard_groups: {
          dashboard_group_id: dashboard_group_id
        }
      },
      relations: {
        dashboard_groups: true
      }
    });
  }

  async getDashboardByGroupWithItems(dashboard_group_id: string): Promise<Dashboard> {
    return await this.dashboardsRepository.findOne({
      where: {
        dashboard_groups: {
          dashboard_group_id: dashboard_group_id
        }
      },
      relations: {
        dashboard_groups: {
          dashboard_items: true
        }
      }
    });
  }

  async getDashboardByDashboardItem(dashboard_item_id: string): Promise<Dashboard> {
    return await this.dashboardsRepository.findOne({
      where: {
        dashboard_groups: {
          dashboard_items: {
            dashboard_item_id: dashboard_item_id
          }
        }
      },
      relations: {
        dashboard_groups: {
          dashboard_items: true
        }
      }
    });
  }

  async getDashboardWithGroups(dashboard_id: string, user_id?: number): Promise<Dashboard> {
    return await this.dashboardsRepository.findOne({
      where: {
        dashboard_id: dashboard_id,
        user_id: user_id ? user_id : undefined
      },
      relations: {
        dashboard_groups: true,
        parent: true
      },
    });
  }

  async getDashboardGroup(dashboard_group_id: string) {
    return await this.dashboardGroupsRepository.findOneBy({ dashboard_group_id: dashboard_group_id });
  }

  async getDashboardGroups(dashboard_id?: string): Promise<DashboardGroup[]> {
    return dashboard_id
      ? await this.dashboardGroupsRepository.findBy({ dashboard_id: dashboard_id })
      : await this.dashboardGroupsRepository.find();
  }

  async updateAlert(dashboard_item_id: string, dashboard_alert_id: string): Promise<void> {
    console.log({ dashboard_item_id, dashboard_alert_id });
    await this.dashboardAlertsRepository.update(dashboard_alert_id, { dashboard_item_id: dashboard_item_id });
  }

  async saveAlerts(dashboard_item_id: string, alerting_group_ids: string[]): Promise<void> {
    const existing = await this.dashboardAlertsRepository.find({
      where: {
        dashboard_item_id: dashboard_item_id,
        alerting_group_id: In(alerting_group_ids)
      }
    });
    const existingIds = new Set(existing.map(a => a.alerting_group_id));
    const newAlertingGroupIds = alerting_group_ids.filter(id => !existingIds.has(id));
    if (!newAlertingGroupIds.length) {
      return;
    }

    await this.dashboardAlertsRepository.save(newAlertingGroupIds.map(alerting_group_id => ({
      dashboard_item_id: dashboard_item_id,
      alerting_group_id: alerting_group_id
    })));
  }

  /** Alerting groups placed in the given dashboards, whichever dashboard group holds them. */
  async getAlertingGroupIdsInDashboards(dashboard_ids: string[]): Promise<string[]> {
    if (!dashboard_ids.length) {
      return [];
    }
    const alerts = await this.dashboardAlertsRepository.find({
      where: { _dashboard_item: { dashboard_group: { dashboard_id: In(dashboard_ids) } } }
    });
    return alerts.map(a => a.alerting_group_id);
  }

  /** Alerting groups placed in the given dashboard groups. */
  async getAlertingGroupIdsInGroups(dashboard_group_ids: string[]): Promise<string[]> {
    if (!dashboard_group_ids.length) {
      return [];
    }
    const alerts = await this.dashboardAlertsRepository.find({
      where: { _dashboard_item: { dashboard_group_id: In(dashboard_group_ids) } }
    });
    return alerts.map(a => a.alerting_group_id);
  }

  /**
   * Guards the destination of an alert: a dashboard shared with a user group takes only alerts
   * shared with that same group. A personal destination (no group) takes any alert.
   * @throws XormonException when any of the alerting groups is not shared with the group
   */
  async checkAlertsSharedWith(alerting_group_ids: string[], group_id: number | null): Promise<void> {
    if (group_id == null || !alerting_group_ids.length) {
      return;
    }
    const ids = [...new Set(alerting_group_ids)];
    const shared = await getDataSource().getRepository(AlertingGroup).countBy({
      alerting_group_id: In(ids),
      group_id: group_id
    });
    if (shared !== ids.length) {
      throw new XormonException('Alerts can only go to dashboards of the group they are shared with.', HttpStatus.BAD_REQUEST);
    }
  }

  async findAlertItems(user_id: number, group_ids: number[]): Promise<DashboardAlert[]> {
    return await this.dashboardAlertsRepository.find({
      relations: {
        _alerting_group: true,
        _dashboard_item: {
          dashboard_group: {
            dashboard: {
              parent: true
            }
          }
        }
      }, where: {
        _dashboard_item: {
          dashboard_group: {
            dashboard: [{
              user_id: user_id,
              group_id: IsNull()
            }, {
              group_id: In(group_ids)
            }]
          }
        }
      }
    });
  }

  async findItems(url: string, tab: string, user_id: number, interval?: GraphInterval, group_ids?: number[], subtab?: string, tabId?: string, type?: string): Promise<DashboardItemEntity[]> {
    let where: FindOptionsWhere<DashboardItemEntity> = {
      type: type ? type : undefined,
      _page_item: {
        url: url,
        tab: tab,
        subtab: subtab ? subtab : IsNull(),
        tabId: tabId ? tabId : undefined,
        interval: interval ? interval : undefined
      },
      dashboard_group: {
        dashboard: [{
          user_id: user_id
        }, {
          group_id: In(group_ids)
        }]
      }
    };

    return await this.dashboardItemsRepository.find({
      where: where,
      relations: { dashboard_group: { dashboard: { parent: true } }, _page_item: true },
    });
  }

  async getCustomGraphById(dashboard_custom_graph_id: string, user_id: number): Promise<DashboardCustomGraph> {
    const customGraph = await this.dashboardCustomGraphsRepository.findOne({
      where: {
        dashboard_custom_graph_id: dashboard_custom_graph_id,
      }, relations: {
        _dashboard_item: true,
        _metrics: true,
        _item_group: {
          items: {
            _item: true,
          },
          parents: {
            _item: true,
          },
          regex_parents: true,
          tags: {
            _tag: true,
          },
          parent_tags: {
            _tag: true,
          },
        }
      }
    });

    if (!customGraph || customGraph.user_id !== user_id) {
      throw new XormonException('Custom graph not found', HttpStatus.NOT_FOUND);
    }

    return {
      dashboard_custom_graph_id: customGraph.dashboard_custom_graph_id,
      dashboard_group_id: customGraph._dashboard_item ? customGraph._dashboard_item.dashboard_group_id : undefined,
      item_group_id: customGraph._item_group ? customGraph._item_group.item_group_id : undefined,
      label: customGraph.label,
      class: customGraph.class,
      hw_type: customGraph.hw_type,
      subsystem: customGraph.subsystem,
      metrics: customGraph._metrics ? customGraph._metrics.map(metric => ({
        metric: metric.metric,
        type: metric.type as ChartType,
        stacked: metric.stacked,
        order: metric.order,
        aggregation: metric.aggregation as MetricAggregate,
        color: metric.color
      })) : [],
      per_item: customGraph.per_item,
      interval: customGraph.interval,
      legend: customGraph._dashboard_item?.options?.legend,
      ...ItemGroupWrapper.formatItemGroup<ItemGroupWithLabels>(customGraph._item_group)
    };
  }

  async getCustomGraphs(userId: number): Promise<DashboardCustomGraphPreview[]> {
    const customGraphs = await this.dashboardCustomGraphsRepository.find({
      where: {
        user_id: userId
      }, relations: {
        _dashboard_item: {
          dashboard_group: {
            dashboard: true
          }
        }
      }
    });

    const customGraphPreviews: DashboardCustomGraphPreview[] = [];
    for (const customGraph of customGraphs) {
      const folders = await this.getParentsFolders(customGraph._dashboard_item.dashboard_group.dashboard.parent);

      customGraphPreviews.push({
        dashboard_custom_graph_id: customGraph.dashboard_custom_graph_id,
        dashboard_group_id: customGraph._dashboard_item ? customGraph._dashboard_item.dashboard_group_id : undefined,
        label: customGraph.label,
        class: customGraph.class,
        hw_type: customGraph.hw_type,
        subsystem: customGraph.subsystem,
        path: this.getFullPath(folders),
        dashboard_group_label: customGraph._dashboard_item && customGraph._dashboard_item.dashboard_group ? customGraph._dashboard_item.dashboard_group.label : undefined,
        interval: customGraph.interval
      });
    }
    return customGraphPreviews;
  }

  async deleteCustomGraph(dashboard_custom_graph_id: string, user_id: number): Promise<boolean> {
    const customGraph = await this.dashboardCustomGraphsRepository.findOneBy({ dashboard_custom_graph_id: dashboard_custom_graph_id });
    if (!customGraph || customGraph.user_id !== user_id) {
      throw new XormonException('Custom graph not found', HttpStatus.NOT_FOUND);
    }
    const deleted = await this.dashboardCustomGraphsRepository.delete(dashboard_custom_graph_id);
    await getDataSource().getRepository(DashboardItemEntity).delete(customGraph.dashboard_item_id);
    return deleted.affected === 1 ? true : false;
  }

  async saveCustomGraph(customGraph: CreateDashboardCustomGraphDTO & { width: number, height: number; custom_graph_id?: string; item_group_id?: string; dashboard_item_id?: string; x?: number, y?: number; url?: string; }, user_id: number): Promise<DashboardCustomGraph> {
    try {
      // update
      let update = false;
      let di: DashboardItemEntity | undefined = undefined;
      if (customGraph.custom_graph_id) {
        const cg = await this.dashboardCustomGraphsRepository.findOne({
          where: { dashboard_custom_graph_id: customGraph.custom_graph_id },
          relations: { _dashboard_item: true }
        });
        if (!cg || cg.user_id !== user_id) {
          throw new XormonException('Custom graph not found', HttpStatus.NOT_FOUND);
        }
        customGraph.item_group_id = cg.item_group_id;
        customGraph.dashboard_item_id = cg.dashboard_item_id;
        di = cg._dashboard_item;
        update = true;
      }

      // url is reset on update; a legend value in the request replaces the stored one
      const options: DashboardGraphOptions = update && di !== undefined
        ? { ...di.options, url: undefined }
        : customGraph.url ? { url: customGraph.url } : {};
      if (customGraph.legend != null) options.legend = customGraph.legend;

      // save item group
      const itemGroupId = await ItemGroupWrapper.saveItemGroup(customGraph, customGraph.item_group_id);

      // save dashboard item
      const savedDashboardItem = await this.dashboardItemsRepository.save({
        dashboard_item_id: customGraph.dashboard_item_id, // for update, otherwise will be generated after save
        dashboard_group_id: customGraph.dashboard_group_id,
        type: 'custom_graph',
        width: customGraph.width,
        height: customGraph.height,
        x: customGraph.x ?? DashboardGraph.DEFAULT_COORDINATE,
        y: customGraph.y ?? DashboardGraph.DEFAULT_COORDINATE,
        options
      });

      // save custom graph
      const savedCustomGraph = await this.dashboardCustomGraphsRepository.save({
        dashboard_custom_graph_id: customGraph.custom_graph_id, // for update, otherwise will be generated after save
        label: customGraph.label,
        class: customGraph.class,
        hw_type: customGraph.hw_type,
        subsystem: customGraph.subsystem,
        item_group_id: itemGroupId,
        dashboard_item_id: savedDashboardItem.dashboard_item_id,
        user_id: user_id,
        per_item: customGraph.per_item,
        interval: customGraph.interval
      });

      // save metrics
      if (update) {
        await this.dashboardCustomGraphMetricsRepository.delete({ dashboard_custom_graph_id: customGraph.custom_graph_id });
      }
      if (customGraph.metrics && customGraph.metrics.length > 0) {
        await this.dashboardCustomGraphMetricsRepository.save(customGraph.metrics.map((metric, index) => ({
          dashboard_custom_graph_id: savedCustomGraph.dashboard_custom_graph_id,
          metric: metric.metric,
          type: metric.type,
          stacked: metric.stacked,
          order: metric.order,
          aggregation: metric.aggregation as string,
          color: metric.color
        })));
      }

      const customGraphWithRelations = await this.dashboardCustomGraphsRepository.findOne({
        where: { dashboard_custom_graph_id: savedCustomGraph.dashboard_custom_graph_id },
        relations: {
          _metrics: true, _dashboard_item: true, _item_group: {
            items: {
              _item: true,
            },
            parents: {
              _item: true,
            },
            regex_parents: true,
            tags: {
              _tag: true,
            },
            parent_tags: {
              _tag: true,
            },
          }
        }
      });

      if (!customGraphWithRelations) {
        throw new Error('Custom graph not found after saving');
      }

      return {
        dashboard_custom_graph_id: customGraphWithRelations.dashboard_custom_graph_id,
        label: customGraphWithRelations.label,
        class: customGraphWithRelations.class,
        hw_type: customGraphWithRelations.hw_type,
        subsystem: customGraphWithRelations.subsystem,
        item_group_id: customGraphWithRelations.item_group_id,
        dashboard_group_id: customGraphWithRelations._dashboard_item.dashboard_group_id,
        per_item: customGraphWithRelations.per_item,
        metrics: customGraphWithRelations._metrics ? customGraphWithRelations._metrics.map(metric => ({
          metric: metric.metric,
          type: metric.type as ChartType,
          stacked: metric.stacked,
          order: metric.order,
          aggregation: metric.aggregation as MetricAggregate,
          color: metric.color
        })) : [],
        interval: customGraphWithRelations.interval,
        legend: customGraphWithRelations._dashboard_item?.options?.legend,
        ...ItemGroupWrapper.formatItemGroup<ItemGroupWithLabels>(customGraphWithRelations._item_group)
      };

    } catch (error) {
      console.log(error);
      throw new XormonException('Failed to save custom graph', HttpStatus.INTERNAL_SERVER_ERROR);
    }
  }

  async saveAlert(alert: CreateDashboardAlertDTO): Promise<DashboardItemEntity> {
    const tableAlreadyExists = await this.dashboardItemsRepository.findOne({
      where: {
        type: 'alerting_table',
        dashboard_group_id: alert.dashboard_group_id
      }, relations: {
        _alerts: true
      }
    });

    if (tableAlreadyExists) {
      await this.dashboardAlertsRepository.save({
        alerting_group_id: alert.alerting_group_id,
        dashboard_item_id: tableAlreadyExists.dashboard_item_id
      });
      return tableAlreadyExists;
    } else {
      const savedDashboardItem = await this.dashboardItemsRepository.save({
        width: 2,
        height: 2,
        type: 'alerting_table',
        dashboard_group_id: alert.dashboard_group_id,
        x: DashboardGraph.DEFAULT_COORDINATE,
        y: DashboardGraph.DEFAULT_COORDINATE
      });
      await this.dashboardAlertsRepository.save({
        alerting_group_id: alert.alerting_group_id,
        dashboard_item_id: savedDashboardItem.dashboard_item_id
      });
      return savedDashboardItem;
    }
  }

  async saveItem(item: CreateDashboardItemDTO & { width: number, height: number; }): Promise<DashboardItemEntity> {
    if (item?.url.includes("&group_id=")) {
      item.url = item.url.split("&group_id=")[0];
    }

    const pageItem: Partial<DashboardPageItem> = {
      url: item.url,
      tab: item.tab,
      subtab: item.subtab,
      tabId: item.tabId,
      interval: item.interval,
      id: item.id
    };

    const savedDashboardItem = await this.dashboardItemsRepository.save({
      width: item.width,
      height: item.height,
      type: item.type,
      dashboard_group_id: item.dashboard_group_id,
      x: DashboardGraph.DEFAULT_COORDINATE,
      y: DashboardGraph.DEFAULT_COORDINATE,
      options: item.options
    });

    await getDataSource().getRepository(DashboardPageItem).save({
      dashboard_item_id: savedDashboardItem.dashboard_item_id,
      ...pageItem
    });

    return savedDashboardItem;
  }

  async saveGraph(graph: StoreGraph): Promise<DashboardItemEntity> {
    // let last = await this.dashboardItemsRepository.findOne({
    //   where: { dashboard_group_id: graph.dashboard_group_id },
    //   order: { y: 'DESC', x: 'DESC' },
    // });
    // if (last) {
    //   if (last.x + last.width >= 12) {
    //     y = last.y + 1;
    //   } else {
    //     x = last.x + last.width + 1;
    //     y = last.y;
    //   }
    // }
    if (graph?.url.includes("&group_id=")) {
      graph.url = graph.url.split("&group_id=")[0];
    }
    return await this.dashboardItemsRepository.save({
      ...graph,
      x: DashboardGraph.DEFAULT_COORDINATE,
      y: DashboardGraph.DEFAULT_COORDINATE
    });
  }

  async saveGroup(group: StoreGroup): Promise<DashboardGroup> {
    // let last = await this.dashboardGroupsRepository.findOne({
    //   where: { dashboard_id: group.dashboard_id },
    //   order: { y: 'DESC', x: 'DESC' },
    // });
    // if (last) {
    //   if (last.x + last.width >= 12) {
    //     y = last.y + 1;
    //   } else {
    //     x = last.x + last.width + 1;
    //     y = last.y;
    //   }
    // }
    return await this.dashboardGroupsRepository.save({
      ...group,
      x: DashboardGraph.DEFAULT_COORDINATE,
      y: DashboardGraph.DEFAULT_COORDINATE
    });
  }

  async saveDashboardFolder(folder: StoreFolder, user_id?: number): Promise<DashboardFolder> {
    if (folder.parent) {
      const parent = await this.dashboardFoldersRepository.findOneBy({ dashboard_folder_id: folder.parent });
      if (parent) {
        return await this.dashboardFoldersRepository.save({
          parent: parent,
          label: folder.label,
          type: folder.type,
          user_id: user_id ? user_id : null,
          group_id: parent.group_id
            ? parent.group_id
            : folder.group_id
              ? folder.group_id
              : null
        });
      }
    }
    return await this.dashboardFoldersRepository.save({
      label: folder.label,
      type: folder.type,
      user_id: user_id ? user_id : null,
      group_id: folder.group_id ? folder.group_id : null
    });
  }

  async findDashboardsInFolder(dashboardFolder: DashboardFolder, ids: string[]) {
    for (const folder of dashboardFolder.children) {
      const subfolder = await this.dashboardFoldersRepository.findOne({
        where: {
          dashboard_folder_id: folder.dashboard_folder_id
        }, relations: {
          children: true,
          dashboards: true
        }
      });
      ids = ids.concat(await this.findDashboardsInFolder(subfolder, ids));
    }
    ids = ids.concat(dashboardFolder.dashboards.map(dashboard => dashboard.dashboard_id));
    return ids;
  }

  async deleteDashboardFolder(dashboard_folder_id: string) {
    // check default dashboard in folder & subfolders
    // const defaultDashboard = await this.getDashboardDefault();
    // if (defaultDashboard) {
    //   const dashboardFolder = await this.dashboardFoldersRepository.findOne({
    //     where: {
    //       dashboard_folder_id: dashboard_folder_id
    //     }, relations: {
    //       children: true,
    //       dashboards: true
    //     }
    //   })
    //   const childrenDashboards = await this.findDashboardsInFolder(dashboardFolder, []);
    //   if (childrenDashboards.includes(defaultDashboard.dashboard_id)) {
    //     return false;
    //   }
    // }

    const deleted = await this.dashboardFoldersRepository.delete(dashboard_folder_id);
    return deleted.affected === 1 ? true : false;
  }

  async saveDashboard(dashboard: StoreDashboard, user_id?: number): Promise<Dashboard> {
    const saved = await this.dashboardsRepository.save({ ...dashboard, user_id: user_id ? user_id : null });
    return saved;
  }

  async deleteDashboard(dashboard_id: string) {
    const deleted = await this.dashboardsRepository.delete(dashboard_id);
    return deleted.affected === 1 ? true : false;
  }

  async getDashboardItem(dashboard_item_id: string, withGroup?: boolean, withAlerts?: boolean): Promise<DashboardItemEntity> {
    return await this.dashboardItemsRepository.findOne({
      where: {
        dashboard_item_id: dashboard_item_id
      }, relations: {
        dashboard_group: withGroup ? true : undefined,
        _alerts: withAlerts ? true : undefined
      }
    });
  }

  async getDashboardAlerting(dashboard_alert_id: string): Promise<DashboardAlert> {
    return await this.dashboardAlertsRepository.findOne({
      where: {
        dashboard_alert_id: dashboard_alert_id
      }, relations: {
        _dashboard_item: {
          dashboard_group: {
            dashboard: true
          }
        }
      }
    });
  }

  async updateDashboardItem(dashboard_item_id: string, dashboard_item: UpdateDashboardItemDTO): Promise<boolean> {
    if (dashboard_item.url?.includes(":::")) {
      dashboard_item.url = dashboard_item.url.split(":::")[0];
    }

    const pageItem: Partial<DashboardPageItem> = {};
    if (dashboard_item.url !== undefined) pageItem.url = dashboard_item.url;
    if (dashboard_item.tab !== undefined) pageItem.tab = dashboard_item.tab;
    if (dashboard_item.subtab !== undefined) pageItem.subtab = dashboard_item.subtab;
    if (dashboard_item.tabId !== undefined) pageItem.tabId = dashboard_item.tabId;
    if (dashboard_item.interval !== undefined) pageItem.interval = dashboard_item.interval;

    // a move or resize sends no options and keeps the stored ones, e.g. the legend flag; only an explicit null removes them
    const options = dashboard_item.options === undefined
      ? (await this.dashboardItemsRepository.findOne({ where: { dashboard_item_id }, select: { dashboard_item_id: true, options: true } }))?.options
      : dashboard_item.options;

    const updated = await this.dashboardItemsRepository.update(dashboard_item_id, {
      width: dashboard_item.width,
      height: dashboard_item.height,
      dashboard_group_id: dashboard_item.dashboard_group_id,
      x: dashboard_item.x,
      y: dashboard_item.y,
      options: options == null ? null : {
        ...options,
        url: undefined // clear the URL when updating
      }
    });

    if (Object.keys(pageItem).length > 0) {
      await getDataSource().getRepository(DashboardPageItem).update({ dashboard_item_id: dashboard_item_id }, pageItem);
    }

    return updated.affected === 1 ? true : false;
  }

  async updateDashboard(dashboard_id: string, dashboard: UpdateDashboardDTO, userId: number): Promise<boolean> {
    const beforeUpdate = await this.dashboardsRepository.findOneBy({
      dashboard_id: dashboard_id
    });

    if (beforeUpdate.group_id && dashboard.group_id === null) {
      await getDataSource().getRepository(User).update({ dashboard_id: dashboard_id, user_id: Not(userId) }, { dashboard_id: null });
    }

    const folder = dashboard.parent ? await this.getFolder(dashboard.parent) : dashboard.parent === null ? null : undefined;
    const updated = await this.dashboardsRepository.update(dashboard_id, { ...dashboard, parent: folder, group_id: dashboard.group_id, user_id: dashboard.group_id === null ? userId : undefined });
    return updated.affected === 1;
  }

  async updateDashboardFolder(dashboard_folder_id: string, dto: UpdateDashboardFolderDTO, userId: number): Promise<boolean> {
    let updated = null;
    let folder = await this.dashboardFoldersRepository.findOneBy({ dashboard_folder_id, dashboards: true });
    if (dto.group_id !== undefined && folder.group_id != dto.group_id) {
      const subFolders = await this.dashboardFoldersRepository.findDescendants(folder, { relations: ['dashboards'] });
      if (subFolders.length) {
        const dashboards = subFolders.flatMap(df => df.dashboards).filter(d => d);
        if (dashboards.length)
          await this.dashboardsRepository.update(dashboards.map(d => d.dashboard_id), { group_id: dto.group_id });
        await this.dashboardFoldersRepository.update(subFolders.map(df => df.dashboard_folder_id), { group_id: dto.group_id });
      }
    }
    if (dto.group_id === null && folder.user_id !== userId) {
      // steal shared dashboard
      folder.user_id = userId;
    }
    if (dto.parent) {
      const parent = await this.dashboardFoldersRepository.findOneBy({ dashboard_folder_id: dto.parent });
      if (parent) {
        folder.parent = parent;
        folder.group_id = dto.group_id;
        folder.label = dto.label || folder.label;
        return !!await this.dashboardFoldersRepository.save(folder);
      }
    } else if (dto.parent === null) {
      folder.parent = null;
      folder.group_id = dto.group_id;
      folder.label = dto.label || folder.label;
      return !!await this.dashboardFoldersRepository.save(folder);
    }
    if (dto.label)
      updated = await this.dashboardFoldersRepository.update(dashboard_folder_id, { label: dto.label });
    return updated?.affected === 1;
  }

  async deleteDashboardItem(dashboard_item_id: string) {
    const dashboardItem = await this.dashboardItemsRepository.findOne({
      where: {
        dashboard_item_id: dashboard_item_id
      }, relations: {
        _custom_graph: true
      }
    });
    if (!dashboardItem) {
      throw new XormonException('Dashboard item not found', HttpStatus.NOT_FOUND);
    }

    const deleted = await this.dashboardItemsRepository.delete(dashboard_item_id);
    if (dashboardItem._custom_graph) {
      await getDataSource().getRepository(DashboardItemEntity).delete(dashboardItem._custom_graph.dashboard_item_id);
    }

    return deleted.affected === 1 ? true : false;
  }

  async deleteDashboardAlert(dashboard_alert_id: string) {
    const deleted = await this.dashboardAlertsRepository.delete({
      dashboard_alert_id: dashboard_alert_id
    });
    return deleted.affected === 1 ? true : false;
  }

  // async resortGraphHorizontal(dashboard_group_id: string, y: number, start_x: number) {
  //   let actual = start_x;
  //   const graphs = await this.dashboardGraphsRepository.find({
  //     where: { x: MoreThanOrEqual(actual), y: y, dashboard_group_id: dashboard_group_id },
  //     order: { x: 'ASC' },
  //   });
  //   for (const graph of graphs) {
  //     actual++;
  //     if (actual > 12) {
  //       graph.x = 1;
  //       graph.y = y + 1;
  //       await this.resortGraphHorizontal(dashboard_group_id, (y = y + 1), (start_x = 1));
  //     } else {
  //       graph.x = actual;
  //     }
  //   }
  //   const saved = await this.dashboardGraphsRepository.save(graphs);
  //   return saved.length >= 1 ? true : false;
  // }

  // async resortGraph(dashboard_graph_id: string, dashboard_group_id: string, x: number, y: number): Promise<boolean> {
  //   const check = await this.dashboardGraphsRepository.findOneBy({ x: x, y: y, dashboard_group_id: dashboard_group_id });
  //   if (check && check.dashboard_graph_id !== dashboard_graph_id) {
  //     let sorted = this.resortGraphHorizontal(dashboard_group_id, y, x);
  //     return sorted ? true : false;
  //   } else {
  //     return true;
  //   }
  // }

  async updateDashboardGroup(dashboard_group_id: string, dashboard_group: UpdateDashboardGroupDTO): Promise<boolean> {
    const updated = await this.dashboardGroupsRepository.update(dashboard_group_id, { ...dashboard_group });
    return updated.affected === 1;
  }

  async deleteDashboardGroup(dashboard_group_id: string) {
    const deleted = await this.dashboardGroupsRepository.delete(dashboard_group_id);
    return deleted.affected === 1 ? true : false;
  }

  async resortGroupHorizontal(dashboard_id: string, y: number, start_x: number) {
    let actual = start_x;
    const groups = await this.dashboardGroupsRepository.find({
      where: { x: MoreThanOrEqual(actual), y: y, dashboard_id: dashboard_id },
      order: { x: 'ASC' },
    });
    for (const group of groups) {
      actual++;
      if (actual > 12) {
        group.x = 1;
        group.y = y + 1;
        await this.resortGroupHorizontal(dashboard_id, (y = y + 1), (start_x = 1));
      } else {
        group.x = actual;
      }
    }
    const saved = await this.dashboardGroupsRepository.save(groups);
    return saved.length >= 1 ? true : false;
  }

  async resortGroup(dashboard_group_id: string, dashboard_id: string, x: number, y: number): Promise<boolean> {
    const check = await this.dashboardGroupsRepository.findOneBy({ x: x, y: y, dashboard_id: dashboard_group_id });
    if (check && check.dashboard_group_id !== dashboard_group_id) {
      let sorted = this.resortGroupHorizontal(dashboard_id, y, x);
      return sorted ? true : false;
    } else {
      return true;
    }
  }

  async groupLabelAlreadyExists(label: string, dashboard_id: string, dashboard_group_id?: string): Promise<boolean> {
    return await this.dashboardGroupsRepository.findOne({
      where: {
        dashboard_id: dashboard_id,
        label: label,
        dashboard_group_id: dashboard_group_id ? Not(dashboard_group_id) : undefined
      }
    }) !== null;
  }

  async checkDashboardOwner(dashboard_id: string, user_id: number, group_ids: number[] = []) {
    let where: FindOptionsWhere<Dashboard>[] = [{
      dashboard_id: dashboard_id,
      user_id: user_id
    }];
    if (group_ids) {
      where.push({
        dashboard_id: dashboard_id,
        group_id: In(group_ids)
      });
    }
    return await this.dashboardsRepository.findOne({
      where: where
    }) !== null;
  }

  async checkDashboardGroupOwner(dashboard_group_id: string, user_id: number, group_ids: number[] = []) {
    const { dashboard_id } = await this.getDashboardGroup(dashboard_group_id);
    return await this.checkDashboardOwner(dashboard_id, user_id, group_ids);
  }

  async checkDashboardFolderOwner(dashboard_folder_id: string, user_id: number, group_ids?: number[]) {
    let where: FindOptionsWhere<DashboardFolder>[] = [{
      dashboard_folder_id: dashboard_folder_id,
      user_id: user_id
    }];
    if (group_ids) {
      where.push({
        dashboard_folder_id: dashboard_folder_id,
        group_id: In(group_ids)
      });
    }
    return await this.dashboardFoldersRepository.findOne({
      where: where
    }) !== null;
  }

  async refreshDashboardMenu(request: Request, groupIds?: number[]) {
    const wsToken = UserWrapper.getWsTokenByRequest(request);
    if (groupIds && groupIds.length > 0) {
      const users = await getDataSource().getRepository(Group).findOne({
        where: {
          group_id: In(groupIds),
        }, relations: {
          _users: true
        }
      });
      const userIds = users?._users?.map(user => user.user_id) ?? [];
      if (userIds.length >= 1) {
        for (const userId of userIds) {
          PM.sendMessage('backend', {
            action: "refresh-dashboard",
            userId: userId,
            excludeWsToken: wsToken
          });
        }
      }
    } else {
      UserWrapper.getUserByRequest(request).then(async (user) => {
        PM.sendMessage('backend', {
          action: "refresh-dashboard",
          userId: user.user_id,
          excludeWsToken: wsToken
        });
      });
    }
  }

  async applyTemplate(template: ApplyTemplateDTO, request: Request): Promise<boolean> {
    const user = await UserWrapper.getUserByRequest(request, true);

    const item = await getDataSource().getRepository(ObjectItem).findOne({
      where: {
        item_id: template.item_id
      }, relations: {
        hw_type_entity: true
      }
    });

    if (!item) {
      throw new XormonException('Item not found', HttpStatus.NOT_FOUND);
    }

    const dashboard = await getDataSource().getRepository(Dashboard).findOne({
      where: {
        dashboard_id: template.dashboard_id
      }
    });

    if (!dashboard) {
      throw new XormonException('Dashboard not found', HttpStatus.NOT_FOUND);
    }

    const data = MetricsWrapper.getTemplate(item.hw_type_entity.class as ClassKey, item.hw_type, item.subsystem);

    if (!data) {
      throw new XormonException('Template not found', HttpStatus.NOT_FOUND);
    }

    if (data.inheritFromSummary) {
      const summary = MetricsWrapper.getOverviewDefinition(
        item.hw_type_entity.class as ClassKey,
        item.hw_type,
        item.subsystem
      );
      if (summary.graphs) {
        data.graphs = summary.graphs;
      } else {
        throw new XormonException('Template not found', HttpStatus.NOT_FOUND);
      }
    }

    const label = `Summary: ${item.label}`;

    if (await this.groupLabelAlreadyExists(label, template.dashboard_id)) {
      throw new XormonException(`Failed to add new dashboard group to dashboard ${dashboard.label}.\nDashboard group ${label} already exists.`, HttpStatus.BAD_REQUEST);
    }

    const group = await this.saveGroup({
      label: label,
      dashboard_id: template.dashboard_id,
      width: 6,
      height: Math.ceil((data.graphs.length / 2) * 2) - 1, // height: 5 for 6 graphs, idk why
    });

    let coordinates = {
      x: 0,
      y: 0
    };

    for (const graph of data.graphs) {
      const customGraph = {
        dashboard_group_id: group.dashboard_group_id,
        label: `${label} - ${graph.label}`,
        class: item.hw_type_entity.class as ClassKey,
        hw_type: item.hw_type,
        subsystem: graph.childSubsystem ? typeof graph.childSubsystem === 'string' ? graph.childSubsystem : graph.childSubsystem[0] : item.subsystem,
        metrics: graph.partialMetrics.map(metric => ({
          metric: metric.metric,
          type: metric.type as ChartType,
          stacked: metric.stacked ?? false,
          order: metric.order ?? 0,
          aggregation: metric.aggregate as MetricAggregate,
        })),
        interval: GRAPH_INTERVAL.day,
        legend: template.legend,
        item_ids: !graph.childSubsystem ? [item.item_id] : undefined,
        regex: graph.childSubsystem ? [".*"] : undefined,
        parents: graph.childSubsystem ? {
          item_ids: [item.item_id],
          intersection: false
        } : undefined
      };

      await this.saveCustomGraph({
        ...customGraph,
        width: 3,
        height: 2,
        x: coordinates.x,
        y: coordinates.y,
        url: new URL().generateFromObject(item)
      }, user.user_id);

      // next coordinates
      coordinates.y = coordinates.x === 0 ? coordinates.y : coordinates.y + 3;
      coordinates.x = coordinates.x === 0 ? 3 : 0;
    }

    return true;
  }
}
