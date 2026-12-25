<img src="docs/icon.svg" width="96" height="96" alt="">

# Boot to Windows

Adds "Restart to Windows…" to GNOME's power menu on UEFI dual-boot PCs. It
restarts into Windows once. The restart after that goes back to your usual
system. GRUB and your boot order aren't touched.

It asks for an administrator password, then opens GNOME's normal restart
dialog. If you cancel the restart there, a notification offers to undo it,
since Windows is still set for the next restart. The settings page can undo it
too, and shows what the firmware will boot next.

The menu item is hidden if there's no Windows entry, or if Windows already
starts by default.

## Install

From [extensions.gnome.org](https://extensions.gnome.org) once it's listed
there, or download the zip from a
[GitHub release](https://github.com/MasonFlint44/boot-to-windows/releases):

```sh
gnome-extensions install boot-to-windows@masonflint.com.shell-extension.zip
```

On Wayland, log out and back in, then enable it in the Extensions app.

## How it works

UEFI has a variable called `BootNext`. If it's set, the firmware boots that
entry once and then deletes it. The extension:

1. Reads `BootNext`, `BootOrder` and the `Boot####` entries from
   `/sys/firmware/efi/efivars`. Anyone can read these, so no password is
   needed just to check.
2. Finds the Windows Boot Manager entry by its name or by its loader path
   (`\EFI\Microsoft\Boot\bootmgfw.efi`). It looks it up again every time, in
   case the entries got renumbered.
3. Sets `BootNext` with `pkexec`, then reads the firmware again to check the
   change took.

To undo it, it points `BootNext` at your default entry instead of deleting it.
That has the same effect, and works around a bug in efibootmgr 18 that breaks
`--delete-bootnext` ([fixed upstream][ebm-fix] but not released yet).

`pkexec efibootmgr --bootnext` is the only command the extension runs.

[ebm-fix]: https://github.com/rhboot/efibootmgr/commit/0ca99d4

## Upgrading from 1.x

One-click mode, which skipped the password, is gone. If you had it on, its
helper is still installed but no longer used. To remove it:

```sh
sudo rm -rf /usr/local/libexec/boot-to-windows
sudo rm -f /usr/share/polkit-1/actions/com.masonflint.BootToWindows.set-next-boot.policy \
           /usr/share/polkit-1/rules.d/50-com.masonflint.BootToWindows.rules
```

## Requirements

- A PC booted in UEFI mode, with a Windows Boot Manager entry
- `efibootmgr`
- GNOME Shell 45–50 (see `shell-version` in
  [`metadata.json`](extension/metadata.json)). CI tests each version in a
  real headless GNOME Shell.

## Development

```sh
npm install                       # just eslint; the extension has no dependencies
npm run lint
npm test                          # unit tests (gjs)
tests/integration/test-all.sh     # integration tests, GNOME 45-50 in Docker
tests/integration/test-all.sh 50  # one version
./tools/pack.sh                   # build the zip for extensions.gnome.org
./tools/install-dev.sh            # install into your session (log out/in on Wayland)
```

The integration tests run the extension in a real GNOME Shell against fake
firmware variables and fake `pkexec`/`efibootmgr`, so nothing touches real
NVRAM. See [`tests/integration/README.md`](tests/integration/README.md).

In `extension/lib/`, `efivars.js`, `state.js` and `presentation.js` have the
logic with no GI imports, so the unit tests can use them directly.
`firmware.js`, `writer.js`, `restart.js` and `notify.js` talk to the system,
and `extension.js` and `prefs.js` are the UI.

To release: add a dated section to [CHANGELOG.md](CHANGELOG.md), set
`version-name` in `metadata.json` to match, commit, and push a `vX.Y.Z` tag.
The release workflow runs CI and attaches the tested zip to a GitHub release.

## License

GPL-2.0-or-later
