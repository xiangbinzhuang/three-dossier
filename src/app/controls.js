const ICONS = {
  hero: '<path d="M8 1.8 14 5.2v5.6L8 14.2 2 10.8V5.2z"/><path d="M2 5.2 8 8.6l6-3.4M8 8.6v5.6"/>',
  front: '<rect x="2" y="6" width="12" height="4"/><path d="M2 6 4 4h12l-2 2M2 10l2 2h12l-2-2"/>',
  profile: '<path d="M3.1 9.8V7.9a4.9 4.9 0 0 1 9.8 0v1.9"/><rect x="1.5" y="9.2" width="3.2" height="4.6" rx="1.3"/><rect x="11.3" y="9.2" width="3.2" height="4.6" rx="1.3"/>',
  side: '<circle cx="8" cy="8" r="4.4"/><path d="M1.6 8h12.8"/>',
  top: '<rect x="3.4" y="3.4" width="9.2" height="9.2"/><circle cx="8" cy="8" r="1.2"/>',
  shaded: '<circle cx="8" cy="8" r="5.4" fill="currentColor" stroke="none" opacity=".26"/><circle cx="8" cy="8" r="5.4"/><path d="M5 5.05A4.1 4.1 0 0 1 7.5 3.75"/>',
  clay: '<circle cx="8" cy="8" r="5.4" stroke-dasharray=".1 2.15"/>',
  xray: '<circle cx="8" cy="8" r="5.4"/><ellipse cx="8" cy="8" rx="5.4" ry="2.1"/><path d="M8 2.6v10.8"/>',
  orbit: '<circle cx="8" cy="8" r="2.6"/><ellipse cx="8" cy="8" rx="6.4" ry="2.6" transform="rotate(-26 8 8)"/><circle cx="13.6" cy="5.3" r=".85" fill="currentColor" stroke="none"/>',
  explode: '<path d="M8 7.4V2.1M6.2 3.9 8 2.1l1.8 1.8"/><path d="M6.4 9.6 2.4 13.6M2.4 10.5v3.1h3.1"/><path d="M9.6 9.6l4 4M13.6 10.5v3.1h-3.1"/>',
  detach: '<path d="M8 13.4V3.2M6.2 5 8 3.2 9.8 5"/><path d="M3.4 13.4h9.2"/><circle cx="8" cy="9.6" r="1.9"/>',
  labels: '<path d="M8.5 2.2h5.3v5.3l-6.3 6.3-5.3-5.3z"/><circle cx="11" cy="5" r="1.1"/>',
  light: '<circle cx="8" cy="8" r="3" fill="currentColor" stroke="none"/><path d="M8 1.3v1.4M8 13.3v1.4M1.3 8h1.4M13.3 8h1.4M3.3 3.3l1 1M11.7 11.7l1 1M12.7 3.3l-1 1M4.3 11.7l-1 1"/>',
  dark: '<path d="M11 2.8A6 6 0 1 0 11 13.2Q6.2 8 11 2.8Z" fill="currentColor" stroke="none"/>',
  'ball-1': '<circle cx="8" cy="8" r="3"/>',
  'ball-2': '<circle cx="5" cy="8" r="2.8"/><circle cx="11" cy="8" r="2.8"/>',
  'ball-3': '<circle cx="3" cy="8" r="2.1"/><circle cx="8" cy="8" r="2.1"/><circle cx="13" cy="8" r="2.1"/>',
  restart: '<path d="M3 7a5 5 0 1 1 .8 4.2M3 3.5V7h3.5"/>',
  interface: '<path d="M1.3 8S3.7 3.9 8 3.9 14.7 8 14.7 8 12.3 12.1 8 12.1 1.3 8 1.3 8Z"/><circle cx="8" cy="8" r="2"/><path class="eye-slash" d="M2.4 13.6 13.6 2.4"/>',
};

function icon(document, name) {
  if (!Object.prototype.hasOwnProperty.call(ICONS, name)) throw new RangeError(`Unknown control icon: ${name}`);
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'ic');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.45');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = ICONS[name];
  return svg;
}

export function mountControlIcons(root) {
  for (const button of root.querySelectorAll('button[data-icon]')) {
    const name = button.dataset.icon;
    if (!Object.prototype.hasOwnProperty.call(ICONS, name)) throw new RangeError(`Unknown control icon: ${name}`);
    if (!button.querySelector(':scope > svg.ic')) button.prepend(icon(button.ownerDocument, name));
  }
}

export function mountInterfaceToggle(document) {
  const button = document.createElement('button');
  button.type = 'button';
  button.id = 'ui-toggle';
  const text = document.createElement('span');
  button.append(icon(document, 'interface'), text);
  document.body.appendChild(button);

  function setHidden(hidden) {
    document.body.classList.toggle('ui-hidden', hidden);
    button.title = hidden ? '显示界面' : '隐藏界面';
    button.setAttribute('aria-label', button.title);
    text.textContent = hidden ? 'SHOW UI' : 'HIDE UI';
  }
  button.addEventListener('click', () => setHidden(!document.body.classList.contains('ui-hidden')));
  setHidden(false);
  return button;
}

export function mountPlayback({ play, mobileHost, seek }) {
  const document = play.ownerDocument;
  const transport = play.closest('#transport');
  const desktopHost = transport?.parentNode;
  const desktopNext = transport?.nextSibling;
  const restart = document.createElement('button');
  restart.type = 'button';
  restart.id = 'restart';
  restart.className = 'transport-button';
  restart.title = '从头重新开始，保持当前播放状态';
  restart.setAttribute('aria-label', '重新开始');
  const text = document.createElement('span');
  text.textContent = 'RESTART';
  restart.append(icon(document, 'restart'), text);
  restart.addEventListener('click', () => seek(0));
  play.after(restart);

  return {
    restart,
    resize({ m }) {
      if (!transport || !mobileHost) return;
      if (m && transport.parentNode !== mobileHost) mobileHost.appendChild(transport);
      if (!m && transport.parentNode !== desktopHost) desktopHost.insertBefore(transport, desktopNext);
    },
  };
}
