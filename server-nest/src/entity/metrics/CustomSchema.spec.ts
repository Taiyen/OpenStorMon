import {
  createSchema,
  getSchemaOptions,
  defaultStorageDefinition,
  defaultSANDefinition,
  defaultTapeDefinition,
  defaultLANDefinition,
  defaultDatabaseDefinition,
  defaultServerSPDefinition,
  defaultBackupDefinition,
  classDefinedAutomaticMax,
} from './CustomSchema';

describe('CustomSchema', () => {

  describe('createSchema - basic column generation', () => {
    it('should auto-inject time and item_id columns', () => {
      const schema = createSchema({
        schema: 'metrics',
        name: 'metrics_test_basic',
        columns: { value: {} },
      });
      const columns = schema.options.columns as Record<string, any>;
      expect(columns.time).toBeDefined();
      expect(columns.time.primary).toBe(true);
      expect(columns.time.type).toBe('timestamp with time zone');
      expect(columns.item_id).toBeDefined();
      expect(columns.item_id.primary).toBe(true);
    });

    it('should default columns to float4 nullable', () => {
      const schema = createSchema({
        schema: 'metrics',
        name: 'metrics_test_defaults',
        columns: { io_rate: {}, data_rate: {} },
      });
      const columns = schema.options.columns as Record<string, any>;
      expect(columns.io_rate.type).toBe('float4');
      expect(columns.io_rate.nullable).toBe(true);
      expect(columns.data_rate.type).toBe('float4');
    });

    it('should preserve explicit column types', () => {
      const schema = createSchema({
        schema: 'metrics',
        name: 'metrics_test_types',
        columns: {
          cpu_idle: { type: 'int2' },
          job_name: { type: 'varchar', metricType: 'max' },
          count: { type: 'int4' },
        },
      });
      const columns = schema.options.columns as Record<string, any>;
      expect(columns.cpu_idle.type).toBe('int2');
      expect(columns.job_name.type).toBe('varchar');
      expect(columns.count.type).toBe('int4');
    });
  });

  describe('tmpColumns generation', () => {
    it('should generate tmp columns from avg range', () => {
      const schema = createSchema({
        schema: 'metrics',
        name: 'metrics_test_tmp_avg',
        columns: { value: {} },
        tmpColumns: { avg: [0, 3] },
      });
      const columns = schema.options.columns as Record<string, any>;
      expect(columns.tmp0).toBeDefined();
      expect(columns.tmp1).toBeDefined();
      expect(columns.tmp2).toBeDefined();
      expect(columns.tmp3).toBeDefined();
      expect(columns.tmp4).toBeUndefined();
    });

    it('should generate mixed-type tmp columns', () => {
      const schema = createSchema({
        schema: 'metrics',
        name: 'metrics_test_tmp_mixed',
        columns: {},
        tmpColumns: { sum: [0, 2], max: [3, 5] },
      });
      const columns = schema.options.columns as Record<string, any>;
      // All 6 tmp columns should exist
      for (let i = 0; i <= 5; i++) {
        expect(columns[`tmp${i}`]).toBeDefined();
        expect(columns[`tmp${i}`].type).toBe('float4');
      }
      expect(columns.tmp6).toBeUndefined();

      // Registry should have correct metricTypes
      const registry = getSchemaOptions('metrics_test_tmp_mixed');
      expect(registry).toBeDefined();
      expect(registry!.columns.tmp0.metricType).toBe('sum');
      expect(registry!.columns.tmp1.metricType).toBe('sum');
      expect(registry!.columns.tmp2.metricType).toBe('sum');
      expect(registry!.columns.tmp3.metricType).toBe('max');
      expect(registry!.columns.tmp4.metricType).toBe('max');
      expect(registry!.columns.tmp5.metricType).toBe('max');
    });

    it('should not set metricType for avg tmp columns', () => {
      const registry = getSchemaOptions('metrics_test_tmp_avg');
      expect(registry).toBeDefined();
      // avg tmp columns should not have metricType set
      expect(registry!.columns.tmp0?.metricType).toBeUndefined();
    });
  });

  describe('classDefinedAutomaticMax', () => {
    it('should auto-inject automaticMax for storage device columns', () => {
      createSchema({
        schema: 'metrics',
        name: 'metrics_teststorage_device',
        override: { class: 'storage' },
        columns: {
          data_rate: {},
          read: {},
          write: {},
          capacity: {},
        },
      });
      const registry = getSchemaOptions('metrics_teststorage_device');
      expect(registry).toBeDefined();
      expect(registry!.columns.data_rate?.automaticMax).toBe(true);
      expect(registry!.columns.read?.automaticMax).toBe(true);
      expect(registry!.columns.write?.automaticMax).toBe(true);
      // capacity is not in classDefinedAutomaticMax for device
      expect(registry!.columns.capacity).toBeUndefined();
    });

    it('should auto-inject automaticMax for san device columns', () => {
      createSchema({
        schema: 'metrics',
        name: 'metrics_testsan_device',
        override: { class: 'san' },
        columns: { data_in: {}, data_out: {}, cpu_system: {} },
      });
      const registry = getSchemaOptions('metrics_testsan_device');
      expect(registry!.columns.data_in?.automaticMax).toBe(true);
      expect(registry!.columns.data_out?.automaticMax).toBe(true);
      expect(registry!.columns.cpu_system?.automaticMax).toBe(true);
    });

    it('should auto-inject automaticMax for tape drive columns', () => {
      createSchema({
        schema: 'metrics',
        name: 'metrics_testtape_drive',
        override: { class: 'tape' },
        columns: { mounts: {}, cleans: {}, read: {}, write: {} },
      });
      const registry = getSchemaOptions('metrics_testtape_drive');
      expect(registry!.columns.mounts?.automaticMax).toBe(true);
      expect(registry!.columns.cleans?.automaticMax).toBe(true);
      expect(registry!.columns.read?.automaticMax).toBe(true);
      expect(registry!.columns.write?.automaticMax).toBe(true);
    });

    it('should not inject automaticMax when subsystem does not match', () => {
      createSchema({
        schema: 'metrics',
        name: 'metrics_teststorage_tier',
        override: { class: 'storage' },
        columns: { data_rate: {}, capacity: {} },
      });
      const registry = getSchemaOptions('metrics_teststorage_tier');
      // tier is not in classDefinedAutomaticMax, so nothing should be registered
      // (unless columns have explicit metricType or automaticMax)
      expect(registry!.columns.data_rate?.automaticMax).toBeUndefined();
    });
  });

  describe('schemaRegistry', () => {
    it('should return undefined for unknown entities', () => {
      expect(getSchemaOptions('metrics_nonexistent_table')).toBeUndefined();
    });

    it('should register override definitions', () => {
      createSchema({
        schema: 'metrics',
        name: 'metrics_test_override',
        override: { minInterval: 5, withoutMinValues: true },
        columns: { value: {} },
      });
      const registry = getSchemaOptions('metrics_test_override');
      expect(registry).toBeDefined();
      expect(registry!.override?.minInterval).toBe(5);
      expect(registry!.override?.withoutMinValues).toBe(true);
    });
  });

  describe('default definitions', () => {
    it('should have correct minInterval for all definitions', () => {
      expect(defaultStorageDefinition.minInterval).toBe(5);
      expect(defaultSANDefinition.minInterval).toBe(5);
      expect(defaultTapeDefinition.minInterval).toBe(5);
      expect(defaultLANDefinition.minInterval).toBe(5);
      expect(defaultDatabaseDefinition.minInterval).toBe(5);
      expect(defaultServerSPDefinition.minInterval).toBe(5);
      expect(defaultBackupDefinition.minInterval).toBe(5);
    });

    it('should have correct class for storage/san/tape', () => {
      expect(defaultStorageDefinition.class).toBe('storage');
      expect(defaultSANDefinition.class).toBe('san');
      expect(defaultTapeDefinition.class).toBe('tape');
    });

    it('should not have class for lan/database/serversp/backup', () => {
      expect(defaultLANDefinition.class).toBeUndefined();
      expect(defaultDatabaseDefinition.class).toBeUndefined();
      expect(defaultServerSPDefinition.class).toBeUndefined();
      expect(defaultBackupDefinition.class).toBeUndefined();
    });
  });

  describe('classDefinedAutomaticMax contains resp_t (not respt_t)', () => {
    it('should have resp_t in storage device columns', () => {
      expect(classDefinedAutomaticMax.storage.device).toContain('resp_t');
      expect(classDefinedAutomaticMax.storage.device).not.toContain('respt_t');
    });

    it('should have resp_t in storage pool columns', () => {
      expect(classDefinedAutomaticMax.storage.pool).toContain('resp_t');
      expect(classDefinedAutomaticMax.storage.pool).not.toContain('respt_t');
    });
  });

  describe('real entity snapshot verification', () => {
    it('3parDevice: should have correct column count and registry', () => {
      // Import triggers createSchema which populates registry
      require('./3par/3parDevice.entity');
      const registry = getSchemaOptions('metrics_3par_device');
      expect(registry).toBeDefined();
      expect(registry!.override?.class).toBe('storage');
      expect(registry!.override?.minInterval).toBe(5);
      // 9 columns with automaticMax
      const autoMaxCols = Object.entries(registry!.columns)
        .filter(([_, v]) => v.automaticMax);
      expect(autoMaxCols.length).toBeGreaterThanOrEqual(9);
      // resp_t should have automaticMax
      expect(registry!.columns.resp_t?.automaticMax).toBe(true);
      expect(registry!.columns.io_rate?.automaticMax).toBe(true);
    });

    it('ds8kDevice: should have withoutMinValues and storage class', () => {
      require('./ds8k/ds8kDevice.entity');
      const registry = getSchemaOptions('metrics_ds8k_device');
      expect(registry).toBeDefined();
      expect(registry!.override?.withoutMinValues).toBe(true);
      expect(registry!.override?.class).toBe('storage');
      expect(registry!.override?.minInterval).toBe(5);
      expect(registry!.columns.resp_t?.automaticMax).toBe(true);
    });

    it('vmwareVm1: should have mixed metricType tmp columns', () => {
      require('./vmware/vmwareVm1.entity');
      const registry = getSchemaOptions('metrics_vmware_vm_1');
      expect(registry).toBeDefined();
      // cpu_costop_sec should be sum
      expect(registry!.columns.cpu_costop_sec?.metricType).toBe('sum');
      // tmp0-2 should be sum, tmp3-6 should be max
      expect(registry!.columns.tmp0?.metricType).toBe('sum');
      expect(registry!.columns.tmp2?.metricType).toBe('sum');
      expect(registry!.columns.tmp3?.metricType).toBe('max');
      expect(registry!.columns.tmp6?.metricType).toBe('max');
    });

    it('commvaultJobTimeline: should have varchar job_name with max metricType', () => {
      require('./commvault/commvaultJobTimeline.entity');
      const registry = getSchemaOptions('metrics_commvault_jobtimeline');
      expect(registry).toBeDefined();
      expect(registry!.columns.job_name?.metricType).toBe('max');
    });

    it('linuxServer1: should have mixed tmp column types', () => {
      require('./linux/linuxServer1.entity');
      const registry = getSchemaOptions('metrics_linux_server_1');
      expect(registry).toBeDefined();
      // tmp13-15 avg (no metricType)
      expect(registry!.columns.tmp13?.metricType).toBeUndefined();
      expect(registry!.columns.tmp15?.metricType).toBeUndefined();
      // tmp16-17 sum
      expect(registry!.columns.tmp16?.metricType).toBe('sum');
      expect(registry!.columns.tmp17?.metricType).toBe('sum');
      // tmp18-19 max
      expect(registry!.columns.tmp18?.metricType).toBe('max');
      expect(registry!.columns.tmp19?.metricType).toBe('max');
    });
  });
});
