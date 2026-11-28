const page = document.querySelector('canvas');
const ink = page.getContext('2d');
const workspace = document.querySelector('#workspace');
const undo = document.querySelector('#undo');
const redo = document.querySelector('#redo');
const saveStatus = document.querySelector('#save-status');
const resizeHandle = document.querySelector('#image-resize');
const imageActions = document.querySelector('#image-actions');
const pasteImageButton = document.querySelector('#image-paste');
const clipboardMenu = document.querySelector('#clipboard-menu');
const menuCopy = document.querySelector('#clipboard-copy');
const menuPaste = document.querySelector('#clipboard-paste');
let pastePoint;
const penOptions = document.querySelector('#pen-options');
const addImageButton = document.querySelector('#add-image');
const imageFile = document.querySelector('#image-file');
const importStatus = document.querySelector('#import-status');
const textEditor = document.querySelector('#text-editor');
const textInput = document.querySelector('#text-content');
const editTextButton = document.querySelector('#text-edit');
const textFontSize = 18;
const textFont = size => size + 'px system-ui, sans-serif';
const textLineHeight = 25;
let textDraft;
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

addImageButton.addEventListener('click', () => { if (!textDraft) imageFile.click(); });
imageFile.addEventListener('change', () => {
  const file = imageFile.files[0];
  imageFile.value = '';
  return file && importImage(file);
});

async function importImage(file, point) {
  if (textDraft || addImageButton.disabled) return;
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
    await placeNotebookSnippet(source, undefined,
      bounds.left + (point ? point.x - viewLeft : (width - displayWidth) / 2),
      bounds.top + (point ? point.y - viewTop : (height - displayHeight) / 2), displayWidth, displayHeight);
  } catch {
    importStatus.textContent = 'Could not open this image. Try another file.';
  } finally {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    addImageButton.disabled = false;
  }
}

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
      [item?.x, item?.y, item?.width, item?.height].every(Number.isFinite) &&
      item.width > 0 && item.height > 0 &&
      (typeof item.text === 'string' ? item.text.length <= 4000 &&
        (item.textScale === undefined || (Number.isFinite(item.textScale) && item.textScale > 0))
        : typeof item.source === 'string' && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(item.source)))) {
      throw new Error('Invalid saved items');
    }
    for (const item of images) placedImages.push(restorePlacedItem(item, redraw));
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
    images: placedImages.map(({ source, key, text, textScale, x, y, width, height }) =>
      ({ source, key, text, textScale, x, y, width, height })),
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

function layoutText(text, blockWidth, textScale = 1) {
  ink.font = textFont(textFontSize);
  const unscaledWidth = blockWidth / textScale + 1e-6;
  const lines = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (const word of paragraph.match(/\S+|\s+/gu) ?? []) {
      if (ink.measureText(line + word).width <= unscaledWidth) {
        line += word;
        continue;
      }
      if (line.trimEnd()) lines.push(line.trimEnd());
      line = '';
      if (!word.trim()) continue;
      for (const character of word) {
        if (line && ink.measureText(line + character).width > unscaledWidth) {
          lines.push(line);
          line = '';
        }
        line += character;
      }
    }
    lines.push(line.trimEnd());
  }
  return { text, lines, height: lines.length * textLineHeight * textScale };
}

function restorePlacedItem(item, onLoad) {
  if (typeof item.text === 'string') return { ...item, ...layoutText(item.text, item.width, item.textScale) };
  const image = new Image();
  image.addEventListener('load', onLoad, { once: true });
  image.src = item.source;
  return { ...item, image };
}

function openTextEditor(x, y, item) {
  if (!textEditor || textDraft || activeStroke || pan || imageResize) return;
  const blockWidth = item?.width ?? Math.max(120, Math.min(360, width - 32));
  textDraft = { x, y, width: blockWidth, item };
  textInput.value = item?.text ?? '';
  textEditor.hidden = false;
  textEditor.style.left = Math.max(8, Math.min(x - viewLeft, width - textEditor.offsetWidth - 8)) + 'px';
  textEditor.style.top = Math.max(8, Math.min(y - viewTop, height - textEditor.offsetHeight - 8)) + 'px';
  textInput.focus();
}

