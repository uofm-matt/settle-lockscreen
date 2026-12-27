// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 uofm-matt

import Shell from 'gi://Shell';
import St from 'gi://St';

import * as Background from 'resource:///org/gnome/shell/ui/background.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {UnlockDialog} from 'resource:///org/gnome/shell/ui/unlockDialog.js';

// as in the shell's ui/unlockDialog.js
const BLUR_BRIGHTNESS = 0.65;
const BLUR_RADIUS = 90;

// Some extensions, such as Blur my Shell, replace the lock screen's wallpaper
// with a still picture, and then the video has nowhere to go. This puts the
// shell's own kind of background over that picture. It stays until the dialog
// is gone, since the video leaves its last frame there.
export class LockBackground {
    constructor() {
        this._dialog = null;
        this._parts = [];
    }

    // Returns the dialog if it was given backgrounds, else null.
    ensure() {
        // Hack: the dialog and its managers are private
        const dialog = Main.screenShield._dialog;
        if (!(dialog instanceof UnlockDialog) || dialog._bgManagers.length > 0)
            return null;

        this._forget();
        this._dialog = dialog;
        dialog.connectObject('destroy', () => this._forget(), this);
        const {scaleFactor} = St.ThemeContext.get_for_stage(global.stage);
        this._parts = Main.layoutManager.monitors.map((monitor, index) => {
            const widget = new St.Widget({
                style_class: 'screen-shield-background',
                x: monitor.x,
                y: monitor.y,
                width: monitor.width,
                height: monitor.height,
                effect: new Shell.BlurEffect({
                    name: 'blur',
                    brightness: BLUR_BRIGHTNESS,
                    radius: BLUR_RADIUS * scaleFactor,
                }),
            });
            dialog._backgroundGroup.add_child(widget);
            const manager = new Background.BackgroundManager({
                container: widget,
                monitorIndex: index,
                controlPosition: false,
            });
            // where whoever rebuilds the backgrounds destroys it
            dialog._bgManagers.push(manager);
            return {widget, manager};
        });
        return dialog;
    }

    _forget() {
        this._dialog?.disconnectObject(this);
        this._dialog = null;
        this._parts = [];
    }

    // Shows the other extension's picture again.
    destroy() {
        const dialog = this._dialog;
        for (const {widget, manager} of this._parts) {
            const index = dialog._bgManagers.indexOf(manager);
            // gone already if the backgrounds were rebuilt
            if (index < 0)
                continue;

            dialog._bgManagers.splice(index, 1);
            manager.destroy();
            widget.destroy();
        }
        this._forget();
    }
}
