const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
const { join } = require('node:path');
const { test } = require('node:test');

const source = () => readFileSync(join(__dirname, '../notebook.js'), 'utf8');

function openNotebook(storage = new Map(), locks, profileId = 'teacher') {
  const listeners = new Map();
  const ink = [];
  const undo = { addEventListener: (_, callback) => { undo.click = callback; } };
  const redo = { addEventListener: (_, callback) => { redo.click = callback; } };
  const status = {};
  const resize = {
    style: {}, setPointerCapture() {},
    addEventListener(type, listener) { this[type] = listener; },
  };
  const tabs = [];
  const actions = { style: {}, offsetWidth: 150, offsetHeight: 44 };
  const actionButton = () => ({ addEventListener(type, listener) { this[type] = listener; } });
  const copy = actionButton();
  const paste = actionButton();
  const remove = actionButton();
  const addImage = actionButton();
  const imageFile = { ...actionButton(), click() {} };
  const importStatus = {};
  const textEditor = { ...actionButton(), style: {}, offsetWidth: 320, offsetHeight: 144, hidden: true };
  const textInput = { focus() {} };
  const editText = actionButton();
  const scroll = {
    focus() {},
    clientHeight: 300, clientWidth: 400,
    addEventListener: (type, callback) => { scroll[type] = callback; },
  };
  let color;
  let lineWidth;
  let font;
  const options = [
    { dataset: { tool: 'pen' } }, { dataset: { tool: 'hand' } }, { dataset: { tool: 'text' } },
    { dataset: { color: '#243149' } }, { dataset: { color: '#a53442' } },
    { dataset: { width: '2.5' } }, { dataset: { width: '6' } },
  ];
  for (const option of options) {
    option.setAttribute = () => {};
    option.addEventListener = (_, callback) => { option.click = callback; };
  }
  const canvas = {
    getContext: () => ({
      setTransform() {},
      clearRect: () => { ink.length = tabs.length = 0; },
      beginPath() {},
      arc: (x, y) => ink.push(['dot', x, y]),
      set fillStyle(value) { color = value; },
      set lineWidth(value) { lineWidth = value; },
      get lineWidth() { return lineWidth; },
      fill() {},
      moveTo() {},
      lineTo: (x, y) => ink.push(['line', x, y]),
      stroke() {},
      drawImage: (_, x, y, width, height) => ink.push(['image', x, y, width, height]),
      strokeRect() {},
      roundRect: (...shape) => tabs.push(shape),
      set font(value) { font = value; },
      measureText: value => ({ width: value.length * 9 }),
      fillText: (value, x, y) => ink.push(['text', value, x, y]),
    }),
    getBoundingClientRect: () => ({ left: 10, top: 20, width: 400, height: 300 }),
    dataset: {}, style: {},
    setPointerCapture() {},
    dispatchEvent() {},
    addEventListener: (type, callback) => listeners.set(type, callback),
  };
  const browser = runInNewContext(source() + '\n({ placeNotebookSnippet, notebookHasSnippet, openSavedPage });', {
    demoProfile: { id: profileId },
    document: {
      querySelector: selector => ({
        canvas, '#undo': undo, '#redo': redo, '#save-status': status, '#workspace': scroll, '#image-resize': resize,
        '#pen-options': { addEventListener() {} },
        '#image-actions': actions,
        '#image-copy': copy, '#image-paste': paste, '#image-delete': remove,
        '#add-image': addImage, '#image-file': imageFile, '#import-status': importStatus,
        '#text-editor': textEditor, '#text-content': textInput, '#text-edit': editText,
      })[selector],
      createElementNS: () => ({ setAttribute() {}, getTotalLength: () => 8,
        getPointAtLength: distance => ({ x: distance, y: distance }) }),
      createElement: () => ({
        getContext: () => ({ fillRect() {}, drawImage() {} }),
        toDataURL: () => 'data:image/jpeg;base64,abc=',
      }),
      querySelectorAll: selector => options.filter(option => Object.hasOwn(option.dataset, selector.slice(6, -1))),
      addEventListener: (type, callback) => listeners.set(type, callback),
    },
    requestAnimationFrame: queueMicrotask,
    navigator: { locks },
    URL: { createObjectURL: () => 'blob:image', revokeObjectURL() {} },
    Event: class {},
    Image: class {
      complete = true;
      naturalWidth = 100;
      naturalHeight = 50;
      addEventListener() {}
      async decode() {}
    },
    localStorage: {
      getItem: key => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
    },
    ResizeObserver: class { constructor(callback) { scroll.observer = callback; } observe() {} },
    window: { devicePixelRatio: 1, innerWidth: 400, innerHeight: 390 },
  });
  return {
    ink,
    undo,
    redo,
    status,
    scroll,
    resize,
    tabs,
    actions,
    copy,
    paste,
    remove,
    imageFile,
    importStatus,
    async pasteClipboard(files = []) {
      let prevented = false;
      await listeners.get('paste')({ clipboardData: { files }, preventDefault() { prevented = true; } });
      return prevented;
    },
    editText,
    textEditor,
    typeText(value) { textInput.value = value; textEditor.submit({ preventDefault() {} }); },
    place: browser.placeNotebookSnippet,
    openPage(key) { browser.openSavedPage(key); scroll.observer(); },
    hasSnippet: browser.notebookHasSnippet,
    key(key, properties = {}) {
      let prevented = false;
      listeners.get('keydown')?.({ key, preventDefault() { prevented = true; }, ...properties });
      return prevented;
    },
    wheel(deltaX, deltaY, properties = {}) {
      scroll.wheel({ deltaX, deltaY, deltaMode: 0, preventDefault() {}, ...properties });
    },
    choose(value) { options.find(option => Object.values(option.dataset).includes(value)).click(); },
    get pen() { return [color, lineWidth]; },
    get font() { return font; },
    send(type, x, y, properties = {}) {
      listeners.get(type)({
        type, pointerId: 1, pointerType: 'pen', button: 0, clientX: x + 10, clientY: y + 20,
        ...properties,
      });
    },
  };
}

