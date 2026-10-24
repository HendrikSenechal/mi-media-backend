// Builds an upload package for Node.js hosting (Alfanet / DirectAdmin's
// Node.js app): pnpm package:hosting
//
// release/mi-media-backend/  and  release/mi-media-backend.zip  with
//   dist/          the built backend (startup file: dist/main.js)
//   migrations/    run on start with RUN_MIGRATIONS=true
//   package.json   only the runtime packages, pinned to the exact versions
//                  installed here, so the server's npm install gets the same
//
// No node_modules: the server installs them itself ("Run NPM Install"),
// because sharp and argon2 need Linux builds. No .env: the settings are the
// app's environment variables in the control panel.
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const release = path.join(root, 'release');
const target = path.join(release, 'mi-media-backend');
const zip = path.join(release, 'mi-media-backend.zip');

console.log('Building...');
execSync('pnpm build', { cwd: root, stdio: 'inherit' });

fs.rmSync(release, { recursive: true, force: true });
fs.mkdirSync(target, { recursive: true });

// The build, without type declarations and the build cache
fs.cpSync(path.join(root, 'dist'), path.join(target, 'dist'), {
  recursive: true,
  filter: (src) => !src.endsWith('.d.ts') && !src.endsWith('.tsbuildinfo'),
});
fs.cpSync(path.join(root, 'migrations'), path.join(target, 'migrations'), { recursive: true });

// Runtime dependencies at their installed versions
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const installed = (name) => JSON.parse(fs.readFileSync(path.join(root, 'node_modules', name, 'package.json'), 'utf8')).version;
const dependencies = Object.fromEntries(Object.keys(pkg.dependencies).map((name) => [name, installed(name)]));

fs.writeFileSync(
  path.join(target, 'package.json'),
  JSON.stringify(
    {
      name: pkg.name,
      version: pkg.version,
      private: true,
      description: 'Mi Media backend (built). Startup file: dist/main.js',
      scripts: { start: 'node dist/main.js' },
      engines: { node: '>=20' },
      dependencies,
    },
    null,
    2,
  ) + '\n',
);

// The zip to upload, made by bsdtar: Windows' own tar.exe (not the GNU tar
// of Git Bash, which can't write zip and reads "G:" as a remote host), or
// the system tar elsewhere. Relative paths, run from release/.
const tar = process.platform === 'win32' ? path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe') : 'tar';
execSync(`"${tar}" -a -c -f mi-media-backend.zip mi-media-backend`, { cwd: release, stdio: 'inherit' });

const kb = (file) => Math.round(fs.statSync(file).size / 1024);
console.log(`\nPackage: ${path.relative(root, target)}\nZip:     ${path.relative(root, zip)} (${kb(zip)} KB)`);
console.log('Dependencies:', Object.entries(dependencies).map(([n, v]) => `${n}@${v}`).join(', '));
