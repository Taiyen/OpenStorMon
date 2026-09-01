import { Task } from "../ts-modules/MicroServiceCore/tasks/Task";
import { DIDRAC } from "./DIDRAC";
import { test } from "../redfishapi/Tasks";

export class TestTask extends Task {

  constructor(data: any, client: any) {
    super(data, client);
  }

  public async execute(): Promise<void> {
    return await test(this, DIDRAC);
  }

}
