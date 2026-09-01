import { Item } from "@xormon/common/architecture.dto";
import { BOX_TYPE, CHART_TYPE, METRIC_AGGREGATE, TEXT_STYLE_CLASS, UNIT_PREFIX } from "@xormon/common/constants/pageResponse.constants";
import { UNIT } from "@xormon/common/constants/subsystemMetricsResponse.constants";
import { Box, Export, MultiGraphBox, OverviewBox, OverviewCategory, OverviewRequest, SingleTimeRangeGraphBox, SummaryBox, SyncGraphBox, Tab, TableBox, TableGroupBox, TextBox } from "@xormon/common/pageResponse.dto";
import { PlainReport } from "@xormon/common/report.dto";
import { PlainReportItem } from "@xormon/common/reportItem.dto";
import { getDataSource } from "@xormon/config/dataSource";
import { ObjectItem } from "@xormon/entity/objectItem.entity";
import { Color } from "@const/color.constants";
import { metricTypes } from "@xormon/service/metrics/Definitions";
import { MetricsWrapper } from "@xormon/service/metrics/MetricsWrapper";
import { Storage } from '@xormon/service/metrics/class/Storage';
import { CapacityTable } from "./CapacityTable";
import { ConfigurationTable } from "./ConfigurationTable";
import { NutanixMetrics } from "./Nutanix";
import { OvirtMetrics } from "./Ovirt";
import { PTGroup, PerformanceTable } from "./PerformanceTable";
import { PowerMetrics } from "./Power";
import { ProxmoxMetrics } from "./Proxmox";
import { Table } from "./Table";
import { VmwareMetrics } from "./Vmware";
import { ClassKey } from "@xormon/common/constants/class.constants";
import { CapacityTableBuilder } from "./CapacityTableBuilder";
import { Request } from "express";
import { User as UserEntity } from "@xormon/entity/user.entity";
import {Backup} from "@xormon/service/metrics/class/Backup";
import { ACLCheck } from "../../acl/ACLCheck";
import { Any } from "typeorm/find-options/operator/Any";

export class Overview {
    private hw_type: string;
    private categories: OverviewCategory[] = [];

    constructor(hw_type: string) {
        this.hw_type = hw_type;
    }

    addCategory(label: string, items: Item[]) {
        this.categories.push({
            label: label,
            items: items
        })
    }

    form(): OverviewBox {
        return {
            type: BOX_TYPE.OverviewBox,
            categories: this.categories
        }
    }

    static async getPage(request: OverviewRequest, req: Request): Promise<Tab> {
        const item = await getDataSource().getRepository(ObjectItem).findOne({
            where: {
                item_id: request.item_id
            },
            relations: {
                hw_type_entity: true
            }
        });

        if (!item) {
            return null;
        }

        let tab: Tab = {
            title: "Overview",
            content: []
        };

        if (item.hw_type_entity.class === ClassKey.STORAGE) {
            tab = await Overview['storage'](item, request, req);
        }

        if (Overview[item.hw_type]) {
            tab = await Overview[item.hw_type](item, request, req);
        }

        if (tab.content.length !== 0) {
            const customLabel = 'overview-' + item.subsystem + "-" + item.label;
            tab.export = await this.createPdfExport("overview", tab, request, customLabel);
        }

        return tab;
    }

    // VMWare overview
    static async vmware(item: ObjectItem, request: OverviewRequest, req?: Request): Promise<Tab> {
        let tab: Tab = {
            title: "Overview",
            content: []
        };

        if (item.subsystem === 'cluster') {

            tab.content.push({
                type: BOX_TYPE.TextBox,
                styleClass: TEXT_STYLE_CLASS.h2,
                text: "Configuration"
            } as TextBox)

            let esxis = await getDataSource().getRepository(ObjectItem).find({
                where: {
                    subsystem: 'esxi',
                    parents: {
                        parent: item.item_id
                    }
                }, relations: {
                    parents: true
                }
            })

            if (req) {
                esxis = await ACLCheck.filterObjectItemsWithRequest(req, esxis);
            }

            let respools = await getDataSource().getRepository(ObjectItem).find({
                where: {
                    subsystem: 'respool',
                    parents: {
                        parent: item.item_id
                    }
                }, relations: {
                    parents: true
                }
            })

            if (req) {
                respools = await ACLCheck.filterObjectItemsWithRequest(req, respools);
            }

            const esxiConfigurationTable = new ConfigurationTable(esxis.map(item => item.item_id), ['vcente_name', 'cluste_name', 'host_ghz', 'host_memorySize_gb', 'hw_numCpuCores', 'hw_numCpuThreads', 'sw_fullName', 'esxi_uptime_days', 'hw_vendor', 'hw_model', 'hw_cpuModel']);
            esxiConfigurationTable.setItemLabel("ESXi");
            esxiConfigurationTable.setSumProperties(['host_ghz', 'host_memorySize_gb', 'hw_numCpuCores', 'hw_numCpuThreads']);
            esxiConfigurationTable.setAcl(req);
            tab.content.push(await esxiConfigurationTable.generate());

            tab.content.push({
                type: BOX_TYPE.TextBox,
                styleClass: TEXT_STYLE_CLASS.h2,
                text: "Resource pools configuration"
            } as TextBox)

            const respoolConfigurationTable = new ConfigurationTable(respools.map(item => item.item_id), ['cpu_reservation', 'cpu_limit', 'cpu_alloc_type', 'cpu_shares', 'cpu_value', 'mem_reservation', 'mem_limit', 'mem_alloc_type', 'mem_shares', 'mem_value']);
            respoolConfigurationTable.setItemLabel("Resource Pool");
            respoolConfigurationTable.setAcl(req);
            tab.content.push(await respoolConfigurationTable.generate());

            tab.content.push({
                type: BOX_TYPE.TextBox,
                styleClass: TEXT_STYLE_CLASS.h2,
                text: "Performance"
            } as TextBox)

            const cpuMetrics = [{
                label: 'CPU Total effective',
                metric: 'cpu_total',
                ...metricTypes.cpu_ghz
            }, {
                label: 'CPU Utilization',
                metric: 'cpu_usage',
                ...metricTypes.cpu_ghz
            }]

            const memoryMetrics = [{
                label: 'Memory Total effective',
                metric: 'memory_total',
                ...metricTypes.memory
            }, {
                label: 'Memory Granted',
                metric: 'memory_granted',
                ...metricTypes.memory
            }, {
                label: 'Memory Consumed',
                metric: 'memory_consumed',
                ...metricTypes.memory
            }, {
                label: 'Memory Active',
                metric: 'memory_active',
                ...metricTypes.memory
            }, {
                label: 'Memory Balloon',
                metric: 'memory_baloon',
                ...metricTypes.memory
            }, {
                label: 'Memory Swap out',
                metric: 'memory_swap',
                ...metricTypes.memory
            }]

            const maxAvgValues = await new MetricsWrapper(cpuMetrics.map(metric => metric.metric).concat(memoryMetrics.map(metric => metric.metric)), [item.item_id]).getAvgAndMaxByTime(request.start, request.end);

            let perfCpuTable = new Table()
                .addHeader({ value: item.label })
                .addHeader({ value: 'average', number: true, decimal: metricTypes.cpu_ghz.defaultPrecision, unit: metricTypes.cpu_ghz.unit, prefix: metricTypes.cpu_ghz.defaultPrefix })
                .addHeader({ value: 'maximum', number: true, decimal: metricTypes.cpu_ghz.defaultPrecision, unit: metricTypes.cpu_ghz.unit, prefix: metricTypes.cpu_ghz.defaultPrefix });

            for (const metric of cpuMetrics) {
                perfCpuTable.addRow([
                    { order: 0, value: metric.label },
                    { order: 1, value: maxAvgValues[item.item_id] && maxAvgValues[item.item_id][metric.metric] ? maxAvgValues[item.item_id][metric.metric].avg : null },
                    { order: 2, value: maxAvgValues[item.item_id] && maxAvgValues[item.item_id][metric.metric] ? maxAvgValues[item.item_id][metric.metric].max : null }
                ]);
            }

            tab.content.push(perfCpuTable.generateBox());

            let perfMemoryTable = new Table()
                .addHeader({ value: item.label })
                .addHeader({ value: 'average', number: true, decimal: metricTypes.memory.defaultPrecision, unit: metricTypes.memory.unit, prefix: metricTypes.memory.defaultPrefix })
                .addHeader({ value: 'maximum', number: true, decimal: metricTypes.memory.defaultPrecision, unit: metricTypes.memory.unit, prefix: metricTypes.memory.defaultPrefix });

            for (const metric of memoryMetrics) {
                perfMemoryTable.addRow([
                    { order: 0, value: metric.label },
                    { order: 1, value: maxAvgValues[item.item_id] && maxAvgValues[item.item_id][metric.metric] ? maxAvgValues[item.item_id][metric.metric].avg : null },
                    { order: 2, value: maxAvgValues[item.item_id] && maxAvgValues[item.item_id][metric.metric] ? maxAvgValues[item.item_id][metric.metric].max : null }
                ]);
            }

            tab.content.push(perfMemoryTable.generateBox());

            let vms = await getDataSource().getRepository(ObjectItem).find({
                where: {
                    subsystem: 'vm',
                    parents: {
                        parent: item.item_id
                    }
                }, relations: {
                    parents: true
                }
            })

            vms = await ACLCheck.filterObjectItemsWithRequest(req, vms);

            tab.content.push({
                label: "Cluster",
                type: BOX_TYPE.SingleTimeRangeGraphBox,
                metrics: [
                    new VmwareMetrics.Metric('cluster', 'cpu_total')
                        .getGraph(CHART_TYPE.line, false, 0, Color.metric.cpu.available),
                    new VmwareMetrics.Metric('cluster', 'cpu_usage')
                        .getGraph(CHART_TYPE.line, false, 1, Color.metric.cpu.used)
                ],
                uuids: [item.item_id],
                aggregated: false,
                start: request.start,
                end: request.end
            } as SingleTimeRangeGraphBox);

            tab.content.push({
                label: "Cluster",
                type: BOX_TYPE.SingleTimeRangeGraphBox,
                metrics: [
                    new VmwareMetrics.Metric('cluster', 'memory_total')
                        .getGraph(CHART_TYPE.line, false, 0, Color.vmware.metric.memory.total),
                    new VmwareMetrics.Metric('cluster', 'memory_granted')
                        .getGraph(CHART_TYPE.line, false, 1, Color.vmware.metric.memory.granted),
                    new VmwareMetrics.Metric('cluster', 'memory_consumed')
                        .getGraph(CHART_TYPE.line, false, 2, Color.vmware.metric.memory.consumed),
                    new VmwareMetrics.Metric('cluster', 'memory_active')
                        .getGraph(CHART_TYPE.line, false, 3, Color.vmware.metric.memory.active),
                    new VmwareMetrics.Metric('cluster', 'memory_baloon')
                        .getGraph(CHART_TYPE.line, false, 4, Color.vmware.metric.memory.baloon),
                    new VmwareMetrics.Metric('cluster', 'memory_swap')
                        .getGraph(CHART_TYPE.line, false, 5, Color.vmware.metric.memory.swap),
                ],
                uuids: [item.item_id],
                aggregated: false,
                start: request.start,
                end: request.end
            } as SingleTimeRangeGraphBox);

            tab.content.push({
                label: "Server",
                type: BOX_TYPE.SingleTimeRangeGraphBox,
                metrics: [
                    new VmwareMetrics.Metric('esxi', 'cpu_usage')
                        .getAggrGraph(CHART_TYPE.area, true, 0)
                ],
                uuids: esxis.map(esxi => esxi.item_id),
                aggregated: true,
                start: request.start,
                end: request.end
            } as SingleTimeRangeGraphBox);

            tab.content.push({
                label: "Server",
                type: BOX_TYPE.SingleTimeRangeGraphBox,
                metrics: [
                    new VmwareMetrics.Metric('vm', 'network_received')
                        .getGraph(CHART_TYPE.area, true, -1, Color.metric.network.throughput.read),
                    new VmwareMetrics.Metric('vm', 'network_transmitted')
                        .getGraph(CHART_TYPE.area, true, 1, Color.metric.network.throughput.write)
                ],
                uuids: esxis.map(esxi => esxi.item_id),
                aggregated: true,
                start: request.start,
                end: request.end
            } as SingleTimeRangeGraphBox);

            tab.content.push({
                label: "VM",
                parent: {
                    label: 'ESXi',
                    subsystem: 'esxi'
                },
                type: BOX_TYPE.SingleTimeRangeGraphBox,
                metrics: [
                    new VmwareMetrics.Metric('vm', 'cpu_usage')
                        .getAggrGraph(CHART_TYPE.area, true, 0, METRIC_AGGREGATE.items)
                ],
                uuids: vms.map(vm => vm.item_id),
                aggregated: true,
                start: request.start,
                end: request.end
            } as SingleTimeRangeGraphBox);

        }

        return tab;

    }

