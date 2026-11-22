import { Architecture } from "@xormon/service/architecture/Architecture";
import { resolve } from "path";
import { Container, Database } from '@xormon/service/metrics/Classes';
import { HostcfgLimits } from "@dto/backendResponse.dto";
import { HostCfg } from "@entity/hostcfg.entity";
import { HostCfgDTO } from "@dto/hostCfgResponse.dto";
import { Settings } from "@xormon/service/configuration/Settings";
import { Crypto } from "@xormon/service/configuration/Crypto";
import { ClassKey } from "@const/class.constants";
import { HwTypeKey } from "@const/hwTypeKey.constants";
import { getDataSource } from "./dataSource";
import { ObjectItem } from "@entity/objectItem.entity";
import { FindOptionsWhere, In } from "typeorm";
import { Subsystem } from "@entity/subsystem.entity";
import { AgentMapping } from "@entity/agentMapping.entity";
import { OpenStorMonPolicy } from "./entitlement/OpenStorMonPolicy";
import { inXbotTrial } from "@xormon/service/pyxbotagent-bridge/xbot-trial-request";

interface ILicenseBody {
    subjectName: string;
    subjectId?: string;
    subjectID?: string;
    licenseVersion: string;
    firstName: string;
    lastName: string;
    email: string;
    technologies: ILicenseTechnology[];
}

interface ILicenseTechnology {
    technology: string;
    expirationDate: string;
    limit: number;
    maxDeviceCount?: number; // deprecated, backward compatibility
    publicAPI: boolean;
}

export interface ILicenseData {
    subject?: string;
    subjectId?: string;
    sign: string;
    verified: boolean;
    isTrial?: boolean;
    expirationDate?: string;
    technologies: ILicenseTechnology[];
    edition?: 'openstormon' | 'upstream';
    officialSupport?: boolean;
}

export interface ILicenseInfo {
    subject?: string;
    subjectId?: string;
    valid: boolean;
    expirationDate?: string;
    isTrial: boolean;
    technologies: ILicenseTechnology[];
    edition?: 'openstormon' | 'upstream';
    officialSupport?: boolean;
}

interface ILicense {
    license: ILicenseBody;
    encodedLicense: string;
    sign: string;
}

export interface CheckedTechnologies {
    [hwType: string]: boolean;
}

const licenseSubtypes: { [hwType: string]: string[]; } = {
    'oracledb': [
        'oracledb-nonRAC',
        'oracledb-RAC'
    ],
    'power': [
        'power-HMC',
        'power-CMC'
    ],
    'nutanix': [
        'nutanix-element',
        'nutanix-central'
    ]
};

export class License {

    private static crypto = require('crypto');
    private static fs = require('fs');

    private static PUB_KEY_PATH = resolve('./');
    public static LICENSE_PATH = resolve('./files/license');

    public static DAYS_AFTER_EXPIRATION = 60;
    public static SOFT_LIMIT_PERCENT_LIMIT = 20;

    public static HARD_LIMIT_PERCENT_LIMIT: { [technology: string]: number; } = {
        [ClassKey.STORAGE]: 10,
    };

    public static licenseTypes: { [technology: string]: { hard?: { subsystem: string; subsystemKey?: string; hwTypeKeysExclude?: string[]; hwtypeKeys?: string[]; }; soft?: { subsystem: string; subsystemKey?: string; hwtypeKeys?: string[]; hwTypeKeysExclude?: string[]; agentHwTypesLimit?: { [hwType: string]: number; }; }; }; } = {
        [ClassKey.STORAGE]: {
            hard: {
                subsystem: 'Device'
            }
        },
        [ClassKey.SAN]: {
            soft: {
                subsystem: 'Port',
                subsystemKey: 'sanport',
            }
        },
        [ClassKey.LAN]: {
            hard: {
                subsystem: 'Device',
                hwTypeKeysExclude: ['lancisco', 'lanothers']
            },
            soft: {
                subsystem: 'Port',
                subsystemKey: 'physical',
                hwtypeKeys: ['lancisco', 'lanothers']
            }
        },
        [ClassKey.TAPE]: {
            hard: {
                subsystem: 'Device'
            },
        },
        [ClassKey.VIRTUALIZATION]: {
            soft: {
                subsystem: 'VM',
                subsystemKey: 'vm',
            },
        },
        [ClassKey.DATABASE]: {
            hard: {
                subsystem: 'Database'
            }
        },
        [ClassKey.CLOUD]: {
            soft: {
                subsystem: 'Agent VM',
                //for AIX agent solutions
                agentHwTypesLimit: {
                    [HwTypeKey.SKYTAP]: 8,
                    [HwTypeKey.IBMCLOUD]: 8,
                    [HwTypeKey.AWS]: 8,
                }
            },
        },
        [ClassKey.CONTAINER]: {
            soft: {
                subsystem: 'Node',
                subsystemKey: 'node',
            }
        },
        [ClassKey.BACKUP]: {
            hard: {
                subsystem: 'Device'
            }
        },
        [ClassKey.SERVERSP]: {
            hard: {
                subsystem: 'Device'
            }
        },
    };

