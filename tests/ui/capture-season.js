// Manual visual QA on an isolated profile. Outputs to the supplied directory.
const fs = require('fs');
const os = require('os');
const path = require('path');
const net = require('net');
const { spawn, execFileSync } = require('child_process');
const { build } = require('./profile');

const output = process.argv[2];
if (!output || !path.isAbsolute(output)) throw new Error('Provide an absolute output directory');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function main() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-season-preview-'));
  const profile = path.join(tmp, 'profile');
  fs.mkdirSync(profile); build(profile);
  const server = net.createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  const child = spawn(require('electron'), ['.', `--user-data-dir=${profile}`, `--remote-debugging-port=${port}`], { cwd: path.join(__dirname, '../..'), stdio: 'ignore' });
  let ws;
  try {
    let page;
    for (let i = 0; i < 200 && !page; i++) {
      try { page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((p) => p.type === 'page'); } catch {}
      if (!page) await sleep(100);
    }
    if (!page) throw new Error('Electron window did not open');
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { ws.addEventListener('open', resolve, { once: true }); ws.addEventListener('error', reject, { once: true }); });
    let id = 0; const pending = new Map();
    ws.addEventListener('message', (event) => { const msg = JSON.parse(event.data); if (pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); } });
    const send = (method, params = {}) => new Promise((resolve) => { const n = ++id; pending.set(n, resolve); ws.send(JSON.stringify({ id: n, method, params })); });
    await sleep(2500);
    for (const [theme, name] of [['sakura', 'season-light.png'], ['midnight', 'season-dark.png']]) {
      await send('Runtime.evaluate', { expression: `state.settings.theme='${theme}'; state.settings.seasonal=true; applyTheme(); document.documentElement.dataset.season='newyear'; if (document.querySelector('#modal').classList.contains('open')) closeModal();` });
      await sleep(600);
      const shot = await send('Page.captureScreenshot', { format: 'png' });
      if (!shot.result?.data) throw new Error('Screenshot failed');
      fs.writeFileSync(path.join(output, name), Buffer.from(shot.result.data, 'base64'));
    }
    await send('Runtime.evaluate', { expression: `showPage('settings'); showSection('look'); document.querySelector('#desktopWallpapers').scrollIntoView({block:'center'});` });
    await sleep(600);
    const settings = await send('Page.captureScreenshot', { format: 'png' });
    if (!settings.result?.data) throw new Error('Settings screenshot failed');
    fs.writeFileSync(path.join(output, 'wallpaper-settings.png'), Buffer.from(settings.result.data, 'base64'));
    await send('Runtime.evaluate', { expression: `showPage('accounts'); document.querySelector('#skinCard').scrollIntoView({block:'center'});` });
    await sleep(1800);
    const skin = await send('Page.captureScreenshot', { format: 'png' });
    if (!skin.result?.data) throw new Error('Skin screenshot failed');
    fs.writeFileSync(path.join(output, 'boykisser-skin.png'), Buffer.from(skin.result.data, 'base64'));
  } finally {
    ws?.close();
    try { execFileSync('taskkill', ['/F', '/T', '/PID', String(child.pid)], { stdio: 'ignore' }); } catch {}
    await sleep(500);
    fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
