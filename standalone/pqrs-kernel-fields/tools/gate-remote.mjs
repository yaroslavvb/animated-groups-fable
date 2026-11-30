// gate-remote.mjs — tools/check.mjs or tools/film.mjs run ON THE MINI, with a Chrome of the mini itself: nothing heavy
// on this Mac and no ssh tunnel between the page and the browser (2 to 3 times faster than through the pool):
//
//   REMOTE_WITH_SITE=1 REMOTE_TIMEOUT=3600 bash tools/remote-node.sh tools/gate-remote.mjs check <absolute page path> [check.mjs flags]
//   REMOTE_WITH_SITE=1 bash tools/remote-node.sh tools/gate-remote.mjs film <absolute page path> --path all [film.mjs flags]
//
// REMOTE_WITH_SITE=1 sends the built site/ folders (the remote runner leaves them out otherwise). Write --shots and
// --out under S (/Users/yaroslavvb/drive.unsynced/artifacts/pqrs-kernel-fields/...): files written there come back;
// the films' default folder is there already. The verdict lines stream back as the check prints them.
const what = process.argv[2];
if (what !== 'check' && what !== 'film') { console.error('usage: gate-remote.mjs check|film <page> [flags]'); process.exit(2); }
process.argv.splice(2, 1);
process.env.PQRS_BROWSER = process.env.PQRS_BROWSER || 'local';
await import(what === 'check' ? './check.mjs' : './film.mjs');
