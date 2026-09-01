import { MigrationInterface, QueryRunner } from "typeorm";

export class FixObjectItemUpdateAction1738157026645 implements MigrationInterface {
  name = 'FixObjectItemUpdateAction1738150526645'
  
  private constrains = [{
    key: 'item_id',
    table: 'acl',
    constrain: 'FK_cd77bd2c5c4c0cf0cda404f34a3'
  }, {
    key: 'agent_id',
    table: 'agent_mappings',
    constrain: 'FK_1faefedb3d3daabd3f9502347df'
  }, {
    key: 'item_id',
    table: 'agent_mappings',
    constrain: 'FK_87c7b5514ab301767bb016ed105'
  }, {
    key: 'parent',
    table: 'item_relations',
    constrain: 'FK_e469d55961845e794cc353079d8'
  }, {
    key: 'child',
    table: 'item_relations',
    constrain: 'FK_142c8dd549586c659ab97ab8c07'
  }, {
    key: 'item_id',
    table: 'health_status_mirror',
    constrain: 'health_status_mirror_consistency_group_id_foreign'
  }, {
    key: 'item_id',
    table: 'health_status_mirror',
    constrain: 'health_status_mirror_object_items_id_foreign'
  }, {
    key: 'item_id',
    table: 'storage_mappings',
    constrain: 'FK_7768b4bbec9346e646870c3ec26'
  }, {
    key: 'item_id',
    table: 'heatmap_tier_items',
    constrain: 'FK_fd5ba10bc9b6bc309131f303deb'
  }, {
    key: 'item_id',
    table: 'heatmaps',
    constrain: 'FK_d292809606a669761924c2ce98d'
  }, {
    key: 'item_id',
    table: 'hostcfg_relations',
    constrain: 'FK_5e5d081665f50db0e3f04650b2b'
  }, {
    key: 'item_id',
    table: 'item_properties',
    constrain: 'FK_3278f31c56fea0c4ae769f5167e'
  }, {
    key: 'item_id',
    table: 'item_group_items',
    constrain: 'FK_56486e5b1818faeec9671e092d5'
  }, {
    key: 'item_id',
    table: 'item_group_parents',
    constrain: 'FK_7c364ee183bed9e60195d583bb7'
  }, {
    key: 'item_id',
    table: 'storage_group_devices',
    constrain: 'FK_4fa919f65c214c50eb054ec3551'
  }, {
    key: 'item_id',
    table: 'alerting_launches',
    constrain: 'fk__alerting_launches__item_id'
  }, {
    key: 'item_id',
    table: 'alerting_history_items',
    constrain: 'FK_4958adf7bec1cf008d6db3d9d4e'
  }, {
    key: 'item_id',
    table: 'tag_value_items',
    constrain: 'FK_9e016c111562f36e79328fa38dd'
  }, {
    key: 'item_id',
    table: 'item_property_changes',
    constrain: 'FK_01b24ee67af22999968e768cf00'
  }, {
    key: 'item_id',
    table: 'tops',
    constrain: 'FK_9041a99ffd988ed50f7ad2fa528'
  }]

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const constrain of this.constrains) {
      await queryRunner.query(`ALTER TABLE "${constrain.table}" DROP CONSTRAINT "${constrain.constrain}"`);
      await queryRunner.query(`ALTER TABLE "${constrain.table}" ADD CONSTRAINT "${constrain.constrain}" FOREIGN KEY ("${constrain.key}") REFERENCES "object_items"("item_id") ON DELETE CASCADE ON UPDATE CASCADE`);
    }
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const constrain of this.constrains) {
      await queryRunner.query(`ALTER TABLE "${constrain.table}" DROP CONSTRAINT "${constrain.constrain}"`);
      await queryRunner.query(`ALTER TABLE "${constrain.table}" ADD CONSTRAINT "${constrain.constrain}" FOREIGN KEY ("${constrain.key}") REFERENCES "object_items"("item_id") ON DELETE CASCADE`);
    }
  }
  
}