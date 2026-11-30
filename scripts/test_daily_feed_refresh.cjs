'use strict';
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const path = require('node:path');
const root = path.join(__dirname, '..');
const source = fs.readFileSync(process.argv[2] || path.join(root, 'marchinz-data-refresh.js'), 'utf8');
const feeds = {
  'data.inline.js': ['__MARCHINZ_DATA', { 'データ生成日時': '2026-11-30T00:00:00Z', rows: [{ URL: '2026-performance' }] }],
  'youtube-list/youtube-list.inline.js': ['__YOUTUBE_LIST_ROWS', [{ 'チャンネル名': 'updated-channel', '最新動画URL': 'https://www.youtube.com/watch?v=updated' }]],
  'marchinz-notes.inline.js': ['__MARCHINZ_NOTES', [{ title: 'updated-note' }]],
  'digest.inline.js': ['__MARCHINZ_DIGEST', { title: 'updated-digest' }],
};
async function check(fail) {
  let start;
  const pending = new Promise(resolve => { start = resolve; });
  const window = Object.fromEntries(Object.values(feeds).map(([name]) => [name, { bundled: true }]));
  const before = { ...window };
  const requested = [];
  let delivered = 0;
  const context = { window, AbortController, setTimeout, clearTimeout,
    CustomEvent: function(type) { this.type = type; },
    document: { readyState: 'complete', dispatchEvent(event) {
      assert.equal(event.type, 'mz:data-refreshed');
      for (const [name, payload] of Object.values(feeds)) {
        if (fail) assert.equal(window[name], before[name]);
        else assert.deepEqual(JSON.parse(JSON.stringify(window[name])), payload);
      }
      delivered++;
    } },
    fetch: async url => {
      const base = 'https://raw.githubusercontent.com/YuOKOVHI/marchinz/main/';
      assert.ok(url.startsWith(base));
      const relative = url.slice(base.length);
      assert.ok(feeds[relative], relative);
      requested.push(relative);
      await pending;
      if (fail) throw new Error('network unavailable');
      const [name, payload] = feeds[relative];
      return { ok: true, text: async () => 'window.' + name + ' = ' + JSON.stringify(payload) + ';' };
    },
  };
  vm.runInNewContext(source, context);
  for (const [name] of Object.values(feeds)) assert.equal(window[name], before[name]);
  start();
  for (let i = 0; i < 20; i++) await new Promise(setImmediate);
  assert.deepEqual(requested.sort(), Object.keys(feeds).sort());
  if (fail) for (const [name] of Object.values(feeds)) assert.equal(window[name], before[name]);
  else assert.equal(delivered, 1, 'updated feeds did not reach the refresh event');
}
(async () => {
  await check(false);
  console.log('PASS: tournament / YouTube / note / digest arrive before the refresh event without a deploy');
  await check(true);
  console.log('PASS: network failure preserves every bundled feed');
})().catch(error => { console.error(error); process.exitCode = 1; });
