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
  if (savedBooks !== null) return JSON.parse(savedBooks);
  return [{ id: starterId, title: 'My notebook', color: coverColors[0],
    lastPage: starterId, pages: [{ id: starterId }] }];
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
  if (activeStroke || pan || imageResize || pendingImages || addImageButton.disabled) {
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
    const images = (saved.images ?? []).map(item => ({ ...item, image: new Image() }));
    const repaint = () => draw(marks, images, saved.viewLeft ?? 0, saved.viewTop ?? 0);
    for (const item of images) {
      item.image.addEventListener('load', repaint, { once: true });
      item.image.src = item.source;
    }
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
    if (entry.divider) {
      const heading = document.createElement('p');
      heading.className = 'page-divider';
      heading.textContent = entry.divider;
      item.append(heading);
    }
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

document.querySelector('#new-book').addEventListener('click', () => {
  if (!books) return;
  const id = newPageId();
  return visitPage({ id, title: 'New notebook', color: coverColors[books.length % coverColors.length],
    lastPage: id, pages: [{ id }] });
});
const dividerForm = document.querySelector('#divider-form');
dividerForm.addEventListener('submit', event => {
  event.preventDefault();
  const input = dividerForm.elements.namedItem('divider');
  const divider = input.value.trim();
  if (!divider) return;
  return navigate(async () => {
    const next = { ...openBook, pages: openBook.pages.map(entry =>
      entry.id === openBook.lastPage ? { ...entry, divider } : entry) };
    if (!(await saveBooks(books.map(book => book.id === next.id ? next : book)))) return;
    openBook = next;
    input.value = '';
    renderPages();
  });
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
}
