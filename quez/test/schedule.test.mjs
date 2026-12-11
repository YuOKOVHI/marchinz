import test from 'node:test';
import assert from 'node:assert/strict';
import { compute, liveStatus, toMin, fmt, followLogistics } from '../public/js/schedule.js';
import { render } from '../public/js/template.js';

const R = (id, d, x = {}) => ({ id, duration_min: d, ...x });

test('尺で順につながる', () => {
  const c = compute([R('a', 30), R('b', 10), R('c', 5)], { dayStart: '11:00' });
  assert.deepEqual(c.rows.map((r) => fmt(r.start)), ['11:00', '11:30', '11:40']);
  assert.equal(fmt(c.end), '11:45');
});

test('固定時刻: 間に合えば空き、遅れれば警告', () => {
  const ok = compute([R('a', 30), R('b', 10, { fixed_start: '12:00' })], { dayStart: '11:00' });
  assert.equal(fmt(ok.rows[1].start), '12:00');
  assert.equal(ok.rows[1].warn[0].type, 'gap');
  const late = compute([R('a', 70), R('b', 10, { fixed_start: '12:00' })], { dayStart: '11:00' });
  assert.equal(late.rows[1].warn[0].type, 'late');
  assert.equal(late.rows[1].warn[0].min, 10);
});

test('吸収枠は下限まで縮んで遅れを取り戻す', () => {
  const rows = [R('a', 40), R('brk', 20, { absorb: 1, min_duration: 10 }), R('f', 10, { fixed_start: '12:00' })];
  const c = compute(rows, { dayStart: '11:05' }); // 5分押し
  assert.equal(c.rows[1].dur, 15);
  assert.equal(c.rows[2].warn.length, 0);
  const c2 = compute(rows, { dayStart: '11:15' }); // 15分押し→10分までしか縮まない
  assert.equal(c2.rows[1].dur, 10);
  assert.equal(c2.rows[2].warn[0].type, 'late');
});

test('本番: 実績から後ろを計算し直す', () => {
  const rows = [R('a', 10), R('b', 10), R('c', 10)];
  const s = liveStatus(rows, { dayStart: '11:00', actuals: { a: toMin('11:03') }, now: toMin('11:05') });
  assert.equal(s.currentIndex, 0);
  assert.equal(Math.round(s.delayStart), 3);
  assert.equal(Math.round(s.remaining), 8);
  assert.equal(fmt(s.live.rows[1].start), '11:13');
});

test('団体の動きの時刻は開始のずれに追従', () => {
  const f = followLogistics({ wait2: '11:32' }, '11:42', toMin('11:52'));
  assert.equal(f.wait2.follow, '11:42');
});

test('差し込み: 未入力は目立たせる', () => {
  const r = render('{{team.name}}（{{team.kana}}）', { team: { name: 'A団' } });
  assert.equal(r.text, 'A団（【読み仮名 未入力】）');
  assert.deepEqual(r.missing, ['team.kana']);
});

test('本番: 今の行が遅れ調整枠なら縮めて固定時刻に間に合わせる', () => {
  const rows = [R('a', 10), R('brk', 20, { absorb: 1, min_duration: 10 }), R('f', 10, { fixed_start: '10:30' })];
  const s = liveStatus(rows, { dayStart: '10:00', actuals: { a: toMin('10:00'), brk: toMin('10:15') }, now: toMin('10:16') });
  assert.equal(Math.round(s.remaining), 14);           // 15分に縮む → 10:30終わり（20分のままなら残り19分・固定行5分遅れ）
  assert.equal(fmt(s.live.rows[2].start), '10:30');
  assert.equal(s.live.rows[2].warn.length, 0);
});

test('本番: 行を飛ばしても尺がマイナスにならない', () => {
  const rows = [R('a', 10), R('b', 10), R('c', 10)];
  const c = compute(rows, { dayStart: '10:00', actuals: { a: toMin('10:00'), c: toMin('10:05') }, now: toMin('10:06') });
  assert.ok(c.rows.every((r) => r.dur >= 0));
});
