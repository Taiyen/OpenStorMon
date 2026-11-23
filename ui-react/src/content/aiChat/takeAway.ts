// Lazy-imports app pieces (downloader, separator, notify) so a chat block stays drawable without dragging in the shell.

/** Falls back to the old selection-copy trick for a browser that refuses the async Clipboard API. */
export async function writeClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to the legacy path
  }
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

/** Writes a file the same way every other download in XorMon is written. */
export async function saveFile(blob: Blob, fileName: string): Promise<void> {
  const { saveBlobToFile } = await import("src/component/apiDownloader/XmApiDownloader");
  void saveBlobToFile(blob, fileName);
}

/**
 * The reader's own profile separators for a file: the list separator (CSV) and the decimal one - Xbot has no
 * business overriding them. Dynamic import so a drawn (non-interactive) block doesn't need the signed-in user's Glob.
 */
export async function separators(): Promise<{ list: string; decimal: string }> {
  try {
    const { GLOB } = await import("src/util/Glob");
    const configuration = GLOB.userInfo?.configuration;
    return { list: configuration?.csvSeparator || GLOB.csvSeparator, decimal: configuration?.decimalSeparator || GLOB.decimalSeparator || "." };
  } catch {
    return { list: ";", decimal: "." };
  }
}

/** What became of a copy or a download, said where the rest of XorMon says such things. */
export async function notify(level: "success" | "warn", text: string): Promise<void> {
  const { Log } = await import("src/service/log.service");
  Log[level](text);
}
