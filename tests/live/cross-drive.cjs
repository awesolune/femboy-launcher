// Explicit manual cross-volume test with synthetic data; never touches an existing folder on the destination.
const fs = require('fs');
const path = require('path');
const assert = require('assert/strict');
const root = path.resolve(__dirname, '../..');
const output = process.argv[2], drive = process.argv[3];
if (!output || !path.isAbsolute(output) || !/^[a-z]:\\$/i.test(drive || '') || process.argv[4] !== '--allow-test-folder') throw new Error('Provide output, a Windows drive root and --allow-test-folder');

async function main() {
  const scratch = fs.mkdtempSync(path.join(output, 'fl-cross-volume-'));
  const profile = path.join(scratch, 'profile');
  fs.mkdirSync(profile);
  const store = require(path.join(root, 'src/core/store'));
  store.init(profile);
  const instances = require(path.join(root, 'src/core/instances'));
  const inst = instances.create({ name: 'Synthetic transfer', version: '1.20.1', loader: 'vanilla' });
  const world = path.join(instances.gameDir(inst.id), 'saves', 'TestWorld');
  fs.mkdirSync(world, { recursive: true }); fs.writeFileSync(path.join(world, 'level.dat'), 'synthetic-world');
  const destParent = fs.mkdtempSync(path.join(drive, 'Femboy-Launcher-release-test-'));
  try {
    const migrated = await require(path.join(root, 'src/core/game-data-migration')).prepare(profile, destParent);
    store.activateGameLocation({ path: migrated.target, id: migrated.id });
    store.init(profile);
    assert.equal(fs.readFileSync(path.join(instances.gameDir(inst.id), 'saves', 'TestWorld', 'level.dat'), 'utf8'), 'synthetic-world');
    assert.equal(fs.readFileSync(path.join(world, 'level.dat'), 'utf8'), 'synthetic-world');
    assert.notEqual(path.parse(profile).root.toLowerCase(), path.parse(migrated.target).root.toLowerCase());
    fs.writeFileSync(path.join(scratch, 'result.json'), JSON.stringify({ success: true, sourceDrive: path.parse(profile).root, targetDrive: path.parse(migrated.target).root }, null, 2));
    console.log('Cross-volume synthetic transfer and restart: OK');
  } finally {
    const resolved = fs.realpathSync(destParent);
    const parent = fs.realpathSync(drive);
    if (path.dirname(resolved).toLowerCase() !== parent.replace(/[\\/]+$/, '').toLowerCase() + path.sep || !path.basename(resolved).startsWith('Femboy-Launcher-release-test-')) throw new Error('Refusing cleanup outside the test folder');
    const walk = (dir) => { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { if (e.isSymbolicLink()) throw new Error('Refusing cleanup with a link'); if (e.isDirectory()) walk(path.join(dir, e.name)); } };
    walk(resolved);
    fs.rmSync(resolved, { recursive: true, force: false });
  }
}
main().catch((error) => { console.error(error.message); process.exitCode = 1; });
