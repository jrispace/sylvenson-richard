/* ============================================================
   Sylvenson Richard — Portfolio interactions
   Author: JRiSpace | Sylvenson Richard
   ============================================================ */

/* ---------- Language switching ---------- */
const SUPPORTED_LANGUAGES = ['en', 'fr', 'ht', 'es'];
const DEFAULT_LANGUAGE = 'en';

function detectBrowserLanguage() {
  const candidates = [
    ...(navigator.languages || []),
    ...(navigator.language ? [navigator.language] : []),
  ];
  for (const candidate of candidates) {
    const base = candidate.split('-')[0].toLowerCase();
    if (SUPPORTED_LANGUAGES.includes(base)) return base;
  }
  return DEFAULT_LANGUAGE;
}

let currentLang = localStorage.getItem('lang');
if (!currentLang || !SUPPORTED_LANGUAGES.includes(currentLang)) {
  currentLang = detectBrowserLanguage();
}

function applyLang(lang) {
  const dict = I18N[lang];
  if (!dict) return;
  currentLang = lang;
  localStorage.setItem('lang', lang);
  document.documentElement.lang = lang;

  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    if (dict[key]) el.textContent = dict[key];
  });
  document.querySelectorAll('[data-i18n-ph]').forEach((el) => {
    const key = el.getAttribute('data-i18n-ph');
    if (dict[key]) el.setAttribute('placeholder', dict[key]);
  });
  document.querySelectorAll('.lang-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.lang === lang);
  });
  restartTyping();
  document.dispatchEvent(new CustomEvent('langchange', { detail: lang }));
}

document.querySelectorAll('.lang-btn').forEach((btn) => {
  btn.addEventListener('click', () => applyLang(btn.dataset.lang));
});

/* ---------- Typing effect ---------- */
let typingTimer = null;
function restartTyping() {
  if (typingTimer) clearTimeout(typingTimer);
  const words = I18N[currentLang].typing;
  const el = document.getElementById('typed');
  let wordIdx = 0, charIdx = 0, deleting = false;

  function tick() {
    const word = words[wordIdx];
    el.textContent = word.slice(0, charIdx);
    if (!deleting) {
      if (charIdx < word.length) { charIdx++; typingTimer = setTimeout(tick, 70); }
      else { deleting = true; typingTimer = setTimeout(tick, 1900); }
    } else {
      if (charIdx > 0) { charIdx--; typingTimer = setTimeout(tick, 35); }
      else { deleting = false; wordIdx = (wordIdx + 1) % words.length; typingTimer = setTimeout(tick, 350); }
    }
  }
  tick();
}

/* ---------- Navbar & mobile drawer ---------- */
const navbar = document.getElementById('navbar');
window.addEventListener('scroll', () => {
  navbar.classList.toggle('scrolled', window.scrollY > 40);
});

const navToggle = document.getElementById('navToggle');
const navLinks = document.getElementById('navLinks');
const navOverlay = document.getElementById('navOverlay');

function setDrawer(open) {
  navLinks.classList.toggle('open', open);
  navToggle.classList.toggle('open', open);
  navOverlay.classList.toggle('show', open);
  document.body.classList.toggle('nav-locked', open);
}
navToggle.addEventListener('click', () => setDrawer(!navLinks.classList.contains('open')));
navOverlay.addEventListener('click', () => setDrawer(false));
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setDrawer(false); });
navLinks.querySelectorAll('a').forEach((a) =>
  a.addEventListener('click', () => setDrawer(false))
);

/* ---------- Bottom nav scroll-spy ---------- */
const bottomItems = document.querySelectorAll('.bottom-nav-item');
const spySections = ['hero', 'about', 'services', 'work', 'contact']
  .map((id) => document.getElementById(id))
  .filter(Boolean);

function updateSpy() {
  const pos = window.scrollY + window.innerHeight * 0.35;
  let current = spySections[0];
  for (const s of spySections) {
    if (s.offsetTop <= pos) current = s;
  }
  bottomItems.forEach((it) => it.classList.toggle('active', it.dataset.section === current.id));
}
window.addEventListener('scroll', updateSpy, { passive: true });
window.addEventListener('resize', updateSpy);
updateSpy();