    public static async check(licenseFile: string): Promise<ILicenseData> {
        try {
            const publicKey = await this.getPubKeyFile();


            const licenseParsed = JSON.parse(licenseFile);
            const license: ILicenseBody = JSON.parse(Buffer.from(licenseParsed['encodedLicense'], 'base64').toString('utf8'));
            const serial = licenseParsed['sign'];

            const verify = this.crypto.createVerify('RSA-SHA256');
            verify.update(licenseParsed['encodedLicense']);

            const verified = verify.verify(publicKey, serial, 'base64');

            if (verified) {
                let active = false;
                let expiration: string = null;

                for (const technology of license.technologies) {

                    if (technology.maxDeviceCount !== undefined && technology.limit === undefined) {
                        technology.limit = technology.maxDeviceCount;
                    }

                    if (!active && new Date(technology.expirationDate).getTime() > new Date().getTime()) {
                        active = true;
                    }
                    if (!expiration || new Date(technology.expirationDate).getTime() > new Date(expiration).getTime()) {
                        expiration = technology.expirationDate;
                    }
                }

                return {
                    sign: serial,
                    verified: active,
                    technologies: license.technologies,
                    expirationDate: expiration
                };

            } else {
                return {
                    sign: serial,
                    verified: false,
                    technologies: []
                };
            }

        } catch (e) {
            return {
                sign: null,
                verified: false,
                technologies: []
            };
        }
    }

    public static async data(useIndependentPolicy = true): Promise<ILicenseData> {
        if (useIndependentPolicy && OpenStorMonPolicy.enabled()) {
            return OpenStorMonPolicy.licenseData();
        }

        try {
            const publicKey = await this.getPubKeyFile();
            const licenseFile = await this.getLicenseFile();

            if (!licenseFile) {

                const lKey = await Settings.getWithTime({ keys: ['GLOB_LKEY'] });
                if (lKey['GLOB_LKEY'] && Date.now() - new Date(lKey['GLOB_LKEY'].updated).getTime() < 60 * 24 * 60 * 60 * 1000) {

                    let technology: ILicenseTechnology;
                    try {
                        technology = JSON.parse(
                            await Crypto.decrypt(
                                lKey['GLOB_LKEY']['value']
                            )
                        );
                    } catch (e) {
                        return {
                            sign: null,
                            verified: false,
                            technologies: []
                        };
                    }

                    if (!technology) {
                        return {
                            sign: null,
                            verified: false,
                            technologies: []
                        };
                    }

                    if (technology.maxDeviceCount !== undefined && technology.limit === undefined) {
                        technology.limit = technology.maxDeviceCount;
                    }

                    return {
                        sign: null,
                        subject: 'Trial License',
                        verified: Date.now() < new Date(technology.expirationDate).getTime(),
                        isTrial: true,
                        technologies: [
                            technology
                        ],
                        expirationDate: technology.expirationDate
                    };
                }

                return {
                    sign: null,
                    verified: false,
                    technologies: []
                };
            }

            const licenseParsed = JSON.parse(licenseFile);
            const license: ILicenseBody = JSON.parse(Buffer.from(licenseParsed['encodedLicense'], 'base64').toString('utf8'));
            const serial = licenseParsed['sign'];

            const verify = this.crypto.createVerify('RSA-SHA256');
            verify.update(licenseParsed['encodedLicense']);

            const verified = verify.verify(publicKey, serial, 'base64');

            if (verified) {
                let active = false;
                let expiration: string = null;
                let isTrial: boolean = false;
                const now = new Date().getTime();

                for (const technology of license.technologies) {
                    // * = trial, add the type directly to the license in the future
                    if (technology.technology === "*") {
                        isTrial = true;
                    }

                    if (technology.maxDeviceCount !== undefined && technology.limit === undefined) {
                        technology.limit = technology.maxDeviceCount;
                    }

                    // the license is still active x days after expiration
                    const activeDate = new Date(technology.expirationDate);

                    if (!isTrial) {
                        activeDate.setDate(activeDate.getDate() + this.DAYS_AFTER_EXPIRATION);
                    }

                    if (!active && activeDate.getTime() > now) {
                        active = true;
                    }
                    if (!expiration || new Date(technology.expirationDate).getTime() > new Date(expiration).getTime()) {
                        expiration = technology.expirationDate;
                    }
                }

                return {
                    subject: license.subjectName,
                    subjectId: license.subjectId
                        ? license.subjectId
                        : license.subjectID
                            ? license.subjectID
                            : undefined,
                    sign: serial,
                    verified: active,
                    isTrial: isTrial,
                    technologies: license.technologies,
                    expirationDate: expiration
                };

            } else {
                return {
                    subject: license.subjectName,
                    subjectId: license.subjectId
                        ? license.subjectId
                        : license.subjectID
                            ? license.subjectID
                            : undefined,
                    sign: serial,
                    verified: false,
                    technologies: []
                };
            }

        } catch (e) {
            console.error(e);

            return {
                sign: null,
                verified: false,
                technologies: []
            };
        }
    }

