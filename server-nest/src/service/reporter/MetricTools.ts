import { UNIT_PREFIX } from "@xormon/common/constants/pageResponse.constants";
import { SHORTCUT, UNIT } from "@xormon/common/constants/subsystemMetricsResponse.constants";
import { UnitPrefix } from "@xormon/common/pageResponse.dto";
import { Unit } from "@xormon/common/subsystemMetricsResponse.dto";
import { IConfiguration, IMetric } from "@xormon/service/metrics/Classes";

export const UNIT_PREFIX_BASE = {
    base10: 'base10',
    base2: 'base2',
    noprefix: 'noprefix',
} as const;

type UnitPrefixBase = typeof UNIT_PREFIX_BASE[keyof typeof UNIT_PREFIX_BASE];
type ValueUsageContext = 'graphYAxis' | 'graphLegend' | 'table' | 'export' | 'report';


export class MetricTools {

    static formatNumber(value: any, metricSpecification: Partial<IMetric>, addUnit: boolean = false, usePrecision: boolean = true): any | string {
        if (!(metricSpecification && 'unit' in metricSpecification && metricSpecification.unit) || value === "-" || !value) {

            return value;
        }
        value = Number.parseFloat(value);
        if (metricSpecification.defaultPrefix) {
            value /= MetricTools.prefixToValue(metricSpecification.defaultPrefix);
        }
        let result = value;

        if (usePrecision) {
            const precision = metricSpecification.defaultPrecision;
            if (precision !== undefined) {
                value *= Math.pow(10, precision);
            }
            value = (value > 0) ? Math.ceil(value) : Math.floor(value);
            if (precision !== undefined) {
                value /= Math.pow(10, precision);
            }
            result = value.toFixed(precision);
        }

        if (!result || isNaN(result) || result === "NaN") {
            result = "";
        }

        if (addUnit) {
            const unitString = MetricTools.makeUnitString(metricSpecification.unit, metricSpecification.defaultPrefix);
            if (unitString) {
                result = `${result} ${unitString}`;
            }
        }

        return result;
    }

    static makeUnitString(unit: Unit, prefix: UnitPrefix = null): string {
        let unitString = SHORTCUT.hasOwnProperty(unit) ? SHORTCUT[unit] : String(unit);
        if (prefix) {
            unitString = `${prefix}${unitString}`;
        }
        return unitString;
    }

    static makeLabel(metricSpecification: Partial<IMetric>, useDefaultPrefix: boolean): string {
        if (!metricSpecification) {

            return 'Missing Specification';
        }
        let label = metricSpecification.label;
        let unit = metricSpecification && 'unit' in metricSpecification && metricSpecification.unit ? metricSpecification.unit : undefined;
        if (unit) {
            const prefix = useDefaultPrefix ? metricSpecification.defaultPrefix : null;
            let unitString = MetricTools.makeUnitString(unit, prefix);
            if (unitString) {
                label = `${label} [${unitString}]`;
            }
        }
        return label;
    }


    static prefixToValue(prefix: UnitPrefix) {
        if (!prefix) {
            return 1;
        }
        const decimalBase = 1000;
        const binaryBase = 1024;
        switch (prefix) {
            case UNIT_PREFIX.kilo:
                return decimalBase;
            case UNIT_PREFIX.mega:
                return Math.pow(decimalBase, 2);
            case UNIT_PREFIX.giga:
                return Math.pow(decimalBase, 3);
            case UNIT_PREFIX.tera:
                return Math.pow(decimalBase, 4);
            case UNIT_PREFIX.peta:
                return Math.pow(decimalBase, 5);
            case UNIT_PREFIX.exa:
                return Math.pow(decimalBase, 6);
            case UNIT_PREFIX.zetta:
                return Math.pow(decimalBase, 7);
            case UNIT_PREFIX.yotta:
                return Math.pow(decimalBase, 8);
            case UNIT_PREFIX.kibi:
                return binaryBase;
            case UNIT_PREFIX.mebi:
                return Math.pow(binaryBase, 2);
            case UNIT_PREFIX.gibi:
                return Math.pow(binaryBase, 3);
            case UNIT_PREFIX.tebi:
                return Math.pow(binaryBase, 4);
            case UNIT_PREFIX.pebi:
                return Math.pow(binaryBase, 5);
            case UNIT_PREFIX.exbi:
                return Math.pow(binaryBase, 6);
            case UNIT_PREFIX.zebi:
                return Math.pow(binaryBase, 7);
            case UNIT_PREFIX.yobi:
                return Math.pow(binaryBase, 8);
            default:
                console.warn(`MetricTools:prefixToValue Warning: No value defined for prefix ${prefix}`);
                return 1;
        }
    }

    /**
     * @param value
     * @returns string Binary prefix
     */
    static makeBinaryPrefix(value: number): UnitPrefix | '' {
        const binaryBase = 1024;
        switch (value) {
            case 1:
                return '';
            case binaryBase:
                return UNIT_PREFIX.kibi;
            case Math.pow(binaryBase, 2):
                return UNIT_PREFIX.mebi;
            case Math.pow(binaryBase, 3):
                return UNIT_PREFIX.gibi;
            case Math.pow(binaryBase, 4):
                return UNIT_PREFIX.tebi;
            case Math.pow(binaryBase, 5):
                return UNIT_PREFIX.pebi;
            case Math.pow(binaryBase, 6):
                return UNIT_PREFIX.exbi;
            case Math.pow(binaryBase, 7):
                return UNIT_PREFIX.zebi;
            case Math.pow(binaryBase, 8):
                return UNIT_PREFIX.yobi;
            default:
                console.warn(`MetricTools:makeBinaryPrefix Warning: No prefix defined for value ${value}`);
                return '';
        }
    }

    /**
     *
     * @param usedIn Warning: Now implemented only for graphYAxis
     * @returns
     */
    static getUnitPrefixBase(unit: Unit, usedIn: ValueUsageContext): UnitPrefixBase {
        switch (usedIn) {
            case 'graphYAxis':
                switch (unit) {
                    case UNIT.hertz:
                    case UNIT.bytes_per_second:
                    case UNIT.count:
                    case UNIT.quantity:
                    case UNIT.packets:
                    case UNIT.packets_per_second:
                    case UNIT.errors_per_second:
                    case UNIT.pcs_errors:
                    case UNIT.crc_errors:
                    case UNIT.crc_errors_per_second:
                        return UNIT_PREFIX_BASE.base10;
                    case UNIT.bytes:
                        return UNIT_PREFIX_BASE.base2;
                    case UNIT.IOPS:
                    case UNIT.cpu_core:
                    case UNIT.percent:
                    case UNIT.millisecond:
                    default:
                        return UNIT_PREFIX_BASE.noprefix;
                }
            default:
                console.warn(`MetricTools:getUnitPrefixBase Warning: Usage ${usedIn} not implemented yet`);
                return UNIT_PREFIX_BASE.noprefix;

        }
    }
}
