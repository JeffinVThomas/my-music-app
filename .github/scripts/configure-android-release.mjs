import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

export function computeVersionCode(runNumber, base = '1') {
  const parse = (value) => /^\d+$/.test(value) ? Number(value) : NaN;
  const run = parse(runNumber);
  const offset = parse(base || '1');
  const version = run + offset;
  if (!Number.isSafeInteger(run) || run < 1 || !Number.isSafeInteger(offset) || offset < 0 ||
      !Number.isSafeInteger(version) || version > 2_100_000_000) {
    throw new Error('Invalid Android version code: check GITHUB_RUN_NUMBER and ANDROID_VERSION_CODE_BASE.');
  }
  return version;
}

function replaceOnce(source, pattern, replacement, name) {
  if ([...source.matchAll(new RegExp(pattern.source, pattern.flags.replace('g', '') + 'g'))].length !== 1) {
    throw new Error('Expected exactly one ' + name + ' in generated Android Gradle file; refusing to sign.');
  }
  return source.replace(pattern, replacement);
}

export function configureReleaseGradle(source, version) {
  if (!Number.isSafeInteger(version) || version < 1 || version > 2_100_000_000) {
    throw new Error('Invalid Android version code.');
  }
  const newline = source.includes('\r\n') ? '\r\n' : '\n';
  const releaseSigning = [
    '        musicVaultRelease {',
    '            storeFile file(System.getenv("ANDROID_KEYSTORE_PATH"))',
    '            storePassword System.getenv("ANDROID_KEYSTORE_PASSWORD")',
    '            keyAlias System.getenv("ANDROID_KEY_ALIAS")',
    '            keyPassword System.getenv("ANDROID_KEY_PASSWORD")',
    '        }',
  ].join(newline);
  let result = replaceOnce(source, /^([ \t]*versionCode[ \t]+)\d+[ \t]*$/m, (_, prefix) => prefix + version, 'versionCode');
  result = replaceOnce(result, /^([ \t]*signingConfigs[ \t]*\{)[ \t]*$/m, (_, opening) => opening + newline + releaseSigning, 'signingConfigs block');
  return replaceOnce(
    result,
    /^([ \t]*release[ \t]*\{(?:[ \t]*\r?\n)(?:[ \t]*\/\/[^\r\n]*\r?\n)*[ \t]*signingConfig[ \t]+)signingConfigs\.debug\b/m,
    (_, prefix) => prefix + 'signingConfigs.musicVaultRelease',
    'release signing configuration',
  );
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const gradlePath = process.argv[2];
  if (!gradlePath) throw new Error('Pass the generated app/build.gradle path.');
  const version = computeVersionCode(process.env.GITHUB_RUN_NUMBER, process.env.ANDROID_VERSION_CODE_BASE);
  const source = readFileSync(gradlePath, 'utf8');
  writeFileSync(gradlePath, configureReleaseGradle(source, version));
  console.log('Configured Android release versionCode ' + version);
}
