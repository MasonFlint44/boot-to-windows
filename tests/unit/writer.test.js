// SPDX-License-Identifier: GPL-2.0-or-later

import {assert, test} from './harness.js';
import {DismissedError, WriteError, interpretExit} from '../../extension/lib/writer.js';

test('writer: interpretExit maps pkexec outcomes', () => {
    assert.equal(interpretExit(0, ''), null);
    assert.ok(interpretExit(126, '') instanceof DismissedError);
    const denied = interpretExit(127, 'Error executing command as another user: Not authorized');
    assert.ok(denied instanceof WriteError);
    assert.ok(/Not authorized/.test(denied.message));
    const failed = interpretExit(1, 'warning: x\nCould not set BootNext: Input/output error\n');
    assert.equal(failed.message, 'Could not set BootNext: Input/output error', 'last stderr line');
    assert.equal(interpretExit(3, '').message, 'efibootmgr failed with status 3');
});
