jest.mock('@xormon/service/exporter/Exporter', () => ({ Exporter: {
  isValid: () => true,
  timeseries: (...args: unknown[]) => mockTimeseries(...args),
  capacity: (...args: unknown[]) => mockCapacity(...args),
} }));
jest.mock('@xormon/service/exporter/ExporterFormatter', () => ({
  ExporterFormatter: class {
    constructor(private data: { items: Record<string, unknown>[] }) {}
    setStartEnd(): void {}
    // each item as its JSON row, with the fields the door adds after its own
    async exportTimeseriesToResponse(_format: string, res: { send: (body: unknown) => void }, _type?: string, _aggregate?: string,
                                     rowFields?: (item: Record<string, unknown>) => Record<string, unknown>): Promise<void> {
      res.send({ items: this.data.items.map((item) => ({ ...item, ...(rowFields ? rowFields(item) : {}) })) });
    }
  },
}));
jest.mock('../architecture/object-display.public', () => ({
  PublicObjectDisplay: { for: (...args: unknown[]) => mockDisplayFor(...args) },
}));
jest.mock('@xormon/service/exporter/exporter.service', () => ({ ExporterService: class {} }));
jest.mock('../ApiKey', () => ({ ApiKey: {} }));
jest.mock('@xormon/service/custom_group/ItemGroupWrapper', () => ({ ItemGroupWrapper: {} }));
jest.mock('@xormon/service/custom_group/CustomGroupWrapper', () => ({ CustomGroupWrapper: {} }));
jest.mock('@xormon/config/License', () => ({ License: { checkTechnology: async () => true } }));
jest.mock('@xormon/config/dataSource', () => ({ getDataSource: () => ({ getRepository: () => ({ find: (...args: unknown[]) => mockFind(...args) }) }) }));
jest.mock('@entity/objectItem.entity', () => ({ ObjectItem: class {} }));
jest.mock('@entity/dashboardItem.entity', () => ({ DashboardItem: class {} }));
jest.mock('@entity/dashboardPageItem.entity', () => ({ DashboardPageItem: class {} }));
jest.mock('@xormon/service/metrics/MetricsWrapper', () => ({ MetricsWrapper: {} }));
jest.mock('@xormon/service/dashboard/DashboardWrapper', () => ({ DashboardWrapper: {} }));
jest.mock('@xormon/service/dashboard/Grafana', () => ({ Grafana: {} }));
jest.mock('@xormon/service/configuration/Settings', () => ({ Settings: {} }));
jest.mock('@xormon/service/configuration/Crypto', () => ({ Crypto: { hidePasswords: (body: unknown) => body } }));
jest.mock('../../users/User', () => ({ User: {} }));
jest.mock('../common/public-caller', () => ({ requirePublicCaller: async () => ({ user_id: 1, group_ids: [5] }) }));
jest.mock('../common/property-list', () => ({ isTypedFlag: () => false, toPublicPropertyList: () => [] }));
jest.mock('../common/public-item.resolver', () => ({ PublicItemResolver: class {} }));
jest.mock('./topology-row-scope', () => ({ topologyRowsForItem: () => [] }));
jest.mock('./topology-nodes.public', () => ({ topologyWithNodes: async () => [] }));
jest.mock('./topology-types.public', () => ({
  classPageMaps: () => ({}), topologiesForSubject: () => [], topologyTypeRows: () => [], topologyTypesFromCatalog: () => [],
}));
jest.mock('./raw-aggregate', () => ({ aggregateRawSamples: async () => ({}), RAW_AGGREGATE_SCHEMA: require('joi').object() }));
jest.mock('./configuration.public.service', () => ({ ConfigurationPublicService: class {} }));
jest.mock('./aggregate-scope.public.service', () => ({
  AggregateScopePublicService: class {
    static isFamilyRequest(body: { scope?: unknown; metric_family?: unknown; unit?: unknown }): boolean {
      return body.scope != null || body.metric_family != null || body.unit != null;
    }
  },
}));
jest.mock('@xormon/service/metrics/class/Storage', () => ({ Storage: {} }));
jest.mock('@xormon/service/metrics/Prediction', () => ({ Prediction: { isAnalyzerActive: async () => false } }));
jest.mock('@xormon/service/menu/MenuHandler', () => ({ MenuHandler: {} }));
jest.mock('@xormon/service/acl/ACLCheck', () => ({ ACLCheck: {} }));

import { ServerResponse } from 'http';
import { ClassSerializerInterceptor, HttpStatus, INestApplication } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AllExceptionsFilter } from '../../../exception/global.exception';
import { XormonException } from '../../../exception/xormon.exception';
import { ExporterService } from '@xormon/service/exporter/exporter.service';
import { AggregateScopePublicService } from './aggregate-scope.public.service';
import { ConfigurationPublicService } from './configuration.public.service';
import { ExporterPublicController } from './exporter.public.controller';
import { PublicItemResolver } from '../common/public-item.resolver';

