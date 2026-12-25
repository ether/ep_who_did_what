'use strict';

// Static regression checks for ether/ep_who_did_what#147. They read the
// plugin's own files instead of requiring them, so they also run in checkouts
// where the plugin dependencies are not installed.

const assert = require('assert').strict;
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', '..', '..', '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

describe(__filename, function () {
  it('declares the pad page hooks next to the legacy timeslider hooks', async function () {
    const epJson = JSON.parse(read('ep.json'));
    const hooks = epJson.parts[0].hooks;
    const expected = [
      'eejsBlock_editbarMenuRight',
      'eejsBlock_editorContainerBox',
      'eejsBlock_scripts',
      'eejsBlock_timesliderScripts',
      'eejsBlock_timesliderEditbarRight',
      'eejsBlock_timesliderBody',
    ];
    for (const hook of expected) {
      assert.equal(hooks[hook], 'ep_who_did_what/index', `hook ${hook} not declared`);
    }
  });

  it('renders the toolbar button as a bare <li> for the existing menu_right list',
      async function () {
        const button = read('templates/button.ejs');
        assert.ok(!/<ul/i.test(button), 'the button template must not carry its own <ul>');
        assert.ok(button.includes('data-key="who_did_what"'));
        assert.ok(button.includes('data-l10n-id="ep_who_did_what.button.title"'));
      });

  it('localizes every report string used by the client script', async function () {
    const script = read('static/js/whoDidWhat.js');
    const locale = JSON.parse(read('locales/en.json'));
    const keys = Array.from(script.matchAll(/'(ep_who_did_what\.[^']+)'/g))
        .map((match) => match[1]);
    assert.ok(keys.length > 0, 'no locale keys referenced by the client script');
    for (const key of keys) {
      assert.ok(Object.prototype.hasOwnProperty.call(locale, key),
          `missing locale key ${key}`);
    }
  });

  it('builds the report URL from the current page location', async function () {
    const script = read('static/js/whoDidWhat.js');
    assert.ok(!script.includes("'./export/whoDidWhat'"),
        'a relative request resolves to /p/export/whoDidWhat on the pad page');
    assert.ok(script.includes('window.location.pathname'));
  });
});
