const classButton = document.querySelector('#class-button');
const classPanel = document.querySelector('#class-panel');
const classStart = document.querySelector('#class-start');
const classJoinOption = document.querySelector('#class-join-option');
const classJoin = document.querySelector('#class-join');
const classForm = document.querySelector('#class-form');
const classCode = document.querySelector('#class-code');
const className = document.querySelector('#class-name');
const classActions = document.querySelector('#class-actions');
const classStatus = document.querySelector('#class-status');
const classResult = document.querySelector('#class-result');
const classRole = document.querySelector('#class-role');
const classRoomCode = document.querySelector('#class-room-code');
const classCopy = document.querySelector('#class-copy');
const classSharePage = document.querySelector('#class-share-page');
const classLeave = document.querySelector('#class-leave');
const classEnd = document.querySelector('#class-end');
const classStudents = document.querySelector('#class-students');
const studentOverview = document.querySelector('#student-overview');
const studentList = document.querySelector('#student-list');
const studentStatus = document.querySelector('#student-status');
const studentToggle = document.querySelector('#student-toggle');
const studentFocus = document.querySelector('#student-focus');
const studentFocusName = document.querySelector('#student-focus-name');
const studentFocusImage = document.querySelector('#student-focus-image');
const studentBack = document.querySelector('#student-back');
const groupIcon = document.querySelector('#class-group-icon');
const teacherTray = document.querySelector('#teacher-tray');
const trayLabel = document.querySelector('#tray-label');
const previewStatus = document.querySelector('#preview-status');
const sharedCanvas = document.querySelector('canvas');
const lassoTool = document.querySelector('#class-lasso');
const lassoWorkspace = document.querySelector('#workspace');
const lassoLine = document.querySelector('#lasso-line');
const lassoBox = document.querySelector('#lasso-box');
const lassoFreehand = document.querySelector('#lasso-freehand');
const lassoRectangle = document.querySelector('#lasso-rectangle');
const snippetActions = document.querySelector('#snippet-actions');
const snippetSend = document.querySelector('#snippet-send');
const snippetStatus = document.querySelector('#snippet-status');
const imageSend = document.querySelector('#image-send');
const imageStatus = document.querySelector('#image-status');
const trayPreviews = document.querySelector('#tray-previews');
const trayEmpty = document.querySelector('#tray-empty');
const trayCount = document.querySelector('#tray-count');
const trayNavigation = document.querySelector('#tray-navigation');
const trayPrevious = document.querySelector('#tray-previous');
const trayNext = document.querySelector('#tray-next');
const snippetGhost = document.querySelector('#snippet-ghost');
const classSessionKey = 'notebook.class.' + demoProfile.id;
let copyFeedback;
let imageFeedback;
let classSession;
let previewTimer;
let publishingSession;
let lastPreview;
let joinPreview;
let sharedPage;
let lastRoster;
let studentsNow = [];
let teacherView = null;
let hoveredStudent = null;
let viewVersion = 0;
let rosterTimer;
let rosterInFlight = false;
let editVersion = 0;
let lastCanvasInput;
const studentTiles = new Map();
let previewDirty = true;
let lastSnippet = 0;
const pendingSnippets = [];
let trayIndex = 0;
let renderedSnippets = '';
let lassoPointer;
let lassoPoints = [];
let lassoMode = 'freehand';
let snippetDrag;
let placingSnippet = false;

async function classRequest(path, data, keepalive = false) {
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
    keepalive,
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) {
    const error = new Error(result?.error ?? 'Classroom server unavailable.');
    error.status = response.status;
    throw error;
  }
  return result;
}

function rememberClass() {
  try {
    sessionStorage.setItem(classSessionKey, JSON.stringify({ ...classSession, viewVersion, editVersion, sharedPage }));
  } catch {
    // The live classroom still works when browser session storage is unavailable.
  }
}

