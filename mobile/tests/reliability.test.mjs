import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequestSequence } from '../src/services/requestSequence.ts';
import { createManualSkipGate, createPlaybackEventGuard, selectNativeWindow } from '../src/services/playbackGuards.ts';
import { isCompleteFile, selectAutomaticEvictions } from '../src/services/cachePolicy.ts';

test('an older playback request cannot publish after a newer tap', async () => {
  const sequence = createRequestSequence();
  let current;
  let finishFirst;
  const first = sequence.next();
  const slow = new Promise((resolve) => { finishFirst = resolve; }).then(() => {
    if (sequence.isCurrent(first)) current = 'first song';
  });
  const second = sequence.next();
  if (sequence.isCurrent(second)) current = 'second song';
  finishFirst();
  await slow;
  assert.equal(current, 'second song');
  sequence.next();
  assert.equal(sequence.isCurrent(second), false);
});

test('evicts least recently used auto cache but never removes offline downloads', () => {
  const index = {
    important: { sizeBytes: 500, lastPlayedAt: 0, offline: true },
    recent: { sizeBytes: 100, lastPlayedAt: 4, offline: false },
    old: { sizeBytes: 100, lastPlayedAt: 2, offline: false },
  };
  assert.deepEqual(selectAutomaticEvictions(index, 100), ['old']);
  assert.deepEqual(selectAutomaticEvictions(index, 0), ['old', 'recent']);
});

test('incomplete or empty downloads are not available offline', () => {
  assert.equal(isCompleteFile(10, 12), false);
  assert.equal(isCompleteFile(0, 0), false);
  assert.equal(isCompleteFile(12, 12), true);
});

test('three quick skips produce one command, including when playback is still loading', async () => {
  let time = 100;
  let count = 0;
  let finish;
  const gate = createManualSkipGate(400, () => time);
  const first = gate.run(async () => {
    count++;
    await new Promise((resolve) => { finish = resolve; });
  });
  await gate.run(async () => { count++; });
  time = 700;
  await gate.run(async () => { count++; });
  assert.equal(count, 1);
  finish();
  await first;
  await gate.run(async () => { count++; });
  time = 750;
  await gate.run(async () => { count++; });
  assert.equal(count, 2);
});

test('a late ending from the previous song cannot cause a skip loop', () => {
  const gate = createPlaybackEventGuard();
  assert.equal(gate.claimEnd(180, 0, 180), false);
  assert.equal(gate.claimEnd(0, 180, 180), false);
  assert.equal(gate.claimEnd(180, 180, 180), true);
  assert.equal(gate.claimEnd(180, 180, 180), false);
  gate.reset();
  assert.equal(gate.claimError(), true);
  assert.equal(gate.claimError(), false);
  assert.equal(gate.claimEnd(180, 180, 180), false);
  gate.reset();
  assert.equal(gate.claimEnd(5, 5, 5), true);
});

test('Android never exposes a second native media index', () => {
  const songs = ['before', 'selected', 'after'];
  assert.deepEqual(selectNativeWindow(songs, 1, false), { sources: ['selected'], index: 0 });
  assert.deepEqual(selectNativeWindow(songs, 1, true), { sources: songs, index: 1 });
  assert.deepEqual(selectNativeWindow([], 6, false), { sources: [], index: 0 });
});
