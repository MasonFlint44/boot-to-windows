// SPDX-License-Identifier: GPL-2.0-or-later

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

Gio._promisify(Gio.DBusConnection.prototype, 'call');

/**
 * Open GNOME's restart dialog. Rejects with Gio.IOErrorEnum.CANCELLED if the
 * user cancels it.
 *
 * The shell's SystemActions.activateRestart() makes the same call but doesn't
 * return the result. The reply only comes once the dialog is answered, so
 * this can't use the default 25 second timeout.
 */
export async function requestRestart(cancellable) {
    await Gio.DBus.session.call(
        'org.gnome.SessionManager', '/org/gnome/SessionManager',
        'org.gnome.SessionManager', 'Reboot', null, null,
        Gio.DBusCallFlags.NONE, GLib.MAXINT32, cancellable);
}