function activateClass(session) {
  teacherTray.removeAttribute('data-readonly');
  trayLabel.textContent = 'From your teacher';
  teacherTray.setAttribute('aria-label', 'From your teacher');
  trayEmpty.textContent = 'Snippets will appear here.';
  classSession = { code: session.code, member: session.member, role: session.role };
  sharedPage = session.sharedPage;
  rememberClass();
  const teacher = session.role === 'teacher';
  classRole.textContent = teacher ? 'Share this code with your students.' : 'You joined the class.';
  classRoomCode.textContent = session.code;
  classActions.hidden = true;
  classResult.hidden = false;
  classCopy.hidden = !teacher;
  classSharePage.hidden = classLeave.hidden = teacher;
  classEnd.hidden = !teacher;
  classStudents.hidden = !teacher;
  studentOverview.hidden = !teacher;
  teacherTray.hidden = false;
  if (teacher) {
    trayLabel.textContent = 'Sent to class';
    teacherTray.setAttribute('aria-label', 'Sent to class');
    teacherTray.dataset.readonly = 'true';
    trayEmpty.textContent = 'Sent snippets will appear here.';
  }
  lassoTool.hidden = !teacher;
  imageSend.hidden = !teacher;
  updateImageSelection();
  classButton.dataset.role = session.role;
  const label = teacher ? 'Class · teaching' : 'Class · joined';
  classButton.setAttribute('aria-label', label);
  classButton.title = label;
  if (classPanel.matches(':popover-open')) (teacher ? classCopy : classRoomCode).focus();
  classStatus.textContent = '';
  if (teacher) queueStudentRefresh(0);
  else queuePreview();
}

async function resumeClass() {
  let saved;
  try {
    saved = JSON.parse(sessionStorage.getItem(classSessionKey));
  } catch {
    return;
  }
  if (!['student', 'teacher'].includes(saved?.role) || typeof saved?.member !== 'string' ||
      typeof saved.code !== 'string' || !/^[A-F0-9]{6}$/.test(saved.code)) return;

  classStart.disabled = classJoin.disabled = true;
  classStatus.textContent = 'Reconnecting…';
  try {
    const teacher = saved.role === 'teacher';
    viewVersion = (saved.viewVersion ?? 0) + Number(teacher);
    editVersion = saved.editVersion ?? 0;
    const { code, member } = saved;
    const request = teacher ? { code, member, view: null, viewVersion } : { code, member, editVersion };
    await classRequest(teacher ? '/api/classes/students' : '/api/classes/preview', request);
    if (!teacher && saved.sharedPage === undefined && typeof currentPageId === 'function') {
      saved.sharedPage = starterId;
    }
    activateClass(saved);
  } catch (error) {
    if (error.status === 403) {
      try { sessionStorage.removeItem(classSessionKey); } catch {}
      classStatus.textContent = 'The previous class is no longer running.';
    } else {
      classStatus.textContent = 'Could not reconnect. Reload to try again.';
    }
    viewVersion = editVersion = 0;
  } finally {
    classStart.disabled = classJoin.disabled = false;
  }
}

async function enterClass(path, data) {
  classStart.disabled = classJoin.disabled = true;
  classStatus.textContent = 'Connecting…';
  try {
    const isJoining = path === '/api/classes/join';
    const joiningPage = isJoining && typeof currentPageId === 'function' ? currentPageId() : undefined;
    const initialPreview = joiningPage ? capturePreview() : undefined;
    const session = await classRequest(path, data);
    joinPreview = initialPreview;
    activateClass({ ...session, sharedPage: joiningPage });
  } catch (error) {
    classStatus.textContent = error instanceof TypeError ? 'Classroom server unavailable. Try again.' : error.message;
  } finally {
    classStart.disabled = classJoin.disabled = false;
  }
}

function isSharedPageVisible() {
  return typeof currentPageId !== 'function' || Boolean(sharedPage && sharedPage === currentPageId());
}

classSharePage.addEventListener('click', () => {
  if (classSession?.role !== 'student' || typeof currentPageId !== 'function' || !currentPageId()) return;
  sharedPage = currentPageId();
  joinPreview = undefined;
  previewDirty = true;
  rememberClass();
  queuePreview(0);
  classStatus.textContent = 'This page is now shared.';
});

function queuePreview(delay = 180) {
  if (classSession?.role !== 'student' || previewTimer) return;
  previewTimer = setTimeout(publishPreview, delay);
}

