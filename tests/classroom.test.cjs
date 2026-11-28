const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const { runInNewContext } = require('node:vm');

const source = readFileSync(join(__dirname, '../classroom.js'), 'utf8');

function openClassPanel(role, clipboard, sessions = new Map(), pageId) {
  const elements = new Map();
  const requests = [];
  let rosterError;
  let selected;
  let finishFeedback;
  let image = 'data:image/jpeg;base64,page';
  let snippets = [];
  let viewing = 'joined';
  const placements = [];
  let changePlacement;
  const crops = [];
  const rounded = [];
  const element = () => ({
    children: [], dataset: {}, style: {}, hidden: true, textContent: '', value: '',
    addEventListener(type, listener) { this[type] = listener; },
    setAttribute(name, value) { this[name] = value; },
    getAttribute(name) { return this[name]; },
    removeAttribute(name) { delete this[name]; },
    focus() { this.focused = true; },
    matches() { return true; },
    hidePopover() {},
    setPointerCapture() {},
    closest() { return this.dataset.snippet ? this : null; },
    scrollIntoView() {},
    cloneNode() { return element(); },
    append(...children) { this.children.push(...children); },
    get firstElementChild() { return this.children[0]; },
    replaceChildren(...children) { this.children = children; },
  });
  const document = {
    querySelector(selector) {
      if (!elements.has(selector)) elements.set(selector, element());
      return elements.get(selector);
    },
    createRange() {
      return { selectNodeContents(element) { selected = element.textContent; } };
    },
    getSelection() {
      return { removeAllRanges() {}, addRange() {} };
    },
    createElement(tag) {
      if (tag === 'canvas') {
        return {
          getContext: () => ({
            fillRect() {}, beginPath() {}, lineTo() {}, closePath() {}, clip() {}, drawImage() {},
            scale(x, y) { crops.push([x, y]); },
            roundRect(...args) { rounded.push(args); },
          }),
          toDataURL: () => image,
        };
      }
      return element();
    },
    elementFromPoint() { return canvas; },
  };
  const canvas = document.querySelector('canvas');
  canvas.width = 1280;
  canvas.height = 800;
  canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1280, height: 800 });
  document.querySelector('#student-list').replaceChildren = (...children) => {
    document.querySelector('#student-list').children = children;
  };
  const profile = role === 'teacher' ? { id: 'teacher', role, name: 'Teacher' }
    : { id: 'student-1', role, name: 'Student 1' };
  runInNewContext(source, {
    document,
    demoProfile: profile,
    ...(pageId && { currentPageId: () => pageId, profileId: null }),
    sessionStorage: {
      getItem: key => sessions.get(key) ?? null,
      setItem: (key, value) => sessions.set(key, value),
      removeItem: key => sessions.delete(key),
    },
    navigator: { clipboard },
    window: { devicePixelRatio: 1, addEventListener() {} },
    viewLeft: 0, viewTop: 0,
    selectedImage: { source: 'data:image/jpeg;base64,abc=', width: 240, height: 120 },
    updateImageSelection() {},
    paintNotebook(_, ...bounds) { crops.push(bounds); },
    notebookHasSnippet: () => false,
    async placeNotebookSnippet(image, key, x, y, width, height, onPlacement) {
      placements.push([image, key, x, y, width, height]);
      changePlacement = onPlacement;
      onPlacement(true);
    },
    setTimeout(callback) { finishFeedback = callback; },
    clearTimeout() {},
    fetch: async (path, request) => {
      requests.push([path, JSON.parse(request.body)]);
      if (path === '/api/classes/students' && rosterError) {
        if (rosterError === 'offline') throw new TypeError('Network offline');
        return { ok: false, status: rosterError, json: async () => ({ error: 'Class unavailable' }) };
      }
      const result = path === '/api/classes/students'
        ? { students: [{ number: 1, preview: image }], snippets }
        : path === '/api/classes/preview' ? { snippets, viewing } : { role, code: 'A1B2C3', member: 'member-token' };
      return { ok: true, json: async () => result };
    },
  });
  return {
    element: document.querySelector, requests, get selected() { return selected; },
    finishFeedback() { const callback = finishFeedback; finishFeedback = undefined; return callback?.(); },
    setRosterError(value) { rosterError = value; },
    setImage(value) { image = value; },
    turnTo(id) { pageId = id; canvas['notebook-change'](); },
    receive(value) { snippets = value; },
    setViewing(value) { viewing = value; },
    placements,
    changePlacement: placed => changePlacement(placed),
    crops,
    rounded,
  };
}

