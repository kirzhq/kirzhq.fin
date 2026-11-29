// Talks to fin on behalf of the content script, so the token never reaches the bank's page.
const FIN = 'https://fin.kirzhq.ru/api/shortcut';

chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });

async function token() {
  const { finToken } = await chrome.storage.local.get('finToken');
  if (!finToken) throw new Error('Не задан токен fin. Откройте настройки расширения.');
  return finToken;
}

async function call(path, init = {}, candidate = '') {
  const finToken = candidate || await token();
  let response;
  try {
    response = await fetch(`${FIN}${path}`, {
      ...init,
      credentials: 'omit',
      redirect: 'error',
      signal: AbortSignal.timeout(12000),
      headers: { Authorization: `Bearer ${finToken}`, ...(init.body ? { 'Content-Type': 'application/json' } : {}) },
    });
  } catch (error) {
    if (error.name === 'TimeoutError') throw new Error('Сервер .fin не ответил вовремя. Попробуйте ещё раз.');
    throw new Error('Не удалось открыть fin.kirzhq.ru. Проверьте, открывается ли сайт в Chrome.');
  }
  if (response.status === 401) throw new Error('fin не принял токен. Проверьте его в настройках расширения.');
  if (response.status === 403) {
    const error = new Error('Сервер .fin запретил запрос расширения. Проверьте подключение в настройках расширения.');
    error.status = 403;
    throw error;
  }
  if (response.status === 204) return null;
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(body && body.message ? body.message : `fin ответил ошибкой ${response.status}`);
    error.status = response.status;
    throw error;
  }
  return body;
}

const handlers = {
  categories: ({ kind }) => call(`/categories?type=${kind === 'INCOME' ? 'INCOME' : 'EXPENSE'}`),
  known: ({ ids }) => call('/transactions/known', { method: 'POST', body: JSON.stringify(ids.slice(0, 500)) }),
  suggestion: ({ description }) => call(`/suggestion?description=${encodeURIComponent(description)}`),
  send: ({ payload }) => call('/transactions', { method: 'POST', body: JSON.stringify(payload) }),
};

chrome.runtime.onMessage.addListener((message, _sender, reply) => {
  if (message?.type === 'connect' && _sender.url === chrome.runtime.getURL('options.html')) {
    const candidate = message.candidate;
    call('/categories?type=EXPENSE', {}, candidate).then(async (data) => {
      await call('/transactions/known', { method: 'POST', body: '[]' }, candidate);
      if (candidate) await chrome.storage.local.set({ finToken: candidate });
      reply({ ok: true, data });
    }).catch((error) => reply({ ok: false, error: error.message }));
    return true;
  }
  const handler = Object.hasOwn(handlers, message?.type) && handlers[message.type];
  if (!handler) return false;
  handler(message)
    .then((data) => reply({ ok: true, data }))
    .catch((error) => reply({ ok: false, error: error.message, status: error.status || 0 }));
  return true;
});
