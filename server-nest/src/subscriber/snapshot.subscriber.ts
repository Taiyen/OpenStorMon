import { EntitySubscriberInterface, EventSubscriber, InsertEvent, UpdateEvent } from "typeorm";
import { TaskTypes } from "@dto/constants/taskQueue.constants";
import { PM2 } from "@xormon/service/configuration/PM2";
import { SnapshotEntity } from "../entity/snapshot.entity";

@EventSubscriber()
export class HealthStatusSnapshotSubscriber implements EntitySubscriberInterface<SnapshotEntity> {
  constructor() { }

  listenTo() {
    return SnapshotEntity;
  }

  async afterInsert(event: InsertEvent<SnapshotEntity>) {
    const entity: SnapshotEntity = event.entity as SnapshotEntity;
    if (entity.state_before !== entity.severity) {
      PM2.sendMessage('tasks-server', {
        action: "insert-task",
        taskType: TaskTypes.HEALTH_STATUS_SNAPSHOT,
        taskPayload: {
          ...entity,
          stateBefore: entity.state_before,
          stateAfter: entity.severity
        },
        number_of_items: 1
      });
    }
  }

  async afterUpdate(event: UpdateEvent<SnapshotEntity>) {
    const entity: SnapshotEntity = event.entity as SnapshotEntity;
    const databaseEntity: SnapshotEntity = event.databaseEntity;
    if (entity.severity !== databaseEntity.severity) {
      PM2.sendMessage('tasks-server', {
        action: "insert-task",
        taskType: TaskTypes.HEALTH_STATUS_SNAPSHOT,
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