    private static async getLicenseFile() {
        if (!this.fs.existsSync(License.LICENSE_PATH)) {
            this.fs.mkdirSync(License.LICENSE_PATH);
        }
        if (this.fs.existsSync(License.LICENSE_PATH + "/xormon.lic")) {
            return await this.fs.readFileSync(License.LICENSE_PATH + "/xormon.lic", 'utf8');
        } else {
            return null;
        }
    }

    private static async getPubKeyFile() {
        return await this.fs.readFileSync(License.PUB_KEY_PATH + "/key.pub", 'utf8');
    }

    public static isClassLicense(technology: string): boolean {
        return [ClassKey.STORAGE as string, ClassKey.SAN as string, ClassKey.LAN as string, ClassKey.BACKUP as string, ClassKey.SERVERSP as string, ClassKey.TAPE as string].includes(technology);
    }

    public static isHostcfgBased(technology: string): boolean {
        return this.isClassLicense(technology) && ![ClassKey.SAN as string, ClassKey.LAN as string].includes(technology);
    }

    public static async getTechnologies(apiCheck: boolean = false, useIndependentPolicy = true): Promise<string[]> {
        let technologies = [];
        const hwTypes = await Architecture.getHwTypes(false);
        const serverHwTypes = hwTypes.filter(hwType => hwType.class == ClassKey.VIRTUALIZATION);
        const data = await this.data(useIndependentPolicy);
        if (data.verified) {
            const now = new Date().getTime();
            for (const technology of data.technologies) {
                // the license is still active x days after expiration
                const activeDate = new Date(technology.expirationDate);
                activeDate.setDate(activeDate.getDate() + this.DAYS_AFTER_EXPIRATION);

                if (activeDate.getTime() > now) {
                    if (apiCheck && !technology.publicAPI) {
                        continue;
                    }
                    if (this.isClassLicense(technology.technology)) {
                        for (const hwType of hwTypes.filter(hwType => hwType.class == technology.technology)) {
                            technologies.push(hwType.hw_type);
                        }
                    } else if (technology.technology === '*') {
                        for (const hwType of hwTypes) {
                            technologies.push(hwType.hw_type);
                        }
                        for (const _class of await Architecture.getClasses()) {
                            technologies.push(_class.class);
                        }
                    }

                    technologies.push(technology.technology);

                    // add a linux license if I have any server license
                    if (!technologies.includes(HwTypeKey.LINUX as string) && serverHwTypes.find(hwType => hwType.hw_type === technology.technology)) {
                        technologies.push(HwTypeKey.LINUX as string);
                    }
                }
            }

            return technologies;
        } else {
            return [];
        }
    }

    static async getSoftItems(): Promise<Record<string, { count: number; subsystem: string; }>> {
        let where: FindOptionsWhere<ObjectItem>[] = [];
        for (const key in this.licenseTypes) {
            if (this.licenseTypes[key].soft !== undefined && this.licenseTypes[key].soft.subsystemKey) {
                where.push({
                    hw_type_entity: {
                        class: key
                    },
                    subsystem: this.licenseTypes[key].soft.subsystemKey,
                    hw_type: this.licenseTypes[key].soft.hwtypeKeys !== undefined
                        ? In(this.licenseTypes[key].soft.hwtypeKeys)
                        : undefined
                });
            }
        }

        let items = await getDataSource().getRepository(ObjectItem).find({
            relations: {
                hw_type_entity: true,
            }, where: where
        });

        const relations = await getDataSource().query(`
            SELECT DISTINCT ir.child AS item_id
            FROM public.item_relations ir
            WHERE ir.child = ANY($1::text[])
        `, [items.map(item => item.item_id)]);

        // skip items without parent (orphaned)
        items = items.filter(item => relations.find(relation => relation.item_id === item.item_id));

        const uniqueHwTypes = [...new Set(items.map(item => item.hw_type))];

        const subsystems = await getDataSource().getRepository(Subsystem).findBy({
            subsystem: In(uniqueHwTypes)
        });

        let softItems: Record<string, { count: number; subsystem: string; }> = {};

        for (const item of items) {
            const subsystem = subsystems.find(subsystem => subsystem.subsystem === item.subsystem && subsystem.hw_type === item.hw_type);
            let group = item.hw_type_entity.class;
            if (!['storage', 'san', 'lan'].includes(group)) {
                group = item.hw_type;
            }
            if (!softItems[group]) {
                softItems[group] = {
                    count: 1,
                    subsystem: subsystem ? subsystem.label : item.subsystem
                };
            } else {
                softItems[group]['count']++;
            }
        }

        return softItems;
    }

