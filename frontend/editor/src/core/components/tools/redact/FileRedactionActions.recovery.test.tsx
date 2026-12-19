import { MantineProvider } from "@mantine/core";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import FileRedactionActions from "@app/components/tools/redact/FileRedactionActions";
import type { RedactionDocument } from "@app/types/fileRedaction";

const recovery = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock("@app/services/fileRedaction/recovery", () => ({
  createAliasRecovery: recovery.create,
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
  recovery.create.mockResolvedValue(new File(["recovery"], "data.lp-restore"));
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

it("saves a separate recovery file for successful alias exports and labels its download distinctly", async () => {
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
  await user.click(
    screen.getByRole("button", { name: "fileRedaction.restore.save" }),
  );
  await waitFor(() =>
    expect(recovery.create).toHaveBeenCalledExactlyOnceWith([
      {
        original: source.file,
        redacted: output,
        aliases: [{ original: "张三", alias: "姓名1" }],
      },
    ]),
  );
  expect(
    await screen.findByRole("link", { name: "fileRedaction.restore.save" }),
  ).toHaveAttribute("download", "data.lp-restore");
  expect(
    screen.queryByRole("link", { name: "fileRedaction.downloadResult" }),
  ).not.toBeInTheDocument();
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
  await screen.findByRole("link", { name: "fileRedaction.downloadResult" });
  await user.click(
    screen.getByRole("button", { name: "fileRedaction.restore.save" }),
  );
  await screen.findByText("fileRedaction.errors.EXPORT_FAILED");
  expect(
    screen.queryByRole("link", { name: "fileRedaction.downloadResult" }),
  ).not.toBeInTheDocument();
});

it("blocks recoverable export until the folder grants access and allows a retry", async () => {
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
  render(
    <MantineProvider>
      <FileRedactionActions folder={folder} />
    </MantineProvider>,
  );
  const button = screen.getByRole("button", { name: "fileRedaction.export" });
  await user.click(button);
  await screen.findByText("fileRedaction.errors.BLACKOUT_WRITE");
  expect(session.exportFiles).not.toHaveBeenCalled();
  expect(HTMLAnchorElement.prototype.click).not.toHaveBeenCalled();
  await user.click(button);
  await screen.findByRole("link", { name: "fileRedaction.downloadResult" });
  expect(session.exportFiles).toHaveBeenCalledWith(["doc"], undefined, folder);
});