test('imported raster images use the same selection, undo and storage as snippets', async () => {
  const storage = new Map();
  const notebook = openNotebook(storage);
  notebook.imageFile.files = [{ type: 'image/png', size: 200 }];
  await notebook.imageFile.change();
  assert.equal(notebook.actions.hidden, false);
  assert.equal(openNotebook(storage).ink[0][0], 'image');
  notebook.key('z', { ctrlKey: true });
  assert.deepEqual(openNotebook(storage).ink, []);
  notebook.key('y', { ctrlKey: true });
  assert.equal(openNotebook(storage).ink[0][0], 'image');
  notebook.imageFile.files = [{ type: 'image/svg+xml', size: 200 }];
  await notebook.imageFile.change();
  assert.match(notebook.importStatus.textContent, /PNG/);
  assert.equal(openNotebook(storage).ink.length, 1);
});

test('clipboard paste imports an external image instead of duplicating a Binder copy', async () => {
  const storage = new Map();
  const notebook = openNotebook(storage);
  await notebook.place('data:image/jpeg;base64,abc=', 'ROOM:1', 30, 45, 100, 50);
  assert.equal(notebook.key('c', { ctrlKey: true }), true);
  assert.equal(await notebook.pasteClipboard([{ type: 'image/png', size: 200 }]), true);
  assert.deepEqual(notebook.ink, [['image', 20, 25, 100, 50], ['image', 150, 125, 100, 50]]);
  notebook.undo.click();
  assert.equal(await notebook.pasteClipboard(), true);
  assert.equal(openNotebook(storage).ink.length, 2);
});