    // Power overview
    static async power(item: ObjectItem, request: OverviewRequest, req?: Request): Promise<Tab> {

        let tab: Tab = {
            title: "Overview",
            content: []
        };
        if (item.subsystem === 'server') {
            // server overview
            let serverTable = new Table()
                .addHeader({ value: 'Server', property: 'SystemName', url: '{{this}}' })
                .addHeader({ value: 'State', property: 'State' })
                .addHeader({ value: 'MachineType', property: 'MachineType' })
                .addHeader({ value: 'Model', property: 'Model' })
                .addHeader({ value: 'SerialNumber', property: 'SerialNumber' })
                .addHeader({ value: 'Cores', property: 'InstalledSystemProcessorUnits', number: true, unit: UNIT.cpu_core })
                .addHeader({ value: 'Cores Free', property: 'CurrentAvailableSystemProcessorUnits', number: true, unit: UNIT.cpu_core })
                .addHeader({ value: 'Memory', property: 'InstalledSystemMemory', number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.gibi, decimal: 0 })
                .addHeader({ value: 'Memory Free', property: 'CurrentAvailableSystemMemory', number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.gibi, decimal: 0 })
                .addHeader({ value: 'ConfigurableSystemProcessorUnits', property: 'ConfigurableSystemProcessorUnits' })
                .addHeader({ value: 'SystemTime', property: 'SystemTime', unit: UNIT.timestamp, number: true })
                .addHeader({ value: 'ConfigurableSystemMemory', property: 'ConfigurableSystemMemory', number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.gibi, decimal: 0 })
                .addHeader({ value: 'SystemFirmware', property: 'SystemFirmware' })

            await serverTable.addPropertiesItems([item.item_id]);
            tab.content.push(serverTable.generatePivotBox());

            let vms = await getDataSource().getRepository(ObjectItem).find({
                relations: {
                    parents: {
                        _parent: true
                    }
                },
                where: {
                    subsystem: 'vm',
                    parents: {
                        _parent: {
                            item_id: item.item_id
                        }
                    }
                }
            })

            if (req) {
                vms = await ACLCheck.filterObjectItemsWithRequest(req, vms);
            }

            tab.content.push({
                label: "Server",
                type: BOX_TYPE.SingleTimeRangeGraphBox,
                metrics: [
                    new PowerMetrics.cpu_physical_cores().init(),
                    new PowerMetrics.ServerCpu_utilization_coresMetric().init(),
                    new PowerMetrics.ServertotalProcUnitsMetric().init(),
                ],
                uuids: [item.item_id],
                aggregated: false,
                start: request.start,
                end: request.end
            } as SingleTimeRangeGraphBox);

            tab.content.push({
                label: "Server",
                type: BOX_TYPE.SingleTimeRangeGraphBox,
                metrics: [
                    new PowerMetrics.ServerassignedMemToLparsMetric().init(),
                    new PowerMetrics.ServeravailableMemMetric().init(),
                    new PowerMetrics.ServersystemFirmwareUtilAssignedMemMetric().init(),
                ],
                uuids: [item.item_id],
                aggregated: false,
                start: request.start,
                end: request.end
            } as SingleTimeRangeGraphBox);

            tab.content.push({
                type: BOX_TYPE.SingleTimeRangeGraphBox,
                label: "LPAR Totals CPU phys",
                metrics: [
                    new PowerMetrics.VmutilizedProcUnitsAggrMetric().init(),
                ],
                uuids: vms.map(item => item.item_id),
                aggregated: true,
                start: request.start,
                end: request.end
            } as SingleTimeRangeGraphBox);

            tab.content.push({
                type: BOX_TYPE.SingleTimeRangeGraphBox,
                label: "LPAR Totals CPU phys %",
                metrics: [
                    new PowerMetrics.VmutilizedProcUnitsPercentAggrMetric().init(),
                ],
                uuids: vms.map(item => item.item_id),
                aggregated: true,
                start: request.start,
                end: request.end
            } as SingleTimeRangeGraphBox);

            tab.content.push({
                type: BOX_TYPE.SingleTimeRangeGraphBox,
                label: "LPAR Totals CPU usage",
                metrics: [
                    new PowerMetrics.VmCpu_utilization_coresMetric().init(),
                ],
                uuids: vms.map(item => item.item_id),
                aggregated: true,
                start: request.start,
                end: request.end
            } as SingleTimeRangeGraphBox);

            tab.content.push({
                type: BOX_TYPE.SingleTimeRangeGraphBox,
                label: "LPAR Totals CPU usage %",
                metrics: [
                    new PowerMetrics.VmCpu_utilization_percentMetric().init(),
                ],
                uuids: vms.map(item => item.item_id),
                aggregated: true,
                start: request.start,
                end: request.end
            } as SingleTimeRangeGraphBox);

            tab.content.push({
                type: BOX_TYPE.SingleTimeRangeGraphBox,
                label: "LPAR Totals Memory",
                metrics: [
                    new PowerMetrics.VmLogicalMemAggrMetric().init(),
                ],
                uuids: vms.map(item => item.item_id),
                aggregated: true,
                start: request.start,
                end: request.end
            } as SingleTimeRangeGraphBox);

            let sea = await getDataSource().getRepository(ObjectItem).find({
                relations: {
                    parents: {
                        _parent: true
                    }
                },
                where: {
                    subsystem: 'sea',
                    parents: {
                        _parent: {
                            item_id: item.item_id
                        }
                    }
                }
            })

            if (req) {
                sea = await ACLCheck.filterObjectItemsWithRequest(req, sea);
            }

            if (sea.length > 0) {
                tab.content.push({
                    type: BOX_TYPE.SingleTimeRangeGraphBox,
                    label: "SEA Data",
                    metrics: [
                        new PowerMetrics.SeareceivedBytesAggrMetric().init(), new PowerMetrics.SeasentBytesAggrMetric().init()
                    ],
                    uuids: sea.map(item => item.item_id),
                    aggregated: true,
                    start: request.start,
                    end: request.end
                } as SingleTimeRangeGraphBox);
                tab.content.push({
                    type: BOX_TYPE.SingleTimeRangeGraphBox,
                    label: "SEA Packets",
                    metrics: [
                        new PowerMetrics.SeareceivedPacketsAggrMetric().init(), new PowerMetrics.SeasentPacketsAggrMetric().init()
                    ],
                    uuids: sea.map(item => item.item_id),
                    aggregated: true,
                    start: request.start,
                    end: request.end
                } as SingleTimeRangeGraphBox);
            }

            let fibers = await getDataSource().getRepository(ObjectItem).find({
                relations: {
                    parents: {
                        _parent: true
                    }
                },
                where: {
                    subsystem: 'fiber',
                    parents: {
                        _parent: {
                            item_id: item.item_id
                        }
                    }
                }
            })

            if (req) {
                fibers = await ACLCheck.filterObjectItemsWithRequest(req, fibers);
            }

            if (fibers.length > 0) {
                tab.content.push({
                    type: BOX_TYPE.SingleTimeRangeGraphBox,
                    label: "SAN Data",
                    metrics: [
                        new PowerMetrics.FiberreadBytesAggrMetric().init(), new PowerMetrics.FiberwriteBytesAggrMetric().init()
                    ],
                    uuids: fibers.map(item => item.item_id),
                    aggregated: true,
                    start: request.start,
                    end: request.end
                } as SingleTimeRangeGraphBox);
                tab.content.push({
                    type: BOX_TYPE.SingleTimeRangeGraphBox,
                    label: "SAN IO",
                    metrics: [
                        new PowerMetrics.FibernumOfReadsAggrMetric().init(), new PowerMetrics.FibernumOfWritesAggrMetric().init()
                    ],
                    uuids: fibers.map(item => item.item_id),
                    aggregated: true,
                    start: request.start,
                    end: request.end
                } as SingleTimeRangeGraphBox);
            }

            let generic = await getDataSource().getRepository(ObjectItem).find({
                relations: {
                    parents: {
                        _parent: true
                    }
                },
                where: {
                    subsystem: 'generic',
                    parents: {
                        _parent: {
                            item_id: item.item_id
                        }
                    }
                }
            })

            if (req) {
                generic = await ACLCheck.filterObjectItemsWithRequest(req, generic);
            }

            if (generic.length > 0) {
                tab.content.push({
                    type: BOX_TYPE.SingleTimeRangeGraphBox,
                    label: "LAN Data",
                    metrics: [
                        new PowerMetrics.GenericreceivedBytesAggrMetric().init(), new PowerMetrics.GenericsentBytesAggrMetric().init()
                    ],
                    uuids: generic.map(item => item.item_id),
                    aggregated: true,
                    start: request.start,
                    end: request.end
                } as SingleTimeRangeGraphBox);
                tab.content.push({
                    type: BOX_TYPE.SingleTimeRangeGraphBox,
                    label: "LAN Packets",
                    metrics: [
                        new PowerMetrics.GenericreceivedPacketsAggrMetric().init(), new PowerMetrics.GenericsentPacketsAggrMetric().init()
                    ],
                    uuids: generic.map(item => item.item_id),
                    aggregated: true,
                    start: request.start,
                    end: request.end
                } as SingleTimeRangeGraphBox);
            }

            let genericv = await getDataSource().getRepository(ObjectItem).find({
                relations: {
                    parents: {
                        _parent: true
                    }
                },
                where: {
                    subsystem: 'genericv',
                    parents: {
                        _parent: {
                            item_id: item.item_id
                        }
                    }
                }
            })

            if (req) {
                genericv = await ACLCheck.filterObjectItemsWithRequest(req, genericv);
            }

            if (genericv.length > 0) {
                tab.content.push({
                    type: BOX_TYPE.SingleTimeRangeGraphBox,
                    label: "vLAN Data",
                    metrics: [
                        new PowerMetrics.GenericvreceivedBytesAggrMetric().init(), new PowerMetrics.GenericvsentBytesAggrMetric().init()
                    ],
                    uuids: genericv.map(item => item.item_id),
                    aggregated: true,
                    start: request.start,
                    end: request.end
                } as SingleTimeRangeGraphBox);
                tab.content.push({
                    type: BOX_TYPE.SingleTimeRangeGraphBox,
                    label: "vLAN Packets",
                    metrics: [
                        new PowerMetrics.GenericvreceivedPacketsAggrMetric().init(), new PowerMetrics.GenericvsentPacketsAggrMetric().init()
                    ],
                    uuids: genericv.map(item => item.item_id),
                    aggregated: true,
                    start: request.start,
                    end: request.end
                } as SingleTimeRangeGraphBox);
            }

            let genericvirtual = await getDataSource().getRepository(ObjectItem).find({
                relations: {
                    parents: {
                        _parent: true
                    }
                },
                where: {
                    subsystem: 'genericvirtual',
                    parents: {
                        _parent: {
                            item_id: item.item_id
                        }
                    }
                }
            })

            if (req) {
                genericvirtual = await ACLCheck.filterObjectItemsWithRequest(req, genericvirtual);
            }

            if (genericvirtual.length > 0) {
                tab.content.push({
                    type: BOX_TYPE.SingleTimeRangeGraphBox,
                    label: "vSCSI Data",
                    metrics: [
                        new PowerMetrics.GenericvirtualreadBytesAggrMetric().init(), new PowerMetrics.GenericvirtualwriteBytesAggrMetric().init()
                    ],
                    uuids: genericvirtual.map(item => item.item_id),
                    aggregated: true,
                    start: request.start,
                    end: request.end
                } as SingleTimeRangeGraphBox);
                tab.content.push({
                    type: BOX_TYPE.SingleTimeRangeGraphBox,
                    label: "vSCSI IO",
                    metrics: [
                        new PowerMetrics.GenericvirtualnumOfReadsAggrMetric().init(), new PowerMetrics.GenericvirtualnumOfWritesAggrMetric().init()
                    ],
                    uuids: genericvirtual.map(item => item.item_id),
                    aggregated: true,
                    start: request.start,
                    end: request.end
                } as SingleTimeRangeGraphBox);
            }

            let genericphysical = await getDataSource().getRepository(ObjectItem).find({
                relations: {
                    parents: {
                        _parent: true
                    }
                },
                where: {
                    subsystem: 'genericphysical',
                    parents: {
                        _parent: {
                            item_id: item.item_id
                        }
                    }
                }
            })

            if (req) {
                genericphysical = await ACLCheck.filterObjectItemsWithRequest(req, genericphysical);
            }

            if (genericphysical.length > 0) {
                tab.content.push({
                    type: BOX_TYPE.SingleTimeRangeGraphBox,
                    label: "SAS Data",
                    metrics: [
                        new PowerMetrics.GenericphysicalreadBytesAggrMetric().init(), new PowerMetrics.GenericphysicalwriteBytesAggrMetric().init()
                    ],
                    uuids: genericphysical.map(item => item.item_id),
                    aggregated: true,
                    start: request.start,
                    end: request.end
                } as SingleTimeRangeGraphBox);
                tab.content.push({
                    type: BOX_TYPE.SingleTimeRangeGraphBox,
                    label: "SAS IO",
                    metrics: [
                        new PowerMetrics.GenericphysicalnumOfReadsAggrMetric().init(), new PowerMetrics.GenericphysicalnumOfWritesAggrMetric().init()
                    ],
                    uuids: genericphysical.map(item => item.item_id),
                    aggregated: true,
                    start: request.start,
                    end: request.end
                } as SingleTimeRangeGraphBox);
            }

            let hea = await getDataSource().getRepository(ObjectItem).find({
                relations: {
                    parents: {
                        _parent: true
                    }
                },
                where: {
                    subsystem: 'hea',
                    parents: {
                        _parent: {
                            item_id: item.item_id
                        }
                    }
                }
            })

            if (req) {
                hea = await ACLCheck.filterObjectItemsWithRequest(req, hea);
            }

            if (hea.length > 0) {
                tab.content.push({
                    type: BOX_TYPE.SingleTimeRangeGraphBox,
                    label: "HEA Data",
                    metrics: [
                        new PowerMetrics.HeareceivedBytesAggrMetric().init(), new PowerMetrics.HeasentBytesAggrMetric().init()
                    ],
                    uuids: hea.map(item => item.item_id),
                    aggregated: true,
                    start: request.start,
                    end: request.end
                } as SingleTimeRangeGraphBox);
                tab.content.push({
                    type: BOX_TYPE.SingleTimeRangeGraphBox,
                    label: "HEA Packets",
                    metrics: [
                        new PowerMetrics.HeareceivedPacketsAggrMetric().init(), new PowerMetrics.HeasentPacketsAggrMetric().init()
                    ],
                    uuids: hea.map(item => item.item_id),
                    aggregated: true,
                    start: request.start,
                    end: request.end
                } as SingleTimeRangeGraphBox);
            }
            let sharedstoragepools = await getDataSource().getRepository(ObjectItem).find({
                relations: {
                    parents: {
                        _parent: true
                    }
                },
                where: {
                    subsystem: 'sharedstoragepool',
                    parents: {
                        _parent: {
                            item_id: item.item_id
                        }
                    }
                }
            })

            if (req) {
                sharedstoragepools = await ACLCheck.filterObjectItemsWithRequest(req, sharedstoragepools);
            }

            if (sharedstoragepools.length > 0) {
                tab.content.push({
                    type: BOX_TYPE.SingleTimeRangeGraphBox,
                    label: "Shared Storage Pool Data",
                    metrics: [
                        new PowerMetrics.SharedstoragepoolreadBytesAggrMetric().init(), new PowerMetrics.SharedstoragepoolwriteBytesAggrMetric().init()
                    ],
                    uuids: hea.map(item => item.item_id),
                    aggregated: true,
                    start: request.start,
                    end: request.end
                } as SingleTimeRangeGraphBox);
                tab.content.push({
                    type: BOX_TYPE.SingleTimeRangeGraphBox,
                    label: "Shared Storage Pool IO",
                    metrics: [
                        new PowerMetrics.SharedstoragepoolnumOfReadsAggrMetric().init(), new PowerMetrics.SharedstoragepoolnumOfWritesAggrMetric().init()
                    ],
                    uuids: hea.map(item => item.item_id),
                    aggregated: true,
                    start: request.start,
                    end: request.end
                } as SingleTimeRangeGraphBox);

            }
            let sriovlogical = await getDataSource().getRepository(ObjectItem).find({
                relations: {
                    parents: {
                        _parent: true
                    }
                },
                where: {
                    subsystem: 'sriovlogical',
                    parents: {
                        _parent: {
                            item_id: item.item_id
                        }
                    }
                }
            })

            if (req) {
                sriovlogical = await ACLCheck.filterObjectItemsWithRequest(req, sriovlogical);
            }

            if (sriovlogical.length > 0) {
                tab.content.push({
                    type: BOX_TYPE.SingleTimeRangeGraphBox,
                    label: "SR-IOV Logical Data",
                    metrics: [
                        new PowerMetrics.SriovlogicalreceivedBytesAggrMetric().init(),
                        new PowerMetrics.SriovlogicalsentBytesAggrMetric().init()
                    ],
                    uuids: sriovlogical.map(item => item.item_id),
                    aggregated: true,
                    start: request.start,
                    end: request.end
                } as SingleTimeRangeGraphBox);
                tab.content.push({
                    type: BOX_TYPE.SingleTimeRangeGraphBox,
                    label: "SR-IOV Logical Packets",
                    metrics: [
                        new PowerMetrics.SriovlogicalreceivedPacketsAggrMetric().init(),
                        new PowerMetrics.SriovlogicalsentPacketsAggrMetric().init()
                    ],
                    uuids: sriovlogical.map(item => item.item_id),
                    aggregated: true,
                    start: request.start,
                    end: request.end
                } as SingleTimeRangeGraphBox);
            }

            let sriovphysical = await getDataSource().getRepository(ObjectItem).find({
                relations: {
                    parents: {
                        _parent: true
                    }
                },
                where: {
                    subsystem: 'sriovphysical',
                    parents: {
                        _parent: {
                            item_id: item.item_id
                        }
                    }
                }
            })

            if (req) {
                sriovphysical = await ACLCheck.filterObjectItemsWithRequest(req, sriovphysical);
            }

            if (sriovphysical.length > 0) {
                tab.content.push({
                    type: BOX_TYPE.SingleTimeRangeGraphBox,
                    label: "SR-IOV Physical Data",
                    metrics: [
                        new PowerMetrics.SriovphysicalreceivedBytesAggrMetric().init(),
                        new PowerMetrics.SriovphysicalsentBytesAggrMetric().init()
                    ],
                    uuids: sriovphysical.map(item => item.item_id),
                    aggregated: true,
                    start: request.start,
                    end: request.end
                } as SingleTimeRangeGraphBox);
                tab.content.push({
                    type: BOX_TYPE.SingleTimeRangeGraphBox,
                    label: "SR-IOV Physical Packets",
                    metrics: [
                        new PowerMetrics.SriovphysicalreceivedPacketsAggrMetric().init(),
                        new PowerMetrics.SriovphysicalsentPacketsAggrMetric().init()
                    ],
                    uuids: sriovphysical.map(item => item.item_id),
                    aggregated: true,
                    start: request.start,
                    end: request.end
                } as SingleTimeRangeGraphBox);
            }

            let virtualethernet = await getDataSource().getRepository(ObjectItem).find({
                relations: {
                    parents: {
                        _parent: true
                    }
                },
                where: {
                    subsystem: 'virtualethernet',
                    parents: {
                        _parent: {
                            item_id: item.item_id
                        }
                    }
                }
            })

            if (req) {
                virtualethernet = await ACLCheck.filterObjectItemsWithRequest(req, virtualethernet);
            }

            if (virtualethernet.length > 0) {
                tab.content.push({
                    type: BOX_TYPE.SingleTimeRangeGraphBox,
                    label: "Virtual Ethernet Data",
                    metrics: [
                        new PowerMetrics.VirtualethernetreceivedBytesAggrMetric().init(),
                        new PowerMetrics.VirtualethernetsentBytesAggrMetric().init()
                    ],
                    uuids: virtualethernet.map(item => item.item_id),
                    aggregated: true,
                    start: request.start,
                    end: request.end
                } as SingleTimeRangeGraphBox);
                tab.content.push({
                    type: BOX_TYPE.SingleTimeRangeGraphBox,
                    label: "Virtual Ethernet Packets",
                    metrics: [
                        new PowerMetrics.VirtualethernetreceivedPacketsAggrMetric().init(),
                        new PowerMetrics.VirtualethernetsentPacketsAggrMetric().init()
                    ],
                    uuids: virtualethernet.map(item => item.item_id),
                    aggregated: true,
                    start: request.start,
                    end: request.end
                } as SingleTimeRangeGraphBox);
                tab.content.push({
                    type: BOX_TYPE.SingleTimeRangeGraphBox,
                    label: "Virtual Ethernet Data Physical",
                    metrics: [
                        new PowerMetrics.VirtualethernetreceivedPhysicalBytesAggrMetric().init(),
                        new PowerMetrics.VirtualethernetsentPhysicalBytesAggrMetric().init()
                    ],
                    uuids: virtualethernet.map(item => item.item_id),
                    aggregated: true,
                    start: request.start,
                    end: request.end
                } as SingleTimeRangeGraphBox);
                tab.content.push({
                    type: BOX_TYPE.SingleTimeRangeGraphBox,
                    label: "Virtual Ethernet Packets Physical",
                    metrics: [
                        new PowerMetrics.VirtualethernetreceivedPhysicalPacketsAggrMetric().init(),
                        new PowerMetrics.VirtualethernetsentPhysicalPacketsAggrMetric().init()
                    ],
                    uuids: virtualethernet.map(item => item.item_id),
                    aggregated: true,
                    start: request.start,
                    end: request.end
                } as SingleTimeRangeGraphBox);
            }


        } else if (item.subsystem === 'vm') {
            // vm overview
            let vmTable = new Table()
                .addHeader({ value: 'Server', property: '{{parent:server}}' })
                .addHeader({ value: 'Name', property: '{{this}}' })
                .addHeader({ value: 'State', property: 'PartitionState' })
                .addHeader({ value: 'Processing Units', property: 'CurrentProcessingUnits' })
                .addHeader({ value: 'Processors', property: 'CurrentProcessors' })
                .addHeader({ value: 'Desired Processors', property: 'DesiredProcessors' })
                .addHeader({ value: 'Desired Virtual Processors', property: 'DesiredVirtualProcessors' })
                .addHeader({ value: 'Allocated Virtual Processors', property: 'AllocatedVirtualProcessors' })
                .addHeader({ value: 'Run Processors', property: 'RunProcessors' })
                //.addHeader({ value: 'MinProcessingUnits', property: 'CurrentMinimumProcessingUnits' })
                //.addHeader({ value: 'MinProcessors', property: 'CurrentMinimumProcessors' })
                //.addHeader({ value: 'MaxProcessingUnits', property: 'CurrentMaximumProcessingUnits' })
                //.addHeader({ value: 'MaxProcessors', property: 'CurrentMaximumProcessors' })
                //.addHeader({ value: 'MinVirtualProcessors', property: 'CurrentMinimumVirtualProcessors' })
                //.addHeader({ value: 'MaxVirtualProcessors', property: 'CurrentMaximumVirtualProcessors' })
                .addHeader({ value: 'Sharing Mode', property: 'CurrentSharingMode' })
                .addHeader({ value: 'Uncapped Weight', property: 'CurrentUncappedWeight' })
                .addHeader({ value: 'SharedPool', property: 'SharedPoolLabel' })
                .addHeader({ value: 'OS Version', property: 'OperatingSystemVersion' })
            await vmTable.addPropertiesItems([item.item_id]);
            tab.content.push(vmTable.generatePivotBox());

            tab.content.push({
                type: BOX_TYPE.SingleTimeRangeGraphBox,
                label: "LPAR CPU",
                metrics: [
                    new PowerMetrics.VmEntitledProcUnitsMetric().init(),
                    new PowerMetrics.VmMaxVirtualProcessorsMetric().init(),
                    new PowerMetrics.VmUtilizedProcUnitsMetric().init(),
                    {
                        ...new PowerMetrics.VmUtilizedProcUnitsMaxMetric().init(),
                        color: Color.metric.secondary
                    }
                ],
                uuids: [item.item_id],
                aggregated: false,
                start: request.start,
                end: request.end
            } as SingleTimeRangeGraphBox);

            tab.content.push({
                type: BOX_TYPE.SingleTimeRangeGraphBox,
                label: "LPAR Memory",
                metrics: [
                    new PowerMetrics.VmLogicalMemAggrMetric().init()
                ],
                uuids: [item.item_id],
                aggregated: false,
                start: request.start,
                end: request.end
            } as SingleTimeRangeGraphBox);
        }

        return tab;
    }