function leaveStudentSession(message) {
  clearTimeout(previewTimer);
  previewTimer = undefined;
  classSession = sharedPage = joinPreview = lastPreview = lastCanvasInput = undefined;
  try { sessionStorage.removeItem(classSessionKey); } catch {}
  editVersion = lastSnippet = trayIndex = 0;
  previewDirty = true;
  pendingSnippets.length = 0;
  snippetDrag = undefined;
  snippetGhost.hidden = true;
  showSnippetTray();
  teacherTray.hidden = classResult.hidden = classSharePage.hidden = classLeave.hidden = true;
  classActions.hidden = false;
  classForm.hidden = true;
  classJoinOption.setAttribute('aria-expanded', 'false');
  delete classButton.dataset.role;
  delete classButton.dataset.viewing;
  classButton.setAttribute('aria-label', 'Class');
  classButton.title = 'Class';
  classStatus.textContent = message;
}

classLeave.addEventListener('click', () => {
  if (classSession?.role !== 'student') return;
  const session = classSession;
  leaveStudentSession('Left class.');
  classJoinOption.focus();
  return classRequest('/api/classes/leave', session, true).catch(() => {
    // The old roster entry also expires when preview updates stop.
  });
});

async function publishPreview() {
  previewTimer = undefined;
  if (classSession?.role !== 'student') return;
  if (publishingSession === classSession) {
    queuePreview(500);
    return;
  }
  const session = classSession;
  publishingSession = session;
  try {
    const visible = isSharedPageVisible() && sharedCanvas.width && sharedCanvas.height;
    const queuedPreview = joinPreview;
    const image = visible && previewDirty ? capturePreview() : queuedPreview ?? lastPreview;
    if (visible) previewDirty = false;
    const data = { ...classSession, after: lastSnippet };
    if (image !== lastPreview) data.preview = image;
    if (editVersion) data.editVersion = editVersion;
    if (lastCanvasInput !== undefined) data.activityAge = Math.max(0, Date.now() - lastCanvasInput);
    const { snippets, viewing } = await classRequest('/api/classes/preview', data);
    if (classSession !== session) return;
    if (data.editVersion) rememberClass();
    showStudentViewing(viewing ?? 'joined');
    if (queuedPreview === joinPreview) joinPreview = undefined;
    lastPreview = image;
    receiveSnippets(snippets);
    previewStatus.textContent = '';
  } catch (error) {
    if (classSession !== session) return;
    if (error.status === 403) {
      leaveStudentSession('This class has ended.');
      return;
    }
    previewDirty = true;
    previewStatus.textContent = 'Page preview unavailable. Retrying…';
    queuePreview(1500);
  } finally {
    if (publishingSession === session) publishingSession = undefined;
    if (classSession === session && !previewTimer) queuePreview(1200);
  }
}

function capturePreview() {
  const preview = document.createElement('canvas');
  const scale = Math.min(640 / sharedCanvas.width, 400 / sharedCanvas.height, 1);
  preview.width = Math.max(1, Math.round(sharedCanvas.width * scale));
  preview.height = Math.max(1, Math.round(sharedCanvas.height * scale));
  const context = preview.getContext('2d', { alpha: false });
  context.fillStyle = '#fff';
  context.fillRect(0, 0, preview.width, preview.height);
  context.drawImage(sharedCanvas, 0, 0, preview.width, preview.height);
  return preview.toDataURL('image/jpeg', 0.65);
}

function showSnippetTray(revealSelection = false) {
  if (snippetDrag) return;
  const count = pendingSnippets.length;
  trayEmpty.hidden = count > 0;
  trayPreviews.hidden = count === 0;
  trayNavigation.hidden = trayCount.hidden = count < 2;
  const numbers = pendingSnippets.map(snippet => snippet.number).join(',');
  if (numbers !== renderedSnippets) {
    const focusedSnippet = document.activeElement?.dataset.snippet;
    renderedSnippets = numbers;
    trayPreviews.replaceChildren(...pendingSnippets.map(snippet => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'tray-preview';
      button.dataset.snippet = String(snippet.number);
      button.setAttribute('aria-label', 'Snippet ' + snippet.number);
      const image = document.createElement('img');
      image.src = snippet.image;
      image.alt = '';
      image.draggable = false;
      button.append(image);
      return button;
    }));
    if (focusedSnippet) {
      const focusTarget = Array.from(trayPreviews.children).find(button => button.dataset.snippet === focusedSnippet)
        ?? trayPreviews.children[trayIndex] ?? lassoWorkspace;
      focusTarget.focus({ preventScroll: true });
    }
  }
  if (!count) return;
  Array.from(trayPreviews.children).forEach((button, index) =>
    button.setAttribute('aria-pressed', String(index === trayIndex)));
  if (revealSelection) trayPreviews.children[trayIndex]?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  trayCount.textContent = `${trayIndex + 1} of ${count}`;
  trayPrevious.disabled = trayIndex === 0;
  trayNext.disabled = trayIndex === count - 1;
}

