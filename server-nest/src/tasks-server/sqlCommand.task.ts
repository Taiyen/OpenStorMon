import { SqlCommandsPayload } from "@dto/sqlCommands.dto";
import { Injectable } from "@nestjs/common";
import { getDataSource } from "@xormon/config/dataSource";

@Injectable()
export class SqlCommandsTask {
  constructor(
  ) { }

  //@Cron(CronExpression.EVERY_DAY_AT_MIDNIGHT)
  //@Cron(CronExpression.EVERY_MINUTE)
  async runCommands(payload: SqlCommandsPayload): Promise<void> {

    if (!payload) {
      console.warn("[SqlCommandsTask] No payload provided to run SQL commands.");
      return;
    }
    let success = true;
    const { sqlCommands, useTransaction } = payload;
    if (!sqlCommands || !Array.isArray(sqlCommands) || sqlCommands.length === 0) {
      console.warn("No SQL commands provided to execute.");
      return;
    } else {
      console.log("[SqlCommandsTask] Executing SQL commands");
    }

    const queryRunner = getDataSource().createQueryRunner();
    //start transaction

    if (useTransaction) {
      await queryRunner.connect();
      await queryRunner.startTransaction();

      try {
        for (const command of sqlCommands) {
          console.log("Executing SQL command in transaction mode:", command);
          await queryRunner.query(command);
          console.log("SQL command executed successfully.");
        }
        await queryRunner.commitTransaction();
      } catch (error) {
        console.error("Error executing SQL commands:", error);
        await queryRunner.rollbackTransaction();
        success = false;
      } finally {
        await queryRunner.release();
      }
    } else {
      try {
        const ds = await getDataSource();
        for (const command of sqlCommands) {
          console.log("Executing SQL command:", command);
          await ds.query(command);
          console.log("SQL command executed successfully.");
        }
      } catch (error) {
        console.error("Error executing SQL commands:", error);
        return;
      }
    }
    if (!success) {
      console.error("[SqlCommandsTask] Failed to execute SQL commands.");
      return;
    }
    console.log("[SqlCommandsTask] SQL commands executed successfully");
  }
}