/* ---------- Reveal on scroll ---------- */
const revealTargets = document.querySelectorAll('.section-head, .about-grid, .exp-card, .srv-card, .process-step, .contact-grid, .pf-card');
revealTargets.forEach((el) => el.classList.add('reveal'));
const io = new IntersectionObserver(
  (entries) => entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('visible'); io.unobserve(e.target); } }),
  { threshold: 0.12 }
);
revealTargets.forEach((el) => io.observe(el));

/* ---------- Contact form (Web3Forms) ---------- */
const contactForm = document.getElementById('contactForm');
const formFeedback = document.getElementById('formFeedback');

if (contactForm) {
  contactForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const submitBtn = contactForm.querySelector('button[type="submit"]');
    const origText = submitBtn.textContent;
    submitBtn.textContent = '...';
    submitBtn.disabled = true;
    formFeedback.className = 'form-feedback';
    formFeedback.textContent = '';

    try {
      const res = await fetch('https://api.web3forms.com/submit', {
        method: 'POST',
        body: new FormData(contactForm)
      });
      const data = await res.json();

      if (res.ok && data.success !== false) {
        formFeedback.textContent = I18N[currentLang]['ct.success'] || 'Message sent!';
        formFeedback.className = 'form-feedback success';
        contactForm.reset();
      } else {
        formFeedback.textContent = (I18N[currentLang]['ct.error'] || 'Error: ') + (data.message || '');
        formFeedback.className = 'form-feedback error';
      }
    } catch {
      formFeedback.textContent = I18N[currentLang]['ct.error'] || 'Something went wrong. Please try again.';
      formFeedback.className = 'form-feedback error';
    }

    submitBtn.textContent = origText;
    submitBtn.disabled = false;
  });
}

/* ---------- Init ---------- */
applyLang(currentLang);

/* ------------------------------------------------------------
   Catalogue — books and songs are generated by scripts/fetch-*.py
   and rendered here at runtime. No data is hard-coded in the HTML.
   ------------------------------------------------------------ */
const catalogue = { books: null, songs: null };

function tr(key, vars) {
  const dict = (I18N[currentLang] || I18N.en) || {};
  let out = dict[key] || (I18N.en && I18N.en[key]) || key;
  if (vars) Object.keys(vars).forEach((k) => { out = out.replace('{' + k + '}', vars[k]); });
  return out;
}

function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  return node;
}

function icon(pathD) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', pathD);
  p.setAttribute('fill', 'currentColor');
  svg.appendChild(p);
  return svg;
}

/* ---------- Books ---------- */
function renderBooks() {
  const grid = document.getElementById('booksGrid');
  if (!grid || !catalogue.books || !catalogue.books.length) return;

  grid.textContent = '';
  catalogue.books.forEach((b) => {
    const card = el('article', 'book-card');

    const coverLink = el('a', 'book-cover');
    coverLink.href = b.url;
    coverLink.target = '_blank';
    coverLink.rel = 'noopener noreferrer';
    coverLink.setAttribute('aria-label', b.title + ' — Amazon');
    if (b.cover) {
      const img = el('img');
      img.src = b.cover;
      img.alt = b.title;
      img.loading = 'lazy';
      img.width = 625;
      img.height = 1000;
      coverLink.appendChild(img);
    }
    card.appendChild(coverLink);

    const body = el('div', 'book-body');
    const badgeBits = [tr('bk.kindle')];
    if (b.language) badgeBits.push(b.language);
    body.appendChild(el('span', 'book-badge', badgeBits.filter(Boolean).join(' · ')));
    body.appendChild(el('h3', 'book-title', b.title.replace(/\s*\((French|English|Spanish) Edition\)\s*$/i, '')));
    if (b.description) body.appendChild(el('p', 'book-sub', b.description));

    const meta = el('ul', 'book-meta');
    if (b.pages) meta.appendChild(el('li', null, tr('bk.pages', { n: b.pages })));
    if (b.language) meta.appendChild(el('li', null, b.language));
    if (b.price) meta.appendChild(el('li', null, (b.currency || '') + b.price));
    if (meta.children.length) body.appendChild(meta);

    const buy = el('a', 'btn btn-primary book-buy');
    buy.href = b.url;
    buy.target = '_blank';
    buy.rel = 'noopener noreferrer';
    buy.appendChild(el('span', null, tr('bk.buy')));
    const arrow = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    arrow.setAttribute('viewBox', '0 0 24 24');
    arrow.setAttribute('width', '16');
    arrow.setAttribute('height', '16');
    arrow.setAttribute('fill', 'none');
    arrow.setAttribute('stroke', 'currentColor');
    arrow.setAttribute('stroke-width', '2');
    [['M7 17 17 7'], ['M9 7h8v8']].forEach(([d]) => {
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', d);
      arrow.appendChild(path);
    });
    buy.appendChild(arrow);
    body.appendChild(buy);

    card.appendChild(body);
    grid.appendChild(card);
  });
  grid.dataset.synced = '1';
}