function closeTextEditor() {
  textDraft = undefined;
  textEditor.hidden = true;
  workspace.focus();
}

textEditor?.addEventListener('submit', event => {
  event.preventDefault();
  if (!textDraft || !textInput.value.trim()) return;
  const { x, y, width: blockWidth, item } = textDraft;
  const text = textInput.value.trimEnd();
  closeTextEditor();
  if (item?.text === text) return;
  const content = layoutText(text, blockWidth, item?.textScale);
  if (!item) {
    insertNotebookImage({ x, y, width: blockWidth, ...content });
    return;
  }
  const before = { text: item.text, lines: item.lines, height: item.height };
  Object.assign(item, content);
  recordImageChange(item, before, content);
  redraw();
});
textEditor?.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !event.isComposing) {
    event.preventDefault();
    closeTextEditor();
  }
});
document.querySelector('#text-cancel')?.addEventListener('click', closeTextEditor);
editTextButton?.addEventListener('click', () => {
  if (selectedImage?.text !== undefined) openTextEditor(selectedImage.x, selectedImage.y, selectedImage);
});

function paintNotebook(context, left, top, regionWidth, regionHeight, showTabs = false,
  pageStrokes = strokes, pageImages = placedImages) {
  context.lineCap = 'round';
  for (const item of pageImages) {
    if (item.text !== undefined) {
      const scale = item.textScale ?? 1;
      context.font = textFont(textFontSize * scale);
      context.fillStyle = '#243149';
      context.textBaseline = 'top';
      item.lines.forEach((line, index) =>
        context.fillText(line, item.x - left, item.y - top + index * textLineHeight * scale));
    } else if (item.image.complete && item.image.naturalWidth) {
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
  const textSelected = selectedImage.text !== undefined;
  resizeHandle.hidden = !visible && !imageResize;
  if (editTextButton) editTextButton.hidden = !textSelected;
  imageActions.classList?.toggle('text-selected', textSelected);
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
  if (textDraft || !selectedImage || activeStroke || pan || imageResize) return false;
  const { source, image, text, lines, textScale, width, height } = selectedImage;
  copiedImage = { source, image, text, lines, textScale, width, height };
  if (text !== undefined && navigator.clipboard?.writeText) {
    void navigator.clipboard.writeText(text).catch(() => {});
  } else if (image?.naturalWidth && navigator.clipboard?.write && typeof ClipboardItem !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    canvas.getContext('2d').drawImage(image, 0, 0);
    const png = new Promise((resolve, reject) => canvas.toBlob(blob => {
      if (blob) resolve(blob);
      else reject(new Error('Could not encode the clipboard image'));
    }));
    void navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]).catch(() => {});
  }
  updateImageSelection();
  return true;
}

function pasteSelectedImage(point) {
  if (textDraft || !copiedImage || activeStroke || pan || imageResize) return false;
  const offset = 24;
  const x = point?.x ?? (selectedImage ? Math.min(selectedImage.x + offset, viewLeft + width - offset) : viewLeft + width / 3);
  const y = point?.y ?? (selectedImage ? Math.min(selectedImage.y + offset, viewTop + height - offset) : viewTop + height / 3);
  insertNotebookImage({ ...copiedImage, x, y });
  return true;
}

