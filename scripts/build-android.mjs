import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:path';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const ANDROID_DIR = path.join(ROOT, 'android');
const DEBUG_APK = path.join(ANDROID_DIR, 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk');
const OUT_APK_DIR = path.join(ROOT, 'dist', 'android');
const OUT_APK = path.join(OUT_APK_DIR, 'HandTrackingLaneGame.apk');
const APP_ID = 'com.apexhanddrive.app';
const shouldInstall = process.argv.includes('--install');
const isWin = process.platform === 'win32';

function findValidJavaHome() {
  const candidates = [];
  if (process.env.JAVA_HOME) candidates.push(process.env.JAVA_HOME);
  if (isWin) {
    // Check portable JDK on D:\jdk-21* or standard Windows locations
    for (const base of ['D:\\jdk-21', 'D:\\jdk-17', 'C:\\Program Files\\Eclipse Adoptium', 'C:\\Program Files\\Java']) {
      if (fs.existsSync(base)) {
        candidates.push(base);
        try {
          for (const entry of fs.readdirSync(base)) {
            candidates.push(path.join(base, entry));
          }
        } catch {
          // ignore unreadable directories
        }
      }
    }
  }
  const javaBin = isWin ? 'java.exe' : 'java';
  for (const dir of candidates) {
    if (dir && fs.existsSync(path.join(dir, 'bin', javaBin))) {
      return dir;
    }
  }
  return null;
}

function findAndroidSdk() {
  const candidates = [
    process.env.ANDROID_HOME,
    process.env.ANDROID_SDK_ROOT,
    isWin && process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Android', 'Sdk') : null,
    !isWin ? path.join(os.homedir(), 'Android', 'Sdk') : null,
    !isWin ? path.join(os.homedir(), 'Library', 'Android', 'sdk') : null,
  ].filter(Boolean);
  for (const dir of candidates) {
    if (fs.existsSync(dir)) return dir;
  }
  return null;
}

function run(cmd, args, opts = {}) {
  console.log(`\n> ${cmd} ${args.join(' ')}`);
  const useCmdExe = isWin && cmd.endsWith('.cmd');
  const res = spawnSync(useCmdExe ? 'cmd.exe' : cmd, useCmdExe ? ['/c', cmd, ...args] : args, {
    stdio: 'inherit',
    cwd: opts.cwd || ROOT,
    env: opts.env || process.env,
  });
  if (res.status !== 0) {
    throw new Error(`Command failed (${cmd}): exit code ${res.status ?? 'unknown'}`);
  }
}

const javaHome = findValidJavaHome();
if (!javaHome) {
  throw new Error('No working JDK 17/21 found. Set JAVA_HOME to a valid JDK directory and retry.');
}
const androidSdk = findAndroidSdk();
if (!androidSdk) {
  throw new Error('Android SDK not found. Set ANDROID_HOME (or install Android Studio SDK) and retry.');
}

const adbBin = path.join(androidSdk, 'platform-tools', isWin ? 'adb.exe' : 'adb');
const env = {
  ...process.env,
  JAVA_HOME: javaHome,
  ANDROID_HOME: androidSdk,
  ANDROID_SDK_ROOT: androidSdk,
  PATH: `${path.join(javaHome, 'bin')}${path.delimiter}${path.join(androidSdk, 'platform-tools')}${path.delimiter}${process.env.PATH || ''}`,
};

console.log(`Using JAVA_HOME=${javaHome}`);
console.log(`Using ANDROID_HOME=${androidSdk}`);

// Write machine-local android/local.properties (gitignored)
const sdkEscaped = androidSdk.replace(/\\/g, '\\\\').replace(/:/g, '\\:');
fs.writeFileSync(path.join(ANDROID_DIR, 'local.properties'), `sdk.dir=${sdkEscaped}\n`, 'utf8');

const npmCmd = isWin ? 'npm.cmd' : 'npm';
const npxCmd = isWin ? 'npx.cmd' : 'npx';
const gradlewCmd = isWin ? path.join(ANDROID_DIR, 'gradlew.bat') : './gradlew';

// 1. Build web bundle from single source of truth
run(npmCmd, ['run', 'build'], { env });

// 2. Sync web bundle & Capacitor plugins into android/
run(npxCmd, ['cap', 'sync', 'android'], { env });

// 3. Assemble Android debug APK
run(isWin ? 'cmd.exe' : gradlewCmd, isWin ? ['/c', gradlewCmd, 'assembleDebug'] : ['assembleDebug'], {
  cwd: ANDROID_DIR,
  env,
});

if (!fs.existsSync(DEBUG_APK)) {
  throw new Error(`Expected APK not found at ${DEBUG_APK}`);
}

// 4. Copy APK to dist/android/HandTrackingLaneGame.apk
fs.mkdirSync(OUT_APK_DIR, { recursive: true });
fs.copyFileSync(DEBUG_APK, OUT_APK);
const sizeMb = (fs.statSync(OUT_APK).size / (1024 * 1024)).toFixed(2);
console.log(`\nAPK generated: ${OUT_APK} (${sizeMb} MB)`);

// 5. Optional ADB install & launch
if (shouldInstall) {
  if (!fs.existsSync(adbBin)) {
    throw new Error(`adb not found at ${adbBin}`);
  }
  const devicesOut = spawnSync(adbBin, ['devices'], { encoding: 'utf8', env }).stdout || '';
  const connected = devicesOut
    .split(/\r?\n/)
    .slice(1)
    .filter((line) => /\tdevice$/.test(line.trim()));

  if (connected.length === 0) {
    console.warn('\nNo authorized Android device detected via ADB.');
    console.warn(`Connect your phone with USB debugging enabled, or install manually:\n  ${OUT_APK}`);
    process.exit(0);
  }

  run(adbBin, ['install', '-r', OUT_APK], { env });
  run(adbBin, ['shell', 'am', 'start', '-n', `${APP_ID}/.MainActivity`], { env });
  console.log('\nInstalled and launched on connected Android device.');
}
