"""Validate the desktop installers before attaching them to a GitHub release."""

import hashlib
import re
import shutil
import sys
from pathlib import Path


def collect(source: Path, destination: Path, tag: str) -> None:
    if not re.fullmatch(r"v\d+\.\d+\.\d+", tag):
        raise ValueError(f"Invalid version: {tag}")
    destination.mkdir()
    checksums = []
    formats = (
        ("macOS-arm64-DMG", "dmg", "macOS-arm64"),
        ("macOS-x64-DMG", "dmg", "macOS-x64"),
        ("Windows-EXE", "exe", "Windows-x64-setup"),
        ("Windows-MSI", "msi", "Windows-x64"),
    )
    for artifact, extension, label in formats:
        folders = list(source.glob(f"PageWing-PDF-{artifact}-*"))
        if not folders and extension == "msi":
            continue
        (folder,) = folders
        (package,) = folder.rglob(f"*.{extension}")
        manifest = (folder / "SHA256SUMS.txt").read_text(encoding="utf-8-sig")
        with package.open("rb") as stream:
            digest = hashlib.file_digest(stream, "sha256").hexdigest()
        expected = [
            line.split(maxsplit=1)[0].lower()
            for line in manifest.splitlines()
            if line.strip() and Path(line.split(maxsplit=1)[1]).name == package.name
        ]
        if not package.stat().st_size or expected != [digest]:
            raise ValueError(f"Invalid installer or checksum: {package}")
        name = f"PageWing-PDF-{tag[1:]}-{label}.{extension}"
        shutil.copyfile(package, destination / name)
        checksums.append(f"{digest}  {name}\n")
    (destination / "SHA256SUMS.txt").write_text("".join(checksums), encoding="utf-8")


if __name__ == "__main__":
    collect(Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3])