    static async ovirt(item: ObjectItem, request: OverviewRequest, req?: Request): Promise<Tab> {
        let tab: Tab = {
            title: "Overview",
            content: []
        };

        let vms = await getDataSource().getRepository(ObjectItem).find({
            relations: {
                parents: true
            },
            where: {
                subsystem: 'vm',
                parents: {
                    parent: item.item_id
                }
            }
        });

        if (req) {
            vms = await ACLCheck.filterObjectItemsWithRequest(req, vms);
        }

        tab.content.push({
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Configuration"
        } as TextBox)

        const hostConfigurationTable = new ConfigurationTable([item.item_id], ['fqdn_or_ip'], ['datacenter', 'cluster']);
        tab.content.push(await hostConfigurationTable.generate());

        const configurations = await MetricsWrapper.getConfigurationFindClass(item.hw_type, item.subsystem);

        interface Properties {
            key: string;
            isNumber: boolean;
        }

        const properties: Properties[] = [
            {key: 'memory_size', isNumber: true},
            {key: 'swap_size', isNumber: true},
            {key: 'cpu_model', isNumber: false},
            {key: 'cpu_speed', isNumber: true},
            {key: 'number_of_cores', isNumber: true},
            {key: 'number_of_sockets', isNumber: true},
            {key: 'host_os', isNumber: false},
            {key: 'kernel_version', isNumber: false},
            {key: 'kvm_version', isNumber: false},
            {key: 'threads_per_core', isNumber: true},
            {key: 'hardware_product_name', isNumber: false},
            {key: 'hardware_serial_number', isNumber: false},
        ];
        let hostConfigurationPivotTable = new Table();

        for (const property of properties) {
            let isNumber = false;
            if (!configurations[property.key]) {
                hostConfigurationPivotTable.addHeader({
                    value: property.key,
                    number: isNumber ? isNumber : undefined
                });
            } else {
                hostConfigurationPivotTable.addHeader({
                    value: configurations[property.key].label ? configurations[property.key].label : property.key,
                    property: property.key,
                    number: property.isNumber ? property.isNumber : undefined,
                    unit: configurations[property.key].unit ? configurations[property.key].unit : undefined,
                    prefix: configurations[property.key].defaultPrefix ? configurations[property.key].defaultPrefix : undefined,
                    decimal: configurations[property.key].decimal !== undefined ? configurations[property.key].decimal : undefined
                });
            }
        }
        await hostConfigurationPivotTable.addPropertiesItems([item.item_id]);
        tab.content.push(hostConfigurationPivotTable.generatePivotBox());

        tab.content.push({
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Performance"
        } as TextBox)

        const cpuMetrics = [{
            label: 'CPU Total Cores',
            metric: 'cpu_cores',
            ...metricTypes.cpu_core
        }, {
            label: 'CPU Cores usage',
            metric: 'cpu_utilization_cores',
            ...metricTypes.cpu_core
        }];

        const memoryMetrics = [{
            label: 'Memory Used',
            metric: 'used_mem',
            ...metricTypes.memory
        }, {
            label: 'Memory Free',
            metric: 'free_mem',
            ...metricTypes.memory
        }];

        const maxAvgValues = await new MetricsWrapper(cpuMetrics.map(metric => metric.metric).concat(memoryMetrics.map(metric => metric.metric)), [item.item_id]).getAvgAndMaxByTime(request.start, request.end);

        let perfCpuTable = new Table()
            .addHeader({ value: item.label })
            .addHeader({ value: 'average', number: true, decimal: metricTypes.cpu_core.defaultPrecision, unit: metricTypes.cpu_core.unit, prefix: metricTypes.cpu_core.defaultPrefix })
            .addHeader({ value: 'maximum', number: true, decimal: metricTypes.cpu_core.defaultPrecision, unit: metricTypes.cpu_core.unit, prefix: metricTypes.cpu_core.defaultPrefix });

        for (const metric of cpuMetrics) {
            perfCpuTable.addRow([
                { order: 0, value: metric.label },
                { order: 1, value: maxAvgValues[item.item_id] && maxAvgValues[item.item_id][metric.metric] ? maxAvgValues[item.item_id][metric.metric].avg : null },
                { order: 2, value: maxAvgValues[item.item_id] && maxAvgValues[item.item_id][metric.metric] ? maxAvgValues[item.item_id][metric.metric].max : null }
            ]);
        }

        tab.content.push(perfCpuTable.generateBox());

        let perfMemoryTable = new Table()
            .addHeader({ value: item.label })
            .addHeader({ value: 'average', number: true, decimal: metricTypes.memory.defaultPrecision, unit: metricTypes.memory.unit, prefix: metricTypes.memory.defaultPrefix })
            .addHeader({ value: 'maximum', number: true, decimal: metricTypes.memory.defaultPrecision, unit: metricTypes.memory.unit, prefix: metricTypes.memory.defaultPrefix });

        for (const metric of memoryMetrics) {
            perfMemoryTable.addRow([
                { order: 0, value: metric.label },
                { order: 1, value: maxAvgValues[item.item_id] && maxAvgValues[item.item_id][metric.metric] ? maxAvgValues[item.item_id][metric.metric].avg : null },
                { order: 2, value: maxAvgValues[item.item_id] && maxAvgValues[item.item_id][metric.metric] ? maxAvgValues[item.item_id][metric.metric].max : null }
            ]);
        }

        tab.content.push(perfMemoryTable.generateBox());

        tab.content.push({
            type: BOX_TYPE.SingleTimeRangeGraphBox,
            label: "Host CPU %",
            metrics: [
                new OvirtMetrics.Metric('host', 'cpu_utilization_percent')
                    .getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)
            ],
            uuids: [item.item_id],
            aggregated: false,
            start: request.start,
            end: request.end
        } as SingleTimeRangeGraphBox);

