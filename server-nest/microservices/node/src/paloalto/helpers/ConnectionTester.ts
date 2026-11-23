import { ServiceClient } from "../../ts-modules/ServiceClient";
import { ServiceLogger } from "../../ts-modules/ServiceLogger";
import { UtilityFunctions } from "../../ts-modules/UtilityFunctions";
import type { ConcurrencyLimit } from "./ConcurrencyLimiter";
import { DEBUG_REQUESTS, elapsed, formatDuration } from "./DebugLog";
import { PanOsCommands } from "../api/PanOsCommands";
import { PanOsAuthenticationError, resolvePanOsApiKey, withPanOsApiKey } from "../api/PanOsAuthentication";
import { PanOsApiError, PanOsXmlApi } from "../api/PanOsXmlApi";
import type { ConnectionTestResult, TaskInfo } from "../Types";

export class ConnectionTester {
  static async performConnectionTests(
    serviceClient: ServiceClient,
    taskInfo: TaskInfo,
    logger: ServiceLogger,
    apiLimit?: ConcurrencyLimit,
    onAuthenticated?: (apiKey: string) => void
  ): Promise<ConnectionTestResult> {
    const host = taskInfo.data.host?.trim();
    const port = taskInfo.data.port || 443;
    if (!host) {
      return this.failure(false, "Host is required", "network");
    }

    const tcpStarted = Date.now();
    const tcp = await serviceClient.connTestTCP(host, port);
    const tcpSuccess = UtilityFunctions.isSuccessStatusCode(tcp.statusCode);
    const tcpMessage = tcpSuccess
      ? `TCP connection to ${host}:${port} is OK`
      : `TCP connection to ${host}:${port} failed: ${tcp.message || tcp.error || "unknown error"}`;
    logger.debug(`${tcpMessage} (${formatDuration(elapsed(tcpStarted))})`, DEBUG_REQUESTS);
    if (!tcpSuccess) {
      return this.failure(false, tcpMessage, "network");
    }

    try {
      const keyStarted = Date.now();
      const apiKey = await resolvePanOsApiKey(taskInfo.data, apiLimit);
      // Only the outcome: the keygen request and response carry the credentials and the key.
      logger.debug(taskInfo.data.authType === "credentials"
        ? `PAN-OS keygen request POST https://${host}:${port}/api/ [type=keygen, user and password not logged] `
          + `-> API key generated (${formatDuration(elapsed(keyStarted))})`
        : "Using the configured PAN-OS API key", DEBUG_REQUESTS);
      // Keep credentials out of the ServiceClient task context.
      const apiTaskInfo = withPanOsApiKey(taskInfo, apiKey);
      const api = new PanOsXmlApi(apiTaskInfo, serviceClient, logger, undefined, apiLimit);
      const version = await api.discoverVersion();
      const systemInfo = await api.getSystemInfo(PanOsCommands.systemInfo);
      // Pass the key locally; do not serialize it in ConnectionTestResult.
      onAuthenticated?.(apiKey);
      const apiMessage = [
        "PAN-OS XML API authentication succeeded",
        systemInfo.model || version.model,
        systemInfo.swVersion || version.swVersion,
        systemInfo.serial || version.serial,
      ]
        .filter(Boolean)
        .join(" · ");
      return {
        tcpSuccess: true,
        tcpMessage,
        apiSuccess: true,
        apiMessage,
        connectionStatus: "ok",
        connectionMessage: "Successfully authenticated to the PAN-OS XML API",
        version,
        systemInfo,
      };
    } catch (error) {
      const apiError = error instanceof PanOsApiError || error instanceof PanOsAuthenticationError
        ? error
        : undefined;
      const message = error instanceof Error ? error.message : String(error);
      const category = this.classify(apiError);
      if (error instanceof PanOsAuthenticationError && taskInfo.data.authType === "credentials") {
        logger.debug(`PAN-OS keygen request POST https://${host}:${port}/api/ [type=keygen, user and password not logged] `
          + `-> failed: ${message}`, DEBUG_REQUESTS);
      }
      logger.error(`Palo Alto API test failed: ${message}`);
      return {
        tcpSuccess: true,
        tcpMessage,
        apiSuccess: false,
        apiMessage: message,
        connectionStatus: "error",
        connectionMessage: message,
        errorCategory: category,
      };
    }
  }

  private static failure(tcpSuccess: boolean, message: string, category: ConnectionTestResult["errorCategory"]): ConnectionTestResult {
    return {
      tcpSuccess,
      tcpMessage: message,
      apiSuccess: false,
      apiMessage: "API test skipped",
      connectionStatus: "error",
      connectionMessage: message,
      errorCategory: category,
    };
  }

  private static classify(error?: PanOsApiError | PanOsAuthenticationError): ConnectionTestResult["errorCategory"] {
    if (!error) return "unknown";
    if (error instanceof PanOsAuthenticationError) return "authentication";
    if (error.httpStatus === 401) return "authentication";
    if (error.httpStatus === 403 || error.apiCode === "16" || error.apiCode === "403") return "permissions";
    if (error.httpStatus === 404 || error.apiCode === "17") return "api_compatibility";
    if (error.httpStatus && error.httpStatus >= 500) return "network";
    return "unknown";
  }
}
