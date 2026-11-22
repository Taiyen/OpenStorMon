import { Injectable } from '@nestjs/common';
import { Request } from 'express';
import { In } from 'typeorm';
import { AgentStatus } from '@dto/osAgent.dto';
import { getDataSource } from '../../../config/dataSource';
import { ObjectItem } from '../../../entity/objectItem.entity';
import { ACLCheck } from '../../acl/ACLCheck';
import { ConfigurationService } from '../../configuration/configuration.service';
import { PublicObjectDisplay } from '../architecture/object-display.public';
import type { PublicCaller } from '../common/public-caller';
import { PublicOsAgentObjectDTO, PublicOsAgentRowDTO, PublicOsAgentsDataDTO } from './os-agents.public.dto';

type PlainObject = Omit<PublicOsAgentObjectDTO, 'class_label' | 'hw_type_label' | 'subsystem_label' | 'ui_path'>;

@Injectable()
export class OsAgentsPublicService {
  constructor(private readonly configurationService: ConfigurationService) {}

  async list(caller: PublicCaller, request: Request): Promise<PublicOsAgentsDataDTO> {
    const agents = await this.configurationService.getOSAgentStatus(request, 'all');
    const named = [...new Set(agents.flatMap((agent) => [agent.uuid, linkedItemId(agent)]).filter((id): id is string => !!id))];
    // NG's list itself skips the access check, so every object it names is checked here
    const visible = new Set(named.length ? await ACLCheck.filterItems(caller.group_ids, named) : []);
    const objects = await loadObjects(named.filter((id) => visible.has(id)));
    const display = await PublicObjectDisplay.for([...objects.values()]);

    const items: PublicOsAgentRowDTO[] = [];
    for (const agent of agents) {
      const own = objects.get(agent.uuid);
      if (!own) {
        continue;
      }
      const linkedId = linkedItemId(agent);
      const mapped = linkedId && linkedId !== agent.uuid ? objects.get(linkedId) : undefined;
      items.push({
        ...display.decorate(own),
        agent_type: given(agent.agent_type),
        agent_version: given(agent.version),
        last_data: isoTime(agent.timestamp),
        ip_address: given(agent.ip_address),
        mapped_to: mapped ? display.decorate(mapped) : null,
      });
    }
    return { count: items.length, items };
  }
}

// the page's own link says which object a row opens, the VM or LPAR for an agent NG maps to one
function linkedItemId(agent: AgentStatus): string | null {
  const found = /[?&]item_id=([^&#]*)/.exec(agent.url ?? '');
  return found && found[1] ? found[1] : null;
}

async function loadObjects(ids: string[]): Promise<Map<string, PlainObject>> {
  if (ids.length === 0) {
    return new Map();
  }
  const rows = await getDataSource().getRepository(ObjectItem).find({
    where: { item_id: In(ids) },
    relations: { hw_type_entity: true },
  });
  return new Map((rows ?? []).map((row) => [row.item_id, {
    item_id: row.item_id,
    label: row.label,
    class: row.hw_type_entity?.class || null,
    hw_type: row.hw_type,
    subsystem: row.subsystem,
  }]));
}

// NG writes a single space where it has no value
function given(value: string | null | undefined): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}

function isoTime(seconds: number | null | undefined): string | null {
  return typeof seconds === 'number' && Number.isFinite(seconds) ? new Date(seconds * 1000).toISOString() : null;
}