test('demo profiles keep separate pages and Teacher keeps the original page', () => {
  const storage = new Map();
  const teacher = openNotebook(storage);
  teacher.send('pointerdown', 20, 30);
  teacher.send('pointerup', 20, 30);
  const first = openNotebook(storage, undefined, 'student-1');
  assert.deepEqual(first.ink, []);
  first.send('pointerdown', 50, 70);
  first.send('pointerup', 50, 70);
  assert.deepEqual(openNotebook(storage, undefined, 'student-2').ink, []);
  assert.deepEqual(openNotebook(storage, undefined, 'student-1').ink, [['dot', 50, 70]]);
  assert.deepEqual(openNotebook(storage).ink, [['dot', 20, 30]]);
});

test('Hand selects a snippet and copy, paste and delete save independently', async () => {
  const storage = new Map();
  const notebook = openNotebook(storage);
  await notebook.place('data:image/jpeg;base64,abc=', 'CODE:1', 30, 45, 100, 50);
  notebook.choose('hand');
  notebook.send('pointerdown', 70, 55);
  notebook.send('pointerup', 70, 55);
  assert.equal(notebook.actions.hidden, false);
  assert.equal(notebook.tabs.length, 4);
  assert.equal(notebook.key('c', { ctrlKey: true }), true);
  notebook.paste.click();
  assert.deepEqual(notebook.ink, [['image', 20, 25, 100, 50], ['image', 44, 49, 100, 50]]);
  assert.equal(notebook.key('Delete'), true);
  assert.equal(notebook.actions.hidden, true);
  assert.deepEqual(openNotebook(storage).ink, [['image', 20, 25, 100, 50]]);
  notebook.send('pointerdown', 70, 55);
  notebook.send('pointerup', 70, 55);
  notebook.remove.click();
  const reopened = openNotebook(storage);
  assert.deepEqual(reopened.ink, []);
  assert.equal(reopened.hasSnippet('CODE:1'), true);
});

test('ink, snippet placement, move, resize, paste and delete share undo and redo history', async () => {
  const storage = new Map();
  const notebook = openNotebook(storage);
  const undo = () => notebook.key('z', { ctrlKey: true });
  const redo = () => notebook.key('y', { ctrlKey: true });
  await notebook.place('data:image/jpeg;base64,abc=', 'CODE:1', 30, 45, 100, 50);
  notebook.choose('hand');
  notebook.send('pointerdown', 60, 55);
  notebook.send('pointerup', 80, 65);
  const { resize } = notebook;
  resize.pointerdown({ button: 0, pointerId: 1, clientX: 150, clientY: 105 });
  resize.pointerup({ pointerId: 1, clientX: 250, clientY: 155 });
  notebook.copy.click();
  notebook.paste.click();
  notebook.remove.click();
  notebook.choose('pen');
  notebook.send('pointerdown', 30, 40);
  notebook.send('pointerup', 30, 40);
  undo();
  assert.deepEqual(notebook.ink, [['image', 40, 35, 200, 100]]);
  undo();
  assert.deepEqual(notebook.ink.at(-1), ['image', 64, 59, 200, 100]);
  undo();
  assert.equal(notebook.ink.length, 1);
  undo();
  assert.deepEqual(notebook.ink, [['image', 40, 35, 100, 50]]);
  undo();
  assert.deepEqual(notebook.ink, [['image', 20, 25, 100, 50]]);
  notebook.undo.click();
  assert.equal(notebook.ink.length, 0);
  assert.equal(notebook.hasSnippet('CODE:1'), false);
  for (let edit = 0; edit < 6; edit++) redo();
  assert.deepEqual(openNotebook(storage).ink, [['image', 40, 35, 200, 100], ['dot', 30, 40]]);
});

