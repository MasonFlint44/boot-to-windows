# shellcheck shell=bash
# shellcheck disable=SC2016  # eval '…' conditions expand later, on purpose
# SPDX-License-Identifier: GPL-2.0-or-later
#
# Integration suite for the real extension, run inside a real headless GNOME
# Shell. Sourced by session.sh after the shell is READY; set -e is on.
#
#   ./run.sh <45..50> ../../extension tests/suite.sh
#
# Default fixture: Boot0000 "ubuntu" (default), Boot0001 "Windows Boot Manager",
# no BootNext.

# Fail fast if the fake firmware didn't mount: every later step depends on it.
[ -f "$(efivar_path Boot0001)" ] || fail "fixture efivars missing at $EFIVARS (see the harness warning above)"

MENU='Main.panel.statusArea.quickSettings._system._systemItem.menu'
ITEMS="$MENU._getMenuItems()"
ITEM="$ITEMS.find(i => i.label?.text === 'Restart to Windows…')"
E="Main.extensionManager.lookup('$EXT_UUID').stateObj._restartToWindows"
notes_js() { printf '%s' "Main.messageTray.getSources().flatMap(s => s.notifications).filter(n => n.title === '$1')"; }
CANCELED=$(notes_js 'Restart canceled')
ERRORS=$(notes_js 'Boot to Windows')

js_is()     { [ "$(shellctl eval "$1")" = "$2" ]; }
wait_js()   { wait_until "${4:-10}" js_is "$1" "$2" || fail "$3: $1 is $(shellctl eval "$1"), not $2"; pass "$3"; }
activate()  { shell_eval "$ITEM.activate(null)" >/dev/null; }
open_menu() { shell_eval "Main.panel.statusArea.quickSettings.menu.open(false), $MENU.open(false), null" >/dev/null; }
close_menu(){ shell_eval "$MENU.close(false), Main.panel.statusArea.quickSettings.menu.close(false), null" >/dev/null; }
idle()      { wait_js "$E._busy" false "write finished"; }
reboots()   { wc -l < "$HARNESS_RUN/reboot.log"; }
reboots_are() { [ "$(reboots)" = "$1" ]; }
answer()    { echo "$1" > "$HARNESS_RUN/reboot.answer.tmp"; mv "$HARNESS_RUN/reboot.answer.tmp" "$HARNESS_RUN/reboot.answer"; }
# Click the notification's button. 45's actions are plain {label, callback}.
undo()      { shell_eval "(n => { const a = n.actions[0]; if (a.activate) a.activate(); else { a.callback(); n.destroy(); } })(${1}[0]), null" >/dev/null; }

# There's no gnome-session or logind here: fake the restart call, and tell the
# shell that restarting is allowed.
: > "$HARNESS_RUN/reboot.log"
gjs -m /opt/harness/fake-session.js & FAKE_SESSION=$!
trap 'kill $FAKE_SESSION 2>/dev/null' EXIT
set_can_restart() {
    shell_eval "(async () => {
        const sa = (await import('resource:///org/gnome/shell/misc/systemActions.js')).getDefault();
        Object.defineProperty(sa, 'canRestart', {get: () => $1, configurable: true});
        sa.notify('can-restart');
    })(), null" >/dev/null
}

log_mark

log "1. loads with one item, right below Restart…"
assert_ext_active
wait_js "$ITEM.visible" false "hidden while restarting isn't allowed"
set_can_restart true
wait_js "$ITEM.visible" true "shown once it is"
assert_eq "$(shell_eval "$ITEMS.filter(i => i.label?.text === 'Restart to Windows…').length")" 1 "exactly one item"
assert_eq "$(shell_eval "$ITEMS.slice(0, 4).map(i => i.label.text)")" '["Suspend","Restart…","Restart to Windows…","Power Off…"]' "menu order"
assert_eq "$(pkexec_calls)" "" "no command run just by loading"

log "2. click: password, BootNext, restart dialog"
open_menu
activate
wait_until 10 reboots_are 1 || fail "restart dialog never requested"
assert_eq "$(bootnext)" 0001 "BootNext = Windows entry before the restart"
assert_eq "$(pkexec_calls)" "/usr/bin/efibootmgr --bootnext 0001" "pkexec argv"
assert_eq "$(shell_eval 'Main.panel.statusArea.quickSettings.menu.isOpen')" false "Quick Settings closed"

log "3. a dialog left open past D-Bus's default 25 s timeout isn't a failure"
sleep 28
assert_eq "$(shell_eval "$(notes_js "Couldn\\'t restart").length")" 0 "no error"
assert_eq "$(shell_eval "$CANCELED.length")" 0 "not taken as canceled"

