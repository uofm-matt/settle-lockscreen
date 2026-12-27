// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 uofm-matt

import {InjectionManager} from 'resource:///org/gnome/shell/extensions/extension.js';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {UnlockDialog} from 'resource:///org/gnome/shell/ui/unlockDialog.js';

import {blend, scaleBlur} from './blend.js';

// How much of the shell's blur and darkening the lock screen keeps: one
// amount behind the clock, one behind the password, blended in between.
export class LockBlur {
    constructor(settings) {
        this._settings = settings;
        this._dialog = null;
        // each effect with the values the shell gave it
        this._effects = [];

        // Hack: the shell sets its blur here, for a new dialog and again
        // whenever the monitors or the scale change
        const lockBlur = this;
        this._injectionManager = new InjectionManager();
        this._injectionManager.overrideMethod(
            UnlockDialog.prototype, '_updateBackgroundEffects',
            originalMethod => {
                /* eslint-disable no-invalid-this */
                return function (...args) {
                    originalMethod.call(this, ...args);
                    lockBlur.adopt(this);
                };
                /* eslint-enable no-invalid-this */
            });

        const dialog = Main.screenShield._dialog;
        if (dialog instanceof UnlockDialog)
            this.adopt(dialog);
    }

    // Gives a dialog that is still there the shell's own look back.
    destroy() {
        this._injectionManager.clear();
        this._injectionManager = null;

        for (const {effect, radius, brightness} of this._effects)
            effect.set({radius, brightness, enabled: true});
        this._forget();
        this._settings = null;
    }

    _forget() {
        this._dialog?._adjustment.disconnectObject(this);
        this._dialog?.disconnectObject(this);
        this._dialog = null;
        this._effects = [];
    }

    // Scales the shell's values that the dialog's effects have now.
    adopt(dialog) {
        this._forget();
        for (const widget of dialog._backgroundGroup) {
            const effect = widget.get_effect('blur');
            if (effect) {
                const {radius, brightness} = effect;
                this._effects.push({effect, radius, brightness});
            }
        }

        this._dialog = dialog;
        dialog.connectObject('destroy', () => this._forget(), this);
        dialog._adjustment.connectObject('notify::value',
            () => this._apply(), this);
        this._apply();
    }

    _apply() {
        // 0 shows the clock, 1 the password
        const page = this._dialog._adjustment.value;
        const blur = blend(this._settings.get_int('clock-blur'),
            this._settings.get_int('prompt-blur'), page);
        const dim = blend(this._settings.get_int('clock-dim'),
            this._settings.get_int('prompt-dim'), page);
        for (const {effect, ...shell} of this._effects)
            effect.set(scaleBlur(shell, blur, dim));
    }
}
