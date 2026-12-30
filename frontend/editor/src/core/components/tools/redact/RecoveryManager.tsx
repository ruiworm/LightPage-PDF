import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FileInput, PasswordInput, Stack, Group, Text } from "@mantine/core";
import { Button } from "@app/ui/Button";
import {
  listRecords,
  deleteRecord,
  exportBackup,
  importBackup,
} from "@app/services/fileRedaction/recoveryVault";

function size(bytes: number) {
  return bytes < 1048576
    ? Math.ceil(bytes / 1024) + " KB"
    : (bytes / 1048576).toFixed(1) + " MB";
}

export default function RecoveryManager() {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const [items, setItems] = useState<Awaited<ReturnType<typeof listRecords>>>(
    [],
  );
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [password, setPassword] = useState("");
  const [backup, setBackup] = useState<File | null>(null);
  async function run(action?: () => Promise<void>) {
    setBusy(true);
    setMessage("");
    try {
      await action?.();
      setItems(await listRecords());
    } catch {
      setMessage(t("fileRedaction.vault.failed"));
    } finally {
      setBusy(false);
    }
  }
  return (
    <details
      style={{ padding: "1rem" }}
      onToggle={(event) => {
        setExpanded(event.currentTarget.open);
        if (event.currentTarget.open) void run();
        else {
          setPassword("");
          setBackup(null);
          setItems([]);
        }
      }}
    >
      <summary style={{ cursor: "pointer", fontWeight: 600 }}>
        {t("fileRedaction.vault.title")}
      </summary>
      {expanded && (
        <Stack gap="sm" mt="sm">
          <Text size="sm">{t("fileRedaction.vault.warning")}</Text>
          <Text size="sm" fw={600}>
            {t("fileRedaction.vault.records", { count: items.length })} ·{" "}
            {size(items.reduce((sum, item) => sum + item.size, 0))}
          </Text>
          <div style={{ maxHeight: 240, overflowY: "auto" }}>
            {items.map((item) => (
              <Group
                key={item.id}
                wrap="nowrap"
                justify="space-between"
                py="xs"
              >
                <div style={{ minWidth: 0 }}>
                  <Text size="sm" style={{ overflowWrap: "anywhere" }}>
                    {item.name}
                  </Text>
                  <Text size="xs" c="dimmed">
                    {new Date(item.time).toLocaleString()} · {size(item.size)}
                  </Text>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => {
                    if (
                      window.confirm(
                        t("fileRedaction.vault.confirm", { name: item.name }),
                      )
                    )
                      void run(() => deleteRecord(item.id));
                  }}
                >
                  {t("delete")}
                </Button>
              </Group>
            ))}
          </div>
          <PasswordInput
            autoComplete="new-password"
            label={t("fileRedaction.vault.password")}
            value={password}
            disabled={busy}
            onChange={(e) => setPassword(e.currentTarget.value)}
          />
          <Button
            variant="secondary"
            disabled={busy || !items.length || password.length < 10}
            onClick={() =>
              void run(async () => {
                const file = await exportBackup(password);
                const link = document.createElement("a");
                link.href = URL.createObjectURL(file);
                link.download = file.name;
                link.click();
                setTimeout(() => URL.revokeObjectURL(link.href), 60000);
                setPassword("");
              })
            }
          >
            {t("fileRedaction.vault.export")}
          </Button>
          <FileInput
            label={t("fileRedaction.vault.backup")}
            accept=".lp-backup"
            value={backup}
            disabled={busy}
            onChange={setBackup}
            clearable
          />
          <Button
            variant="secondary"
            disabled={busy || !backup || password.length < 10}
            onClick={() =>
              void run(async () => {
                if (!backup) return;
                await importBackup(backup, password);
                setBackup(null);
                setPassword("");
                setMessage(t("fileRedaction.vault.imported"));
              })
            }
          >
            {t("fileRedaction.vault.import")}
          </Button>
          {busy && (
            <Text role="status">{t("fileRedaction.blackout.wait")}</Text>
          )}
          {message && <Text role="status">{message}</Text>}
        </Stack>
      )}
    </details>
  );
}
