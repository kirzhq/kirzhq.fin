const input = document.getElementById('token');
const status = document.getElementById('status');

chrome.storage.local.get('finToken').then(({ finToken }) => {
  if (finToken) { input.placeholder = 'Сохранён'; status.textContent = 'Токен сохранён.'; }
});

document.getElementById('form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const value = input.value.trim();
  if (value) await chrome.storage.local.set({ finToken: value });
  input.value = '';
  status.className = '';
  status.textContent = 'Проверяю…';
  chrome.runtime.sendMessage({ type: 'categories', kind: 'EXPENSE' }, (answer) => {
    status.className = answer && answer.ok ? 'ok' : 'bad';
    status.textContent = answer && answer.ok ? `Готово: fin ответил, категорий ${answer.data.length}.` : (answer ? answer.error : 'Не удалось проверить');
  });
});
