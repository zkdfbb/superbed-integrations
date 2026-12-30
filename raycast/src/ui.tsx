import {
  Action,
  ActionPanel,
  Alert,
  Clipboard,
  Form,
  Icon,
  List,
  Toast,
  confirmAlert,
  getPreferenceValues,
  getSelectedFinderItems,
  openExtensionPreferences,
  showToast,
  useNavigation,
} from "@raycast/api";
import { useEffect, useRef, useState } from "react";
import { choosePaths, type PickerSource } from "./entrypoints.ts";
import {
  configuration,
  destinationLabel,
  markdown,
  reviewPaths,
  uploadBatch,
  UploadError,
  type Config,
  type Snapshot,
  type Settings,
  type Result,
} from "./upload.ts";

const website =
  "https://www.superbed.cc/?utm_source=raycast&utm_medium=extension";
const docs =
  "https://www.superbed.cc/help?utm_source=raycast&utm_medium=extension";
function HelpActions() {
  return (
    <>
      <Action
        title="Open Extension Preferences"
        icon={Icon.Gear}
        onAction={openExtensionPreferences}
      />
      <Action.OpenInBrowser title="Superbed Account and Plans" url={website} />
      <Action.OpenInBrowser title="Superbed API Documentation" url={docs} />
    </>
  );
}