/* ---------- Songs ---------- */
const previewAudio = new Audio();
previewAudio.preload = 'none';
let playingId = null;

function setPlaying(id) {
  playingId = id;
  document.querySelectorAll('.song-card').forEach((card) => {
    const on = card.dataset.songId === id;
    card.classList.toggle('is-playing', on);
    const btn = card.querySelector('.song-play');
    if (btn) btn.setAttribute('aria-label', on ? tr('sg.pause') : tr('sg.listen'));
  });
}

previewAudio.addEventListener('ended', () => setPlaying(null));
previewAudio.addEventListener('pause', () => { if (previewAudio.ended === false && playingId) { /* keep state until explicit stop */ } });

function togglePreview(song, card) {
  if (!song.preview) return;
  if (playingId === song.id && !previewAudio.paused) {
    previewAudio.pause();
    setPlaying(null);
    return;
  }
  previewAudio.pause();
  previewAudio.src = song.preview;
  previewAudio.play().then(() => setPlaying(song.id)).catch(() => setPlaying(null));
}


function isExcludedSong(song) {
  const normalize = (value) => String(value ?? '').normalize('NFKD')
    .replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const title = normalize(song.title);
  const credited = [song.artist, song.artists, song.credits, song.album, song.title];
  return String(song.id) === '1332065887'
    || title === 'vivate la vida' || title.startsWith('vivate la vida feat ')
    || credited.some((value) => /\b(?:kerencia|querencia)\s+(?:borgelin|bojelin)\b/.test(normalize(value)));
}

function renderSongs() {
  const grid = document.getElementById('songsGrid');
  if (!grid || !catalogue.songs || !catalogue.songs.length) return;

  grid.textContent = '';
  catalogue.songs.filter((s) => !isExcludedSong(s)).forEach((s) => {
    const card = el('article', 'song-card');
    card.dataset.songId = s.id;

    const art = el('div', 'song-art');
    if (s.art) {
      const img = el('img');
      img.src = s.art;
      img.alt = s.title + ' — ' + s.artist;
      img.loading = 'lazy';
      img.width = 600;
      img.height = 600;
      art.appendChild(img);
    }
    if (s.preview) {
      const btn = el('button', 'song-play');
      btn.type = 'button';
      btn.setAttribute('aria-label', tr('sg.listen'));
      const play = icon('M8 5v14l11-7z');
      play.classList.add('ico-play');
      const pause = icon('M6 5h4v14H6zM14 5h4v14h-4z');
      pause.classList.add('ico-pause');
      btn.appendChild(play);
      btn.appendChild(pause);
      btn.addEventListener('click', () => togglePreview(s, card));
      art.appendChild(btn);
    }
    card.appendChild(art);

    card.appendChild(el('h3', 'song-title', s.title));
    card.appendChild(el('p', 'song-artist', s.artist));

    const foot = el('div', 'song-foot');
    foot.appendChild(el('span', 'song-year', (s.released || '').slice(0, 4) || (s.genre || '')));
    const platformNames = { apple: 'Apple Music', deezer: 'Deezer', spotify: 'Spotify' };
    const available = s.links && Object.keys(s.links).length ? s.links : { apple: s.url };
    const services = el('div', 'song-services');
    for (const platform of Object.keys(platformNames)) {
      const url = available[platform];
      if (!url) continue;
      const link = el('a', 'song-link', platformNames[platform]);
      link.href = url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', '0 0 24 24');
      svg.setAttribute('aria-hidden','true');
      if (platform === 'spotify') {
        const logo = document.querySelector('a.social-icon[aria-label="Spotify"] svg');
        if (logo) {
          const mark = logo.cloneNode(true);
          mark.classList.add('spotify-symbol');
          mark.setAttribute('aria-hidden','true');
          link.prepend(mark);
        }
      } else {
        svg.setAttribute('fill', 'none');
        svg.setAttribute('stroke', 'currentColor');
        svg.setAttribute('stroke-width', '2');
        const arrow = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        arrow.setAttribute('d', 'M7 17 17 7');
        svg.appendChild(arrow);
        link.appendChild(svg);
      }
      services.appendChild(link);
    }
    if (services.children.length) foot.appendChild(services);
    card.appendChild(foot);
    grid.appendChild(card);
  });
  grid.dataset.synced = '1';
  if (playingId) setPlaying(playingId);
}