test('student refresh retries a disconnect and stops polling an expired class', async () => {
  const panel = openClassPanel('teacher');
  await panel.element('#class-start').click();
  panel.setRosterError('offline');
  await panel.finishFeedback();
  assert.match(panel.element('#student-status').textContent, /Retrying/);
  panel.setRosterError(undefined);
  await panel.finishFeedback();
  assert.equal(panel.element('#student-status').textContent, '');
  panel.setRosterError(403);
  await panel.finishFeedback();
  assert.match(panel.element('#student-status').textContent, /create a new class/);
  const requests = panel.requests.length;
  await panel.finishFeedback();
  assert.equal(panel.requests.length, requests);
});

function selectedSnippet(panel) {
  return panel.element('#tray-previews').children
    .find(button => button.getAttribute('aria-pressed') === 'true')?.children[0].src;
}

test('switching a profile resumes its existing membership instead of joining again', async () => {
  const sessions = new Map();
  const teacher = openClassPanel('teacher', undefined, sessions);
  await teacher.element('#class-start').click();
  const student = openClassPanel('student', undefined, sessions);
  assert.equal(student.element('#class-name').value, 'Student 1');
  student.element('#class-code').value = 'A1B2C3';
  await student.element('#class-form').submit({ preventDefault() {} });
  const resumed = openClassPanel('student', undefined, sessions);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(resumed.element('#teacher-tray').hidden, false);
  assert.deepEqual(resumed.requests, [['/api/classes/preview', {
    code: 'A1B2C3', member: 'member-token', editVersion: 0,
  }]]);
  assert.equal(JSON.parse(sessions.get('notebook.class.teacher')).role, 'teacher');
});

test('lasso crops the selected ink and uploads it with the teacher membership', async () => {
  const panel = openClassPanel('teacher');
  await panel.element('#class-start').click();
  panel.element('#class-lasso').setAttribute('aria-pressed', 'true');
  const workspace = panel.element('#workspace');
  const canvas = panel.element('canvas');
  const event = (clientX, clientY) => ({
    target: canvas, button: 0, pointerType: 'pen', pointerId: 1, clientX, clientY, stopPropagation() {},
  });
  workspace.pointerdown(event(20, 50));
  workspace.pointermove(event(180, 50));
  workspace.pointermove(event(180, 120));
  workspace.pointerup(event(20, 120));
  assert.equal(panel.element('#snippet-actions').hidden, false);
  await panel.element('#snippet-send').click();
  assert.deepEqual(panel.crops, [[2, 2], [20, 50, 160, 70]]);
  assert.deepEqual(panel.requests.at(-1), ['/api/classes/snippets', {
    code: 'A1B2C3', member: 'member-token', role: 'teacher',
    image: 'data:image/jpeg;base64,page', width: 160, height: 70,
  }]);
});

test('the rectangle lasso clips an export with rounded corners', async () => {
  const panel = openClassPanel('teacher');
  await panel.element('#class-start').click();
  panel.element('#lasso-rectangle').click();
  panel.element('#class-lasso').setAttribute('aria-pressed', 'true');
  const workspace = panel.element('#workspace');
  const canvas = panel.element('canvas');
  const event = (clientX, clientY) => ({
    target: canvas, button: 0, pointerType: 'pen', pointerId: 1, clientX, clientY, stopPropagation() {},
  });
  workspace.pointerdown(event(180, 120));
  workspace.pointerup(event(20, 50));
  assert.equal(panel.element('#lasso-box').getAttribute('rx'), 12);
  await panel.element('#snippet-send').click();
  assert.deepEqual(panel.rounded, [[0, 0, 160, 70, 12]]);
});

