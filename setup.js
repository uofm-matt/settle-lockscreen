// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 uofm-matt

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

Gio._promisify(Gio.File.prototype, 'load_contents_async');
Gio._promisify(Gio.DBusConnection.prototype, 'call');

const NEW_FRAME = 'new-frame.png';

// The shell has a lock screen only when GDM answers this, as in canLock() in
// the shell's misc/loginManager.js.
async function haveGdm() {
    try {
        await Gio.DBus.system.call('org.gnome.DisplayManager',
            '/org/gnome/DisplayManager/Manager',
            'org.freedesktop.DBus.Properties', 'Get',
            new GLib.Variant('(ss)',
                ['org.gnome.DisplayManager.Manager', 'Version']),
            null, Gio.DBusCallFlags.NONE, -1, null);
        return true;
    } catch {
        return false;
    }
}

/**
 * @param {Gio.Settings} settings the extension's settings
 * @param {string} path the video
 * @returns {string|null} why that video cannot play now, or null
 */
export function whyNotPlaying(settings, path) {
    if (!GLib.file_test(path, GLib.FileTest.IS_REGULAR))
        return `there is no video at ${path}`;

    if (!GLib.find_program_in_path('mpv'))
        return 'mpv is not installed';

    const monitor = Gio.PowerProfileMonitor.dup_default();
    if (monitor.power_saver_enabled &&
        !settings.get_boolean('play-in-power-saver'))
        return 'power saver is on';
    return null;
}

// The user's setup and the extension's files; no shell imports, for prefs.
// With a video of its own, the dark style has its own files and wallpaper,
// and everything here is about one style: the current one, unless given.
export class Setup {
    constructor(settings, dark = null) {
        this._settings = settings;
        this._dark = dark;
        this.interface = new Gio.Settings({
            schema_id: 'org.gnome.desktop.interface',
        });
        this.background = new Gio.Settings({
            schema_id: 'org.gnome.desktop.background',
        });
        this.dataDir = GLib.build_filenamev(
            [GLib.get_user_data_dir(), 'settle-lockscreen']);
    }

    path(name) {
        return GLib.build_filenamev([this.dataDir, name]);
    }

    get hasDarkVideo() {
        return this._settings.get_string('video-path-dark') !== '';
    }

    get isDark() {
        return this.hasDarkVideo && (this._dark ??
            this.interface.get_string('color-scheme') === 'prefer-dark');
    }

    // one setup for each style that has its own video
    get styles() {
        return this.hasDarkVideo
            ? [false, true].map(dark => new Setup(this._settings, dark))
            : [this];
    }

    // The setup of the style that was chosen, or this one without a choice.
    inStyle(dark) {
        return typeof dark === 'boolean' && this.hasDarkVideo
            ? new Setup(this._settings, dark)
            : this;
    }

    // as the shell's own switch sets it
    setStyle(dark) {
        this.interface.set_string('color-scheme',
            dark ? 'prefer-dark' : 'default');
    }

    _stylePath(name, extension) {
        return this.path(`${name}${this.isDark ? '-dark' : ''}.${extension}`);
    }

    get firstFrame() {
        return this._stylePath('first-frame', 'jpg');
    }

    get stopFrame() {
        return this._stylePath('stop-frame', 'png');
    }

    get stateFile() {
        return this._stylePath('state', 'json');
    }

    get newFrame() {
        return this.path(NEW_FRAME);
    }

    get videoPath() {
        if (this.isDark)
            return this._settings.get_string('video-path-dark');

        return this._settings.get_string('video-path') ||
            this.path('clip.mp4');
    }

    // The style's picture. With one video for both styles, the picture the
    // light and the dark wallpaper share, or null.
    get wallpaper() {
        const [light, dark] = ['picture-uri', 'picture-uri-dark'].map(key => {
            const uri = this.background.get_string(key);
            return uri ? Gio.File.new_for_uri(uri).get_path() : null;
        });
        if (this.hasDarkVideo)
            return this.isDark ? dark : light;

        return light === dark ? light : null;
    }

    ownsWallpaper() {
        const path = this.wallpaper;
        return path === this.firstFrame || path === this.stopFrame;
    }

    // Where to resume, or null unless the wallpaper came from this video.
    async resumePosition(cancellable = null) {
        const path = this.wallpaper;
        if (path === this.firstFrame)
            return 0;

        if (path !== this.stopFrame)
            return null;

        let state;
        try {
            const [bytes] = await Gio.File.new_for_path(this.stateFile)
                .load_contents_async(cancellable);
            state = JSON.parse(new TextDecoder().decode(bytes));
        } catch {
            return null;
        }

        return state.clip === this.videoPath && Number.isFinite(state.position)
            ? state.position
            : null;
    }

    async whyIdle() {
        if (!await haveGdm())
            return 'without GDM, GNOME Shell has no lock screen';

        for (const style of this.styles) {
            // eslint-disable-next-line no-await-in-loop
            const why = await style._whyStyleIdle();
            if (why)
                return why;
        }
        return null;
    }

    async _whyStyleIdle() {
        const why = whyNotPlaying(this._settings, this.videoPath);
        if (why)
            return why;

        if (await this.resumePosition() === null) {
            const which = this.isDark ? 'dark' : 'light';
            const wallpaper = this.hasDarkVideo
                ? `the ${which} wallpaper` : 'the wallpaper, light and dark,';
            return `${wallpaper} is neither ` +
                `${this.firstFrame} nor this video's last stop`;
        }
        return null;
    }

    setWallpaper(path) {
        const uri = Gio.File.new_for_path(path).get_uri();
        if (!this.isDark)
            this.background.set_string('picture-uri', uri);
        if (this.isDark || !this.hasDarkVideo)
            this.background.set_string('picture-uri-dark', uri);
    }

    // The new frame becomes the stop frame and the wallpaper. The clip is the
    // one that played, since the setting may have changed since.
    useNewFrame(position, clip) {
        Gio.File.new_for_path(this.newFrame).move(
            Gio.File.new_for_path(this.stopFrame),
            Gio.FileCopyFlags.OVERWRITE, null, null);
        GLib.file_set_contents(this.stateFile,
            JSON.stringify({position, clip}));
        this.setWallpaper(this.stopFrame);
    }
}
