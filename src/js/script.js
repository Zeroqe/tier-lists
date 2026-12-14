import { FRIENDS, TIER_ORDER } from './config.js';
import { fetchSheetItems } from './sheets.js';

const appEl = document.getElementById('app');
const breadcrumbsEl = document.getElementById('breadcrumbs');
const modalEl = document.getElementById('reviewModal');
const modalContentEl = document.getElementById('modalContent');

const SIZE_KEY = 'tier_card_size';
let currentItems = [];
let currentSize = localStorage.getItem(SIZE_KEY) || 'lg';
let selectedGenre = 'ALL';
let sortMode = 'custom'; // 'custom' | 'alpha'
let activeFriend = null;
let activeCategory = null;

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getLayoutStorageKey(friendId, categoryId) {
  return `tier_layout_${friendId}_${categoryId}`;
}

function loadSavedLayout(friendId, categoryId) {
  try {
    const raw = localStorage.getItem(getLayoutStorageKey(friendId, categoryId));
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveCurrentLayout(friendId, categoryId) {
  const board = document.getElementById('tierBoard');
  if (!board) return;

  const layout = {};
  board.querySelectorAll('.tier-row').forEach((row) => {
    const tier = row.dataset.tier;
    row.querySelectorAll('.tier-item').forEach((el, idx) => {
      const title = el.dataset.title;
      if (title) {
        layout[title] = { tier, order: idx + 1 };
      }
    });
  });

  localStorage.setItem(getLayoutStorageKey(friendId, categoryId), JSON.stringify(layout));
}

/* Если обложка горизонтальная/квадратная — оставляем единый размер карточки, но включаем contain + блюр-фон */
window.handleImgLoad = function (img) {
  if (!img.naturalWidth || !img.naturalHeight) return;
  const ratio = img.naturalWidth / img.naturalHeight;

  if (ratio <= 1.1) return;

  const modalBox = img.closest('.modal__poster-box');
  if (modalBox) {
    modalBox.classList.add('modal__poster-box--contain');
    modalBox.style.setProperty('--bg-img', `url("${img.currentSrc || img.src}")`);
    return;
  }

  const btn = img.closest('.tier-item');
  if (btn) {
    btn.classList.add('tier-item--contain');
    btn.style.setProperty('--bg-img', `url("${img.currentSrc || img.src}")`);
  }
};

/* Авто-фолбэк для обложек: вертикальный постер -> горизонтальный header.jpg -> текст */
window.handleImgError = function (img) {
  const step = Number(img.dataset.step || 0);

  if (step === 0 && img.src.includes('/library_600x900.jpg')) {
    img.dataset.step = '1';
    img.src = img.src.replace('/library_600x900.jpg', '/header.jpg');
    return;
  }

  const modalBox = img.closest('.modal__poster-box');
  if (modalBox) {
    modalBox.remove();
    return;
  }

  const fallback = document.createElement('span');
  fallback.className = 'tier-item__fallback';
  fallback.textContent = img.alt || '';
  img.replaceWith(fallback);
};

function parseRoute() {
  const hash = window.location.hash.replace(/^#\/?/, '');
  const [friendId, categoryId] = hash.split('/').filter(Boolean);
  return { friendId, categoryId };
}

function renderBreadcrumbs(friend, category) {
  const parts = [`<a href="#/">Профили</a>`];

  if (friend) {
    parts.push(`<span class="sep">/</span>`);
    if (category) {
      parts.push(`<a href="#/${friend.id}">${escapeHtml(friend.name)}</a>`);
      parts.push(`<span class="sep">/</span>`);
      parts.push(`<span class="current">${escapeHtml(category.title)}</span>`);
    } else {
      parts.push(`<span class="current">${escapeHtml(friend.name)}</span>`);
    }
  }

  breadcrumbsEl.innerHTML = parts.join('');
}

/* 1. Главный экран — выбор профиля */
function renderFriendsView() {
  renderBreadcrumbs(null, null);

  const cardsHtml = FRIENDS.map((friend, index) => {
    const num = String(index + 1).padStart(2, '0');
    return `
      <a href="#/${friend.id}" class="hud-card">
        <div>
          <div class="hud-card__top">
            <span class="hud-card__num">#${num}</span>
          </div>
          <h2 class="hud-card__title">${escapeHtml(friend.name)}</h2>
        </div>
        <div class="hud-card__footer">
          <span>КАТЕГОРИЙ: ${friend.categories.length}</span>
          <span class="hud-card__arrow">ОТКРЫТЬ →</span>
        </div>
      </a>
    `;
  }).join('');

  appEl.innerHTML = `
    <div class="section-head">
      <div class="section-head__left">
        <h1 class="section-head__title">Выбор профиля</h1>
        <span class="section-head__tag">// SELECT PROFILE (${FRIENDS.length})</span>
      </div>
    </div>
    <div class="hud-grid">${cardsHtml}</div>
  `;
}

/* 2. Экран категорий (Игры, Фильмы и т.д.) */
function renderCategoriesView(friend) {
  renderBreadcrumbs(friend, null);

  const cardsHtml = friend.categories.map((cat, index) => {
    const num = String(index + 1).padStart(2, '0');
    return `
      <a href="#/${friend.id}/${cat.id}" class="hud-card hud-card--cyan">
        <div>
          <div class="hud-card__top">
            <span class="hud-card__num hud-card__num--cyan">#${num}</span>
          </div>
          <h2 class="hud-card__title">${escapeHtml(cat.title)}</h2>
        </div>
        <div class="hud-card__footer">
          <span>TIER LIST</span>
          <span class="hud-card__arrow">СМОТРЕТЬ →</span>
        </div>
      </a>
    `;
  }).join('');

  appEl.innerHTML = `
    <div class="section-head">
      <div class="section-head__left">
        <h1 class="section-head__title">${escapeHtml(friend.name)}</h1>
        <span class="section-head__tag section-head__tag--cyan">// ВЫБЕРИ КАТЕГОРИЮ</span>
      </div>
      <a href="#/" class="btn-hud">← К профилям</a>
    </div>
    <div class="hud-grid">${cardsHtml}</div>
  `;
}

/* Подготовка элементов с учётом сохранённого drag-n-drop порядка, фильтров и сортировки */
function getProcessedItems() {
  const savedLayout =
    activeFriend && activeCategory
      ? loadSavedLayout(activeFriend.id, activeCategory.id)
      : null;

  const enriched = currentItems.map((item, idx) => {
    const saved = savedLayout?.[item.title];
    const sheetOrder =
      item.order !== undefined && item.order !== '' && !Number.isNaN(Number(item.order))
        ? Number(item.order)
        : Infinity;

    return {
      ...item,
      _idx: idx,
      _effectiveTier: saved?.tier || item.tier || 'D',
      _effectiveOrder: saved?.order ?? sheetOrder
    };
  });

  const filtered =
    selectedGenre === 'ALL'
      ? enriched
      : enriched.filter((item) => Array.isArray(item.genres) && item.genres.includes(selectedGenre));

  filtered.sort((a, b) => {
    if (sortMode === 'alpha') {
      return a.title.localeCompare(b.title, 'ru');
    }
    if (a._effectiveOrder !== b._effectiveOrder) {
      return a._effectiveOrder - b._effectiveOrder;
    }
    return a._idx - b._idx;
  });

  return filtered;
}

/* Рендер самой доски тиров */
function renderBoard() {
  const board = document.getElementById('tierBoard');
  if (!board) return;

  const processed = getProcessedItems();
  const canDrag = selectedGenre === 'ALL' && sortMode === 'custom';

  const grouped = Object.fromEntries(TIER_ORDER.map((t) => [t, []]));
  processed.forEach((item) => {
    const bucket = grouped[item._effectiveTier] ? item._effectiveTier : 'D';
    grouped[bucket].push(item);
  });

  board.innerHTML = TIER_ORDER.map((tier) => {
    const list = grouped[tier];
    const itemsHtml = list.length
      ? list
          .map(
            (item) => `
            <button
              type="button"
              class="tier-item"
              data-item-idx="${item._idx}"
              data-title="${escapeHtml(item.title)}"
              draggable="${canDrag ? 'true' : 'false'}"
              title="${escapeHtml(item.title)}"
            >
              ${
                item.image
                  ? `<img class="tier-item__img" src="${escapeHtml(item.image)}" alt="${escapeHtml(item.title)}" referrerpolicy="no-referrer" onload="handleImgLoad(this)" onerror="handleImgError(this)" loading="lazy" />`
                  : `<span class="tier-item__fallback">${escapeHtml(item.title)}</span>`
              }
              <span class="tier-item__hint">${escapeHtml(item.title)}</span>
            </button>
          `
          )
          .join('')
      : `<span class="tier-row__empty">Пусто</span>`;

    return `
      <section class="tier-row" data-tier="${tier}">
        <div class="tier-row__label">
          <span>${tier}</span>
          <span class="tier-row__count">${list.length}</span>
        </div>
        <div class="tier-row__items">${itemsHtml}</div>
      </section>
    `;
  }).join('');

  board.querySelectorAll('.tier-item__img').forEach((img) => {
    if (img.complete && img.naturalWidth) window.handleImgLoad(img);
  });

  const dragHintEl = document.getElementById('dragHint');
  if (dragHintEl) {
    dragHintEl.textContent = canDrag
      ? 'Перетаскивай карточки мышкой внутри тира или между тирами, затем нажми «📋 В таблицу».'
      : 'Перетаскивание отключено при активном фильтре жанра или алфавитной сортировке.';
  }
}

/* Подключение Drag-and-Drop на доске */
function initBoardDragAndDrop() {
  const board = document.getElementById('tierBoard');
  if (!board) return;

  let draggedEl = null;

  board.addEventListener('dragstart', (e) => {
    const item = e.target.closest('.tier-item');
    if (!item || item.getAttribute('draggable') !== 'true') return;
    draggedEl = item;
    item.classList.add('is-dragging');
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', item.dataset.title || '');
  });

  board.addEventListener('dragover', (e) => {
    if (!draggedEl) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';

    const rowItems = e.target.closest('.tier-row__items');
    if (!rowItems) return;

    const emptyLabel = rowItems.querySelector('.tier-row__empty');
    if (emptyLabel) emptyLabel.remove();

    const targetItem = e.target.closest('.tier-item');
    if (targetItem && targetItem !== draggedEl) {
      const rect = targetItem.getBoundingClientRect();
      const isAfter = e.clientX > rect.left + rect.width / 2;
      if (isAfter) {
        rowItems.insertBefore(draggedEl, targetItem.nextSibling);
      } else {
        rowItems.insertBefore(draggedEl, targetItem);
      }
    } else if (!targetItem && rowItems !== draggedEl.parentElement) {
      rowItems.appendChild(draggedEl);
    }
  });

  board.addEventListener('dragend', () => {
    if (!draggedEl) return;
    draggedEl.classList.remove('is-dragging');
    draggedEl = null;

    board.querySelectorAll('.tier-row').forEach((row) => {
      const container = row.querySelector('.tier-row__items');
      const count = container.querySelectorAll('.tier-item').length;
      const countEl = row.querySelector('.tier-row__count');
      if (countEl) countEl.textContent = String(count);

      if (count === 0 && !container.querySelector('.tier-row__empty')) {
        const empty = document.createElement('span');
        empty.className = 'tier-row__empty';
        empty.textContent = 'Пусто';
        container.appendChild(empty);
      }
    });

    if (activeFriend && activeCategory) {
      saveCurrentLayout(activeFriend.id, activeCategory.id);
    }
  });
}

/* Копирование порядка (и изменённых тиров) для вставки в Google Таблицу */
async function copyOrderForSheet(btn) {
  const board = document.getElementById('tierBoard');
  if (!board) return;

  const currentPositions = new Map();
  board.querySelectorAll('.tier-row').forEach((row) => {
    const tier = row.dataset.tier;
    row.querySelectorAll('.tier-item').forEach((el, idx) => {
      const itemIdx = Number(el.dataset.itemIdx);
      currentPositions.set(itemIdx, { tier, order: idx + 1 });
    });
  });

  const orderColumnLines = [];
  const changedTiers = [];

  currentItems.forEach((item, idx) => {
    const pos = currentPositions.get(idx);
    if (pos) {
      orderColumnLines.push(String(pos.order));
      if (pos.tier !== item.tier) {
        changedTiers.push(`${item.title}: ${item.tier} → ${pos.tier}`);
      }
    } else {
      orderColumnLines.push(item.order !== undefined && item.order !== '' ? String(item.order) : '');
    }
  });

  const clipboardText = orderColumnLines.join('\n');

  try {
    await navigator.clipboard.writeText(clipboardText);
    const originalText = btn.textContent;
    btn.textContent = '✓ Скопировано! Вставь в H2';
    setTimeout(() => {
      btn.textContent = originalText;
    }, 3000);

    if (changedTiers.length) {
      alert(
        `Порядок скопирован в буфер! Открой Google Таблицу, выдели ячейку H2 и нажми Ctrl+V.\n\nТакже ты перетащил в другой тир:\n• ${changedTiers.join('\n• ')}\nНе забудь поменять им букву тира в столбце A.`
      );
    }
  } catch {
    prompt('Скопируй столбец чисел и вставь в ячейку H2 в Google Таблице:', clipboardText);
  }
}

/* 3. Экран тир-листа */
async function renderTierlistView(friend, category, forceRefresh = false) {
  activeFriend = friend;
  activeCategory = category;
  selectedGenre = 'ALL';
  sortMode = 'custom';

  renderBreadcrumbs(friend, category);

  appEl.innerHTML = `
    <div class="section-head">
      <div class="section-head__left">
        <h1 class="section-head__title">${escapeHtml(friend.name)} — ${escapeHtml(category.title)}</h1>
        <span class="section-head__tag">// TIER RANKING</span>
      </div>
      <div class="section-head__actions">
        <a href="#/${friend.id}" class="btn-hud">← К категориям</a>
      </div>
    </div>
    <div class="state-box">Загрузка данных из Google Таблицы...</div>
  `;

  try {
    currentItems = await fetchSheetItems(friend.sheetId, category.sheetName, forceRefresh);

    const allGenres = [
      ...new Set(currentItems.flatMap((item) => (Array.isArray(item.genres) ? item.genres : [])))
    ].sort((a, b) => a.localeCompare(b, 'ru'));

    const genreChipsHtml = [
      `<button type="button" class="genre-chip is-active" data-genre="ALL">Все (${currentItems.length})</button>`,
      ...allGenres.map(
        (genre) =>
          `<button type="button" class="genre-chip" data-genre="${escapeHtml(genre)}">${escapeHtml(genre)}</button>`
      )
    ].join('');

    const sizeButtons = [
      { id: 'md', label: 'M' },
      { id: 'lg', label: 'L' },
      { id: 'xl', label: 'XL' }
    ]
      .map(
        (s) => `
      <button type="button" class="size-switch__btn ${currentSize === s.id ? 'is-active' : ''}" data-size="${s.id}">
        ${s.label}
      </button>
    `
      )
      .join('');

    appEl.innerHTML = `
      <div class="refresh-notice">
        <span>Если недавно обновляли данные или жанры в Google Таблице — нажмите <strong>↻ Обновить</strong>, чтобы всё корректно отобразилось.</span>
      </div>

      <div class="section-head">
        <div class="section-head__left">
          <h1 class="section-head__title">${escapeHtml(friend.name)} — ${escapeHtml(category.title)}</h1>
          <span class="section-head__tag">// ВСЕГО: ${currentItems.length}</span>
        </div>
        <div class="section-head__actions">
          <div class="size-switch" title="Размер обложек">${sizeButtons}</div>
          <button type="button" class="btn-hud" id="copyOrderBtn" title="Скопировать порядок карточек для вставки в столбец Order (H2)">📋 В таблицу</button>
          <button type="button" class="btn-hud" id="resetLayoutBtn" title="Сбросить локальное перетаскивание до состояния из таблицы">↺ Сброс</button>
          <button type="button" class="btn-hud" id="refreshSheetBtn">↻ Обновить</button>
          <a href="#/${friend.id}" class="btn-hud">← К категориям</a>
        </div>
      </div>

      <div class="filter-bar">
        <div class="filter-bar__genres" id="genreFilters">${genreChipsHtml}</div>
        <div class="filter-bar__controls">
          <label class="sort-control">
            <span>Сортировка:</span>
            <select id="sortSelect" class="sort-control__select">
              <option value="custom">По порядку в тире</option>
              <option value="alpha">По алфавиту (А–Я)</option>
            </select>
          </label>
        </div>
      </div>

      <p class="drag-hint" id="dragHint"></p>

      <div class="tier-board tier-board--${currentSize}" id="tierBoard"></div>
    `;

    renderBoard();
    initBoardDragAndDrop();

    appEl.querySelectorAll('[data-size]').forEach((btn) => {
      btn.addEventListener('click', () => {
        currentSize = btn.dataset.size;
        localStorage.setItem(SIZE_KEY, currentSize);

        const board = document.getElementById('tierBoard');
        if (board) {
          board.className = `tier-board tier-board--${currentSize}`;
        }

        appEl.querySelectorAll('[data-size]').forEach((b) => {
          b.classList.toggle('is-active', b.dataset.size === currentSize);
        });
      });
    });

    document.getElementById('genreFilters')?.addEventListener('click', (e) => {
      const chip = e.target.closest('[data-genre]');
      if (!chip) return;
      selectedGenre = chip.dataset.genre;

      appEl.querySelectorAll('[data-genre]').forEach((c) => {
        c.classList.toggle('is-active', c.dataset.genre === selectedGenre);
      });

      renderBoard();
    });

    document.getElementById('sortSelect')?.addEventListener('change', (e) => {
      sortMode = e.target.value;
      renderBoard();
    });

    document.getElementById('copyOrderBtn')?.addEventListener('click', (e) => {
      copyOrderForSheet(e.currentTarget);
    });

    document.getElementById('resetLayoutBtn')?.addEventListener('click', () => {
      localStorage.removeItem(getLayoutStorageKey(friend.id, category.id));
      renderBoard();
    });

    document.getElementById('refreshSheetBtn')?.addEventListener('click', () => {
      renderTierlistView(friend, category, true);
    });
  } catch (err) {
    appEl.innerHTML = `
      <div class="section-head">
        <div class="section-head__left">
          <h1 class="section-head__title">${escapeHtml(friend.name)} — ${escapeHtml(category.title)}</h1>
        </div>
        <a href="#/${friend.id}" class="btn-hud">← К категориям</a>
      </div>
      <div class="state-box state-box--error">${escapeHtml(err.message)}</div>
    `;
  }
}

/* Модалка разбора */
function openModal(item) {
  const blocks = [];

  if (item.genres?.length) {
    blocks.push(`
      <div class="modal__genres">
        ${item.genres.map((g) => `<span class="modal__genre-tag">${escapeHtml(g)}</span>`).join('')}
      </div>
    `);
  }

  if (item.reason) {
    blocks.push(`
      <div class="modal__block">
        <span class="modal__block-label">// ПОЧЕМУ В ЭТОМ ТИРЕ</span>
        <p class="modal__block-text">${escapeHtml(item.reason)}</p>
      </div>
    `);
  }

  if (item.pros) {
    blocks.push(`
      <div class="modal__block modal__block--pros">
        <span class="modal__block-label modal__block-label--pros">// ЧТО ПОНРАВИЛОСЬ</span>
        <p class="modal__block-text">${escapeHtml(item.pros)}</p>
      </div>
    `);
  }

  if (item.cons) {
    blocks.push(`
      <div class="modal__block modal__block--cons">
        <span class="modal__block-label modal__block-label--cons">// ЧТО НЕ ПОНРАВИЛОСЬ</span>
        <p class="modal__block-text">${escapeHtml(item.cons)}</p>
      </div>
    `);
  }

  if (!blocks.length) {
    blocks.push(`
      <div class="modal__block">
        <p class="modal__block-text" style="color:var(--text-secondary)">Описание пока не добавлено в таблицу.</p>
      </div>
    `);
  }

  modalContentEl.innerHTML = `
    <div class="modal__header">
      ${
        item.image
          ? `<div class="modal__poster-box">
               <img class="modal__poster" src="${escapeHtml(item.image)}" alt="${escapeHtml(item.title)}" referrerpolicy="no-referrer" onload="handleImgLoad(this)" onerror="handleImgError(this)" />
             </div>`
          : ''
      }
      <div class="modal__meta">
        <span class="modal__tier-badge" data-tier="${escapeHtml(item.tier)}">${escapeHtml(item.tier)} TIER</span>
        <h2 class="modal__title">${escapeHtml(item.title)}</h2>
        <div class="modal__blocks">${blocks.join('')}</div>
      </div>
    </div>
  `;

  modalEl.classList.add('is-open');
  modalEl.setAttribute('aria-hidden', 'false');
  document.body.style.overflow = 'hidden';
}

function closeModal() {
  modalEl.classList.remove('is-open');
  modalEl.setAttribute('aria-hidden', 'true');
  document.body.style.overflow = '';
}

/* Роутер и слушатели */
function router() {
  closeModal();
  const { friendId, categoryId } = parseRoute();

  if (!friendId) {
    renderFriendsView();
    return;
  }

  const friend = FRIENDS.find((f) => f.id === friendId);
  if (!friend) {
    renderFriendsView();
    return;
  }

  if (!categoryId) {
    renderCategoriesView(friend);
    return;
  }

  const category = friend.categories.find((c) => c.id === categoryId);
  if (!category) {
    renderCategoriesView(friend);
    return;
  }

  renderTierlistView(friend, category);
}

appEl.addEventListener('click', (e) => {
  const itemBtn = e.target.closest('[data-item-idx]');
  if (itemBtn) {
    const idx = Number(itemBtn.dataset.itemIdx);
    if (currentItems[idx]) openModal(currentItems[idx]);
  }
});

modalEl.addEventListener('click', (e) => {
  if (e.target.hasAttribute('data-close-modal')) {
    closeModal();
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && modalEl.classList.contains('is-open')) {
    closeModal();
  }
});

window.addEventListener('hashchange', router);
router();