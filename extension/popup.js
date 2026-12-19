// The popup only sends what you pressed. All the drawing happens in the page's own overlay.
const why = document.getElementById('why');
const toggles = { spotlight: false, clicks: false };
let tool = null;

const say = answer => {
  if (answer?.ok) { why.hidden = true; return; }
  why.textContent = answer?.why || 'That page could not be reached.';
  why.hidden = false;
};

const send = message => chrome.runtime.sendMessage(message, say);

document.querySelectorAll('[data-tool]').forEach(button => {
  button.addEventListener('click', () => {
    const next = button.dataset.tool;
    tool = tool === next ? null : next;
    document.querySelectorAll('[data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === tool));
    send({ kind: 'tool', value: next });
  });
});

document.querySelectorAll('[data-colour]').forEach(button => {
  button.addEventListener('click', () => {
    document.querySelectorAll('[data-colour]').forEach(b => b.classList.remove('on'));
    button.classList.add('on');
    send({ kind: 'colour', value: button.dataset.colour });
  });
});

document.querySelectorAll('[data-toggle]').forEach(button => {
  button.addEventListener('click', () => {
    const key = button.dataset.toggle;
    toggles[key] = !toggles[key];
    button.classList.toggle('on', toggles[key]);
    send({ kind: key, value: toggles[key] });
  });
});

document.querySelectorAll('[data-send]').forEach(button => {
  button.addEventListener('click', () => {
    if (button.dataset.send === 'off') {
      tool = null;
      Object.keys(toggles).forEach(k => { toggles[k] = false; });
      document.querySelectorAll('button').forEach(b => b.classList.remove('on'));
      document.querySelector('[data-colour="#e8b84a"]').classList.add('on');
    }
    send({ kind: button.dataset.send });
  });
});
