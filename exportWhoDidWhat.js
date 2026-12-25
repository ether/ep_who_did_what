'use strict';

const async = require('async');
const Changeset = require('ep_etherpad-lite/static/js/Changeset');
const padManager = require('ep_etherpad-lite/node/db/PadManager');
const authorManager = require('ep_etherpad-lite/node/db/AuthorManager');

// Etherpad attributes revisions to this reserved id when no real author made
// them: the default pad content written on pad creation, HTTP API
// setText/appendText/setHTML calls without an authorId, server-side imports.
// It has no author record, so those revisions used to fall through to
// "Anonymous" — indistinguishable from a real user who never set a name.
// See ether/etherpad#8044.
const SYSTEM_AUTHOR_ID = 'a.etherpad-system';
const SYSTEM_AUTHOR_LABEL = 'Etherpad';

// Returns the volume of a changeset — i.e. how many characters were inserted
// plus how many were deleted. The previous implementation used the difference
// between oldLen and newLen, which incorrectly reported zero when a user
// REPLACED text (e.g. fixed a typo) and so excluded their contribution from
// the report whenever delete length matched insert length. See issue #89.
exports.changesetVolume = (changeset) => {
  const unpacked = Changeset.unpack(changeset);
  const iter = Changeset.opIterator(unpacked.ops);
  let volume = 0;
  while (iter.hasNext()) {
    const op = iter.next();
    if (op.opcode === '+' || op.opcode === '-') volume += op.chars;
  }
  return volume;
};

// Returns the share of the pad a revision accounts for, as a whole number
// between 0 and 100. The base is the larger of the pad length before and
// after the change (max(oldLen, newLen)): an addition is then a share of the
// resulting pad, a removal a share of the pad before it was emptied, and the
// value can never exceed 100%. Dividing by the post-change length alone gave
// odd numbers for deletions (removing half of a 400 character pad reported
// 100%), and dividing by the pre-edit length reported e.g. 39600% for the
// first edit of a new pad, whose oldLen is 1 (just the final newline).
// The value is floored, so an edit below 1% reports 0 and stays out of the
// report (the caller leaves out everything below its 1% threshold). A pad
// that is empty on both sides has no meaningful share, so it reports 0 rather
// than dividing by zero.
exports.changePercent = (changeLength, oldLen, newLen) => {
  const base = Math.max(oldLen || 0, newLen || 0);
  if (!(base > 0) || !(changeLength > 0)) return 0;
  return Math.min(100, Math.floor((changeLength / base) * 100));
};

// Returns "-", "+" or "=" depending on the dominant op type.
exports.typeOfOp = (changeset) => {
  const unpacked = Changeset.unpack(changeset);
  const iter = Changeset.opIterator(unpacked.ops);
  let code;
  while (iter.hasNext()) {
    const o = iter.next();
    switch (o.opcode) {
      case '=':
        code = '=';
        break;
      case '-':
        code = '-';
        break;
      case '+':
        code = '+';
        break;
    }
  }
  return code;
};

exports.whoDidWhat = async (padId, revNum, cb) => {
  const exists = await padManager.doesPadExists(padId);
  if (!exists) {
    console.error('Pad does not exist');
    return cb('pad does not exist', null);
  }

  const pad = await padManager.getPad(padId);
  const head = pad.getHeadRevisionNumber();

  const revisions = [];
  for (let i = 0; i <= head; i++) revisions.push(i);

  const authors = await pad.getAllAuthors();
  const authorsObj = {};
  const items = {};
  // Edits smaller than this fraction of the document are excluded from the
  // report. Compared with `>=` (was previously `>`) so that small but real
  // edits at the threshold aren't dropped.
  const thresholdPercent = 1;

  for (const author of Object.keys(authors)) {
    let color = await authorManager.getAuthorColorId(authors[author]);
    const authorName = await authorManager.getAuthorName(authors[author]);
    authorsObj[authors[author]] = {};
    authorsObj[authors[author]].name =
        authors[author] === SYSTEM_AUTHOR_ID ? SYSTEM_AUTHOR_LABEL : authorName;

    if (typeof color === 'string' && color.indexOf('#') !== -1) {
      authorsObj[authors[author]].color = color;
    } else {
      const palette = authorManager.getColorPalette();
      color = palette[color];
      authorsObj[authors[author]].color = color;
    }
  }

  async.forEachSeries(revisions, async (revNum) => {
    const revision = await pad.getRevision(revNum);

    if (!authorsObj[revision.meta.author]) return;
    let authorName = authorsObj[revision.meta.author].name;
    if (!authorName) authorName = 'Anonymous';

    const opType = exports.typeOfOp(revision.changeset);
    const unpacked = Changeset.unpack(revision.changeset);
    const changeLength = exports.changesetVolume(revision.changeset);

    // Share of the pad around this change; see changePercent().
    const per = exports.changePercent(changeLength, unpacked.oldLen,
        unpacked.newLen);

    if (per >= thresholdPercent) {
      const humanTime = new Date(revision.meta.timestamp).toLocaleTimeString();
      const humanDate = new Date(revision.meta.timestamp).toDateString();
      items[revNum] = {
        timestamp: revision.meta.timestamp,
        time: humanTime,
        date: humanDate,
        authorName,
        opType,
        changeLength,
        percent: per,
      };
    }
  }, () => {
    cb(null, items);
  });
};