function snippetKey(snippet) {
  return `${classSession.code}:${snippet.number}`;
}

function receiveSnippets(snippets) {
  if (!snippets?.length) return;
  lastSnippet = snippets.at(-1).number;
  pendingSnippets.push(...snippets.filter(snippet =>
    !pendingSnippets.some(item => item.number === snippet.number) &&
    (classSession.role === 'teacher' || (!notebookHasSnippet(snippetKey(snippet)) &&
      !(typeof hasSavedSnippet === 'function' && hasSavedSnippet(snippetKey(snippet)))))));
  pendingSnippets.sort((first, second) => first.number - second.number);
  showSnippetTray();
}

trayPrevious.addEventListener('click', () => {
  if (snippetDrag || placingSnippet) return;
  trayIndex--;
  showSnippetTray(true);
});
trayNext.addEventListener('click', () => {
  if (snippetDrag || placingSnippet) return;
  trayIndex++;
  showSnippetTray(true);
});

function trayIndexAt(target) {
  const thumbnail = target.closest('[data-snippet]');
  return thumbnail ? pendingSnippets.findIndex(snippet => String(snippet.number) === thumbnail.dataset.snippet) : -1;
}

trayPreviews.addEventListener('pointerdown', event => {
  if (classSession?.role !== 'student' || event.button !== 0 || snippetDrag || placingSnippet) return;
  const index = trayIndexAt(event.target);
  if (index === -1) return;
  trayIndex = index;
  showSnippetTray();
  trayPreviews.children[index].setPointerCapture(event.pointerId);
  snippetDrag = { id: event.pointerId, x: event.clientX, y: event.clientY,
    snippet: pendingSnippets[index], moved: false };
});
trayPreviews.addEventListener('pointermove', event => {
  if (event.pointerId !== snippetDrag?.id) return;
  if (!snippetDrag.moved && Math.hypot(event.clientX - snippetDrag.x, event.clientY - snippetDrag.y) < 6) return;
  if (!snippetDrag.moved) snippetGhost.src = snippetDrag.snippet.image;
  snippetDrag.moved = true;
  snippetGhost.hidden = false;
  snippetGhost.style.left = event.clientX + 'px';
  snippetGhost.style.top = event.clientY + 'px';
});

async function finishSnippetDrag(event) {
  if (event.pointerId !== snippetDrag?.id) return;
  const { moved, snippet } = snippetDrag;
  snippetDrag = undefined;
  snippetGhost.hidden = true;
  if (event.type !== 'pointerup' || !moved ||
      document.elementFromPoint(event.clientX, event.clientY) !== sharedCanvas) {
    showSnippetTray();
    return;
  }
  await placeTraySnippet(event.clientX, event.clientY, snippet);
}

async function placeTraySnippet(x, y, snippet = pendingSnippets[trayIndex]) {
  if (classSession?.role !== 'student' || placingSnippet || snippetDrag) return;
  if (!pendingSnippets.includes(snippet)) {
    showSnippetTray();
    return;
  }
  const status = document.querySelector('#tray-status');
  status.textContent = '';
  placingSnippet = true;
  try {
    const session = classSession;
    await placeNotebookSnippet(snippet.image, snippetKey(snippet), x, y, snippet.width, snippet.height, placed => {
      if (classSession?.role !== 'student' || classSession.code !== session.code) return;
      if (placed) {
        const index = pendingSnippets.findIndex(item => item.number === snippet.number);
        if (index !== -1) pendingSnippets.splice(index, 1);
        trayIndex = Math.max(0, Math.min(index, pendingSnippets.length - 1));
      } else {
        if (pendingSnippets.some(item => item.number === snippet.number)) return;
        const next = pendingSnippets.findIndex(item => item.number > snippet.number);
        trayIndex = next === -1 ? pendingSnippets.length : next;
        pendingSnippets.splice(trayIndex, 0, snippet);
      }
      showSnippetTray();
    });
  } catch {
    status.textContent = 'Could not place snippet. Try again.';
    showSnippetTray();
  } finally {
    placingSnippet = false;
  }
}
trayPreviews.addEventListener('click', event => {
  if (snippetDrag || placingSnippet) return;
  const index = trayIndexAt(event.target);
  if (index === -1) return;
  trayIndex = index;
  showSnippetTray();
  if (event.detail === 0) {
    const bounds = sharedCanvas.getBoundingClientRect();
    return placeTraySnippet(bounds.left + bounds.width / 3, bounds.top + bounds.height / 3);
  }
});
for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  trayPreviews.addEventListener(name, finishSnippetDrag);
}

