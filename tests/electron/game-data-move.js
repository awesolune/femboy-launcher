// Dedicated Electron integration test. The runner supplies only temporary paths.
const { app, ipcMain, dialog, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');
const assert = require('assert/strict');

app.setPath('userData', process.env.FL_TEST_PROFILE);
const handlers = new Map();
const originalHandle = ipcMain.handle.bind(ipcMain);
ipcMain.handle = (name, handler) => { handlers.set(name, handler); return originalHandle(name, handler); };
let selection = null;
dialog.showOpenDialog = async () => selection === null ? ({ canceled: true, filePaths: [] }) : ({ canceled: false, filePaths: [selection] });
dialog.showMessageBox = async () => ({ response: 0 });
dialog.showErrorBox = (_title, message) => {
  fs.writeFileSync(process.env.FL_TEST_RESULT, /недоступна|отключён/.test(message) ? 'missing-ok' : message);
};
require('../../src/main');

app.whenReady().then(async () => {
  try {
    for (let i = 0; i < 200 && !BrowserWindow.getAllWindows().length; i++) await new Promise((resolve) => setTimeout(resolve, 50));
    assert.ok(BrowserWindow.getAllWindows().length, 'launcher window did not open');
    if (process.env.FL_TEST_PHASE === 'restart') {
      const state = await handlers.get('state:get')({});
      assert.equal(state.ok, true, state.error);
      assert.equal(state.data.instances[0].id, 'one');
      assert.equal(state.data.system.gameDataDir, JSON.parse(fs.readFileSync(path.join(process.env.FL_TEST_PROFILE, 'game-location.json'), 'utf8')).path);
      fs.writeFileSync(process.env.FL_TEST_RESULT, 'restart-ok');
      return;
    }
    const invoke = handlers.get('storage:moveGameData');
    assert.ok(invoke, 'migration handler missing');
    const cancelled = await invoke({});
    assert.equal(cancelled.ok, true, cancelled.error);
    assert.equal(cancelled.data, null);
    assert.equal(fs.existsSync(path.join(process.env.FL_TEST_PROFILE, 'game-location.json')), false);
    selection = process.env.FL_TEST_PROFILE;
    const rejected = await invoke({});
    assert.equal(rejected.ok, false);
    assert.equal(fs.existsSync(path.join(process.env.FL_TEST_PROFILE, 'game-location.json')), false);
    selection = process.env.FL_TEST_TARGET;
    const instanceFile = path.join(process.env.FL_TEST_PROFILE, 'instances', 'one', 'instance.json');
    const instance = JSON.parse(fs.readFileSync(instanceFile, 'utf8'));
    instance.javaPath = path.join(process.env.FL_TEST_PROFILE, 'java', '17', 'bin', 'javaw.exe');
    fs.writeFileSync(instanceFile, JSON.stringify(instance));
    const unsafeJava = await invoke({});
    assert.equal(unsafeJava.ok, false);
    assert.match(unsafeJava.error, /Java внутри старой папки/);
    delete instance.javaPath;
    fs.writeFileSync(instanceFile, JSON.stringify(instance));
    const cancelling = invoke({});
    await handlers.get('task:cancel')({});
    const cancelledCopy = await cancelling;
    assert.ok((cancelledCopy.ok && cancelledCopy.data === null) || (!cancelledCopy.ok && cancelledCopy.cancelled));
    assert.equal(fs.existsSync(path.join(process.env.FL_TEST_PROFILE, 'game-location.json')), false);
    const pending = invoke({});
    const blocked = await handlers.get('instances:create')({}, { name: 'Must not create', version: '1.20.1' });
    assert.equal(blocked.ok, false);
    const result = await pending;
    assert.equal(result.ok, true, result.error);
    const config = JSON.parse(fs.readFileSync(path.join(process.env.FL_TEST_PROFILE, 'game-location.json'), 'utf8'));
    assert.equal(config.path, result.data.current);
    assert.equal(fs.readFileSync(path.join(config.path, 'instances', 'one', '.minecraft', 'saves', 'world', 'level.dat'), 'utf8'), 'world-data');
    assert.equal(fs.readFileSync(path.join(process.env.FL_TEST_PROFILE, 'instances', 'one', '.minecraft', 'saves', 'world', 'level.dat'), 'utf8'), 'world-data');
    fs.writeFileSync(process.env.FL_TEST_RESULT, 'ok');
  } catch (error) {
    fs.writeFileSync(process.env.FL_TEST_RESULT, error.stack || String(error));
  } finally {
    app.exit(0);
  }
});
