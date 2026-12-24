'use strict';

// Regression checks for the pad page report popup placement (issue
// ether/ep_who_did_what#147): on the pad page the popup must use core's plain
// `.popup` positioning (right side, like #users/#settings), while the legacy
// standalone timeslider page keeps its original markup.

const assert = require('assert').strict;
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', '..', '..', '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

describe(__filename, function () {
  it('uses a dedicated popup template on the pad page', async function () {
    const index = read('index.js');
    assert.ok(index.includes('templates/modalPad.ejs'),
        'eejsBlock_afterEditbar must render the pad page popup template');
    const padPopup = read('templates/modalPad.ejs');
    assert.ok(padPopup.includes('class="whoDidWhat popup"'),
        'the pad page popup must not carry the toolbar-popup class');
    assert.ok(!padPopup.includes('toolbar-popup'));
  });

  it('keeps the legacy standalone timeslider popup as it was', async function () {
    const index = read('index.js');
    assert.ok(index.includes('templates/modal.ejs'),
        'eejsBlock_timesliderBody must keep rendering templates/modal.ejs');
    const legacyPopup = read('templates/modal.ejs');
    assert.ok(legacyPopup.includes('toolbar-popup'));
  });
});
