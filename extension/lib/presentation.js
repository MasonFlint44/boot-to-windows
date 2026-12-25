// SPDX-License-Identifier: GPL-2.0-or-later
//
// Names and wording shared by the menu item and the settings. No GI imports.

export const NAME = 'Boot to Windows';

// Firmware names like "ubuntu" -> "Ubuntu". Names with any capitals are left
// alone ("openSUSE"). Empty names -> null.
export function displayName(description) {
    const name = (description ?? '').trim();
    if (!name)
        return null;
    return name === name.toLowerCase() ? name[0].toUpperCase() + name.slice(1) : name;
}

// Name of the default entry, or null if it has none. Says "Windows" when
// Windows is the default, rather than "Windows Boot Manager".
export function defaultName(state) {
    if (!state.defaultEntry)
        return null;
    if (state.windows?.num === state.defaultEntry.num)
        return 'Windows';
    return displayName(state.defaultEntry.description);
}

// False without UEFI or a Windows entry, and when Windows is the default
// (a normal restart already goes there). The settings page says why.
export function canRestartToWindows(state) {
    return ['ready', 'armed', 'other'].includes(state.status);
}
