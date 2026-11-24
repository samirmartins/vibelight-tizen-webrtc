'use strict';
// Wake and play (setting, dialog and flow) of WASM 4.0.7 over the real shell in Chromium.
process.env.VIBELIGHT_BROWSER_FIXTURE='wake-play.fixture.html';
process.env.MOONLIGHT_TEST_OUTPUT??=require('node:path').join(__dirname,'../../local-data/evidence/wake-play');
require('./app-shell-browser.cjs');