test('teacher code is copied and the independent Class button reflects the role', async () => {
  const copied = [];
  const { element, requests, finishFeedback } = openClassPanel('teacher', {
    async writeText(value) { copied.push(value); },
  });
  await element('#class-start').click();
  assert.deepEqual(requests, [['/api/classes', {}]]);
  assert.equal(element('#class-button').dataset.role, 'teacher');
  assert.equal(element('#class-copy').hidden, false);
  await element('#class-copy').click();
  assert.deepEqual(copied, ['A1B2C3']);
  assert.match(element('#class-status').textContent, /copied/i);
  finishFeedback();
  assert.equal(element('#class-status').textContent, '');
});

test('placing the middle snippet leaves its neighbours in order; cancel keeps it pending', async () => {
  const panel = openClassPanel('student');
  await panel.element('#class-form').submit({ preventDefault() {} });
  panel.receive([{ number: 1, image: 'first' }, { number: 2, image: 'second' }, { number: 3, image: 'third' }]);
  await panel.finishFeedback();
  const strip = panel.element('#tray-previews');
  assert.deepEqual(strip.children.map(button => button.children[0].src), ['first', 'second', 'third']);
  const drag = { button: 0, pointerId: 1, clientX: 10, clientY: 20, target: strip.children[1] };
  strip.pointerdown(drag);
  strip.pointermove({ ...drag, clientX: 150 });
  await strip.pointercancel({ ...drag, type: 'pointercancel' });
  assert.equal(selectedSnippet(panel), 'second');
  strip.pointerdown(drag);
  strip.pointermove({ ...drag, clientX: 150 });
  await strip.pointerup({ ...drag, type: 'pointerup', clientX: 150, clientY: 90 });
  assert.deepEqual(panel.placements, [['second', 'A1B2C3:2', 150, 90, undefined, undefined]]);
  assert.equal(selectedSnippet(panel), 'third');
  assert.deepEqual(strip.children.map(button => button.children[0].src), ['first', 'third']);
  assert.equal(panel.element('#tray-count').textContent, '2 of 2');
  panel.element('#tray-previous').click();
  assert.equal(selectedSnippet(panel), 'first');
  panel.changePlacement(false);
  assert.equal(selectedSnippet(panel), 'second');
  assert.equal(panel.element('#tray-count').textContent, '2 of 3');
  panel.changePlacement(true);
  assert.equal(selectedSnippet(panel), 'third');
});

test('joining gives a student status and keeps the teacher copy control hidden', async () => {
  const { element, requests } = openClassPanel('student');
  assert.equal(element('#class-form').hidden, true);
  element('#class-join-option').click();
  assert.equal(element('#class-form').hidden, false);
  assert.equal(element('#class-code').focused, true);
  element('#class-code').value = 'A1B2C3';
  await element('#class-form').submit({ preventDefault() {} });
  assert.deepEqual(requests, [['/api/classes/join', { code: 'A1B2C3', name: 'Student 1' }]]);
  assert.equal(element('#class-button').dataset.role, 'student');
  assert.equal(element('#class-copy').hidden, true);
});

test('if clipboard access is blocked the code is selected for manual copying', async () => {
  const panel = openClassPanel('teacher');
  await panel.element('#class-start').click();
  await panel.element('#class-copy').click();
  assert.equal(panel.selected, 'A1B2C3');
  assert.match(panel.element('#class-status').textContent, /copy/i);
});

