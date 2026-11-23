import { Task } from "../ts-modules/MicroServiceCore/tasks/Task";
import { Supermicro } from "./Supermicro";
import { test } from "../redfishapi/Tasks";

export class TestTask extends Task {

  constructor(data: any, client: any) {
    super(data, client);
  }

  public async execute(): Promise<void> {
    return await test(this, Supermicro);
  }

}