log "4. canceling the restart offers to undo"
answer cancel
wait_js "$CANCELED.length" 1 "notification shown"
assert_eq "$(shell_eval "${CANCELED}[0].actions.map(a => a.label ?? a._label)")" '["Undo"]' "with an Undo button"
assert_eq "$(bootnext)" 0001 "Windows still set until then"

log "5. dismissing the password while undoing keeps the offer"
shim_reset; pkexec_mode dismiss
undo "$CANCELED"
AGAIN=$(notes_js 'Not undone')
wait_js "$AGAIN.length" 1 "offered again"
assert_eq "$(shell_eval "$CANCELED.length")" 0 "old notification gone"
assert_eq "$(bootnext)" 0001 "BootNext untouched"

log "6. undo points BootNext at the default (no --delete-bootnext)"
shim_reset
undo "$AGAIN"
wait_until 10 eval '[ "$(bootnext)" = 0000 ]' || fail "never undone"
idle
assert_eq "$(pkexec_calls)" "/usr/bin/efibootmgr --bootnext 0000" "pkexec argv"
assert_eq "$(shell_eval "$AGAIN.length")" 0 "notification gone"

log "7. trying again after a cancel needs no second password"
shim_reset
activate; wait_until 10 reboots_are 2 || fail "no restart"
answer cancel; wait_js "$CANCELED.length" 1 "canceled"
shim_reset
activate; wait_until 10 reboots_are 3 || fail "no restart"
assert_eq "$(pkexec_calls)" "" "already set, so no pkexec"
assert_eq "$(shell_eval "$CANCELED.length")" 0 "old notification gone"

log "8. the restart fails for another reason: says so, offers undo"
answer fail
FAILED=$(notes_js "Couldn\\'t restart")
wait_js "$FAILED.length" 1 "notification shown"
log_mark                                  # that failure is logged on purpose
undo "$FAILED"
wait_until 10 eval '[ "$(bootnext)" = 0000 ]' || fail "never undone"
idle

log "9. dismissing the password: no write, no restart, no notification"
before=$(shell_eval "$ERRORS.length")
shim_reset; pkexec_mode dismiss
activate; idle
assert_eq "$(bootnext)" 0000 "BootNext untouched"
assert_eq "$(efibootmgr_calls)" "" "efibootmgr never ran"
assert_eq "$(reboots)" 3 "no restart"
assert_eq "$(shell_eval "$ERRORS.length")" "$before" "no notification"
assert_eq "$(shell_eval "$ITEM.sensitive")" true "clickable again"

log "10. not authorized, or efibootmgr fails: notification, no restart"
shim_reset; pkexec_mode deny
activate
wait_js "$ERRORS.some(n => /Not authorized/.test(n.body ?? n.bannerBodyText))" true "says not authorized"
idle
shim_reset; efibootmgr_mode fail
activate
wait_js "$ERRORS.some(n => /Input.output error/.test(n.body ?? n.bannerBodyText))" true "says why efibootmgr failed"
idle
assert_eq "$(reboots)" 3 "no restart"

log "11. several clicks while busy run one write and one restart"
shim_reset; pkexec_mode slow
shell_eval "($ITEM.activate(null), $ITEM.activate(null), $ITEM.activate(null), null)" >/dev/null
assert_eq "$(shell_eval "$ITEM.sensitive")" false "greyed out while busy"
wait_until 10 reboots_are 4 || fail "no restart"
sleep 1
assert_eq "$(wc -l < "$HARNESS_RUN/pkexec.log")" 1 "one pkexec call"
assert_eq "$(reboots)" 4 "one restart"
answer cancel; wait_js "$CANCELED.length" 1 "canceled"
shim_reset; undo "$CANCELED"; wait_until 10 eval '[ "$(bootnext)" = 0000 ]' || fail "never undone"
idle

log "12. nothing to switch to: item hidden, comes back when it applies"
efivar_write BootOrder "$(u16list_hex 0001,0000)"   # Windows already default
open_menu; wait_js "$ITEM.visible" false "hidden when Windows is the default"; close_menu
efivar_write BootOrder "$(u16list_hex 0000,0001)"
efivar_delete Boot0001                               # no Windows at all
sleep 0.5
open_menu; wait_js "$ITEM.visible" false "hidden with no Windows"; close_menu
efivar_boot_entry 0001 'Windows Boot Manager' '\EFI\Microsoft\Boot\bootmgfw.efi'
mkdir "$(efivar_path Boot0004)"                      # a directory can't be read as a variable
open_menu; wait_js "$ITEM.visible" true "back, despite an unreadable entry"; close_menu

