import { isLlmWorkspaceIdAllowed, LLM_PROVIDER, SettingKey } from "@dto/settings.dto";
import { Form, Input } from "antd";
import { FC } from "react";

const ANTHROPIC: keyof typeof LLM_PROVIDER = "anthropic";

export const WORKSPACE_ID_LABEL = "Workspace ID (optional)";
export const WORKSPACE_ID_HELP = "Only for an Anthropic key that can act on more than one workspace. Leave empty for a normal workspace key.";
export const WORKSPACE_ID_ERROR = "Enter a Workspace ID starting with wrkspc_ (letters, digits, _ or -), or leave it empty.";

export function usesWorkspaceId(provider: string | null | undefined): boolean {
  return provider === ANTHROPIC;
}

export function checkWorkspaceId(_rule: unknown, value: string | null | undefined): Promise<void> {
  return isLlmWorkspaceIdAllowed(value) ? Promise.resolve() : Promise.reject(new Error(WORKSPACE_ID_ERROR));
}

function trimmed(value: unknown) {
  return typeof value === "string" ? value.trim() : value;
}

// other providers never send it, so the field is shown for Anthropic only
export const WorkspaceIdField: FC<{ provider?: string; disabled?: boolean }> = ({ provider, disabled }) => {
  if (!usesWorkspaceId(provider)) {
    return null;
  }
  return <Form.Item label={WORKSPACE_ID_LABEL} name={SettingKey.LLM.get("WORKSPACE_ID")}
    extra={WORKSPACE_ID_HELP} rules={[{ validator: checkWorkspaceId }]} normalize={trimmed}>
    <Input disabled={disabled} placeholder="wrkspc_..." autoComplete="off" />
  </Form.Item>;
};