    public static async getTechnologiesWithLimits(_agentCounts?: Record<string, number>, withSoftLimits: boolean = true): Promise<[HostcfgLimits, boolean]> {
        let limits: HostcfgLimits = {};
        const hwTypes = await Architecture.getHwTypes(false);
        const agentCounts = _agentCounts ? _agentCounts : await this.getAgentCounts();
        const softItems = withSoftLimits ? await this.getSoftItems() : {};
        const data = await this.data();
        let trial = false;
        if (data.verified) {
            const now = new Date().getTime();
            for (const technology of data.technologies) {
                // the license is still active x days after expiration
                const activeDate = new Date(technology.expirationDate);
                activeDate.setDate(activeDate.getDate() + this.DAYS_AFTER_EXPIRATION);

                if (activeDate.getTime() > now) {
                    if (this.isClassLicense(technology.technology)) {
                        limits = this.addToLicenseObject(limits, technology.technology, technology.limit, undefined, undefined, softItems[technology.technology]);
                    } else if (technology.technology === '*') {
                        trial = true;
                        for (const _class of [ClassKey.STORAGE as string, ClassKey.SAN as string, ClassKey.LAN as string, ClassKey.BACKUP as string, ClassKey.SERVERSP as string, ClassKey.TAPE as string]) {
                            limits = this.addToLicenseObject(limits, _class, technology.limit, undefined, undefined, softItems[_class]);
                        }
                        for (const hwType of hwTypes) {
                            if (!this.isClassLicense(hwType.class) ||
                                (this.licenseTypes[hwType.class]?.hard && (this.licenseTypes[hwType.class].hard?.hwtypeKeys && this.licenseTypes[hwType.class].hard?.hwtypeKeys?.includes(hwType.hw_type) || this.licenseTypes[hwType.class].hard?.hwTypeKeysExclude && !this.licenseTypes[hwType.class].hard?.hwTypeKeysExclude?.includes(hwType.hw_type))
                                )) {
                                limits = this.addToLicenseObject(limits, hwType.class, technology.limit, hwType.hw_type, undefined, softItems[hwType.hw_type]);
                            }
                        }
                        limits = this.rewriteTypes(limits);
                    } else {
                        const hwTypeDef = hwTypes.find(hwType => hwType.hw_type === technology.technology);
                        if (hwTypeDef) {
                            limits = this.addToLicenseObject(limits, hwTypeDef.class, technology.limit, hwTypeDef.hw_type, undefined, softItems[hwTypeDef.hw_type], agentCounts[hwTypeDef.hw_type]);
                        } else {
                            if (this.isSubType(technology.technology)) {
                                const split = technology.technology.split("-");
                                const hwTypeDefSubType = hwTypes.find(hwType => hwType.hw_type === split[0]);
                                if (hwTypeDefSubType) {
                                    const subTypeLabel = licenseSubtypes[hwTypeDefSubType.hw_type].find(subType => subType.toLocaleLowerCase() === technology.technology.toLocaleLowerCase()).replace(`${hwTypeDefSubType.hw_type}-`, "");
                                    limits = this.addToLicenseObject(limits, hwTypeDefSubType.class, technology.limit, hwTypeDefSubType.hw_type, subTypeLabel);
                                }
                            }

                        }
                    }
                }
            }
            return [limits, trial];
        } else {
            return [{}, false];
        }
    }

    static checkSubTypesLimit(licenseObject: HostcfgLimits): HostcfgLimits {
        for (const _class in licenseObject) {
            for (const hwType in licenseObject[_class].hwTypes) {
                let subTypesSum = 0;
                for (const subType in licenseObject[_class].hwTypes[hwType].types) {
                    if (licenseObject[_class].hwTypes[hwType].types[subType] === -1) {
                        subTypesSum = -1;
                        break;
                    }
                    subTypesSum += licenseObject[_class].hwTypes[hwType].types[subType];
                }
                if (subTypesSum === -1) {
                    licenseObject[_class].hwTypes[hwType].limit = subTypesSum;
                } else if (subTypesSum !== 0 && (licenseObject[_class].hwTypes[hwType].limit === undefined || licenseObject[_class].hwTypes[hwType].limit < subTypesSum)) {
                    licenseObject[_class].hwTypes[hwType].limit = subTypesSum;
                }
            }
        }
        return licenseObject;
    }

    static rewriteTypes(licenseObject: HostcfgLimits): HostcfgLimits {
        for (const _class in licenseObject) {
            for (const hwType in licenseObject[_class].hwTypes) {
                if (licenseSubtypes[hwType]) {
                    licenseObject[_class].hwTypes[hwType]['types'] = {};
                    for (const licenseSubtype of licenseSubtypes[hwType]) {
                        const subType = licenseSubtype.replace(`${hwType}-`, '');
                        licenseObject[_class].hwTypes[hwType]['types'][subType] = licenseObject[_class].hwTypes[hwType].limit;
                    }
                }
            }
        }
        return licenseObject;
    }

