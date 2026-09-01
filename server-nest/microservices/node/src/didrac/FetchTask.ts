import { Task } from "../ts-modules/MicroServiceCore/tasks/Task";
import { DIDRAC } from "./DIDRAC";
import { fetch } from "../redfishapi/Tasks";

export class FetchTask extends Task {

  constructor(data: any, client: any) {
    super(data, client);
  }

  public async execute(): Promise<void> {
    return await fetch(this, DIDRAC);
  }
}