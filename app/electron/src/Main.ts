import path from 'path';
import fs from 'fs/promises';
import { createServer } from 'http';
import { app } from 'electron';
import { Command } from 'commander';
import { Logger } from './Logger';
import { IPC } from './ipc/InterProcessCommunication';
import { ApplicationWindow } from './ipc/ApplicationWindow';
import { FetchProvider } from './ipc/FetchProvider';
import { InitializeMenu } from './Menu';
import { BloatGuard } from './ipc/BloatGuard';
import { RemoteBrowserWindowController } from './ipc/RemoteBrowserWindow';
import { RPCServer } from '../../src/rpc/Server';
import { RemoteProcedureCallManager } from './ipc/RemoteProcedureCallManager';
import { RemoteProcedureCallContract } from './ipc/RemoteProcedureCallContract';
process.env['ELECTRON_DISABLE_SECURITY_WARNINGS'] = 'true';

type CLIOptions = {
    origin?: string;
}

app.commandLine.appendSwitch('allow-running-insecure-content');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');

function ParseCLI(): CLIOptions {
    try {
        const argv = new Command()
            .allowUnknownOption(true)
            .allowExcessArguments(true)
            .option('--origin [url]', 'custom location from which the web-app shall be loaded')
            .parse(process.argv, { from: 'electron' });
        return argv.opts<CLIOptions>();
    } catch {
        return {};
    }
}

type Manifest = {
    url: string;
    'user-agent': undefined | string;
    'user-data-dir': undefined | string;
};

async function LoadManifest(): Promise<Manifest> {
    const file = path.resolve(app.getAppPath(), 'package.json');
    const content = await fs.readFile(path.normalize(file), { encoding: 'utf-8' });
    return JSON.parse(content) as Manifest;
}

async function SetupUserDataDirectory(manifest: Manifest): Promise<void> {
    const userDataDir = manifest['user-data-dir'];
    // TODO: Do not replace when already set via commandline
    if(/* !argv['user-data-dir'] && */ userDataDir) {
        app.setPath('userData', path.isAbsolute(userDataDir) ? userDataDir : path.resolve(path.dirname(app.getPath('exe')), userDataDir));
    }
}

async function CreateApplicationWindow(): Promise<ApplicationWindow> {
    const win = new ApplicationWindow({
        show: false,
        width: 1280,
        height: 800,
        center: true,
        frame: false,
        transparent: true,
        //icon: path.join(process.env.VITE_PUBLIC, 'electron-vite.svg'),
        webPreferences: {
            sandbox: false,
            webSecurity: false, // Bypass CORS checks
            contextIsolation: true,
            nodeIntegration: false,
            nodeIntegrationInWorker: false,
            nodeIntegrationInSubFrames: false,
            disableBlinkFeatures: 'AutomationControlled',
            preload: path.resolve(app.getAppPath(), 'preload.js'),
        },
    });

    win.setMenuBarVisibility(false);
    win.on('closed', () => app.quit());

    return win;
}

const mimeTypes: Record<string, string> = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
    '.ico': 'image/x-icon',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2',
    '.ttf': 'font/ttf',
    '.wasm': 'application/wasm',
    '.md': 'text/markdown; charset=utf-8',
};

/**
 * Serve the web-app bundled in the `web` directory of the application (if any) from a local HTTP server.
 * A fixed port is used, so the origin (and with it the persisted user data) stays the same between launches.
 * @returns The origin of the local server, or `undefined` when no web-app is bundled.
 */
async function ServeBundledWebApp(port = 47_217): Promise<string | undefined> {
    const root = path.resolve(app.getAppPath(), 'web');
    try {
        await fs.access(path.join(root, 'index.html'));
    } catch {
        return undefined;
    }
    const origin = `http://127.0.0.1:${port}/`;
    const server = createServer(async (request, response) => {
        try {
            const pathname = decodeURIComponent(new URL(request.url ?? '/', origin).pathname);
            let file = path.resolve(root, '.' + pathname);
            if(!file.startsWith(root)) {
                response.writeHead(403).end();
                return;
            }
            const stat = await fs.stat(file).catch(() => undefined);
            if(!stat?.isFile()) {
                file = stat?.isDirectory() ? path.join(file, 'index.html') : path.join(root, 'index.html');
            }
            const content = await fs.readFile(file);
            response.writeHead(200, {
                'Content-Type': mimeTypes[path.extname(file).toLowerCase()] ?? 'application/octet-stream',
                'Service-Worker-Allowed': '/',
                'Cache-Control': 'no-cache',
            }).end(content);
        } catch {
            response.writeHead(404).end();
        }
    });
    await new Promise<void>((resolve, reject) => {
        // When the port is already taken, it is most likely served by another running instance of this application
        server.once('error', (error: NodeJS.ErrnoException) => error.code === 'EADDRINUSE' ? resolve() : reject(error));
        server.listen(port, '127.0.0.1', () => resolve());
    });
    return origin;
}

function CheckHostPermission(url: string, appURI: URL) {
    try {
        return new URL(url).hostname === appURI.hostname;
    } catch {
        return false;
    }
}

function UpdatePermissions(session: Electron.Session, appURI: URL) {
    session.setPermissionCheckHandler((webContents, permission, requestingOrigin) => CheckHostPermission(requestingOrigin, appURI));
    session.setPermissionRequestHandler((webContents, permission, callback, details) => callback(CheckHostPermission(details.requestingUrl, appURI)));
    // TODO: May remove the following workaround when https://github.com/electron/electron/issues/41957 is solved
    session.on('file-system-access-restricted', (event, details, callback) => callback(CheckHostPermission(details.origin, appURI) ? 'allow' : 'deny'));
}

async function OpenWindow(): Promise<void> {
    try {
        InitializeMenu();
        const argv = ParseCLI();
        const manifest = await LoadManifest();
        await SetupUserDataDirectory(manifest);
        app.userAgentFallback = manifest['user-agent'] ?? app.userAgentFallback.split(/\s+/).filter(segment => !/(hakuneko|electron)/i.test(segment)).join(' ');
        await app.whenReady();
        const win = await CreateApplicationWindow();
        const uri = new URL(argv.origin ?? await ServeBundledWebApp() ?? manifest.url ?? 'about:blank');
        UpdatePermissions(win.webContents.session, uri);

        new Logger(win.webContents);
        const ipc = new IPC(win.webContents);
        const rpc = new RPCServer('/hakuneko', new RemoteProcedureCallContract(ipc, win.webContents));
        new RemoteProcedureCallManager(rpc, ipc);
        new FetchProvider(ipc, win.webContents);
        new RemoteBrowserWindowController(ipc);
        new BloatGuard(ipc, win.webContents);
        win.RegisterChannels(ipc);
        await win.loadURL(uri.href).catch(error => console.warn(error));
    } catch(error) {
        console.error(error);
        app.quit();
    }
}

OpenWindow();