function deleteSelectedImage() {
  if (textDraft || !selectedImage || activeStroke || pan || imageResize) return false;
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
pasteImageButton.addEventListener('click', () => pasteSelectedImage());

document.addEventListener('paste', event => {
  if (textDraft || activeStroke || pan || imageResize || workspace.closest?.('[hidden], [inert]') ||
      event.target?.closest?.('input, textarea, select, [contenteditable]')) return;
  const file = Array.from(event.clipboardData?.files ?? []).find(item => item.type.startsWith('image/'))
    ?? Array.from(event.clipboardData?.items ?? []).find(item => item.kind === 'file' && item.type.startsWith('image/'))?.getAsFile();
  if (file) {
    event.preventDefault();
    const point = clipboardMenu?.matches(':popover-open') ? pastePoint : undefined;
    if (point) clipboardMenu.hidePopover();
    return importImage(file, point);
  }
  const point = clipboardMenu?.matches(':popover-open') ? pastePoint : undefined;
  if (pasteSelectedImage(point)) {
    event.preventDefault();
    if (point) clipboardMenu.hidePopover();
  }
});

workspace.addEventListener('contextmenu', event => {
  if (!clipboardMenu || textDraft || activeStroke || pan || imageResize ||
      event.target.closest?.('input, textarea, [contenteditable]')) return;
  event.preventDefault();
  const bounds = page.getBoundingClientRect();
  pastePoint = { x: viewLeft + event.clientX - bounds.left, y: viewTop + event.clientY - bounds.top };
  selectedImage = notebookImageAt(event.clientX, event.clientY) ?? selectedImage;
  updateImageSelection();
  menuCopy.disabled = !selectedImage;
  if (!clipboardMenu.matches(':popover-open')) clipboardMenu.showPopover();
  clipboardMenu.style.left = Math.max(8, Math.min(event.clientX, window.innerWidth - clipboardMenu.offsetWidth - 8)) + 'px';
  clipboardMenu.style.top = Math.max(8, Math.min(event.clientY, window.innerHeight - clipboardMenu.offsetHeight - 8)) + 'px';
  (menuCopy.disabled ? menuPaste : menuCopy).focus();
});
menuCopy?.addEventListener('click', () => {
  copySelectedImage();
  clipboardMenu.hidePopover();
});
menuPaste?.addEventListener('click', async () => {
  const point = pastePoint;
  const originalPage = strokes;
  clipboardMenu.hidePopover();
  try {
    const entries = await navigator.clipboard.read();
    const entry = entries.find(item => item.types.some(type => ['image/png', 'image/jpeg', 'image/webp'].includes(type)));
    if (entry) {
      const type = entry.types.find(type => ['image/png', 'image/jpeg', 'image/webp'].includes(type));
      const file = await entry.getType(type);
      if (strokes === originalPage && !workspace.closest?.('[hidden], [inert]')) await importImage(file, point);
      return;
    }
  } catch {
    // Clipboard read access can require a browser prompt. Native paste still works.
  }
  if (strokes === originalPage && !workspace.closest?.('[hidden], [inert]') && !pasteSelectedImage(point)) {
    importStatus.textContent = 'Press Ctrl+V to paste an image from the clipboard.';
  }
});
document.querySelector('#image-delete').addEventListener('click', deleteSelectedImage);

function notebookImageAt(clientX, clientY) {
  const bounds = page.getBoundingClientRect();
  const x = clientX - bounds.left + viewLeft;
  const y = clientY - bounds.top + viewTop;
  return placedImages.findLast(item =>
    x >= item.x && x <= item.x + item.width && y >= item.y && y <= item.y + item.height);
}

resizeHandle.addEventListener('pointerdown', event => {
  if (textDraft || event.button !== 0 || imageResize || !selectedImage) return;
  resizeHandle.setPointerCapture(event.pointerId);
  imageResize = {
    id: event.pointerId, startX: event.clientX, startY: event.clientY,
    before: itemSize(selectedImage), item: selectedImage,
  };
});

function itemSize({ width, height, textScale }) {
  return { width, height, textScale };
}

function resizeSnippet(event) {
  const { startX, startY, before, item } = imageResize;
  const { width, height } = before;
  const delta = ((event.clientX - startX) * width + (event.clientY - startY) * height) / (width ** 2 + height ** 2);
  resizeImage(item, before, 1 + delta);
}

function resizeImage(item, { width, height, textScale }, ratio) {
  let scale;
  if (item.text !== undefined) {
    const fontSize = textFontSize * (textScale ?? 1);
    scale = Math.min(96 / fontSize, Math.max(8 / fontSize, ratio));
    item.textScale = scale === 1 ? textScale : (textScale ?? 1) * scale;
  } else {
    const longest = Math.max(width, height);
    scale = Math.min(1200 / longest, Math.max(40 / longest, ratio));
  }
  item.width = width * scale;
  item.height = height * scale;
  redraw();
}

resizeHandle.addEventListener('keydown', event => {
  if (textDraft || !selectedImage || imageResize) return;
  const ratio = { ArrowRight: 1.1, ArrowDown: 1.1, ArrowLeft: 0.9, ArrowUp: 0.9 }[event.key];
  if (!ratio) return;
  event.preventDefault();
  event.stopPropagation();
  const item = selectedImage;
  const before = itemSize(item);
  resizeImage(item, before, ratio);
  recordImageChange(item, before, itemSize(item));
});

resizeHandle.addEventListener('pointermove', event => {
  if (event.pointerId === imageResize?.id) resizeSnippet(event);
});
resizeHandle.addEventListener('pointerup', event => {
  if (event.pointerId !== imageResize?.id) return;
  const { item, before } = imageResize;
  resizeSnippet(event);
  imageResize = undefined;
  recordImageChange(item, before, itemSize(item));
});
for (const name of ['pointercancel', 'lostpointercapture']) {
  resizeHandle.addEventListener(name, event => {
    if (event.pointerId !== imageResize?.id) return;
    Object.assign(imageResize.item, imageResize.before);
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
  if (textDraft || activeStroke || imageResize || pan?.image) return;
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
      if (textDraft && setting === 'tool') return;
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
  if (textDraft || activeStroke || pan || imageResize || event.button !== 0) return;
  if (tool === 'text') {
    const bounds = page.getBoundingClientRect();
    const hit = notebookImageAt(event.clientX, event.clientY);
    const item = hit?.text !== undefined ? hit : undefined;
    openTextEditor(item?.x ?? event.clientX - bounds.left + viewLeft,
      item?.y ?? event.clientY - bounds.top + viewTop, item);
    return;
  }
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
  if (textDraft || activeStroke || imageResize || pan?.image || !from.length) return;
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

// Hand-lettered paths for the teacher's recording cue: "Sketch y = 2x + 1".
const teacherLettering = [
  'M18 3 C7 -1 0 10 9 15 S23 25 12 30 Q6 32 2 28',
  'M27 2 L24 31 M38 15 L26 23 Q30 23 37 31',
  'M42 23 Q56 21 52 16 C44 12 36 32 47 31 Q52 31 55 27',
  'M65 7 Q55 40 67 28 M56 18 L70 16',
  'M84 16 C72 10 65 39 83 28',
  'M94 2 L88 30 Q103 4 101 23 Q98 35 107 28',
  'M124 16 Q117 41 132 21 M135 15 Q129 48 119 43 Q114 40 128 33',
  'M150 19 L167 18 M149 26 L166 25',
  'M183 11 C191 -1 206 9 194 19 L181 31 L200 30',
  'M206 17 Q212 22 218 31 M220 15 L204 32',
  'M236 22 L253 21 M246 12 L244 31',
  'M269 13 L278 5 L273 30',
];
let writingTeacherCue = false;

async function writeTeacherCue() {
  if (writingTeacherCue || activeStroke || pan || imageResize) return;
  writingTeacherCue = true;
  const originalPage = strokes;
  const scale = Math.min(1.5, width * 0.8 / 280);
  const left = viewLeft + width * 0.1;
  const top = viewTop + height * 0.35;
  const marks = [];
  try {
    for (const outline of teacherLettering.flatMap(letter => letter.split(/ (?=M)/))) {
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', outline);
      const length = path.getTotalLength();
      const mark = { color: penColor, width: penWidth, points: [],
        left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity };
      marks.push(mark);
      for (let offset = 0; ; offset += 2) {
        if (originalPage !== strokes || workspace.closest?.('[hidden], [inert]') || activeStroke) return;
        const location = path.getPointAtLength(Math.min(offset, length));
        const point = { x: left + location.x * scale, y: top + location.y * scale };
        const previous = mark.points.at(-1);
        addPoint(mark, point);
        applyPen(mark);
        drawPoint(point, previous);
        if (offset >= length) break;
        if (offset % 6 === 0) await new Promise(requestAnimationFrame);
      }
    }
    strokes.push(...marks);
    recordEdit({ undo: () => strokes.splice(-marks.length), redo: () => strokes.push(...marks) });
    page.dispatchEvent(new Event('notebook-edit'));
  } finally {
    writingTeacherCue = false;
    redraw();
  }
}

document.addEventListener('keydown', event => {
  if (textDraft || workspace.closest?.('[hidden], [inert]') || event.defaultPrevented || event.isComposing || event.altKey || event.metaKey ||
      event.target?.closest?.('input, textarea, select, [contenteditable]')) return;
  const key = event.key.toLowerCase();
  if (key === 't' && demoProfile.id === 'teacher' && !event.ctrlKey && !event.shiftKey) {
    event.preventDefault();
    if (!event.repeat) void writeTeacherCue();
    return;
  }
  if (event.ctrlKey && !event.shiftKey) {
    if (key === 'c' && !document.getSelection?.()?.toString() && copySelectedImage()) {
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
  if (textDraft || event.ctrlKey || event.metaKey) return;
  event.preventDefault();
  const mode = event.deltaMode;
  const horizontal = event.shiftKey && !event.deltaX;
  const x = horizontal ? event.deltaY : event.deltaX;
  const y = horizontal ? 0 : event.deltaY;
  panBy(x * (mode === 2 ? width : mode === 1 ? 16 : 1),
    y * (mode === 2 ? height : mode === 1 ? 16 : 1));
}, { passive: false });

workspace.addEventListener('keydown', event => {
  if (event.target && event.target !== workspace) return;
  if (event.key === 'Enter' && tool === 'text') {
    event.preventDefault();
    openTextEditor(viewLeft + width / 4, viewTop + height / 4);
    return;
  }
  const direction = {
    ArrowLeft: [-48, 0], ArrowRight: [48, 0],
    ArrowUp: [0, -48], ArrowDown: [0, 48],
  }[event.key];
  if (!direction || event.altKey || event.ctrlKey || event.metaKey) return;
  event.preventDefault();
  panBy(...direction);
});

const shelf = document.querySelector('#notebook-shelf');
const editor = document.querySelector('#notebook-editor');
const bookList = document.querySelector('#book-list');
const pageRail = document.querySelector('#page-rail');
const pageList = document.querySelector('#page-list');
const pagesToggle = document.querySelector('#pages-toggle');
const pageCount = document.querySelector('#page-count');
const previousPage = document.querySelector('#page-previous');
const nextPage = document.querySelector('#page-next');
const booksStatus = document.querySelector('#books-status');
const booksKey = 'notebook.books.v1.' + demoProfile.id;
const starterId = 'starter';
const secondBookId = 'notebook-two';
const coverColors = ['#315e79', '#536684', '#67547b', '#346857'];
let books;
let savedBooks;
let openBook;
let navigating = false;
let panSave;
let thumbnailFrame;
let starterStorageKey;
let shelfEdit = Promise.resolve();

function currentPageId() {
  return openBook?.lastPage;
}

function newPageId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)),
    byte => byte.toString(16).padStart(2, '0')).join('');
}

function pageKey(id) {
  return (id === starterId && starterStorageKey) || booksKey + '.page.' + id;
}

function loadBooks() {
  savedBooks = localStorage.getItem(booksKey);
  const first = pageKey(starterId);
  const legacy = localStorage.getItem(legacyPageKey);
  if (legacy !== null && localStorage.getItem(first) === null) {
    try {
      localStorage.setItem(first, legacy);
    } catch (error) {
      if (error.name !== 'QuotaExceededError') throw error;
      starterStorageKey = legacyPageKey;
    }
  }
  const shelfBooks = savedBooks === null
    ? [{ id: starterId, title: 'My notebook', color: coverColors[0],
      lastPage: starterId, pages: [{ id: starterId }] }]
    : JSON.parse(savedBooks);
  if (!shelfBooks.some(book => book.id === secondBookId)) {
    shelfBooks.splice(1, 0, { id: secondBookId, title: 'Notebook 2', color: coverColors[1],
      lastPage: secondBookId, pages: [{ id: secondBookId }] });
  }
  return shelfBooks;
}

async function saveBooks(next) {
  const data = JSON.stringify(next);
  const write = () => {
    if (localStorage.getItem(booksKey) !== savedBooks) throw new Error('Notebook shelf changed in another tab. Reload to see your books.');
    if (savedBooks !== data) localStorage.setItem(booksKey, data);
    savedBooks = data;
    books = next;
  };
  try {
    if (navigator.locks) await navigator.locks.request(booksKey, write);
    else write();
    booksStatus.textContent = '';
    return true;
  } catch (error) {
    booksStatus.textContent = error.name === 'QuotaExceededError' ? 'There is no space to save the notebook shelf.' : error.message;
    return false;
  }
}

function control(label, action) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  button.addEventListener('click', action);
  return button;
}

function renderShelf() {
  bookList.replaceChildren(...books.map(book => {
    const tile = document.createElement('article');
    tile.className = 'book-cover';
    tile.style.backgroundColor = book.color;
    const title = document.createElement('input');
    title.value = book.title;
    title.maxLength = 60;
    title.setAttribute('aria-label', 'Notebook title');
    title.addEventListener('change', () => {
      const requested = title.value.trim();
      shelfEdit = shelfEdit.then(async () => {
        const stored = books.find(entry => entry.id === book.id);
        if (requested && requested !== stored.title) {
          await saveBooks(books.map(entry => entry.id === book.id ? { ...entry, title: requested } : entry));
        }
        title.value = books.find(entry => entry.id === book.id).title;
        button.setAttribute('aria-label', 'Open ' + title.value);
      });
    });
    const button = control('Open', async () => {
      await shelfEdit;
      return visitPage(books.find(entry => entry.id === book.id));
    });
    button.setAttribute('aria-label', 'Open ' + book.title);
    tile.append(title, button);
    return tile;
  }));
}

async function leavePage() {
  if (!openBook) return true;
  if (textDraft || activeStroke || pan || imageResize || pendingImages || addImageButton.disabled) {
    booksStatus.textContent = 'Finish the current edit before turning the page.';
    return false;
  }
  clearTimeout(panSave);
  if (await savePage()) {
    page.dispatchEvent(new Event('notebook-leaving'));
    return true;
  }
  booksStatus.textContent = saveStatus.textContent || 'The current page could not be saved.';
  return false;
}

async function navigate(action) {
  if (navigating || !books) return;
  navigating = true;
  workspace.inert = true;
  try {
    await shelfEdit;
    await action();
  } finally {
    workspace.inert = false;
    navigating = false;
  }
}

function visitPage(book, id = book.lastPage, append = false) {
  return navigate(async () => {
    if (!(await leavePage())) return;
    const next = { ...book, lastPage: id, pages: append ? [...book.pages, { id }] : book.pages };
    const existing = books.find(entry => entry.id === book.id);
    if (!existing || append || existing.lastPage !== id) {
      const updated = existing ? books.map(entry => entry.id === book.id ? next : entry) : [...books, next];
      if (!(await saveBooks(updated))) return;
    }
    if (openBook?.id !== next.id) togglePages(false);
    openBook = next;
    openSavedPage(pageKey(id));
    shelf.hidden = true;
    editor.hidden = false;
    document.querySelector('[data-tool="pen"]').click();
    resize();
    renderPages();
  });
}

function togglePages(open = pageRail.hidden) {
  pageRail.hidden = !open;
  for (const button of [pageCount, pagesToggle]) button.setAttribute('aria-expanded', String(open));
  if (open && openBook) renderPages();
}

function pageThumbnail(canvas, id) {
  const key = pageKey(id);
  const draw = (marks, images, left, top) => {
    const scale = Math.min(canvas.width / Math.max(1, width), canvas.height / Math.max(1, height));
    const context = canvas.getContext('2d');
    context.setTransform(scale, 0, 0, scale, 0, 0);
    context.clearRect(0, 0, canvas.width / scale, canvas.height / scale);
    paintNotebook(context, left, top, canvas.width / scale, canvas.height / scale, true, marks, images);
  };
  if (key === storageKey) {
    draw(strokes, placedImages, viewLeft, viewTop);
    return;
  }
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (!saved || saved.version !== 2) return;
    const marks = saved.strokes.map(stroke => {
      const mark = { ...stroke, points: [], left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity };
      stroke.points.forEach(point => addPoint(mark, point));
      return mark;
    });
    const repaint = () => draw(marks, images, saved.viewLeft ?? 0, saved.viewTop ?? 0);
    const images = (saved.images ?? []).map(item => restorePlacedItem(item, repaint));
    repaint();
  } catch {
    // A damaged preview should not disable page navigation.
  }
}

