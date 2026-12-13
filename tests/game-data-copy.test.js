const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { copyTree } = require('../src/core/game-data-copy');

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-data-copy-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const source = path.join(dir, 'old');
  fs.mkdirSync(path.join(source, 'instances', 'one', 'saves'), { recursive: true });
  fs.writeFileSync(path.join(source, 'instances', 'one', 'saves', 'world.dat'), 'world');
  return { dir, source, target: path.join(dir, 'new') };
}

test('copies a world and keeps the original intact', async (t) => {
  const { source, target } = fixture(t);
  const result = await copyTree(source, target);
  assert.equal(result.files, 1);
  assert.equal(result.bytes, 5);
  for (const root of [source, target]) assert.equal(fs.readFileSync(path.join(root, 'instances', 'one', 'saves', 'world.dat'), 'utf8'), 'world');
});

test('refuses existing destination and overlapping paths', async (t) => {
  const { source, target } = fixture(t);
  fs.mkdirSync(target);
  fs.writeFileSync(path.join(target, 'keep'), 'safe');
  await assert.rejects(copyTree(source, target));
  await assert.rejects(copyTree(source, path.join(source, 'nested')), /пересекаются/);
  assert.equal(fs.readFileSync(path.join(target, 'keep'), 'utf8'), 'safe');
});

test('refuses links without following them', async (t) => {
  const { dir, source, target } = fixture(t);
  const outside = path.join(dir, 'outside');
  fs.mkdirSync(outside);
  fs.writeFileSync(path.join(outside, 'keep'), 'safe');
  fs.symlinkSync(outside, path.join(source, 'linked'), 'junction');
  await assert.rejects(copyTree(source, target), /ссылка/);
  assert.equal(fs.readFileSync(path.join(outside, 'keep'), 'utf8'), 'safe');
});

test('rejects additions or modifications during copying and preserves source', async (t) => {
  const { source, target } = fixture(t);
  await assert.rejects(copyTree(source, target, {
    progress: async () => fs.writeFileSync(path.join(source, 'new-world.dat'), 'new'),
  }), /изменился/);
  assert.equal(fs.readFileSync(path.join(source, 'new-world.dat'), 'utf8'), 'new');
  assert.equal(fs.readFileSync(path.join(source, 'instances', 'one', 'saves', 'world.dat'), 'utf8'), 'world');
});

test('does not accept an altered source after an earlier file was copied', async (t) => {
  const { source, target } = fixture(t);
  const world = path.join(source, 'instances', 'one', 'saves', 'world.dat');
  await assert.rejects(copyTree(source, target, {
    progress: async () => fs.writeFileSync(world, 'other'),
  }), /изменились/);
  assert.equal(fs.readFileSync(world, 'utf8'), 'other');
});