test('H and P switch tools and Ctrl+Z and Ctrl+Y undo and redo saved ink', () => {
  const storage = new Map();
  const notebook = openNotebook(storage);
  assert.equal(notebook.key('h'), true);
  notebook.send('pointerdown', 20, 30);
  notebook.send('pointerup', 20, 30);
  assert.deepEqual(notebook.ink, []);
  assert.equal(notebook.key('P'), true);
  notebook.send('pointerdown', 20, 30);
  notebook.send('pointerup', 20, 30);
  assert.equal(notebook.key('z', { ctrlKey: true }), true);
  assert.deepEqual(notebook.ink, []);
  assert.equal(notebook.key('y', { ctrlKey: true }), true);
  assert.deepEqual(openNotebook(storage).ink, [['dot', 20, 30]]);
  assert.equal(notebook.key('h', { target: { closest: () => true } }), false);
  notebook.key('z', { ctrlKey: true });
  notebook.send('pointerdown', 50, 60);
  notebook.send('pointerup', 50, 60);
  notebook.key('y', { ctrlKey: true });
  assert.deepEqual(notebook.ink, [['dot', 50, 60]]);
});

test('pen contact makes a dot, follows motion, and stops at lift', () => {
  const { ink, send } = openNotebook();
  send('pointerdown', 20, 30);
  assert.deepEqual(ink, [['dot', 20, 30]]);
  send('pointermove', 70, 60, { pointerId: 2 });
  assert.equal(ink.length, 1);
  send('pointermove', 40, 60);
  send('pointerup', 60, 90);
  send('pointermove', 100, 120);
  send('pointerdown', 140, 150);
  send('pointerup', 140, 150);
  assert.deepEqual(ink, [
    ['dot', 20, 30], ['line', 40, 60], ['line', 60, 90], ['dot', 140, 150],
  ]);
});

test('placed snippets resize proportionally and reopen beneath existing ink', async () => {
  const storage = new Map();
  const notebook = openNotebook(storage);
  notebook.send('pointerdown', 30, 35);
  notebook.send('pointerup', 30, 35);
  await notebook.place('data:image/jpeg;base64,abc=', 'CODE:1', 30, 45);
  const { resize } = notebook;
  assert.deepEqual(notebook.ink, [['image', 20, 25, 100, 50], ['dot', 30, 35]]);
  resize.pointerdown({ button: 0, pointerId: 1, clientX: 130, clientY: 95 });
  resize.pointerup({ pointerId: 1, clientX: 230, clientY: 145 });
  assert.deepEqual(openNotebook(storage).ink, [['image', 20, 25, 200, 100], ['dot', 30, 35]]);
});

test('Hand moves a snippet at the selection size and preserves the final position', async () => {
  const storage = new Map();
  const notebook = openNotebook(storage);
  await notebook.place('data:image/jpeg;base64,abc=', 'CODE:1', 30, 45, 160, 80);
  notebook.choose('hand');
  notebook.send('pointerdown', 60, 50);
  notebook.send('pointermove', 95, 75);
  notebook.send('pointerup', 100, 80);
  assert.deepEqual(openNotebook(storage).ink, [['image', 60, 55, 160, 80]]);
  notebook.send('pointerdown', 80, 75);
  notebook.send('pointermove', 120, 110);
  notebook.send('pointercancel', 120, 110);
  assert.deepEqual(notebook.ink, [['image', 60, 55, 160, 80]]);
  await notebook.place('data:image/jpeg;base64,abc=', 'CODE:2', 400, 310, 480, 250);
  assert.deepEqual(openNotebook(storage).ink.at(-1), ['image', 390, 290, 480, 250]);
});

test('undo removes the last stroke and the corrected page reopens', () => {
  const storage = new Map();
  const { ink, undo, send } = openNotebook(storage);
  send('pointerdown', 20, 30);
  send('pointerup', 20, 30);
  send('pointerdown', 40, 60);
  send('pointerup', 70, 90);
  assert.deepEqual(openNotebook(storage).ink, ink);

  undo.click();
  assert.deepEqual(ink, [['dot', 20, 30]]);
  assert.deepEqual(openNotebook(storage).ink, ink);
});

