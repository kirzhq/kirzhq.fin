const input = document.getElementById('token');
const status = document.getElementById('status');
const form = document.getElementById('form');

chrome.storage.local.get('finToken').then(({ finToken }) => {
  if (finToken) input.placeholder = 'Сохранён';
  status.textContent = finToken ? 'Токен сохранён. Можно проверить подключение.' : 'Токен .fin ещё не настроен.';
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  status.className = '';
  status.textContent = 'Проверяю…';
  const submit = form.querySelector('button');
  submit.disabled = true;
  try {
    const candidate = input.value.trim();
    input.value = '';
    const answer = await chrome.runtime.sendMessage({ type: 'connect', candidate });
    status.className = answer.ok ? 'ok' : 'bad';
    status.textContent = answer.ok ? `.fin подключён. Доступно категорий расходов: ${answer.data.length}.` : answer.error;
    if (answer.ok) input.placeholder = 'Сохранён';
  } catch {
    status.className = 'bad';
    status.textContent = 'Расширение не отвечает. Откройте его настройки заново.';
  } finally {
    submit.disabled = false;
  }
});