test('joining reveals the tray and shares the current preview after ink changes', async () => {
  const panel = openClassPanel('student');
  await panel.element('#class-form').submit({ preventDefault() {} });
  assert.equal(panel.element('#teacher-tray').hidden, false);
  await panel.finishFeedback();
  assert.deepEqual(panel.requests.at(-1), ['/api/classes/preview', {
    code: 'A1B2C3', member: 'member-token', role: 'student', after: 0, preview: 'data:image/jpeg;base64,page',
  }]);
  panel.setImage('data:image/jpeg;base64,new-page');
  panel.element('canvas')['notebook-change']();
  await panel.finishFeedback();
  assert.equal(panel.requests.at(-1)[1].preview, 'data:image/jpeg;base64,new-page');
});

test('new snippets arrive in order and keep the selected thumbnail', async () => {
  const panel = openClassPanel('student');
  await panel.element('#class-form').submit({ preventDefault() {} });
  panel.receive([{ number: 1, image: 'first' }, { number: 2, image: 'second' }]);
  await panel.finishFeedback();
  assert.equal(selectedSnippet(panel), 'first');
  panel.element('#tray-next').click();
  assert.equal(panel.element('#tray-count').textContent, '2 of 2');
  panel.receive([{ number: 3, image: 'third' }]);
  await panel.finishFeedback();
  assert.equal(panel.requests.at(-1)[1].after, 2);
  assert.equal(selectedSnippet(panel), 'second');
  assert.equal(panel.element('#tray-count').textContent, '2 of 3');
  panel.element('#tray-next').click();
  assert.equal(selectedSnippet(panel), 'third');
});

test('the teacher receives the live count and sees the student preview', async () => {
  const panel = openClassPanel('teacher');
  await panel.element('#class-start').click();
  await panel.finishFeedback();
  assert.equal(panel.element('#class-students').textContent, 'Students (1)');
  const list = panel.element('#student-list');
  assert.equal(list.children[0].children[0].children[1].hidden, true);
  panel.element('#class-students').click();
  assert.equal(list.children[0].children[0].children[1].src, 'data:image/jpeg;base64,page');
  list.children[0].children[0].click();
  await panel.finishFeedback();
  assert.equal(panel.requests.at(-1)[1].view, 1);
  assert.equal(panel.element('#student-focus-name').textContent, 'Student 1');
});

test('the teacher tray shows sent snippets in order without placing them', async () => {
  const panel = openClassPanel('teacher');
  await panel.element('#class-start').click();
  panel.receive([{ number: 1, image: 'first' }, { number: 2, image: 'second' }]);
  await panel.finishFeedback();
  assert.equal(panel.element('#tray-label').textContent, 'Sent to class');
  assert.equal(panel.element('#teacher-tray').hidden, false);
  assert.equal(selectedSnippet(panel), 'first');
  panel.element('#tray-next').click();
  assert.equal(selectedSnippet(panel), 'second');
  const strip = panel.element('#tray-previews');
  await strip.click({ detail: 0, target: strip.children[1] });
  assert.deepEqual(panel.placements, []);
});

test('the teacher can send the selected image using its current displayed size', async () => {
  const teacher = openClassPanel('teacher');
  await teacher.element('#class-start').click();
  assert.equal(teacher.element('#image-send').hidden, false);
  await teacher.element('#image-send').click();
  assert.deepEqual(teacher.requests.at(-1), ['/api/classes/snippets', {
    code: 'A1B2C3', member: 'member-token', role: 'teacher',
    image: 'data:image/jpeg;base64,abc=', width: 240, height: 120,
  }]);
  const student = openClassPanel('student');
  await student.element('#class-form').submit({ preventDefault() {} });
  assert.equal(student.element('#image-send').hidden, true);
  await student.element('#image-send').click();
  assert.equal(student.requests.length, 1);
});