function renderPages() {
  const index = openBook.pages.findIndex(entry => entry.id === openBook.lastPage);
  pageCount.textContent = (index + 1) + ' / ' + openBook.pages.length;
  pageCount.setAttribute('aria-label', 'Page ' + (index + 1) + ' of ' + openBook.pages.length + ', show pages');
  nextPage.textContent = index === openBook.pages.length - 1 ? '+ Page' : '›';
  nextPage.setAttribute('aria-label', index === openBook.pages.length - 1 ? 'Add page' : 'Next page');
  previousPage.disabled = index === 0;
  if (pageRail.hidden) return;
  const scroll = pageRail.scrollTop;
  pageList.replaceChildren(...openBook.pages.map((entry, position) => {
    const item = document.createElement('li');
    const button = control(String(position + 1), () => visitPage(openBook, entry.id));
    button.setAttribute('aria-label', 'Page ' + (position + 1));
    if (position === index) button.setAttribute('aria-current', 'page');
    const thumbnail = document.createElement('canvas');
    thumbnail.width = 192;
    thumbnail.height = 128;
    thumbnail.setAttribute('aria-hidden', 'true');
    button.prepend(thumbnail);
    item.append(button);
    pageThumbnail(thumbnail, entry.id);
    return item;
  }));
  pageRail.scrollTop = scroll;
}

