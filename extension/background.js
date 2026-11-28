// Talks to fin on behalf of the content script, so the token never reaches the bank's page.
const FIN = 'https://fin.kirzhq.ru/api/shortcut';

chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });

async function token() {
  const { finToken } = await chrome.storage.local.get('finToken');
  if (!finToken) throw new Error('Не задан токен fin. Откройте настройки расширения.');
  return finToken;
}

async function call(path, init = {}) {
  const response = await fetch(`${FIN}${path}`, {
    ...init,
    credentials: 'omit',
    redirect: 'error',
    headers: { Authorization: `Bearer ${await token()}`, ...(init.body ? { 'Content-Type': 'application/json' } : {}) },
  });
  if (response.status === 401) throw new Error('fin не принял токен. Проверьте его в настройках расширения.');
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
  const handler = Object.hasOwn(handlers, message?.type) && handlers[message.type];
  if (!handler) return false;
  handler(message)
    .then((data) => reply({ ok: true, data }))
    .catch((error) => reply({ ok: false, error: error.message, status: error.status || 0 }));
  return true;
});
