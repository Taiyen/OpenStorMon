import { HttpStatus, Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { HostcfgDefinition, HostCfgDTO } from "@xormon/common/hostCfgResponse.dto";
import { HostCfg } from "@xormon/entity/hostcfg.entity";
import { HostcfgRelation } from "@xormon/entity/hostcfgRelation.entity";
import { In, Repository } from "typeorm";
import { Crypto } from "./Crypto";
import { getDataSource } from '@xormon/config/dataSource';
import { MicroserviceJobStatus } from "@xormon/entity/microserviceJobsStatus.entity";
import { ObjectItem } from "@xormon/entity/objectItem.entity";
import { rootSubsystems, isRootSubsystem, findRootSubsystem } from "../metrics/Definitions";
import { License } from "@xormon/config/License";
import { Architecture } from "../architecture/Architecture";
import { ACLTreeCache } from '@xormon/entity/aclTreeCache.entity';
import { XormonException } from "@xormon/exception/xormon.exception";
import { v4 as uuidv4 } from 'uuid';
import { FabricService } from "./fabric.service";
import { MenuGroupService } from "./menuGroup.service";
import { Audit } from "./Audit";
import { MetricsTableService } from "../metrics/metricsTable.service";
import { Microservice } from "../microservices/Microservice";
import { EventEmitter2 } from "@nestjs/event-emitter";
import { createVendorMapFromObject, describeMetaData, getHwTypeByVendorDevice, HwTypeVendorMap } from "../public/hostcfg/publicApiMap";
import { HwTypeKey } from "@xormon/common/constants/hwTypeKey.constants";
import { App } from "./App";
import { JobStatus } from "@xormon/common/microserviceJob.dto";
import { WebsocketMessage, WebsocketReloadData } from "@xormon/common/websocketMessage.dto";
import { CustomGroup } from "../../entity/customGroup.entity";
import { MicroservicesService } from "../microservices/microservices.service";
import { CustomLink } from "@xormon/entity/customLink.entity";
import { PasswordUtil } from "../../common/util/PasswordUtil";

@Injectable()
export class HostCfgService {

    constructor(
        @InjectRepository(ObjectItem) private objectItemRepository: Repository<ObjectItem>,
        @InjectRepository(HostCfg) private hostCfgRepository: Repository<HostCfg>,
        @InjectRepository(HostcfgRelation) private hostCfgRelationsRepository: Repository<HostcfgRelation>,
        @InjectRepository(CustomLink) private customLinksRepository: Repository<CustomLink>,
        @InjectRepository(MicroserviceJobStatus) private microservicesJobsStatusRepository: Repository<MicroserviceJobStatus>,
        private readonly fabricService: FabricService,
        private readonly menugroupService: MenuGroupService,
        private readonly metricsTableService: MetricsTableService,
        private eventEmitter: EventEmitter2,
        private readonly microserviceService: MicroservicesService,
    ) { }

    async getHostCfgData(_class?: string, hw_type?: string): Promise<HostCfg[]> {
        let hostcfg = [];
        if (hw_type) {
            hostcfg = await this.getHostCfgs(undefined, hw_type);
        } else if (_class) {
            hostcfg = await this.getHostCfgs(_class);
        } else {
            hostcfg = await this.getHostCfgs();
        }

        const customLinkItemIds = hostcfg
            .flatMap(cfg => (cfg.custom_links ?? []).map(link => link.item_id))
            .filter((itemId): itemId is string => !!itemId);

        const linkItems = customLinkItemIds.length > 0
            ? await this.objectItemRepository.find({
                where: { item_id: In(customLinkItemIds) },
                select: {
                    item_id: true,
                    subsystem: true,
                },
            })
            : [];

        const linkItemSubsystemById = new Map(linkItems.map(item => [item.item_id, item.subsystem]));

        // password filter & hw_type label
        hostcfg.forEach((cfg) => {
            cfg.data = Crypto.hidePasswords(cfg.data);
            cfg.hw_type_label = cfg.hw_type_entity ? cfg.hw_type_entity.label : cfg.hw_type;
            cfg.custom_links = (cfg.custom_links ?? [])
                .filter((link) => {
                    if (!link.hostcfg_id) {
                        return false;
                    }

                    if (!link.item_id) {
                        return true;
                    }

                    const subsystem = linkItemSubsystemById.get(link.item_id);
                    if (!subsystem) {
                        return false;
                    }

                    return isRootSubsystem(cfg.hw_type, subsystem);
                })
                .sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));
        });

        return hostcfg;
    }

    async saveHostcfgData(hostcfg: HostCfgDTO, source?: string): Promise<HostCfg & { hw_type_label: string }> {
        // check hostcfg limit
        const isFree = !(await License.checkTechnology(hostcfg.hw_type));
        const text = isFree ? "in free version" : "with your license";
        const hwTypeDef = await Architecture.getHwType(hostcfg.hw_type);
        const limits = await License.getLimits();

        if (limits[hwTypeDef.class]) {
            if (limits[hwTypeDef.class].limit !== undefined) {
                // limit per class
                const hostcfgsByClass = (await this.getHostCfgs(hwTypeDef.class)).filter(hostcfg => hostcfg.disabled === false);
                if (limits[hwTypeDef.class].limit !== undefined && limits[hwTypeDef.class].limit !== -1 && hostcfgsByClass.length >= limits[hwTypeDef.class].limit) {
                    throw new XormonException("You can only have " + limits[hwTypeDef.class].limit + " devices " + text, HttpStatus.PAYMENT_REQUIRED);
                }
                else if (limits[hwTypeDef.class].softLimit?.exceeded) {
                    throw new XormonException(`You have exceeded your license limit ${limits[hwTypeDef.class].softLimit.limit} ${limits[hwTypeDef.class].softLimit.subsystem}s`, HttpStatus.PAYMENT_REQUIRED);
                }
            } else if (limits[hwTypeDef.class]['hwTypes'][hwTypeDef.hw_type]) {
                const hostcfgs = (await this.getHostCfgs(undefined, hwTypeDef.hw_type)).filter(hostcfg => hostcfg.disabled === false);
                // limit per hw_type
                if (limits[hwTypeDef.class]['hwTypes'][hwTypeDef.hw_type]['limit'] !== undefined && limits[hwTypeDef.class]['hwTypes'][hwTypeDef.hw_type]['limit'] !== -1 && hostcfgs.length >= limits[hwTypeDef.class]['hwTypes'][hwTypeDef.hw_type]['limit']) {
                    throw new XormonException("You can only have " + limits[hwTypeDef.class]['hwTypes'][hwTypeDef.hw_type].limit + " devices " + text, HttpStatus.PAYMENT_REQUIRED);
                }
                else if (limits[hwTypeDef.class]['hwTypes'][hwTypeDef.hw_type].softLimit?.exceeded) {
                    throw new XormonException(`You have exceeded your license limit ${limits[hwTypeDef.class]['hwTypes'][hwTypeDef.hw_type].softLimit.limit} ${limits[hwTypeDef.class]['hwTypes'][hwTypeDef.hw_type].softLimit.subsystem}s`, HttpStatus.PAYMENT_REQUIRED);
                }
                // limit per type
                if (limits[hwTypeDef.class]['hwTypes'][hwTypeDef.hw_type]['types']) {
                    const type = hostcfg.data.licType;
                    if (type && limits[hwTypeDef.class]['hwTypes'][hwTypeDef.hw_type]['types'][type]) {
                        const hostcfgsByType = hostcfgs.filter(hostcfg => hostcfg.data['licType'] && hostcfg.data['licType'].toLowerCase() == type.toLowerCase());
                        if (limits[hwTypeDef.class]['hwTypes'][hwTypeDef.hw_type]['types'][type] !== -1 && hostcfgsByType.length >= limits[hwTypeDef.class]['hwTypes'][hwTypeDef.hw_type]['types'][type]) {
                            throw new XormonException("You can only have " + limits[hwTypeDef.class]['hwTypes'][hwTypeDef.hw_type]['types'][type] + " " + type + " devices " + text, HttpStatus.PAYMENT_REQUIRED);
                        }
                    }
                }
            }
        }


        if (!hostcfg.hostcfg_id) {
            hostcfg.hostcfg_id = uuidv4();
        }

        if (source) {
            const sourceHostcfg = await this.getHostCfg(source);
            if (sourceHostcfg) {
                hostcfg = await this.copyPasswords(sourceHostcfg, hostcfg);
            }
        }

        if (hostcfg.data['fabric_id']) {
            const fabric = await this.fabricService.getFabric(hostcfg.data['fabric_id']);
            hostcfg.data['fabric_label'] = fabric ? fabric.label : null;
        }

        if (hostcfg.data['main_group_id']) {
            const main_group = await this.menugroupService.getMenuGroup(hostcfg.data['menu_group_id']);
            hostcfg.data['main_group'] = main_group ? main_group.label : null;
        }

        if (hostcfg.data['sub_group_id']) {
            const sub_group = await this.menugroupService.getMenuGroup(hostcfg.data['sub_group_id']);
            hostcfg.data['sub_group'] = sub_group ? sub_group.label : null;
        }

        const saved = await this.saveHostCfg(hostcfg as Partial<HostCfg>);

        if (saved) {
            if (hostcfg.custom_links && hostcfg.custom_links.length > 0) {
                await this.customLinksRepository.insert(
                    hostcfg.custom_links.map(link => ({
                        ...link,
                        hostcfg_id: saved.hostcfg_id
                    }))
                );
            }
            // hide password
            saved.data = Crypto.hidePasswords(saved.data);

            // db table check & gen
            this.metricsTableService.generate();

            // ms check & start
            Microservice.checkAndStart(saved.hw_type);

            return {
                ...saved,
                hw_type_label: saved.hw_type_entity ? saved.hw_type_entity.label : saved.hw_type
            };
        } else {
            throw new XormonException("An error occurred while saving hostcfg", HttpStatus.BAD_REQUEST);
        }
    }

    async updateHostcfgData(hostcfg_id: string, hostcfg: Partial<HostCfgDTO>): Promise<[boolean, Partial<HostCfg>]> {
        const hostcfgPayload = (({ custom_links, ...rest }) => rest)(hostcfg);
        //tmp
        hostcfgPayload.hw_type = hostcfgPayload.hw_type.toLowerCase();

        if (hostcfgPayload.data) {
            if (hostcfgPayload.data['fabric_id']) {
                const fabric = await this.fabricService.getFabric(hostcfgPayload.data['fabric_id']);
                hostcfgPayload.data['fabric_label'] = fabric ? fabric.label : null;
            }

            if (hostcfgPayload.data['main_group_id']) {
                const main_group = await this.menugroupService.getMenuGroup(hostcfgPayload.data['main_group_id']);
                hostcfgPayload.data['main_group'] = main_group ? main_group.label : null;
            }

            if (hostcfgPayload.data['sub_group_id']) {
                const sub_group = await this.menugroupService.getMenuGroup(hostcfgPayload.data['sub_group_id']);
                hostcfgPayload.data['sub_group'] = sub_group ? sub_group.label : null;
            }
        }

        const [updated, old] = await this.updateHostCfg(hostcfg_id, hostcfgPayload);

        if (updated.hostcfg_id) {
            await this.customLinksRepository.delete({ hostcfg_id });
            if (hostcfg.custom_links && hostcfg.custom_links.length > 0) {
                await this.customLinksRepository.insert(
                    hostcfg.custom_links.map(link => ({
                        ...link,
                        hostcfg_id: hostcfg_id
                    }))
                );
            }

            // rename item
            this.renameItem(updated.hostcfg_id, updated.label);

            // reload hs in gui
            this.eventEmitter.emit('reload', {
                event: 'reload',
                data: {
                    type: 'health-status'
                },
            } as WebsocketMessage<WebsocketReloadData>);

            return [true, old];
        } else {
            return [false, null];
        }
    }

    async updateHostcfgLabel(hostcfgs: HostCfgDTO[]) {
        return this.hostCfgRepository.save(hostcfgs);
    }

    async getHostCfg(uuid: string): Promise<HostCfg> {
        return this.hostCfgRepository.findOneBy({ hostcfg_id: uuid });
    }

    async getHostCfgs(_class?: string, hwType?: string) {
        let conditions = {
            //will not be able to show proxy devices
            //'target': false
        };

        if (_class) {
            conditions['hw_type_entity'] = {
                class: _class
            }
        }
        if (hwType) {
            conditions['hw_type'] = hwType;
        }

        return this.hostCfgRepository.find({
            where: conditions,
            relations: {
                hw_type_entity: true,
                custom_links: true,
            },
            order: {
                createdAt: 'ASC'
            }
        });
    }

    /**
     * @deprecated Use getHostCfgs()
     */
    async getHostsCfg(): Promise<HostCfg[]> {
        return this.getHostCfgs();
    }

    /**
     * @deprecated Use getHostCfgs()
     */
    async getHostCfgByHWType(hw_type: string = null): Promise<HostCfg[]> {
        return this.getHostCfgs(undefined, hw_type)
    }

    /**
     * @deprecated Use getHostCfgs()
     */
    async getHostCfgByClass(_class: string): Promise<HostCfg[]> {
        return this.getHostCfgs(_class)
    }

    async copyPasswords(sourceHostCfg: HostCfg, hostcfg: HostCfgDTO): Promise<HostCfgDTO> {
        hostcfg.data = this.findInHostcfgObject(sourceHostCfg.data, hostcfg.data);
        return hostcfg;
    }

    findInHostcfgObject(source: {}, obj: {}): {} {
        if (Object.keys(obj).length >= 1) {
            for (const key in obj) {
                if (typeof obj[key] === 'object' && obj[key] !== null && source[key]) {
                    obj[key] = this.findInHostcfgObject(source[key], obj[key]);
                } else if (obj[key] === null && PasswordUtil.KEYS_TO_HIDE.includes(key) && source[key]) {
                    obj[key] = source[key];
                }
            }
        }
        return obj;
    }

    async getHostcfgRelations(hostcfg_id: string): Promise<HostcfgRelation[]> {
        return await this.hostCfgRelationsRepository.findBy({ hostcfg_id: hostcfg_id });
    }

    async saveHostCfg(hostcfg: Partial<HostCfg>): Promise<HostCfg> {
        return await this.hostCfgRepository.save(
            await this.checkCfg(hostcfg)
        );
    }

    async checkCfg(hostcfg: Partial<HostCfg>): Promise<Partial<HostCfg>> {
        if (hostcfg.hw_type === 'ecs') {
            await Microservice.checkAndStart(hostcfg.hw_type)
            await App.sleep(1000);
            let microservice = new Microservice();
            await microservice.init('ecs');

            if (!microservice.isActive()) {
                throw new Error("Microservice is not active");
            }

            // let message = {
            //     task: 'getId',
            //     data: hostcfg.data,
            // };

            // message['hostalias'] = hostcfg.label;
            // message['hostcfg_id'] = hostcfg.hostcfg_id;

            let message = {
                task: 'getId',
                data: {
                    ...hostcfg.data,
                    hostalias: hostcfg.label,
                    hostcfg_id: hostcfg.hostcfg_id,
                },
            };

            const received = await microservice.sendData(JSON.stringify(message));
            const responseString = JSON.parse(received.toString());

            let vdcMapping: { [vdcId: string]: boolean } = {}
            for (const vdc in responseString) {
                if (vdcMapping[responseString[vdc].node1] || vdcMapping[responseString[vdc].node2]) {
                    throw new XormonException("Duplicate VDC in configuration", HttpStatus.BAD_REQUEST);
                } else if (responseString[vdc].node2 && responseString[vdc].node1 !== responseString[vdc].node2) {
                    throw new XormonException("Nodes VDC id not matching", HttpStatus.BAD_REQUEST);
                } else {
                    vdcMapping[responseString[vdc].node1] = true;
                }
            }
        }
        return hostcfg;
    }

    async saveHostcfgRelations(hostcfgRelations: HostcfgRelation[]): Promise<number> {
        const insert = await getDataSource().createQueryBuilder().insert().into(HostcfgRelation).values(hostcfgRelations).orIgnore().execute();
        return insert.generatedMaps.length;
    }

    async updateHostCfg(hostcfg_id: string, hostcfg: Partial<HostCfg>): Promise<[HostCfg, Partial<HostCfg>]> {
        const row = await this.hostCfgRepository.findOneBy({ hostcfg_id: hostcfg_id });
        if (!row) {
            return null;
        }

        const updated = await this.hostCfgRepository.save({ hostcfg_id: hostcfg_id, ...hostcfg, data: { ...row.data, ...hostcfg.data } });
        return [updated, row];
    }

    async deleteHostCfg(hostcfg: HostCfg): Promise<boolean> {
        // get hostcfg class before deletion to check if we need to delete related custom groups
        const hostcfgToDelete = await this.hostCfgRepository.findOne({ where: { hostcfg_id: hostcfg.hostcfg_id }, relations: { hw_type_entity: true } });
        if (!hostcfgToDelete) {
            return false;
        }

        const deleted = await this.hostCfgRepository.remove(hostcfg);
        if (deleted) {
            // delete ms jobs status related to this hostcfg
            await this.microservicesJobsStatusRepository.delete({ identification: deleted.label });

            // check if there is still hostcfg of the same class, if not delete related custom groups
            const hostcgs = await this.hostCfgRepository.find({
                where: {
                    hw_type_entity: {
                        class: hostcfgToDelete.hw_type_entity.class
                    }
                },
                relations: {
                    hw_type_entity: true
                }
            });

            if (hostcgs.length === 0) {
                // delete all custom groups related to this class if no more hostcfg of this class
                await getDataSource().getRepository(CustomGroup).delete({
                    class: hostcfgToDelete.hw_type_entity.class
                });
                // add to cleanup log?
            }

            if (hostcgs.length === 0 || hostcgs.findIndex(cfg => cfg.hw_type === hostcfgToDelete.hw_type) === -1) {
                // if there is no more hostcfg of this hw_type, stop the microservice
                const microservice = await this.microserviceService.getMicroservice(hostcfg.hw_type);
                if (microservice) {
                    await this.microserviceService.stopService(microservice.microservice, true);
                }
            }

            return true;
        } else {
            return false;
        }
    }

    async disableHostCfgs(hostcfgs: Array<Partial<HostCfg>>) {
        const cfgsToSave = hostcfgs.map(cfg => {
            return ({
                ...cfg,
                disabled: true
            })
        });

        return await this.hostCfgRepository.save(cfgsToSave);
    }

    async renameItem(hostcfgId: string, label: string): Promise<void> {
        const item = await this.objectItemRepository.findOne({
            relations: {
                hostcfg_relations: true,
                hw_type_entity: true
            },
            where: {
                hostcfg_relations: {
                    hostcfg_id: hostcfgId
                },
                subsystem: In(
                    Object.values(
                        rootSubsystems
                    ).concat('device')
                )
            }
        });

        if (!item) {
            return;
        }

        const usesHostCfgLabel = () => {
            const rootSub = findRootSubsystem(item.hw_type_entity.class, item.hw_type);
            return rootSub && (item.subsystem === rootSub);
            // return (['storage', 'san', 'lan', 'serversp', 'backup', 'tape'].includes(item.hw_type_entity.class) && item.subsystem === 'device')
            //     || isRootSubsystem(item.hw_type, item.subsystem);
        };
        if (!usesHostCfgLabel()) {
            return;
        }
        item.label = label;
        await this.objectItemRepository.upsert(item, ['item_id']);
        await ACLTreeCache.invalidateHwType(item.hw_type);
    }

    getHostcfgDefinition(hwType?: HwTypeKey) {
        return describeMetaData(hwType)
    }

    getHostcfgDefinitionByLabel(device?: string): [HostcfgDefinition | Record<string, HostcfgDefinition>, string] {
        return getHwTypeByVendorDevice(device);
    }

    async getHostcfgJobsByStatus(hostcfg: HostCfg, status: JobStatus): Promise<MicroserviceJobStatus[]> {
        return await this.microservicesJobsStatusRepository.find({ where: { microservice: hostcfg.hw_type, identification: hostcfg.label, status: status } });
    }
}