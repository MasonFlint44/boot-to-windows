// SPDX-License-Identifier: GPL-2.0-or-later
//
// Notifications with a button. GNOME 46 switched Notification to a params
// object and added a shared system source; 45 only has the old constructor.

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as MessageTray from 'resource:///org/gnome/shell/ui/messageTray.js';

/**
 * @param {string} title
 * @param {string} body
 * @param {string} label  the button's text
 * @param {() => void} callback  called when the button is clicked
 */
export function notifyWithAction(title, body, label, callback) {
    let notification;
    if (MessageTray.getSystemSource) {
        const source = MessageTray.getSystemSource();
        notification = new MessageTray.Notification({source, title, body});
        notification.addAction(label, callback);
        source.addNotification(notification);
    } else {
        const source = new MessageTray.SystemNotificationSource();
        Main.messageTray.add(source);
        notification = new MessageTray.Notification(source, title, body);
        notification.addAction(label, callback);
        // 45 only has buttons on the banner, not in the notification list.
        notification.connect('activated', () => callback());
        source.showNotification(notification);
    }
    return notification;
}
