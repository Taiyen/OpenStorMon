import { ITechnologyHwType } from '../../Classes';
import { MetricGranularity } from '@const/metricGranularity.constants';
import { morpheusTechnologyDefinition } from '@xormon/service/menu/menu/morpheus/config/technology';
import { IVirtualizationSubsystem } from './common/types';

export const morpheus: ITechnologyHwType<IVirtualizationSubsystem> = {
  ...morpheusTechnologyDefinition,
  granularity: MetricGranularity.FIVE_MINUTES,
};
