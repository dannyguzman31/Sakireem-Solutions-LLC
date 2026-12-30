(() => {
  const script = document.currentScript;
  const bot = script.dataset.bot;
  if (!bot || document.querySelector('sakireem-chat-widget')) return;

  const spanish = document.documentElement.lang.toLowerCase().startsWith('es');
  const pageLanguage = spanish ? 'es' : 'en';
  const memory = {
    get(key) { try { return sessionStorage.getItem(`sakireem-chat-${key}:${bot}`); } catch { return null; } },
    set(key, value) { try { sessionStorage.setItem(`sakireem-chat-${key}:${bot}`, value); } catch {} }
  };
  // A language chosen in the chat lasts until the visitor moves to a page in another language.
  const [savedPage, savedLanguage] = (memory.get('language') || '').split('>');
  let language = savedPage === pageLanguage && ['en','es'].includes(savedLanguage) ? savedLanguage : pageLanguage;
  const labels = spanish
    ? {open:'Abrir chat', close:'Cerrar chat', panel:'Asistente de chat'}
    : {open:'Open chat', close:'Close chat', panel:'Chat assistant'};
  const panelFile = script.dataset.chatMode === 'public' ? 'panel-public.html' : 'panel.html';
  const managed = script.dataset.chatMode === 'managed';
  const panelUrl = new URL(managed ? '/api/chat-widget' : panelFile, script.src);
  const options = new URLSearchParams({bot, lang:language, parentOrigin:location.origin});
  if (script.dataset.preview === 'hosted') options.set('preview', 'hosted');
  panelUrl.search = options;

  function iconButton(className, label, path) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = className;
    button.setAttribute('aria-label', label);
    button.title = label;
    button.innerHTML = `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
    return button;
  }

  const host = document.createElement('sakireem-chat-widget');
  const root = host.attachShadow({mode:'open'});
  const stylesheet = document.createElement('link');
  stylesheet.rel = 'stylesheet';
  stylesheet.href = new URL('widget.css?v=5', script.src);

  const launcher = iconButton('chat-launcher', labels.open,
    '<path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H5l1.6-3.2A7.5 7.5 0 1 1 20 11.5Z"/><path d="M9 11.5h6"/>');
  launcher.setAttribute('aria-expanded', 'false');
  launcher.setAttribute('aria-controls', 'chat-window');

  const chatWindow = document.createElement('section');
  chatWindow.id = 'chat-window';
  chatWindow.className = 'chat-window';
  chatWindow.setAttribute('aria-label', labels.panel);
  chatWindow.hidden = true;
  const fallbackClose = iconButton('chat-fallback-close', labels.close, '<path d="m6 6 12 12M18 6 6 18"/>');
  const panel = document.createElement('iframe');
  panel.id = 'chat-panel';
  panel.title = labels.panel;
  if (managed) panel.referrerPolicy = 'origin';
  chatWindow.append(panel, fallbackClose);

  const viewport = window.visualViewport;
  const mobile = window.matchMedia('(max-width: 760px), (max-width: 950px) and (pointer: coarse)');
  let controlsReady = false;
  let expanded = false;

  function sendControls(focus = false) {
    panel.contentWindow?.postMessage({
      type:'sakireem-chat-controls',
      canResize:!mobile.matches,
      expanded,
      focus
    }, panelUrl.origin);
  }

  function fitVisibleViewport() {
    if (viewport.scale !== 1) return;
    chatWindow.style.setProperty('--chat-visible-top', `${viewport.offsetTop}px`);
    chatWindow.style.setProperty('--chat-visible-height', `${viewport.height}px`);
  }

  function setOpen(open, focus = true) {
    hideTeaser();
    memory.set('open', open ? '1' : '');
    chatWindow.hidden = !open;
    launcher.hidden = open;
    launcher.setAttribute('aria-expanded', String(open));
    if (open) {
      if (!panel.hasAttribute('src')) panel.src = panelUrl.href;
      if (viewport) {
        fitVisibleViewport();
        viewport.addEventListener('resize', fitVisibleViewport);
        viewport.addEventListener('scroll', fitVisibleViewport);
      }
      if (controlsReady) sendControls(focus);
      else if (focus) fallbackClose.focus();
    } else {
      viewport?.removeEventListener('resize', fitVisibleViewport);
      viewport?.removeEventListener('scroll', fitVisibleViewport);
      chatWindow.style.removeProperty('--chat-visible-top');
      chatWindow.style.removeProperty('--chat-visible-height');
      launcher.focus();
    }
  }

  let teaser;
  let teaserTimer;
  function hideTeaser() {
    clearTimeout(teaserTimer);
    teaser?.remove();
    teaser = null;
  }

  // Shown once per visit. Add data-teaser="off" to the install snippet to turn it off.
  async function showTeaser() {
    memory.set('teaser', '1');
    let teaserLanguage = language;
    if (managed) {
      const settingsUrl = new URL(panelUrl);
      settingsUrl.search = new URLSearchParams({bot,asset:'config'});
      const response = await fetch(settingsUrl, {credentials:'omit'});
      if (!response.ok) return;
      const {active,languages} = await response.json();
      if (!active || !languages?.length) return;
      if (!languages.includes(language)) teaserLanguage = languages[0];
    }
    if (!chatWindow.hidden) return;
    const inSpanish = teaserLanguage === 'es';
    teaser = document.createElement('div');
    teaser.className = 'chat-teaser';
    teaser.lang = teaserLanguage;
    const message = document.createElement('button');
    message.type = 'button';
    message.className = 'chat-teaser-message';
    message.textContent = inSpanish ? '¡Hola! ¿Tienes alguna pregunta? Escríbenos.' : 'Hi! Have a question? Chat with us.';
    message.addEventListener('click', () => setOpen(true));
    const dismiss = iconButton('chat-teaser-close', inSpanish ? 'Cerrar mensaje' : 'Dismiss message', '<path d="m6 6 12 12M18 6 6 18"/>');
    dismiss.addEventListener('click', () => {
      hideTeaser();
      launcher.focus();
    });
    teaser.append(message, dismiss);
    const position = launcher.getBoundingClientRect();
    if (position.left + position.width / 2 < window.innerWidth / 2) teaser.classList.add('chat-teaser-left');
    root.append(teaser);
    teaserTimer = setTimeout(hideTeaser, 15000);
  }

  launcher.addEventListener('click', () => setOpen(true));
  fallbackClose.addEventListener('click', () => setOpen(false));
  panel.addEventListener('load', () => {
    controlsReady = false;
    fallbackClose.hidden = false;
    if (!chatWindow.hidden) sendControls(root.activeElement === fallbackClose);
  });
  mobile.addEventListener('change', () => {
    if (controlsReady && !chatWindow.hidden) sendControls();
  });
  root.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !chatWindow.hidden) {
      event.stopPropagation();
      setOpen(false);
    }
  });
  window.addEventListener('message', (event) => {
    if (chatWindow.hidden || event.origin !== panelUrl.origin || event.source !== panel.contentWindow) return;
    if (event.data === 'sakireem-chat-controls-ready') {
      controlsReady = true;
      fallbackClose.hidden = true;
    } else if (event.data === 'sakireem-chat-close') {
      setOpen(false);
    } else if (event.data === 'sakireem-chat-language-en' || event.data === 'sakireem-chat-language-es') {
      language = event.data.slice(-2);
      memory.set('language', `${pageLanguage}>${language}`);
      panelUrl.searchParams.set('lang', language);
      panel.src = panelUrl.href;
    } else if (event.data === 'sakireem-chat-resize' && controlsReady && !mobile.matches) {
      expanded = chatWindow.classList.toggle('chat-window-expanded');
      sendControls();
    }
  });

  root.append(stylesheet);
  if (managed) {
    const theme = document.createElement('link');
    const themeUrl = new URL(panelUrl);
    themeUrl.search = new URLSearchParams({bot,asset:'launcher'});
    theme.rel = 'stylesheet';
    theme.referrerPolicy = 'origin';
    theme.href = themeUrl.href;
    root.append(theme);
  }
  root.append(chatWindow, launcher);
  document.body.append(host);

  // Keep an open chat open on the next page. On phones it fills the screen, so leave the page visible.
  if (memory.get('open') && !mobile.matches) setOpen(true, false);
  else if (script.dataset.teaser !== 'off' && !memory.get('teaser')) {
    teaserTimer = setTimeout(() => showTeaser().catch(() => {}), 4000);
  }
})();
