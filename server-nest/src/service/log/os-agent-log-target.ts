import { ObjectItem } from '@entity/objectItem.entity';

// Linux/Solaris items log under their own id; every other platform is reported by its agent, so its rows use the agent's id instead.
export function osAgentLogId(item: ObjectItem): string | null {
  if (item.hw_type === 'linux') {
    return item.item_id;
  }
  if (item.hw_type === 'solaris') {
    return item.subsystem === 'osagent' ? item.item_id : null;
  }
  return item.agent?.agent_id ?? null;
}
