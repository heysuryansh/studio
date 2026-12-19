// Puts the overlay into the tab you are on, only when you ask for it, and passes on what you pressed.
// activeTab means nothing is injected anywhere until you click the Studio icon or use a shortcut.

async function send(tabId, message) {
  await chrome.scripting.executeScript({
    target: { tabId },
    func: m => { window.__studioCompanionMessage = m; },
    args: [message]
  });
  await chrome.scripting.executeScript({ target: { tabId }, files: ['overlay.js'] });
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  const run = async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) return reply({ ok: false, why: 'No tab is in front.' });
    if (/^(chrome|edge|about|chrome-extension):/.test(tab.url || '')) {
      return reply({ ok: false, why: 'Browser pages cannot be drawn on. Open the page you want to record first.' });
    }
    try { await send(tab.id, message); reply({ ok: true }); }
    catch (e) { reply({ ok: false, why: e.message }); }
  };
  run();
  return true; // the answer comes back later
});

chrome.commands.onCommand.addListener(async command => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return;
  if (command === 'toggle-draw') await send(tab.id, { kind: 'tool', value: 'pen' });
  if (command === 'toggle-spotlight') await send(tab.id, { kind: 'spotlight', value: 'toggle' });
});
