/* Makes the copied poster page work again without HelloPrint's own scripts.
   - Site chrome (header, menu, search, footer, newsletter, chat, links to other pages)
     looks the same but does nothing.
   - Everything that belongs to the poster page works: gallery, tabs, accordions, all
     configurator steps with live prices, info pop-ups, FAQ, reviews slider.
   Prices: the quantity price list is read from the page (A2, 135 g/m² gloss, single-sided,
   as shown on 17 Dec 2026); other sizes and materials are estimated with simple factors. */
window.XShop = (function () {
  'use strict';

  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const NBSP = ' ';
  const money = (v) => '€' + NBSP + v.toLocaleString('nl-NL', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const cm = (v) => String(Math.round(v * 10) / 10).replace('.', ',');

  // ---------------------------------------------------------------- product data
  // portrait width x height in cm
  const FORMATS = {
    a4: { label: 'A4', cm: [21, 29.7] },
    a3: { label: 'A3', cm: [29.7, 42] },
    a2: { label: 'A2', cm: [42, 59.4] },
    a1: { label: 'A1', cm: [59.4, 84.1] },
    a0: { label: 'A0', cm: [84.1, 118.9] },
    b2: { label: 'B2', cm: [50, 70] },
    b1: { label: 'B1', cm: [70, 100] },
    abri: { label: 'Abri', cm: [118.9, 175] },
    '40x60cm': { label: '40×60', cm: [40, 60] },
    '60x80cm': { label: '60×80', cm: [60, 80] },
    '80x120cm': { label: '80×120', cm: [80, 120] },
    '120x160cm': { label: '120×160', cm: [120, 160] },
  };
  const ORDER = ['a4', 'a3', 'a2', 'a1', 'a0', 'b2', 'b1', 'abri', '40x60cm', '60x80cm', '80x120cm', '120x160cm'];

  // Glanzend is HelloPrint's real list; the other material types are demo stand-ins.
  const MATERIALS = {
    gloss: [['135ggloss', '135 g/m² Glans', 1], ['170ggloss', '170 g/m² Glans', 1.298, true], ['250g', '250 g/m² Glans', 1.597]],
    matt: [['135gsilk', '135 g/m² Silk mat', 1.02], ['170gsilk', '170 g/m² Silk mat', 1.31, true], ['250gsilk', '250 g/m² Silk mat', 1.62]],
    outdoor: [['115gblueback', '115 g/m² Blueback', 0.94, true], ['200mu', '200 µm Waterbestendig', 2.35], ['510gpvc', '510 g/m² PVC', 3.1]],
    eco: [['120grecycled', '120 g/m² Gerecycled', 1.08, true], ['170grecycled', '170 g/m² Gerecycled', 1.36]],
    writable: [['120goffset', '120 g/m² Offset', 0.98, true], ['170goffset', '170 g/m² Offset', 1.25]],
    special: [['250gmetallic', '250 g/m² Metallic', 2.1, true], ['300gpearl', '300 g/m² Parelmoer', 2.4]],
    fluorescent: [['90gneonyellow', 'Neon geel 90 g/m²', 1.7, true], ['90gneonpink', 'Neon roze 90 g/m²', 1.7], ['90gneonorange', 'Neon oranje 90 g/m²', 1.7]],
  };
  const TURNAROUND_EXTRA = { days5: 0, days3: 5, days1: 10 };

  const state = { size: 'a2', shape: 'portrait', appearance: 'gloss', material: '135ggloss', finishing: 'nofinishing', printingoptions: 'ss', printrun: '50', turnaround: 'days5' };
  const BASE = {}; // qty -> price for the reference configuration
  const listeners = [];

  // ---------------------------------------------------------------- helpers
  function keyOf(anchor) {
    const t = anchor.getAttribute('data-testid') || '';
    const m = t.match(/^pdp-option-([a-z]+)-/);
    if (!m) return null;
    return m[1] === 'materialappearance' ? 'appearance' : m[1];
  }
  // state key -> the name the page uses in its test ids
  function tid(key) {
    return key === 'appearance' ? 'materialappearance' : key;
  }
  function parsePrice(text) {
    return parseFloat(text.replace(/[^\d,]/g, '').replace(',', '.'));
  }
  function sizeCm(s) {
    s = s || state;
    const [w, h] = FORMATS[s.size].cm;
    return s.shape === 'landscape' ? [h, w] : [w, h];
  }
  function materialRow(s) {
    s = s || state;
    const list = MATERIALS[s.appearance] || MATERIALS.gloss;
    return list.find((m) => m[0] === s.material) || list[0];
  }
  function factor(s) {
    const [w, h] = FORMATS[s.size].cm;
    const area = (w * h) / (42 * 59.4);
    const sizeF = s.size === 'a2' ? 1 : 0.35 + 0.65 * Math.pow(area, 0.85);
    const matF = materialRow(s)[2];
    const finF = s.finishing === 'nofinishing' ? 1 : 1.45;
    const sideF = s.printingoptions === 'ds' ? 1.32 : 1;
    return sizeF * matF * finF * sideF;
  }
  function price(s, qty) {
    s = Object.assign({}, state, s || {});
    const base = BASE[qty || s.printrun];
    if (base == null) return 0;
    const f = factor(s);
    if (Math.abs(f - 1) < 1e-9) return base;
    return Math.max(4.99, Math.round(base * f * 10) / 10 - 0.01);
  }
  function total(s) {
    s = Object.assign({}, state, s || {});
    return price(s) + (TURNAROUND_EXTRA[s.turnaround] || 0);
  }
  function describe(s) {
    s = s || state;
    const [w, h] = sizeCm(s);
    return {
      size: FORMATS[s.size].label,
      dims: `${cm(w)} × ${cm(h)} cm`,
      shape: s.shape === 'landscape' ? 'Liggend' : 'Staand',
      material: materialRow(s)[1],
      qty: Number(s.printrun).toLocaleString('nl-NL'),
    };
  }
  function flash(el) {
    if (!el) return;
    el.classList.remove('x-flash');
    void el.offsetWidth; // restart the animation
    el.classList.add('x-flash');
  }
  let toastTimer;
  function toast(msg) {
    const t = $('#x-toast');
    t.textContent = msg;
    t.classList.add('is-shown');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('is-shown'), 3200);
  }

  // ---------------------------------------------------------------- dead site chrome
  function killChrome() {
    const dead = ['header', '.footer-container', '.sku-breadcrumbs__wrapper', '.usp-bar__trustpilot',
      '.category-sku__container--need-help', '.sku-quote', '.home-block-a', '.home-block-s',
      '.button--canva', '.x-chat-bubble'];
    dead.forEach((sel) => $$(sel).forEach((el) => {
      el.classList.add('x-dead');
      $$('a, button, input, select, textarea, [tabindex]', el).forEach((f) => f.setAttribute('tabindex', '-1'));
    }));
    // never leave the page
    document.addEventListener('click', (e) => {
      const a = e.target.closest('a');
      if (a) e.preventDefault();
    }, true);
    document.addEventListener('submit', (e) => e.preventDefault(), true);
  }

  // ---------------------------------------------------------------- gallery
  let showSlide = () => {};
  function gallery() {
    const root = $('#sku-carousel');
    if (!root) return;
    const list = $('.slick-list', root);
    const track = $('.slick-track', root);
    const slides = $$('.sku-carousel__item', root);
    list.style.height = '';
    track.style.width = '100%';
    track.style.position = 'relative';
    slides.forEach((s, i) => {
      Object.assign(s.style, { width: '100%', left: '0', top: '0', position: i === 0 ? 'relative' : 'absolute', transition: 'opacity .35s ease' });
    });
    const thumbList = $('.sku-carousel__thumbs .slick-list');
    const thumbTrack = $('.sku-carousel__thumbs .slick-track');
    const thumbs = $$('.sku-carousel__thumbs .sku-carousel__thumb');
    let cur = 0;
    showSlide = (i) => {
      cur = (i + slides.length) % slides.length;
      slides.forEach((s, k) => {
        s.style.opacity = k === cur ? '1' : '0';
        s.style.zIndex = k === cur ? '999' : '998';
        s.classList.toggle('slick-current', k === cur);
        s.classList.toggle('slick-active', k === cur);
        s.setAttribute('aria-hidden', k === cur ? 'false' : 'true');
      });
      thumbs.forEach((t, k) => t.classList.toggle('slick-current', k === cur));
      if (thumbList && thumbTrack && thumbs.length) {
        const step = thumbs[0].getBoundingClientRect().width + parseFloat(getComputedStyle(thumbs[0]).marginRight || 0);
        const maxShift = Math.max(0, thumbs.length * step - thumbList.clientWidth);
        const shift = Math.min(maxShift, Math.max(0, cur * step - (thumbList.clientWidth - step) / 2));
        thumbTrack.style.transition = 'transform .3s ease';
        thumbTrack.style.width = thumbs.length * step + 'px';
        thumbTrack.style.transform = `translate3d(${-shift}px,0,0)`;
      }
    };
    $('.slick-arrow--prev', root).addEventListener('click', () => showSlide(cur - 1));
    $('.slick-arrow--next', root).addEventListener('click', () => showSlide(cur + 1));
    thumbs.forEach((t, k) => t.addEventListener('click', () => showSlide(k)));
    // swipe on touch screens
    let sx = null;
    root.addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; }, { passive: true });
    root.addEventListener('touchend', (e) => {
      if (sx == null) return;
      const dx = e.changedTouches[0].clientX - sx;
      if (Math.abs(dx) > 40) showSlide(cur + (dx < 0 ? 1 : -1));
      sx = null;
    });
    showSlide(0);
  }
  function showSizeSlide(size) {
    const slides = $$('#sku-carousel .sku-carousel__item');
    const i = slides.findIndex((s) => s.getAttribute('data-mapped-attr') === 'size' && s.getAttribute('data-mapped-value') === size);
    if (i >= 0) showSlide(i);
  }

  // ---------------------------------------------------------------- accordions, tabs, FAQ, reviews
  function accordions() {
    $$('.sku-accordion__toggler').forEach((dt) => {
      dt.style.cursor = 'pointer';
      dt.addEventListener('click', () => {
        const open = !dt.classList.contains('sku-accordion__toggler--opened');
        dt.classList.toggle('sku-accordion__toggler--opened', open);
        const dd = dt.nextElementSibling;
        if (dd) dd.style.display = open ? 'block' : 'none';
      });
    });
    const ids = ['description', 'specs', 'design-guidelines', 'ordering-process'];
    $$('.sku-navigation__item').forEach((a, i) => a.addEventListener('click', (e) => {
      e.preventDefault();
      const dt = document.getElementById(ids[i]);
      if (!dt) return;
      if (!dt.classList.contains('sku-accordion__toggler--opened')) dt.click();
      const y = dt.getBoundingClientRect().top + window.scrollY - 90;
      window.scrollTo({ top: y, behavior: 'smooth' });
    }));
    $$('.home-block-v__faq--collapsible .home-block-v__faq-question').forEach((q) => {
      q.setAttribute('role', 'button');
      q.setAttribute('tabindex', '0');
      const toggle = () => q.parentElement.classList.toggle('x-open');
      q.addEventListener('click', toggle);
      q.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } });
    });
    $$('.x-tp-slider').forEach((sl) => {
      const track = $('.x-tp-track', sl);
      const prev = $('.x-tp-arrow--prev', sl);
      const next = $('.x-tp-arrow--next', sl);
      const update = () => {
        prev.disabled = track.scrollLeft < 4;
        next.disabled = track.scrollLeft + track.clientWidth > track.scrollWidth - 4;
      };
      const by = () => ($('.x-tp-card', track).getBoundingClientRect().width + 20);
      prev.addEventListener('click', () => track.scrollBy({ left: -by(), behavior: 'smooth' }));
      next.addEventListener('click', () => track.scrollBy({ left: by(), behavior: 'smooth' }));
      track.addEventListener('scroll', update, { passive: true });
      window.addEventListener('resize', update);
      update();
    });
  }

  // ---------------------------------------------------------------- info pop-ups
  function infoModals() {
    const modal = $('#x-info-modal');
    const body = $('.x-info__body', modal);
    $$('.tooltip-hint').forEach((a) => a.addEventListener('click', (e) => {
      e.preventDefault();
      const src = document.getElementById((a.getAttribute('href') || '').slice(1));
      if (!src) return;
      body.innerHTML = '';
      body.appendChild(src.cloneNode(true)).removeAttribute('id');
      openModal(modal);
    }));
  }

  // ---------------------------------------------------------------- modals (shared with ar.js)
  let lastFocus = null;
  function openModal(modal) {
    lastFocus = document.activeElement;
    modal.classList.add('is-open');
    modal.setAttribute('aria-hidden', 'false');
    document.body.classList.add('x-modal-open');
    const close = $('.x-close', modal);
    if (close) setTimeout(() => close.focus({ preventScroll: true }), 50);
  }
  function closeModal(modal) {
    modal.classList.remove('is-open');
    modal.setAttribute('aria-hidden', 'true');
    if (!$('.x-modal.is-open')) document.body.classList.remove('x-modal-open');
    modal.dispatchEvent(new CustomEvent('x:closed'));
    if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
  }
  function modalBasics() {
    $$('.x-modal').forEach((m) => {
      m.addEventListener('click', (e) => { if (e.target === m) closeModal(m); });
      $$('.x-close', m).forEach((b) => b.addEventListener('click', () => closeModal(m)));
    });
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      const open = $$('.x-modal.is-open').pop();
      if (open) closeModal(open);
    });
  }

  // ---------------------------------------------------------------- configurator
  function step(key) {
    return $$('.sku-step').filter((s) => $(`[data-testid^="pdp-option-${tid(key)}-"]`, s));
  }

  function readInitialState() {
    // quantity buttons have no test id on the live page; give them one like the other steps
    $$('.sku-step.printrun .sku-step__option-item').forEach((a) => {
      if (!a.getAttribute('data-testid')) a.setAttribute('data-testid', `pdp-option-printrun-${a.getAttribute('data-value')}`);
    });
    $$('.sku-step__option--active > .sku-step__option-item').forEach((a) => {
      const k = keyOf(a);
      if (k && k in state) state[k] = a.getAttribute('data-value');
    });
    step('printrun').forEach((s) => $$('.sku-step__option-item', s).forEach((a) => {
      const p = $('.price__value', a);
      if (p) BASE[a.getAttribute('data-value')] = parsePrice(p.textContent);
    }));
  }

  function setActive(key, value) {
    $$(`[data-testid^="pdp-option-${tid(key)}-"]`).forEach((a) => {
      const li = a.closest('.sku-step__option');
      const on = a.getAttribute('data-value') === value;
      li.classList.toggle('sku-step__option--active', on);
      if (on) {
        const label = a.getAttribute('data-value-name') || a.getAttribute('title') || $('.option-item__text', a)?.textContent;
        // material type pills sit in a step inside a step: climb until a label is found
        let host = a.closest('.sku-step');
        let sel = null;
        while (host && !(sel = $('.selected-attribute', host))) host = host.parentElement && host.parentElement.closest('.sku-step');
        if (sel && label) {
          sel.textContent = label.trim();
          sel.setAttribute('data-selected-value-name', label.trim());
        }
      }
    });
    if (key === 'printrun') {
      step('printrun').forEach((s) => {
        const sel = $('.sku-step__title-text', s);
        if (sel) sel.textContent = Number(value).toLocaleString('nl-NL');
      });
    }
  }

  function rebuildMaterials() {
    const list = MATERIALS[state.appearance] || MATERIALS.gloss;
    step('material').forEach((s) => {
      const ul = $('.sku-step__options', s);
      const lis = $$('.sku-step__option', ul);
      const template = lis[0];
      lis.forEach((li) => li.remove());
      list.forEach(([value, name, , recommended]) => {
        const li = template.cloneNode(true);
        li.className = 'sku-step__option' + (recommended ? ' sku-step__option--is-recommended' : '');
        const a = $('.sku-step__option-item', li);
        a.setAttribute('data-value', value);
        a.setAttribute('data-value-name', name);
        a.setAttribute('title', name);
        a.setAttribute('data-testid', `pdp-option-material-${value}`);
        const txt = $('.option-item__text', li);
        if (txt) txt.textContent = name;
        const img = $('img', li);
        if (img) img.alt = name;
        $$('.sku-step__option--recommended-label', li).forEach((r) => r.remove());
        if (recommended) {
          const lab = document.createElement('div');
          lab.className = 'sku-step__option--recommended-label';
          lab.innerHTML = '<span class="sku-step__option--recommended-label-text">Aanbevolen</span>';
          li.appendChild(lab);
        }
        a.addEventListener('click', onOptionClick);
        ul.appendChild(li);
      });
    });
    state.material = list[0][0];
  }

  function updatePrices() {
    // material cards show the price at the current quantity
    $$('[data-testid^="pdp-option-material-"]').forEach((a) => {
      const p = $('.price__value', a);
      if (p) p.textContent = money(price({ material: a.getAttribute('data-value') }));
    });
    // quantity list
    $$('[data-testid^="pdp-option-printrun-"]').forEach((a) => {
      const p = $('.price__value', a);
      if (p) p.textContent = money(price({}, a.getAttribute('data-value')));
    });
    const tot = $('.sku-total-price__value');
    if (tot) {
      const next = money(total());
      if (tot.textContent.trim() !== next) {
        tot.textContent = next;
        flash(tot);
      }
    }
  }

  function set(key, value, opts) {
    opts = opts || {};
    if (!(key in state) || value == null) return;
    state[key] = String(value);
    if (key === 'appearance') {
      rebuildMaterials();
      setActive('appearance', state.appearance);
      setActive('material', state.material);
    } else {
      setActive(key, state[key]);
    }
    if (key === 'size') {
      revealIfHidden('size', state.size);
      if (!opts.silentGallery) showSizeSlide(state.size);
    }
    if (key === 'printrun') revealIfHidden('printrun', state.printrun);
    updatePrices();
    listeners.forEach((fn) => fn(Object.assign({}, state), key));
  }

  function onOptionClick(e) {
    e.preventDefault();
    const a = e.currentTarget;
    const k = keyOf(a);
    if (k) set(k, a.getAttribute('data-value'));
  }

  function revealIfHidden(key, value) {
    $$(`[data-testid="pdp-option-${key}-${value}"]`).forEach((a) => a.closest('.sku-step__option').classList.remove('sku-step__option--hidden'));
  }

  function showMore() {
    // "+9" formats
    $$('.sku-step__option--show-more').forEach((more) => {
      const ul = more.parentElement;
      const extra = $$('.sku-step__option--hidden', ul);
      extra.forEach((li) => li.setAttribute('data-x-more', ''));
      const btn = $('.show-more__btn', more);
      const img = $('.show-more__img-wrapper', more);
      let open = false;
      more.style.cursor = 'pointer';
      more.addEventListener('click', () => {
        open = !open;
        $$('[data-x-more]', ul).forEach((li) => {
          if (!li.classList.contains('sku-step__option--active')) li.classList.toggle('sku-step__option--hidden', !open);
        });
        btn.textContent = open ? btn.getAttribute('data-less') : btn.getAttribute('data-more');
        if (img) img.style.visibility = open ? 'hidden' : '';
        ul.appendChild(more);
      });
    });
    // "Toon alle oplages"
    $$('.sku-step__show-more').forEach((wrap) => {
      const s = wrap.closest('.sku-step');
      const extra = $$('.sku-step__option--hidden', s);
      extra.forEach((li) => li.setAttribute('data-x-more', ''));
      const btn = $('.show-more__btn', wrap);
      let open = false;
      btn.style.cursor = 'pointer';
      btn.addEventListener('click', () => {
        open = !open;
        $$('[data-x-more]', s).forEach((li) => {
          if (!li.classList.contains('sku-step__option--active')) li.classList.toggle('sku-step__option--hidden', !open);
        });
        btn.textContent = open ? btn.getAttribute('data-less') : btn.getAttribute('data-more');
      });
    });
  }

  function configurator() {
    readInitialState();
    $$('.sku-step__option-item').forEach((a) => {
      if (keyOf(a)) a.addEventListener('click', onOptionClick);
    });
    showMore();
    const order = $('[data-testid="pdp-add-to-cart-btn"]');
    if (order) {
      order.type = 'button';
      order.addEventListener('click', (e) => {
        e.preventDefault();
        if (window.XAR) window.XAR.openUpload();
      });
    }
    updatePrices();
  }

  let cartCount = 0;
  function addToCart() {
    cartCount += 1;
    const cart = $('.shopping-basket');
    if (cart) {
      cart.style.position = 'relative';
      let b = $('.x-cart-badge', cart);
      if (!b) {
        b = document.createElement('span');
        b.className = 'x-cart-badge';
        cart.appendChild(b);
      }
      b.textContent = String(cartCount);
    }
    const d = describe();
    toast(`Toegevoegd: ${d.qty} × ${d.size} poster (${money(total())}). Demo, er wordt niets besteld.`);
  }

  // ---------------------------------------------------------------- delivery dates
  // The copied page has the dates of 17 Dec 2026. Count them from today, so they are never in the past:
  // upload before 11:30 on a working day, delivered 1, 3 or 5 working days later. The "Mogelijk" line is the
  // next delivery day after that (Saturday counts; Sunday, Christmas Day and New Year's Day do not).
  function deliveryDates() {
    const DAYS = ['zondag', 'maandag', 'dinsdag', 'woensdag', 'donderdag', 'vrijdag', 'zaterdag'];
    const MONTHS = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];
    const holiday = (d) => (d.getMonth() === 11 && (d.getDate() === 25 || d.getDate() === 26)) || (d.getMonth() === 0 && d.getDate() === 1);
    const workday = (d) => d.getDay() !== 0 && d.getDay() !== 6 && !holiday(d);
    const postday = (d) => d.getDay() !== 0 && !(d.getMonth() === 11 && d.getDate() === 25) && !(d.getMonth() === 0 && d.getDate() === 1);
    const next = (d, ok) => { const n = new Date(d); do n.setDate(n.getDate() + 1); while (!ok(n)); return n; };
    const day = (d) => `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
    const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

    const now = new Date();
    let start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 11, 30);
    if (!workday(start) || now > start) start = next(start, workday);
    const note = $('[data-testid="pdp-step-turnaround"] .sku-note__value');
    if (note) note.textContent = `${DAYS[start.getDay()]}, ${start.getDate()} ${MONTHS[start.getMonth()]} ${start.getFullYear()} 11:30`;

    const WORKDAYS = { days1: 1, days3: 3, days5: 5 };
    Object.keys(WORKDAYS).forEach((k) => {
      const opt = $(`[data-testid="pdp-option-turnaround-${k}"]`);
      if (!opt) return;
      let d = start;
      for (let i = 0; i < WORKDAYS[k]; i += 1) d = next(d, workday);
      const date = $('.option-item__dates-date', opt);
      const maybe = $('.option-item__dates-text', opt);
      if (date) date.textContent = cap(day(d));
      if (maybe) maybe.textContent = `Mogelijk ${cap(day(next(d, postday)))}`;
    });
  }

  // ---------------------------------------------------------------- boot
  killChrome();
  gallery();
  accordions();
  modalBasics();
  infoModals();
  try { deliveryDates(); } catch (e) { /* keep the copied dates */ }
  configurator();
  const banner = $('.x-demo-banner');
  if (banner) banner.addEventListener('click', () => banner.classList.toggle('is-open'));

  return {
    FORMATS, ORDER, MATERIALS, state,
    get: () => Object.assign({}, state),
    set, price, total, describe, sizeCm, money, cm, toast, addToCart,
    on: (fn) => listeners.push(fn),
    openModal, closeModal,
    $, $$,
  };
})();
