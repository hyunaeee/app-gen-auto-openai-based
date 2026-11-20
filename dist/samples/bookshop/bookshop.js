(() => {
  'use strict';

  const key = 'mo.samples.bookshop.shelf.v1';
  const screens = Array.from(document.querySelectorAll('[data-screen]'));
  const nav = document.querySelector('.nav-links');
  const saveButton = document.querySelector('[data-action="save"]');
  const viewShelf = document.querySelector('[data-action="shelf"]');
  const feedback = document.getElementById('feedback');
  let current = null;
  let saved = false;

  function readShelf() {
    try { saved = localStorage.getItem(key) === 'saved'; }
    catch { /* Keep this window's shelf available if the browser blocks storage. */ }
  }
  function writeShelf(value) {
    saved = value;
    try {
      if (value) localStorage.setItem(key, 'saved');
      else localStorage.removeItem(key);
    } catch { /* Navigation still preserves the in-memory selection. */ }
  }
  function renderShelf() {
    saveButton.hidden = saved;
    viewShelf.hidden = !saved;
    for (const state of document.querySelectorAll('[data-shelf]')) {
      state.hidden = (state.dataset.shelf === 'saved') !== saved;
    }
  }
  function showRoute() {
    if (location.hash === '#content') {
      document.getElementById('content').focus();
      return;
    }
    const screen = screens.find(item => '#' + item.dataset.screen === location.hash) || screens[0];
    const route = screen.dataset.screen;
    for (const item of screens) item.hidden = item !== screen;
    for (const link of nav.querySelectorAll('a')) {
      if (link.hash === '#' + route) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    const heading = screen.querySelector('h1');
    document.title = heading.textContent + ' · 동네책방';
    if (current && current !== route) {
      heading.focus({preventScroll: true});
      window.scrollTo(0, 0);
    }
    current = route;
    renderShelf();
  }

  saveButton.addEventListener('click', () => {
    writeShelf(true);
    renderShelf();
    feedback.textContent = '골목을 걷는 문장들을 내 책장에 담았습니다.';
    location.hash = 'shelf';
  });
  document.querySelector('[data-action="remove"]').addEventListener('click', () => {
    writeShelf(false);
    renderShelf();
    feedback.textContent = '책장에서 뺐습니다.';
    document.querySelector('[data-action="browse"]').focus({preventScroll: true});
  });
  window.addEventListener('storage', event => {
    if (event.key !== key && event.key !== null) return;
    readShelf();
    renderShelf();
  });
  window.addEventListener('hashchange', showRoute);
  readShelf();
  showRoute();
})();
