import { Button, Tooltip } from "antd";
import { FC, ReactElement, useEffect, useMemo, useRef, useState } from "react";
import { LuCopy, LuFileJson, LuFileSpreadsheet, LuImage } from "react-icons/lu";
import { notify, saveFile, separators, writeClipboard } from "../takeAway";
import { csvFileName, ExportCollector, exportJson, toCsv, toTsv, XbotExport } from "./exportData";

// Copy/CSV/JSON/PNG buttons under an agent answer block; a press reads the full result first, then copies or saves it.

export type ExportKind = "copy" | "csv" | "json" | "png";

export type ExportActions = Record<ExportKind, () => Promise<void>>;

export interface ExportActionsOptions {
  name: string;
  png?: () => Promise<Blob | null>;
}

const READ_FAILED = "The result could not be read, so nothing was copied or saved.";
const NO_CLIPBOARD = "Could not reach the clipboard. Select the text and copy it by hand.";
const NO_PICTURE = "The chart could not be saved as a picture.";

// Clipboard write must happen synchronously with the press, so we hand ClipboardItem a pending promise
// instead of waiting for all pages to be read; browsers without that support get the resolved text.
async function copyWhenReady(text: Promise<string>): Promise<boolean> {
  const Item = (globalThis as { ClipboardItem?: typeof ClipboardItem }).ClipboardItem;
  const clipboard = typeof navigator === "undefined" ? undefined : navigator.clipboard;
  if (Item && clipboard?.write) {
    try {
      await clipboard.write([new Item({ "text/plain": text.then((body) => new Blob([body], { type: "text/plain" })) })]);
      return true;
    } catch {
      // Not every browser takes a promise here; the plain text below still may work.
    }
  }
  return writeClipboard(await text);
}

// Same file name as the CSV export, with a different extension; a result short of rows says INCOMPLETE in it.
function fileNameAs(name: string, incomplete: boolean, ending: string): string {
  const csv = csvFileName(name, incomplete);
  return `${csv.slice(0, csv.length - ".csv".length)}.${ending}`;
}

// Caches the first complete result so pressing another export button doesn't re-read every page.
export function keepWhole(collect: () => Promise<XbotExport>): () => Promise<XbotExport> {
  let kept: Promise<XbotExport> | null = null;
  return () => {
    if (kept !== null) {
      return kept;
    }
    const got = collect();
    got.then((exp) => {
      if (exp.complete) {
        kept = got;
      }
    }, () => undefined);
    return got;
  };
}

/** What each button does, apart from React, so it can be pressed in a test. */
export function exportActions(gather: () => Promise<XbotExport>, options: ExportActionsOptions): ExportActions {
  const copy = async () => {
    // Started before the first wait, so the clipboard still counts it as part of the press.
    const got = gather();
    const text = got.then(async (exp) => exp.text ?? toTsv(exp, (await separators()).decimal));
    const copied = await copyWhenReady(text).catch(() => false);
    const exp = await got.catch((): XbotExport | null => null);
    if (!exp) {
      await notify("warn", READ_FAILED);
      return;
    }
    if (!copied) {
      await notify("warn", NO_CLIPBOARD);
      return;
    }
    await notify(exp.complete ? "success" : "warn", exp.text !== undefined ? "Copied the text." : `Copied ${exp.note}`);
  };

  // CSV and JSON read the whole result first, then save it and say how complete it is.
  const saveAs = (ending: "csv" | "json") => async () => {
    const exp = await gather().catch((): XbotExport | null => null);
    if (!exp) {
      await notify("warn", READ_FAILED);
      return;
    }
    // `complete` is the flag every builder sets; `missing` can be 0 on an incomplete read (a series that failed
    // after its last point), and reading the word INCOMPLETE back out of the note ties the file name to its wording.
    const file = fileNameAs(exp.name, !exp.complete, ending);
    const body = ending === "csv" ? await separators().then(({ list, decimal }) => toCsv(exp, list, decimal)) : exportJson(exp);
    await saveFile(new Blob([body], { type: ending === "csv" ? "text/csv;charset=utf-8" : "application/json" }), file);
    await notify(exp.complete ? "success" : "warn", `${file} - ${exp.note}`);
  };

  const png = async () => {
    const blob = options.png ? await options.png().catch((): Blob | null => null) : null;
    if (!blob) {
      await notify("warn", NO_PICTURE);
      return;
    }
    const file = fileNameAs(options.name, false, "png");
    await saveFile(blob, file);
    await notify("success", file);
  };

  return { copy, csv: saveAs("csv"), json: saveAs("json"), png };
}

// Refreshes the signal if it's already aborted (React double-mounts effects in dev), so a press never reads with a dead one.
export function liveSignal(stop: { current: AbortController | null }): AbortSignal {
  if (!stop.current || stop.current.signal.aborted) {
    stop.current = new AbortController();
  }
  return stop.current.signal;
}

export interface XbotExportBarProps {
  /** must be stable (useCallback) so a whole result is read only once */
  collect: ExportCollector;
  name: string;
  /** text-only blocks have no rows for csv/json */
  copyOnly?: boolean;
  png?: () => Promise<Blob | null>;
}

// Each button's word, icon and hover.
const BUTTONS: Record<ExportKind, { word: string; icon: ReactElement; tip: string }> = {
  copy: { word: "Copy", icon: <LuCopy />, tip: "Copy the whole result - tab separated, so it pastes as a real table into Excel, Word or Outlook" },
  csv: { word: "CSV", icon: <LuFileSpreadsheet />, tip: "Save the whole result as a CSV file" },
  json: { word: "JSON", icon: <LuFileJson />, tip: "Save the whole result as a JSON file, with its keys, units and time window" },
  png: { word: "PNG", icon: <LuImage />, tip: "Save the chart as a PNG picture" },
};

export const XbotExportBar: FC<XbotExportBarProps> = ({ collect, name, copyOnly, png }) => {
  const [busy, setBusy] = useState<ExportKind | null>(null);
  const stop = useRef<AbortController | null>(null);
  // Pages still being read when the answer goes away are not needed any more.
  useEffect(() => () => stop.current?.abort(), []);

  const actions = useMemo(() => exportActions(keepWhole(() => collect(liveSignal(stop))), { name, png }), [collect, name, png]);

  const kinds: ExportKind[] = copyOnly ? ["copy"] : ["copy", "csv", "json"];
  if (png) {
    kinds.push("png");
  }
  const press = (kind: ExportKind) => () => {
    if (busy) {
      return;
    }
    setBusy(kind);
    void actions[kind]().finally(() => setBusy(null));
  };

  return <div className="xm-chat-block-export xm-xbot-export" data-export={kinds.join(" ")}>
    {kinds.map((kind) => (
      <Tooltip key={kind} title={kind === "copy" && copyOnly ? "Copy the text" : BUTTONS[kind].tip}>
        <Button
          type="text"
          size="small"
          icon={BUTTONS[kind].icon}
          loading={busy === kind}
          disabled={busy !== null && busy !== kind}
          onClick={press(kind)}
        >{BUTTONS[kind].word}</Button>
      </Tooltip>
    ))}
  </div>;
};
