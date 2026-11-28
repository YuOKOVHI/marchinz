'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const root = path.join(__dirname, '..');
const source = fs.readFileSync(process.argv[2] || path.join(root, 'app.js'), 'utf8');
const names = ['foldKanaToHiragana', 'normalize', 'rowChannelName', 'rowChannelUrl', 'isMarchingMatsuriVideo', 'rowMatchesVideoSourceFilter'];
const helpers = names.map(name => {
  const match = source.match(new RegExp('  function ' + name + '\\([^]*?\\n  }'));
  assert.ok(match, name + ' missing');
  return match[0];
}).join('\n');
const context = {};
vm.runInNewContext('const DEFAULT_CHANNEL_NAME = "マーチング祭"; const DEFAULT_CHANNEL_URL = "https://www.youtube.com/@marching-matsuri"; const state = { sourceFilter: "matsuri" };\n' + helpers + '\nthis.matches = rowMatchesVideoSourceFilter;', context);
const cases = [
  [{ 動画配信元: 'マーチング祭', 動画配信元URL: '' }, true],
  [{ 動画配信元: 'マーチング祭', 動画配信元URL: 'https://www.youtube.com/channel/UC4k9RWxkryjqTtQwkEo07Bg' }, true],
  [{ 動画配信元: 'official channel', 動画配信元URL: 'https://www.youtube.com/channel/UC4k9RWxkryjqTtQwkEo07Bg' }, true],
  [{ 動画配信元: 'official channel', 動画配信元URL: 'https://www.youtube.com/@marching-matsuri' }, true],
  [{ 動画配信元: 'DrumcorpsfunTV', 動画配信元URL: 'https://www.youtube.com/@DrumcorpsfunTV' }, false],
  [{ 動画配信元: 'FloMarching', 動画配信元URL: 'https://www.youtube.com/@FloMarching' }, false],
];
for (const [row, expected] of cases) assert.equal(context.matches(row), expected, JSON.stringify(row));
const rows = JSON.parse(fs.readFileSync(path.join(root, 'data.json'), 'utf8')).rows;
const eventIds = ['9TNzz0ItEio', '82ffR1Y1504', 'WhaTj9WM34A'];
const added = rows.filter(row => eventIds.some(id => row.URL.includes(id)));
assert.equal(added.length, 60);
assert.ok(added.every(row => context.matches(row)), 'src=m hides newly imported performances');
const dcj = rows.filter(row => row['動画配信元'] === 'DrumcorpsfunTV');
assert.ok(dcj.length > 0);
assert.ok(dcj.every(row => !context.matches(row)), 'src=m includes DCJ');
console.log(`PASS: ${cases.length} source identity cases; all ${added.length} imported performances included; all ${dcj.length} DCJ rows excluded`);
