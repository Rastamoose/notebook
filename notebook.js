const page = document.querySelector('canvas');
const ink = page.getContext('2d');
const workspace = document.querySelector('#workspace');
const undo = document.querySelector('#undo');
const redo = document.querySelector('#redo');
const saveStatus = document.querySelector('#save-status');
const resizeHandle = document.querySelector('#image-resize');
const imageActions = document.querySelector('#image-actions');
const pasteImageButton = document.querySelector('#image-paste');
const penOptions = document.querySelector('#pen-options');
const addImageButton = document.querySelector('#add-image');
const imageFile = document.querySelector('#image-file');
const importStatus = document.querySelector('#import-status');
const legacyPageKey = demoProfile.id === 'teacher' ? 'notebook.page.v1' : 'notebook.page.v1.' + demoProfile.id;
let storageKey = legacyPageKey;
const placedImages = [];
const deletedSnippetKeys = new Set();
let selectedImage;
let copiedImage;
let imageResize;
let pendingImages = 0;
let lastSaved;
let viewLeft = 0;
let viewTop = 0;
let strokes = document.querySelector('#notebook-editor') ? [] : loadPage();
const undoEdits = strokes.map(strokeEdit);
const redoEdits = [];
let activeStroke = null;
let pointerId;
let pan = null;
let tool = 'pen';
let penColor = '#243149';
let penWidth = 2.5;
let width;
let height;

penOptions.addEventListener('click', () => {
  const open = penOptions.getAttribute('aria-expanded') === 'true';
  penOptions.setAttribute('aria-expanded', String(!open));
});

addImageButton.addEventListener('click', () => imageFile.click());
imageFile.addEventListener('change', async () => {
  const file = imageFile.files[0];
  imageFile.value = '';
  if (!file) return;
  importStatus.textContent = '';
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 20_000_000) {
    importStatus.textContent = 'Choose a PNG, JPEG or WebP image under 20 MB.';
    return;
  }
  addImageButton.disabled = true;
  let objectUrl;
  try {
    objectUrl = URL.createObjectURL(file);
    const image = new Image();
    image.src = objectUrl;
    await image.decode();
    const output = document.createElement('canvas');
    const scale = Math.min(1200 / Math.max(image.naturalWidth, image.naturalHeight), 1);
    output.width = Math.max(1, Math.round(image.naturalWidth * scale));
    output.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = output.getContext('2d', { alpha: false });
    context.fillStyle = '#fff';
    context.fillRect(0, 0, output.width, output.height);
    context.drawImage(image, 0, 0, output.width, output.height);
    let source = output.toDataURL('image/jpeg', 0.9);
    if (source.length > 900_000) source = output.toDataURL('image/jpeg', 0.7);
    if (!source.startsWith('data:image/jpeg;') || source.length > 900_000) throw new Error('Image export failed');
    const fit = Math.min(width * 0.65 / output.width, height * 0.55 / output.height, 1);
    const displayWidth = output.width * fit;
    const displayHeight = output.height * fit;
    const bounds = page.getBoundingClientRect();
    await placeNotebookSnippet(source, undefined, bounds.left + (width - displayWidth) / 2,
      bounds.top + (height - displayHeight) / 2, displayWidth, displayHeight);
  } catch {
    importStatus.textContent = 'Could not open this image. Try another file.';
  } finally {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    addImageButton.disabled = false;
  }
});

