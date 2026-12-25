// SPDX-License-Identifier: GPL-2.0-or-later
//
// Settings page: what the firmware will boot next, with a button to undo a
// one-time boot.

import Adw from 'gi://Adw';
import Gtk from 'gi://Gtk';

import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {formatEntry} from './lib/efivars.js';
import {readSnapshot} from './lib/firmware.js';
import {defaultName} from './lib/presentation.js';
import {deriveState, reached} from './lib/state.js';
import {DismissedError, findEfibootmgr, setNextBoot} from './lib/writer.js';

// Row with plain-text title and subtitle. use_markup has to be off before the
// text is set, or GNOME 45-47 shows an empty row for text containing '&'.
function plainRow(title, subtitle) {
    const row = new Adw.ActionRow({use_markup: false});
    row.title = title;
    row.subtitle = subtitle;
    return row;
}

function plainToast(title) {
    const toast = new Adw.Toast({timeout: 0, use_markup: false});
    toast.title = title;
    return toast;
}

export default class BootToWindowsPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        this._window = window;
        this._page = new Adw.PreferencesPage();
        this._group = null;
        window.add(this._page);
        window.connect('close-request', () => {
            this._window = null;
            this._page = null;
            this._group = null;
            return false;
        });
        return this._render();
    }

    async _render() {
        let group;
        try {
            group = this._firmwareGroup(await readSnapshot(), await findEfibootmgr());
        } catch (e) {
            group = new Adw.PreferencesGroup({title: 'Firmware'});
            group.add(plainRow('Status', `Couldn't read the boot variables: ${e.message}`));
        }
        if (!this._page)
            return; // window closed while we were reading
        if (this._group)
            this._page.remove(this._group);
        this._group = group;
        this._page.add(group);
    }

    async _undo(button) {
        button.sensitive = false;
        button.label = 'Waiting…';
        try {
            await setNextBoot('default');
        } catch (e) {
            if (!(e instanceof DismissedError))
                this._window?.add_toast(plainToast(e.message));
        } finally {
            this._render();
        }
    }

    _firmwareGroup(snapshot, efibootmgr) {
        const group = new Adw.PreferencesGroup({title: 'Firmware'});
        const state = deriveState(snapshot);
        const entry = e => (e ? `${e.description} (Boot${formatEntry(e.num)})` : 'None');
        const def = defaultName(state) ?? 'the default';
        const statusText = {
            'unsupported': 'Not booted in UEFI mode',
            'no-windows': 'No Windows Boot Manager entry found',
            'windows-is-default': 'Windows already starts by default',
            'ready': `Next restart starts ${def}`,
            'armed': 'Next restart starts Windows',
            'other': `Next restart starts ${entry(state.bootNext)}`,
        }[state.status];

        // Any one-time boot can be undone from here, even when the menu item
        // is hidden.
        const undo = row => {
            const button = new Gtk.Button({label: `Start ${def}`, valign: Gtk.Align.CENTER});
            button.connect('clicked', () => this._undo(button));
            row.add_suffix(button);
            row.activatable_widget = button;
            return row;
        };
        const pending = state.status !== 'unsupported' && state.defaultEntry !== null &&
            !reached(state, 'default');
        const status = plainRow('Status', statusText);
        group.add(pending && ['armed', 'other'].includes(state.status) ? undo(status) : status);
        if (state.status === 'unsupported')
            return group;
        if (pending && !['armed', 'other'].includes(state.status))
            group.add(undo(plainRow('Next restart', `${entry(state.bootNext)}, once`)));

        group.add(plainRow('Windows entry', entry(state.windows)));
        group.add(plainRow('Default entry', entry(state.defaultEntry)));
        if (snapshot.problems.length > 0)
            group.add(plainRow('Skipped (unreadable)', snapshot.problems.join('\n')));
        group.add(plainRow('efibootmgr',
            efibootmgr ?? 'Not found. Install the efibootmgr package.'));
        return group;
    }
}
