import { MantineProvider } from "@mantine/core";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import FileRedactionActions from "@app/components/tools/redact/FileRedactionActions";
import type { RedactionDocument } from "@app/types/fileRedaction";

const recovery = vi.hoisted(() => ({ create: vi.fn(), folder: vi.fn() }));
vi.mock("@app/services/fileRedaction/recoveryVault", () => ({
  localFolder: recovery.folder,
  saveAliases: recovery.create,
}));
vi.mock("@app/contexts/FileRedactionContext", () => ({
  useFileRedaction: () => session,
}));
const source: RedactionDocument = {
  id: "doc",
  file: new File(["张三"], "source.pdf"),
  kind: "pdf",
  pages: [],
  warnings: [],
};
const output = new File(["姓名1"], "source_redacted.pdf");
const session = {
  documents: [source],
  activeDocumentId: "doc",
  settings: { method: "alias" },
  busy: false,
  hits: [
    {
      id: "yes",
      documentId: "doc",
      original: "张三",
      selected: true,
      review: false,
    },
    {
      id: "no",
      documentId: "doc",
      original: "误报",
      selected: false,
      review: false,
    },
  ],
  replacements: new Map([
    ["yes", "姓名1"],
    ["no", "姓名2"],
  ]),
  exportFiles:
    vi.fn<
      (
        ids: string[],
        onExport?: (document: RedactionDocument, file: File) => void,
      ) => Promise<File[]>
    >(),
};

beforeEach(() => {
  vi.clearAllMocks();
  session.settings.method = "alias";
  session.hits[1].review = false;
  session.exportFiles.mockImplementation(async (_ids, onExport) => {
    onExport?.(source, output);
    return [output];
  });
  recovery.create.mockResolvedValue(undefined);
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
});

it("requires confirmation before exporting with unreviewed matches", async () => {
  session.hits[1].review = true;
  const confirm = vi
    .spyOn(window, "confirm")
    .mockReturnValueOnce(false)
    .mockReturnValueOnce(true);
  const user = userEvent.setup();
  render(
    <MantineProvider>
      <FileRedactionActions />
    </MantineProvider>,
  );
  const button = screen.getByRole("button", { name: "fileRedaction.export" });
  await user.click(button);
  expect(session.exportFiles).not.toHaveBeenCalled();
  await user.click(button);
  expect(session.exportFiles).toHaveBeenCalledOnce();
  expect(confirm).toHaveBeenCalledTimes(2);
  confirm.mockRestore();
});

it("automatically saves aliases and only downloads the redacted file", async () => {
  const user = userEvent.setup();
  render(
    <MantineProvider>
      <FileRedactionActions />
    </MantineProvider>,
  );
  await user.click(
    screen.getByRole("button", { name: "fileRedaction.export" }),
  );
  expect(
    await screen.findByRole("link", { name: "fileRedaction.downloadResult" }),
  ).toHaveAttribute("download", output.name);
  await waitFor(() =>
    expect(recovery.create).toHaveBeenCalledExactlyOnceWith([
      {
        original: source.file,
        redacted: output,
        aliases: [{ original: "张三", alias: "姓名1" }],
      },
    ]),
  );
  expect(HTMLAnchorElement.prototype.click).toHaveBeenCalledOnce();
});

it("does not offer recovery data for a permanent blackout export", async () => {
  session.settings.method = "blackout";
  const user = userEvent.setup();
  render(
    <MantineProvider>
      <FileRedactionActions />
    </MantineProvider>,
  );
  await user.click(
    screen.getByRole("button", { name: "fileRedaction.export" }),
  );
  await screen.findByRole("link", { name: "fileRedaction.downloadResult" });
  expect(
    screen.queryByRole("button", { name: "fileRedaction.restore.save" }),
  ).not.toBeInTheDocument();
  expect(recovery.create).not.toHaveBeenCalled();
});

it("does not show a previous download beside a failed recovery save", async () => {
  const user = userEvent.setup();
  recovery.create.mockRejectedValueOnce(new Error("save failed"));
  render(
    <MantineProvider>
      <FileRedactionActions />
    </MantineProvider>,
  );
  await user.click(
    screen.getByRole("button", { name: "fileRedaction.export" }),
  );
  await screen.findByText("fileRedaction.vault.write");
  expect(HTMLAnchorElement.prototype.click).not.toHaveBeenCalled();
  expect(
    screen.queryByRole("link", { name: "fileRedaction.downloadResult" }),
  ).not.toBeInTheDocument();
});

it("automatically uses the vault and allows retry after key access fails", async () => {
  session.settings.method = "reversible";
  const user = userEvent.setup();
  const folder = {
    name: "private",
    authorize: vi
      .fn()
      .mockRejectedValueOnce(new Error("denied"))
      .mockResolvedValue(undefined),
    read: vi.fn(),
    write: vi.fn(),
  };
  recovery.folder.mockReturnValue(folder);
  render(
    <MantineProvider>
      <FileRedactionActions />
    </MantineProvider>,
  );
  const button = screen.getByRole("button", { name: "fileRedaction.export" });
  await user.click(button);
  await screen.findByText("fileRedaction.vault.write");
  expect(session.exportFiles).not.toHaveBeenCalled();
  expect(HTMLAnchorElement.prototype.click).not.toHaveBeenCalled();
  await user.click(button);
  await screen.findByRole("link", { name: "fileRedaction.downloadResult" });
  expect(session.exportFiles).toHaveBeenCalledWith(["doc"], undefined, folder);
});

it("removes the previous download when review selections change", async () => {
  const user = userEvent.setup();
  const view = () => (
    <MantineProvider>
      <FileRedactionActions />
    </MantineProvider>
  );
  const app = render(view());
  await user.click(
    screen.getByRole("button", { name: "fileRedaction.export" }),
  );
  await screen.findByRole("link", { name: "fileRedaction.downloadResult" });
  const original = session.hits;
  try {
    session.hits = original.map((hit) => ({ ...hit, selected: true }));
    app.rerender(view());
    expect(
      screen.queryByRole("link", { name: "fileRedaction.downloadResult" }),
    ).toBeNull();
  } finally {
    session.hits = original;
  }
});

it("does not download an obsolete file after a delayed backup", async () => {
  const user = userEvent.setup();
  let finish!: () => void;
  recovery.create.mockReturnValueOnce(
    new Promise<void>((resolve) => {
      finish = resolve;
    }),
  );
  const view = () => (
    <MantineProvider>
      <FileRedactionActions />
    </MantineProvider>
  );
  const app = render(view());
  const button = screen.getByRole("button", { name: "fileRedaction.export" });
  await user.click(button);
  await waitFor(() => expect(recovery.create).toHaveBeenCalledOnce());
  session.settings = { method: "blackout" };
  app.rerender(view());
  finish();
  await waitFor(() => expect(button).toBeEnabled());
  expect(HTMLAnchorElement.prototype.click).not.toHaveBeenCalled();
});
