const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const os = require('os');
const wallpaper = require('../src/core/desktop-wallpaper');

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-wallpaper-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const profile = path.join(root, 'profile');
  const assets = path.join(root, 'assets');
  fs.mkdirSync(profile); fs.mkdirSync(assets);
  fs.writeFileSync(path.join(assets, 'sakura-day.jpg'), 'day image');
  fs.writeFileSync(path.join(assets, 'sakura-night.jpg'), 'night image');
  return { profile, assets, platform: 'win32' };
}

test('only an explicit selection applies a persistent copy of the selected image', async (t) => {
  const opts = fixture(t);
  const calls = [];
  opts.setWallpaper = async (file) => calls.push({ file, data: fs.readFileSync(file, 'utf8') });
  assert.equal(calls.length, 0);
  assert.deepEqual(await wallpaper.apply('day', opts), { id: 'day' });
  assert.deepEqual(await wallpaper.apply('night', opts), { id: 'night' });
  assert.deepEqual(calls.map((x) => x.data), ['day image', 'night image']);
  assert.ok(calls.every((x) => x.file.startsWith(path.join(opts.profile, 'desktop-wallpapers') + path.sep)));
  await wallpaper.apply('day', opts);
  assert.equal(calls[0].file, calls[2].file);
});

test('rejects unknown selection, non-Windows and damaged stored copies', async (t) => {
  const opts = fixture(t); let called = false;
  opts.setWallpaper = async () => { called = true; };
  await assert.rejects(wallpaper.apply('../other', opts), /Неизвестные/);
  await assert.rejects(wallpaper.apply('day', { ...opts, platform: 'linux' }), /Windows/);
  assert.equal(called, false);
  await wallpaper.apply('day', opts);
  const dir = path.join(opts.profile, 'desktop-wallpapers');
  fs.writeFileSync(path.join(dir, fs.readdirSync(dir)[0]), 'changed');
  called = false;
  await assert.rejects(wallpaper.apply('day', opts), /повреждена/);
  assert.equal(called, false);
});

test('reports a Windows failure without changing the source asset', async (t) => {
  const opts = fixture(t);
  opts.setWallpaper = async () => { throw new Error('system refused'); };
  await assert.rejects(wallpaper.apply('night', opts), /system refused/);
  assert.equal(fs.readFileSync(path.join(opts.assets, 'sakura-night.jpg'), 'utf8'), 'night image');
});

test('Windows invocation passes the persistent path as data to a fixed command', async (t) => {
  const opts = fixture(t);
  const child = require('child_process');
  const original = child.execFile;
  const modulePath = require.resolve('../src/core/desktop-wallpaper');
  let invoked;
  try {
    child.execFile = (file, args, options, done) => { invoked = { file, args, options }; done(null); };
    delete require.cache[modulePath];
    const isolated = require(modulePath);
    await isolated.apply('day', opts);
    assert.match(invoked.file, /powershell\.exe$/i);
    assert.equal(invoked.options.windowsHide, true);
    assert.equal(invoked.args[0], '-NoProfile');
    assert.match(invoked.args.at(-1), /SystemParametersInfo/);
    assert.ok(invoked.options.env.FL_DESKTOP_WALLPAPER.startsWith(path.join(opts.profile, 'desktop-wallpapers') + path.sep));
    assert.ok(!invoked.args.at(-1).includes(opts.profile));
  } finally { child.execFile = original; delete require.cache[modulePath]; }
});
