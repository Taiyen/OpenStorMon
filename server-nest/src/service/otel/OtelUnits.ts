import { UNIT } from '@xormon/common/constants/subsystemMetricsResponse.constants';
import { OTEL_PERCENT_STYLE } from '@xormon/common/constants/otel.constants';
import { OtelPercentStyle } from '@xormon/common/otel.dto';
import { Unit } from '@xormon/common/subsystemMetricsResponse.dto';

export interface OtelUnit {
  ucum: string;
  scale?: number;
}

// Record<Unit, ...> is deliberate: adding a UNIT without a mapping fails the build.
export const OTEL_UNITS: Record<Unit, OtelUnit> = {
  [UNIT.bytes]: { ucum: 'By' },
  [UNIT.bytes_per_second]: { ucum: 'By/s' },
  [UNIT.bit]: { ucum: 'bit' },
  [UNIT.bits_per_second]: { ucum: 'bit/s' },
  [UNIT.io_per_second]: { ucum: '{io}/s' },
  [UNIT.IOPS]: { ucum: '{io}/s' },
  [UNIT.cpu_core]: { ucum: '{core}' },
  [UNIT.cpu]: { ucum: '{cpu}' },
  [UNIT.vcpu]: { ucum: '{vcpu}' },
  [UNIT.hertz]: { ucum: 'Hz' },
  [UNIT.cpu_rperf]: { ucum: '{rperf}' },
  [UNIT.cpu_cpw]: { ucum: '{cpw}' },
  [UNIT.percent]: { ucum: '%' },
  [UNIT.millisecond]: { ucum: 'ms' },
  [UNIT.second]: { ucum: 's' },
  [UNIT.quantity]: { ucum: '1' },
  [UNIT.timestamp]: { ucum: 's' },
  [UNIT.crc_errors_per_second]: { ucum: '{error}/s' },
  [UNIT.errors_per_second]: { ucum: '{error}/s' },
  [UNIT.packets]: { ucum: '{packet}' },
  [UNIT.packets_per_second]: { ucum: '{packet}/s' },
  [UNIT.status_in_running_or_not_running]: { ucum: '1' },
  [UNIT.count]: { ucum: '1' },
  [UNIT.frames]: { ucum: '{frame}' },
  [UNIT.frames_per_second]: { ucum: '{frame}/s' },
  [UNIT.files_per_second]: { ucum: '{file}/s' },
  [UNIT.bb_credits]: { ucum: '{credit}' },
  [UNIT.crc_errors]: { ucum: '{error}' },
  [UNIT.total_errors]: { ucum: '{error}' },
  [UNIT.link_fail]: { ucum: '{failure}' },
  [UNIT.loss_sync]: { ucum: '{event}' },
  [UNIT.pcs_errors]: { ucum: '{error}' },
  [UNIT.enc_out]: { ucum: '{error}' },
  [UNIT.disc_c3]: { ucum: '{discard}' },
  [UNIT.sfp_power]: { ucum: 'dB[mW]' },
  [UNIT.sfp_power_out]: { ucum: 'dB[mW]' },
  [UNIT.sfp_power_in]: { ucum: 'dB[mW]' },
  [UNIT.phase]: { ucum: '1' },
  [UNIT.net_per_second]: { ucum: '1/s' },
  [UNIT.compression_factor]: { ucum: '1' },
  [UNIT.slices_per_second]: { ucum: '{slice}/s' },
  [UNIT.sources_per_second]: { ucum: '{source}/s' },
  [UNIT.megabytes_per_second]: { ucum: 'By/s', scale: 1_000_000 },
  [UNIT.gibibytes]: { ucum: 'By', scale: 1_073_741_824 },
  [UNIT.tebibytes]: { ucum: 'By', scale: 1_099_511_627_776 },
  [UNIT.multiples]: { ucum: '1' },
  [UNIT.rows]: { ucum: '{row}' },
  [UNIT.sessions]: { ucum: '{session}' },
  [UNIT.connections]: { ucum: '{connection}' },
  [UNIT.connections_per_second]: { ucum: '{connection}/s' },
  [UNIT.blocks]: { ucum: '{block}' },
  [UNIT.temperature]: { ucum: 'Cel' },
  [UNIT.voltage]: { ucum: 'V' },
  [UNIT.unit_per_second]: { ucum: '1/s' },
  [UNIT.ratio]: { ucum: '1' },
  [UNIT.OPS]: { ucum: '{operation}/s' },
  [UNIT.watt]: { ucum: 'W' },
  [UNIT.transactions_per_sec]: { ucum: '{transaction}/s' },
  [UNIT.days]: { ucum: 'd' },
  [UNIT.pages_per_second]: { ucum: '{page}/s' },
  [UNIT.blocks_per_second]: { ucum: '{block}/s' },
  [UNIT.hits_per_second]: { ucum: '{hit}/s' },
  [UNIT.misses_per_second]: { ucum: '{miss}/s' },
  [UNIT.decibel_milliwatts]: { ucum: 'dB[mW]' },
  [UNIT.jobs]: { ucum: '{job}' },
  [UNIT.keys]: { ucum: '{key}' },
  [UNIT.requests_per_second]: { ucum: '{request}/s' },
  [UNIT.empty]: { ucum: '1' },
  [UNIT.megabytes_per_hour]: { ucum: 'By/h', scale: 1_000_000 },
  [UNIT.terabytes_per_hour]: { ucum: 'By/h', scale: 1_000_000_000_000 },
  [UNIT.rpm]: { ucum: '{revolution}/min' },
};

const DIMENSIONLESS: OtelUnit = { ucum: '1' };

export class OtelUnits {
  private static readonly warned = new Set<string>();

  static resolve(unit: Unit | string | undefined, percentStyle: OtelPercentStyle): OtelUnit {
    if (!unit) {
      return DIMENSIONLESS;
    }

    const mapped = OTEL_UNITS[unit as Unit];
    if (!mapped) {
      if (!this.warned.has(unit)) {
        this.warned.add(unit);
        console.warn(`[otel] unit '${unit}' has no UCUM mapping, exporting as dimensionless`);
      }
      return DIMENSIONLESS;
    }

    if (unit === UNIT.percent && percentStyle === OTEL_PERCENT_STYLE.ratio) {
      return { ucum: '1', scale: 0.01 };
    }

    return mapped;
  }

  static convert(value: number, resolved: OtelUnit): number {
    return resolved.scale === undefined ? value : value * resolved.scale;
  }

  static unconfirmed(): Unit[] {
    return [
      UNIT.megabytes_per_second,
      UNIT.gibibytes,
      UNIT.tebibytes,
      UNIT.megabytes_per_hour,
      UNIT.terabytes_per_hour,
      UNIT.temperature,
    ];
  }
}