function clearLasso() {
  lassoPointer = undefined;
  lassoPoints = [];
  lassoLine.removeAttribute('points');
  lassoBox.setAttribute('visibility', 'hidden');
  snippetActions.hidden = true;
  snippetStatus.textContent = '';
}

function selectLassoMode(mode) {
  lassoMode = mode;
  lassoFreehand.setAttribute('aria-pressed', String(mode === 'freehand'));
  lassoRectangle.setAttribute('aria-pressed', String(mode === 'rectangle'));
  lassoTool.click();
}

lassoTool.addEventListener('click', () => lassoTool.focus());
lassoFreehand.addEventListener('click', () => selectLassoMode('freehand'));
lassoRectangle.addEventListener('click', () => selectLassoMode('rectangle'));

function cornerRadius(width, height) {
  return Math.min(12, width / 2, height / 2);
}

function traceLasso(event) {
  const bounds = sharedCanvas.getBoundingClientRect();
  const x = Math.min(bounds.width, Math.max(0, event.clientX - bounds.left));
  const y = Math.min(bounds.height, Math.max(0, event.clientY - bounds.top));
  if (lassoMode === 'rectangle') {
    lassoPoints[1] = [x, y];
    lassoPoints[0] ??= lassoPoints[1];
    const { left, top, right, bottom } = lassoBounds();
    const wide = right - left;
    const tall = bottom - top;
    for (const [key, value] of Object.entries({
      x: left, y: top, width: wide, height: tall, rx: cornerRadius(wide, tall), visibility: 'visible',
    })) lassoBox.setAttribute(key, value);
  } else {
    lassoPoints.push([x, y]);
    lassoLine.setAttribute('points', lassoPoints.map(point => point.join(',')).join(' '));
  }
}

function lassoBounds() {
  const [x, y] = lassoPoints[0];
  const area = { left: x, top: y, right: x, bottom: y };
  for (const [px, py] of lassoPoints) {
    area.left = Math.min(area.left, px);
    area.top = Math.min(area.top, py);
    area.right = Math.max(area.right, px);
    area.bottom = Math.max(area.bottom, py);
  }
  return area;
}

lassoWorkspace.addEventListener('pointerdown', event => {
  if (event.target !== sharedCanvas || event.button !== 0 || event.pointerType === 'touch' ||
      lassoTool.hidden || lassoTool.getAttribute('aria-pressed') !== 'true') return;
  event.stopPropagation();
  if (lassoPointer !== undefined || snippetSend.disabled) return;
  clearLasso();
  lassoWorkspace.focus();
  lassoPointer = event.pointerId;
  sharedCanvas.setPointerCapture(lassoPointer);
  traceLasso(event);
}, true);

lassoWorkspace.addEventListener('pointermove', event => {
  if (event.pointerId === lassoPointer) traceLasso(event);
}, true);

lassoWorkspace.addEventListener('pointerup', event => {
  if (event.pointerId !== lassoPointer) return;
  traceLasso(event);
  lassoPointer = undefined;
  const area = lassoBounds();
  if (area.right - area.left < 8 || area.bottom - area.top < 8 ||
      (lassoMode === 'freehand' && lassoPoints.length < 3)) {
    clearLasso();
    return;
  }
  if (lassoMode === 'freehand') {
    lassoLine.setAttribute('points', [...lassoPoints, lassoPoints[0]].map(point => point.join(',')).join(' '));
  }
  showSnippetActions(area.right + 8, area.top);
}, true);

for (const eventName of ['pointercancel', 'lostpointercapture']) {
  lassoWorkspace.addEventListener(eventName, event => {
    if (event.pointerId === lassoPointer) clearLasso();
  }, true);
}
lassoWorkspace.addEventListener('contextmenu', event => {
  if (snippetActions.hidden) return;
  event.preventDefault();
  showSnippetActions(event.clientX, event.clientY);
  snippetSend.focus();
});

