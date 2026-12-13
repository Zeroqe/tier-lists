const CACHE_PREFIX = 'squad_tierlist_v2_';

/**
 * Превращает ссылки Google Drive в прямые ссылки для <img>
 */
export function normalizeImageUrl(url) {
  if (!url) return '';
  const clean = url.trim();

  const fileMatch = clean.match(/drive\.google\.com\/file\/d\/([^/]+)/);
  if (fileMatch) {
    return `https://lh3.googleusercontent.com/d/${fileMatch[1]}`;
  }

  const openMatch = clean.match(/drive\.google\.com\/open\?id=([^&]+)/);
  if (openMatch) {
    return `https://lh3.googleusercontent.com/d/${openMatch[1]}`;
  }

  return clean;
}

/**
 * Загружает и парсит лист Google Таблицы через gviz JSON
 */
export async function fetchSheetItems(sheetId, sheetName, forceRefresh = false) {
  const cacheKey = `${CACHE_PREFIX}${sheetId}_${sheetName}`;

  if (!forceRefresh) {
    const cached = sessionStorage.getItem(cacheKey);
    if (cached) {
      return JSON.parse(cached);
    }
  }

  const url = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:json&sheet=${encodeURIComponent(sheetName)}`;
  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(`Ошибка загрузки таблицы (${response.status})`);
  }

  const rawText = await response.text();
  const jsonMatch = rawText.match(/google\.visualization\.Query\.setResponse\(([\s\S]*)\);/);

  if (!jsonMatch) {
    throw new Error('Не удалось прочитать ответ Google Таблиц. Проверь права доступа к таблице.');
  }

  const payload = JSON.parse(jsonMatch[1]);
  if (payload.status === 'error') {
    throw new Error(payload.errors?.[0]?.detailed_message || 'Ошибка Google Таблицы');
  }

  const rows = payload.table?.rows || [];
  const items = [];

  rows.forEach((row) => {
    const cells = row.c || [];
    const getVal = (idx) => (cells[idx]?.v != null ? String(cells[idx].v).trim() : '');

    const tier = getVal(0).toUpperCase();
    const title = getVal(1);

    // Пропускаем пустые строки, строки без выбранного тира и заголовок
    if (!tier || !title || tier === 'TIER') return;

    const genresRaw = getVal(6);
    const orderRaw = getVal(7);

    items.push({
      tier,
      title,
      image: normalizeImageUrl(getVal(2)),
      reason: getVal(3),
      pros: getVal(4),
      cons: getVal(5),
      genres: genresRaw
        ? genresRaw
            .split(',')
            .map((g) => g.trim())
            .filter(Boolean)
        : [],
      order: orderRaw !== '' && !Number.isNaN(Number(orderRaw)) ? Number(orderRaw) : Infinity
    });
  });

  sessionStorage.setItem(cacheKey, JSON.stringify(items));
  return items;
}