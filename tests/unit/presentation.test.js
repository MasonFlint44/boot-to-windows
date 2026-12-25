// SPDX-License-Identifier: GPL-2.0-or-later

import {assert, test} from './harness.js';
import {UBUNTU, WINDOWS, dualBoot, firmwareFiles} from './fixtures.js';
import {snapshotFromFiles} from '../../extension/lib/efivars.js';
import {canRestartToWindows, defaultName, displayName} from '../../extension/lib/presentation.js';
import {deriveState} from '../../extension/lib/state.js';

const stateOf = files => deriveState(snapshotFromFiles(true, files));

test('presentation: displayName', () => {
    assert.equal(displayName('ubuntu'), 'Ubuntu');
    assert.equal(displayName(' debian '), 'Debian');
    assert.equal(displayName('openSUSE'), 'openSUSE');
    assert.equal(displayName('Linux Boot Manager'), 'Linux Boot Manager');
    assert.equal(displayName('UEFI:CD/DVD Drive'), 'UEFI:CD/DVD Drive');
    assert.equal(displayName(''), null);
    assert.equal(displayName(undefined), null);
});

test('presentation: defaultName says Windows when Windows is the default', () => {
    assert.equal(defaultName(stateOf(firmwareFiles({entries: {0: WINDOWS, 2: UBUNTU}, order: [0, 2]}))), 'Windows');
    assert.equal(defaultName(stateOf(dualBoot())), 'Ubuntu');
    assert.equal(defaultName(stateOf(firmwareFiles({entries: {0: WINDOWS}, order: []}))), null);
});

test('presentation: offered whatever the next boot is set to', () => {
    for (const next of [null, 0, 2, 3])
        assert.ok(canRestartToWindows(stateOf(dualBoot({next}))), `BootNext ${next}`);
});

test('presentation: not offered when there is nothing to switch to', () => {
    assert.ok(!canRestartToWindows(stateOf(firmwareFiles({entries: {2: UBUNTU}, order: [2]}))), 'no Windows');
    assert.ok(!canRestartToWindows(stateOf(firmwareFiles({entries: {0: WINDOWS, 2: UBUNTU}, order: [0, 2]}))), 'Windows is the default');
    assert.ok(!canRestartToWindows(deriveState(snapshotFromFiles(false, new Map()))), 'no UEFI');
});
