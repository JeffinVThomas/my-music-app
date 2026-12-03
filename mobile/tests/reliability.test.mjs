import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequestSequence } from '../src/services/requestSequence.ts';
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