const mockTimeseries = jest.fn();
const mockCapacity = jest.fn();
const mockFind = jest.fn();
const mockDisplayFor = jest.fn();

type Keys = { item_id?: string; hw_type?: string; subsystem?: string };
/** NG's UI page as the fake display reads it: none for an azure object, none for keys without a kind or platform. */
function pageOf(keys: Keys | null | undefined): string | null {
  return keys?.item_id && keys.hw_type && keys.subsystem && keys.hw_type !== 'azure'
    ? `/virtualization/${keys.hw_type}/${keys.subsystem}?item_id=${keys.item_id}`
    : null;
}

beforeEach(() => {
  mockFind.mockReset().mockResolvedValue([]);
  mockCapacity.mockReset();
  mockDisplayFor.mockReset().mockImplementation(async () => ({ displayOf: (keys: Keys) => ({ ui_path: pageOf(keys) }) }));
});

const ANSWER = {
  metadata: { total: 1, returned: 1, interval: 5, metric: ['cpu'], coverage: [{ platform: 'nutanix', key: 'cpu', items_count: 1 }] },
  items: [{ item_id: 'vm-b', label: 'vm-b', hw_type: 'nutanix', subsystem: 'vm', parent: null, contributed_key: 'cpu', unit: 'percent', unit_shortcut: '%', value: 30 }],
};
const SCOPE_BODY = { scope: { kind: 'vm', platforms: ['nutanix'] }, metric: ['cpu'], values: 'avg', start: 1_790_597_133_805, end: 1_790_683_533_805,
  metricFilter: { operator: 'gt', value: 25, statistic: 'avg' } };

