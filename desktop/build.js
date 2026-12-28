// Builds AD Tool.app and puts it in Applications. Run it on a Mac with: npm run mac
import { execFileSync } from 'node:child_process';
import { access, chmod, cp, copyFile, mkdir, mkdtemp, readFile, rename, rm } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { packager } from '@electron/packager';

const ELECTRON = '45.8.2';
const REPO = dirname(dirname(fileURLToPath(import.meta.url)));
const APPS = process.env.APPS || '/Applications';
const HOME = join(homedir(), 'Library/Application Support/AD Tool');
const run = (command, ...args) => execFileSync(command, args, { stdio: ['ignore', 'ignore', 'inherit'] });
const exists = (path) => access(path).then(() => true, () => false);

if (process.platform !== 'darwin') throw new Error('The Mac app can only be built on a Mac');
if (isOpen()) throw new Error('AD Tool is open. Quit it first, then run this again');
const { version } = JSON.parse(await readFile(join(REPO, 'package.json'), 'utf8'));
const work = await mkdtemp(join(tmpdir(), 'adtool-'));

// Only these go in the app, so keys and projects never can.
const INSIDE = /^\/(package\.json|src|dist|web|public|desktop|desktop\/main\.js|node_modules)(\/|$)/;
const EXTRA = /^\/(desktop\/(?!main\.js$)|node_modules\/(onnxruntime-web|\.cache|\.vite)(\/|$)|node_modules\/onnxruntime-node\/bin\/napi-v\d+\/(?!darwin))/;

try {
  const [folder] = await packager({
    dir: REPO,
    out: work,
    name: 'AD Tool',
    appBundleId: 'io.github.anadrake.adtool',
    appVersion: version,
    appCategoryType: 'public.app-category.graphics-design',
    electronVersion: ELECTRON,
    platform: 'darwin',
    arch: process.arch,
    icon: await makeIcon(),
    ignore: (path) => Boolean(path) && (!INSIDE.test(path) || EXTRA.test(path)),
    asar: false, // sharp and onnxruntime load libraries that sit next to them
    prune: true,
    quiet: true,
  });
  const made = join(folder, 'AD Tool.app');
  // Signed for this Mac only. Giving it to other people needs an Apple developer account.
  run('codesign', '--force', '--deep', '--sign', '-', made);
  run('codesign', '--verify', '--deep', '--strict', made);

  await bringOver();

  const place = join(APPS, 'AD Tool.app');
  const next = join(APPS, '.AD Tool.new.app');
  await rm(next, { recursive: true, force: true });
  run('ditto', made, next);
  await rm(place, { recursive: true, force: true });
  await rename(next, place);
  console.log(`AD Tool ${version} is in ${APPS}`);
} finally {
  await rm(work, { recursive: true, force: true });
}

function isOpen() {
  try {
    run('pgrep', '-f', `${APPS}/AD Tool.app/Contents/MacOS/`);
    return true;
  } catch {
    return false;
  }
}

/** Turns desktop/icon.png (1024 x 1024) into a Mac icon. To change the icon, replace that file and run this again. */
async function makeIcon() {
  const set = join(work, 'icon.iconset');
  await mkdir(set);
  for (const size of [16, 32, 128, 256, 512]) {
    run('sips', '-z', size, size, join(REPO, 'desktop/icon.png'), '--out', join(set, `icon_${size}x${size}.png`));
    run('sips', '-z', size * 2, size * 2, join(REPO, 'desktop/icon.png'), '--out', join(set, `icon_${size}x${size}@2x.png`));
  }
  const icon = join(work, 'icon.icns');
  run('iconutil', '-c', 'icns', set, '-o', icon);
  return icon;
}

/** The first time, copies the projects and keys of the browser version into the app. The originals stay as they are. */
async function bringOver() {
  if (await exists(join(HOME, 'data')) || !(await exists(join(REPO, 'data')))) return;
  await mkdir(HOME, { recursive: true });
  const copying = join(HOME, 'data.copying');
  await rm(copying, { recursive: true, force: true });
  await cp(join(REPO, 'data'), copying, { recursive: true, preserveTimestamps: true });
  await rename(copying, join(HOME, 'data'));
  if (await exists(join(REPO, '.env')) && !(await exists(join(HOME, '.env')))) {
    await copyFile(join(REPO, '.env'), join(HOME, '.env'));
    await chmod(join(HOME, '.env'), 0o600);
  }
  console.log('Copied your projects, Library and keys into the app');
}
