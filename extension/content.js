// The same confirmation form is used by both bank adapters.
(() => {
  const bank = location.hostname === 'web.alfabank.ru' ? 'alfa' : 'tbank';
  const CELL = bank === 'alfa' ? '[data-test-id="operation-cell"]' : '[data-qa-type="atom-operations-feed-operation-root"]';
  const FOOD = 'Еда';
  const FOOD_SUBCATEGORIES = ['Продукты', 'Доставка из ресторанов', 'Доставка из магазина', 'Ресторан', 'Перекус', 'Готовая еда'];
  const EXPENSE_MERCHANTS = [
    [/^(яндекс еда|деливери|delivery club)( |$)/, FOOD, 'Доставка из ресторанов'],
    [/^(самокат|яндекс лавка|купер|вкусвилл доставка)( |$)/, FOOD, 'Доставка из магазина'],
    [/^(яндекс (такси|go|драйв)|ситимобил|whoosh|юрент)( |$)/, 'Такси/самики'],
    [/^(ozon|озон|wildberries|вайлдберриз|яндекс маркет)( |$)/, 'Маркетплейсы'],
  ];
  const EXPENSE_CATEGORIES = [
    [/^(супермаркеты|продукты(?: питания)?|продовольственные магазины)$/, FOOD, 'Продукты'],
    [/^(фастфуд|фаст фуд|быстрое питание)$/, FOOD, 'Перекус'],
    [/^(рестораны|кафе|рестораны и кафе|кафе и рестораны|общепит)$/, FOOD, 'Ресторан'],
    [/^(доставка еды|доставка из ресторанов)$/, FOOD, 'Доставка из ресторанов'],
    [/^(одежда(?: и обувь)?|красота|косметика|салоны красоты)$/, 'Красота и одежда'],
    [/^(автоуслуги|автозапчасти|азс|топливо|парковки|автомобиль|авто)$/, 'Машина'],
    [/^(такси|самокаты|каршеринг)$/, 'Такси/самики'],
    [/^(общественный транспорт|метро|жд билеты)$/, 'Транспорт'],
    [/^(аптеки|медицина|медицинские услуги)$/, 'Здоровье'],
    [/^(связь|мобильная связь|телекоммуникации|интернет)$/, 'Интернет и связь'],
    [/^(товары для дома|дом и ремонт|строительство и ремонт)$/, 'Для дома'],
    [/^(развлечения|кино|кинотеатры|музыка|спорт)$/, 'Досуг'],
    [/^(образование|обучение)$/, 'Саморазвитие'],
  ];
  const INCOME_CATEGORIES = [
    [/(?:^| )(зарплата|заработная плата|зарплатный перевод)(?: |$)/, 'ЗП'],
  ];
  const sent = new Set();
  const checked = new Set();
  const rows = new WeakMap();
  const buttons = new WeakMap();
  const ask = async (message) => {
    try { return await chrome.runtime.sendMessage(message); }
    catch { return { ok: false, error: 'Перезагрузите страницу банка и попробуйте снова.' }; }
  };

  function normalize(text) {
    return String(text ?? '').toLowerCase().replaceAll('ё', 'е').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  }

  function chooseCategory(names, operation, kind, previous) {
    const available = new Map(names.map((name) => [normalize(name), name]));
    const fromHistory = available.get(normalize(previous?.category));
    if (fromHistory) return { name: fromHistory, food: previous.foodSubcategory };

    const bankCategory = normalize(operation.bankCategory);
    const title = normalize(operation.title);
    const exact = bankCategory && available.get(bankCategory);
    if (exact) return { name: exact };

    const rules = kind === 'INCOME'
      ? [[INCOME_CATEGORIES, bankCategory + ' ' + title]]
      : [[EXPENSE_MERCHANTS, title], [EXPENSE_CATEGORIES, bankCategory]];
    for (const [group, text] of rules) {
      for (const [pattern, target, food] of group) {
        const name = available.get(normalize(target));
        if (name && pattern.test(text)) return { name, food };
      }
    }

    const fallback = kind === 'INCOME' ? 'Прочие источники' : 'Прочее';
    return { name: available.get(normalize(fallback)) || '' };
  }

  function identity(cell, operation) {
    if (operation.id) return bank + ':' + operation.id;
    const signature = cell.dataset.finOperation;
    let record = rows.get(cell);
    if (!record || record.signature !== signature) {
      record = { signature, key: bank + ':row:' + crypto.randomUUID() };
      rows.set(cell, record);
    }
    return record.key;
  }

  const style = document.createElement('style');
  style.textContent = `
    .fin-operation-action {
      appearance: none;
      border: 0;
      border-radius: 8px;
      align-self: center;
      flex: none;
      min-block-size: 28px;
      padding: 4px 8px;
      font-family: inherit;
      font-size: 13px;
      font-weight: 500;
      line-height: 20px;
      background: transparent;
      color: inherit;
      opacity: .76;
      cursor: pointer;
      white-space: nowrap;
    }
    .fin-operation-action:enabled:hover,
    .fin-operation-action:enabled:focus-visible {
      background: color-mix(in srgb, currentColor 8%, transparent);
      opacity: 1;
    }
    .fin-operation-action:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
    .fin-operation-action:disabled { opacity: .86; font-weight: 600; cursor: default; }
    .fin-operation-action--alfa { margin-inline-start: 6px; }

    /* T-Bank renders its hover actions inside the operation. Reserve space outside it. */
    .fin-operation-list-item {
      position: relative;
      box-sizing: border-box;
      padding-inline-end: 96px;
      isolation: isolate;
    }
    .fin-operation-list-item > .fin-operation-action--tbank {
      position: absolute;
      inset-inline-end: 4px;
      inset-block-start: 50%;
      transform: translateY(-50%);
      z-index: 1;
    }
    .fin-operation-list-item [data-qa-type="atom-operations-feed-operation-root"] { isolation: isolate; }`;
  document.head.appendChild(style);

  function stop(event) { event.preventDefault(); event.stopPropagation(); }

  function decorate() {
    const activeItems = new Set();
    const unchecked = new Set();
    for (const cell of document.querySelectorAll(CELL)) {
      const listItem = bank === 'tbank' ? cell.closest('li') : null;
      let button = buttons.get(cell);
      if (!cell.dataset.finOperation || (bank === 'tbank' && !listItem)) {
        button?.remove();
        continue;
      }
      const operation = JSON.parse(cell.dataset.finOperation);
      if (!button) {
        button = document.createElement('button');
        button.type = 'button';
        button.className = 'fin-operation-action fin-operation-action--' + bank;
        for (const type of ['pointerdown', 'mousedown', 'mouseup', 'keydown', 'keyup']) {
          button.addEventListener(type, (event) => event.stopPropagation());
        }
        button.addEventListener('click', (event) => {
          stop(event);
          if (event.isTrusted && cell.dataset.finOperation && cell.isConnected) void open(cell);
        });
        buttons.set(cell, button);
      }
      if (listItem) {
        activeItems.add(listItem);
        listItem.classList.add('fin-operation-list-item');
        // A virtual list item can be reused with a different operation element.
        const previous = listItem.querySelector(':scope > .fin-operation-action--tbank');
        if (previous && previous !== button) previous.remove();
        if (button.parentElement !== listItem) listItem.appendChild(button);
      } else {
        const addon = cell.querySelector('[data-test-id="operation-cell-addon"]') || cell;
        if (button.parentElement !== addon) addon.appendChild(button);
      }
      const externalId = identity(cell, operation);
      const done = sent.has(externalId);
      const label = done ? '✓ Добавлено' : 'В fin';
      if (button.textContent !== label) button.textContent = label;
      button.disabled = done;
      if (operation.id && !done && !checked.has(externalId)) unchecked.add(externalId);
    }
    if (bank === 'tbank') {
      for (const item of document.querySelectorAll('.fin-operation-list-item')) {
        if (activeItems.has(item)) continue;
        item.classList.remove('fin-operation-list-item');
        item.querySelector(':scope > .fin-operation-action--tbank')?.remove();
      }
    }
    if (unchecked.size) void checkImported([...unchecked]);
  }

  async function checkImported(ids) {
    ids.forEach((id) => checked.add(id));
    for (let start = 0; start < ids.length; start += 500) {
      const result = await ask({ type: 'known', ids: ids.slice(start, start + 500) });
      if (!result?.ok) break;
      result.data.forEach((id) => sent.add(id));
    }
    decorate();
  }

  let queued = false;
  new MutationObserver(() => {
    if (queued) return;
    queued = true;
    setTimeout(() => { queued = false; decorate(); }, 150);
  }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-fin-operation'] });
  decorate();

  // ---------- form ----------
  let host = null;

  function close() { if (host) { host.remove(); host = null; } }

  async function open(cell) {
    const operation = JSON.parse(cell.dataset.finOperation);
    const externalId = identity(cell, operation);
    if (sent.has(externalId)) return;
    close();
    host = document.createElement('div');
    const root = host.attachShadow({ mode: 'closed' });
    document.body.appendChild(host);
    const kind = ['INCOME', 'EXPENSE'].includes(operation.direction) ? operation.direction : '';
    const rubles = ['RUB', 'RUR', '₽', '643'].includes(String(operation.currency || '').toUpperCase());
    root.innerHTML = `
      <style>
        :host { all: initial; }
        dialog { padding: 0; border: 0; background: transparent; color: inherit; }
        dialog::backdrop { background: rgba(0,0,0,.5); }
        .scrim { position: fixed; inset: 0; z-index: 2147483647; display: grid; place-items: center; padding: 16px;
          font: 14px/1.45 system-ui, -apple-system, "Segoe UI", sans-serif; color: #ECEEF0; }
        form { box-sizing: border-box; max-height: 90vh; overflow: auto; width: min(420px, 100%); background: #171A1D; border: 1px solid #2A2F33; border-radius: 16px; padding: 20px; display: grid; gap: 12px;
          box-shadow: 0 16px 40px rgba(0,0,0,.4); }
        h2 { margin: 0; font-size: 17px; font-weight: 600; }
        .sub { margin: -6px 0 0; color: #9BA1A8; font-size: 13px; }
        label { display: grid; gap: 5px; font-size: 13px; color: #9BA1A8; }
        input, select { font: inherit; color: #ECEEF0; background: #101214; border: 1px solid #2A2F33; border-radius: 10px; padding: 9px 11px; width: 100%; box-sizing: border-box; }
        input:focus, select:focus { outline: 2px solid #7D9BFF; outline-offset: 0; border-color: transparent; }
        .two { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; align-items: start; }
        .seg { display: inline-flex; background: #1E2225; border-radius: 10px; padding: 3px; gap: 2px; justify-self: start; }
        .seg button { border: 0; background: none; color: #9BA1A8; font: inherit; font-weight: 500; padding: 6px 12px; border-radius: 8px; cursor: pointer; }
        .seg button[aria-pressed="true"] { background: #2A2F33; color: #ECEEF0; }
        .error { margin: 0; color: #FF6B52; font-size: 13px; }
        .actions { display: flex; gap: 8px; justify-content: flex-end; margin-top: 4px; }
        .btn { font: inherit; font-weight: 600; border-radius: 10px; padding: 9px 16px; border: 1px solid #2A2F33; background: none; color: #ECEEF0; cursor: pointer; }
        .btn.primary { background: #7D9BFF; color: #0D1120; border-color: #7D9BFF; }
        .btn:disabled { opacity: .5; cursor: default; }
        [hidden] { display: none !important; }
      </style>
      <dialog aria-labelledby="fin-dialog-title"><div class="scrim">
        <form novalidate>
          <h2 id="fin-dialog-title">Добавить операцию в .fin</h2>
          <p class="sub"></p>
          <div class="seg" role="group" aria-label="Тип">
            <button type="button" data-kind="EXPENSE">Расход</button>
            <button type="button" data-kind="INCOME">Доход</button>
          </div>
          <div class="two">
            <label>Сумма, ₽<input name="amount" inputmode="decimal" autocomplete="off"></label>
            <label>Дата<input name="date" type="date"></label>
          </div>
          <label>Категория<select name="category"><option value="">Загружаем…</option></select></label>
          <label class="food" hidden>Что именно<select name="food">${FOOD_SUBCATEGORIES.map((name) => `<option>${name}</option>`).join('')}</select></label>
          <label>Комментарий<input name="description" maxlength="255" autocomplete="off"></label>
          <p class="error" role="alert" hidden></p>
          <div class="actions">
            <button type="button" class="btn" data-close>Отмена</button>
            <button type="submit" class="btn primary">Отправить</button>
          </div>
        </form>
      </div></dialog>`;
    const form = root.querySelector('form');
    const field = (name) => form.elements.namedItem(name);
    const errorLine = root.querySelector('.error');
    const showError = (text) => { errorLine.textContent = text; errorLine.hidden = !text; };
    let currentKind = kind;
    let revision = 0;
    let sending = false;
    const dialogHost = host;
    const dialog = root.querySelector('dialog');
    dialog.addEventListener('cancel', (event) => { event.preventDefault(); if (!sending) close(); });
    dialog.showModal();

    const caption = root.querySelector('.sub');
    caption.textContent = [operation.title, operation.originalAmount || (operation.amount != null ? [operation.amount, operation.currency].filter(Boolean).join(' ') : ''),
      operation.bankCategory, operation.status === 'HOLD' ? 'В обработке' : '',
      !kind ? 'Выберите тип операции.' : '',
      !rubles ? 'Укажите сумму в рублях.' : '',
      !operation.id ? 'У этой строки нет номера операции. При повторном открытии истории проверьте, добавляли ли вы её.' : '',
    ].filter(Boolean).join(' · ');
    field('amount').value = rubles && operation.amount != null ? String(operation.amount).replace('.', ',') : '';
    field('date').value = operation.dateTime || '';
    field('description').value = operation.title;
    root.querySelector('.scrim').addEventListener('mousedown', (event) => { if (!sending && event.target === event.currentTarget) close(); });
    root.querySelector('[data-close]').addEventListener('click', close);
    form.addEventListener('keydown', (event) => { if (!sending && event.key === 'Escape') close(); event.stopPropagation(); });
    field('category').addEventListener('change', () => { root.querySelector('.food').hidden = field('category').value !== FOOD; });

    async function loadCategories() {
      const version = ++revision;
      const select = field('category');
      select.replaceChildren(new Option(currentKind ? 'Загружаем…' : 'Сначала выберите тип', ''));
      root.querySelector('.food').hidden = true;
      root.querySelectorAll('[data-kind]').forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.kind === currentKind)));
      if (!currentKind) return;
      const [list, suggestion] = await Promise.all([ask({ type: 'categories', kind: currentKind }), currentKind === 'EXPENSE' ? ask({ type: 'suggestion', description: operation.title }) : null]);
      if (version !== revision || !dialogHost.isConnected) return;
      if (!list?.ok) {
        select.replaceChildren(new Option('Категории недоступны', ''));
        showError(list?.error || 'Расширение не отвечает. Перезагрузите страницу.');
        return;
      }
      showError('');
      select.replaceChildren(new Option('Выберите…', ''), ...list.data.map((name) => new Option(name, name)));
      const chosen = chooseCategory(list.data, operation, currentKind, suggestion?.ok ? suggestion.data : null);
      select.value = chosen.name;
      field('food').value = FOOD_SUBCATEGORIES.includes(chosen.food) ? chosen.food : 'Перекус';
      root.querySelector('.food').hidden = select.value !== FOOD;
    }

    root.querySelectorAll('[data-kind]').forEach((button) => button.addEventListener('click', () => { currentKind = button.dataset.kind; void loadCategories(); }));

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (sending || !event.isTrusted) return;
      if (!currentKind) { showError('Выберите доход или расход'); return; }
      const raw = field('amount').value.trim().replace(/\s/g, '');
      if (!/^\d+(?:[.,]\d{1,2})?$/.test(raw)) { showError('Введите сумму в рублях и копейках'); return; }
      const amount = Number(raw.replace(',', '.'));
      if (!Number.isFinite(amount) || amount <= 0) { showError('Сумма должна быть больше нуля'); return; }
      if (!field('category').value) { showError('Выберите категорию'); return; }
      if (!field('date').value) { showError('Укажите дату'); return; }
      const submit = form.querySelector('[type=submit]');
      sending = true;
      submit.disabled = true;
      root.querySelector('[data-close]').disabled = true;
      const answer = await ask({ type: 'send', payload: {
        type: currentKind,
        category: field('category').value,
        amount,
        transactionDate: field('date').value,
        description: field('description').value.trim(),
        foodSubcategory: field('category').value === FOOD ? field('food').value : null,
        externalId,
      } });
      const conflict = answer?.status === 409 ? await ask({ type: 'known', ids: [externalId] }) : null;
      if (answer?.ok || conflict?.data?.includes(externalId)) {
        sent.add(externalId);
        if (host === dialogHost) close();
        decorate();
        return;
      }
      sending = false;
      root.querySelector('[data-close]').disabled = false;
      submit.disabled = false;
      showError(answer ? answer.error : 'Расширение не отвечает. Перезагрузите страницу.');
    });

    if (operation.id) {
      const known = await ask({ type: 'known', ids: [externalId] });
      if (known?.ok && known.data.includes(externalId)) {
        sent.add(externalId);
        if (host === dialogHost) close();
        decorate();
        return;
      }
    }
    if (host !== dialogHost) return;
    await loadCategories();
    if (host === dialogHost) (kind ? field('category') : root.querySelector('[data-kind]')).focus();
  }
})();
