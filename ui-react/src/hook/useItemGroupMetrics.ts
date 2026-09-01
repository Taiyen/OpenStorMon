import { IMetric, ItemGroupMetricRequest, MetricsResponseDTO } from '@dto/architecture.dto';
import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { AxiosError } from 'axios';
import { useEffect, useState } from 'react';
import { RuleGroup } from 'src/component/selectItems/XmRuleList';
import { API_URL } from 'src/data/Api';
import { Log } from 'src/service/log.service';
import { postApi } from 'src/util/apiCalls';

interface ItemGroupRuleParams {
  cls?: string;
  hwType?: string;
  subsystem?: string;
  rule?: RuleGroup;
}

export const hasSelection = (rule?: RuleGroup): boolean =>
  Boolean(rule?.items?.length || rule?.regex?.length || rule?.tags?.length);

export const buildItemGroupRequest = ({ cls, hwType, subsystem, rule }: ItemGroupRuleParams): ItemGroupMetricRequest => ({
  class: cls,
  hw_type: hwType,
  subsystem,
  item_ids: rule?.items?.filter(i => !i.disabled).map(i => i.item_id),
  regex: rule?.regex,
  tags: rule?.tags?.map(t => t.tag_id),
  parents: rule?.parents && {
    intersection: rule.parents.intersection,
    item_ids: rule.parents.items?.map(i => i.item_id),
    regex: rule.parents.regex,
    tags: rule.parents.tags?.map(t => ({ tag_id: t.tag_id, subsystem: t.subsystem })),
  },
  exclude: rule?.exclude && {
    ...rule.exclude,
    item_ids: rule.exclude.items?.map(i => i.item_id),
    tags: rule.exclude.tags?.map(t => t.tag_id),
  },
});

/**
 * Fetches available metrics for a single item-group rule.
 * Returns an empty list (and `loading: false`) until the rule has at least one selection.
 * `error` is true after a failed fetch — consumers must treat the empty list as
 * "unknown" then (e.g. not prune selections against it), until a retry succeeds.
 */
export function useItemGroupMetrics(params: ItemGroupRuleParams): { metrics: IMetric[]; loading: boolean; error: boolean; } {
  const { cls, hwType, subsystem, rule } = params;
  const [metrics, setMetrics] = useState<IMetric[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!subsystem || !hasSelection(rule)) {
      setMetrics([]);
      setLoading(false);
      setError(false);
      return;
    }

    const controller = new AbortController();
    setLoading(true);

    postApi<MetricsResponseDTO, ItemGroupMetricRequest>(
      `${API_URL.ARCHITECTURE}/metrics`,
      buildItemGroupRequest(params),
      { signal: controller.signal },
    )
      .then(
        ({ data: { data } }) => {
          if (controller.signal.aborted) return;
          setMetrics(data);
          setError(false);
        },
        (reason: AxiosError<BasicResponseDTO>) => {
          if (controller.signal.aborted) return;
          setMetrics([]);
          setError(true);
          Log.error(reason.response?.data?.message ?? 'Failed to load metrics!', reason);
        },
      )
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });

    return () => controller.abort();
  }, [cls, hwType, subsystem, JSON.stringify(rule)]);

  return { metrics, loading, error };
}