function loadPage() {
  try {
    const saved = localStorage.getItem(storageKey);
    const stored = JSON.parse(saved ?? '[]');
    const relativeX = Array.isArray(stored);
    const data = relativeX ? stored : stored?.version === 2 && stored.strokes;
    if (!Array.isArray(data)) throw new Error('Invalid saved page');
    const gutter = Math.min(40, Math.max(12, window.innerWidth * 0.03));
    const oldHeight = Math.max(1, window.innerHeight - gutter * 2 - 66);
    const restored = data.map(stroke => {
      const legacy = Array.isArray(stroke);
      const points = legacy ? stroke : stroke?.points;
      if (!Array.isArray(points) || !points.length || !points.every(point =>
        Number.isFinite(point?.x) && Number.isFinite(point?.y))) {
        throw new Error('Invalid saved stroke');
      }
      if (!legacy && (!/^#[\da-f]{6}$/i.test(stroke.color) ||
        !Number.isFinite(stroke.width) || stroke.width <= 0 || stroke.width > 20)) {
        throw new Error('Invalid saved pen');
      }
      const restoredStroke = { color: legacy ? '#243149' : stroke.color, width: legacy ? 2.5 : stroke.width,
        points: [], left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity };
      for (const point of points) {
        addPoint(restoredStroke, {
          x: relativeX ? point.x * (workspace.clientWidth || window.innerWidth) : point.x,
          y: legacy ? point.y * oldHeight : point.y,
        });
      }
      return restoredStroke;
    });
    const images = relativeX ? [] : stored.images ?? [];
    if (!Array.isArray(images) || !images.every(item =>
      typeof item?.source === 'string' && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(item.source) &&
      [item.x, item.y, item.width, item.height].every(Number.isFinite) &&
      item.width > 0 && item.height > 0)) throw new Error('Invalid saved images');
    for (const item of images) {
      const image = new Image();
      image.addEventListener('load', redraw, { once: true });
      image.src = item.source;
      placedImages.push({ ...item, image });
    }
    if (!relativeX && Array.isArray(stored.deletedSnippetKeys)) {
      for (const key of stored.deletedSnippetKeys) {
        if (typeof key === 'string') deletedSnippetKeys.add(key);
      }
    }
    viewLeft = Number.isFinite(stored.viewLeft) ? stored.viewLeft : 0;
    viewTop = Number.isFinite(stored.viewTop) ? stored.viewTop : 0;
    lastSaved = saved;
    return restored;
  } catch {
    saveStatus.textContent = 'Could not open the saved page. Autosave is unavailable in this tab.';
    return [];
  }
}

function serializePage() {
  return JSON.stringify({
    version: 2, viewLeft, viewTop,
    strokes: strokes.map(({ color, width, points }) => ({ color, width, points })),
    images: placedImages.map(({ source, key, x, y, width, height }) => ({ source, key, x, y, width, height })),
    deletedSnippetKeys: [...deletedSnippetKeys],
  });
}

async function savePage() {
  if (lastSaved === undefined) return false;
  const key = storageKey;
  const data = serializePage();
  try {
    const write = () => {
      if (key !== storageKey) return false;
      if (data === lastSaved) {
        saveStatus.textContent = '';
        return true;
      }
      if (localStorage.getItem(key) !== lastSaved) {
        saveStatus.textContent = 'The saved page changed in another tab. This tab’s changes are unsaved.';
        return false;
      }
      localStorage.setItem(key, data);
      lastSaved = data;
      saveStatus.textContent = '';
      return true;
    };
    if (navigator.locks) {
      return await navigator.locks.request(key, write);
    } else {
      // shortcut: use one tab on browsers without Web Locks, move to transactional storage if needed.
      return write();
    }
  } catch {
    saveStatus.textContent = 'Could not save the page. Keep this tab open to retain your ink.';
    return false;
  }
}

function openSavedPage(key) {
  storageKey = key;
  lastSaved = undefined;
  placedImages.length = 0;
  deletedSnippetKeys.clear();
  selectedImage = undefined;
  viewLeft = viewTop = 0;
  strokes = loadPage();
  undoEdits.length = 0;
  for (const stroke of strokes) undoEdits.push(strokeEdit(stroke));
  redoEdits.length = 0;
  updateHistoryButtons();
}

function addPoint(stroke, point) {
  stroke.points.push(point);
  stroke.left = Math.min(stroke.left, point.x);
  stroke.right = Math.max(stroke.right, point.x);
  stroke.top = Math.min(stroke.top, point.y);
  stroke.bottom = Math.max(stroke.bottom, point.y);
}

function applyPen(stroke, context = ink) {
  context.lineWidth = stroke.width;
  context.strokeStyle = context.fillStyle = stroke.color;
}

