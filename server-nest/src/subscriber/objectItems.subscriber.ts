import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { EntitySubscriberInterface, EventSubscriber, InsertEvent } from 'typeorm';

@EventSubscriber()
export class ObjectItemsSubscriber implements EntitySubscriberInterface<ObjectItem> {

  constructor(){}

  /**
   * Indicates that this subscriber only listen to Post events.
   */
  listenTo() {
    return ObjectItem;
  }

  /**
     * Called after entity is loaded.
   */
  afterLoad(entity: ObjectItem) {
    if (entity.alias !== null) {
      entity.label = entity.alias;
    }
  }

  // that information must reach the backend process
  // async beforeInsert(event: InsertEvent<ObjectItem>) {
  //   if (isRootSubsystem(event.entity.hw_type, event.entity.subsystem)) {
  //     // reload menu
  //     setTimeout(() => {
  //       this.eventEmitter.emit('reload', {
  //         event: 'reload',
  //         message: {
  //           reload: 'menu'
  //         },
  //       } as WebsocketBody);
  //     }, 30000);
  //   }
  // }
}
