import { MigrationInterface, QueryRunner } from 'typeorm';

export class OtelExporter1785700000000 implements MigrationInterface {
  name = 'OtelExporter1785700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS public.otel_destinations (
        otel_destination_id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        label varchar NOT NULL DEFAULT 'unlabeled',
        platform text NOT NULL DEFAULT 'collector',
        endpoint varchar NOT NULL,
        api_token varchar,
        headers jsonb,
        enabled boolean NOT NULL DEFAULT true,
        interval_minutes integer NOT NULL DEFAULT 5,
        user_id integer,
        created timestamp with time zone NOT NULL DEFAULT now(),
        updated timestamp with time zone NOT NULL DEFAULT now(),
        CONSTRAINT fk_otel_destinations_user
          FOREIGN KEY (user_id)
          REFERENCES public.users (user_id)
          ON DELETE CASCADE
          ON UPDATE CASCADE
      );
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS public.otel_export_selections (
        otel_selection_id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        otel_destination_id uuid NOT NULL,
        class varchar NOT NULL,
        hw_type varchar,
        subsystem varchar NOT NULL,
        granularity text NOT NULL DEFAULT '5m',
        metrics text[] NOT NULL DEFAULT '{}',
        configuration text[],
        enabled boolean NOT NULL DEFAULT true,
        custom_group_id uuid,
        updated timestamp with time zone NOT NULL DEFAULT now(),
        CONSTRAINT fk_otel_selections_destination
          FOREIGN KEY (otel_destination_id)
          REFERENCES public.otel_destinations (otel_destination_id)
          ON DELETE CASCADE
          ON UPDATE CASCADE,
        CONSTRAINT fk_otel_selections_class
          FOREIGN KEY (class)
          REFERENCES public.classes (class)
          ON DELETE CASCADE
          ON UPDATE CASCADE,
        CONSTRAINT fk_otel_selections_hw_type
          FOREIGN KEY (hw_type)
          REFERENCES public.hw_types (hw_type)
          ON DELETE CASCADE
          ON UPDATE CASCADE,
        CONSTRAINT fk_otel_selections_custom_group
          FOREIGN KEY (custom_group_id)
          REFERENCES public.custom_groups (custom_group_id)
          ON DELETE CASCADE
          ON UPDATE CASCADE
      );
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_otel_selections_destination
        ON public.otel_export_selections (otel_destination_id);
    `);

    await queryRunner.query(`
      ALTER TABLE public.item_groups
        ADD COLUMN IF NOT EXISTS otel_selection_id uuid;
    `);

    await queryRunner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'fk_item_groups_otel_selection'
        ) THEN
          ALTER TABLE public.item_groups
            ADD CONSTRAINT fk_item_groups_otel_selection
            FOREIGN KEY (otel_selection_id)
            REFERENCES public.otel_export_selections (otel_selection_id)
            ON DELETE CASCADE
            ON UPDATE CASCADE;
        END IF;
      END $$;
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_item_groups_otel_selection
        ON public.item_groups (otel_selection_id);
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS public.otel_export_cursors (
        otel_destination_id uuid NOT NULL,
        table_name varchar NOT NULL,
        -- the collector whose share of the table this cursor tracks. Several
        -- devices of one technology write into the same table with very different
        -- latencies, so a single cursor per table lets a fast collector's newer
        -- buckets make a slow one's older buckets look complete, skipping its
        -- items for good. '' is the pre-source default so the key stays NOT NULL.
        hostcfg_id varchar NOT NULL DEFAULT '',
        mode text NOT NULL DEFAULT 'live',
        last_time timestamp with time zone,
        last_item_id varchar,
        last_success timestamp with time zone,
        last_error text,
        updated timestamp with time zone NOT NULL DEFAULT now(),
        CONSTRAINT pk_otel_export_cursors
          PRIMARY KEY (otel_destination_id, table_name, hostcfg_id, mode),
        CONSTRAINT fk_otel_cursors_destination
          FOREIGN KEY (otel_destination_id)
          REFERENCES public.otel_destinations (otel_destination_id)
          ON DELETE CASCADE
          ON UPDATE CASCADE
      );
    `);

    await queryRunner.query(`
      INSERT INTO audit_events (audit_event_id, label, text, category) VALUES
      (165, 'OTel destination add', 'User added OpenTelemetry destination', 'user'),
      (166, 'OTel destination edit', 'User edited OpenTelemetry destination', 'user'),
      (167, 'OTel destination delete', 'User deleted OpenTelemetry destination', 'user')
      ON CONFLICT (audit_event_id) DO NOTHING;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DELETE FROM audit_events
      WHERE audit_event_id IN (165, 166, 167);
    `);
    await queryRunner.query(`DROP TABLE IF EXISTS public.otel_export_cursors`);
    await queryRunner.query(`DROP INDEX IF EXISTS idx_item_groups_otel_selection`);
    await queryRunner.query(`
      ALTER TABLE public.item_groups
        DROP CONSTRAINT IF EXISTS fk_item_groups_otel_selection
    `);
    await queryRunner.query(`
      ALTER TABLE public.item_groups
        DROP COLUMN IF EXISTS otel_selection_id
    `);
    await queryRunner.query(`DROP INDEX IF EXISTS idx_otel_selections_destination`);
    await queryRunner.query(`DROP TABLE IF EXISTS public.otel_export_selections`);
    await queryRunner.query(`DROP TABLE IF EXISTS public.otel_destinations`);
  }
}
