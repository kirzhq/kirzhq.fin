// Read only the operation bound to a rendered history row. No bank requests are made.
(() => {
  const alfa = location.hostname === 'web.alfabank.ru';
  const selector = alfa ? '[data-test-id="operation-cell"]' : '[data-qa-type="atom-operations-feed-operation-root"]';
  const months = 'января февраля марта апреля мая июня июля августа сентября октября ноября декабря'.split(' ');

  function rowOperation(row) {
    const key = Object.keys(row).find((key) => key.startsWith('__reactFiber'));
    let fiber = row[key];
    for (let i = 0; fiber && i < 14; i++, fiber = fiber.return) {
      const operation = fiber.memoizedProps?.operation;
      if (operation && typeof operation === 'object') return operation;
      if (fiber.type === 'li' || fiber.type === 'ul') break;
    }
    return null;
  }

  function isoDay(date) {
    return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
  }

  function groupDay(row) {
    for (let item = row.closest('li')?.previousElementSibling; item; item = item.previousElementSibling) {
      if (item.querySelector(selector) || item.getAttribute('aria-hidden') === 'true') continue;
      const label = item.textContent.trim().toLowerCase();
      const today = new Date();
      if (/^(сегодня|вчера)/.test(label)) {
        if (label.startsWith('вчера')) today.setDate(today.getDate() - 1);
        return isoDay(today);
      }
      const match = /^(\d{1,2})\s+([а-я]+)(?:\s+(\d{4})(?!\d))?/.exec(label);
      if (!match || !months.includes(match[2])) continue;
      const month = months.indexOf(match[2]);
      const day = new Date(Number(match[3]) || today.getFullYear(), month, Number(match[1]));
      if (!match[3] && day > today) day.setFullYear(day.getFullYear() - 1);
      return isoDay(day);
    }
    return '';
  }

  function bankId(value) {
    return ['string', 'number'].includes(typeof value) && String(value).length <= 115 ? String(value) : '';
  }

  function readAlfa(row) {
    const op = rowOperation(row);
    if (!op?.amount || !op.dateTime) return null;
    const currency = op.amount.currency?.code || op.amount.currency;
    const amount = Math.abs(op.amount.value) / (op.amount.minorUnits || 100);
    return { id: bankId(op.operationId || op.id), title: op.title || '', amount: Number.isFinite(amount) ? amount : null,
      currency, dateTime: String(op.dateTime).slice(0, 10), direction: op.direction, status: op.status, bankCategory: op.category?.name };
  }

  function readTbank(row) {
    const title = (row.getAttribute('aria-label') || '').replace(/^Детали операции\s*/i, '');
    const headings = Array.from(row.querySelectorAll('h3,[role="heading"]'), (el) => el.textContent.trim());
    const raw = headings.find((label) => /\d/.test(label) && /[₽$€£¥]|RUB|USD|EUR/i.test(label) && label !== title) || '';
    const value = /^([+−-]?)\s*([\d\s]+(?:[,.]\d{1,2})?)\s*(₽|RUB)$/i.exec(raw);
    const op = rowOperation(row);
    return { id: bankId(row.dataset.operationId || op?.operationId || op?.id), title: title || headings[0] || '',
      amount: value ? Number(value[2].replace(/\s/g, '').replace(',', '.')) : null,
      currency: value ? 'RUB' : '', originalAmount: raw, dateTime: groupDay(row),
      bankCategory: row.querySelector('[data-qa-type="atom-operations-feed-operation-subtitle"]')?.textContent.trim(),
      direction: value?.[1] === '+' ? 'INCOME' : ['−', '-'].includes(value?.[1]) ? 'EXPENSE' : '' };
  }

  function mark() {
    for (const row of document.querySelectorAll(selector)) {
      const op = alfa ? readAlfa(row) : readTbank(row);
      if (!op) {
        if (row.hasAttribute('data-fin-operation')) row.removeAttribute('data-fin-operation');
        continue;
      }
      const json = JSON.stringify(op);
      if (row.dataset.finOperation !== json) row.dataset.finOperation = json;
    }
  }

  let queued = false;
  new MutationObserver(() => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; mark(); });
  }).observe(document.body, { childList: true, characterData: true, attributes: true,
    attributeFilter: ['aria-label', 'data-operation-id'], subtree: true });
  mark();
})();
