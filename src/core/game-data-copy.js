// Copy game data into a new, empty location. This module never switches paths or deletes the source.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

function inside(parent, child) {
  const rel = path.relative(parent, child);
  return rel === '' || (!rel.startsWith('..' + path.sep) && rel !== '..' && !path.isAbsolute(rel));
}

async function hash(file, check = () => {}) {
  const digest = crypto.createHash('sha256');
  for await (const chunk of fs.createReadStream(file)) { check(); digest.update(chunk); }
  return digest.digest('hex');
}

async function verifyTree(source, destination, check = () => {}) {
  check();
  const sourceStat = await fs.promises.lstat(source);
  const targetStat = await fs.promises.lstat(destination);
  if (sourceStat.isSymbolicLink() || targetStat.isSymbolicLink()) throw new Error('В игровых данных найдена ссылка');
  if (sourceStat.isDirectory() && targetStat.isDirectory()) {
    const [a, b] = await Promise.all([fs.promises.readdir(source), fs.promises.readdir(destination)]);
    a.sort(); b.sort();
    if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error('Состав игровых данных изменился: перенос остановлен');
    for (const name of a) await verifyTree(path.join(source, name), path.join(destination, name), check);
  } else if (sourceStat.isFile() && targetStat.isFile()) {
    if (sourceStat.size !== targetStat.size || await hash(source, check) !== await hash(destination, check)) throw new Error('Игровые данные изменились: перенос остановлен');
    const after = await fs.promises.lstat(source);
    if (!after.isFile() || after.size !== sourceStat.size || after.mtimeMs !== sourceStat.mtimeMs) throw new Error('Игровые данные изменились: перенос остановлен');
  } else throw new Error('Тип игровых данных изменился: перенос остановлен');
}

async function copyTree(source, destination, { progress = () => {}, check = () => {} } = {}) {
  const src = await fs.promises.realpath(source);
  const parent = await fs.promises.realpath(path.dirname(destination));
  const dest = path.join(parent, path.basename(destination));
  if (inside(src, dest) || inside(dest, src)) throw new Error('Папки переноса пересекаются');
  // mkdir without recursive/existOk prevents overwriting an existing folder.
  await fs.promises.mkdir(dest);
  let files = 0;
  let bytes = 0;
  const inventory = new Map();
  async function walk(from, to) {
    const names = (await fs.promises.readdir(from)).sort();
    inventory.set(path.relative(src, from), { directory: true, names });
    for (const name of names) {
      check();
      const a = path.join(from, name);
      const b = path.join(to, name);
      const before = await fs.promises.lstat(a);
      if (before.isSymbolicLink()) throw new Error('В игровых данных найдена ссылка: автоматический перенос остановлен');
      if (before.isDirectory()) {
        await fs.promises.mkdir(b);
        await walk(a, b);
      } else if (before.isFile()) {
        await fs.promises.copyFile(a, b, fs.constants.COPYFILE_EXCL);
        check();
        const [sourceHash, targetHash, after] = await Promise.all([hash(a, check), hash(b, check), fs.promises.stat(a)]);
        if (sourceHash !== targetHash || before.size !== after.size || before.mtimeMs !== after.mtimeMs) {
          throw new Error('Файл изменился или скопирован с ошибкой: перенос остановлен');
        }
        inventory.set(path.relative(src, a), { directory: false, size: after.size, mtimeMs: after.mtimeMs, hash: sourceHash });
        files++;
        bytes += before.size;
        await progress({ files, bytes });
      } else throw new Error('В игровых данных найден неподдерживаемый тип файла');
    }
  }
  await walk(src, dest);
  // Detect additions, removals and changed bytes after earlier files were copied.
  // The caller must additionally prevent launcher/game writes until path switching.
  for (const [relative, expected] of inventory) {
    check();
    const file = path.join(src, relative);
    const current = await fs.promises.lstat(file);
    if (expected.directory) {
      if (!current.isDirectory() || current.isSymbolicLink() || JSON.stringify((await fs.promises.readdir(file)).sort()) !== JSON.stringify(expected.names)) {
        throw new Error('Состав игровых данных изменился: перенос остановлен');
      }
    } else if (!current.isFile() || current.isSymbolicLink() || current.size !== expected.size || current.mtimeMs !== expected.mtimeMs || await hash(file, check) !== expected.hash) {
      throw new Error('Игровые данные изменились: перенос остановлен');
    }
  }
  return { destination: dest, files, bytes };
}

module.exports = { copyTree, verifyTree };
