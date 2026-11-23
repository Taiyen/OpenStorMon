import { OTEL_ATTRIBUTE_STYLE } from '@xormon/common/constants/otel.constants';
import { OtelAttributeStyle } from '@xormon/common/otel.dto';

export const OTEL_SCOPE_NAME = 'xormon';

export const OTEL_NAMESPACE = 'xormon';

export const OTEL_INSTRUMENT = 'gauge' as const;

const sanitize = (part: string): string =>
  (part ?? '').toLowerCase().replace(/[^a-z0-9_\-/]/g, '_');

export class OtelNaming {
  static metricName(_class: string, subsystem: string, metric: string): string {
    return [OTEL_NAMESPACE, sanitize(_class), sanitize(subsystem), sanitize(metric)].join('.');
  }

  static attributeKey(key: string, style: OtelAttributeStyle): string {
    return style === OTEL_ATTRIBUTE_STYLE.underscored ? key.replace(/\./g, '_') : key;
  }
}
