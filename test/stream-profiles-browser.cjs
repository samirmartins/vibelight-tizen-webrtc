'use strict';
// Streaming profiles (launch, editor, library and settings) of WASM 4.0.7 over the real shell in Chromium.
process.env.VIBELIGHT_BROWSER_FIXTURE='stream-profiles.fixture.html';
process.env.MOONLIGHT_TEST_OUTPUT??=require('node:path').join(__dirname,'../../local-data/evidence/stream-profiles');
require('./app-shell-browser.cjs');
