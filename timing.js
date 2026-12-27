// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 uofm-matt

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

export class Timers {
    constructor() {
        // id -> reject of the sleep waiting on it, or null
        this._sources = new Map();
    }

    after(delay, callback) {
        const id = GLib.timeout_add_once(GLib.PRIORITY_DEFAULT, delay, () => {
            this._sources.delete(id);
            callback();
        });
        this._sources.set(id, null);
        return id;
    }

    remove(id) {
        if (this._sources.has(id)) {
            GLib.source_remove(id);
            const reject = this._sources.get(id);
            if (reject) {
                reject(new GLib.Error(Gio.IOErrorEnum,
                    Gio.IOErrorEnum.CANCELLED, 'Operation was cancelled'));
            }
            this._sources.delete(id);
        }
    }

    // Rejects when the timer is removed or the cancellable is cancelled.
    sleep(delay, cancellable) {
        const {promise, resolve, reject} = Promise.withResolvers();
        const id = this.after(delay, resolve);
        this._sources.set(id, reject);
        const cancelId = cancellable.connect(() => this.remove(id));
        return promise.finally(() => cancellable.disconnect(cancelId));
    }

    clear() {
        for (const id of [...this._sources.keys()])
            this.remove(id);
    }
}

// how far before the clip's end a stop aims, so that it does not slip past
const END_MARGIN_MS = 100;

/**
 * @param {number} position where the clip is, in seconds
 * @param {number} duration the clip's length, in seconds
 * @param {number} delay the shortest time to play on, in ms
 * @param {number} ramp how long the slow-down takes, in ms
 * @returns {number} how long to play on, in ms, for the slow-down to stop at
 *   the clip's end; one more round if this end is too close
 */
export function delayToEnd(position, duration, delay, ramp) {
    const round = duration * 1000;
    if (!(round > 0))
        return delay;

    // slowing evenly to a stop covers half of what full speed would
    const left = round - position * 1000 - ramp / 2 - END_MARGIN_MS;
    return left + Math.max(Math.ceil((delay - left) / round), 0) * round;
}

// Playing time while the display is on, spent once across pauses.
export class Budget {
    constructor(allowance, onSpent) {
        this._left = allowance;
        this._onSpent = onSpent;
        this._id = 0;
        this._started = 0;
    }

    run() {
        this.pause();
        this._started = GLib.get_monotonic_time();
        const left = Math.max(this._left, 0);
        this._id = GLib.timeout_add_once(GLib.PRIORITY_DEFAULT, left, () => {
            this._id = 0;
            this._onSpent();
        });
    }

    pause() {
        if (this._id) {
            GLib.source_remove(this._id);
            this._id = 0;
            this._left -= (GLib.get_monotonic_time() - this._started) / 1000;
        }
    }
}
