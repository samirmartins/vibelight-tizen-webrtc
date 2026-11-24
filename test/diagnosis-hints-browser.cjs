'use strict';
// Diagnosis suggestions and record selection of WASM 4.0.7 over the real shell in Chromium.
process.env.VIBELIGHT_BROWSER_FIXTURE='diagnosis-hints.fixture.html';
process.env.MOONLIGHT_TEST_OUTPUT??=require('node:path').join(__dirname,'../../local-data/evidence/diagnosis-hints');
require('./app-shell-browser.cjs');