function drawPoint(point, previous, context = ink, left = viewLeft, top = viewTop) {
  const x = point.x - left;
  const y = point.y - top;
  context.beginPath();
  if (previous) {
    context.moveTo(previous.x - left, previous.y - top);
    context.lineTo(x, y);
    context.stroke();
  } else {
    context.arc(x, y, context.lineWidth / 2, 0, 2 * Math.PI);
    context.fill();
  }
}

function paintNotebook(context, left, top, regionWidth, regionHeight, showTabs = false,
  pageStrokes = strokes, pageImages = placedImages) {
  context.lineCap = 'round';
  for (const item of pageImages) {
    if (item.image.complete && item.image.naturalWidth) {
      const x = item.x - left;
      const y = item.y - top;
      context.drawImage(item.image, x, y, item.width, item.height);
      context.lineWidth = 1;
      context.strokeStyle = '#c9d6e3';
      context.strokeRect(x + 0.5, y + 0.5, item.width - 1, item.height - 1);
      if (showTabs) {
        const horizontal = Math.min(item.width * 0.3, 112);
        const vertical = Math.min(item.height * 0.3, 112);
        context.fillStyle = '#5b84ae';
        context.beginPath();
        context.roundRect(x + (item.width - horizontal) / 2, y - 2, horizontal, 4, 2);
        context.roundRect(x + (item.width - horizontal) / 2, y + item.height - 2, horizontal, 4, 2);
        context.roundRect(x - 2, y + (item.height - vertical) / 2, 4, vertical, 2);
        context.roundRect(x + item.width - 2, y + (item.height - vertical) / 2, 4, vertical, 2);
        context.fill();
      }
    }
  }
  for (const stroke of pageStrokes) {
    const radius = stroke.width / 2;
    if (stroke.right + radius < left || stroke.left - radius > left + regionWidth ||
        stroke.bottom + radius < top || stroke.top - radius > top + regionHeight) continue;
    applyPen(stroke, context);
    stroke.points.forEach((point, index) => drawPoint(point, stroke.points[index - 1], context, left, top));
  }
}

function redraw() {
  ink.clearRect(0, 0, width, height);
  paintNotebook(ink, viewLeft, viewTop, width, height, true);
  updateImageSelection();
  page.dispatchEvent(new Event('notebook-change'));
}

function updateImageSelection() {
  if (!selectedImage) {
    imageActions.hidden = resizeHandle.hidden = true;
    return;
  }
  const left = selectedImage.x - viewLeft;
  const top = selectedImage.y - viewTop;
  const right = left + selectedImage.width;
  const bottom = top + selectedImage.height;
  const visible = right > 0 && bottom > 0 && left < width && top < height;
  imageActions.hidden = !visible;
  resizeHandle.hidden = !visible && !imageResize;
  if (!visible) return;
  resizeHandle.style.left = right + 'px';
  resizeHandle.style.top = bottom + 'px';
  pasteImageButton.hidden = !copiedImage;
  const above = top - imageActions.offsetHeight - 8;
  imageActions.style.left = Math.max(8, Math.min(left, width - imageActions.offsetWidth - 8)) + 'px';
  imageActions.style.top = Math.max(8, Math.min(above >= 8 ? above : bottom + 24,
    height - imageActions.offsetHeight - 8)) + 'px';
}

function notebookHasSnippet(key) {
  return deletedSnippetKeys.has(key) || placedImages.some(item => item.key === key);
}

async function placeNotebookSnippet(source, key, clientX, clientY, originalWidth, originalHeight, onPlacement) {
  const bounds = page.getBoundingClientRect();
  const x = clientX - bounds.left + viewLeft;
  const y = clientY - bounds.top + viewTop;
  const image = new Image();
  pendingImages++;
  try {
    image.src = source;
    await image.decode();
  } finally {
    pendingImages--;
  }
  insertNotebookImage({
    source, key, image, x, y,
    width: originalWidth ?? image.naturalWidth, height: originalHeight ?? image.naturalHeight,
  }, onPlacement);
}

