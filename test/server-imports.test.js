/**
 * The server's modules load without a page: no `window`, no `document`. A browser-only module
 * reached through an import (utils/dates.js → i18n.js → config.js) would stop `npm start`, which
 * the other tests, run with a fake page (setup.js), would not see.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

test('the server modules load in Node without a page', () => {
  for (const file of ['./server.js', './voice.js', './htr.js', './faces.js']) {
    // A child process: this one has the fake page of setup.js
    const out = execFileSync(process.execPath, ['--input-type=module', '-e',
      `await import(${JSON.stringify(file)}); console.log('ok');`],
    { encoding: 'utf8', timeout: 20000 });
    assert.match(out, /ok/, file);
  }
});
