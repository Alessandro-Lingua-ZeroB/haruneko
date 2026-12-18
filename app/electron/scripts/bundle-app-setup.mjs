/**
 * Create a Windows installer (x64) of the Electron client, which includes the web-app instead of loading it from the website.
 *
 * Requires Inno Setup 6: `winget install --id JRSoftware.InnoSetup -e --source winget --scope user`
 * (or set the ISCC environment variable to the path of ISCC.exe).
 *
 * Run from the `app/electron` directory with `npm run bundle:setup`.
 */
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { execFileSync, execSync } from 'node:child_process';

if (process.platform !== 'win32') {
    console.error('The Windows installer can only be created on Windows.');
    process.exit(1);
}

const pkgConfig = JSON.parse(await fs.readFile('package.json'));
const dirRepo = path.resolve('..', '..');
const dirWeb = path.join(dirRepo, 'web');
const dirRes = path.resolve('..', 'res', process.platform);
const dirOut = path.resolve('bundle', 'HakuNeko-win32-x64');
const dirElectron = path.join(dirRepo, 'node_modules', 'electron', 'dist');
const setupScript = path.resolve('scripts', 'bundle-app-setup.iss');

function FindInnoSetupCompiler() {
    const candidates = [
        process.env.ISCC,
        path.join(process.env.LOCALAPPDATA ?? os.homedir(), 'Programs', 'Inno Setup 6', 'ISCC.exe'),
        path.join(process.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)', 'Inno Setup 6', 'ISCC.exe'),
        path.join(process.env.ProgramFiles ?? 'C:\\Program Files', 'Inno Setup 6', 'ISCC.exe'),
    ];
    const compiler = candidates.find(candidate => candidate && existsSync(candidate));
    if (!compiler) {
        throw new Error('Inno Setup 6 not found, install it with: winget install --id JRSoftware.InnoSetup -e --source winget --scope user');
    }
    return compiler;
}

const compiler = FindInnoSetupCompiler();

console.log('Building web-app ...');
execSync('npm run build', { cwd: dirWeb, stdio: 'inherit' });

console.log('Building electron shell ...');
execSync('npm run build', { stdio: 'inherit' });

console.log('Assembling application:', dirOut);
await fs.rm(dirOut, { recursive: true, force: true });
await fs.cp(dirElectron, dirOut, { recursive: true });
await fs.rm(path.join(dirOut, 'resources', 'default_app.asar'), { force: true });
const dirApp = path.join(dirOut, 'resources', 'app');
await fs.cp(path.resolve('build'), dirApp, { recursive: true });
await fs.cp(path.join(dirWeb, 'build'), path.join(dirApp, 'web'), { recursive: true });

const binary = path.join(dirOut, 'electron.exe');
execFileSync(path.join(dirRes, 'rcedit64.exe'), [
    binary,
    '--set-version-string', 'ProductName', pkgConfig.title,
    '--set-version-string', 'FileDescription', pkgConfig.description,
    '--set-version-string', 'OriginalFilename', 'hakuneko.exe',
    '--set-icon', path.join(dirRes, 'app.ico'),
], { stdio: 'inherit' });
await fs.rename(binary, path.join(dirOut, 'hakuneko.exe'));

console.log('Compiling installer ...');
execFileSync(compiler, [ '/Q', setupScript ], { stdio: 'inherit' });
console.log('Installer created in:', path.dirname(dirOut));
