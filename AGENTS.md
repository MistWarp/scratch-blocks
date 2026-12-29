# MistWarp blocks

The GUI pins compiled Blockly output. Use `core/` for rendering, drag, events, flyout, toolbox and lazy loading, `blocks_vertical/` and `blocks_common/` for definitions, `msg/` for messages and `i18n/` for translations.

- Closure starts at `core/blockly.js`. Give new files a `goog.provide` and a reachable `goog.require`. Preserve accurate JSDoc compiler annotations. No explanatory comments or em dashes.
- For core or block edits use JRE 17 on PATH, run `npm run build:closure` and commit regenerated `blockly_compressed_*.js` and `blocks_compressed*.js`.
- For events, flyout or `xml.js` changes, check lazy loading and loose blocks with a large project in the real editor. Link this checkout into the GUI worktree's `node_modules/scratch-blocks` and restart its dev server after each relink.

## Verify

Run `npm run test:lint` (compare known `core/xml.js` issues against develop), `node --test tests/*.test.cjs` and `npm test`. The last command covers both messages and jsunit. For focused headless checks use `tests/jsunit/vertical_tests.html`.

## Pull requests

Open against this fork with `gh pr create -R MistWarp/scratch-blocks --base develop`. Keep commits and PRs free of tool attribution. Keep READMEs brief and put documentation in [MistWarp/docs](https://mistwarp.org/docs/).