function insertNotebookImage(item, onPlacement) {
  const edit = {
    undo() {
      placedImages.splice(placedImages.indexOf(item), 1);
      if (selectedImage === item) selectedImage = undefined;
      onPlacement?.(false);
    },
    redo() {
      placedImages.push(item);
      selectedImage = item;
      onPlacement?.(true);
    },
  };
  edit.redo();
  redraw();
  recordEdit(edit);
  page.dispatchEvent(new Event('notebook-edit'));
}

function copySelectedImage() {
  if (!selectedImage || activeStroke || pan || imageResize) return false;
  const { source, image, width, height } = selectedImage;
  copiedImage = { source, image, width, height };
  updateImageSelection();
  return true;
}

function pasteSelectedImage() {
  if (!copiedImage || activeStroke || pan || imageResize) return false;
  const offset = 24;
  const x = selectedImage ? Math.min(selectedImage.x + offset, viewLeft + width - offset) : viewLeft + width / 3;
  const y = selectedImage ? Math.min(selectedImage.y + offset, viewTop + height - offset) : viewTop + height / 3;
  insertNotebookImage({ ...copiedImage, x, y });
  return true;
}

function deleteSelectedImage() {
  if (!selectedImage || activeStroke || pan || imageResize) return false;
  const item = selectedImage;
  const index = placedImages.indexOf(item);
  const edit = {
    undo() {
      if (item.key) deletedSnippetKeys.delete(item.key);
      placedImages.splice(index, 0, item);
      selectedImage = item;
    },
    redo() {
      if (item.key) deletedSnippetKeys.add(item.key);
      placedImages.splice(index, 1);
      if (selectedImage === item) selectedImage = undefined;
    },
  };
  edit.redo();
  redraw();
  recordEdit(edit);
  return true;
}

document.querySelector('#image-copy').addEventListener('click', copySelectedImage);
pasteImageButton.addEventListener('click', pasteSelectedImage);
document.querySelector('#image-delete').addEventListener('click', deleteSelectedImage);

function notebookImageAt(clientX, clientY) {
  const bounds = page.getBoundingClientRect();
  const x = clientX - bounds.left + viewLeft;
  const y = clientY - bounds.top + viewTop;
  return placedImages.findLast(item =>
    x >= item.x && x <= item.x + item.width && y >= item.y && y <= item.y + item.height);
}

resizeHandle.addEventListener('pointerdown', event => {
  if (event.button !== 0 || imageResize || !selectedImage) return;
  resizeHandle.setPointerCapture(event.pointerId);
  imageResize = {
    id: event.pointerId, startX: event.clientX, startY: event.clientY,
    width: selectedImage.width, height: selectedImage.height, item: selectedImage,
  };
});

function resizeSnippet(event) {
  const { startX, startY, width, height, item } = imageResize;
  const delta = ((event.clientX - startX) * width + (event.clientY - startY) * height) / (width ** 2 + height ** 2);
  resizeImage(item, width, height, 1 + delta);
}

function resizeImage(item, width, height, ratio) {
  const scale = Math.min(1200 / Math.max(width, height), Math.max(40 / Math.max(width, height), ratio));
  item.width = width * scale;
  item.height = height * scale;
  redraw();
}

resizeHandle.addEventListener('keydown', event => {
  if (!selectedImage || imageResize) return;
  const ratio = { ArrowRight: 1.1, ArrowDown: 1.1, ArrowLeft: 0.9, ArrowUp: 0.9 }[event.key];
  if (!ratio) return;
  event.preventDefault();
  event.stopPropagation();
  const item = selectedImage;
  const { width, height } = item;
  resizeImage(item, width, height, ratio);
  recordImageChange(item, { width, height }, { width: item.width, height: item.height });
});

resizeHandle.addEventListener('pointermove', event => {
  if (event.pointerId === imageResize?.id) resizeSnippet(event);
});
resizeHandle.addEventListener('pointerup', event => {
  if (event.pointerId !== imageResize?.id) return;
  const { item, width, height } = imageResize;
  resizeSnippet(event);
  imageResize = undefined;
  recordImageChange(item, { width, height }, { width: item.width, height: item.height });
});
for (const name of ['pointercancel', 'lostpointercapture']) {
  resizeHandle.addEventListener(name, event => {
    if (event.pointerId !== imageResize?.id) return;
    imageResize.item.width = imageResize.width;
    imageResize.item.height = imageResize.height;
    imageResize = undefined;
    redraw();
  });
}

