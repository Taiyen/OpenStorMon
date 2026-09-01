/**
 *  Check if there are any hanging standalone power LPARs for which there is newly
 *  found matching Power server.
 *  If yes, then:
 *  - change perf data ids to matching mappend agents
 *  - delete old ids
 *
 * Possible optimization: use MTMS in select to find matches
 */
import { Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { In, Repository, ILike, And, QueryRunner } from 'typeorm';
import { getDataSource } from '@xormon/config/dataSource';
import { ItemProperty } from '@xormon/entity/itemProperty.entity';
import { MappingService } from '../metrics-server/mapping.service';
import { DatabaseHelper } from "../config/DatabaseHelper";
import { DataSource } from "typeorm";


@Injectable()
export class RemapChangedStandalonePowerAgentTask {
    constructor(
        @InjectRepository(ObjectItem) private objectItemsRepository: Repository<ObjectItem>,
        private dataSource: DataSource
    ) { }

    async handle() {
        try {
            // minimal task conditions check
            // - has standalone lpar
            // - has power server
            const checkAgentSide = await this.objectItemsRepository.findOneBy({
                hw_type: 'linux',
                subsystem: 'server',
                item_id: ILike("nohmc_%")
            });
            if (!checkAgentSide) {
                return;
            }
            const checkPowerServerSide = await this.objectItemsRepository.findOneBy({
                hw_type: 'power',
                subsystem: 'server',
            });

            if (!checkPowerServerSide) {
                return;
            }

            console.log("[RemapChangedStandalonePowerAgent] minimal condition met - running check");

            // agents load + id shape check
            let standaloneAgentItems = await this.objectItemsRepository.find({
                where: {
                    hw_type: 'linux',
                    subsystem: 'server',
                    item_id: ILike("nohmc_%")
                },
            });

            if (standaloneAgentItems.length > 0) {
                standaloneAgentItems = standaloneAgentItems.filter(item => item.item_id.match('....\-...\-.......')[0]?.length > 0);
            }

            if (standaloneAgentItems.length === 0) {
                return;
            }

            // Power servers + MTMS
            let HMCsourcedMTMSs: Record<string, boolean> = {};
            let serverMTMSID: Record<string, string> = {};
            {
                const viablePowerServers = await this.objectItemsRepository.find({
                    where: {
                        hw_type: 'power',
                        subsystem: 'server',
                        properties: [
                            {
                                property_name: 'MachineType',
                            },
                            {
                                property_name: 'Model',
                            },
                            {
                                property_name: 'SerialNumber',
                            },
                        ],
                    },
                    relations: {
                        properties: true
                    }
                });
                if (viablePowerServers.length === 0) {
                    return;
                }

                for (const serverItemMTMS of viablePowerServers) {
                    if (
                        !((serverItemMTMS.properties.filter(property => property.property_name == 'MachineType').length > 0)
                            && (serverItemMTMS.properties.filter(property => property.property_name == 'Model').length > 0)
                            && (serverItemMTMS.properties.filter(property => property.property_name == 'SerialNumber').length > 0))
                    ) {
                        continue;
                    }
                    let MachineType = serverItemMTMS.properties.filter(property => property.property_name == 'MachineType')[0].property_value;
                    let Model = serverItemMTMS.properties.filter(property => property.property_name == 'Model')[0].property_value;
                    let SerialNumber = serverItemMTMS.properties.filter(property => property.property_name == 'SerialNumber')[0].property_value;

                    HMCsourcedMTMSs[`${MachineType}-${Model}*${SerialNumber}`] = true;
                    serverMTMSID[`${MachineType}-${Model}*${SerialNumber}`] = serverItemMTMS.item_id;
                }
            }

            //
            // Standalone Agent load, MTMS match to find remap candidates
            //
            let renameCandidates = [];
            {
                const agentDerivedServerMTMSs = standaloneAgentItems.map(item => {
                    return {
                        name: item.label,
                        id: item.item_id,
                        mtms: item.item_id.match('....\-...\-.......')[0]
                    };
                });

                for (const LPARFormMTMS of agentDerivedServerMTMSs) {
                    const MTMS = LPARFormMTMS.mtms.replace(/(....\-...)\-(.......)/, "$1\*$2");
                    if (HMCsourcedMTMSs[MTMS] !== undefined && HMCsourcedMTMSs[MTMS]) {
                        renameCandidates.push(LPARFormMTMS);
                    }
                }
            }

            if (renameCandidates.length === 0) {
                return;
            }
            else {
                console.log("[RemapChangedStandalonePowerAgent] FINAL REMAP CANDIDATES: ");
                console.log("[RemapChangedStandalonePowerAgent]", renameCandidates);
            }

            let idMap: Record<string, string> = {};
            for (const lparCandidate of renameCandidates) {
                const lpar_ident = lparCandidate.id.replace(/^nohmc\_(....\-...)\-(.......)\_(.*)$/, "$3");

                const matchingLPAR = /^\d+$/.test(lpar_ident)
                    ?
                    await this.objectItemsRepository.findBy([
                        {
                            hw_type: 'power',
                            subsystem: 'vm',
                            label: lparCandidate.name,
                            parents: {
                                parent: serverMTMSID[lparCandidate.mtms]
                            },
                            properties: {
                                property_name: 'PartitionID', property_value: lpar_ident,
                            }
                        }
                    ])
                    :
                    await this.objectItemsRepository.findBy([
                        {
                            hw_type: 'power',
                            subsystem: 'vm',
                            item_id: lpar_ident,
                            parents: {
                                parent: serverMTMSID[lparCandidate.mtms]
                            },
                        }
                    ]);

                if (matchingLPAR.length === 1) {
                    const matchingAgentLPAR = await this.objectItemsRepository.findBy([
                        {
                            hw_type: 'linux',
                            subsystem: 'server',
                            item_id: `power_${matchingLPAR[0].item_id}`,
                            label: lparCandidate.name,
                        }
                    ]);
                    if (matchingAgentLPAR.length > 0) {
                        idMap[lparCandidate.id] = `power_${matchingLPAR[0].item_id}`;
                    }
                }
            }

            //idMap = {
            //    'nohmc_9117-MMC-00K8102_5': 'power_124D16B8-33BA-4A2D-A7BE-5103288EDA22', // to nim// to p770 aix 2
            //};

            if (Object.keys(idMap).length > 0) {
                console.log("[RemapChangedStandalonePowerAgent] IDs to remap:");
                console.log("[RemapChangedStandalonePowerAgent]", idMap);

                const queryRunner: QueryRunner = getDataSource().createQueryRunner();
                //const queryRunner = this.dataSource.createQueryRunner();
                await queryRunner.connect();

                try {
                    await queryRunner.query("DROP TABLE IF EXISTS temp_linux_server_id_change;");

                    await queryRunner.startTransaction();
                    await DatabaseHelper.changeIds('linux', 'server', idMap, queryRunner);
                    await queryRunner.commitTransaction();

                    await getDataSource().getRepository(ObjectItem).delete({ item_id: In(Object.keys(idMap)) });
                } catch (err) {
                    console.log(err);
                    await queryRunner.rollbackTransaction();
                    throw err;
                } finally {
                    await queryRunner.release();
                }
            }


        } catch (e) {
            console.error("[RemapChangedStandalonePowerAgent] error: " + e);
        }
    }
}