function Results({
  results,
  error,
  total,
}: {
  results: Result[];
  error?: string;
  total: number;
}) {
  const allUrls = results.map((item) => item.url).join("\n");
  return (
    <List
      navigationTitle="Superbed Upload Results"
      searchBarPlaceholder="Filter uploaded images"
    >
      {error && (
        <List.Section title="Upload Status">
          <List.Item
            icon={Icon.Warning}
            title={error}
            subtitle={results.length + " of " + total + " confirmed"}
            actions={
              <ActionPanel>
                <HelpActions />
                {results.length > 0 && (
                  <Action.CopyToClipboard
                    title="Copy All Confirmed URLs"
                    content={allUrls}
                  />
                )}
              </ActionPanel>
            }
          />
        </List.Section>
      )}
      <List.Section title={results.length + " Confirmed Uploads"}>
        {results.map((result, index) => (
          <List.Item
            key={index}
            icon={Icon.Image}
            title={result.filename}
            subtitle={result.url}
            actions={
              <ActionPanel>
                <Action.CopyToClipboard
                  title="Copy Image URL"
                  content={result.url}
                />
                <Action.CopyToClipboard
                  title="Copy Markdown Link"
                  content={markdown([result])}
                />
                {results.length > 1 && (
                  <>
                    <Action.CopyToClipboard
                      title="Copy All URLs"
                      content={allUrls}
                    />
                    <Action.CopyToClipboard
                      title="Copy All Markdown Links"
                      content={markdown(results)}
                    />
                  </>
                )}
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}

function Review({
  snapshots,
  config,
}: {
  snapshots: Snapshot[];
  config: Config;
}) {
  const { push } = useNavigation();
  const [busy, setBusy] = useState(false);
  const [completed, setCompleted] = useState(false);
  const running = useRef(false);
  const abort = useRef<AbortController | null>(null);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      abort.current?.abort();
    };
  }, []);
  async function upload() {
    if (running.current || completed) return;
    running.current = true;
    try {
      let current: Config;
      try {
        current = configuration(getPreferenceValues<Settings>());
      } catch {
        await showToast({
          style: Toast.Style.Failure,
          title: "Check Extension Preferences and review your files again.",
        });
        return;
      }
      if (current.key !== config.key) {
        await showToast({
          style: Toast.Style.Failure,
          title: "API key changed. Review your files again.",
        });
        return;
      }
      const confirmed = await confirmAlert({
        title: "Upload " + snapshots.length + " image(s) to Superbed?",
        message:
          "Destination: " +
          destinationLabel +
          ". Images and embedded metadata may become publicly accessible. Only proceed if you intend to share these files.",
        primaryAction: {
          title: "Upload Images",
          style: Alert.ActionStyle.Default,
        },
      });
      if (!confirmed || !active.current) return;
      // Recheck settings after the confirmation dialog.
      let latest: Config;
      try {
        latest = configuration(getPreferenceValues<Settings>());
      } catch {
        return;
      }
      if (latest.key !== config.key) {
        await showToast({
          style: Toast.Style.Failure,
          title: "API key changed. Review files again.",
        });
        return;
      }
      setBusy(true);
      const controller = new AbortController();
      abort.current = controller;
      const outcome = await uploadBatch(snapshots, config, controller.signal);
      if (active.current) {
        setCompleted(true);
        push(
          <Results
            results={outcome.results}
            error={outcome.error}
            total={snapshots.length}
          />,
        );
      }
    } catch {
      await showToast({
        style: Toast.Style.Failure,
        title:
          "Upload could not complete. Check your Superbed account before retrying.",
      });
    } finally {
      abort.current = null;
      running.current = false;
      if (active.current) setBusy(false);
    }
  }
  return (
    <List
      isLoading={busy}
      navigationTitle={"Review Images · " + destinationLabel}
      searchBarPlaceholder="Review selected images before uploading"
    >
      <List.Section
        title={snapshots.length + " Images · Share Only Non-sensitive Material"}
      >
        {snapshots.map((s, index) => (
          <List.Item
            key={index}
            title={s.filename}
            subtitle={(s.size / 1024).toFixed(1) + " KiB"}
            icon={Icon.Image}
            actions={
              <ActionPanel>
                {!busy && !completed && (
                  <Action
                    title="Upload All Images…"
                    icon={Icon.Upload}
                    onAction={upload}
                  />
                )}
                {busy && (
                  <Action
                    title="Cancel Remaining Uploads"
                    icon={Icon.XMarkCircle}
                    onAction={() => abort.current?.abort()}
                  />
                )}
                <HelpActions />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}

export function UploadCommand({ source }: { source: PickerSource }) {
  const { push } = useNavigation();
  const [files, setFiles] = useState<string[]>([]);
  const [loading, setLoading] = useState(source !== "files");
  const [warning, setWarning] = useState("");
  const opening = useRef<Promise<string[]> | null>(null);
  const reviewing = useRef(false);
  useEffect(() => {
    if (source === "files") return;
    let active = true;
    opening.current ??= choosePaths(source, {
      selected: getSelectedFinderItems,
      clipboard: Clipboard.read,
    });
    opening.current
      .then((paths) => {
        if (active) {
          setFiles(paths);
          if (!paths.length)
            setWarning(
              source === "clipboard"
                ? "No copied local image file. Copy an image file in Finder, then try again."
                : "Select images in Finder, then try again.",
            );
        }
      })
      .catch(() => {
        if (active)
          setWarning(
            "Could not read the requested selection. You can choose local images below.",
          );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [source]);
  async function review(values: { images: string[] }) {
    if (reviewing.current || loading) return;
    reviewing.current = true;
    try {
      const config = configuration(getPreferenceValues<Settings>());
      const snapshots = await reviewPaths(values.images);
      push(<Review snapshots={snapshots} config={config} />);
    } catch (e) {
      await showToast({
        style: Toast.Style.Failure,
        title:
          e instanceof UploadError
            ? e.message
            : "Could not review selected images.",
      });
    } finally {
      reviewing.current = false;
    }
  }
  return (
    <Form
      isLoading={loading}
      navigationTitle="Superbed Image Uploader"
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Review Images"
            icon={Icon.Eye}
            onSubmit={review}
          />
          <HelpActions />
        </ActionPanel>
      }
    >
      <Form.Description text="Upload up to 10 selected image files (20 MiB each) using your Superbed API-enabled subscription. Nothing is sent until you review and confirm." />
      {warning && <Form.Description text={warning} />}
      <Form.FilePicker
        id="images"
        title="Images"
        value={files}
        onChange={setFiles}
        allowMultipleSelection
        canChooseDirectories={false}
      />
      <Form.Description text="The chosen images may be publicly accessible. Do not upload confidential material. Existing files are preserved." />
    </Form>
  );
}
