'use strict';
// In-game shortcuts and typed text reaching the PC (WASM 4.0.7) over the real shell in Chromium.
process.env.VIBELIGHT_BROWSER_FIXTURE='stream-input.fixture.html';
process.env.MOONLIGHT_TEST_OUTPUT??=require('node:path').join(__dirname,'../../local-data/evidence/stream-input');
require('./app-shell-browser.cjs');
