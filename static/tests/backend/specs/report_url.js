'use strict';

// Regression checks for ether/ep_who_did_what#157: the report URL and the
// standalone-timeslider detection must handle pads named "timeslider" or "p",
// proxy path prefixes, trailing slashes and the embedded history iframe. The
// client script is evaluated with a fake window/document so no browser is
// needed.

const assert = require('assert').strict;
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const scriptPath = path.join(__dirname, '..', '..', '..', 'js', 'whoDidWhat.js');
const source = fs.readFileSync(scriptPath, 'utf8');

// Chainable jQuery stub: every call/property returns itself, except hasClass
// which must be falsy so toggleWhoDidWhatReport() does not bail out early.
const makeChain = () => {
  const ref = {};
  const handler = {
    get: (target, prop) => {
      if (prop === 'hasClass') return () => false;
      return ref.proxy;
    },
    apply: () => ref.proxy,
  };
  ref.proxy = new Proxy((() => {}), handler);
  return ref.proxy;
};

// Runs the client script in a sandbox and returns helpers to observe it.
const runScript = ({pathname, search = '', padId}) => {
  const state = {reportUrls: [], reloads: 0, hash: ''};
  const listeners = [];
  const $ = Object.assign(() => makeChain(), {
    getJSON: (url, cb) => {
      state.reportUrls.push(url);
      cb([]);
    },
    each: () => {},
  });
  const window = {
    location: {
      pathname,
      search,
      get hash() { return state.hash; },
      set hash(value) { state.hash = value; },
      reload: () => { state.reloads++; },
    },
    html10n: null,
  };
  if (padId !== undefined) window.clientVars = {padId};
  const sandbox = {window, URLSearchParams, document: {addEventListener:
      (name, fn) => { listeners.push({name, fn}); }}, $};
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox);
  return {state, listeners, window};
};

// Triggers a click on a report entry with data-rev="5".
const clickEntry = (listeners) => {
  const entry = {getAttribute: () => '5'};
  entry.closest = () => entry;
  let prevented = false;
  const event = {target: entry, preventDefault: () => { prevented = true; }};
  for (const listener of listeners) {
    if (listener.name === 'click') listener.fn(event);
  }
  return prevented;
};

describe(__filename, function () {
  describe('reportUrl()', function () {
    const cases = [
      ['/p/abc', '', '/p/abc/export/whoDidWhat'],
      ['/etherpad/p/abc', '', '/etherpad/p/abc/export/whoDidWhat'],
      ['/p/abc/', '', '/p/abc/export/whoDidWhat'],
      ['/p/abc/timeslider', '', '/p/abc/export/whoDidWhat'],
      ['/p/abc/timeslider/', '', '/p/abc/export/whoDidWhat'],
      ['/p/timeslider', '', '/p/timeslider/export/whoDidWhat'],
      ['/p/timeslider/timeslider', '', '/p/timeslider/export/whoDidWhat'],
      ['/p/abc/timeslider', '?embed=1', '/p/abc/export/whoDidWhat'],
      ['/etherpad/p/p', '', '/etherpad/p/p/export/whoDidWhat'],
    ];
    for (const [pathname, search, expected] of cases) {
      it(`builds ${expected} from ${pathname}${search}`, async function () {
        // The pad id is the segment after the last "p" route marker.
        const segments = pathname.split('/').filter((seg) => seg !== '');
        let padIndex = -1;
        segments.forEach((seg, i) => { if (seg === 'p') padIndex = i; });
        const padId = decodeURIComponent(segments[padIndex + 1]);
        for (const withPadId of [true, false]) {
          const ctx = runScript({pathname, search,
            padId: withPadId ? padId : undefined});
          ctx.window.toggleWhoDidWhatReport();
          assert.deepEqual(ctx.state.reportUrls, [expected],
              `withPadId=${withPadId}`);
        }
      });
    }
  });

  describe('isStandaloneTimeslider() via entry clicks', function () {
    const clickCase = async function (pathname, search, padId, expectHash,
      expectReloads) {
      const ctx = runScript({pathname, search, padId});
      assert.ok(clickEntry(ctx.listeners), 'the click must be prevented');
      assert.equal(ctx.state.hash, expectHash);
      assert.equal(ctx.state.reloads, expectReloads);
    };

    it('uses #rev/N without reload on the pad page', async function () {
      await clickCase('/p/abc', '', 'abc', '#rev/5', 0);
    });

    it('uses #rev/N without reload under a proxy prefix', async function () {
      await clickCase('/etherpad/p/abc', '', 'abc', '#rev/5', 0);
    });

    it('uses #rev/N without reload with a trailing slash', async function () {
      await clickCase('/p/abc/', '', 'abc', '#rev/5', 0);
    });

    it('uses the legacy hash + reload on the standalone timeslider page',
        async function () {
          await clickCase('/p/abc/timeslider', '', 'abc', '#5', 1);
        });

    it('uses the legacy hash + reload with a trailing slash', async function () {
      await clickCase('/p/abc/timeslider/', '', 'abc', '#5', 1);
    });

    it('does not treat a pad named timeslider as the timeslider page',
        async function () {
          await clickCase('/p/timeslider', '', 'timeslider', '#rev/5', 0);
        });

    it('treats /p/timeslider/timeslider as the timeslider page',
        async function () {
          await clickCase('/p/timeslider/timeslider', '', 'timeslider', '#5', 1);
        });

    it('does not treat the embedded history iframe as standalone',
        async function () {
          await clickCase('/p/abc/timeslider', '?embed=1', 'abc', '#rev/5', 0);
        });

    it('handles a pad named p under a proxy prefix', async function () {
      await clickCase('/etherpad/p/p', '', 'p', '#rev/5', 0);
    });
  });
});
