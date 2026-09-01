import { UNIT } from "@const/subsystemMetricsResponse.constants";
import { SavingsConfig } from "@dto/pageResponse.dto";
import { Unit } from "@dto/subsystemMetricsResponse.dto";
import { UnitUtil } from "@dto/util/UnitUtil";
import { KTC } from "@parts/table/utils";
import { Tooltip } from "antd";
import { useMemo } from "react";
import { BsCpu, BsMemory } from "react-icons/bs";
import { FaArrowDown, FaArrowUp } from "react-icons/fa";
import "./AdvisorSavings.less";

const MEMORY_MAGNITUDE = 1073741824; // 1024^3 = GiB (UNIT_PREFIX.gibi for UNIT.bytes)

export interface Savings {
  groupTitle: string,
  order: number,
  savings: number,
  increase: number,
  total: number;
  magnitude: number;
  unit: Unit;
  savingsRaw?: number;
  increaseRaw?: number;
  totalRaw?: number;
}

interface Props {
  data: KTC[];
  savingsConfig: SavingsConfig;
  visibleRowIds: (string | number)[];
}

const sumByCondition = (values: number[], condition: (v: number) => boolean) =>
  values.reduce((acc, cur) => (condition(cur) ? acc + cur : acc), 0);

const isCpuSavings = (s: Savings) => s.unit === UNIT.cpu;

interface MetricConfig {
  caption: string;
  value: number;
  tooltip: React.ReactNode;
  isPositive: (v: number) => boolean;
}

const MetricItem = ({ caption, value, unit, tooltip, isPositive }: MetricConfig & { unit: string; }) => (
  <Tooltip mouseLeaveDelay={0} mouseEnterDelay={0.2} title={tooltip}>
    <div className="savings-card__metric">
      <span className="savings-card__metric-caption">{caption}</span>
      <span className={`savings-card__metric-value savings-card__metric-value${isPositive(value) ? "--positive" : "--negative"}`}>
        {value} {unit}
      </span>
    </div>
  </Tooltip>
);

const SavingsCard = ({ savings }: { savings: Savings; }) => {
  const isCpu = isCpuSavings(savings);
  const unit = isCpu ? "cores" : "GiB";

  const metrics: MetricConfig[] = [
    {
      caption: "Savings",
      value: savings.savings,
      tooltip: <div className="savings-card__metric-footer"><FaArrowDown className="savings-card__metric-arrow" /><span>{isCpu ? "Freed capacity" : "Freed memory"}</span></div>,
      isPositive: v => v >= 0,
    },
    {
      caption: "Increase",
      value: savings.increase,
      tooltip: <div className="savings-card__metric-footer"><FaArrowUp className="savings-card__metric-arrow" /><span>Potential</span></div>,
      isPositive: v => v <= 0,
    },
    {
      caption: "Total",
      value: savings.total,
      tooltip: <span>Net gain</span>,
      isPositive: v => v >= 0,
    },
  ];

  return (
    <div className={`savings-card ${isCpu ? "savings-card--cpu" : "savings-card--memory"}`}>
      <div className="savings-card__header">
        <span className="savings-card__icon">
          {isCpu ? <BsCpu /> : <BsMemory />}
        </span>
        <div className="savings-card__titles">
          <span className="savings-card__title">{isCpu ? "CPU Optimization" : "Memory Optimization"}</span>
        </div>
      </div>
      <div className="savings-card__metrics">
        {metrics.map((m, i) => (
          <>
            {i > 0 && <div key={`divider-${i}`} className="savings-card__divider" />}
            <MetricItem key={m.caption} {...m} unit={unit} />
          </>
        ))}
      </div>
    </div>
  );
};

const AdvisorSavings = ({ data, savingsConfig, visibleRowIds }: Props) => {
  const originalSavings: Savings[] | undefined = useMemo(() => {
    if (!savingsConfig) return undefined;

    const result: Savings[] = [];
    if (savingsConfig.cpuColumnIndex >= 0) {
      result.push({
        groupTitle: "CPU Cores [Core]",
        order: savingsConfig.cpuColumnIndex,
        savings: savingsConfig.cpuCoresSaved,
        increase: savingsConfig.cpuCoresRequired,
        total: savingsConfig.cpuNetChange,
        magnitude: 1,
        unit: UNIT.cpu,
      });
    }
    if (savingsConfig.memoryColumnIndex >= 0) {
      result.push({
        groupTitle: "Memory [GiB]",
        order: savingsConfig.memoryColumnIndex,
        savings: UnitUtil.roundValue(savingsConfig.memoryBytesSaved, MEMORY_MAGNITUDE, UNIT.bytes),
        increase: UnitUtil.roundValue(savingsConfig.memoryBytesRequired, MEMORY_MAGNITUDE, UNIT.bytes),
        total: UnitUtil.roundValue(savingsConfig.memoryNetChange, MEMORY_MAGNITUDE, UNIT.bytes),
        magnitude: MEMORY_MAGNITUDE,
        unit: UNIT.bytes,
        savingsRaw: savingsConfig.memoryBytesSaved,
        increaseRaw: savingsConfig.memoryBytesRequired,
        totalRaw: savingsConfig.memoryNetChange,
      });
    }
    return result;
  }, [savingsConfig]);

  const advisorSavings: Savings[] = useMemo(() => {
    if (visibleRowIds.length === data.length) return originalSavings;

    const visibleSet = new Set(visibleRowIds.map(Number));

    const filteredData = data.filter(x => visibleSet.has(Number(x.key)));

    return originalSavings.map(saving => {
      const values = filteredData.map(
        x => Number(x.data[saving.order].value[0])
      );

      const negativeSum = sumByCondition(values, v => v < 0);
      const positiveSum = sumByCondition(values, v => v > 0);
      const totalSum = negativeSum + positiveSum;

      const { magnitude, unit } = saving;

      return {
        ...saving,
        savings: Math.abs(
          UnitUtil.roundValue(negativeSum, magnitude, unit)
        ),
        increase: UnitUtil.roundValue(positiveSum, magnitude, unit),
        total: UnitUtil.roundValue(totalSum, magnitude, unit),
        savingsRaw: Math.abs(negativeSum),
        increaseRaw: positiveSum,
        totalRaw: totalSum,
      };
    });
  }, [data, originalSavings, visibleRowIds]);

  return <div className="advisor-savings">
    {advisorSavings.map(s => <SavingsCard key={s.groupTitle} savings={s} />)}
  </div>;
};

export default AdvisorSavings;
