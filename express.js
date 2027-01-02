'use strict';

const exportWhoDidWhat = require('./exportWhoDidWhat');
const hasPadAccess = require('ep_etherpad-lite/node/padaccess');
const readOnlyManager = require('ep_etherpad-lite/node/db/ReadOnlyManager').default;

exports.expressCreateServer = (hookName, args, cb) => {
  args.app.get('/p/:pad{/:rev}/export/whoDidWhat', (req, res) => {
    (async () => {
      try {
        // Check per-pad access the same way core's export route does (group
        // pads that need an HTTP API session, requireSession, onAccessCheck
        // hooks). padaccess sends the 403 itself when access is denied.
        if (!await hasPadAccess(req, res)) return;

        // Resolve a read-only ID to the real pad ID, like core's export.
        let padID = req.params.pad;
        if (readOnlyManager.isReadOnlyId(padID)) {
          padID = await readOnlyManager.getPadId(padID);
        }
        const revision = req.params.rev ? req.params.rev : null;

        const result = await new Promise((resolve, reject) => {
          const promise = exportWhoDidWhat.whoDidWhat(padID, revision, (err, result) => {
            if (err) return reject(err);
            resolve(result);
          });
          // whoDidWhat is async and returns a promise; if it rejects before
          // invoking the callback, settle the wrapper too so the request does
          // not hang and the rejection is handled.
          if (promise && typeof promise.catch === 'function') promise.catch(reject);
        });
        res.contentType('text/json');
        res.send(result);
      } catch (err) {
        // Never leave the request hanging: a missing pad gets a 404, anything
        // else a 500.
        console.error(err);
        if (!res.headersSent) {
          if (err === 'pad does not exist') {
            res.status(404).send('pad does not exist');
          } else {
            res.status(500).send('internal error');
          }
        }
      }
    })();
  });
  cb();
};

exports.expressCreateServer = (hookName, args, cb) => {
  args.app.get('/whoDidWhat/:pad', (req, res, next) => {
    const padID = req.params.pad;

    exportWhoDidWhat.whoDidWhat(padID, null, (err, result) => {
      res.contentType('text/json');
      res.json(result);
    });
  });
  cb();
};


