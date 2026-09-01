import { HealthStatusMirrorRel } from "@xormon/entity/healthStatusMirrorRel.entity";
import { EntitySubscriberInterface, EventSubscriber, InsertEvent, UpdateEvent } from "typeorm";
import { TaskTypes } from "@dto/constants/taskQueue.constants";
import { PM2 } from "@xormon/service/configuration/PM2";

@EventSubscriber()
export class HealthStatusMirrorRelSubscriber implements EntitySubscriberInterface<HealthStatusMirrorRel> {
  constructor() { }

  listenTo() {
    return HealthStatusMirrorRel;
  }

  async afterInsert(event: InsertEvent<HealthStatusMirrorRel>) {
    const entity: HealthStatusMirrorRel = event.entity as HealthStatusMirrorRel;
    if (entity.state_before !== entity.severity) {
      PM2.sendMessage('tasks-server', {
        action: "insert-task",
        taskType: TaskTypes.HEALT_STATUS_MIRROR,
        taskPayload: {
          ...entity,
          stateBefore: entity.state_before,
          stateAfter: entity.severity
        },
        number_of_items: 1
      });
    }
  }

  async afterUpdate(event: UpdateEvent<HealthStatusMirrorRel>) {
    const entity: HealthStatusMirrorRel = event.entity as HealthStatusMirrorRel;
    const databaseEntity: HealthStatusMirrorRel = event.databaseEntity;
    if (entity.severity !== databaseEntity.severity) {
      PM2.sendMessage('tasks-server', {
        action: "insert-task",
        taskType: TaskTypes.HEALT_STATUS_MIRROR,
        taskPayload: {
          ...entity,
          stateBefore: databaseEntity.severity,
          stateAfter: entity.severity
        },
        number_of_items: 1
      });
    }
  }
}