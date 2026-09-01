import { MigrationInterface, QueryRunner } from "typeorm";

export class managementTreeChange1739437931191 implements MigrationInterface {
  name = 'managementTreeChange1739437931191'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    // remove as400, linux, solaris and windows from management
    const removeServers = `
      DELETE FROM public.admin_groups 
      WHERE type = 'hwtype' AND value IN ('as400', 'linux', 'solaris', 'windows')
    `;
    await queryRunner.query(removeServers);

    // find granular backup management 
    const backupGroups = `
      SELECT "groupGroupId" FROM public.admin_groups 
      WHERE type = 'hwtype' AND value IN ('ibmtsm', 'netbackup')
    `;
    const groups = await queryRunner.query(backupGroups);
    const grps = new Set(groups.map(g => g.groupGroupId));

    for (const group of grps) {
      // grant backup management
      const grantBackupManagement = `
        INSERT INTO public.admin_groups (type, "groupGroupId", value) 
        VALUES ('class', ${group}, 'backup')
      `;
      await queryRunner.query(grantBackupManagement);

      // grant backup ACL
      const grantBackupACL = `
        INSERT INTO public.acl (type, "groupGroupId", "_class") 
        VALUES ('class', ${group}, 'backup')
      `;
      await queryRunner.query(grantBackupACL);
    }

    // delete granular backup management
    const deleteBackupOld = `
      DELETE FROM public.admin_groups
      WHERE type = 'hwtype' AND value IN ('ibmtsm', 'netbackup')
    `;
    await queryRunner.query(deleteBackupOld);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    // NOTE pre-migration state cannot be restored
  }
  
}