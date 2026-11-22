import { Socket } from 'socket.io';
import { WS_TOKEN_PARAM } from '@dto/websocketMessage.dto';
import { User as UserEntity } from '@entity/user.entity';
import { StoredSession, User } from '../service/users/User';
import { WS_LOG } from './WsLog';

/**
 * Gateways sit outside the `api/` routes the session middleware covers, so a namespace
 * gets no authentication unless it asks for it here. The token is the one the session
 * hands the UI at login; namespaces share one engine.io query, so it travels per namespace.
 */

/** @returns the session data behind the handshake, null when the socket carries no signed-in one */
async function wsSession(client: Socket): Promise<StoredSession | null> {
  const wsToken = client.handshake.auth[WS_TOKEN_PARAM] as string | undefined;
  const sess = wsToken ? await User.getSessionByWsToken(wsToken) : null;
  return sess?.userId ? sess : null;
}

/** @returns the user id behind the handshake, null when the socket carries no session */
export async function wsUserId(client: Socket): Promise<number | null> {
  return (await wsSession(client))?.userId ?? null;
}

/**
 * @returns the user behind the handshake with its groups, for an authorization decision.
 * Groups come from the session like in the HTTP guards; LDAP and SSO users have none in the DB.
 */
export async function wsUser(client: Socket): Promise<UserEntity | null> {
  const sess = await wsSession(client);
  if (!sess) return null;
  try {
    return await User.getUserBySession(sess, true) ?? null;
  } catch (e) {
    WS_LOG.error(`[WsAuth] cannot load user ${sess.userId}`, e);
    return null;
  }
}

/** Global-admin bar of AdminModifyGuard, for work that is not scoped to one device. */
export async function wsGlobalAdmin(client: Socket): Promise<boolean> {
  const user = await wsUser(client);
  return !!user && !user.readonly && (user.groups?.some(group => group.group_id === 1) ?? false);
}