function resize() {
  if (!workspace.clientWidth || !workspace.clientHeight) return;
  width = workspace.clientWidth;
  height = workspace.clientHeight;
  const scale = window.devicePixelRatio;
  page.width = Math.round(width * scale);
  page.height = Math.round(height * scale);
  ink.setTransform(scale, 0, 0, scale, 0, 0);
  ink.lineCap = 'round';
  redraw();
}

function panBy(x, y) {
  if (activeStroke || imageResize || pan?.image) return;
  viewLeft += x;
  viewTop += y;
  redraw();
  page.dispatchEvent(new Event('notebook-pan'));
}

for (const [setting, select] of [
  ['tool', value => { tool = page.dataset.tool = value; }],
  ['color', value => { penColor = value; }],
  ['width', value => { penWidth = Number(value); }],
]) {
  const options = document.querySelectorAll('[data-' + setting + ']');
  for (const option of options) {
    option.addEventListener('click', () => {
      select(option.dataset[setting]);
      for (const button of options) button.setAttribute('aria-pressed', button === option);
      if (setting === 'tool') {
        if (tool !== 'hand') {
          selectedImage = undefined;
          updateImageSelection();
        }
        page.dispatchEvent(new Event('notebook-tool'));
      }
    });
  }
}

function appendPoints(events) {
  const bounds = page.getBoundingClientRect();
  applyPen(activeStroke);
  for (const event of events) {
    const point = {
      x: event.clientX - bounds.left + viewLeft,
      y: event.clientY - bounds.top + viewTop,
    };
    const previous = activeStroke.points.at(-1);
    if (previous?.x === point.x && previous.y === point.y) continue;
    addPoint(activeStroke, point);
    drawPoint(point, previous);
  }
}

page.addEventListener('pointerdown', event => {
  if (activeStroke || pan || imageResize || event.button !== 0) return;
  page.setPointerCapture(event.pointerId);
  if (tool === 'hand' || event.pointerType === 'touch') {
    const image = tool === 'hand' ? notebookImageAt(event.clientX, event.clientY) : undefined;
    if (tool === 'hand') {
      selectedImage = image;
      updateImageSelection();
    }
    pan = {
      id: event.pointerId, x: event.clientX, y: event.clientY,
      image, originalX: image?.x, originalY: image?.y,
    };
    return;
  }
  selectedImage = undefined;
  updateImageSelection();
  activeStroke = {
    color: penColor, width: penWidth, points: [],
    left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity,
  };
  pointerId = event.pointerId;
  undo.disabled = redo.disabled = true;
  strokes.push(activeStroke);
  appendPoints([event]);
});

page.addEventListener('pointermove', event => {
  if (pan?.id === event.pointerId) {
    const dx = event.clientX - pan.x;
    const dy = event.clientY - pan.y;
    if (pan.image) {
      pan.image.x += dx;
      pan.image.y += dy;
      redraw();
    } else {
      panBy(-dx, -dy);
    }
    pan.x = event.clientX;
    pan.y = event.clientY;
    return;
  }
  if (!activeStroke || pointerId !== event.pointerId) return;
  const samples = event.getCoalescedEvents?.();
  appendPoints(samples?.length ? samples : [event]);
});

function finishStroke(event) {
  if (pan?.id === event.pointerId) {
    if (pan.image) {
      if (event.type === 'pointerup') {
        pan.image.x += event.clientX - pan.x;
        pan.image.y += event.clientY - pan.y;
        redraw();
        recordImageChange(pan.image, { x: pan.originalX, y: pan.originalY }, { x: pan.image.x, y: pan.image.y });
      } else {
        pan.image.x = pan.originalX;
        pan.image.y = pan.originalY;
        redraw();
      }
    }
    pan = null;
  }
  if (!activeStroke || pointerId !== event.pointerId) return;
  if (event.type === 'pointerup') appendPoints([event]);
  const stroke = activeStroke;
  activeStroke = null;
  recordEdit(strokeEdit(stroke));
  page.dispatchEvent(new Event('notebook-change'));
  page.dispatchEvent(new Event('notebook-edit'));
}

