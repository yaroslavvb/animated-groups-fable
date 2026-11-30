// check-remote.mjs — tools/check.mjs run ON THE MINI with a Chrome of the mini itself (see tools/gate-remote.mjs):
//   bash tools/remote-node.sh dev/gate/check-remote.mjs <absolute page path> [check.mjs flags]
process.env.PQRS_BROWSER = process.env.PQRS_BROWSER || 'local';
await import('../../tools/check.mjs');
