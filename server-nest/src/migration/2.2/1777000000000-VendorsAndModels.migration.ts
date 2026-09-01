import { MigrationInterface, QueryRunner } from "typeorm";
import { VENDOR_SEEDS, MODEL_SEEDS } from '../../service/vendor/vendors.seed';

export class VendorsAndModels1777000000000 implements MigrationInterface {
  name = 'VendorsAndModels1777000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {

    await queryRunner.query(`
      CREATE TABLE vendors (
        vendor_key VARCHAR NOT NULL,
        label      VARCHAR NOT NULL,
        CONSTRAINT PK_vendors PRIMARY KEY (vendor_key)
      );
    `);

    await queryRunner.query(`
      CREATE TABLE vendor_models (
        model_key  VARCHAR NOT NULL,
        vendor_key VARCHAR NOT NULL,
        class      VARCHAR NOT NULL,
        label      VARCHAR NOT NULL,
        help_url   VARCHAR NULL,
        hw_type    VARCHAR NULL,
        CONSTRAINT PK_vendor_models PRIMARY KEY (model_key, vendor_key),
        CONSTRAINT FK_vendor_models_vendor  FOREIGN KEY (vendor_key) REFERENCES vendors(vendor_key) ON DELETE CASCADE,
        CONSTRAINT FK_vendor_models_hw_type FOREIGN KEY (hw_type) REFERENCES hw_types(hw_type) ON DELETE SET NULL
      );
    `);

    // -------------------------------------------------------------------------
    // Vendors + models from seed file
    // -------------------------------------------------------------------------
    for (const v of VENDOR_SEEDS) {
      await queryRunner.query(
        `INSERT INTO vendors (vendor_key, label) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
        [v.vendor_key, v.label]
      );
    }

    for (const m of MODEL_SEEDS) {
      await queryRunner.query(
        `INSERT INTO vendor_models (model_key, vendor_key, class, label, help_url, hw_type)
         VALUES ($1, $2, $3, $4, $5, (SELECT hw_type FROM hw_types WHERE hw_type = $6 LIMIT 1))
         ON CONFLICT DO NOTHING`,
        [m.model_key, m.vendor_key, m.class, m.label, m.help_url ?? null, m.hw_type ?? null]
      );
    }

    // -------------------------------------------------------------------------
    // Add columns to hostcfg
    // -------------------------------------------------------------------------
    await queryRunner.query(`
      ALTER TABLE hostcfg
      ADD COLUMN IF NOT EXISTS vendor_key VARCHAR NULL,
      ADD COLUMN IF NOT EXISTS model_key  VARCHAR NULL
    `);

    await queryRunner.query(`
      ALTER TABLE hostcfg
      ADD CONSTRAINT FK_hostcfg_vendor_model
      FOREIGN KEY (vendor_key, model_key) REFERENCES vendor_models(vendor_key, model_key) ON DELETE SET NULL
    `);

    // -------------------------------------------------------------------------
    // Backfill 1: via data.device (format: "VENDOR_KEY__MODEL_KEY")
    // Only set if the vendor_key + model_key combination exists in vendor_models
    // (guards against stale device keys like old VERITAS__NET_BACKUP)
    // -------------------------------------------------------------------------
    await queryRunner.query(`
      UPDATE hostcfg
      SET vendor_key = split_part(data->>'device', '__', 1),
          model_key  = split_part(data->>'device', '__', 2)
      WHERE data->>'device' IS NOT NULL
        AND data->>'device' LIKE '%__%'
        AND EXISTS (
          SELECT 1 FROM vendor_models vm
          WHERE vm.vendor_key = split_part(data->>'device', '__', 1)
            AND vm.model_key  = split_part(data->>'device', '__', 2)
        )
    `);

    // -------------------------------------------------------------------------
    // Backfill 2: via hw_type (unambiguous mapping — 1 vendor_model per hw_type)
    // -------------------------------------------------------------------------
    await queryRunner.query(`
      UPDATE hostcfg h
      SET vendor_key = vm.vendor_key,
          model_key  = vm.model_key
      FROM vendor_models vm
      WHERE h.hw_type = vm.hw_type
        AND h.vendor_key IS NULL
        AND (SELECT COUNT(*) FROM vendor_models vm2 WHERE vm2.hw_type = h.hw_type) = 1
    `);

    // -------------------------------------------------------------------------
    // Backfill 3: remap old CISCO_LAN__* device keys (vendor CISCO_LAN was removed)
    // hardcoded backfill cause mismatch of vendor/model key in hostcfg.data
    // -------------------------------------------------------------------------
    await queryRunner.query(`
      UPDATE hostcfg SET vendor_key = 'CISCO',  model_key = 'CISCO_LAN'   WHERE vendor_key IS NULL AND data->>'device' = 'CISCO_LAN__CISCO';
      UPDATE hostcfg SET vendor_key = 'HPE',    model_key = 'CISCO_ARUBA'  WHERE vendor_key IS NULL AND data->>'device' = 'CISCO_LAN__CISCO_ARUBA';
      UPDATE hostcfg SET vendor_key = 'HUAWEI', model_key = 'CISCO_HUAWEI' WHERE vendor_key IS NULL AND data->>'device' = 'CISCO_LAN__CISCO_HUAWEI';
      UPDATE hostcfg SET vendor_key = 'OTHER',  model_key = 'CISCO_COMPAT' WHERE vendor_key IS NULL AND data->>'device' = 'CISCO_LAN__CISCO_COMPAT';
    `);

  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE hostcfg DROP CONSTRAINT IF EXISTS FK_hostcfg_vendor_model, DROP COLUMN IF EXISTS vendor_key, DROP COLUMN IF EXISTS model_key;`);
    await queryRunner.query(`DROP TABLE IF EXISTS vendor_models;`);
    await queryRunner.query(`DROP TABLE IF EXISTS vendors;`);
  }

}
