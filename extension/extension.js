// SPDX-License-Identifier: GPL-2.0-or-later
//
// Adds "Restart to Windows…" to the power menu in Quick Settings.

import Gio from 'gi://Gio';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import * as SystemActions from 'resource:///org/gnome/shell/misc/systemActions.js';

import {readSnapshot} from './lib/firmware.js';
import {notifyWithAction} from './lib/notify.js';
import {NAME, canRestartToWindows} from './lib/presentation.js';
import {requestRestart} from './lib/restart.js';
import {deriveState} from './lib/state.js';
import {DismissedError, setNextBoot} from './lib/writer.js';

// Right below "Restart…", which comes after "Suspend". Hidden items count too.
const MENU_POSITION = 2;

class RestartToWindows {
    constructor(menu) {
        this._cancellable = new Gio.Cancellable();
        this._available = false;
        this._busy = false;
        this._notification = null;

        this._menu = menu;
        this._item = new PopupMenu.PopupMenuItem('Restart to Windows…');
        this._item.connect('activate', () => this._restart());
        this._menu.addMenuItem(this._item, MENU_POSITION);

        this._systemActions = SystemActions.getDefault();
        this._canRestartId = this._systemActions.connect('notify::can-restart', () => this._sync());
        // Boot entries can change while we're running.
        this._menuOpenId = this._menu.connect('open-state-changed', (_menu, open) => {
            if (open)
                this._refresh();
        });

        this._sync();
        this._refresh();
    }

    destroy() {
        this._cancellable.cancel();
        this._systemActions.disconnect(this._canRestartId);
        this._menu.disconnect(this._menuOpenId);
        this._closeNotification();
        this._item.destroy();
        this._item = null;
        this._menu = null;
        this._systemActions = null;
    }

    async _refresh() {
        try {
            const state = deriveState(await readSnapshot(this._cancellable));
            if (this._cancellable.is_cancelled())
                return;
            this._available = canRestartToWindows(state);
            this._sync();
        } catch (e) {
            if (!this._cancellable.is_cancelled())
                console.error(`${NAME}: reading firmware failed: ${e.message}`);
        }
    }

    _sync() {
        this._item.visible = this._available && this._systemActions.canRestart;
        this._item.setSensitive(!this._busy);
    }

    // Returns true if the next boot is now `target`. Shows its own errors.
    async _setNextBoot(target) {
        this._busy = true;
        this._sync();
        try {
            await setNextBoot(target, this._cancellable);
            return !this._cancellable.is_cancelled();
        } catch (e) {
            if (!this._cancellable.is_cancelled() && !(e instanceof DismissedError))
                Main.notify(NAME, e.message);
            return false;
        } finally {
            this._busy = false;
            if (!this._cancellable.is_cancelled())
                this._sync();
        }
    }

    async _restart() {
        if (this._busy)
            return;
        Main.panel.closeQuickSettings();
        this._closeNotification();
        if (!await this._setNextBoot('windows'))
            return;

        try {
            // GNOME's normal restart dialog.
            await requestRestart(this._cancellable);
        } catch (e) {
            if (this._cancellable.is_cancelled())
                return;
            const canceled = e.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED);
            if (!canceled)
                console.error(`${NAME}: restart failed: ${e.message}`);
            this._offerUndo(canceled ? 'Restart canceled' : "Couldn't restart");
        }
    }

    // Windows is set as the next boot, but we didn't restart.
    _offerUndo(title) {
        this._closeNotification();
        this._notification = notifyWithAction(title,
            'Windows is still set for the next restart.',
            'Undo', () => this._undo());
        this._notificationId = this._notification.connect('destroy',
            () => (this._notification = null));
    }

    _closeNotification() {
        const notification = this._notification;
        if (!notification)
            return;
        notification.disconnect(this._notificationId);
        this._notification = null;
        notification.destroy();
    }

    async _undo() {
        if (this._busy)
            return;
        // Clicking Undo closes the notification, so show it again if the
        // password prompt was dismissed or the write failed.
        if (!await this._setNextBoot('default') && !this._cancellable.is_cancelled())
            this._offerUndo('Not undone');
    }
}

export default class BootToWindowsExtension extends Extension {
    enable() {
        this._quickSettings = Main.panel.statusArea.quickSettings;
        // At login we can get here before GNOME has built the power menu.
        // It adds its indicators once it has, which changes last-child.
        this._indicatorsId = this._quickSettings._indicators.connect('notify::last-child',
            () => this._addItem());
        this._addItem();
    }

    _addItem() {
        const menu = this._quickSettings._system?._systemItem.menu;
        if (!menu)
            return;
        this._stopWaiting();
        this._restartToWindows = new RestartToWindows(menu);
    }

    _stopWaiting() {
        if (this._indicatorsId)
            this._quickSettings._indicators.disconnect(this._indicatorsId);
        this._indicatorsId = null;
    }

    disable() {
        this._stopWaiting();
        this._quickSettings = null;
        this._restartToWindows?.destroy();
        this._restartToWindows = null;
    }
}
