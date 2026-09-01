import { MigrationInterface, QueryRunner } from "typeorm";

export class aclValToFK1724224881424 implements MigrationInterface {
  name = 'aclValToFK1724224881424'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    // get values
    const getValues = `SELECT * FROM public.acl`;
    const values = await queryRunner.query(getValues);

    // convert values
    const trans = {
      class: (row) => ({
        _class: row.value0,
      }),
      hwtype: (row) => ({
        hw_type: row.value0,
      }),
      subsys: (row) => ({
        hw_type: row.value0,
        subsystem: row.value1,
        item_id: row.value2,
      }),
      id: (row) => ({
        hw_type: row.value0,
        item_id: row.value1,
      }),
    };
    const newvals = [];
    for (const row of values) {
      newvals.push({
        rule_id: row.rule_id,
        // groupGroupId: row.groupGroupId,
        // type: row.type,
        ...trans[row.type](row),
      });
    }

    // add columns
    const addColumns = `
      ALTER TABLE public.acl
      ADD COLUMN "_class" VARCHAR NULL,
      ADD COLUMN hw_type VARCHAR NULL,
      ADD COLUMN subsystem VARCHAR NULL,
      ADD COLUMN item_id VARCHAR NULL,
      ADD CONSTRAINT "FK_0710305926551b5c9a56c8e314f" FOREIGN KEY ("_class") REFERENCES public.classes("class"),
      ADD CONSTRAINT "FK_36f8d8b36029720980467421142" FOREIGN KEY (hw_type,subsystem) REFERENCES public.subsystems(hw_type,subsystem),
      ADD CONSTRAINT "FK_cd77bd2c5c4c0cf0cda404f34a3" FOREIGN KEY (item_id) REFERENCES public.object_items(item_id),
      ADD CONSTRAINT "FK_ff11f097076f20978bcbfe795c7" FOREIGN KEY (hw_type) REFERENCES public.hw_types(hw_type)
    `;
    await queryRunner.query(addColumns);

    // update data
    for (const val of newvals) {
      // check if rule is dead
      if (val.item_id) {
        const findItem = `
          SELECT item_id
          FROM public.object_items
          WHERE item_id = '${val.item_id}'
        `;
        const items = await queryRunner.query(findItem);
        if (items.length === 0) {
          const deleteRule = `
            DELETE FROM public.acl
            WHERE rule_id = '${val.rule_id}'
          `;
          await queryRunner.query(deleteRule);
          continue;
        }
      }
      const diff = {};
      for (const key in val) {
        if (key === "rule_id" || val[key] === null || val[key] === undefined) {
          continue;
        }
        diff[key] = val[key];
      }
      const setstrs = [];
      for (const key in diff) {
        setstrs.push(`${key} = '${diff[key]}'`);
      }
      const setstr = setstrs.join(", ");
      const update = `
        UPDATE public.acl
        SET ${setstr}
        WHERE rule_id = '${val.rule_id}'
      `;
      await queryRunner.query(update);
    }

    // remove columns
    const removeColumns = `
      ALTER TABLE public.acl
      DROP COLUMN value0,
      DROP COLUMN value1,
      DROP COLUMN value2
    `;
    await queryRunner.query(removeColumns);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    // get data
    const getValues = `SELECT * FROM public.acl`;
    const values = await queryRunner.query(getValues);

    // convert values
    const trans = {
      class: (row) => ({
        value0: row._class,
      }),
      hwtype: (row) => ({
        value0: row.hw_type
      }),
      subsys: (row) => ({
        value0: row.hw_type,
        value1: row.subsystem,
        value2: row.item_id,
      }),
      id: (row) => ({
        value0: row.hw_type,
        value1: row.item_id,
      }),
    };
    const newvals = [];
    for (const row of values) {
      newvals.push({
        rule_id: row.rule_id,
        // groupGroupId: row.groupGroupId,
        // type: row.type,
        ...trans[row.type](row),
      });
    }

    // add columns
    const addColumns = `
      ALTER TABLE public.acl
      ADD COLUMN value0 VARCHAR NULL,
      ADD COLUMN value1 VARCHAR NULL,
      ADD COLUMN value2 VARCHAR NULL
    `;
    await queryRunner.query(addColumns);

    // update data
    for (const val of newvals) {
      const diff = {};
      for (const key in val) {
        if (key === "rule_id" || val[key] === null || val[key] === undefined) {
          continue;
        }
        diff[key] = val[key];
      }
      const setstrs = [];
      for (const key in diff) {
        setstrs.push(`${key} = '${diff[key]}'`);
      }
      const setstr = setstrs.join(", ");
      const update = `
        UPDATE public.acl
        SET ${setstr}
        WHERE rule_id = '${val.rule_id}'
      `;
      await queryRunner.query(update);
    }

    // remove columns
    const removeColumns = `
      ALTER TABLE public.acl
      DROP CONSTRAINT "FK_0710305926551b5c9a56c8e314f",
      DROP CONSTRAINT "FK_36f8d8b36029720980467421142",
      DROP CONSTRAINT "FK_cd77bd2c5c4c0cf0cda404f34a3",
      DROP CONSTRAINT "FK_ff11f097076f20978bcbfe795c7",
      DROP COLUMN "_class",
      DROP COLUMN hw_type,
      DROP COLUMN subsystem,
      DROP COLUMN item_id
    `;
    await queryRunner.query(removeColumns);
  }
  
}