const menuToggle = document.querySelector('.menu-toggle');
const menuLinks = document.getElementById('primary-navigation');

function setMenuOpen(open) {
  menuToggle.setAttribute('aria-expanded', String(open));
  menuLinks.classList.toggle('is-open', open);
}

menuToggle.addEventListener('click', () => {
  setMenuOpen(menuToggle.getAttribute('aria-expanded') !== 'true');
});

menuLinks.addEventListener('click', (event) => {
  if (event.target.closest('a')) setMenuOpen(false);
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && menuToggle.getAttribute('aria-expanded') === 'true') {
    setMenuOpen(false);
    menuToggle.focus();
  }
});

/* The menu bar hides while scrolling down and returns while scrolling up. It
   stays at the top of the page, with the phone menu open, and for keyboard
   users who move into it. */
const siteHeader = document.querySelector('.site-header');
let lastScroll = window.scrollY;

window.addEventListener(
  'scroll',
  () => {
    // Phones can bounce past the top and bottom. Those moves do not count.
    const end = document.documentElement.scrollHeight - window.innerHeight;
    const scroll = Math.min(Math.max(window.scrollY, 0), end);
    const atTop = scroll <= siteHeader.offsetHeight;
    if (!atTop && Math.abs(scroll - lastScroll) < 6) return;
    const menuOpen = menuToggle.getAttribute('aria-expanded') === 'true';
    const inUse = siteHeader.querySelector(':focus-visible');
    siteHeader.classList.toggle(
      'is-hidden',
      !atTop && scroll > lastScroll && !menuOpen && !inUse,
    );
    lastScroll = scroll;
  },
  { passive: true },
);

siteHeader.addEventListener('focusin', () => siteHeader.classList.remove('is-hidden'));

/* Analytics */
const siteLanguage = document.documentElement.lang.slice(0, 2);

function track(name, details) {
  if (typeof gtag === 'function') gtag('event', name, details);
}

document.addEventListener('click', (event) => {
  const link = event.target.closest('a');
  if (!link) return;

  if (link.matches('.price-cta')) {
    track('pricing_start_now', { plan: link.dataset.plan, site_language: siteLanguage });
  } else if (link.matches('[href^="tel:"]')) {
    track('phone_click', { site_language: siteLanguage });
  } else if (link.matches('.language-link')) {
    track('language_switch', { from_language: siteLanguage, to_language: link.hreflang });
  } else if (link.dataset.portfolioProject) {
    track('portfolio_project_click', {
      project_name: link.dataset.portfolioProject,
      destination_url: link.href,
      site_language: siteLanguage,
    });
  } else if (link.matches('[href$="portfolio.html"], [href$="portafolio.html"]')) {
    track('portfolio_click', { site_language: siteLanguage });
  }
});

/* A pricing button selects its package in the contact form. The AI Chat page
   has no form, so its buttons open the home page with ?plan= in the address. */
const packageSelect = document.getElementById('selected-package');
if (packageSelect) {
  document.querySelectorAll('.price-cta').forEach((button) => {
    button.addEventListener('click', () => {
      packageSelect.value = button.dataset.plan;
    });
  });
  const plan = new URLSearchParams(location.search).get('plan');
  const option = [...packageSelect.options].find((item) => plan && item.dataset.key === plan);
  if (option) option.selected = true;
}

/* Opens the chat in the corner. If it did not load, the link goes to the
   contact form instead. */
document.querySelectorAll('.open-chat').forEach((link) => {
  link.addEventListener('click', (event) => {
    const launcher = document
      .querySelector('sakireem-chat-widget')
      ?.shadowRoot?.querySelector('.chat-launcher');
    if (!launcher) return;
    event.preventDefault();
    track('ai_chat_demo_click', { site_language: siteLanguage });
    launcher.click();
  });
});

/* The thank-you page reads sakireemLeadSubmitted. The form is emptied when
   someone returns to it after sending. */
const contactForm = document.getElementById('contact-form');
if (contactForm) {
  contactForm.addEventListener('submit', () => {
    sessionStorage.setItem('sakireemLeadSubmitted', 'true');
    sessionStorage.setItem('sakireemFormSubmitted', 'true');
  });
  window.addEventListener('pageshow', () => {
    if (sessionStorage.getItem('sakireemFormSubmitted') === 'true') {
      contactForm.reset();
      sessionStorage.removeItem('sakireemFormSubmitted');
    }
  });
}

/* Pauses and plays the example chat on the AI Chat page. */
const chatPause = document.querySelector('.chat-example-pause');
if (chatPause) {
  chatPause.addEventListener('click', () => {
    const paused = chatPause.closest('.chat-example-window').classList.toggle('is-paused');
    const { pause, play, label } = chatPause.dataset;
    chatPause.textContent = paused ? play : pause;
    chatPause.setAttribute('aria-label', `${chatPause.textContent} ${label}`);
  });
}

const currentYear = document.getElementById('current-year');
if (currentYear) currentYear.textContent = new Date().getFullYear();
