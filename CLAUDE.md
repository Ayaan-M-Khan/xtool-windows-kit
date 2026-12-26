# xtool Windows Kit

Sets up xtool in WSL so a Windows PC can build iPhone apps, and includes Pocket Canvas, a VS Code preview extension.

## Commands

Run from the root unless noted. These worked when this file was written, except where it says "not run" or "fails".

| What | Command | Notes |
|---|---|---|
| Set up a PC | `.\setup.ps1` | Not run. It changes WSL and Windows, so don't run it as a test |
| Check shell scripts | `bash -n linux/setup-ubuntu.sh linux/xtool-kit` | Checks only the first file; run it once per file |
| Check extension code | `node --check extension/extension.js` | Repeat for each file in `extension/lib/` |
| Check the toolchain | `xtool-kit doctor` | Not run. In Ubuntu, after setup |

## Where things are

| Path | What it is |
|---|---|
| `setup.ps1` | The Windows side of setup |
| `linux/` | The Ubuntu side, and the `xtool-kit` command |
| `extension/` | Pocket Canvas, in plain JavaScript with no dependencies |
| `templates/` | Files copied into new apps |
| `examples/GymTracker/` | Stride, the SwiftUI example app |

## Rules

- The kit and the extension have separate versions: `VERSION`, and `extension/package.json` with `extension/CHANGELOG.md`.
- The packaged `.vsix` in `extension/` is tracked. It must match the extension version, so rebuild it only for an extension release.
- If setup changes something new on a PC, add it to "What setup changes on your PC" in the README. Read `SECURITY.md` before changing anything about Apple sign-in or the phone connection.
- Files in `linux/` need LF line endings. `.gitattributes` handles this, so don't override it.
- There are no automated tests, and a full check needs WSL and an iPhone. Say so when you couldn't do it.
