'use strict';
// Shortcuts and Type text in the stream menu (WASM 4.0.7) over the real page in Chromium.
process.env.VIBELIGHT_BROWSER_FIXTURE='stream-menu-submenus.fixture.html';
process.env.MOONLIGHT_TEST_OUTPUT??=require('node:path').join(__dirname,'../../local-data/evidence/stream-menu-submenus');
require('./app-shell-browser.cjs');
