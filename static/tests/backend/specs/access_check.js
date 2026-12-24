'use strict';

const assert = require('assert').strict;
const authorManager = require('ep_etherpad-lite/node/db/AuthorManager');
const common = require('ep_etherpad-lite/tests/backend/common');
const groupManager = require('ep_etherpad-lite/node/db/GroupManager');
const padManager = require('ep_etherpad-lite/node/db/PadManager');
const randomString = require('ep_etherpad-lite/static/js/pad_utils').randomString;
const readOnlyManager = require('ep_etherpad-lite/node/db/ReadOnlyManager').default;
const sessionManager = require('ep_etherpad-lite/node/db/SessionManager');

const AUTHOR_NAME = 'Alice Example';

describe(__filename, function () {
  let agent;
  let groupID;
  let authorID;
  const createdPads = [];

  before(async function () {
    // The plugin's express hook is registered on the running server (the
    // plugin is installed in core), so requests go through core's own server,
    // including its webaccess middleware and cookie parsing.
    agent = await common.init();

    groupID = (await groupManager.createGroup()).groupID;
    authorID = (await authorManager.createAuthor(AUTHOR_NAME)).authorID;
  });

  after(async function () {
    for (const padID of createdPads) {
      try {
        await (await padManager.getPad(padID)).remove();
      } catch (e) {
        // Pad already gone; nothing to clean up.
      }
    }
  });

  // Creates a pad with one revision attributed to the named author, so the
  // report contains AUTHOR_NAME.
  const makePad = async (padID) => {
    const pad = await padManager.getPad(padID);
    await pad.appendText('hello world from Alice\n', authorID);
    createdPads.push(padID);
    return pad;
  };

  it('denies a group pad without a session cookie', async function () {
    const padID = `${groupID}$private`;
    await makePad(padID);
    const res = await agent.get(`/p/${padID}/export/whoDidWhat`).expect(403);
    assert.ok(!res.text.includes(AUTHOR_NAME),
        `the response must not contain author names, got: ${res.text}`);
  });

  it('serves a group pad with a valid session cookie', async function () {
    const padID = `${groupID}$private`;
    await makePad(padID);
    const validUntil = Math.floor(Date.now() / 1000) + 3600;
    const sessionID = (await sessionManager.createSession(groupID, authorID, validUntil)).sessionID;
    const res = await agent.get(`/p/${padID}/export/whoDidWhat`)
        .set('Cookie', `sessionID=${sessionID}`).expect(200);
    const items = JSON.parse(res.text);
    assert.ok(Object.values(items).some((i) => i.authorName === AUTHOR_NAME),
        `the report should contain the author name, got: ${res.text}`);
  });

  it('serves a public pad', async function () {
    const padID = `wdw-access-public-${randomString(10)}`;
    await makePad(padID);
    const res = await agent.get(`/p/${padID}/export/whoDidWhat`).expect(200);
    const items = JSON.parse(res.text);
    assert.ok(Object.values(items).some((i) => i.authorName === AUTHOR_NAME),
        `the report should contain the author name, got: ${res.text}`);
  });

  it('serves a read-only ID of a public pad with the same report as the pad ID',
      async function () {
        const padID = `wdw-access-ro-${randomString(10)}`;
        await makePad(padID);
        const roID = await readOnlyManager.getReadOnlyId(padID);
        const [byPadID, byROID] = await Promise.all([
          agent.get(`/p/${padID}/export/whoDidWhat`).expect(200),
          agent.get(`/p/${roID}/export/whoDidWhat`).expect(200),
        ]);
        assert.deepEqual(JSON.parse(byROID.text), JSON.parse(byPadID.text));
      });

  it('denies a read-only ID of a group pad without a session', async function () {
    const padID = `${groupID}$private`;
    await makePad(padID);
    const roID = await readOnlyManager.getReadOnlyId(padID);
    await agent.get(`/p/${roID}/export/whoDidWhat`).expect(403);
  });

  it('responds with an error status when a lookup used by the report rejects',
      async function () {
        this.timeout(10000);
        const padID = `wdw-access-reject-${randomString(10)}`;
        await makePad(padID);
        const originalGetPad = padManager.getPad;
        try {
          // Make a lookup used by whoDidWhat fail for a granted pad. The
          // wrapper must settle so the request gets a 500 instead of hanging.
          padManager.getPad = async () => {
            throw new Error('simulated database failure');
          };
          await agent.get(`/p/${padID}/export/whoDidWhat`).expect(500);
        } finally {
          padManager.getPad = originalGetPad;
        }
      });

  it('does not serve a missing pad', async function () {
    const res = await agent.get('/p/wdw-access-missing/export/whoDidWhat');
    assert.notStrictEqual(res.status, 200);
    assert.strictEqual(res.status, 404);
  });
});