test('a stale tab leaves the newer saved page intact and reports the conflict', () => {
  const storage = new Map();
  const pending = [];
  const locks = { request: (_, write) => pending.push(write) };
  const first = openNotebook(storage, locks);
  const second = openNotebook(storage, locks);
  first.send('pointerdown', 20, 30);
  first.send('pointerup', 20, 30);
  second.send('pointerdown', 40, 60);
  second.send('pointerup', 40, 60);
  assert.equal(pending.length, 2);
  pending.forEach(write => write());
  assert.deepEqual(openNotebook(storage).ink, [['dot', 20, 30]]);
  assert.match(second.status.textContent, /another tab/);
});

test('a deep stroke keeps its position and pen settings through scroll and reopen', () => {
  const storage = new Map();
  const notebook = openNotebook(storage);
  const { ink, send } = notebook;
  notebook.wheel(-900, -700);

  notebook.choose('#a53442');
  notebook.choose('6');
  send('pointerdown', 40, 60);
  send('pointerup', 40, 60);
  assert.deepEqual(notebook.pen, ['#a53442', 6]);
  assert.deepEqual(ink, [['dot', 40, 60]]);

  const reopened = openNotebook(storage);
  assert.deepEqual(reopened.ink, ink);
  assert.deepEqual(reopened.pen, ['#a53442', 6]);
});

test('legacy ink reopens and remains available after writing and undo', () => {
  const storage = new Map([['notebook.page.v1', '[[{"x":0.5,"y":0.5}]]']]);
  const { ink, send, undo } = openNotebook(storage);
  assert.deepEqual(ink, [['dot', 200, 150]]);
  send('pointerdown', 40, 60);
  send('pointerup', 40, 60);
  undo.click();
  assert.deepEqual(openNotebook(storage).ink, [['dot', 200, 150]]);
});

test('the Hand tool and a finger pan on both axes without drawing', () => {
  const notebook = openNotebook();
  const { ink, send } = notebook;
  send('pointerdown', 150, 150);
  send('pointerup', 150, 150);

  notebook.choose('hand');
  send('pointerdown', 100, 100);
  send('pointermove', 120, 130);
  send('pointerup', 120, 130);
  assert.deepEqual(ink, [['dot', 170, 180]]);

  notebook.choose('pen');
  send('pointerdown', 100, 100, { pointerType: 'touch' });
  send('pointermove', 80, 70, { pointerType: 'touch' });
  send('pointerup', 80, 70, { pointerType: 'touch' });
  assert.deepEqual(ink, [['dot', 150, 150]]);
});

test('wheel and Shift+wheel navigate right as well as left and up', () => {
  const notebook = openNotebook();
  notebook.send('pointerdown', 180, 200);
  notebook.send('pointerup', 180, 200);
  notebook.wheel(0, 40, { shiftKey: true });
  assert.deepEqual(notebook.ink, [['dot', 140, 200]]);
  notebook.wheel(-50, -35);
  assert.deepEqual(notebook.ink, [['dot', 190, 235]]);
});

test('the previous scrollable page keeps its horizontal and vertical ink positions', () => {
  const storage = new Map([['notebook.page.v1', JSON.stringify([
    { color: '#a53442', width: 6, points: [{ x: 0.5, y: 680 }] },
  ])]]);
  const notebook = openNotebook(storage);
  notebook.wheel(0, 600);
  assert.deepEqual(notebook.ink, [['dot', 200, 80]]);
  assert.deepEqual(notebook.pen, ['#a53442', 6]);
});

test('toolbar Undo and Redo reflect and replay the shared history', () => {
  const notebook = openNotebook();
  assert.equal(notebook.redo.disabled, true);
  notebook.send('pointerdown', 20, 30);
  notebook.send('pointerup', 20, 30);
  notebook.undo.click();
  assert.equal(notebook.redo.disabled, false);
  notebook.redo.click();
  assert.deepEqual(notebook.ink, [['dot', 20, 30]]);
  assert.equal(notebook.redo.disabled, true);
});