function showSnippetActions(left, top) {
  snippetActions.hidden = false;
  snippetActions.style.left = Math.max(8, Math.min(left, lassoWorkspace.clientWidth - snippetActions.offsetWidth - 8)) + 'px';
  snippetActions.style.top = Math.max(8, Math.min(top, lassoWorkspace.clientHeight - snippetActions.offsetHeight - 8)) + 'px';
}

snippetSend.addEventListener('click', async () => {
  if (!lassoPoints.length) return;
  snippetSend.disabled = true;
  snippetStatus.textContent = '';
  try {
    const { left, top, right, bottom } = lassoBounds();
    const wide = right - left;
    const tall = bottom - top;
    const scale = Math.min(1440 / wide, 1440 / tall, 2);
    const output = document.createElement('canvas');
    output.width = Math.max(1, Math.round(wide * scale));
    output.height = Math.max(1, Math.round(tall * scale));
    const context = output.getContext('2d', { alpha: false });
    context.fillStyle = '#fff';
    context.fillRect(0, 0, output.width, output.height);
    context.scale(output.width / wide, output.height / tall);
    context.beginPath();
    if (lassoMode === 'rectangle') {
      context.roundRect(0, 0, wide, tall, cornerRadius(wide, tall));
    } else {
      for (const [x, y] of lassoPoints) context.lineTo(x - left, y - top);
      context.closePath();
    }
    context.clip('evenodd');
    paintNotebook(context, viewLeft + left, viewTop + top, wide, tall);
    const image = output.toDataURL('image/jpeg', 0.92);
    await sendClassImage(image, wide, tall);
    clearLasso();
  } catch {
    snippetStatus.textContent = 'Could not send snippet. Try again.';
  } finally {
    snippetSend.disabled = false;
  }
});

function sendClassImage(image, width, height) {
  return classRequest('/api/classes/snippets', { ...classSession, image, width, height });
}

imageSend.addEventListener('click', async () => {
  if (classSession?.role !== 'teacher' || !selectedImage?.source || imageSend.disabled) return;
  const item = selectedImage;
  clearTimeout(imageFeedback);
  imageSend.disabled = true;
  imageStatus.textContent = '';
  updateImageSelection();
  try {
    await sendClassImage(item.source, item.width, item.height);
    if (selectedImage === item) imageStatus.textContent = 'Sent';
  } catch {
    if (selectedImage === item) imageStatus.textContent = 'Could not send image. Try again.';
  } finally {
    imageSend.disabled = false;
    updateImageSelection();
    imageFeedback = setTimeout(() => {
      imageStatus.textContent = '';
      updateImageSelection();
    }, 2500);
  }
});

function showStudents(students) {
  classStudents.textContent = `Students (${students.length})`;
  studentStatus.textContent = students.length ? '' : 'No students have joined yet.';
  const roster = JSON.stringify(students);
  if (lastRoster === roster) return;
  lastRoster = roster;
  studentsNow = students;
  if (hoveredStudent !== null && !students.some(student => student.number === hoveredStudent)) {
    hoveredStudent = null;
    viewVersion++;
    rememberClass();
  }
  if (typeof teacherView === 'number' && !students.some(student => student.number === teacherView)) {
    setTeacherView('overview');
    return;
  }
  renderStudents();
}

function showStudentViewing(viewing) {
  classButton.dataset.viewing = viewing;
  const message = viewing === 'direct' ? 'Teacher is viewing your page'
    : viewing === 'overview' ? 'Class overview open' : 'Class panel closed';
  const label = message;
  classRole.textContent = message;
  classButton.setAttribute('aria-label', label);
  classButton.title = label;
}

function setTeacherView(view) {
  if (view === teacherView) return;
  teacherView = view;
  hoveredStudent = null;
  viewVersion++;
  rememberClass();
  renderStudents();
  queueStudentRefresh(0);
}