        tab.content.push({
            type: BOX_TYPE.SingleTimeRangeGraphBox,
            label: "Host CPU",
            metrics: [
                new OvirtMetrics.Metric('host', 'cpu_utilization_cores')
                    .getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)
            ],
            uuids: [item.item_id],
            aggregated: false,
            start: request.start,
            end: request.end
        } as SingleTimeRangeGraphBox);

        tab.content.push({
            type: BOX_TYPE.SingleTimeRangeGraphBox,
            label: "Host Memory",
            metrics: [
                new OvirtMetrics.Metric('host', 'used_mem')
                    .getGraph(CHART_TYPE.area, true, 1, Color.metric.memory.used),
                new OvirtMetrics.Metric('host', 'free_mem')
                    .getGraph(CHART_TYPE.area, true, 2, Color.metric.memory.free)
            ],
            uuids: [item.item_id],
            aggregated: false,
            start: request.start,
            end: request.end
        } as SingleTimeRangeGraphBox);

        tab.content.push({
            type: BOX_TYPE.SingleTimeRangeGraphBox,
            label: "VM CPU %",
            metrics: [
                new OvirtMetrics.Metric('vm', 'cpu_utilization_percent')
                  .getAggrGraph(CHART_TYPE.area, true, 0)
            ],
            uuids: vms.map(item => item.item_id),
            aggregated: true,
            start: request.start,
            end: request.end
        } as SingleTimeRangeGraphBox);

        tab.content.push({
            type: BOX_TYPE.SingleTimeRangeGraphBox,
            label: "VM CPU",
            metrics: [
                new OvirtMetrics.Metric('vm', 'cpu_utilization_cores')
                  .getAggrGraph(CHART_TYPE.area, true, 0)
            ],
            uuids: vms.map(item => item.item_id),
            aggregated: true,
            start: request.start,
            end: request.end
        } as SingleTimeRangeGraphBox);

        tab.content.push({
            type: BOX_TYPE.SingleTimeRangeGraphBox,
            label: "VM Memory Used",
            metrics: [
                new OvirtMetrics.Metric('vm', 'used_mem')
                  .getAggrGraph(CHART_TYPE.area, true, 0)
            ],
            uuids: vms.map(item => item.item_id),
            aggregated: true,
            start: request.start,
            end: request.end
        } as SingleTimeRangeGraphBox);

        return tab;
    }

    static async proxmox(item: ObjectItem, request: OverviewRequest, req?: Request): Promise<Tab> {
        let tab: Tab = {
            title: "Overview",
            content: []
        };

        let vms = await getDataSource().getRepository(ObjectItem).find({
            relations: {
                parents: true
            },
            where: {
                subsystem: 'vm',
                parents: {
                    parent: item.item_id
                }
            }
        });

        if (req) {
            vms = await ACLCheck.filterObjectItemsWithRequest(req, vms);
        }

        let storages = await getDataSource().getRepository(ObjectItem).find({
            relations: {
                parents: true
            },
            where: {
                subsystem: 'storage',
                parents: {
                    parent: item.item_id
                }
            }
        });

        if (req) {
            storages = await ACLCheck.filterObjectItemsWithRequest(req, storages);
        }

        tab.content.push({
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Configuration"
        } as TextBox)

        // node
        let nodeTable = new Table()
            .addHeader({ value: 'Name', property: '{{this}}' })
            .addHeader({ value: 'Cluster', property: 'cluster' })
            .addHeader({ value: 'State', property: 'status' })
            .addHeader({ value: 'Uptime', number: true, unit: UNIT.timestamp, property: 'uptime' })
        nodeTable.addPropertiesItems([item.item_id])
        tab.content.push(nodeTable.generateBox());

        tab.content.push({
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Performance"
        } as TextBox)

        const cpuMetrics = [{
            label: 'CPU Total Cores',
            metric: 'maxcpu',
            ...metricTypes.cpu_core
        }, {
            label: 'CPU Cores usage',
            metric: 'cpu_utilization_cores',
            ...metricTypes.cpu_core
        }]

        const memoryMetrics = [{
            label: 'Memory Total',
            metric: 'memtotal',
            ...metricTypes.memory
        }, {
            label: 'Memory Used',
            metric: 'memused',
            ...metricTypes.memory
        }, {
            label: 'Memory Free',
            metric: 'memfree',
            ...metricTypes.memory
        }]

        const maxAvgValues = await new MetricsWrapper(cpuMetrics.map(metric => metric.metric).concat(memoryMetrics.map(metric => metric.metric)), [item.item_id]).getAvgAndMaxByTime(request.start, request.end);

        let perfCpuTable = new Table()
            .addHeader({ value: item.label })
            .addHeader({ value: 'average', number: true, decimal: metricTypes.cpu_core.defaultPrecision, unit: metricTypes.cpu_core.unit, prefix: metricTypes.cpu_core.defaultPrefix })
            .addHeader({ value: 'maximum', number: true, decimal: metricTypes.cpu_core.defaultPrecision, unit: metricTypes.cpu_core.unit, prefix: metricTypes.cpu_core.defaultPrefix });

        for (const metric of cpuMetrics) {
            perfCpuTable.addRow([
                { order: 0, value: metric.label },
                { order: 1, value: maxAvgValues[item.item_id] && maxAvgValues[item.item_id][metric.metric] ? maxAvgValues[item.item_id][metric.metric].avg : null },
                { order: 2, value: maxAvgValues[item.item_id] && maxAvgValues[item.item_id][metric.metric] ? maxAvgValues[item.item_id][metric.metric].max : null }
            ]);
        }

        tab.content.push(perfCpuTable.generateBox());

        let perfMemoryTable = new Table()
            .addHeader({ value: item.label })
            .addHeader({ value: 'average', number: true, decimal: metricTypes.memory.defaultPrecision, unit: metricTypes.memory.unit, prefix: metricTypes.memory.defaultPrefix })
            .addHeader({ value: 'maximum', number: true, decimal: metricTypes.memory.defaultPrecision, unit: metricTypes.memory.unit, prefix: metricTypes.memory.defaultPrefix });

        for (const metric of memoryMetrics) {
            perfMemoryTable.addRow([
                { order: 0, value: metric.label },
                { order: 1, value: maxAvgValues[item.item_id] && maxAvgValues[item.item_id][metric.metric] ? maxAvgValues[item.item_id][metric.metric].avg : null },
                { order: 2, value: maxAvgValues[item.item_id] && maxAvgValues[item.item_id][metric.metric] ? maxAvgValues[item.item_id][metric.metric].max : null }
            ]);
        }

        tab.content.push(perfMemoryTable.generateBox());

        tab.content.push({
            type: BOX_TYPE.SingleTimeRangeGraphBox,
            label: "NODE CPU",
            metrics: [new ProxmoxMetrics.NodeCpuMetric().init()],
            uuids: [item.item_id],
            aggregated: false,
            start: request.start,
            end: request.end
        } as SingleTimeRangeGraphBox);

        tab.content.push({
            type: BOX_TYPE.SingleTimeRangeGraphBox,
            label: "NODE Memory",
            metrics: [
                new ProxmoxMetrics.NodeMemusedMetric().init(),
                new ProxmoxMetrics.NodeMemtotalMetric().init()
            ],
            uuids: [item.item_id],
            aggregated: false,
            start: request.start,
            end: request.end
        } as SingleTimeRangeGraphBox);

        tab.content.push({
            type: BOX_TYPE.SingleTimeRangeGraphBox,
            label: "VM CPU",
            metrics: [
                new ProxmoxMetrics.VmCpuCoresMetric().init()
            ],
            uuids: vms.map(item => item.item_id),
            aggregated: true,
            start: request.start,
            end: request.end
        } as SingleTimeRangeGraphBox);

        tab.content.push({
            type: BOX_TYPE.SingleTimeRangeGraphBox,
            label: "VM Memory",
            metrics: [
                new ProxmoxMetrics.VmMemusedAggrMetric().init()
            ],
            uuids: vms.map(item => item.item_id),
            aggregated: true,
            start: request.start,
            end: request.end
        } as SingleTimeRangeGraphBox);

        tab.content.push({
            type: BOX_TYPE.SingleTimeRangeGraphBox,
            label: "Storage Capacity",
            metrics: [
                new ProxmoxMetrics.StorageUsedAggrMetric().init()
            ],
            uuids: storages.map(item => item.item_id),
            aggregated: true,
            start: request.start,
            end: request.end
        } as SingleTimeRangeGraphBox);

        return tab;
    }

    static async nutanix(item: ObjectItem, request: OverviewRequest, req?: Request): Promise<Tab> {
        let tab: Tab = {
            title: "Overview",
            content: []
        };

        let vms = await getDataSource().getRepository(ObjectItem).find({
            relations: {
                parents: true
            },
            where: {
                subsystem: 'vm',
                parents: {
                    parent: item.item_id
                }
            }
        });

        if (req) {
            vms = await ACLCheck.filterObjectItemsWithRequest(req, vms);
        }

        tab.content.push({
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Configuration"
        } as TextBox)

        // host
        let hostTable = new Table()
            .addHeader({ value: 'Host', property: 'name', url: '{{this}}' })
            .addHeader({ value: 'Adress', property: 'address' })
            .addHeader({ value: 'Memory', number: true, unit: UNIT.bytes, property: 'memory', prefix: UNIT_PREFIX.giga, multiplier: 1024 })
            .addHeader({ value: 'CPU', number: true, unit: UNIT.cpu, property: 'cpu_count' })
            .addHeader({ value: 'Socket', property: 'socket_count' })
            .addHeader({ value: 'CPU model', property: 'cpu_model' })
            .addHeader({ value: 'Version', property: 'version' });
        await hostTable.addPropertiesItems([item.item_id]);
        tab.content.push(hostTable.generateBox());

        tab.content.push({
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Performance"
        } as TextBox)

        const cpuMetrics = [{
            label: 'CPU Total Cores',
            metric: 'cpu_cores',
            ...metricTypes.cpu_core
        }, {
            label: 'CPU Cores usage',
            metric: 'cpu_utilization_cores',
            ...metricTypes.cpu_core
        }]

        const memoryMetrics = [{
            label: 'Memory Total',
            metric: 'memory_total',
            ...metricTypes.memory
        }, {
            label: 'Memory Used',
            metric: 'memory_used',
            ...metricTypes.memory
        }, {
            label: 'Memory Free',
            metric: 'memory_free',
            ...metricTypes.memory
        }]

        const maxAvgValues = await new MetricsWrapper(cpuMetrics.map(metric => metric.metric).concat(memoryMetrics.map(metric => metric.metric)), [item.item_id]).getAvgAndMaxByTime(request.start, request.end);

        let perfCpuTable = new Table()
            .addHeader({ value: item.label })
            .addHeader({ value: 'average', number: true, decimal: metricTypes.cpu_core.defaultPrecision, unit: metricTypes.cpu_core.unit, prefix: metricTypes.cpu_core.defaultPrefix })
            .addHeader({ value: 'maximum', number: true, decimal: metricTypes.cpu_core.defaultPrecision, unit: metricTypes.cpu_core.unit, prefix: metricTypes.cpu_core.defaultPrefix });

        for (const metric of cpuMetrics) {
            perfCpuTable.addRow([
                { order: 0, value: metric.label },
                { order: 1, value: maxAvgValues[item.item_id] && maxAvgValues[item.item_id][metric.metric] ? maxAvgValues[item.item_id][metric.metric].avg : null },
                { order: 2, value: maxAvgValues[item.item_id] && maxAvgValues[item.item_id][metric.metric] ? maxAvgValues[item.item_id][metric.metric].max : null }
            ]);
        }

        tab.content.push(perfCpuTable.generateBox());

        let perfMemoryTable = new Table()
            .addHeader({ value: item.label })
            .addHeader({ value: 'average', number: true, decimal: metricTypes.memory.defaultPrecision, unit: metricTypes.memory.unit, prefix: metricTypes.memory.defaultPrefix })
            .addHeader({ value: 'maximum', number: true, decimal: metricTypes.memory.defaultPrecision, unit: metricTypes.memory.unit, prefix: metricTypes.memory.defaultPrefix });

        for (const metric of memoryMetrics) {
            perfMemoryTable.addRow([
                { order: 0, value: metric.label },
                { order: 1, value: maxAvgValues[item.item_id] && maxAvgValues[item.item_id][metric.metric] ? maxAvgValues[item.item_id][metric.metric].avg : null },
                { order: 2, value: maxAvgValues[item.item_id] && maxAvgValues[item.item_id][metric.metric] ? maxAvgValues[item.item_id][metric.metric].max : null }
            ]);
        }

        tab.content.push(perfMemoryTable.generateBox());

        tab.content.push({
            type: BOX_TYPE.SingleTimeRangeGraphBox,
            label: "NODE CPU",
            metrics: [
                new NutanixMetrics.HostCpuCoresUsageMetric().init(),
                new NutanixMetrics.HostCpuCoresMetric().init()
            ],
            uuids: [item.item_id],
            aggregated: false,
            start: request.start,
            end: request.end
        } as SingleTimeRangeGraphBox);

        tab.content.push({
            type: BOX_TYPE.SingleTimeRangeGraphBox,
            label: "NODE Memory",
            metrics: [
                new NutanixMetrics.HostMemoryUsageMetric().init(),
                new NutanixMetrics.HostMemoryFreeMetric().init()
            ],
            uuids: [item.item_id],
            aggregated: false,
            start: request.start,
            end: request.end
        } as SingleTimeRangeGraphBox);

        tab.content.push({
            type: BOX_TYPE.SingleTimeRangeGraphBox,
            label: "VM CPU",
            metrics: [
                new NutanixMetrics.VmCpuCoresUsageAggrMetric().init()
            ],
            uuids: vms.map(item => item.item_id),
            aggregated: true,
            start: request.start,
            end: request.end
        } as SingleTimeRangeGraphBox);

        tab.content.push({
            type: BOX_TYPE.SingleTimeRangeGraphBox,
            label: "VM Memory",
            metrics: [
                new NutanixMetrics.VmMemoryUsageBytesAggrMetric().init()
            ],
            uuids: vms.map(item => item.item_id),
            aggregated: true,
            start: request.start,
            end: request.end
        } as SingleTimeRangeGraphBox);

        return tab;
    }

    static async netbackup(item: ObjectItem, request: OverviewRequest, req?: Request): Promise<Tab> {
        let tab: Tab = {
            title: "Overview",
            content: []
        };

        const nodes = await getDataSource().getRepository(ObjectItem).find({
            relations: {
                parents: true
            },
            where: {
                subsystem: 'node',
                parents: {
                    parent: item.item_id
                }
            }
        });

        const pools = await getDataSource().getRepository(ObjectItem).find({
            relations: {
                parents: true
            },
            where: {
                subsystem: 'pool',
                parents: {
                    parent: item.item_id
                }
            }
        });


        // Configuration Table

        tab.content.push({
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Device configuration"
        } as TextBox)

        let configurationTable = new Table()
            .addHeader({ value: 'Alias name', property: '{{this}}' })
            .addHeader({ value: 'IP', property: 'ip_address' })
            .addHeader({ value: 'Version', property: 'version' });
        await configurationTable.addPropertiesItems(nodes.map(i => i.item_id));
        tab.content.push(configurationTable.generateBox());


        tab.content.push({
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Capacity"
        } as TextBox)

        tab.content.push(await new CapacityTableBuilder("netbackup-overview", "pool", req)
            // .setUser(undefined)
            .setItemLabel("Pool")
            .addItems(pools.map(i => i.item_id))
            .addDefaultMetrics()
            .addUsed()
            .addTotal()
            .generateBox()
        );

        tab.content.push({
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Performance statistics"
        } as TextBox)

        const tablesInGroup: Box[] = [];

        try {
            const poolMetrics = MetricsWrapper.getMetricsFromEntity(item.hw_type, 'pool');
            let dataMetrics: PTGroup[] = [];

            if (poolMetrics.includes('data_rate')) {
                dataMetrics.push({
                    group: "Total",
                    metric: "data_rate",
                    metricType: metricTypes.throughput,
                })
            }

            if (poolMetrics.includes('read')) {
                dataMetrics.push({
                    group: "Read",
                    metric: "read",
                    metricType: metricTypes.throughput,
                })
            }

            if (poolMetrics.includes('write')) {
                dataMetrics.push({
                    group: "Write",
                    metric: "write",
                    metricType: metricTypes.throughput,
                })
            }

            if (dataMetrics.length !== 0) {
                let dataTable = new PerformanceTable(dataMetrics, {
                    start: request.start,
                    end: request.end
                }, "Data");
                dataTable.addItemIds(
                    pools.map(pool => pool.item_id)
                );

                tablesInGroup.push(await dataTable.genTable());
            }
        } catch (e) {
            console.warn(`[Overview] ${item.hw_type} ${e.message}`);
        }

        if (tablesInGroup.length >= 1) {
            tab.content.push({
                type: BOX_TYPE.TableGroupBox,
                tables: tablesInGroup
            } as TableGroupBox);
        }


        tab.content.push({
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Graphs"
        } as TextBox)

        type SubsystemMetric = {
            [subsystem: string]: string[];
        };
        const subsystem_metric: SubsystemMetric = {
            node: ['data_rate', 'read', 'write'],
            pool: ['data_rate', 'read', 'write', 'jobs_success', 'jobs_activity', 'jobs_fail'],
            host: ['data_rate', 'read', 'write', 'jobs_success', 'jobs_activity', 'jobs_fail'],
            stu: ['data_rate', 'read', 'write', 'jobs_success', 'jobs_activity', 'jobs_fail'],
            policy: ['data_rate', 'read', 'write', 'jobs_success', 'jobs_activity', 'jobs_fail'],
            volume: ['data_rate', 'read', 'write', 'jobs_success', 'jobs_activity', 'jobs_fail'],
            job: ['jobs_success', 'jobs_active', 'jobs_partial', 'jobs_fail'],
        }

        const metrics = ['data_rate', 'read', 'write', 'jobs_success', 'jobs_activity', 'jobs_fail'];

        const hwTypeDefinition = MetricsWrapper.getHwTypeDefinition(ClassKey.BACKUP, item.hw_type);
        // for (const subsystem in hwTypeDefinition.subsystems) {
        for (const subsystem  in subsystem_metric) {

            if (subsystem === 'device') {
                continue;
            }

            try {

                const subsystemDefinition = hwTypeDefinition.subsystems[subsystem];

                const items = await getDataSource().getRepository(ObjectItem).find({
                    relations: {
                        parents: true
                    },
                    where: {
                        subsystem: subsystem,
                        parents: {
                            parent: item.item_id
                        }
                    }
                });

                // skip subsystems with no items to avoid empty graphs
                if (items.length === 0) continue;

                tab.content.push({
                    type: BOX_TYPE.TextBox,
                    styleClass: TEXT_STYLE_CLASS.h2,
                    text: subsystemDefinition.label ? subsystemDefinition.label : subsystem,
                } as TextBox)

                const columns = MetricsWrapper.getMetricsFromEntity(item.hw_type, subsystem);

                const parentType = MetricsWrapper.getParent(ClassKey.BACKUP, item.hw_type, subsystem);

                for (const metric of subsystem_metric[subsystem]) {
                    if (columns.includes(metric)) {

                        const definition = MetricsWrapper.getMetric(ClassKey.BACKUP, item.hw_type, subsystem, metric);
                        if (!definition || !definition.metric) {
                            console.warn(`[Overview] [${item.hw_type}] [${subsystem}] metric definition ${metric} not found but exists in database entity`);
                        }

                        // const metricObject = Storage.metrics[metric];
                        const metricObject = Backup.technology.netbackup.subsystems[subsystem].metrics[metric];
                        const metricLabel = metricObject ? metricObject.label : metric;

                        const isRespt = metric === 'resp_t';
                        const isBlocksize = metric === 'block_size';

                        tab.content.push(
                            {
                            type: BOX_TYPE.SingleTimeRangeGraphBox,
                            label: subsystemDefinition.label ? subsystemDefinition.label : subsystem,
                            graphLabel: subsystemDefinition.label ? `${subsystemDefinition.label} - ${metricLabel}` : metricLabel,
                            parent: parentType ? {
                                label: parentType.label,
                                subsystem: parentType.subsystem
                            } : undefined,
                            metrics: [{
                                // ...Storage.metrics[metric],
                                ...metricObject,
                                type: (isRespt || isBlocksize) ? CHART_TYPE.line : CHART_TYPE.area,
                                stacked: (isRespt || isBlocksize) ? false : true,
                                order: 0,
                            }],
                            uuids: items.map(item => item.item_id),
                            aggregated: true,
                            start: request.start,
                            end: request.end
                        } as SingleTimeRangeGraphBox);
                    }
                }
            } catch (e) {
                console.warn(`[Overview] Error occurred while processing subsystem ${subsystem}: ${e.message}`);
                continue;
            }
        }


        return tab;
    }

    // storage overview
    static async storage(item: ObjectItem, request: OverviewRequest, _request: Request, user: UserEntity = undefined): Promise<Tab> {
        let tab: Tab = {
            title: "Overview",
            content: []
        };
        if (!['ecs'].includes(item.hw_type)) {
            // pools data
            const pools = await getDataSource().getRepository(ObjectItem).find({
                relations: { parents: true },
                where: {
                    subsystem: 'pool',
                    parents: { parent: item.item_id }
                }
            });
            // tiers instead of pools for capacity overview for 3par
            let tiers = [];
            if (item.hw_type === '3par') {
                tiers = await getDataSource().getRepository(ObjectItem).find({
                    relations: { parents: true },
                    where: {
                        subsystem: 'tier',
                        parents: { parent: item.item_id }
                    }
                });
            }

            // Configuration Table

            tab.content.push({
                type: BOX_TYPE.TextBox,
                styleClass: TEXT_STYLE_CLASS.h2,
                text: "Device configuration"
            } as TextBox)

            let configurationTable = new Table()
                .addHeader({ value: 'Alias name', property: '{{this}}' })
                .addHeader({ value: 'IP', property: 'ip_address' })
                .addHeader({ value: 'Model', property: 'model' })
                .addHeader({ value: 'Serial', property: 'serial' })
                .addHeader({ value: 'Version', property: 'version' });
            await configurationTable.addPropertiesItems([item.item_id]);
            tab.content.push(configurationTable.generateBox());

            // Capacity Table

            tab.content.push({
                type: BOX_TYPE.TextBox,
                styleClass: TEXT_STYLE_CLASS.h2,
                text: "Capacity"
            } as TextBox)

            // if 3par, load tiers into capacity tables instead of pools, keep 3par pools for perf tables
            tab.content.push(await new CapacityTableBuilder(`storage-overview-pool`, item.hw_type === '3par' ? "tier" : "pool", _request)
                .setUser(user)
                .setItemLabel(item.hw_type === '3par' ? "Tier" : "Pool")
                .addItems((item.hw_type === '3par' ? tiers : pools).map(i => i.item_id))
                .addDefaultMetrics()
                .addUsed()
                .addTotal()
                .generateBox()
            );

            // Perf Tables (wip)

            tab.content.push({
                type: BOX_TYPE.TextBox,
                styleClass: TEXT_STYLE_CLASS.h2,
                text: "Performance statistics"
            } as TextBox)

            const tablesInGroup: Box[] = [];

            try {
                const poolMetrics = MetricsWrapper.getMetricsFromEntity(item.hw_type, 'pool');
                let iopsMetrics: PTGroup[] = [];

                if (poolMetrics.includes('io_rate')) {
                    iopsMetrics.push({
                        group: "Total",
                        metric: "io_rate",
                        metricType: metricTypes.iops,
                    })
                }

                if (poolMetrics.includes('read_io')) {
                    iopsMetrics.push({
                        group: "Read",
                        metric: "read_io",
                        metricType: metricTypes.iops,
                    })
                }

                if (poolMetrics.includes('write_io')) {
                    iopsMetrics.push({
                        group: "Write",
                        metric: "write_io",
                        metricType: metricTypes.iops,
                    })
                }

                if (iopsMetrics.length !== 0) {
                    let iopsTable = new PerformanceTable(iopsMetrics, {
                        start: request.start,
                        end: request.end
                    }, "IO");
                    iopsTable.addItemIds(
                        pools.map(pool => pool.item_id)
                    );

                    //tab.content.push(await iopsTable.genTable());
                    tablesInGroup.push(await iopsTable.genTable());
                }
            } catch (e) {
                console.warn(`[Overview] ${item.hw_type} ${e.message}`);
            }

            try {
                const poolMetrics = MetricsWrapper.getMetricsFromEntity(item.hw_type, 'pool');
                let dataMetrics: PTGroup[] = [];

                if (poolMetrics.includes('data_rate')) {
                    dataMetrics.push({
                        group: "Total",
                        metric: "data_rate",
                        metricType: metricTypes.throughput,
                    })
                }

                if (poolMetrics.includes('read')) {
                    dataMetrics.push({
                        group: "Read",
                        metric: "read",
                        metricType: metricTypes.throughput,
                    })
                }

                if (poolMetrics.includes('write')) {
                    dataMetrics.push({
                        group: "Write",
                        metric: "write",
                        metricType: metricTypes.throughput,
                    })
                }

                if (dataMetrics.length !== 0) {
                    let dataTable = new PerformanceTable(dataMetrics, {
                        start: request.start,
                        end: request.end
                    }, "Data");
                    dataTable.addItemIds(
                        pools.map(pool => pool.item_id)
                    );
                    //tab.content.push(await dataTable.genTable());
                    tablesInGroup.push(await dataTable.genTable());
                }
            } catch (e) {
                console.warn(`[Overview] ${item.hw_type} ${e.message}`);
            }

            try {
                const poolMetrics = MetricsWrapper.getMetricsFromEntity(item.hw_type, 'pool');
                let latencyMetrics: PTGroup[] = [];

                if (poolMetrics.includes('resp_t')) {
                    latencyMetrics.push({
                        group: "Total",
                        metric: "resp_t",
                        metricType: metricTypes.latency,
                    })
                }

                if (poolMetrics.includes('resp_t_r')) {
                    latencyMetrics.push({
                        group: "Read",
                        metric: "resp_t_r",
                        metricType: metricTypes.latency,
                    })
                }

                if (poolMetrics.includes('resp_t_w')) {
                    latencyMetrics.push({
                        group: "Write",
                        metric: "resp_t_w",
                        metricType: metricTypes.latency,
                    })
                }

                if (latencyMetrics.length !== 0) {
                    let latencyTable = new PerformanceTable(latencyMetrics, {
                        start: request.start,
                        end: request.end
                    }, "Latency");
                    latencyTable.addItemIds(
                        pools.map(pool => pool.item_id)
                    );
                    latencyTable.setHeated();
                    //tab.content.push(await latencyTable.genTable());
                    tablesInGroup.push(await latencyTable.genTable());
                }
            } catch (e) {
                console.warn(`[Overview] ${item.hw_type} ${e.message}`);
            }

            try {
                const poolMetrics = MetricsWrapper.getMetricsFromEntity(item.hw_type, 'pool');
                let blocksizeMetrics: PTGroup[] = [];

                if (poolMetrics.includes('block_size')) {
                    blocksizeMetrics.push({
                        group: "Total",
                        metric: "block_size",
                        metricType: metricTypes.block_size,
                    })
                }

                if (poolMetrics.includes('block_size_r')) {
                    blocksizeMetrics.push({
                        group: "Read",
                        metric: "block_size_r",
                        metricType: metricTypes.block_size,
                    })
                }

                if (poolMetrics.includes('block_size_w')) {
                    blocksizeMetrics.push({
                        group: "Write",
                        metric: "block_size_w",
                        metricType: metricTypes.block_size,
                    })
                }

                if (blocksizeMetrics.length !== 0) {
                    let blocksizeTable = new PerformanceTable(blocksizeMetrics, {
                        start: request.start,
                        end: request.end
                    }, "Block size");
                    blocksizeTable.addItemIds(
                        pools.map(pool => pool.item_id)
                    );
                    //tab.content.push(await blocksizeTable.genTable());
                    tablesInGroup.push(await blocksizeTable.genTable());
                }
            } catch (e) {
                console.warn(`[Overview] ${item.hw_type} ${e.message}`);
            }

            if (tablesInGroup.length >= 1) {
                tab.content.push({
                    type: BOX_TYPE.TableGroupBox,
                    tables: tablesInGroup
                } as TableGroupBox);
            }
        }

        // Graphs

        tab.content.push({
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Graphs"
        } as TextBox)

        const metrics = ['io_rate', 'data_rate', 'resp_t', 'block_size', 'capacity_used'];

        const hwTypeDefinition = MetricsWrapper.getHwTypeDefinition(ClassKey.STORAGE, item.hw_type);
        for (const subsystem in hwTypeDefinition.subsystems) {

            try {

                const subsystemDefinition = hwTypeDefinition.subsystems[subsystem];

                // include device graphs
                let items;

                items = await getDataSource().getRepository(ObjectItem).find({
                    relations: subsystem === 'device' ? undefined : { parents: true },
                    where: {
                        subsystem: subsystem,
                        ...(subsystem === 'device'
                            ? { item_id: item.item_id }
                            : { parents: { parent: item.item_id } }
                        )
                    }
                });

                // skip subsystems with no items to avoid empty graphs
                if (items.length === 0) continue;

                const columns = MetricsWrapper.getMetricsFromEntity(item.hw_type, subsystem);

                const parentType = MetricsWrapper.getParent(ClassKey.STORAGE, item.hw_type, subsystem);

                for (const metric of metrics) {
                    if (columns.includes(metric)) {

                        const definition = MetricsWrapper.getMetric(ClassKey.STORAGE, item.hw_type, subsystem, metric);
                        if (!definition || !definition.metric) {
                            console.warn(`[Overview] [${item.hw_type}] [${subsystem}] metric definition ${metric} not found but exists in database entity`);
                        }

                        const metricObject = Storage.metrics[metric];
                        const metricLabel = metricObject ? metricObject.label : metric;

                        const isRespt = metric === 'resp_t';
                        const isBlocksize = metric === 'block_size';

                        // only line graphs for device in overview
                        const chartType = subsystem === 'device'
                            ? CHART_TYPE.line
                            : (isRespt || isBlocksize) ? CHART_TYPE.line : CHART_TYPE.area;

                        const stacked = subsystem === 'device'
                            ? false
                            : (isRespt || isBlocksize) ? false : true;

                        tab.content.push({
                            type: BOX_TYPE.SingleTimeRangeGraphBox,
                            label: subsystemDefinition.label ? subsystemDefinition.label : subsystem,
                            graphLabel: subsystemDefinition.label ? `${subsystemDefinition.label} - ${metricLabel}` : metricLabel,
                            parent: parentType ? {
                                label: parentType.label,
                                subsystem: parentType.subsystem
                              } : undefined,
                            metrics: [{
                                // ...Storage.metrics[metric],
                                ...metricObject,
                                type: chartType,
                                stacked: stacked,
                                order: 0,
                            }],
                            uuids: items.map(item => item.item_id),
                            aggregated: true,
                            start: request.start,
                            end: request.end
                        } as SingleTimeRangeGraphBox);
                    }
                }
            } catch (e) {
                console.warn(`[Overview] Error occurred while processing subsystem ${subsystem}: ${e.message}`);
                continue;
            }
        }

        return tab;
    }


    static async createPdfExportBody(tab: any, request?: OverviewRequest, customLabel?: string): Promise<PlainReport> {
        if (tab.content) {
            const reportItems = await this.tabContentToReportItems(tab, request);
            const report: PlainReport = {
                label: customLabel ? customLabel : 'unlabeled-report',
                report_items: reportItems
            }
            return report;
        } else {
            return undefined;
        }
    }

    static async createPdfExport(type: "summary" | "overview", tab: any, request?: OverviewRequest, customLabel?: string): Promise<Export> {
        return {
            fileName: customLabel ? customLabel : 'unlabeled-report',
            url: '/api/reporter/v1/generate',
            method: 'POST',
            type: type === "overview" ? "static" : "update_time",
            body: await this.createPdfExportBody(tab, request, customLabel),
        };
    }

    static async tabContentToReportItems(tab: any, request: OverviewRequest, additionalReportData?: PlainReportItem): Promise<PlainReportItem[]> {
        return (await Overview.parseBoxes(tab, request, additionalReportData)).reverse();
    }

    static async parseBoxes(tab, request: OverviewRequest, additionalReportData?: PlainReportItem, index?: number): Promise<PlainReportItem[]> {
        let reportItems: PlainReportItem[] = [];
        let i = index;
        if (tab.content) {
            for (const box of tab.content) {
                switch (box.type) {
                    case BOX_TYPE.SummaryBox: {
                        const content = tab.content as SummaryBox[];
                        //onsole.dir(content[0], {depth: null});
                        if (content[0]?.sections) {
                            for (const section of content[0].sections) {
                                const fakeBox = {
                                    header: [],
                                    rows: [[]],
                                    label: section.section,
                                    type: 'TableBox',
                                    orientation: 'horizontal',
                                } as TableBox;
                                let order = 0;
                                for (const data of section.data) {
                                    fakeBox.header.push({
                                        order: order,
                                        value: data.label,
                                        number: true,
                                        unit: data.unit,
                                        prefix: data.prefix,
                                        decimal: data.decimal,
                                        shortcut: data.shortcut,
                                        styleClass: undefined,
                                        trim: false,
                                        newLines: false,
                                        linuxMpath: false,
                                        trimLength: 120,
                                        disable: undefined,
                                        tags: false,
                                        invertColors: false
                                    });
                                    fakeBox.rows[0].push({
                                        order: order,
                                        value: data.value,
                                        url: undefined
                                    });
                                    order++;
                                }
                                reportItems.push({
                                    item_index: i,
                                    class: 'pdf_export',
                                    format: 'table',
                                    type: 'box',
                                    data: fakeBox
                                });
                                i++;
                            }
                        }

                        if (content[0]?.content) {
                            reportItems.push(...await Overview.parseBoxes(content[0], request, additionalReportData, index));
                        }
                        break;
                    }
                    case BOX_TYPE.SingleTimeRangeGraphBox:
                        const typedBox = (box as SingleTimeRangeGraphBox);
                        if (typedBox.uuids.length >= 1) {
                            const item = await getDataSource()
                                .getRepository(ObjectItem)
                                .findOneBy({ item_id: Any(typedBox.uuids) });
                            reportItems.push({
                                item_index: i,
                                class: 'pdf_export',
                                format: 'graph',
                                type: 'metric',
                                subsystem: item.subsystem,
                                hw_type: item.hw_type,
                                data: {
                                    metrics: typedBox.metrics.map(metric => metric.metric),
                                    item_ids: typedBox.uuids,
                                    stacked: typedBox.metrics.length ? (typedBox.metrics[0].stacked ? true : false)
                                                                     : (typedBox.aggregated ? true : false),
                                    time_range: {
                                        date_from: new Date(typedBox.start * 1000),
                                        date_to: new Date(typedBox.end * 1000)
                                    },
                                    ...additionalReportData
                                }
                            })
                        }
                        i++;
                        break;
                    case BOX_TYPE.SyncGraphBox:
                        const ltypedBox = (box as SyncGraphBox);
                        for (const graph of ltypedBox.graphs) {
                            if (graph.uuids.length >= 1) {
                                const item = await getDataSource()
                                    .getRepository(ObjectItem)
                                    .findOneBy({ item_id: Any(graph.uuids) });
                                if (item) {
                                    reportItems.push({
                                        item_index: i,
                                        class: 'pdf_export',
                                        format: 'graph',
                                        type: 'multi_metric',
                                        subsystem: item.subsystem,
                                        hw_type: item.hw_type,
                                        data: {
                                            overrideLabel: graph.graphLabel,
                                            metrics: graph.metrics.map(metric => metric.metric),
                                            item_ids: graph.uuids,
                                            stacked: graph.metrics.length ? (graph.metrics[0].stacked ? true : false)
                                                : (graph.aggregated ? true : false),
                                            time_range: {
                                                date_from: new Date(request?.start),
                                                date_to: new Date(request?.end)
                                            },
                                            ...additionalReportData
                                        }
                                    });
                                }
                            }
                        }
                        i++;
                        break;
                    case BOX_TYPE.MultiGraphBox:
                        const multiBox = (box as MultiGraphBox);
                        for (const graph of multiBox.graphs) {
                            if (graph.uuids.length >= 1) {
                                const item = await getDataSource()
                                    .getRepository(ObjectItem)
                                    .findOneBy({ item_id: Any(graph.uuids) });
                                if (item) {
                                    reportItems.push({
                                        item_index: i,
                                        class: 'pdf_export',
                                        format: 'graph',
                                        type: 'multi_metric',
                                        subsystem: item.subsystem,
                                        hw_type: item.hw_type,
                                        data: {
                                            metrics: graph.metrics.map(metric => metric.metric),
                                            item_ids: graph.uuids,
                                            stacked: graph.metrics.length ? (graph.metrics[0].stacked ? true : false)
                                                : (graph.aggregated ? true : false),
                                            time_range: {
                                                date_from: new Date(graph['start'] * 1000),
                                                date_to: new Date(graph['end'] * 1000)
                                            },
                                            ...additionalReportData
                                        }
                                    });
                                }
                            }
                        }
                        i++;
                        break;
                    case BOX_TYPE.TableBox:
                        delete box['export'];
                        reportItems.push({
                            item_index: i,
                            class: 'pdf_export',
                            format: 'table',
                            type: 'box',
                            data: box
                        })
                        i++;
                        break;
                    case BOX_TYPE.TextBox:
                        delete box['export'];
                        reportItems.push({
                            item_index: i,
                            class: 'pdf_export',
                            format: 'text',
                            type: 'text',
                            data: {text: box['text'], style: "h3"}
                        })
                        i++;
                        break;
                        case BOX_TYPE.CapacityTableBox:
                        delete box['export'];
                        reportItems.push({
                            item_index: i,
                            class: 'pdf_export',
                            format: 'table',
                            type: 'box',
                            data: box
                        })
                        i++;
                        break;
                    case BOX_TYPE.TableGroupBox:
                        delete box['export'];
                        reportItems.push({
                            item_index: i,
                            class: 'pdf_export',
                            format: 'table',
                            type: 'box',
                            data: box
                        })
                        i++;
                        break;
                    case BOX_TYPE.TablePivotBox:
                        delete box['export'];
                        reportItems.push({
                            item_index: i,
                            class: 'pdf_export',
                            format: 'table',
                            type: 'box',
                            data: box
                        })
                        i++;
                        break;
                    default:
                        break;
                }
            }
        }
        return reportItems;
    }
}
