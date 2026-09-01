import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class SQLServerLocks1725860600000 implements MigrationInterface {
  name = 'SQLServerLocks1725860600000'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_sqlserver_sqlsfolder', 'tmp0', 'LocksWaitssec', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_sqlserver_sqlsfolder', 'tmp1', 'LocksRequestssec', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_sqlserver_sqlsfolder', 'tmp2', 'LockTimeoutssec', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_sqlserver_sqlsfolder', 'tmp3', 'NumberofDeadlockssec', queryRunner);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_sqlserver_sqlsfolder', 'LocksWaitssec', 'tmp0', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_sqlserver_sqlsfolder', 'LocksRequestssec', 'tmp1', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_sqlserver_sqlsfolder', 'LockTimeoutssec', 'tmp2', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_sqlserver_sqlsfolder', 'NumberofDeadlockssec', 'tmp3', queryRunner);
  }
  
}