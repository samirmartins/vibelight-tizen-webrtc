'use strict';
// Wake and play flow of WASM 4.0.7 over the real shell in Chromium.
process.env.VIBELIGHT_BROWSER_FIXTURE='wake-play-flow.fixture.html';
process.env.MOONLIGHT_TEST_OUTPUT??=require('node:path').join(__dirname,'../../local-data/evidence/wake-play-flow');
require('./app-shell-browser.cjs');
