import { MigrationInterface, QueryRunner } from "typeorm";

export class AuditLogs1761048478606 implements MigrationInterface {
  name = 'AuditLogs1761048478606'

  public async up(queryRunner: QueryRunner): Promise<void> {

    await queryRunner.query(`
      ALTER TABLE audit_events
      ADD COLUMN category VARCHAR(20)
    `);

    await queryRunner.query(`
      UPDATE audit_events
      SET category = 'system'
    `);

    await queryRunner.query(`
      INSERT INTO audit_events (audit_event_id, label, text, category) VALUES
      (23, 'Certificate add', 'User added SSL certificate', 'system'),
      (24, 'Ldap add', 'User added LDAP configuration', 'system'),
      (25, 'Ldap edit', 'User edited LDAP configuration', 'system'),
      (26, 'Ldap delete', 'User deleted LDAP configuration', 'system'),
      (27, 'Ldap certificate add', 'User uploaded LDAP certificate', 'system'),
      (28, 'Ldap certificate delete', 'User deleted LDAP certificate', 'system'),
      (100, 'Custom Group add', 'User added custom group', 'user'),
      (101, 'Custom Group edit', 'User edited custom group', 'user'),
      (102, 'Custom Group delete', 'User deleted custom group', 'user'),
      (103, 'Grouping add', 'User added grouping', 'user'),
      (104, 'Grouping edit', 'User edited grouping', 'user'),
      (105, 'Grouping delete', 'User deleted grouping', 'user'),
      (106, 'Dashboard add', 'User added dashboard', 'user'),
      (107, 'Dashboard edit', 'User edited dashboard', 'user'),
      (108, 'Dashboard delete', 'User deleted dashboard', 'user'),
      (109, 'Report add', 'User added report', 'user'),
      (110, 'Report edit', 'User edited report', 'user'),
      (111, 'Report delete', 'User deleted report', 'user'),
      (112, 'Export add', 'User added export', 'user'),
      (113, 'Export edit', 'User edited export', 'user'),
      (114, 'Export delete', 'User deleted export', 'user'),
      (115, 'Alert add', 'User added alert', 'user'),
      (116, 'Alert edit', 'User edited alert', 'user'),
      (117, 'Alert delete', 'User deleted alert', 'user'),
      (118, 'Heatmap tier add', 'User added heatmap tier', 'user'),
      (119, 'Heatmap tier edit', 'User edited heatmap tier', 'user'),
      (120, 'Heatmap tier delete', 'User deleted heatmap tier', 'user'),
      (121, 'Alias add', 'User added alias', 'user'),
      (122, 'Alias edit', 'User edited alias', 'user'),
      (123, 'Alias delete', 'User deleted alias', 'user'),
      (124, 'Tag add', 'User added tag', 'user'),
      (125, 'Tag edit', 'User edited tag', 'user'),
      (126, 'Tag delete', 'User deleted tag', 'user'),
      (127, 'Mail Group add', 'User added mail group', 'user'),
      (128, 'Mail Group edit', 'User edited mail group', 'user'),
      (129, 'Mail Group delete', 'User deleted mail group', 'user'),
      (130, 'Hw event add', 'User added hw event', 'user'),
      (131, 'Hw event edit', 'User edited hw event', 'user'),
      (132, 'Hw event delete', 'User deleted hw event', 'user'),
      (133, 'Dashboard group add', 'User added dashboard group', 'user'),
      (134, 'Dashboard group edit', 'User edited dashboard group', 'user'),
      (135, 'Dashboard group delete', 'User deleted dashboard group', 'user'),
      (136, 'Dashboard folder add', 'User added dashboard folder', 'user'),
      (137, 'Dashboard folder edit', 'User edited dashboard folder', 'user'),
      (138, 'Dashboard folder delete', 'User deleted dashboard folder', 'user'),
      (139, 'Ping alert group add', 'User added ping alert group', 'user'),
      (140, 'Ping alert group edit', 'User edited ping alert group', 'user'),
      (141, 'Ping alert group delete', 'User deleted ping alert group', 'user'),
      (142, 'CFG tracker filter add', 'User added CFG tracker filter', 'user'),
      (143, 'CFG tracker filter edit', 'User edited CFG tracker filter', 'user'),
      (144, 'CFG tracker filter  delete', 'User deleted CFG tracker filter', 'user'),
      (145, 'ACL settings edit', 'User edited ACL settings in group', 'system'),
      (146, 'Tag category add', 'User added tag category', 'user'),
      (147, 'Tag category edit', 'User edited tag category', 'user'),
      (148, 'Tag category delete', 'User deleted tag category', 'user'),
      (149, 'Tag under category add', 'User added tag under category', 'user'),
      (150, 'Tag under category edit', 'User edited tag under category', 'user'),
      (151, 'Tag under category delete', 'User deleted tag under category', 'user'),
      (152, 'SSO role add', 'User added SSO role to group', 'system'),
      (153, 'SSO role delete', 'User deleted SSO role from group', 'system'),
      (154, 'Heatmap configuration edit', 'User edited heatmap configuration', 'user'),
      (155, 'Graph to dashboard add', 'User added graph to dashboard', 'user'),
      (156, 'Graph to dashboard delete', 'User deleted graph from dashboard', 'user'),
      (157, 'Graph to dashboard edit', 'User edited graph in dashboard', 'user');
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DELETE FROM audit_events
      WHERE audit_event_id BETWEEN 100 AND 157
    `);

    await queryRunner.query(`
      DELETE FROM audit_events
      WHERE audit_event_id BETWEEN 23 AND 28
    `);

    await queryRunner.query(`
      ALTER TABLE audit_events
      DROP COLUMN category
    `);
  }
}