async function loadCatalogue() {
  try {
    const res = await fetch('books.json', { cache: 'no-store' });
    if (res.ok) { const d = await res.json(); catalogue.books = d.books || []; renderBooks(); }
  } catch { /* keep the static fallback card */ }

  const rawBase = 'https://raw.githubusercontent.com/jrispace/sylvenson-richard/main/';
  try {
    const res = await fetch('songs.json', { cache: 'no-store' });
    if (res.ok) { const d = await res.json(); catalogue.songs = d.songs || []; renderSongs(); }
  } catch { /* try the live catalogue below */ }
  try {
    // GitHub Actions can update this public feed without waiting for a Pages rebuild.
    const res = await fetch(rawBase + 'songs.json', { cache: 'no-store', signal: AbortSignal.timeout(5000) });
    if (!res.ok) return;
    const data = await res.json();
    if (!Array.isArray(data.songs)) return;
    catalogue.songs = data.songs.map((song) => ({
      ...song,
      art: /^songs\/[0-9]+\.jpg$/.test(song.art || '') ? rawBase + song.art : song.art,
    }));
    renderSongs();
  } catch { /* keep the last published local catalogue */ }
}

document.addEventListener('langchange', () => {
  if (catalogue.books && catalogue.books.length) renderBooks();
  if (catalogue.songs && catalogue.songs.length) renderSongs();
});

loadCatalogue();

/* ============================================================
   WhatsApp screening chat — pre-qualify before the thread opens
   Mirrored from Code Studio. JRiSpace | Sylvenson Richard
   ============================================================ */
