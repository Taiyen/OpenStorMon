import {
  OTEL_ATTRIBUTE_STYLE,
  OTEL_ENCODING,
  OTEL_PERCENT_STYLE,
  OTEL_PLATFORM,
  OTEL_PROTOCOL,
} from '@xormon/common/constants/otel.constants';
import { OtelPlatform, OtelPlatformPreset, OtelQuirks } from '@xormon/common/otel.dto';

const DEFAULT_QUIRKS: OtelQuirks = {
  protocol: OTEL_PROTOCOL.http,
  encoding: OTEL_ENCODING.json,
  maxPayloadBytes: 4 * 1024 * 1024,
  percentStyle: OTEL_PERCENT_STYLE.percent,
  attributeStyle: OTEL_ATTRIBUTE_STYLE.dotted,
  maxRequestsPerSecond: null,
  defaultPath: '/v1/metrics',
  authHeader: 'Authorization',
  authPrefix: 'Bearer ',
};

export class OtelPlatforms {
  private static readonly presets: { [key in OtelPlatform]: OtelPlatformPreset } = {
    [OTEL_PLATFORM.collector]: {
      platform: OTEL_PLATFORM.collector,
      label: 'OpenTelemetry Collector',
      endpointHint: 'http://collector.internal:4318',
      supported: true,
      quirks: { ...DEFAULT_QUIRKS },
    },
    [OTEL_PLATFORM.generic_otlp]: {
      platform: OTEL_PLATFORM.generic_otlp,
      label: 'Generic OTLP/HTTP',
      endpointHint: 'https://otlp.example.com/v1/metrics',
      supported: true,
      quirks: { ...DEFAULT_QUIRKS },
    },
    [OTEL_PLATFORM.elastic]: {
      platform: OTEL_PLATFORM.elastic,
      label: 'Elastic APM',
      endpointHint: 'https://<deployment>.apm.<region>.cloud.es.io',
      supported: true,
      quirks: { ...DEFAULT_QUIRKS, encoding: OTEL_ENCODING.protobuf },
    },
    [OTEL_PLATFORM.grafana]: {
      platform: OTEL_PLATFORM.grafana,
      label: 'Grafana Cloud',
      endpointHint: 'https://otlp-gateway-<region>.grafana.net/otlp',
      supported: false,
      quirks: {
        ...DEFAULT_QUIRKS,
        authHeader: 'Authorization',
        authPrefix: 'Basic ',
        percentStyle: OTEL_PERCENT_STYLE.ratio,
      },
    },
    [OTEL_PLATFORM.datadog]: {
      platform: OTEL_PLATFORM.datadog,
      label: 'Datadog',
      endpointHint: 'https://api.<site>.datadoghq.com',
      supported: false,
      quirks: {
        ...DEFAULT_QUIRKS,
        authHeader: 'DD-API-KEY',
        authPrefix: '',
        percentStyle: OTEL_PERCENT_STYLE.percent,
        maxPayloadBytes: 3 * 1024 * 1024,
        maxRequestsPerSecond: 10,
      },
    },
    [OTEL_PLATFORM.dynatrace]: {
      platform: OTEL_PLATFORM.dynatrace,
      label: 'Dynatrace',
      endpointHint: 'https://<env>.live.dynatrace.com/api/v2/otlp',
      supported: false,
      quirks: {
        ...DEFAULT_QUIRKS,
        encoding: OTEL_ENCODING.protobuf,
        authHeader: 'Authorization',
        authPrefix: 'Api-Token ',
        percentStyle: OTEL_PERCENT_STYLE.ratio,
      },
    },
    [OTEL_PLATFORM.new_relic]: {
      platform: OTEL_PLATFORM.new_relic,
      label: 'New Relic',
      endpointHint: 'https://otlp.nr-data.net',
      supported: false,
      quirks: {
        ...DEFAULT_QUIRKS,
        authHeader: 'api-key',
        authPrefix: '',
        percentStyle: OTEL_PERCENT_STYLE.ratio,
      },
    },
  };

  static all(): OtelPlatformPreset[] {
    return Object.values(this.presets);
  }

  static get(platform: OtelPlatform): OtelPlatformPreset | undefined {
    return this.presets[platform];
  }

  static quirks(platform: OtelPlatform): OtelQuirks {
    return this.presets[platform]?.quirks ?? { ...DEFAULT_QUIRKS };
  }

  static headers(platform: OtelPlatform, headers: Record<string, string> | undefined, token: string | undefined): Record<string, string> {
    const out = { ...(headers ?? {}) };
    if (token) {
      const { authHeader, authPrefix } = this.quirks(platform);
      out[authHeader] = authPrefix + token;
    }
    return out;
  }

  static exists(platform: string): boolean {
    return Object.keys(this.presets).includes(platform);
  }

  static resolveEndpoint(platform: OtelPlatform, endpoint: string): string {
    const trimmed = endpoint.replace(/\/+$/, '');
    const { defaultPath } = this.quirks(platform);

    let path: string;
    try {
      path = new URL(trimmed).pathname;
    } catch {
      return trimmed;
    }

    if (path && path !== '/') {
      return trimmed;
    }
    return trimmed + defaultPath;
  }
}
