import { Task } from "../ts-modules/MicroServiceCore/tasks/Task";
import { DELLOME } from "./DELLOME";
import { fetch } from "../redfishapi/Tasks";

export class FetchTask extends Task {

  constructor(data: any, client: any) {
    super(data, client);
  }

  public async execute(): Promise<void> {
    return await fetch(this, DELLOME, ["arch", "perf", "hs", "hsData"]);
  }

}
