// film-remote.mjs — tools/film.mjs run ON THE MINI with a Chrome of the mini itself (results under S come back):
//   bash tools/remote-node.sh dev/gate/film-remote.mjs <absolute page path> --path all [film.mjs flags]
process.env.PQRS_BROWSER = process.env.PQRS_BROWSER || 'local';
await import('../../tools/film.mjs');