test('the student indicator follows the teacher and canvas movement marks activity', async () => {
  const panel = openClassPanel('student');
  await panel.element('#class-form').submit({ preventDefault() {} });
  panel.setViewing('overview');
  await panel.finishFeedback();
  assert.equal(panel.element('#class-button').dataset.viewing, 'overview');
  panel.element('canvas')['notebook-change']();
  await panel.finishFeedback();
  assert.equal(panel.requests.at(-1)[1].editVersion, undefined);
  panel.setViewing('direct');
  panel.element('canvas').pointermove();
  await panel.finishFeedback();
  assert.equal(panel.requests.at(-1)[1].editVersion, 1);
  assert.equal(panel.element('#class-role').textContent, 'Teacher is viewing your page');
});

test('hover reports direct viewing without pinning or losing it on refresh', async () => {
  const panel = openClassPanel('teacher');
  await panel.element('#class-start').click();
  await panel.finishFeedback();
  panel.element('#class-students').click();
  const list = panel.element('#student-list');
  const button = list.children[0].firstElementChild;
  list.pointermove({ pointerType: 'mouse', target: { closest: () => button } });
  assert.equal(button.dataset.hovered, 'true');
  await panel.finishFeedback();
  assert.equal(panel.requests.at(-1)[1].view, 1);
  panel.setImage('data:image/jpeg;base64,updated');
  await panel.finishFeedback();
  assert.equal(list.children[0].firstElementChild.dataset.hovered, 'true');
  assert.equal(list.children[0].firstElementChild, button);
  assert.equal(panel.element('#student-focus').hidden, true);
  list.pointerleave();
  await panel.finishFeedback();
  assert.equal(panel.requests.at(-1)[1].view, 'overview');
});

test('turning the page preserves the shared preview until the student shares again', async () => {
  const panel = openClassPanel('student', undefined, new Map(), 'first');
  assert.equal(panel.element('#class-join-option').hidden, false);
  assert.equal(panel.element('#class-start').hidden, false);
  panel.element('#class-code').value = 'A1B2C3';
  await panel.element('#class-form').submit({ preventDefault() {} });
  await panel.finishFeedback();
  assert.equal(panel.requests.at(-1)[1].preview, 'data:image/jpeg;base64,page');
  panel.setImage('data:image/jpeg;base64,different');
  panel.turnTo('second');
  await panel.finishFeedback();
  assert.equal(panel.requests.at(-1)[1].preview, undefined);
  panel.element('#class-share-page').click();
  await panel.finishFeedback();
  assert.equal(panel.requests.at(-1)[1].preview, 'data:image/jpeg;base64,different');
});

test('leaving clears the student session and tray and allows joining again', async () => {
  const sessions = new Map();
  const panel = openClassPanel('student', undefined, sessions);
  panel.element('#class-code').value = 'A1B2C3';
  const join = () => panel.element('#class-form').submit({ preventDefault() {} });
  await join();
  panel.receive([{ number: 1, image: 'first' }, { number: 2, image: 'second' }]);
  await panel.finishFeedback();
  assert.equal(panel.element('#teacher-tray').hidden, false);
  assert.equal(panel.element('#class-leave').hidden, false);
  const tray = panel.element('#tray-previews');
  await tray.click({ target: tray.children[0], detail: 0 });
  assert.equal(tray.children.length, 1);
  await panel.element('#class-leave').click();
  assert.equal(panel.requests.at(-1)[0], '/api/classes/leave');
  assert.equal(sessions.size, 0);
  assert.equal(panel.element('#teacher-tray').hidden, true);
  assert.equal(panel.element('#tray-previews').children.length, 0);
  assert.equal(panel.element('#class-actions').hidden, false);
  const requestCount = panel.requests.length;
  await panel.finishFeedback();
  assert.equal(panel.requests.length, requestCount);
  await join();
  assert.equal(panel.element('#class-leave').hidden, false);
  panel.changePlacement(false);
  await panel.finishFeedback();
  assert.deepEqual(tray.children.map(button => button.children[0].src), ['first', 'second']);
  panel.changePlacement(true);
  assert.deepEqual(tray.children.map(button => button.children[0].src), ['second']);
});
