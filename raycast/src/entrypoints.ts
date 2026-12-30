export type PickerSource = "files" | "finder" | "clipboard";
export async function choosePaths(
  source: Exclude<PickerSource, "files">,
  host: {
    selected: () => Promise<{ path: string }[]>;
    clipboard: () => Promise<{ file?: string; text?: string; html?: string }>;
  },
): Promise<string[]> {
  if (source === "finder")
    return (await host.selected()).map((item) => item.path);
  const value = await host.clipboard();
  // Clipboard content is deliberately never interpreted as a URL or a text path.
  return typeof value.file === "string" && value.file ? [value.file] : [];
}