    static addToLicenseObject(licenseObject: HostcfgLimits, _class: string, limit: number, hwType?: string, subType?: string, softObject?: { count: number; subsystem: string; }, agentsCount?: number): HostcfgLimits {

        let softLimitExceeded: boolean = undefined;
        let softLimit: number = undefined;
        let agentLimitExceeded: boolean = undefined;
        if (this.licenseTypes[_class] && this.licenseTypes[_class].soft) {
            if (!hwType || (hwType && (
                this.licenseTypes[_class].soft.hwtypeKeys && this.licenseTypes[_class].soft.hwtypeKeys?.includes(hwType)
                || this.licenseTypes[_class].soft.hwTypeKeysExclude && !this.licenseTypes[_class].soft.hwTypeKeysExclude?.includes(hwType)
                || !this.licenseTypes[_class].soft.hwTypeKeysExclude && !this.licenseTypes[_class].soft.hwtypeKeys))) {
                if (!subType && softObject !== undefined && limit !== -1) {
                    if (softObject.count > (limit + ((limit / 100) * this.SOFT_LIMIT_PERCENT_LIMIT))) {
                        softLimitExceeded = true;
                    } else {
                        softLimitExceeded = false;
                    }
                } else if (this.licenseTypes[_class]?.soft?.agentHwTypesLimit && this.licenseTypes[_class]?.soft?.agentHwTypesLimit[hwType]) {
                    if (agentsCount !== undefined && agentsCount >= limit) {
                        agentLimitExceeded = true;
                    } else {
                        agentLimitExceeded = false;
                    }
                }

                softLimit = limit;
                limit = -1;
            }
        }

        if (limit !== -1 && (hwType && this.HARD_LIMIT_PERCENT_LIMIT[hwType] !== undefined || _class && this.HARD_LIMIT_PERCENT_LIMIT[_class] !== undefined)) {
            limit = limit + ((limit / 100) * (this.HARD_LIMIT_PERCENT_LIMIT[hwType] || this.HARD_LIMIT_PERCENT_LIMIT[_class]));
        }

        if (licenseObject[_class]) {
            if (hwType === undefined) {
                licenseObject[_class]['limit'] = limit;
                licenseObject[_class]['softLimit'] = softLimitExceeded !== undefined
                    ? {
                        limit: softLimit,
                        subsystem: softObject.subsystem,
                        exceeded: softLimitExceeded
                    } : undefined;
            } else {
                if (!licenseObject[_class]['hwTypes']) {
                    licenseObject[_class]['hwTypes'] = {
                        [hwType]: {
                            limit: subType === undefined
                                ? limit
                                : undefined,
                            softLimit: softLimitExceeded !== undefined
                                ? {
                                    limit: softLimit,
                                    subsystem: softObject.subsystem,
                                    exceeded: softLimitExceeded
                                } : undefined,
                            types: subType !== undefined
                                ? {
                                    [subType]: limit
                                }
                                : undefined,
                            agentLimits: this.licenseTypes[_class]?.soft?.agentHwTypesLimit && this.licenseTypes[_class]?.soft?.agentHwTypesLimit[hwType]
                                ? {
                                    limit: softLimit,
                                    exceeded: agentLimitExceeded
                                }
                                : undefined
                        }
                    };
                } else {
                    if (licenseObject[_class]['hwTypes'][hwType]) {
                        if (subType === undefined) {
                            licenseObject[_class]['hwTypes'][hwType]['limit'] = limit;
                            licenseObject[_class]['hwTypes'][hwType]['softLimit'] = softLimitExceeded !== undefined
                                ? {
                                    limit: softLimit,
                                    subsystem: softObject.subsystem,
                                    exceeded: softLimitExceeded
                                } : undefined;
                            licenseObject[_class]['hwTypes'][hwType]['agentLimits'] = this.licenseTypes[_class]?.soft?.agentHwTypesLimit && this.licenseTypes[_class]?.soft?.agentHwTypesLimit[hwType] ? {
                                limit: softLimit,
                                exceeded: agentLimitExceeded
                            } : undefined;
                        } else {
                            if (licenseObject[_class]['hwTypes'][hwType]['types']) {
                                licenseObject[_class]['hwTypes'][hwType]['types'][subType] = limit;
                            } else {
                                licenseObject[_class]['hwTypes'][hwType]['types'] = {
                                    [subType]: limit
                                };
                            }
                            if (licenseObject[_class]['hwTypes'][hwType]['limit'] !== undefined && licenseObject[_class]['hwTypes'][hwType]['limit'] < limit) {
                                licenseObject[_class]['hwTypes'][hwType]['limit'] += limit;
                            }
                        }
                    } else {
                        licenseObject[_class]['hwTypes'][hwType] = {
                            limit: limit,
                            softLimit: softLimitExceeded !== undefined
                                ? {
                                    limit: softLimit,
                                    subsystem: softObject.subsystem,
                                    exceeded: softLimitExceeded
                                } : undefined,
                            types: subType !== undefined
                                ? {
                                    [subType]: limit
                                }
                                : undefined,
                            agentLimits: this.licenseTypes[_class]?.soft?.agentHwTypesLimit && this.licenseTypes[_class]?.soft?.agentHwTypesLimit[hwType]
                                ? {
                                    limit: softLimit,
                                    exceeded: agentLimitExceeded
                                }
                                : undefined
                        };
                    }
                }
            }
        } else {
            if (hwType === undefined) {
                licenseObject[_class] = {
                    limit: limit,
                    softLimit: softLimitExceeded !== undefined
                        ? {
                            limit: softLimit,
                            subsystem: softObject.subsystem,
                            exceeded: softLimitExceeded
                        } : undefined,
                };
            } else {
                licenseObject[_class] = {
                    ['hwTypes']: {
                        [hwType]: {
                            limit: subType === undefined
                                ? limit
                                : undefined,
                            softLimit: softLimitExceeded !== undefined
                                ? {
                                    limit: softLimit,
                                    subsystem: softObject.subsystem,
                                    exceeded: softLimitExceeded
                                } : undefined,
                            types: subType !== undefined
                                ? {
                                    [subType]: limit
                                }
                                : undefined,
                            agentLimits: this.licenseTypes[_class]?.soft?.agentHwTypesLimit && this.licenseTypes[_class]?.soft?.agentHwTypesLimit[hwType]
                                ? {
                                    limit: softLimit,
                                    exceeded: agentLimitExceeded
                                }
                                : undefined
                        }
                    }
                };
            }
        }

        return licenseObject;
    }

