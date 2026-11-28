'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const source = fs.readFileSync(process.argv[2] || path.join(__dirname, '..', 'marchinz-data-refresh.js'), 'utf8');
const stamp = 'データ生成日時';
const local = () => ({ [stamp]: '2026-11-28T05:00:00Z', rows: [{ URL: 'https://www.youtube.com/watch?v=9TNzz0ItEio&t=14310s' }] });
async function refresh(current, incoming, options = {}) {
  let deliver;
  const delivered = new Promise(resolve => { deliver = resolve; });
  const window = current ? { __MARCHINZ_DATA: current } : {};
  let events = 0;
  const context = {
    window, AbortController, setTimeout, clearTimeout,
    CustomEvent: function(name) { this.type = name; },
    document: { readyState: 'complete', dispatchEvent() { events++; } },
    fetch: async url => {
      assert.ok(url.startsWith('https://raw.githubusercontent.com/YuOKOVHI/marchinz/main/'));
      if (url.endsWith('/data.inline.js')) {
        await delivered;
        if (options.fail) throw new Error('network unavailable');
        return { ok: true, text: async () => options.raw || 'window.__MARCHINZ_DATA = ' + JSON.stringify(incoming) };
      }
      return { ok: true, text: async () => 'window.__MARCHINZ_DIGEST = {"fresh":true};' };
    },
  };
  vm.runInNewContext(source, context);
  assert.equal(window.__MARCHINZ_DATA, current);
  deliver();
  for (let i = 0; i < 12; i++) await new Promise(setImmediate);
  assert.ok(events > 0, 'refresh completion event was not delivered');
  return window;
}
(async () => {
  const tests = [
    ['legacy GitHub response cannot remove a deployed 2026 event', async () => {
      const current = local(); const w = await refresh(current, { rows: [] });
      assert.equal(w.__MARCHINZ_DATA, current);
      assert.ok(w.__MARCHINZ_DATA.rows.some(r => r.URL.includes('9TNzz0ItEio')));
      assert.ok(w.__MARCHINZ_DIGEST.fresh, 'other daily feeds must still update');
    }],
    ['older stamped response is rejected', async () => {
      const current = local(); const w = await refresh(current, { [stamp]: '2026-11-27T23:00:00Z', rows: [] });
      assert.equal(w.__MARCHINZ_DATA, current);
    }],
    ['newer response is accepted including intentional removals', async () => {
      const w = await refresh(local(), { [stamp]: '2026-11-29T00:00:00Z', rows: [] });
      assert.equal(w.__MARCHINZ_DATA.rows.length, 0);
      assert.equal(w.__MARCHINZ_DATA[stamp], '2026-11-29T00:00:00Z');
    }],
    ['equal revision can refresh', async () => {
      const current = local(); const w = await refresh(current, { [stamp]: current[stamp], rows: [{ URL: 'corrected' }] });
      assert.equal(w.__MARCHINZ_DATA.rows[0].URL, 'corrected');
    }],
    ['no bundled data still accepts a legacy payload', async () => {
      const w = await refresh(undefined, { rows: [{ URL: 'legacy' }] });
      assert.equal(w.__MARCHINZ_DATA.rows[0].URL, 'legacy');
    }],
    ['legacy-to-legacy compatibility remains', async () => {
      const w = await refresh({ rows: [] }, { rows: [{ URL: 'legacy-new' }] });
      assert.equal(w.__MARCHINZ_DATA.rows[0].URL, 'legacy-new');
    }],
    ['network failure preserves the bundled event', async () => {
      const current = local(); const w = await refresh(current, null, { fail: true });
      assert.equal(w.__MARCHINZ_DATA, current);
    }],
    ['invalid timestamp cannot replace stamped data', async () => {
      const current = local(); const w = await refresh(current, { [stamp]: 'invalid', rows: [] });
      assert.equal(w.__MARCHINZ_DATA, current);
    }],
    ['payload is parsed as JSON and never executed', async () => {
      const current = local(); const w = await refresh(current, null, { raw: 'window.__MARCHINZ_DATA = {}; window.injected = true;' });
      assert.equal(w.__MARCHINZ_DATA, current); assert.equal(w.injected, undefined);
    }],
  ];
  for (const [name, test] of tests) { await test(); console.log('PASS', name); }
  console.log(`${tests.length} data refresh regression checks passed`);
})().catch(err => { console.error(err); process.exitCode = 1; });