function turnPage(step) {
  const index = openBook.pages.findIndex(entry => entry.id === openBook.lastPage) + step;
  if (index < 0) return;
  const next = openBook.pages[index];
  return next ? visitPage(openBook, next.id) : visitPage(openBook, newPageId(), true);
}

function hasSavedSnippet(key) {
  return books?.some(book => book.pages.some(entry => {
    const savedKey = pageKey(entry.id);
    if (savedKey === storageKey) return false;
    try {
      const saved = JSON.parse(localStorage.getItem(savedKey));
      return saved?.deletedSnippetKeys?.includes(key) || saved?.images?.some(item => item.key === key);
    } catch {
      return false;
    }
  }));
}

if (editor) {
  document.querySelector('#new-book').addEventListener('click', () => {
    if (!books) return;
    const id = newPageId();
    return visitPage({ id, title: 'New notebook', color: coverColors[books.length % coverColors.length],
      lastPage: id, pages: [{ id }] });
  });
  document.querySelector('#back-to-books').addEventListener('click', () => navigate(async () => {
    if (!(await leavePage())) return;
    editor.hidden = true;
    openBook = undefined;
    shelf.hidden = false;
    renderShelf();
    bookList.querySelector('button')?.focus();
  }));
  pagesToggle.addEventListener('click', () => togglePages());
  pageCount.addEventListener('click', () => togglePages());
  previousPage.addEventListener('click', () => turnPage(-1));
  nextPage.addEventListener('click', () => turnPage(1));
  page.addEventListener('notebook-pan', () => {
    clearTimeout(panSave);
    panSave = setTimeout(savePage, 250);
  });
  page.addEventListener('notebook-change', () => {
    if (pageRail.hidden || thumbnailFrame) return;
    thumbnailFrame = requestAnimationFrame(() => {
      thumbnailFrame = undefined;
      if (pageRail.hidden || !openBook) return;
      const thumbnail = pageList.querySelector('[aria-current="page"] canvas');
      if (thumbnail) pageThumbnail(thumbnail, openBook.lastPage);
    });
  });
  function flushVisiblePage() {
    if (openBook && !activeStroke && !pan && !imageResize) void savePage();
  }
  window.addEventListener('pagehide', flushVisiblePage);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) flushVisiblePage();
  });

  try {
    books = loadBooks();
    renderShelf();
    void visitPage(books[0]);
  } catch {
    booksStatus.textContent = 'Could not open the notebook shelf. Check browser storage and reload.';
    openSavedPage(legacyPageKey);
    resize();
  }
}
