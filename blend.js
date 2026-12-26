// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 uofm-matt

/**
 * @param {number} from the value at 0
 * @param {number} to the value at 1
 * @param {number} progress where between them; a swipe can overshoot
 * @returns {number} the value there
 */
export function blend(from, to, progress) {
    return from + (to - from) * Math.min(Math.max(progress, 0), 1);
}

/**
 * @param {object} shell the radius and brightness the shell uses
 * @param {number} blur percent of the shell's blur to keep
 * @param {number} dim percent of the shell's darkening to keep
 * @returns {object} properties for the blur effect, which is off when it
 *   would change nothing, so that it costs nothing
 */
export function scaleBlur(shell, blur, dim) {
    const radius = Math.round(shell.radius * blur / 100);
    const brightness = 1 - (1 - shell.brightness) * dim / 100;
    return {radius, brightness, enabled: radius > 0 || brightness < 1};
}
