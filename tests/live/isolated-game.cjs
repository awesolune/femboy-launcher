// Explicit manual live test: downloads Minecraft into a new synthetic profile only.
// Requires --allow-download and an absolute output directory. Never uses the user's profile.
const fs = require('fs');
const path = require('path');
const net = require('net');
const { spawn, execFileSync } = require('child_process');
const { connect } = require('../ui/cdp');
const root = path.resolve(__dirname, '../..');
const output = process.argv[2];
if (!output || !path.isAbsolute(output) || process.argv[3] !== '--allow-download') throw new Error('Provide an absolute output folder and --allow-download');
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function main() {
  const scratch = fs.mkdtempSync(path.join(output, 'fl-live-0112-'));
  const profile = path.join(scratch, 'profile'), target = path.join(scratch, 'other-disk');
  fs.mkdirSync(profile); fs.mkdirSync(target);
  const store = require(path.join(root, 'src/core/store'));
  store.init(profile);
  store.updateSettings({ backgroundUpdateChecks: false, discordRpc: false, readinessCheck: false, modUpdatesCheck: false, importOffer: false, syncDir: '', autoBackup: 'off', gameProxy: false });
  require(path.join(root, 'src/core/accounts')).addOffline('ReleaseProbe');
  const inst = require(path.join(root, 'src/core/instances')).create({ name: 'Isolated release test', version: '1.20.1', loader: 'vanilla' });
  const moved = await require(path.join(root, 'src/core/game-data-migration')).prepare(profile, target);
  store.activateGameLocation({ path: moved.target, id: moved.id });
  const srv = net.createServer();
  await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve));
  const port = srv.address().port;
  await new Promise((resolve) => srv.close(resolve));
  const electron = require(path.join(root, 'node_modules/electron'));
  const child = spawn(electron, ['.', `--user-data-dir=${profile}`, `--remote-debugging-port=${port}`, '--disable-features=CalculateNativeWinOcclusion'], { cwd: root, stdio: 'ignore' });
  let c;
  const result = { scratch, target: moved.target, instance: inst.id, downloadedGame: false, gameStarted: false, agentConnected: false, reachedMenu: false, error: null };
  try {
    let ready = false;
    for (let i = 0; i < 200 && !ready; i++) {
      try { ready = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).some((p) => p.type === 'page'); } catch {}
      if (!ready) await wait(100);
    }
    if (!ready) throw new Error('Test launcher window did not open');
    c = await connect(port);
    for (let i = 0; i < 150; i++) { if ((await c.ev('return !!state.system.dataDir && !!state.instances.length')) === true) break; await wait(100); }
    const state = await c.ev('return {profile:state.system.dataDir,game:state.system.gameDataDir,id:state.instances[0]?.id}');
    if (!state || typeof state !== 'object' || typeof state.profile !== 'string' || typeof state.game !== 'string' || path.resolve(state.profile).toLowerCase() !== path.resolve(profile).toLowerCase() || path.resolve(state.game).toLowerCase() !== path.resolve(moved.target).toLowerCase() || state.id !== inst.id) throw new Error('Isolated profile or game folder mismatch');
    await c.ev(`window.__liveEvents=[]; api.on('game:log', x => window.__liveEvents.push({line:x.line,type:x.type})); window.__liveDone=null; call('game:launch', ${JSON.stringify(inst.id)}, {}).then(()=>window.__liveDone={ok:true},e=>window.__liveDone={ok:false,error:e.message}); return true`);
    const log = path.join(moved.target, 'instances', inst.id, '.minecraft', 'logs', 'latest.log');
    for (let i = 0; i < 180; i++) {
      await wait(2000);
      const live = await c.ev('return {done:window.__liveDone,events:window.__liveEvents.slice(-30)}');
      if (live.done && !live.done.ok) { result.error = live.done.error; break; }
      if (live.done?.ok) result.gameStarted = true;
      if (live.events?.some((e) => /Скин подключён/.test(e.line))) result.agentConnected = true;
      if (fs.existsSync(log)) {
        const text = fs.readFileSync(log, 'utf8');
        result.reachedMenu = /Sound engine started|Created: .*textures\/atlas|Narrator library/i.test(text);
      }
      result.downloadedGame = fs.existsSync(path.join(moved.target, 'minecraft', 'versions', '1.20.1', '1.20.1.jar'));
      if (result.reachedMenu && result.gameStarted) break;
    }
    if (!result.gameStarted || !result.reachedMenu) result.error ||= 'Timed out before the Minecraft menu';
  } catch (error) { result.error = error.message; }
  finally {
    if (c) {
      try { await c.ev(`await call('game:cancel', ${JSON.stringify(inst.id)}).catch(()=>{}); await call('game:kill', ${JSON.stringify(inst.id)}).catch(()=>{}); return true`); } catch {}
      c.close();
    }
    try { execFileSync('taskkill', ['/F', '/T', '/PID', String(child.pid)], { stdio: 'ignore' }); } catch {}
    fs.writeFileSync(path.join(scratch, 'result.json'), JSON.stringify(result, null, 2));
    console.log(JSON.stringify(result));
  }
  if (result.error) process.exitCode = 1;
}
main().catch((error) => { console.error(error.message); process.exitCode = 1; });
