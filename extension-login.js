// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 uofm-matt

import Gio from 'gi://Gio';
import St from 'gi://St';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {logErrorUnlessCancelled} from 'resource:///org/gnome/shell/misc/errorUtils.js';

import {Greeter} from './greeter.js';
import {takeFrame} from './handOff.js';
import {LockScreen} from './lockScreen.js';
import {LoginStyle} from './loginStyle.js';
import {Setup} from './setup.js';
import {Timers} from './timing.js';

const LOGIN_SCHEMA = 'org.gnome.shell.extensions.settle-lockscreen.login';
// the shell and its extensions are busy when the desktop appears
const PLAY_ON_DELAY_MS = 1000;

// At login the session shows the login screen's last frame at once: the
// frame is taken, unless takeFrame.js took it before the shell started, and
// if the wallpaper is the extension's, the startup animation does not run.
// With settle-at-end the video then plays on from that frame to its end.
class LoginFrame {
    constructor(settings, lockScreen) {
        this._settings = settings;
        this._lockScreen = lockScreen;
        this._cancellable = new Gio.Cancellable();
        this._timers = new Timers();
        this._startupId = 0;
        this._startup = Promise.withResolvers();
        // a rebuild at a lock is not a login
        if (Main.sessionMode.isLocked)
            return;

        const setup = new Setup(settings);
        // Hack: the startup state is private
        const isLogin = Main.layoutManager._startingUp;
        if (isLogin && setup.ownsWallpaper()) {
            St.Settings.get().inhibit_animations();
            this._startupId = Main.layoutManager.connect('startup-complete',
                () => this._endStartup());
        }
        this._takeFrame(setup, isLogin).catch(error =>
            logErrorUnlessCancelled(error, 'Failed to take the login frame'));
    }

    async _takeFrame(setup, isLogin) {
        const taken = await takeFrame(setup, this._cancellable);
        if (!taken || !isLogin || !this._settings.get_boolean('settle-at-end'))
            return;

        await this._startup.promise;
        // disabling ends the wait too
        if (this._cancellable.is_cancelled())
            return;

        await this._timers.sleep(PLAY_ON_DELAY_MS, this._cancellable);
        this._lockScreen.playOn();
    }

    _endStartup() {
        if (!this._startupId)
            return;

        Main.layoutManager.disconnect(this._startupId);
        this._startupId = 0;
        St.Settings.get().uninhibit_animations();
        this._startup.resolve();
    }

    destroy() {
        this._cancellable.cancel();
        this._timers.clear();
        this._endStartup();
    }
}

// The system install: the lock screen of extension.js, plus the login screen
// and the frame it leaves for the session; see docs/login-screen.md.
export default class SettleLockscreenExtension extends Extension {
    enable() {
        this._parts = [];
        // without GDM the shell has no lock screen, see main.js
        if (!Main.screenShield)
            return;

        const settings = this.getSettings();
        if (Main.sessionMode.isGreeter) {
            const login = this.getSettings(LOGIN_SCHEMA);
            this._parts.push(new Greeter(settings, login));
        } else {
            const lockScreen = new LockScreen(settings);
            this._parts.push(lockScreen);
            this._parts.push(new LoginFrame(settings, lockScreen));
            this._parts.push(new LoginStyle(settings));
        }
    }

    // The video plays behind the lock screen and slows to a stop after the
    // unlock, so the extension runs in user as well; it connects no keyboard
    // signals. A disable during a lock drops the video, and the next enable
    // starts it again from the wallpaper's frame, still in unlock-dialog.
    disable() {
        for (const part of this._parts)
            part.destroy();
        this._parts = [];
    }
}