(function () {
  'use strict';
  var WA = 'https://wa.me/50938248175';
  var STEPS = [
    { key: 'name',     ask: 'chat.q1', type: 'text',   required: true },
    { key: 'email',    ask: 'chat.q2', type: 'email',  required: true, withName: true },
    { key: 'business', ask: 'chat.q3', type: 'text',   required: false },
    { key: 'sector',   ask: 'chat.q4', type: 'choice', options: 's' },
    { key: 'need',     ask: 'chat.q5', type: 'choice', options: 'n' }
  ];

  var transcript = [], step = 0, answers = {}, busy = false, finished = false;
  var overlay = document.getElementById('chatOverlay');
  if (!overlay) return; // chat markup not present — nothing to wire
  var body = document.getElementById('chatBody'),
      input = document.getElementById('chatText'),
      chips = document.getElementById('chatChips'),
      stepLabel = document.getElementById('chatStep'),
      bar = document.getElementById('chatBar');

  function $(id) { return document.getElementById(id); }
  function T(key, vars) { return tr(key, vars); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }

  function bubble(role, text) {
    var d = document.createElement('div');
    d.className = 'msg ' + role;
    d.innerHTML = esc(text).replace(/\n/g, '<br>');
    body.appendChild(d);
    body.scrollTop = body.scrollHeight;
    return d;
  }
  function typing() {
    var d = document.createElement('div');
    d.className = 'typing';
    d.innerHTML = '<i></i><i></i><i></i>';
    body.appendChild(d);
    body.scrollTop = body.scrollHeight;
    return d;
  }
  function push(entry) {
    transcript.push(entry);
    bubble(entry.role, entry.text);
  }
  function progress() {
    var done = Math.min(step, STEPS.length);
    stepLabel.textContent = T('chat.step', { n: Math.min(step + 1, STEPS.length), total: STEPS.length });
    bar.style.width = Math.round(done / STEPS.length * 100) + '%';
  }
  function askNext() {
    if (step >= STEPS.length) return finish();
    var s = STEPS[step];
    var vars = s.withName ? { name: (answers.name || '').split(' ')[0] || answers.name || '' } : null;
    var text = T(s.ask, vars);
    busy = true;
    var t = typing();
    setTimeout(function () {
      t.remove();
      push({ role: 'bot', key: s.ask, vars: vars, text: text });
      busy = false;
      renderChips(s);
      progress();
      requestAnimationFrame(function () { body.scrollTop = body.scrollHeight; });
      input.focus();
    }, 420);
  }
  function renderChips(s) {
    chips.textContent = '';
    if (!s || s.type !== 'choice') return;
    for (var i = 1; i <= 8; i++) {
      var k = 'chat.' + s.options + i, v = T(k);
      if (v === k) break;
      (function (label) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'chip';
        b.textContent = label;
        b.addEventListener('click', function () { answer(label); });
        chips.appendChild(b);
      })(v);
    }
  }
  function composeMessage() {
    var a = answers, L = [];
    L.push("Hi! I'm coming from Sylvenson Richard's portfolio.");
    L.push('');
    L.push('Name: ' + (a.name || '—'));
    L.push('Email: ' + (a.email || '—'));
    L.push('Business: ' + (a.business || '—'));
    L.push('Sector: ' + (a.sector || '—'));
    L.push('Need: ' + (a.need || '—'));
    return L.join('\n');
  }
  function finish() {
    finished = true;
    var text = composeMessage();
    var box = document.createElement('div');
    box.className = 'msg bot';
    box.style.maxWidth = '96%';
    var head = document.createElement('div');
    head.style.marginBottom = '8px';
    head.textContent = T('chat.summary');
    var pre = document.createElement('div');
    pre.className = 'chat-summary';
    pre.textContent = text;
    var actions = document.createElement('div');
    actions.className = 'chat-actions';
    var open = document.createElement('a');
    open.className = 'chat-btn go';
    open.id = 'chatOpen';
    open.href = WA + '?text=' + encodeURIComponent(text);
    open.target = '_blank';
    open.rel = 'noopener noreferrer';
    open.textContent = T('chat.open');
    open.addEventListener('click', function () { setTimeout(close, 400); });
    var again = document.createElement('button');
    again.type = 'button';
    again.className = 'chat-btn';
    again.id = 'chatAgain';
    again.textContent = T('chat.restart');
    again.addEventListener('click', function () { reset(); });
    actions.appendChild(open);
    actions.appendChild(again);
    box.appendChild(head);
    box.appendChild(pre);
    box.appendChild(actions);
    body.appendChild(box);
    body.scrollTop = body.scrollHeight;
    chips.textContent = '';
    input.disabled = true;
    stepLabel.textContent = T('chat.step', { n: STEPS.length, total: STEPS.length });
    bar.style.width = '100%';
  }
  function answer(value) {
    if (busy || finished) return;
    var s = STEPS[step];
    if (!s) return;
    var v = String(value == null ? '' : value)
      .replace(/[\u0000-\u001f\u007f]/g, ' ')
      .trim()
      .slice(0, 300);
    if (s.type === 'email' && v && !/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(v)) {
      push({ role: 'user', text: v });
      push({ role: 'bot', text: T('chat.badEmail') });
      input.value = '';
      return;
    }
    if (s.required && !v) return;
    answers[s.key] = v || '—';
    input.value = '';
    push({ role: 'user', text: v || T('chat.skip') });
    step++;
    askNext();
  }
  function reset() {
    transcript = []; answers = {}; step = 0; busy = false; finished = false;
    body.textContent = ''; chips.textContent = '';
    input.disabled = false; input.value = '';
    push({ role: 'bot', key: 'chat.intro', text: T('chat.intro') });
    progress();
    askNext();
  }
  function openChat() {
    overlay.hidden = false;
    document.body.style.overflow = 'hidden';
    reset();
    setTimeout(function () { input.focus(); }, 60);
  }
  function close() {
    overlay.hidden = true;
    document.body.style.overflow = '';
  }

  // Wire openers: floating button, promo CTA, and the four service cards
  var floatBtn = $('waFloat');
  if (floatBtn) floatBtn.addEventListener('click', openChat);
  var promoBtn = $('promoWaBtn');
  if (promoBtn) promoBtn.addEventListener('click', openChat);
  document.querySelectorAll('.svc a').forEach(function (el) {
    el.addEventListener('click', function (e) { e.preventDefault(); openChat(); });
  });

  $('chatForm').addEventListener('submit', function (e) { e.preventDefault(); if (!busy && !finished) answer(input.value); });
  $('chatClose').addEventListener('click', close);
  overlay.addEventListener('click', function (e) { if (e.target === overlay) close(); });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !overlay.hidden) close();
  });

  // Keep the chat chrome translated; re-render non-final transcript on language switch
  document.addEventListener('langchange', function () {
    $('chatStatus').textContent = T('chat.status');
    $('chatTitle').textContent = T('chat.head');
    input.placeholder = T('chat.ph');
    $('waLabel').textContent = T('wa.label');
    if (overlay.hidden || finished) return;
    body.textContent = '';
    transcript.forEach(function (m) { bubble(m.role, m.key ? T(m.key, m.vars) : m.text); });
    var s = STEPS[Math.min(step, STEPS.length - 1)];
    renderChips(step < STEPS.length ? s : null);
    progress();
  });
})();

