// Fake org.gnome.SessionManager with just Reboot(). Like gnome-session, it
// only answers once the restart dialog would have been answered.
//
//   gjs -m /opt/harness/fake-session.js
//
// Logs each call to $HARNESS_RUN/reboot.log, then waits for a word in
// $HARNESS_RUN/reboot.answer:
//   cancel  the G_IO_ERROR_CANCELLED gnome-session returns
//   fail    some other error
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

const RUN = GLib.getenv('HARNESS_RUN');
const ANSWER = `${RUN}/reboot.answer`;

const impl = {
    RebootAsync(_params, invocation) {
        const log = Gio.File.new_for_path(`${RUN}/reboot.log`).append_to(Gio.FileCreateFlags.NONE, null);
        log.write_all(new TextEncoder().encode('Reboot\n'), null);
        log.close(null);
        GLib.timeout_add(GLib.PRIORITY_DEFAULT, 100, () => {
            if (!GLib.file_test(ANSWER, GLib.FileTest.EXISTS))
                return GLib.SOURCE_CONTINUE;
            const answer = new TextDecoder().decode(GLib.file_get_contents(ANSWER)[1]).trim();
            GLib.unlink(ANSWER);
            if (answer === 'cancel') {
                invocation.return_error_literal(Gio.io_error_quark(),
                    Gio.IOErrorEnum.CANCELLED, 'Operation was cancelled');
            } else {
                invocation.return_dbus_error('org.gnome.SessionManager.LockedDown', 'Logout has been locked down');
            }
            return GLib.SOURCE_REMOVE;
        });
    },
};
const exported = Gio.DBusExportedObject.wrapJSObject(
    '<node><interface name="org.gnome.SessionManager"><method name="Reboot"/></interface></node>', impl);
exported.export(Gio.DBus.session, '/org/gnome/SessionManager');
Gio.bus_own_name_on_connection(Gio.DBus.session, 'org.gnome.SessionManager',
    Gio.BusNameOwnerFlags.NONE, null, null);
new GLib.MainLoop(null, false).run();
