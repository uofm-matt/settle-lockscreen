// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2026 uofm-matt

import {blend, scaleBlur} from '../blend.js';
import {assertEqual} from './assert.js';

const SHELL = {radius: 90, brightness: 0.65};

export const tests = {
    'a blend goes from one value to the other'() {
        assertEqual([0, 0.5, 1].map(at => blend(0, 100, at)), [0, 50, 100],
            'values');
    },

    'a blend stops at its ends'() {
        assertEqual([-0.2, 1.3].map(at => blend(20, 80, at)), [20, 80],
            'values');
    },

    'all of the blur is the shell\'s own'() {
        assertEqual(scaleBlur(SHELL, 100, 100), {...SHELL, enabled: true},
            'properties');
    },

    'none of it turns the effect off'() {
        assertEqual(scaleBlur(SHELL, 0, 0),
            {radius: 0, brightness: 1, enabled: false}, 'properties');
    },

    'darkening alone keeps the effect on'() {
        assertEqual(scaleBlur(SHELL, 0, 100),
            {radius: 0, brightness: 0.65, enabled: true}, 'properties');
    },
};
