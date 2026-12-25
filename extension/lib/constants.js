// SPDX-License-Identifier: GPL-2.0-or-later

// GUID of the global variables (BootNext, BootOrder, Boot####).
export const EFI_GLOBAL_GUID = '8be4df61-93ca-11d2-aa0d-00e098032b8c';

export const EFIVARS_DIR = '/sys/firmware/efi/efivars';

// /usr/bin on Debian/Ubuntu, /usr/sbin elsewhere. Full paths, because $PATH
// can point at files a user can change and this runs as root.
export const EFIBOOTMGR_CANDIDATES = [
    '/usr/bin/efibootmgr',
    '/usr/sbin/efibootmgr',
];
