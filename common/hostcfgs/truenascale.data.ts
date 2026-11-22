import { DefaultValue, EnumType, Unrequired } from "@resolve/hostcfg.metadata";
import { ProtoRestDeviceProps, TruenasApiType } from "./deviceProps";

export { TruenasApiType };

/** Authentication mode of a TrueNAS SCALE device. */
export type TruenasAuthType = 'api_key' | 'credentials';

/**
 * TrueNAS SCALE (Linux) device config — TypeScript collector.
 *
 * apiType chooses the transport: WebSocket (25.04+, required on 26) or REST v2.0
 * (SCALE < 26). The default is WebSocket; REST cannot read /proc and /sys
 * (filesystem.get leaks file descriptors in middlewared), so it collects strictly less.
 *
 * Supports two authentication modes selected via `authType`:
 *  - `credentials` (default): local user, auth.login_ex PASSWORD_PLAIN / REST Basic.
 *  - `api_key`:               user-linked API key `"{id}-{secret}"`,
 *                             auth.login_ex API_KEY_PLAIN / REST Bearer.
 *
 * `apiUsername` belongs to `credentials` only. API key auth is key-only: WebSocket uses
 * auth.login_with_api_key (which resolves the owner from the key) and REST sends the key as
 * a bearer token, so neither needs a name. Cross-field validation is enforced in the form and
 * in TestTask, because what is required depends on `authType`.
 * Configs written before `authType` existed have it unset; the microservice then falls
 * back to the historical precedence (key wins when present).
 */
export class TruenascaleProps extends ProtoRestDeviceProps {
  @Unrequired
  @DefaultValue(TruenasApiType.WEBSOCKET)
  @EnumType(TruenasApiType)
  apiType: TruenasApiType = TruenasApiType.WEBSOCKET;

  // Authentication mode selector. 'credentials' keeps the behaviour of older configs.
  @DefaultValue('credentials')
  authType: TruenasAuthType = 'credentials';

  // API key mode credential (used when authType === 'api_key').
  @Unrequired
  apiKey: string = undefined;

  // Credentials mode only — api_key mode neither asks for it nor sends it.
  @Unrequired
  apiUsername: string = undefined;

  // Credentials mode secret (used when authType === 'credentials'); apiUsername is
  // inherited from RestDeviceProps and stays required for both modes.
  @Unrequired
  apiPassword: string = undefined;
}
