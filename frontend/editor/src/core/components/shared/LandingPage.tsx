import React, { useState } from "react";
import { Container } from "@mantine/core";
import { Dropzone } from "@mantine/dropzone";
import { useViewer } from "@app/contexts/ViewerContext";
import { useFileHandler } from "@app/hooks/useFileHandler";
import { useFileActionTerminology } from "@app/hooks/useFileActionTerminology";
import MobileUploadModal from "@app/components/shared/MobileUploadModal";
import { openFilesFromDisk } from "@app/services/openFilesFromDisk";
import { Logo } from "@app/ui/Logo";
import { LandingActions } from "@app/components/shared/LandingActions";
import { useDropzoneFiles } from "@app/hooks/useDropzoneFiles";
import "@app/components/shared/LandingPage.css";

const LandingPage = () => {
  const { addFiles } = useFileHandler();
  const { setActiveFileId } = useViewer();
  const openAddedFiles = async (files: File[]) => {
    if (!files.length) return;
    const added = await addFiles(files);
    if (added[0]) setActiveFileId(added[0].fileId);
  };
  const getDropzoneFiles = useDropzoneFiles();
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const terminology = useFileActionTerminology();
  const [mobileUploadModalOpen, setMobileUploadModalOpen] = useState(false);

  const handleNativeUploadClick = async () => {
    const files = await openFilesFromDisk({
      multiple: true,
      onFallbackOpen: () => fileInputRef.current?.click(),
    });
    await openAddedFiles(files);
  };

  const handleFileSelect = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const files = Array.from(event.target.files || []);
    event.target.value = "";
    await openAddedFiles(files);
  };

  return (
    <Container
      size="70rem"
      p={0}
      h="100%"
      className="flex min-h-0 flex-col"
      style={{ position: "relative" }}
    >
      <Dropzone
        onDrop={openAddedFiles}
        multiple
        activateOnClick={false}
        useFsAccessApi={false}
        getFilesFromEvent={getDropzoneFiles}
        enablePointerEvents
        aria-label={terminology.dropFilesHere}
        className="landing-dropzone flex min-h-0 flex-1 cursor-default flex-col items-center justify-center border-none bg-transparent px-4 py-8 shadow-none outline-none"
        styles={{
          root: {
            border: "none !important",
            backgroundColor: "transparent",
            overflow: "visible",
          },
          inner: {
            overflow: "visible",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            width: "100%",
          },
        }}
      >
        <Logo
          orientation="vertical"
          iconHeight="5rem"
          textHeight="2.5rem"
          gap="1rem"
          className="landing-logo-enter"
        />

        <div className="landing-actions-enter">
          <LandingActions
            fileInputRef={fileInputRef}
            onUploadClick={() => void handleNativeUploadClick()}
            onMobileUploadClick={() => setMobileUploadModalOpen(true)}
            onFileSelect={handleFileSelect}
          />
        </div>
      </Dropzone>

      <MobileUploadModal
        opened={mobileUploadModalOpen}
        onClose={() => setMobileUploadModalOpen(false)}
        onFilesReceived={openAddedFiles}
      />
    </Container>
  );
};

export default LandingPage;