function renderStudents() {
  const collapsed = teacherView === null;
  if (collapsed) studentOverview.setAttribute('data-collapsed', '');
  else studentOverview.removeAttribute('data-collapsed');
  const toggleLabel = collapsed ? 'Expand students' : 'Collapse students';
  studentToggle.setAttribute('aria-expanded', String(!collapsed));
  studentToggle.setAttribute('aria-label', toggleLabel);
  studentToggle.title = toggleLabel;
  const focused = studentsNow.find(student => student.number === teacherView);
  studentFocus.hidden = !focused;
  if (focused) {
    studentFocusName.textContent = focused.name || `Student ${focused.number}`;
    studentFocusImage.hidden = !focused.preview;
    if (focused.preview) studentFocusImage.src = focused.preview;
  }
  const activeStudent = document.activeElement?.dataset.student;
  const items = studentsNow.map(student => {
    let tile = studentTiles.get(student.number);
    if (!tile) {
      const item = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.student = String(student.number);
      button.addEventListener('click', () => setTeacherView(student.number));
      const caption = document.createElement('span');
      caption.className = 'student-label';
      const icon = document.createElement('span');
      icon.className = 'student-icon';
      const symbol = groupIcon.cloneNode(true);
      symbol.removeAttribute('id');
      const dot = document.createElement('span');
      dot.className = 'student-dot';
      icon.append(symbol, dot);
      caption.append(icon);
      const text = document.createElement('span');
      caption.append(text);
      button.append(caption);
      const image = document.createElement('img');
      image.alt = '';
      const pending = document.createElement('span');
      pending.className = 'student-pending';
      pending.textContent = 'Waiting for page';
      button.append(image, pending);
      item.append(button);
      tile = { item, button, dot, text, image, pending };
      studentTiles.set(student.number, tile);
    }
    const { item, button, dot, text, image, pending } = tile;
    const name = student.name || `Student ${student.number}`;
    const activity = student.recentEdit ? 'Active' : 'Inactive for 7s';
    button.setAttribute('aria-label', `${name} · ${activity}`);
    button.setAttribute('aria-pressed', String(teacherView === student.number));
    button.dataset.hovered = String(hoveredStudent === student.number);
    button.title = `${name} · ${activity}`;
    dot.dataset.recent = String(Boolean(student.recentEdit));
    text.textContent = name;
    text.hidden = collapsed;
    image.hidden = collapsed || !student.preview;
    if (!image.hidden && image.src !== student.preview) image.src = student.preview;
    pending.hidden = collapsed || Boolean(student.preview);
    return item;
  });
  if (items.length !== studentList.children.length || items.some((item, i) => item !== studentList.children[i])) {
    studentList.replaceChildren(...items);
    if (activeStudent) studentList.querySelector(`[data-student="${activeStudent}"]`)?.focus();
  }
}

function queueStudentRefresh(delay) {
  clearTimeout(rosterTimer);
  rosterTimer = setTimeout(refreshStudents, delay);
}

async function refreshStudents() {
  rosterTimer = undefined;
  if (rosterInFlight || classSession?.role !== 'teacher') return;
  const session = classSession;
  rosterInFlight = true;
  const requestedVersion = viewVersion;
  let expired = false;
  try {
    const { students, snippets } = await classRequest('/api/classes/students', {
      ...classSession, view: hoveredStudent ?? teacherView, viewVersion, after: lastSnippet,
    });
    if (session !== classSession) return;
    showStudents(students);
    receiveSnippets(snippets);
  } catch (error) {
    if (error.status === 403) {
      studentStatus.textContent = 'This class has ended. Refresh the notebook and create a new class.';
      expired = true;
      return;
    }
    studentStatus.textContent = 'Student updates interrupted. Retrying…';
  } finally {
    rosterInFlight = false;
    if (session === classSession && !expired && !rosterTimer) queueStudentRefresh(requestedVersion === viewVersion ? 1500 : 0);
  }
}

sharedCanvas.addEventListener('notebook-change', () => {
  if (lassoPoints.length && !snippetSend.disabled) clearLasso();
  previewDirty = true;
  queuePreview();
});
sharedCanvas.addEventListener('notebook-leaving', () => {
  if (classSession?.role === 'student' && isSharedPageVisible()) {
    joinPreview = capturePreview();
    queuePreview();
  }
});
sharedCanvas.addEventListener('notebook-tool', clearLasso);
for (const eventName of ['pointerdown', 'pointermove']) {
  sharedCanvas.addEventListener(eventName, () => {
    if (classSession?.role === 'student' && isSharedPageVisible()) {
      editVersion++;
      lastCanvasInput = Date.now();
    }
  });
}

