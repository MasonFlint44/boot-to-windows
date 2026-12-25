// SPDX-License-Identifier: GPL-2.0-or-later
//
// Changes BootNext with "pkexec efibootmgr --bootnext", which asks for an
// admin password. This is the only command the extension runs.
//
// We don't go by the exit code alone. After every write we re-read the
// firmware and check what it says.

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {EFIBOOTMGR_CANDIDATES} from './constants.js';
import {formatEntry} from './efivars.js';
import {readSnapshot} from './firmware.js';
import {deriveState, reached, targetEntry} from './state.js';

Gio._promisify(Gio.Subprocess.prototype, 'communicate_utf8_async');
Gio._promisify(Gio.File.prototype, 'query_info_async');

// See pkexec(1).
const PKEXEC_DISMISSED = 126;
const PKEXEC_NOT_AUTHORIZED = 127;

// The user closed the password dialog. Not worth showing an error for.
export class DismissedError extends Error {
    constructor() {
        super('Authentication dismissed');
        this.name = 'DismissedError';
    }
}

export class WriteError extends Error {
    constructor(message) {
        super(message);
        this.name = 'WriteError';
    }
}

// Path of efibootmgr, or null if it isn't installed.
export async function findEfibootmgr(cancellable = null) {
    for (const path of EFIBOOTMGR_CANDIDATES) {
        try {
            // eslint-disable-next-line no-await-in-loop
            await Gio.File.new_for_path(path).query_info_async(
                'standard::type', Gio.FileQueryInfoFlags.NONE,
                GLib.PRIORITY_DEFAULT, cancellable);
            return path;
        } catch (e) {
            if (!e.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.NOT_FOUND))
                throw e;
        }
    }
    return null;
}

export function interpretExit(status, stderr) {
    if (status === 0)
        return null;
    if (status === PKEXEC_DISMISSED)
        return new DismissedError();
    if (status === PKEXEC_NOT_AUTHORIZED)
        return new WriteError('Not authorized to change the next boot');
    const detail = (stderr || '').trim().split('\n').pop();
    return new WriteError(detail || `efibootmgr failed with status ${status}`);
}

// Rejects with DismissedError or WriteError on failure. Cancelling kills
// pkexec, which also closes its password dialog.
async function writeBootNext(efibootmgr, num, cancellable) {
    const proc = Gio.Subprocess.new(
        ['pkexec', efibootmgr, '--bootnext', formatEntry(num)],
        Gio.SubprocessFlags.STDOUT_SILENCE | Gio.SubprocessFlags.STDERR_PIPE);
    const onCancel = cancellable?.connect(() => proc.force_exit());
    try {
        const [, stderr] = await proc.communicate_utf8_async(null, null);
        const err = interpretExit(proc.get_exit_status(), stderr);
        if (err)
            throw err;
    } finally {
        if (onCancel)
            cancellable.disconnect(onCancel);
    }
}

/**
 * Point the next boot at Windows or at the usual default. Does nothing (and
 * asks for no password) if it's already there.
 *
 * @param {'windows'|'default'} target
 * @param {Gio.Cancellable|null} cancellable
 */
export async function setNextBoot(target, cancellable = null) {
    const before = deriveState(await readSnapshot(cancellable));
    if (reached(before, target))
        return;

    const num = targetEntry(before, target);
    const efibootmgr = await findEfibootmgr(cancellable);
    if (!efibootmgr)
        throw new WriteError('efibootmgr is not installed');
    await writeBootNext(efibootmgr, num, cancellable);

    const after = deriveState(await readSnapshot(cancellable));
    if (!reached(after, target)) {
        throw new WriteError(target === 'windows'
            ? "Couldn't set Windows as the next boot"
            : "Couldn't reset the next boot");
    }
}
