# Agent instructions

Setup: https://docs.pastvu.com/dev/setup. Scripts are in `package.json`.

## Checks

- `npm run lint`, `npm run lint:styles`, `npm run jest -- --ci`; `npm test` runs all of them.
- Tests start their own MongoDB 4.4 and Redis. On Debian 12+ there is no
  MongoDB 4.4 build, set `MONGOMS_DISTRO=ubuntu-20.04` (needs libssl 1.1).
- Prefer `npm install` to `npm ci` locally: `npm ci` deletes the cached test
  databases, and Redis is compiled again.

## Server

- `app.js`, `worker.js`, `uploader.js`, `downloader.js`, `notifier.js` and
  `sitemap.js` are separate processes. Periodic and long-running jobs belong to
  the worker, see `controllers/queue.js`.
- Server code is transpiled by Babel, only for files listed in `babel/server.files.js`.
- Functions in `controllers/systemjs.js` are stored in MongoDB and run there,
  they can't use anything from Node.js.
- Database changes need a migration in `migrations/`. `basepatch/` is legacy.

## Frontend

- Built by esbuild, see `bin/build-assets.js`. Don't edit `public-build/` or `appBuild/`.
- Modules loaded on demand must be listed in `public/js/frontend/lazy.js`.
- Libraries in `public/js/lib/` that rely on globals instead of `define()` need
  an entry in `bin/frontend-shims.js`.
- UI strings are in English and wrapped in `i18n()` or `t()`, add Russian
  translation to `public/js/lang/i18n.ru.json`.