    /**
     * Returns true if it has a paid version for the given technology
     * @param {HwTypeKey | string} hwType hwType or storage, san
     * @returns {boolean}
     */
    static async checkTechnology(hwType: HwTypeKey | string, apiCheck: boolean = false): Promise<boolean> {
        if (apiCheck && inXbotTrial()) {
            return true;
        }
        return (await this.getTechnologies(apiCheck)).find(technology => technology == hwType || technology.includes(hwType + "-")) !== undefined;
    }

    /**
     * Returns true if it has a paid version for the given technology
     * @param {string[]} hwTypes hwTypes
     * @returns {CheckedTechnologies}
     */
    static async checkTechnologies(hwTypes: string[], apiCheck: boolean = false): Promise<CheckedTechnologies> {
        let checkTechnologies: CheckedTechnologies = {};
        const technologies = await this.getTechnologies(apiCheck);
        for (const hwType of hwTypes) {
            checkTechnologies[hwType] = technologies.find(technology => technology == hwType || technology.includes(hwType + "-")) !== undefined;
        }
        return checkTechnologies;
    }

    /**
    * Returns true if it has a paid version for any technology
    * @returns {boolean}
    */
    static async hasAnyValid(useIndependentPolicy = true) {
        return (await this.getTechnologies(false, useIndependentPolicy)).length !== 0;
    }

    static getHostcfgLimits(): HostcfgLimits {
        let virtHwTypes: { [hwType: string]: { limit: number, types?: { [type: string]: number; }; }; } = {};

        // HMC 2
        virtHwTypes[HwTypeKey.POWER] = {
            limit: undefined,
            types: {
                'CMC': 1,
                'HMC': 1
            }
        };

        // Mainframe 1
        virtHwTypes[HwTypeKey.MAINFRAME] = {
            limit: 1
        };

        // vCenter 2
        virtHwTypes[HwTypeKey.VMWARE] = {
            limit: 1
        };

        // Nutanix, XenServer & Proxmox 4
        const virtLimits = [HwTypeKey.NUTANIX, HwTypeKey.PROXMOX, HwTypeKey.XENSERVER, HwTypeKey.OVIRT, HwTypeKey.ORACLEVM];
        for (const virt of virtLimits) {
            virtHwTypes[virt] = {
                limit: 4
            };
        }

        virtHwTypes[HwTypeKey.NUTANIX].types = {
            'element': 4,
            'central': 1
        };

        // Morpheus 1
        virtHwTypes[HwTypeKey.MORPHEUS] = {
            limit: 1
        };

        // dbs 20
        let dbHwTypes: { [hwType: string]: { limit: number, types?: { [type: string]: number; }; }; } = {};
        Object.keys(Database.technology).forEach(db => dbHwTypes[db] = {
            limit: 20
        });
        dbHwTypes[HwTypeKey.ORACLEDB] = {
            limit: undefined,
            types: {
                'nonRAC': 20,
                'RAC': 1
            }
        };

        // containers has 4
        let containerHwTypes: { [hwType: string]: { limit: number; }; } = {};
        Object.keys(Container.technology).forEach(container => containerHwTypes[container] = {
            limit: 4
        });

        return {
            [ClassKey.STORAGE]: {
                limit: 4
            },
            [ClassKey.SAN]: {
                limit: 4
            },
            [ClassKey.LAN]: {
                limit: 8,
                hwTypes: {
                    [HwTypeKey.FORTIGATE]: {
                        limit: 1,
                    },
                    [HwTypeKey.PALOALTO]: {
                        limit: 1,
                    },
                    [HwTypeKey.F5LOADBALANCER]: {
                        limit: 1,
                    },
                    [HwTypeKey.FIREWALLCISCO]: {
                        limit: 1,
                    },
                    [HwTypeKey.JUNIPER]: {
                        limit: 1,
                    },
                }
            },
            [ClassKey.VIRTUALIZATION]: {
                hwTypes: virtHwTypes
            },
            [ClassKey.SERVERSP]: {
                limit: 30,
                hwTypes: {
                    [HwTypeKey.HPEONEVIEW]: {
                        limit: 1,
                    },
                    [HwTypeKey.DELLOME]: {
                        limit: 1,
                    }
                }
            },
            [ClassKey.DATABASE]: {
                hwTypes: dbHwTypes
            },
            [ClassKey.CONTAINER]: {
                hwTypes: containerHwTypes
            },
            [ClassKey.BACKUP]: {
                limit: 2
            },
            [ClassKey.TAPE]: {
                limit: 2
            },
        };
    }

