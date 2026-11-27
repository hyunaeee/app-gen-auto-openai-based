(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const stores = JSON.parse(byId('bookshop-catalog').textContent);
  const art = JSON.parse(byId('bookshop-art').textContent);
  const shelfKey = 'dongne-bookshop:shelf:pro-assets:v1';
  const books = stores.flatMap(store => store.books.map(book => ({...book, store})));
  const saved = new Set();
  let selected = stores[0];
  let screen = 'home';

  function element(tag, name, text) {
    const node = document.createElement(tag);
    if (name) node.className = name;
    if (text) node.textContent = text;
    return node;
  }
  function picture(key, assetId, className, alt) {
    const image = element('img', className);
    image.alt = alt;
    image.src = art[key];
    image.dataset.moAsset = assetId;
    return image;
  }
  function readShelf() {
    try {
      const stored = books.filter(book => localStorage.getItem(shelfKey + '/' + book.id) === 'saved');
      if (localStorage.getItem(shelfKey) === 'saved') {
        // Older copies could only save the featured book.
        localStorage.setItem(shelfKey + '/alley', 'saved');
        localStorage.removeItem(shelfKey);
        stored.push(books.find(book => book.id === 'alley'));
      }
      saved.clear();
      for (const book of stored) saved.add(book.id);
    } catch { /* Storage may be unavailable in a private browsing window. */ }
  }
  function renderStores() {
    byId('store-list').replaceChildren(...stores.map((store,index) => {
      const item = element('li', index === 0 ? 'featured' : '');
      const link = element('button', 'store-link');
      link.type = 'button';
      link.dataset.openStore = store.id;
      link.setAttribute('aria-label', store.name + ' 신간 보기');
      if (index === 0) link.id = 'open-new';
      const copy = element('span');
      copy.append(element('strong','',store.name), element('small','',store.neighborhood + ' · ' + store.specialty));
      const arrow = element('span', 'arrow', '→');
      arrow.setAttribute('aria-hidden','true');
      link.append(picture(store.id,store.id === 'corner' ? 'bookshop-front' : 'storefront-' + store.id,'photo',store.alt), copy, arrow);
      item.append(link);
      return item;
    }));
  }
  function bookRow(book, onShelf) {
    const row = element('li','book-row');
    row.dataset.bookId = book.id;
    const meta = element('div','book-copy');
    const heading = element('h3','',book.title);
    heading.tabIndex = -1;
    heading.dataset.bookTitle = '';
    const action = element('button','shelf-action');
    action.type = 'button';
    if (onShelf) {
      action.dataset.removeBook = book.id;
      action.textContent = '책장에서 빼기';
      action.setAttribute('aria-label',book.title + ' 책장에서 빼기');
    } else {
      action.dataset.saveBook = book.id;
      action.disabled = saved.has(book.id);
      action.setAttribute('aria-pressed',String(action.disabled));
      action.textContent = action.disabled ? '✓ 책장에 담았어요' : '+ 내 책장에 담기';
      action.setAttribute('aria-label',book.title + (action.disabled ? ' 책장에 담았어요' : ' 내 책장에 담기'));
    }
    const source = onShelf ? book.store.name + ' · ' + book.genre : book.genre;
    meta.append(element('p','category',source),heading,element('p','byline',book.author + ' 지음 · ' + book.publisher),action);
    row.append(picture(book.id,book.id === 'alley' ? 'essay-cover' : 'cover-' + book.id,'cover',''),meta);
    return row;
  }
  function renderBooks() {
    byId('new-title').textContent = selected.name;
    byId('store-intro').textContent = selected.neighborhood + ' · ' + selected.specialty;
    byId('new-count').textContent = selected.books.length + '권';
    byId('new-list').replaceChildren(...selected.books.map(book => bookRow(book,false)));
  }
  function renderShelf() {
    const chosen = books.filter(book => saved.has(book.id));
    byId('shelf-list').replaceChildren(...chosen.map(book => bookRow(book,true)));
    byId('shelf-list').hidden = !chosen.length;
    byId('shelf-empty').hidden = Boolean(chosen.length);
    byId('shelf-caption').hidden = !chosen.length;
    byId('shelf-caption').textContent = '담아 둔 책 ' + chosen.length + '권';
    byId('shelf-count').hidden = !chosen.length;
    byId('shelf-count').textContent = String(chosen.length);
  }
  function show(name) {
    screen = name;
    for (const route of ['home','new','shelf']) byId(route + '-screen').hidden = route !== name;
    const tab = name === 'shelf' ? 'shelf' : 'home';
    for (const id of ['home','shelf']) {
      const button = byId('tab-' + id);
      if (id === tab) button.setAttribute('aria-current','page');
      else button.removeAttribute('aria-current');
    }
    const heading = byId(name + '-title');
    document.title = heading.textContent + ' · 동네책방';
    window.scrollTo(0,0);
    heading.focus({preventScroll:true});
  }
  function changeBook(id, add) {
    const book = books.find(row => row.id === id);
    if (!book || saved.has(id) === add) return;
    if (add) saved.add(id); else saved.delete(id);
    try {
      if (add) localStorage.setItem(shelfKey + '/' + id, 'saved');
      else localStorage.removeItem(shelfKey + '/' + id);
    } catch { /* Retain this window's selection if writing is blocked. */ }
    if (add) {
      const row = byId('new-list').querySelector('[data-book-id="' + id + '"]');
      const updated = bookRow(book,false);
      row.replaceWith(updated);
      updated.querySelector('[data-book-title]').focus({preventScroll:true});
    }
    const oldRows = [...byId('shelf-list').children];
    const oldIndex = oldRows.findIndex(row => row.dataset.bookId === id);
    renderShelf();
    if (!add && screen === 'shelf') {
      const remaining = byId('shelf-list').querySelectorAll('[data-remove-book]');
      (remaining[Math.min(oldIndex,remaining.length-1)] || byId('empty-title')).focus({preventScroll:true});
    }
    byId('announcement').textContent = '《' + book.title + '》 ' + (add ? '책장에 담았어요.' : '책장에서 뺐어요.');
  }
  document.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.openStore) {
      selected = stores.find(store => store.id === button.dataset.openStore);
      renderBooks();
      show('new');
    } else if (button.dataset.saveBook) changeBook(button.dataset.saveBook, true);
    else if (button.dataset.removeBook) changeBook(button.dataset.removeBook, false);
    else if (button.id === 'tab-shelf') show('shelf');
    else if (['back-home','tab-home','browse-new'].includes(button.id)) show('home');
  });
  window.addEventListener('storage', event => {
    if (event.key && event.key !== shelfKey && !event.key.startsWith(shelfKey + '/')) return;
    readShelf();
    renderBooks();
    renderShelf();
  });
  readShelf();
  byId('shelf-empty').querySelector('img').src = art.empty;
  renderStores();
  renderBooks();
  renderShelf();
})();
