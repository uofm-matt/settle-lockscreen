// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 mordu

// Which style the login screen plays the video of. Its user cannot read the
// session's settings, so the session leaves a file while its style is dark;
// see docs/login-screen.md.

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {Setup} from './setup.js';

const DIR = '/var/lib/settle-lockscreen';
const DARK_MARK = `${DIR}/dark`;

/**
 * @returns {boolean} whether the last session was in the dark style. Only the
 * file's presence counts: a user wrote it, so nothing in it is read.
 */
export function wasDark() {
    return GLib.file_test(DARK_MARK, GLib.FileTest.EXISTS);
}

function canWrite() {
    try {
        return Gio.File.new_for_path(DIR).query_info('access::can-write',
            Gio.FileQueryInfoFlags.NONE, null)
            .get_attribute_boolean('access::can-write');
    } catch {
        // not set up
        return false;
    }
}

function markStyle(dark) {
    if (dark === wasDark() || !canWrite())
        return;

    const mark = Gio.File.new_for_path(DARK_MARK);
    if (dark)
        mark.create(Gio.FileCreateFlags.NONE, null).close(null);
    else
        mark.delete(null);
}

// Keeps the file in step with the session's style.
export class LoginStyle {
    constructor(settings) {
        this._settings = settings;
        this._setup = new Setup(settings);
        this._setup.interface.connectObject('changed::color-scheme',
            () => this._update(), this);
        settings.connectObject('changed::video-path-dark',
            () => this._update(), this);
        this._update();
    }

    destroy() {
        this._setup.interface.disconnectObject(this);
        this._settings.disconnectObject(this);
        this._setup = null;
        this._settings = null;
    }

    _update() {
        try {
            markStyle(this._setup.isDark);
        } catch (error) {
            console.error('Failed to tell the login screen the style:', error);
        }
    }
}