page.addEventListener('pointerup', finishStroke);
page.addEventListener('pointercancel', finishStroke);
page.addEventListener('lostpointercapture', finishStroke);

function strokeEdit(stroke) {
  return { undo: () => strokes.pop(), redo: () => strokes.push(stroke) };
}

function recordEdit(edit) {
  undoEdits.push(edit);
  redoEdits.length = 0;
  updateHistoryButtons();
  savePage();
}

function recordImageChange(item, before, after) {
  if (Object.keys(before).every(key => before[key] === after[key])) return;
  recordEdit({
    undo() {
      Object.assign(item, before);
      selectedImage = item;
    },
    redo() {
      Object.assign(item, after);
      selectedImage = item;
    },
  });
}

function replayEdit(from, to, direction) {
  if (activeStroke || imageResize || pan?.image || !from.length) return;
  const edit = from.pop();
  edit[direction]();
  to.push(edit);
  updateHistoryButtons();
  redraw();
  savePage();
}

undo.addEventListener('click', () => replayEdit(undoEdits, redoEdits, 'undo'));
redo.addEventListener('click', () => replayEdit(redoEdits, undoEdits, 'redo'));

function updateHistoryButtons() {
  undo.disabled = undoEdits.length === 0;
  redo.disabled = redoEdits.length === 0;
}

document.addEventListener('keydown', event => {
  if (workspace.closest?.('[hidden], [inert]') || event.defaultPrevented || event.isComposing || event.altKey || event.metaKey ||
      event.target?.closest?.('input, textarea, select, [contenteditable]')) return;
  const key = event.key.toLowerCase();
  if (event.ctrlKey && !event.shiftKey) {
    if (key === 'c' && !document.getSelection?.()?.toString() && copySelectedImage()) {
      event.preventDefault();
      return;
    }
    if (key === 'v' && pasteSelectedImage()) {
      event.preventDefault();
      return;
    }
  } else if (!event.ctrlKey && key === 'delete' && deleteSelectedImage()) {
    event.preventDefault();
    return;
  }
  if (event.ctrlKey && !event.shiftKey && (key === 'z' || key === 'y')) {
    event.preventDefault();
    if (key === 'z') replayEdit(undoEdits, redoEdits, 'undo');
    else replayEdit(redoEdits, undoEdits, 'redo');
  } else if (!event.ctrlKey && (key === 'h' || key === 'p')) {
    event.preventDefault();
    if (!activeStroke && !pan && !imageResize) {
      const selection = key === 'h' ? 'hand' : 'pen';
      const tools = document.querySelectorAll('[data-tool]');
      const button = Array.from(tools).find(option => option.dataset.tool === selection);
      button?.click();
    }
  }
});

updateHistoryButtons();
resize();
new ResizeObserver(resize).observe(workspace);
workspace.addEventListener('wheel', event => {
  if (event.ctrlKey || event.metaKey) return;
  event.preventDefault();
  const mode = event.deltaMode;
  const horizontal = event.shiftKey && !event.deltaX;
  const x = horizontal ? event.deltaY : event.deltaX;
  const y = horizontal ? 0 : event.deltaY;
  panBy(x * (mode === 2 ? width : mode === 1 ? 16 : 1),
    y * (mode === 2 ? height : mode === 1 ? 16 : 1));
}, { passive: false });

workspace.addEventListener('keydown', event => {
  const direction = {
    ArrowLeft: [-48, 0], ArrowRight: [48, 0],
    ArrowUp: [0, -48], ArrowDown: [0, 48],
  }[event.key];
  if (!direction || event.altKey || event.ctrlKey || event.metaKey) return;
  event.preventDefault();
  panBy(...direction);
});
