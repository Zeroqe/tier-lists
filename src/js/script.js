import { FRIENDS, TIER_ORDER } from './config.js';
import { fetchSheetItems } from './sheets.js';

const appEl = document.getElementById('app');
const breadcrumbsEl = document.getElementById('breadcrumbs');
const modalEl = document.getElementById('reviewModal');
const modalContentEl = document.getElementById('modalContent');

const SIZE_KEY = 'tier_card_size';
let currentItems = [];
let currentSize = localStorage.getItem(SIZE_KEY) || 'lg';

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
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

/* 3. Экран тир-листа */
async function renderTierlistView(friend, category, forceRefresh = false) {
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

    const grouped = Object.fromEntries(TIER_ORDER.map((t) => [t, []]));
    currentItems.forEach((item, idx) => {
      const bucket = grouped[item.tier] ? item.tier : 'D';
      grouped[bucket].push({ ...item, _idx: idx });
    });

    const rowsHtml = TIER_ORDER.map((tier) => {
      const list = grouped[tier];
      const itemsHtml = list.length
        ? list.map((item) => `
            <button type="button" class="tier-item" data-item-idx="${item._idx}" title="${escapeHtml(item.title)}">
              ${
                item.image
                  ? `<img class="tier-item__img" src="${escapeHtml(item.image)}" alt="${escapeHtml(item.title)}" referrerpolicy="no-referrer" onload="handleImgLoad(this)" onerror="handleImgError(this)" loading="lazy" />`
                  : `<span class="tier-item__fallback">${escapeHtml(item.title)}</span>`
              }
              <span class="tier-item__hint">${escapeHtml(item.title)}</span>
            </button>
          `).join('')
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

    const sizeButtons = [
      { id: 'md', label: 'M' },
      { id: 'lg', label: 'L' },
      { id: 'xl', label: 'XL' }
    ].map((s) => `
      <button type="button" class="size-switch__btn ${currentSize === s.id ? 'is-active' : ''}" data-size="${s.id}">
        ${s.label}
      </button>
    `).join('');

    appEl.innerHTML = `
      <div class="section-head">
        <div class="section-head__left">
          <h1 class="section-head__title">${escapeHtml(friend.name)} — ${escapeHtml(category.title)}</h1>
          <span class="section-head__tag">// ВСЕГО: ${currentItems.length}</span>
        </div>
        <div class="section-head__actions">
          <div class="size-switch" title="Размер обложек">${sizeButtons}</div>
          <button type="button" class="btn-hud" id="refreshSheetBtn">↻ Обновить</button>
          <a href="#/${friend.id}" class="btn-hud">← К категориям</a>
        </div>
      </div>
      <div class="tier-board tier-board--${currentSize}" id="tierBoard">${rowsHtml}</div>
    `;

    appEl.querySelectorAll('.tier-item__img').forEach((img) => {
      if (img.complete && img.naturalWidth) window.handleImgLoad(img);
    });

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
      </div>
    </div>
    <div class="modal__blocks">${blocks.join('')}</div>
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