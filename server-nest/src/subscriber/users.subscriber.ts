import { User } from '@xormon/entity/user.entity';
import { EntitySubscriberInterface, EventSubscriber, InsertEvent, IsNull, UpdateEvent } from 'typeorm';

@EventSubscriber()
export class UsersSubscriber implements EntitySubscriberInterface<User> {

  /**
   * Indicates that this subscriber only listen to Post events.
   */
  listenTo() {
    return User;
  }

  /**
   * Called before post insertion.
   */
  async beforeInsert(event: InsertEvent<User>) {
    event.entity.created = new Date().toISOString();
    event.entity.updated = new Date().toISOString();
  }

  /**
   * Called before entity update.
   */
  async beforeUpdate(event: UpdateEvent<User>) {
    event.entity.updated = new Date().toISOString();
  }
}