    static getAgentTypeLimits() {
        return {
            [ClassKey.CLOUD]: {
                hwTypes: {
                    [HwTypeKey.SKYTAP]: {
                        limit: -1,
                        agentLimits: {
                            limit: 8
                        }
                    },
                    [HwTypeKey.IBMCLOUD]: {
                        limit: -1,
                        agentLimits: {
                            limit: 8
                        }
                    }
                }
            }
        };
    }

    static async getAgentCounts(): Promise<Record<string, number>> {
        const agentLimits = License.getAgentTypeLimits();
        const hw_types = Object.keys(agentLimits).map(
            type => Object.keys(agentLimits[type].hwTypes).map(
                hwType => hwType
            )
        ).flat();
        const agentItems = await getDataSource().getRepository(AgentMapping).find({
            where: {
                type: In(
                    hw_types
                )
            }
        });

        let agentCounts: Record<string, number> = {};
        for (const hw_type of hw_types) {
            agentCounts[hw_type] = 0;
        }
        for (const agentItem of agentItems) {
            if (agentCounts[agentItem.type] !== undefined) {
                agentCounts[agentItem.type]++;
            } else {
                agentCounts[agentItem.type] = 1;
            }
        }
        return agentCounts;
    }

    static async getLimits(withSoftLimits: boolean = true): Promise<HostcfgLimits> {
        let limits = License.getHostcfgLimits();
        const agentCounts = await this.getAgentCounts();
        const [licencedLimits, trial] = await this.getTechnologiesWithLimits(undefined, withSoftLimits);

        // add agent limits
        const agentLimits = License.getAgentTypeLimits();
        for (const _class in agentLimits) {
            if (!limits[_class]) {
                limits[_class] = agentLimits[_class];
                for (const hwType in agentLimits[_class].hwTypes) {

                    limits[_class].hwTypes[hwType] = agentLimits[_class].hwTypes[hwType];
                    limits[_class].hwTypes[hwType].agentLimits.exceeded = agentCounts[hwType] >= agentLimits[_class].hwTypes[hwType].agentLimits.limit;
                }
                continue;
            }
        }

        for (const _class in licencedLimits) {
            if (!limits[_class]) {
                limits[_class] = licencedLimits[_class];
                continue;
            }
            if (licencedLimits[_class].limit !== undefined) {
                limits[_class].limit = licencedLimits[_class].limit;
                limits[_class].softLimit = licencedLimits[_class].softLimit;

                // if I have a class license, I remove the free limits of the hw types under that class
                if (limits[_class].hwTypes) {
                    for (const hwType in limits[_class].hwTypes) {
                        if (limits[_class].hwTypes?.[hwType]?.freeLimit) {
                            delete limits[_class].hwTypes[hwType];
                            if (Object.keys(limits[_class].hwTypes).length === 0) {
                                delete limits[_class].hwTypes;
                            }
                        }
                    }
                }

            }
            if (licencedLimits[_class].hwTypes) {
                // a class licence may have removed every free hw type entry above
                limits[_class].hwTypes ??= {};
                for (const hwType in licencedLimits[_class].hwTypes) {
                    if (limits[_class].hwTypes[hwType]) {
                        if (licencedLimits[_class].hwTypes[hwType].limit === -1) {
                            // unlimited
                            limits[_class].hwTypes[hwType] = licencedLimits[_class].hwTypes[hwType];
                            limits[_class].hwTypes[hwType].softLimit = licencedLimits[_class].hwTypes[hwType].softLimit;
                            if (licencedLimits[_class].hwTypes[hwType].agentLimits) {
                                limits[_class].hwTypes[hwType].agentLimits = licencedLimits[_class].hwTypes[hwType].agentLimits;
                            }
                        } else {
                            if (licencedLimits[_class].hwTypes[hwType].limit !== undefined) {
                                // limited per hw_type
                                limits[_class].hwTypes[hwType].limit = licencedLimits[_class].hwTypes[hwType].limit;
                                if (licencedLimits[_class].hwTypes[hwType].agentLimits) {
                                    limits[_class].hwTypes[hwType].agentLimits = licencedLimits[_class].hwTypes[hwType].agentLimits;
                                }
                            }

                            if (licencedLimits[_class].hwTypes[hwType]['types']) {
                                // limited per types
                                if (limits[_class].hwTypes[hwType]['types']) {
                                    for (const subType in licencedLimits[_class].hwTypes[hwType]['types']) {
                                        limits[_class].hwTypes[hwType]['types'][subType] = licencedLimits[_class].hwTypes[hwType]['types'][subType];
                                    }
                                } else {
                                    limits[_class].hwTypes[hwType]['types'] = licencedLimits[_class].hwTypes[hwType]['types'];
                                }
                            }
                        }
                    } else {
                        limits[_class].hwTypes[hwType] = licencedLimits[_class].hwTypes[hwType];
                    }
                }
            }
        }
        //return trial ? limits : this.checkSubTypesLimit(limits);¨
        return limits;
    }