describe('POST exporter/timeseries/aggregate answers once, with the global serializer on', () => {
  let app: INestApplication;
  let serialized: unknown[];
  const aggregate = jest.fn();

  beforeEach(async () => {
    aggregate.mockReset().mockImplementation(async () => JSON.parse(JSON.stringify(ANSWER)));
    mockTimeseries.mockReset().mockResolvedValue({ items: [{ item_id: 'vm-b', label: 'vm-b', hw_type: 'nutanix', subsystem: 'vm' }], metricsItems: {}, partialTable: { values: {}, headers: [] } });
    const moduleRef = await Test.createTestingModule({
      controllers: [ExporterPublicController],
      providers: [
        { provide: ExporterService, useValue: {} },
        { provide: ConfigurationPublicService, useValue: {} },
        { provide: AggregateScopePublicService, useValue: { aggregate } },
        { provide: PublicItemResolver, useValue: {} },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    const serializer = new ClassSerializerInterceptor(app.get(Reflector), { excludePrefixes: ['_'] });
    const original = serializer.serialize.bind(serializer);
    serialized = [];
    // what the serializer is handed; a sent Response is kept from its walk, which would never end well
    jest.spyOn(serializer, 'serialize').mockImplementation((response, options) => {
      serialized.push(response);
      return response instanceof ServerResponse ? response : original(response, options);
    });
    app.useGlobalInterceptors(serializer);
    app.useGlobalFilters(new AllExceptionsFilter(app.getHttpAdapter()));
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  const sentResponses = () => serialized.filter((one) => one instanceof ServerResponse);

  it('a scope body: 201 (Nest\'s answer to a POST, as before) with the data as the service made it, and no Response handed to the serializer', async () => {
    const response = await request(app.getHttpServer()).post('/api/public/v1/exporter/timeseries/aggregate').send(SCOPE_BODY);
    expect(response.status).toBe(HttpStatus.CREATED);
    expect(response.body).toEqual(ANSWER);
    expect(aggregate).toHaveBeenCalledTimes(1);
    expect(aggregate.mock.calls[0][0]).toEqual({ user_id: 1, group_ids: [5] });
    expect(sentResponses().length).toBe(0);
  });

  it('the distribution of the same set: 201 and no Response handed to the serializer', async () => {
    const { metricFilter: _filter, ...body } = SCOPE_BODY;
    const response = await request(app.getHttpServer()).post('/api/public/v1/exporter/timeseries/distribution').send({ ...body, bins: 2 });
    expect(response.status).toBe(HttpStatus.CREATED);
    expect(response.body.distribution.histograms).toHaveLength(1);
    expect(sentResponses().length).toBe(0);
  });

  it('counterexample: the legacy uuids body still answers through its own formatter', async () => {
    const response = await request(app.getHttpServer()).post('/api/public/v1/exporter/timeseries/aggregate')
      .send({ uuids: ['vm-b'], metric: ['cpu'], values: 'max', valuesInterval: 'lastDay' });
    expect(response.status).toBe(HttpStatus.CREATED);
    // each row ends with its object's page, read once for the answer
    expect(response.body).toEqual({ items: [{ item_id: 'vm-b', label: 'vm-b', hw_type: 'nutanix', subsystem: 'vm', ui_path: '/virtualization/nutanix/vm?item_id=vm-b' }] });
    expect(mockDisplayFor).toHaveBeenCalledTimes(1);
    expect(aggregate).not.toHaveBeenCalled();
    expect(sentResponses().length).toBe(0);
  });

  it.each([
    ['a body the door refuses', { ...SCOPE_BODY, values: undefined }, 'values'],
    ['a refusal of the service', SCOPE_BODY, 'metricFilter.statistic tests one window'],
  ])('%s is one 400 with its reason', async (_case, body, said) => {
    aggregate.mockRejectedValueOnce(new XormonException('metricFilter.statistic tests one window; it does not go with windows', HttpStatus.BAD_REQUEST));
    const response = await request(app.getHttpServer()).post('/api/public/v1/exporter/timeseries/aggregate').send(body);
    expect(response.status).toBe(HttpStatus.BAD_REQUEST);
    expect(JSON.stringify(response.body)).toContain(said);
    expect(sentResponses().length).toBe(0);
  });
});

describe('POST exporter/timeseries and exporter/capacity: each JSON row ends with its object\'s UI page', () => {
  let app: INestApplication;

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [ExporterPublicController],
      providers: [
        { provide: ExporterService, useValue: {} },
        { provide: ConfigurationPublicService, useValue: {} },
        { provide: AggregateScopePublicService, useValue: {} },
        { provide: PublicItemResolver, useValue: {} },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it('timeseries: a JSON row gets the page of its object; a CSV export reads no page', async () => {
    mockTimeseries.mockReset().mockResolvedValue({ items: [
      { item_id: 'vm-a', label: 'vm-a', hw_type: 'vmware', subsystem: 'vm' },
      { item_id: 'az-1', label: 'az-1', hw_type: 'azure', subsystem: 'vm' },
    ], metricsItems: {}, partialTable: { values: {}, headers: [] } });
    const body = { uuids: ['vm-a', 'az-1'], metric: ['cpu'], start: 1_790_597_133, end: 1_790_683_533 };

    const response = await request(app.getHttpServer()).post('/api/public/v1/exporter/timeseries').send(body);
    expect(response.status).toBe(HttpStatus.CREATED);
    expect(response.body.items.map((row: { item_id: string; ui_path: string | null }) => [row.item_id, row.ui_path])).toEqual([
      ['vm-a', '/virtualization/vmware/vm?item_id=vm-a'],
      // NG has no page for it: null, never a guess
      ['az-1', null],
    ]);
    expect(mockDisplayFor).toHaveBeenCalledTimes(1);

    mockDisplayFor.mockClear();
    const csv = await request(app.getHttpServer()).post('/api/public/v1/exporter/timeseries').send({ ...body, format: 'csv' });
    expect(csv.status).toBe(HttpStatus.CREATED);
    expect(mockDisplayFor).not.toHaveBeenCalled();
  });

  it('capacity: every row keeps its fields and gets the page of its object after them, also under analyzer_active', async () => {
    mockFind.mockResolvedValue([
      { item_id: 'pool-1', label: 'pool-1', hw_type: 'vmware', subsystem: 'datastore' },
      { item_id: 'az-1', label: 'az-1', hw_type: 'azure', subsystem: 'vm' },
    ]);
    mockCapacity.mockImplementation(async () => [
      { item_id: 'pool-1', label: 'pool-1', parent: 'vc-1', data: { capacity_used: 10 } },
      { item_id: 'az-1', label: 'az-1', parent: undefined, data: { capacity_used: 5 } },
    ]);

    const response = await request(app.getHttpServer()).post('/api/public/v1/exporter/capacity')
      .send({ uuids: ['pool-1', 'az-1'], format: 'json', include_analyzer_state: true });
    expect(response.status).toBe(HttpStatus.CREATED);
    expect(response.body).toEqual({ analyzer_active: false, items: [
      { item_id: 'pool-1', label: 'pool-1', parent: 'vc-1', data: { capacity_used: 10 }, ui_path: '/virtualization/vmware/datastore?item_id=pool-1' },
      { item_id: 'az-1', label: 'az-1', data: { capacity_used: 5 }, ui_path: null },
    ] });
    expect(Object.keys(response.body.items[0])).toEqual(['item_id', 'label', 'parent', 'data', 'ui_path']);
    expect(mockDisplayFor).toHaveBeenCalledTimes(1);
  });
});
