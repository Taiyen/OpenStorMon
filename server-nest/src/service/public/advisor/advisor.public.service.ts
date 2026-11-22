import { HttpStatus, Injectable } from '@nestjs/common';
import { TopInterval } from '@dto/exporter.dto';
import { License } from '../../../config/License';
import { XormonException } from '../../../exception/xormon.exception';
import { ACLCheck } from '../../acl/ACLCheck';
import { Advisor, AdvisorMachineAdvice, AdvisorSavingsData, errorNoAvailablePerfData } from '../../menu/menu/Advisor';
import type { PublicCaller } from '../common/public-caller';
import { PublicItemResolver } from '../common/public-item.resolver';

export type PublicAdvisorKind = 'vm' | 'server' | 'node' | 'pool';
export type PublicAdvisorWindow = 'day' | 'week' | 'month';

export type PublicAdvisorRequest = {
  hw_type: string;
  kind: PublicAdvisorKind;
  window?: PublicAdvisorWindow;
  item_ids?: (string | number)[];
  names?: string[];
};

export type PublicAdvisorResource = {
  current: number | null;
  advice: number | string | null;
  diff: number | null;
  status: string | null;
  reason: string | null;
};

export type PublicAdvisorItem = {
  item_id: string;
  label: string;
  parent: string | null;
  score: number;
  cpu: PublicAdvisorResource;
  memory: PublicAdvisorResource | null;
};

export type PublicAdvisorData = {
  hw_type: string;
  kind: string;
  window: PublicAdvisorWindow;
  items: PublicAdvisorItem[];
  savings: {
    cpu_cores_saved: number;
    cpu_saved_count: number;
    cpu_cores_required: number;
    cpu_required_count: number;
    cpu_net_change: number;
    memory_bytes_saved: number;
    memory_saved_count: number;
    memory_bytes_required: number;
    memory_required_count: number;
    memory_net_change: number;
  } | null;
  reason?: 'not_generated_yet';
};

export function toPublicAdvisorItem(machine: AdvisorMachineAdvice): PublicAdvisorItem {
  const memoryCurrent = machine.memoryCurrent;
  const hasMemory = memoryCurrent !== null && memoryCurrent !== undefined;
  return {
    item_id: machine.item_id,
    label: machine.label,
    parent: machine.parent ?? null,
    score: machine.score,
    cpu: {
      current: machine.cpuCurrent ?? null,
      advice: machine.cpuAdvice?.virtualProcessor ?? null,
      diff: typeof machine.cpuAdvice?.VPDiff === 'number' ? machine.cpuAdvice.VPDiff : null,
      status: machine.cpuAdvice?.statusVp ?? null,
      reason: machine.cpuAdvice?.tooltipVp ?? null,
    },
    memory: hasMemory ? {
      current: memoryCurrent,
      advice: machine.memoryAdvice?.ram ?? null,
      diff: typeof machine.memoryAdvice?.ramDiff === 'number' ? machine.memoryAdvice.ramDiff : null,
      status: machine.memoryAdvice?.status ?? null,
      reason: machine.memoryAdvice?.statusTooltip ?? null,
    } : null,
  };
}

function toPublicSavings(savings: AdvisorSavingsData | undefined) {
  if (!savings) {
    return null;
  }
  return {
    cpu_cores_saved: savings.cpuCoresSaved,
    cpu_saved_count: savings.cpuSavedVmCount,
    cpu_cores_required: savings.cpuCoresRequired,
    cpu_required_count: savings.cpuRequiredVmCount,
    cpu_net_change: savings.cpuNetChange,
    memory_bytes_saved: savings.memoryBytesSaved,
    memory_saved_count: savings.memorySavedVmCount,
    memory_bytes_required: savings.memoryBytesRequired,
    memory_required_count: savings.memoryRequiredVmCount,
    memory_net_change: savings.memoryNetChange,
  };
}

@Injectable()
export class AdvisorPublicService {
  constructor(private readonly itemResolver: PublicItemResolver) {}

  async query(caller: PublicCaller, body: PublicAdvisorRequest): Promise<PublicAdvisorData> {
    const hwType = (body.hw_type || '').toLowerCase();
    const kind = (body.kind || '').toLowerCase() as PublicAdvisorKind;
    const window = (body.window || 'week') as PublicAdvisorWindow;
    const advisor = new Advisor(hwType);

    if (advisor.supportedKinds().length === 0) {
      throw new XormonException(`Advisor does not support hw_type '${hwType}'`, HttpStatus.BAD_REQUEST);
    }
    if (!advisor.kindSupported(kind)) {
      throw new XormonException(`Advisor does not support kind '${kind}' for hw_type '${hwType}'`, HttpStatus.BAD_REQUEST);
    }

    if (!(await License.checkTechnology(hwType, true))) {
      throw new XormonException('You do not have an active API license for the given technology', HttpStatus.PAYMENT_REQUIRED);
    }

    const addressed = await this.addressedIds(caller, hwType, kind, body);
    let vms = await advisor.loadItemsForKind(kind);
    const visible = new Set(await ACLCheck.filterItems(caller.group_ids, vms.map((vm) => vm.item_id)));
    vms = vms.filter((vm) => visible.has(vm.item_id));
    if (addressed) {
      vms = vms.filter((vm) => addressed.has(vm.item_id));
    }

    if (vms.length === 0) {
      return { hw_type: hwType, kind, window, items: [], savings: null };
    }

    try {
      const result = await advisor.buildTable(kind, window as TopInterval, vms);
      return {
        hw_type: hwType,
        kind,
        window,
        items: (result.machines || []).map(toPublicAdvisorItem),
        savings: toPublicSavings(result.savings),
      };
    } catch (err) {
      if (err instanceof errorNoAvailablePerfData) {
        return { hw_type: hwType, kind, window, items: [], savings: null, reason: 'not_generated_yet' };
      }
      throw err;
    }
  }

  private async addressedIds(
    caller: PublicCaller,
    hwType: string,
    kind: string,
    body: PublicAdvisorRequest,
  ): Promise<Set<string> | null> {
    const hasIds = Array.isArray(body.item_ids) && body.item_ids.length > 0;
    const hasNames = Array.isArray(body.names) && body.names.length > 0;
    if (!hasIds && !hasNames) {
      return null;
    }
    const subject = { hw_type: hwType, subsystem: kind };
    const items = [
      ...(hasIds ? await this.itemResolver.requireVisibleByIds(caller, body.item_ids) : []),
      ...(hasNames ? await this.itemResolver.resolveNames(caller, body.names, subject) : []),
    ];
    return new Set(items.map((item) => item.item_id));
  }
}
