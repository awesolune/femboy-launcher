const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { prepare, assertJavaPaths } = require('../src/core/game-data-migration');
const { profile, put } = require('./helpers');

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-migrate-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const source = path.join(dir, 'profile');
  const parent = path.join(dir, 'disk');
  fs.mkdirSync(parent);
  for (const part of ['minecraft', 'instances', 'java']) {
    fs.mkdirSync(path.join(source, part), { recursive: true });
    fs.writeFileSync(path.join(source, part, 'test'), part);
  }
  fs.writeFileSync(path.join(source, 'launcher.json'), 'private');
  return { source, parent };
}

test('prepares verified game directories without touching the old profile or copying account data', async (t) => {
  const { source, parent } = fixture(t);
  const result = await prepare(source, parent);
  for (const part of result.parts) {
    assert.equal(fs.readFileSync(path.join(result.target, part, 'test'), 'utf8'), part);
    assert.equal(fs.readFileSync(path.join(source, part, 'test'), 'utf8'), part);
  }
  assert.equal(fs.existsSync(path.join(result.target, 'launcher.json')), false);
});

test('refuses target inside source and changes to an earlier directory', async (t) => {
  const { source, parent } = fixture(t);
  await assert.rejects(prepare(source, path.join(source, 'minecraft')), /вне текущих/);
  await assert.rejects(prepare(source, parent, {
    progress: ({ part }) => {
      if (part === 'instances') fs.writeFileSync(path.join(source, 'minecraft', 'test'), 'changed');
    },
  }), /изменились/);
  assert.equal(fs.readFileSync(path.join(source, 'minecraft', 'test'), 'utf8'), 'changed');
});

test('switches an isolated profile, restores trash, survives restart and refuses a missing disk', async (t) => {
  const p = profile();
  t.after(() => p.done());
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-target-'));
  t.after(() => fs.rmSync(parent, { recursive: true, force: true }));
  const instances = p.load('core/instances');
  const trash = p.load('core/trash');
  const a = instances.create({ name: 'world', version: '1.20.1' });
  const b = instances.create({ name: 'trash', version: '1.20.1' });
  put(instances.gameDir(a.id), { 'saves/world/level.dat': 'saved world' });
  trash.move(b.id);
  put(p.dir, { [`snapshots/${a.id}/keep`]: 'restore point' });
  const result = await prepare(p.dir, parent);
  p.store.activateGameLocation({ path: result.target, id: result.id });
  assert.equal(fs.readFileSync(path.join(instances.gameDir(a.id), 'saves/world/level.dat'), 'utf8'), 'saved world');
  assert.equal(fs.readFileSync(path.join(p.store.gameBase(), 'snapshots', a.id, 'keep'), 'utf8'), 'restore point');
  trash.restore(b.id);
  assert.equal(instances.get(b.id).id, b.id);
  p.store.init(p.dir);
  assert.equal(instances.get(a.id).id, a.id);
  assert.equal(instances.get(b.id).id, b.id);
  assert.ok(fs.existsSync(path.join(p.dir, 'instances', a.id, '.minecraft', 'saves/world/level.dat')));
  fs.renameSync(result.target, result.target + '-offline');
  assert.throws(() => p.store.init(p.dir), /недоступна|отключён/);
  assert.ok(fs.existsSync(path.join(p.dir, 'instances', a.id, 'instance.json')));
});

test('rejects invalid location markers without changing the configured profile', async (t) => {
  const p = profile();
  t.after(() => p.done());
  assert.throws(() => p.store.activateGameLocation({ path: p.dir, id: 'a'.repeat(32) }), /недоступна|отключён/);
  assert.equal(p.store.gameBase(), p.dir);
  assert.equal(fs.existsSync(path.join(p.dir, 'game-location.json')), false);
});

test('cancellation during copying leaves the original and never creates a completion marker', async (t) => {
  const { source, parent } = fixture(t);
  let cancelled = false;
  await assert.rejects(prepare(source, parent, {
    progress: () => { cancelled = true; },
    check: () => { if (cancelled) throw Object.assign(new Error('cancelled'), { cancelled: true }); },
  }), /cancelled/);
  assert.equal(fs.readFileSync(path.join(source, 'minecraft', 'test'), 'utf8'), 'minecraft');
  const partial = path.join(parent, fs.readdirSync(parent)[0]);
  assert.equal(fs.existsSync(path.join(partial, '.femboy-game-data.json')), false);
});

test('Java manually selected inside a moved folder must be changed before migration', (t) => {
  const { source, parent } = fixture(t);
  for (const part of ['java', 'minecraft', 'instances', 'snapshots', 'trash']) {
    assert.throws(() => assertJavaPaths(source, [path.join(source, part, 'runtime', 'javaw.exe')]), /Java внутри старой папки/);
  }
  assert.doesNotThrow(() => assertJavaPaths(source, ['', null, path.join(parent, 'independent-java', 'javaw.exe')]));
});
