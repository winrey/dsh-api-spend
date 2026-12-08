# Contributing

Thanks for taking a look. This plugin is deliberately small and dependency-free:
two JavaScript files, a bundle patch, and locale resources. There is no build
step and no package install for development.

## Layout

```
index.js            Host half: the `apiSpend` session projection (no imports)
client.js           Browser half: pill, chart, dialog, views, message rows
cordis.patch.yml    Bundle patch that inserts the `api-spend` row
locale/*.json       Plugin title/description shown on the Plugins page
index.json          The plugin-market index this repository publishes
```

## Run it locally

1. Install the directory into a DSH profile: **Plugins → Add plugin** and pick
   this directory, or use the `plugin_manager` tool's `install_bundle` with the
   absolute path.
2. Reload the web client (`⌘R`). The Host half is loaded by the running process,
   so changes to `index.js` need an application restart; `client.js` only needs a
   page reload.

The profile links the directory, so edits are picked up without reinstalling.

## Checks before a pull request

- `node --input-type=module -e "await import('./index.js')"` parses the Host
  half, and `node --check` is not enough for ESM.
- The client half is a `window.__ModuleLoader__` factory; a plain `import()` with
  a stubbed `window` parses it.
- Open a session, confirm: the pill, the hover chart (both dimensions, hover a
  round), the dialog, the Spend view, the header chip, and the running line.
- Keep user-visible text in `DICT` (English and Chinese) and in `locale/*.json`
  for the plugin listing.
- Never fold session events in the browser: anything derived from the log is
  published by the Host projection.

## Conventions

- Plain JavaScript, no dependencies; the Host half must not import packages, and
  the client half requires only `react`.
- Prices are data, not code: defaults live in `DEFAULT_USD` / `REFERENCE_USD` and
  are converted for CNY at `CNY_PER_USD`; edits that change how prices are
  modelled (for example long-context tiers) belong in the README first.
- Keep the projection state plain JSON and bump `stateVersion` when its fields or
  fold semantics change.
- User-visible behaviour changes need a `CHANGELOG.md` entry and a version bump
  (semver: feature → minor, fix → patch).

## Release

1. Update `CHANGELOG.md`, then bump `version` in `package.json` and `VERSION` in
   `client.js` together.
2. Commit and tag: `git commit -m "..."; git tag -a vX.Y.Z -m "vX.Y.Z"`.
3. Point `index.json` at the release commit (version, timestamp, commit), commit
   it, and push both `main` and the tag.
4. Purge the CDN copy of the index:
   `curl https://purge.jsdelivr.net/gh/winrey/dsh-api-spend@main/index.json`.
5. Create the GitHub release from the changelog section.
6. For npm, run `npm publish` (the package is public and `files` limits the
   tarball to the shipped sources).

## License

MIT. By contributing you agree the change is released under the same license.