test('placed snippets keep their edge tabs after deselection and reload', async () => {
  const storage = new Map();
  const notebook = openNotebook(storage);
  await notebook.place('data:image/jpeg;base64,abc=', 'CODE:1', 30, 45, 100, 50);
  notebook.choose('pen');
  assert.equal(notebook.actions.hidden, true);
  assert.deepEqual(notebook.tabs, [[55, 23, 30, 4, 2], [55, 73, 30, 4, 2],
    [18, 42.5, 4, 15, 2], [118, 42.5, 4, 15, 2]]);
  assert.deepEqual(openNotebook(storage).tabs, notebook.tabs);
});

test('turning a page restores its own ink, placed images and pan', async () => {
  const notebook = openNotebook();
  notebook.openPage('book-one.page-one');
  notebook.wheel(-120, 50);
  notebook.send('pointerdown', 50, 60);
  notebook.send('pointerup', 50, 60);
  notebook.openPage('book-one.page-two');
  assert.deepEqual(notebook.ink, []);
  await notebook.place('data:image/jpeg;base64,abc=', 'ROOM:1', 80, 100, 100, 50);
  notebook.openPage('book-one.page-one');
  assert.deepEqual(notebook.ink, [['dot', 50, 60]]);
  notebook.openPage('book-one.page-two');
  assert.deepEqual(notebook.ink, [['image', 70, 80, 100, 50]]);
});

test('resizing a typed block scales its font and line spacing through reload and undo', () => {
  const storage = new Map();
  const notebook = openNotebook(storage);
  notebook.choose('text');
  notebook.send('pointerdown', 40, 50);
  notebook.typeText('First\nSecond');
  assert.equal(notebook.resize.hidden, false);
  notebook.resize.keydown({ key: 'ArrowRight', preventDefault() {}, stopPropagation() {} });
  assert.equal(parseFloat(notebook.font), 19.8);
  assert.deepEqual(notebook.ink.at(-1), ['text', 'Second', 40, 77.5]);
  assert.equal(parseFloat(openNotebook(storage).font), 19.8);
  notebook.undo.click();
  assert.equal(parseFloat(notebook.font), 18);
  assert.deepEqual(notebook.ink.at(-1), ['text', 'Second', 40, 75]);
  notebook.redo.click();
  assert.equal(parseFloat(notebook.font), 19.8);
});

test('typed blocks save, reopen, and undo edits with the same history as ink', () => {
  const storage = new Map();
  const notebook = openNotebook(storage);
  notebook.choose('text');
  notebook.send('pointerdown', 40, 50);
  assert.equal(notebook.textEditor.hidden, false);
  notebook.typeText('First line\nSecond line');
  assert.deepEqual(notebook.ink, [['text', 'First line', 40, 50], ['text', 'Second line', 40, 75]]);
  notebook.editText.click();
  notebook.typeText('Updated');
  assert.deepEqual(openNotebook(storage).ink, [['text', 'Updated', 40, 50]]);
  notebook.undo.click();
  assert.deepEqual(openNotebook(storage).ink, [['text', 'First line', 40, 50], ['text', 'Second line', 40, 75]]);
  notebook.editText.click();
  notebook.typeText('First line\nSecond line');
  notebook.redo.click();
  assert.deepEqual(openNotebook(storage).ink, [['text', 'Updated', 40, 50]]);
});

test('T animates teacher ink that survives reload and undoes in one step', async () => {
  const storage = new Map();
  const notebook = openNotebook(storage);
  assert.equal(openNotebook(new Map(), undefined, 'student1').key('t'), false);
  assert.equal(notebook.key('t'), true);
  await new Promise(setImmediate);
  assert.ok(openNotebook(storage).ink.some(mark => mark[0] === 'line'));
  notebook.undo.click();
  assert.deepEqual(openNotebook(storage).ink, []);
});
