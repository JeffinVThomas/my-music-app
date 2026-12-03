import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import remoteSkipPlugin from '../plugins/withAndroidRemoteSkip.cjs';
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

test('Next and Previous share a gate and a rejected switch releases it', async () => {
  let now = 0;
  let releaseNext;
  const calls = [];
  const gate = createManualSkipGate(400, () => now);
  const next = gate.run(async () => {
    calls.push('next');
    await new Promise((resolve) => { releaseNext = resolve; });
    throw Error('track unavailable');
  });
  const rejected = assert.rejects(next, /track unavailable/);

  now = 500;
  await gate.run(async () => { calls.push('previous'); });
  assert.deepEqual(calls, ['next']);

  releaseNext();
  await rejected;
  await gate.run(async () => { calls.push('previous'); });
  assert.deepEqual(calls, ['next', 'previous']);
});

test('Android prebuild reroutes both native skip buttons without changing Expo playlist methods', () => {
  const mobilePackage = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.ok(mobilePackage.expo.autolinking.android.buildFromSource.includes('expo-audio'));
  const require = createRequire(import.meta.url);
  const root = path.dirname(require.resolve('expo-audio/package.json'));
  const native = path.join(root, 'android/src/main/java/expo/modules/audio');
  const playlist = remoteSkipPlugin.patchAndroidPlaylist(readFileSync(path.join(native, 'AudioPlaylist.kt'), 'utf8'));
  assert.match(playlist, /override fun nextTrack\(\) \{\s*requestRemoteSkip\("next"\)/);
  assert.match(playlist, /override fun previousTrack\(\) \{\s*requestRemoteSkip\("previous"\)/);
  assert.match(playlist, /emit\("musicVaultRemoteSkip", mapOf\("direction" to direction\)\)/);
  assert.match(playlist, /fun next\(\) \{\s*if \(ref.hasNextMediaItem\(\)\)/);
  assert.equal(remoteSkipPlugin.patchAndroidPlaylist(playlist), playlist);

  const controls = remoteSkipPlugin.patchAndroidControls(readFileSync(path.join(native, 'service/AudioControlsService.kt'), 'utf8'));
  for (const [method, target] of [
    ['seekToNext', 'nextTrack'], ['seekToNextMediaItem', 'nextTrack'],
    ['seekToPrevious', 'previousTrack'], ['seekToPreviousMediaItem', 'previousTrack'],
  ]) {
    assert.ok(controls.includes('override fun ' + method + '() {'));
    assert.ok(controls.includes('playable.' + target + '() else super.' + method + '()'));
  }
  assert.equal(remoteSkipPlugin.patchAndroidControls(controls), controls);
  assert.throws(() => remoteSkipPlugin.patchAndroidPlaylist('changed upstream API'), /expo-audio changed/);
  assert.throws(() => remoteSkipPlugin.patchAndroidControls('changed upstream API'), /expo-audio changed/);
});
