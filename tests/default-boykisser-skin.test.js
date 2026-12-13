const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { profile, makePng } = require('./helpers');

test('default offline skin is a valid bundled 64x64 PNG and does not change saved accounts', (t) => {
  const p = profile(); t.after(() => p.done());
  const accounts = p.load('core/accounts');
  const account = accounts.addOffline('TestCat');
  const skin = account.skin;
  assert.equal(skin.default, true);
  assert.equal(skin.model, 'classic');
  const png = Buffer.from(skin.data.split(',')[1], 'base64');
  assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  assert.equal(png.readUInt32BE(16), 64); assert.equal(png.readUInt32BE(20), 64);
  assert.equal(p.store.get().accounts[0].skin, undefined);
  assert.equal(fs.readdirSync(p.store.paths().skins).length, 0);
  assert.equal(p.load('core/skins').read({ type: 'elyby' }), null);
  assert.equal(p.load('core/skins').read({ type: 'microsoft' }), null);
});

test('custom skin wins, reset returns the default without replacing other accounts', (t) => {
  const p = profile(); t.after(() => p.done());
  const accounts = p.load('core/accounts'); const skins = p.load('core/skins');
  const a = accounts.addOffline('FirstCat'); const b = accounts.addOffline('SecondCat');
  const custom = 'data:image/png;base64,' + makePng().toString('base64');
  skins.save(a.id, custom, 'slim');
  assert.equal(skins.read(p.store.get().accounts.find((x) => x.id === a.id)).data, custom);
  assert.equal(accounts.list().find((x) => x.id === a.id).skin.default, undefined);
  skins.reset(a.id);
  assert.equal(accounts.list().find((x) => x.id === a.id).skin.default, true);
  assert.equal(accounts.list().find((x) => x.id === b.id).skin.default, true);
});

test('local skin server serves default and custom skins with correct profile hashes', async (t) => {
  const p = profile(); const server = p.load('core/yggdrasil');
  t.after(async () => { await server.stop(); p.done(); });
  const accounts = p.load('core/accounts'); const skins = p.load('core/skins');
  const account = accounts.addOffline('TestCat');
  const starts = await Promise.all(Array.from({ length: 5 }, () => server.start()));
  const url = starts[0];
  assert.ok(url && starts.every((value) => value === url), 'concurrent launches share the same listening server');
  async function getTexture() {
    const response = await fetch(`${url}/sessionserver/session/minecraft/profile/${account.uuid.replaceAll('-', '')}`);
    const json = await response.json();
    return JSON.parse(Buffer.from(json.properties[0].value, 'base64').toString()).textures.SKIN.url;
  }
  let texture = await getTexture();
  let response = await fetch(texture);
  assert.equal(response.status, 200);
  const defaultPng = fs.readFileSync(path.join(__dirname, '../src/assets/skins/boykisser.png'));
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), defaultPng);
  const custom = makePng();
  skins.save(account.id, 'data:image/png;base64,' + custom.toString('base64'), 'slim');
  texture = await getTexture(); response = await fetch(texture);
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), custom);
  skins.reset(account.id);
  response = await fetch(await getTexture());
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), defaultPng);
});
