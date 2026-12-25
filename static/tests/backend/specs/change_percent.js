'use strict';

const assert = require('assert').strict;
const common = require('ep_etherpad-lite/tests/backend/common');
const authorManager = require('ep_etherpad-lite/node/db/AuthorManager');
const padManager = require('ep_etherpad-lite/node/db/PadManager');
const randomString = require('ep_etherpad-lite/static/js/pad_utils').randomString;
const exporter = require('../../../../exportWhoDidWhat');

const whoDidWhat = async (padId) => await new Promise((resolve, reject) => {
  exporter.whoDidWhat(padId, null, (err, items) => err ? reject(err) : resolve(items));
});

describe(__filename, function () {
  describe('changePercent()', function () {
    it('reports the first edit of a new pad as almost the whole pad', async function () {
      // A new pad holds just the final newline (oldLen 1). Adding 396
      // characters leaves a pad of 397 characters, so that edit is 99% of
      // the pad — not the 39600% the old pre-edit-length base produced.
      assert.equal(exporter.changePercent(396, 1, 397), 99);
    });

    it('reports an addition against the size of the pad after it',
        async function () {
          assert.equal(exporter.changePercent(50, 50, 100), 50);
          assert.equal(exporter.changePercent(1, 199, 200), 0);
        });

    it('reports a removal against the size of the pad before it',
        async function () {
          // Removing half of a 400 character pad is half the pad, not all of
          // it: the post-change length alone would report 100%.
          assert.equal(exporter.changePercent(200, 400, 200), 50);
          assert.equal(exporter.changePercent(100, 400, 300), 25);
        });

    it('never reports more than 100%', async function () {
      // Replacing text inserts and deletes at the same time, so the volume
      // can be larger than either side of the change.
      assert.equal(exporter.changePercent(500, 100, 100), 100);
      assert.equal(exporter.changePercent(1, 1, 1), 100);
      assert.equal(exporter.changePercent(900, 400, 1), 100);
    });

    it('reports 0 when there is no pad to measure against', async function () {
      assert.equal(exporter.changePercent(42, 0, 0), 0);
      assert.equal(exporter.changePercent(0, 10, 10), 0);
    });

    it('stays below the 1% threshold for edits smaller than one percent',
        async function () {
          // The report leaves out everything below 1%; flooring keeps that
          // filter meaningful under the new definition.
          assert.equal(exporter.changePercent(1, 1000, 1000), 0);
          assert.equal(exporter.changePercent(10, 1000, 1000), 1);
        });
  });

  describe('whoDidWhat() percentages on a real pad', function () {
    before(async function () {
      await common.init();
    });

    it('reports a share of the pad that never exceeds 100%', async function () {
      const padId = `wdw-percent-${randomString(10)}`;
      const pad = await padManager.getPad(padId, 'hello\n');
      try {
        await pad.appendText('world');
        const items = await whoDidWhat(padId);
        const percents = Object.values(items).map((i) => i.percent);
        assert.ok(percents.length > 1, 'the report should hold both revisions');
        for (const percent of percents) {
          assert.ok(percent >= 1 && percent <= 100,
              `percent must be within 1..100, got ${percent}`);
        }
        // The second edit only added characters to a pad that already had
        // content, so it must be a strict part of it.
        assert.ok(items[1].percent < 100, `got ${items[1].percent}%`);
      } finally {
        await pad.remove();
      }
    });

    it('reports a removal against the size of the pad before it',
        async function () {
          // Deleting half of a pad must not read as "the whole pad": the
          // post-change length alone would report 100% here.
          const authorId = await authorManager.createAuthor('wdw-test');
          const padId = `wdw-remove-${randomString(10)}`;
          const pad = await padManager.getPad(padId, `${'a'.repeat(398)}\n`, authorId);
          try {
            // Make the pad an even number of characters long so that removing
            // exactly half of it is exactly 50% of it.
            if (pad.text().length % 2 !== 0) await pad.appendText('b', authorId);
            const len = pad.text().length;
            await pad.spliceText(0, len / 2, '', authorId);
            const items = await whoDidWhat(padId);
            const last = items[Object.keys(items).sort((a, b) => a - b).pop()];
            assert.ok(last, 'the report should hold the removal');
            assert.equal(last.percent, 50);
          } finally {
            await pad.remove();
          }
        });

    it('leaves an edit that empties the pad in the report at most 100%',
        async function () {
          const padId = `wdw-empty-${randomString(10)}`;
          const pad = await padManager.getPad(padId, 'a long line of text\n');
          try {
            await pad.setText('');
            const items = await whoDidWhat(padId);
            const percents = Object.values(items).map((i) => i.percent);
            assert.ok(percents.length > 0, 'the report should not be empty');
            for (const percent of percents) {
              assert.ok(percent >= 1 && percent <= 100,
                  `percent must be within 1..100, got ${percent}`);
            }
          } finally {
            await pad.remove();
          }
        });
  });
});