function updateStudentHover(number) {
  if (teacherView !== 'overview' || number === hoveredStudent) return;
  hoveredStudent = number;
  viewVersion++;
  rememberClass();
  queueStudentRefresh(0);
  for (const item of studentList.children) {
    const button = item.firstElementChild;
    button.dataset.hovered = String(Number(button.dataset.student) === number);
  }
}

for (const eventName of ['pointerover', 'pointermove']) {
  studentList.addEventListener(eventName, event => {
    if (event.pointerType === 'touch') return;
    const tile = event.target.closest('[data-student]');
    updateStudentHover(tile ? Number(tile.dataset.student) : null);
  });
}
studentList.addEventListener('pointerleave', () => updateStudentHover(null));
classStudents.addEventListener('click', () => {
  if (classPanel.matches(':popover-open')) classPanel.hidePopover();
  if (teacherView === null) setTeacherView('overview');
  studentToggle.focus();
});
studentToggle.addEventListener('click', () => setTeacherView(teacherView === null ? 'overview' : null));
studentBack.addEventListener('click', () => {
  setTeacherView('overview');
  studentToggle.focus();
});
window.addEventListener('pagehide', () => {
  if (classSession?.role !== 'teacher' || teacherView === null) return;
  setTeacherView(null);
  clearTimeout(rosterTimer);
  classRequest('/api/classes/students', { ...classSession, view: null, viewVersion }, true).catch(() => {});
});

classEnd.addEventListener('click', async () => {
  if (classSession?.role !== 'teacher' || classEnd.disabled) return;
  if (textDraft || activeStroke || pan || imageResize || pendingImages || addImageButton.disabled || snippetSend.disabled || imageSend.disabled) {
    classStatus.textContent = 'Finish the current edit or send before ending class.';
    return;
  }
  classEnd.disabled = true;
  try {
    await classRequest('/api/classes/end', { ...classSession, page: JSON.parse(serializePage()) });
    clearTimeout(rosterTimer);
    rosterTimer = undefined;
    classSession = undefined;
    try { sessionStorage.removeItem(classSessionKey); } catch {}
    teacherView = hoveredStudent = null;
    viewVersion = 0;
    lastRoster = undefined;
    studentTiles.clear();
    studentFocusImage.removeAttribute('src');
    showStudents([]);
    lastSnippet = trayIndex = 0;
    pendingSnippets.length = 0;
    showSnippetTray();
    teacherTray.hidden = studentOverview.hidden = classResult.hidden = lassoTool.hidden = imageSend.hidden = true;
    document.querySelector('[data-tool="pen"]').click();
    classActions.hidden = false;
    delete classButton.dataset.role;
    classButton.title = 'Class';
    classButton.setAttribute('aria-label', 'Class');
    classStatus.textContent = 'Class ended. The final page and sent snippets were saved.';
  } catch (error) {
    classStatus.textContent = error.message;
  } finally {
    classEnd.disabled = false;
  }
});

classStart.addEventListener('click', () => enterClass('/api/classes', {}));
classJoinOption.addEventListener('click', () => {
  classForm.hidden = !classForm.hidden;
  classJoinOption.setAttribute('aria-expanded', String(!classForm.hidden));
  if (!classForm.hidden) classCode.focus();
});
classForm.addEventListener('submit', event => {
  event.preventDefault();
  const name = className.value.trim();
  return enterClass('/api/classes/join', { code: classCode.value, ...(name && { name }) });
});

classCopy.addEventListener('click', async () => {
  clearTimeout(copyFeedback);
  try {
    await navigator.clipboard.writeText(classRoomCode.textContent);
    classStatus.textContent = 'Copied';
    copyFeedback = setTimeout(() => { classStatus.textContent = ''; }, 1800);
  } catch {
    if (!classPanel.matches(':popover-open')) return;
    classRoomCode.focus();
    const range = document.createRange();
    range.selectNodeContents(classRoomCode);
    const selection = document.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    classStatus.textContent = 'Copy the selected class code.';
  }
});

const roleRestricted = typeof profileId === 'undefined' || Boolean(profileId);
classStart.hidden = roleRestricted && demoProfile.role !== 'teacher';
classJoinOption.hidden = roleRestricted && demoProfile.role !== 'student';
if (roleRestricted && demoProfile.role === 'student') className.value = demoProfile.name;
resumeClass();
