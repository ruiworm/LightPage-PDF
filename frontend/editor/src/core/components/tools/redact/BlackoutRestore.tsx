import { useEffect, useState } from "react";
import { FileInput } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { Button } from "@app/ui/Button";
import {
  chooseFolder,
  previousFolder,
  type RestoreFolder,
} from "@app/services/fileRedaction/restoreFolder";

export default function BlackoutRestore({
  folder,
  onFolder,
  disabled,
  active,
}: {
  folder?: RestoreFolder;
  onFolder: (value: RestoreFolder) => void;
  disabled: boolean;
  active: boolean;
}) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [result, setResult] = useState<File>();
  const [url, setUrl] = useState("");
  useEffect(() => {
    let current = true;
    if (!folder)
      void previousFolder().then((value) => {
        if (current && value) onFolder(value);
      });
    return () => {
      current = false;
    };
  }, [folder, onFolder]);
  useEffect(() => {
    if (!result) return;
    const link = URL.createObjectURL(result);
    setUrl(link);
    return () => URL.revokeObjectURL(link);
  }, [result]);

  async function select() {
    setMessage("");
    setBusy(true);
    try {
      const value = await chooseFolder();
      if (value) {
        onFolder(value);
        setResult(undefined);
      }
    } catch (error) {
      if (!(error instanceof Error && error.name === "AbortError"))
        setMessage(t("fileRedaction.blackout.folderError"));
    } finally {
      setBusy(false);
    }
  }

  async function restore(file: File | null) {
    if (!file || !folder || busy) return;
    setBusy(true);
    setMessage("");
    setResult(undefined);
    setUrl("");
    try {
      await folder.authorize();
      const { restoreBlackout } =
        await import("@app/services/fileRedaction/blackout");
      setResult(await restoreBlackout(file, folder));
    } catch (error) {
      setMessage(
        t(
          error instanceof Error && error.message === "BLACKOUT_CONFLICT"
            ? "fileRedaction.blackout.conflict"
            : "fileRedaction.blackout.failed",
        ),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="file-redaction-folder">
      {!active && <strong>{t("fileRedaction.blackout.title")}</strong>}
      {active && (
        <p className="file-redaction-note">
          {t("fileRedaction.blackout.note")}
        </p>
      )}
      <Button
        size="sm"
        variant="secondary"
        disabled={busy || disabled}
        onClick={() => void select()}
      >
        {t("fileRedaction.blackout.choose")}
      </Button>
      {folder && (
        <>
          <p style={{ overflowWrap: "anywhere" }}>{folder.name}</p>
          {!active && (
            <FileInput
              label={t("fileRedaction.blackout.input")}
              placeholder={t("fileRedaction.blackout.pick")}
              accept=".pdf"
              value={null}
              onChange={(file) => void restore(file)}
              disabled={busy || disabled}
            />
          )}
        </>
      )}
      {busy && <p role="status">{t("fileRedaction.blackout.wait")}</p>}
      {message && <p role="alert">{message}</p>}
      {result && url && (
        <p role="status">
          <a href={url} download={result.name}>
            {t("fileRedaction.restore.download")} · {result.name}
          </a>
        </p>
      )}
    </div>
  );
}
