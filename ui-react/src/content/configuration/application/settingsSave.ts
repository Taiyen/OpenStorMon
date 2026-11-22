import { SettingsItem } from "@dto/settings.dto";

export interface SettingsSave {
  llm: SettingsItem;
  pyxbot: SettingsItem;
}

// The settings PUT audits one prefix per call, so the form saves the LLM_ and PYXBOT_ keys apart.
// A field the form never had a value for (an untouched checkbox with nothing stored) is undefined;
// it is left out, so a prefix with only such fields sends nothing instead of an empty body.
export function settingsSaveByPrefix(values: SettingsItem, pyxbotPrefix: string): SettingsSave {
  const llm: Record<string, unknown> = {};
  const pyxbot: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(values as Record<string, unknown>)) {
    if (value === undefined) {
      continue;
    }
    (key.startsWith(pyxbotPrefix) ? pyxbot : llm)[key] = value;
  }
  return { llm, pyxbot };
}
