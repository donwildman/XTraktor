# Changelog

All notable changes to XTraktor. Versions follow [Semantic Versioning](https://semver.org/).

## [0.4.0] - 2026-12-07

### Added

- macOS version: `bun run dist:mac` builds a `.dmg` and `.zip` for Apple Silicon and for Intel, ad-hoc signed. ffmpeg is not bundled; the app finds Homebrew's ffmpeg even when opened from Finder.
- On macOS the drive list shows every volume in `/Volumes` except the startup disk.
- Traktor collections from a Mac work: a volume name like "Macintosh HD" maps to the startup disk, and other volume names are found in `/Volumes` (or the Linux mount folders).

### Fixed

- After an export on macOS, the `._` AppleDouble files macOS writes on FAT32 sticks are removed.

## [0.3.0] - 2026-12-04

### Added

- Windows version: an installer, `XTraktor-Setup-0.3.0.exe` (built with `bun run dist:win`). ffmpeg is not bundled; the README explains how to install it, and the app warns at startup if it can't find it.
- On Windows the drive list shows USB sticks first, then other drives except the system drive, and Traktor's drive letters are used as they are, or found on another drive letter.

### Fixed

- The Device Library (`export.pdb`) is now edited in a local temporary folder and copied to the stick when the export is done. On a FAT32 stick under Windows, saving it in place failed with "Access is denied" and left the stick without an `export.pdb`.

## [0.2.0] - 2026-12-04

A Windows installer built from the 0.3.0 code (`XTraktor-Setup-0.2.0.exe`) was attached to this release afterwards.

### Added

- Traktor hot cues and memory cues are converted to the stick. Hot cues 1–8 land on pads A–H at the same millisecond, loops keep their length, cue names carry over (Traktor's unnamed "n.n." becomes "Cue 2" and so on), and every hot cue is also a memory cue. Traktor memory cues stay memory cues.
- The conversion follows Rekordbox's own rules for importing a Traktor collection. On a stick Rekordbox converted, it matches Rekordbox's cues exactly on every track whose cues hadn't changed since (81 of 83). `scripts/score-cues.ts` re-runs that comparison.

### Notes

- Cue colours are not carried over; Traktor has no per-cue colour. Fade-in, fade-out and load cues become ordinary cues.
- A track already on the stick keeps its existing analysis files, so tracks exported with 0.1.0 have no cues until they are exported to a fresh stick.

## [0.1.0] - 2026-12-04

First release.

### Added

- Open a Traktor `collection.nml`, tick playlists, and export them to a USB stick.
- Writes both Rekordbox device library formats: OneLibrary (`exportLibrary.db`) and the Device Library (`export.pdb` + `exportExt.pdb`).
- Copies the audio using Rekordbox's file naming, and maps Traktor's Windows drive letters to Linux paths.
- Writes analysis files with Traktor's beatgrid and waveforms (overview, blue, RGB and 3-band), calibrated against Rekordbox's own analysis.
- Adds to an existing Rekordbox export without changing it, asks before replacing a playlist with the same name, and rolls back if an export fails.
- Splash screen and logo; `.deb` installer for Linux Mint, Ubuntu and Debian.

[0.3.0]: https://github.com/donwildman/XTraktor/releases/tag/v0.3.0
[0.2.0]: https://github.com/donwildman/XTraktor/releases/tag/v0.2.0
[0.1.0]: https://github.com/donwildman/XTraktor/releases/tag/v0.1.0