    static async checkHostcfgLimits(hostcfgs: HostCfg[]): Promise<HostCfgDTO[]> {
        let checkedHostCfgs: HostCfgDTO[] = [];
        const limits = await this.getLimits(false);

        hostcfgs.sort((a, b) => {
            return a.createdAt.getTime() - b.createdAt.getTime();
        });

        const tmpData: { [tech: string]: number; } = {};
        for (const hostcfg of hostcfgs) {

            let limited = false;

            if (hostcfg.disabled === false && limits[hostcfg.hw_type_entity.class]) { // some classes have no limit
                if (!tmpData[hostcfg.hw_type]) {
                    tmpData[hostcfg.hw_type] = 1;
                } else {
                    tmpData[hostcfg.hw_type]++;
                }

                if (hostcfg.data['licType']) {
                    if (!tmpData[hostcfg.hw_type + "-" + hostcfg.data['licType']]) {
                        tmpData[hostcfg.hw_type + "-" + hostcfg.data['licType']] = 1;
                    } else {
                        tmpData[hostcfg.hw_type + "-" + hostcfg.data['licType']]++;
                    }
                }

                // the most specific limit wins: subtype -> hw_type -> class
                const classLimits = limits[hostcfg.hw_type_entity.class];
                const hwTypeLimits = classLimits['hwTypes']?.[hostcfg.hw_type];
                const licType = hostcfg.data['licType'];
                const subTypeLimit = licType ? hwTypeLimits?.types?.[licType] : undefined;

                if (subTypeLimit !== undefined) {
                    limited = subTypeLimit !== -1 && tmpData[hostcfg.hw_type + "-" + licType] > subTypeLimit;
                } else if (hwTypeLimits) {
                    limited = hwTypeLimits.limit !== undefined && hwTypeLimits.limit !== -1 && tmpData[hostcfg.hw_type] > hwTypeLimits.limit;
                } else {
                    // hostcfgs with their own hw_type limit don't count towards the class limit
                    if (!tmpData[hostcfg.hw_type_entity.class]) {
                        tmpData[hostcfg.hw_type_entity.class] = 1;
                    } else {
                        tmpData[hostcfg.hw_type_entity.class]++;
                    }
                    limited = classLimits.limit !== undefined && classLimits.limit !== -1 && tmpData[hostcfg.hw_type_entity.class] > classLimits.limit;
                }
            }

            hostcfg.hw_type_entity = undefined;

            checkedHostCfgs.push({
                ...hostcfg,
                limited: limited
            });
        }

        return checkedHostCfgs;
    }

    static isSubType(technology: string): boolean {
        for (const hwType in licenseSubtypes) {
            if (licenseSubtypes[hwType].find(subType => subType.toLocaleLowerCase() === technology.toLocaleLowerCase())) {
                return true;
            }
        }
        return false;
    }

    static async applyDemoLicense(): Promise<void> {
        const dateLimit = '2024-05-31';

        const licenseData = await this.data();

        // skip if there is another license
        if (licenseData.sign !== null && !licenseData.isTrial) {
            return;
        }


        // skip if the same demo license is applied
        if (licenseData.sign !== null && licenseData.isTrial && new Date(licenseData.expirationDate).getTime() === new Date(dateLimit).getTime()) {
            return;
        }

        // skip if demo license is no longer valid
        if (Date.now() > new Date(dateLimit).getTime()) {
            return;
        }

        const demoLicense = `{"license": {"licenseVersion": "1","subjectID": "0","subjectName": "Xorux","country": "Czechia","email": "support@xorux.com","technologies": [{"technology": "*","expirationDate": "2024-05-31","limit": -1}]},"created": "2024-04-04T07:42:34.021724","encodedLicense": "eyJsaWNlbnNlVmVyc2lvbiI6IjEiLCJzdWJqZWN0SUQiOiIwIiwic3ViamVjdE5hbWUiOiJYb3J1eCIsImNvdW50cnkiOiJDemVjaGlhIiwiZW1haWwiOiJzdXBwb3J0QHhvcnV4LmNvbSIsInRlY2hub2xvZ2llcyI6W3sidGVjaG5vbG9neSI6IioiLCJleHBpcmF0aW9uRGF0ZSI6IjIwMjQtMDUtMzEiLCJtYXhEZXZpY2VDb3VudCI6MTAwfV19","sign": "I5dIvcfOWeGnXB9yWsjFnMep3xS3MYGaU+TK2ssC4/s/Lv32fmEzbR2eLeM0SkLq8h+zsZpm07TqLX6nZ1EvVMJtf55Ir4rEuKbooLyv18ZODF9KZ3DVOkdd7Sl3s/oZtXY8ucvpOzQgkFGPS1XiGk9r0YUB0uCLFeQFn1gy+pNE1aRf2GFBIU1G45vrvh+H/9QL3ibVAvdW10IlTFVTJd/aWXy44P6JE8bmH2hJwEub6X76irZYpEkkJg3sfQIkZwST4D9eBAMTCyR/NhX8JDngClyOXEH6MsJRw5IYHnmffS2lyKhZvM5c+ZZ6b3Xnn/BOwj6JeWuh7Kw7HiPG0A=="}`;
        await this.fs.writeFileSync(License.LICENSE_PATH + "/xormon.lic", demoLicense);
    }
}
