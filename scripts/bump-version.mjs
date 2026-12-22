import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const mode = process.argv[2] || 'patch'; // patch | minor | major
const versionFile = path.join(rootDir, 'VERSION');
const current = fs.readFileSync(versionFile, 'utf8').trim();
const parts = current.split('.').map((n) => parseInt(n, 10) || 0);
while (parts.length < 3) parts.push(0);

if (mode === 'major') {
  parts[0] += 1;
  parts[1] = 0;
  parts[2] = 0;
} else if (mode === 'minor') {
  parts[1] += 1;
  parts[2] = 0;
} else {
  parts[2] += 1;
}

const nextVersion = parts.join('.');
const today = new Date().toISOString().slice(0, 10);

// 1. VERSION
fs.writeFileSync(versionFile, `${nextVersion}\n`, 'utf8');

// 2. package.json
const pkgPath = path.join(rootDir, 'package.json');
const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
pkg.version = nextVersion;
fs.writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');

// 3. src/config/version.json
const vJsonPath = path.join(rootDir, 'src/config/version.json');
const vJson = JSON.parse(fs.readFileSync(vJsonPath, 'utf8'));
vJson.version = nextVersion;
vJson.updatedAt = today;
fs.writeFileSync(vJsonPath, `${JSON.stringify(vJson, null, 2)}\n`, 'utf8');

// 4. vst3-ara2/CMakeLists.txt
const cmakePath = path.join(rootDir, 'vst3-ara2/CMakeLists.txt');
if (fs.existsSync(cmakePath)) {
  const cmake = fs
    .readFileSync(cmakePath, 'utf8')
    .replace(/project\(LuaTuning VERSION [0-9]+\.[0-9]+\.[0-9]+/, `project(LuaTuning VERSION ${nextVersion}`)
    .replace(/project\(VoxeraStudio VERSION [0-9]+\.[0-9]+\.[0-9]+/, `project(LuaTuning VERSION ${nextVersion}`);
  fs.writeFileSync(cmakePath, cmake, 'utf8');
}

// 5. vst3-ara2/Source/AudioEngine/VocalPresetConfig.h
const presetPath = path.join(rootDir, 'vst3-ara2/Source/AudioEngine/VocalPresetConfig.h');
if (fs.existsSync(presetPath)) {
  const preset = fs
    .readFileSync(presetPath, 'utf8')
    .replace(/kPluginVersion\s*=\s*"[^"]+";/, `kPluginVersion = "${nextVersion}";`);
  fs.writeFileSync(presetPath, preset, 'utf8');
}

// 6. HANDOFF.md version stamp
const handoffPath = path.join(rootDir, 'HANDOFF.md');
if (fs.existsSync(handoffPath)) {
  const handoff = fs
    .readFileSync(handoffPath, 'utf8')
    .replace(/Current Version: `v[0-9]+\.[0-9]+\.[0-9]+`/, `Current Version: \`v${nextVersion}\``)
    .replace(/Last Updated: `[0-9]{4}-[0-9]{2}-[0-9]{2}`/, `Last Updated: \`${today}\``);
  fs.writeFileSync(handoffPath, handoff, 'utf8');
}

console.log(`Bumped LửaTuning version: ${current} -> ${nextVersion}`);