const paymentTrigger = document.getElementById('payment-trigger');
const paymentDialog = document.getElementById('payment-options');
if (paymentTrigger && typeof paymentDialog?.showModal === 'function') {
  paymentTrigger.setAttribute('aria-haspopup', 'dialog');
  const isOnPaymentBackdrop = (event) => {
    if (event.target !== paymentDialog) return false;
    const { left, top, right, bottom } = paymentDialog.getBoundingClientRect();
    return event.clientX < left || event.clientX >= right ||
      event.clientY < top || event.clientY >= bottom;
  };
  let paymentStartedOutside = false;
  paymentDialog.addEventListener('pointerdown', (event) => {
    paymentStartedOutside = event.isPrimary && isOnPaymentBackdrop(event);
  });
  paymentDialog.addEventListener('pointercancel', () => {
    paymentStartedOutside = false;
  });
  paymentDialog.addEventListener('click', (event) => {
    if (paymentStartedOutside && isOnPaymentBackdrop(event)) paymentDialog.close();
    paymentStartedOutside = false;
  });
  paymentTrigger.addEventListener('click', (event) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (!paymentDialog.open) paymentDialog.showModal();
  });
}

const interacCopy = document.getElementById('interac-copy');
const interacEmail = document.getElementById('interac-email');
const interacNotice = document.getElementById('interac-status');
if (interacCopy && interacEmail && interacNotice && navigator.clipboard?.writeText) {
  const [copied, copyError] = interacNotice.children;
  interacCopy.hidden = false;
  interacCopy.addEventListener('click', async () => {
    copied.hidden = true;
    copyError.hidden = true;
    try {
      await navigator.clipboard.writeText(interacEmail.textContent.trim());
      copied.hidden = false;
    } catch {
      copyError.hidden = false;
    }
  });
}