log "13. settings page: status, unreadable entries, nothing to undo"
rows=$(prefs_probe)
assert_contains "$rows" '"title":"Status","subtitle":"Next restart starts Ubuntu"' "status"
assert_contains "$rows" '"title":"Skipped (unreadable)","subtitle":"Boot0004: ' "unreadable entry listed"
assert_contains "$rows" '"title":"efibootmgr","subtitle":"/usr/bin/efibootmgr"' "efibootmgr found"
case $rows in *'"button"'*) fail "undo offered with nothing to undo: $rows" ;; esac
pass "no button"
rmdir "$(efivar_path Boot0004)"

log "14. settings page undoes Windows, and other tools' one-time boots"
efivar_write BootNext "$(u16le 0001)"
shim_reset; pkexec_mode deny
rows=$(prefs_probe 'Start Ubuntu')
assert_contains "$rows" '{"toast":"Not authorized' "error shown"
assert_contains "$rows" '"button":"Start Ubuntu"' "button usable again"
shim_reset
rows=$(prefs_probe 'Start Ubuntu')
assert_eq "$(bootnext)" 0000 "BootNext = default"
assert_contains "$rows" '"subtitle":"Next restart starts Ubuntu"' "page updated"
efivar_boot_entry 0003 'UEFI:CD/DVD Drive' '\EFI\Boot\bootx64.efi'
efivar_write BootOrder "$(u16list_hex 0001,0000)"   # Windows is the default: item hidden
efivar_write BootNext "$(u16le 0003)"
assert_contains "$(prefs_probe)" '"title":"Next restart","subtitle":"UEFI:CD/DVD Drive (Boot0003), once"' "pending boot shown"
prefs_probe 'Start Windows' >/dev/null
assert_eq "$(bootnext)" 0001 "BootNext = the default (Windows, here)"
efivar_write BootOrder "$(u16list_hex 0000,0001)"
efivar_write BootNext "$(u16le 0000)"
efivar_delete Boot0003

log "15. disable mid-write: no errors, no restart afterwards"
open_menu; wait_js "$ITEM.visible" true "item back"; close_menu
shim_reset; pkexec_mode slow
activate
ext_disable "$EXT_UUID"; wait_ext_state "$EXT_UUID" INACTIVE
sleep 4                                  # let the slow pkexec finish
assert_eq "$(shell_eval "$ITEMS.some(i => i.label?.text === 'Restart to Windows…')")" false "item gone"
assert_eq "$(reboots)" 4 "no restart"
efivar_write BootNext "$(u16le 0000)"
shim_reset

log "16. disable while the restart dialog is open, and with an undo offer showing"
ext_enable "$EXT_UUID"; wait_ext_state "$EXT_UUID" ACTIVE
wait_js "$ITEM.visible" true "item back"
activate; wait_until 10 reboots_are 5 || fail "no restart"
ext_disable "$EXT_UUID"; wait_ext_state "$EXT_UUID" INACTIVE
answer cancel; sleep 1
assert_eq "$(shell_eval "$CANCELED.length")" 0 "nothing shown after disable"
ext_enable "$EXT_UUID"; wait_ext_state "$EXT_UUID" ACTIVE
wait_js "$ITEM.visible" true "item back"
activate; wait_until 10 reboots_are 6 || fail "no restart"
answer cancel; wait_js "$CANCELED.length" 1 "undo offered"
ext_disable "$EXT_UUID"; wait_ext_state "$EXT_UUID" INACTIVE
assert_eq "$(shell_eval "$CANCELED.length")" 0 "notification removed on disable"

log "17. disable/enable cycles leave exactly one item, and GNOME's own intact"
for i in 1 2 3; do
    ext_enable "$EXT_UUID"; wait_ext_state "$EXT_UUID" ACTIVE
    assert_eq "$(shell_eval "$ITEMS.filter(i => i.label?.text === 'Restart to Windows…').length")" 1 "cycle $i: one item"
    ext_disable "$EXT_UUID"; wait_ext_state "$EXT_UUID" INACTIVE
    assert_eq "$(shell_eval "$ITEMS.slice(0, 3).map(i => i.label.text)")" '["Suspend","Restart…","Power Off…"]' "cycle $i: gone"
done

log "18. clean logs"
assert_eq "$(shellctl errors "$EXT_UUID")" "" "GetExtensionErrors empty"
assert_no_log_errors
if grep -n "already disposed" "$HARNESS_RUN/shell.log"; then
    fail "disposed-object warnings in the shell log"
fi
pass "no disposed-object warnings"
