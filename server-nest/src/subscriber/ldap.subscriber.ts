import { Ldap } from '@xormon/entity/ldap.entity';
import { Crypto } from '@xormon/service/configuration/Crypto';
import { EntitySubscriberInterface, EventSubscriber, InsertEvent, UpdateEvent } from 'typeorm';

@EventSubscriber()
export class LdapSubscriber implements EntitySubscriberInterface<Ldap> {
  /**
   * Indicates that this subscriber only listen to Post events.
   */
  listenTo() {
    return Ldap;
  }

  /**
   * Called after entity is loaded.
   */
  async afterLoad(entity: any) {
    if (entity['password']) {
      entity['password'] = await Crypto.decrypt(entity['password']);
    }
  }

  /**
   * Called before post insertion.
   */
  async beforeInsert(event: InsertEvent<Ldap>) {
    //event.entity.password = await Crypto.encrypt(event.entity.password)
  }

  /**
   * Called before entity update.
   */
  async beforeUpdate(event: UpdateEvent<Ldap>) {
    if (event.entity.password) {
      event.entity.password = await Crypto.encrypt(event.entity.password)
    }
  }
}
