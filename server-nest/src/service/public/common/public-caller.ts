import { UnauthorizedException } from '@nestjs/common';
import { Request } from 'express';
import { ApiKey } from '../ApiKey';

// Decoupled from Request so services and MCP tools can take this shape too.
export type PublicCaller = {
  user_id: number;
  group_ids: number[];
};

// Middleware already rejected a missing/expired key, but the user can still be gone -> 401.
export async function requirePublicCaller(request: Request): Promise<PublicCaller> {
  const user = await ApiKey.getUserByRequest(request, true);
  if (!user) {
    throw new UnauthorizedException();
  }
  return {
    user_id: user.user_id,
    group_ids: (user.groups || []).map((group) => group.group_id),
  };
}
