'use strict';
// Library bar and grid navigation of WASM 4.0.7 over the real shell in Chromium.
process.env.VIBELIGHT_BROWSER_FIXTURE='library-navigation.fixture.html';
process.env.MOONLIGHT_TEST_OUTPUT??=require('node:path').join(__dirname,'../../local-data/evidence/library-navigation');
require('./app-shell-browser.cjs');
