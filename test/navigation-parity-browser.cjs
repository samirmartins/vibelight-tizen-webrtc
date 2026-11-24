'use strict';
// Navigation behaviors of WASM 4.0.7 (settings, dialogs, library) over the real shell in Chromium.
process.env.VIBELIGHT_BROWSER_FIXTURE='navigation-parity.fixture.html';
process.env.MOONLIGHT_TEST_OUTPUT??=require('node:path').join(__dirname,'../../local-data/evidence/navigation-parity');
require('./app-shell-browser.cjs');
