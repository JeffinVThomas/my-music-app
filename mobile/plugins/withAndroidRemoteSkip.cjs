const fs = require('node:fs/promises');
const path = require('node:path');
const { withDangerousMod } = require('expo/config-plugins');

// Keep the system's Next/Previous buttons, but send their commands to the app
// instead of seeking a second index in Media3's single-item Android timeline.
const original = `  override fun nextTrack() {
    next()
  }

  override fun previousTrack() {
    previous()
  }`;
const replacement = `  // Music Vault remote skip: the app owns the queue, not the media session.
  private var lastRemoteSkipMs: Long? = null

  private fun requestRemoteSkip(direction: String) {
    val now = android.os.SystemClock.elapsedRealtime()
    if (lastRemoteSkipMs?.let { now - it < 400L } == true) return
    lastRemoteSkipMs = now
    emit("musicVaultRemoteSkip", mapOf("direction" to direction))
  }

  override fun nextTrack() {
    requestRemoteSkip("next")
  }

  override fun previousTrack() {
    requestRemoteSkip("previous")
  }`;

const originalService = '      override fun getAvailableCommands(): Player.Commands {';
const patchedService = `      // Route standard Android transport commands through the same app skip event
      // as the explicit notification actions, including on Android 13+.
      override fun seekToNext() {
        if (playable is expo.modules.audio.AudioPlaylist) playable.nextTrack() else super.seekToNext()
      }

      override fun seekToNextMediaItem() {
        if (playable is expo.modules.audio.AudioPlaylist) playable.nextTrack() else super.seekToNextMediaItem()
      }

      override fun seekToPrevious() {
        if (playable is expo.modules.audio.AudioPlaylist) playable.previousTrack() else super.seekToPrevious()
      }

      override fun seekToPreviousMediaItem() {
        if (playable is expo.modules.audio.AudioPlaylist) playable.previousTrack() else super.seekToPreviousMediaItem()
      }

${originalService}`;

function patch(source, before, after, file) {
  const crlf = source.includes('\r\n');
  const normalized = source.replace(/\r\n/g, '\n');
  if (normalized.includes(after)) return source;
  if (normalized.split(before).length !== 2) {
    throw new Error('Music Vault: expo-audio changed ' + file + '. Review the Android remote skip adapter before upgrading.');
  }
  const patched = normalized.replace(before, after);
  return crlf ? patched.replace(/\n/g, '\r\n') : patched;
}

function patchAndroidPlaylist(source) {
  return patch(source, original, replacement, 'AudioPlaylist.kt');
}

function patchAndroidControls(source) {
  const routed = patch(source, originalService, patchedService, 'AudioControlsService.kt');
  const builder = '        val commands = super.getAvailableCommands().buildUpon()';
  const advertised = `${builder}
        if (playable is expo.modules.audio.AudioPlaylist) {
          if (options?.showNextTrack == true) {
            commands.add(Player.COMMAND_SEEK_TO_NEXT)
            commands.add(Player.COMMAND_SEEK_TO_NEXT_MEDIA_ITEM)
          }
          if (options?.showPreviousTrack == true) {
            commands.add(Player.COMMAND_SEEK_TO_PREVIOUS)
            commands.add(Player.COMMAND_SEEK_TO_PREVIOUS_MEDIA_ITEM)
          }
        }`;
  const commands = patch(routed, builder, advertised, 'AudioControlsService.kt');
  const marker = '      override fun getSeekForwardIncrement()';
  return patch(commands, marker, `      override fun isCommandAvailable(command: Int): Boolean =
        getAvailableCommands().contains(command)

${marker}`, 'AudioControlsService.kt');
}

module.exports = function withAndroidRemoteSkip(config) {
  return withDangerousMod(config, ['android', async (config) => {
    const projectRoot = config.modRequest.projectRoot;
    const packageRoot = path.dirname(require.resolve('expo-audio/package.json', { paths: [projectRoot] }));
    const nativeRoot = path.join(packageRoot, 'android/src/main/java/expo/modules/audio');
    const changes = await Promise.all([
      ['AudioPlaylist.kt', patchAndroidPlaylist],
      ['service/AudioControlsService.kt', patchAndroidControls],
    ].map(async ([file, transform]) => {
      const filePath = path.join(nativeRoot, file);
      const source = await fs.readFile(filePath, 'utf8');
      return { filePath, source, patched: transform(source) };
    }));
    for (const { filePath, source, patched } of changes) {
      if (source !== patched) await fs.writeFile(filePath, patched, 'utf8');
    }
    return config;
  }]);
};
module.exports.patchAndroidPlaylist = patchAndroidPlaylist;
module.exports.patchAndroidControls = patchAndroidControls;
