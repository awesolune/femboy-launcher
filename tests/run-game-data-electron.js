const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-move-electron-'));
try {
  const profile = path.join(root, 'profile');
  const target = path.join(root, 'target');
  const result = path.join(root, 'result.txt');
  const world = path.join(profile, 'instances', 'one', '.minecraft', 'saves', 'world');
  fs.mkdirSync(world, { recursive: true });
  fs.mkdirSync(target);
  fs.writeFileSync(path.join(world, 'level.dat'), 'world-data');
  fs.writeFileSync(path.join(profile, 'instances', 'one', 'instance.json'), JSON.stringify({ id: 'one', name: 'Test', version: '1.20.1', loader: 'vanilla' }));
  fs.writeFileSync(path.join(profile, 'launcher.json'), JSON.stringify({ settings: { lang: 'ru', discordRpc: false, backgroundUpdateChecks: false, readinessCheck: false, modUpdatesCheck: false, importOffer: false } }));
  function run(phase, expected) {
    fs.rmSync(result, { force: true });
    const child = spawnSync(require('electron'), [path.join(__dirname, 'electron', 'game-data-move.js')], {
      env: { ...process.env, FL_TEST_PROFILE: profile, FL_TEST_TARGET: target, FL_TEST_RESULT: result, FL_TEST_PHASE: phase },
      stdio: 'ignore', timeout: 60000,
    });
    const text = fs.existsSync(result) ? fs.readFileSync(result, 'utf8') : 'Electron did not write a result';
    if (child.error || child.status !== 0 || text !== expected) throw new Error(`${phase}: ${text}`);
    console.log(`${phase}: ${text}`);
  }
  run('move', 'ok');
  run('restart', 'restart-ok');
  const saved = JSON.parse(fs.readFileSync(path.join(profile, 'game-location.json'), 'utf8'));
  fs.renameSync(saved.path, saved.path + '-offline');
  run('missing', 'missing-ok');
  if (!fs.existsSync(path.join(profile, 'instances', 'one', '.minecraft', 'saves', 'world', 'level.dat'))) throw new Error('original world missing');
} finally {
  fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}
