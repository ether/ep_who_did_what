'use strict';

// Checks for the maintainer review of the pad page report popup:
//  * the popup markup is rendered into #editorcontainerbox (the block core
//    puts #settings/#users in), not into eejsBlock_afterEditbar, so core's
//    `.popup` offsets are measured below the toolbar;
//  * the popup is registered as a core toolbar dropdown by a client hook;
//  * every user-facing string of the client script is an en.json key, and the
//    English fallback in the script matches that key.

const assert = require('assert').strict;
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', '..', '..', '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

// Maps the expressions used in the script's fallback templates to the
// placeholders of the corresponding en.json string.
const FALLBACK_PLACEHOLDERS = {
  '${edit.changeLength}': '{{chars}}',
  '${edit.percent}': '{{percent}}',
  '${rev}': '{{rev}}',
  '${edit.time}': '{{time}}',
  '${edit.authorName}': '{{authorName}}',
  '${actionString}': '{{action}}',
};

describe(__filename, function () {
  it('renders the pad page popup inside #editorcontainerbox', async function () {
    const epJson = JSON.parse(read('ep.json'));
    const part = epJson.parts[0];
    assert.equal(part.hooks.eejsBlock_editorContainerBox, 'ep_who_did_what/index',
        'the popup must be rendered by eejsBlock_editorContainerBox');
    assert.strictEqual(part.hooks.eejsBlock_afterEditbar, undefined,
        'eejsBlock_afterEditbar sits outside #editorcontainerbox and must not be used');

    const index = read('index.js');
    assert.ok(index.includes('exports.eejsBlock_editorContainerBox'),
        'index.js must export the editorContainerBox hook');
    assert.ok(!/^exports\.eejsBlock_afterEditbar/m.test(index),
        'index.js must not export an afterEditbar hook');
    // The template is only rendered by that hook.
    const rendered = index.split('\n').filter((l) => l.includes('templates/modalPad.ejs'));
    assert.equal(rendered.length, 1, 'modalPad.ejs must be rendered exactly once');
  });

  it('keeps the legacy standalone timeslider hooks', async function () {
    const epJson = JSON.parse(read('ep.json'));
    const hooks = epJson.parts[0].hooks;
    const hooksToCheck = [
      'eejsBlock_editbarMenuRight',
      'eejsBlock_scripts',
      'eejsBlock_timesliderScripts',
      'eejsBlock_timesliderEditbarRight',
      'eejsBlock_timesliderBody',
    ];
    for (const hook of hooksToCheck) {
      assert.equal(hooks[hook], 'ep_who_did_what/index', `hook ${hook} not declared`);
    }
    const index = read('index.js');
    assert.ok(index.includes('templates/modal.ejs'),
        'eejsBlock_timesliderBody must keep rendering templates/modal.ejs');
  });

  it('registers the popup as a core toolbar dropdown', async function () {
    const epJson = JSON.parse(read('ep.json'));
    const clientHooks = epJson.parts[0].client_hooks || {};
    assert.equal(clientHooks.postToolbarInit, 'ep_who_did_what/static/js/editbarHook',
        'a postToolbarInit client hook must register the popup');
    const hookModule = require('../../../../static/js/editbarHook');
    assert.equal(typeof hookModule.postToolbarInit, 'function');
    const source = read('static/js/editbarHook.js');
    assert.ok(source.includes('registerDropdownCommand'),
        'the popup must be registered with core\'s dropdown handling');
  });

  it('uses en.json keys for every report string of the client script', async function () {
    const script = read('static/js/whoDidWhat.js');
    const locale = JSON.parse(read('locales/en.json'));
    const calls = Array.from(script.matchAll(
        /t\(\s*'([^']+)'\s*,[\s\S]*?,\s*(?:`([^`]*)`|'([^']*)')\s*\)/g));
    assert.ok(calls.length >= 4, `expected the report strings, found ${calls.length}`);
    for (const [, key, template, quoted] of calls) {
      assert.ok(Object.prototype.hasOwnProperty.call(locale, key),
          `missing locale key ${key}`);
      const fallback = (template !== undefined ? template : quoted);
      let expected = locale[key];
      for (const [expr, placeholder] of Object.entries(FALLBACK_PLACEHOLDERS)) {
        expected = expected.replaceAll(placeholder, expr);
      }
      assert.equal(fallback, expected,
          `the English fallback of ${key} must match locales/en.json`);
    }
  });

  it('localizes the toolbar button label', async function () {
    const locale = JSON.parse(read('locales/en.json'));
    const button = read('templates/button.ejs');
    const ids = Array.from(button.matchAll(/data-l10n-id="([^"]+)"/g)).map((m) => m[1]);
    assert.ok(ids.length > 0, 'the button label must be localized');
    for (const id of ids) {
      assert.ok(Object.prototype.hasOwnProperty.call(locale, id), `missing locale key ${id}`);
    }
  });
});
