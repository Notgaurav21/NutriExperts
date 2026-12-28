/* ============================================================
   NutriExperts — Core Frontend Script (Backend-Connected)
   - Light / Dark Mode Toggle
   - Right-side Three-Dot (⋮) Menu
   - Cart & Buy-Now Drawer (POST /api/orders -> Neon PostgreSQL)
   - Session Nav Sync (GET /api/auth/me)
   ============================================================ */

(function applyInitialTheme() {
  try {
    var saved = localStorage.getItem('nutriexperts_theme');
    var preferred = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
      ? 'dark'
      : 'light';
    document.documentElement.setAttribute('data-theme', saved || preferred);
  } catch (e) {
    document.documentElement.setAttribute('data-theme', 'light');
  }
})();

const CART_KEY = 'nutriexperts_cart';

function imgFallback(img) {
  const box = document.createElement('div');
  box.className = 'placeholder-box';
  const labelEl = document.createElement('span');
  labelEl.className = 'ph-label';
  labelEl.textContent = img.alt ? img.alt + ' — image unavailable' : 'Image unavailable';
  box.appendChild(labelEl);

  img.replaceWith(box);
}

/* ---------- API Helper ---------- */
async function apiFetch(url, options) {
  const opts = Object.assign({
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' }
  }, options || {});
  const res = await fetch(url, opts);
  const data = await res.json().catch(function () { return {}; });
  if (!res.ok) {
    throw new Error(data.error || 'Request failed (' + res.status + ')');
  }
  return data;
}

/* ---------- Theme Toggle ---------- */
function getTheme() {
  return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
}

function toggleTheme() {
  const next = getTheme() === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  try { localStorage.setItem('nutriexperts_theme', next); } catch (e) {}
  updateThemeLabels();
  closeMoreMenus();
}

function updateThemeLabels() {
  const isDark = getTheme() === 'dark';
  document.querySelectorAll('.js-theme-toggle').forEach(function (btn) {
    btn.setAttribute('aria-pressed', String(isDark));
    const label = btn.querySelector('.theme-label');
    const icon = btn.querySelector('.theme-icon');
    if (icon) icon.textContent = isDark ? '☀' : '☾';
    if (label) label.textContent = isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode';
  });
}

/* ---------- Three-Dot (⋮) Right-Side Menu ---------- */
function toggleMoreMenu(btn) {
  const wrap = btn.closest('.more-menu-wrap');
  const menu = wrap ? wrap.querySelector('.more-dropdown') : null;
  if (!menu) return;
  const open = !menu.classList.contains('is-open');
  menu.classList.toggle('is-open', open);
  btn.setAttribute('aria-expanded', String(open));
}

function closeMoreMenus() {
  document.querySelectorAll('.more-dropdown.is-open').forEach(function (menu) {
    menu.classList.remove('is-open');
    const btn = menu.closest('.more-menu-wrap')?.querySelector('.more-menu-btn');
    if (btn) btn.setAttribute('aria-expanded', 'false');
  });
}

/* ---------- Session Nav Sync ---------- */
let currentUserCache = null;

async function syncAccountNav() {
  try {
    const data = await apiFetch('/api/auth/me');
    currentUserCache = data.user || null;
  } catch (e) {
    currentUserCache = null;
  }

  renderAccountLinks(currentUserCache);
}

function renderAccountLinks(user) {
  document.querySelectorAll('.js-account-link').forEach(function (el) {
    el.replaceChildren();
    el.classList.remove('has-profile-avatar');
    el.removeAttribute('aria-label');
    if (!user || !user.name) {
      el.textContent = 'Sign in';
      return;
    }
    let profile = {};
    try {
      if (user.id != null) profile = JSON.parse(localStorage.getItem('nutriexperts_profile_' + user.id) || '{}') || {};
    } catch (e) {}
    const name = profile.name || user.name;
    const avatar = document.createElement('span');
    avatar.className = 'nav-profile-avatar';
    avatar.setAttribute('aria-hidden', 'true');
    if (profile.photo) {
      const img = document.createElement('img');
      img.src = profile.photo;
      img.alt = '';
      avatar.appendChild(img);
    } else {
      avatar.textContent = name.trim().split(/\s+/).slice(0, 2).map(part => part[0].toUpperCase()).join('');
    }
    el.classList.add('has-profile-avatar');
    el.setAttribute('aria-label', 'My profile, ' + name);
    el.appendChild(avatar);
  });
}

/* ---------- Cart & Checkout ---------- */
function getCart() {
  try {
    return JSON.parse(localStorage.getItem(CART_KEY) || '[]');
  } catch (e) {
    return [];
  }
}

function saveCart(cart) {
  try { localStorage.setItem(CART_KEY, JSON.stringify(cart)); } catch (e) {}
  renderCartBadge();
  renderCartDrawer();
}

function formatINR(num) {
  return '₹' + Number(num || 0).toLocaleString('en-IN');
}

function handleCardCartAction(btn, isBuyNow) {
  const card = btn.closest('.js-buy-card') || btn;
  const qtyInput = card.querySelector('.js-qty-input');
  const qty = qtyInput ? Math.max(1, parseInt(qtyInput.value || '1', 10)) : 1;

  const item = {
    id: card.getAttribute('data-item-id') || 'item-1',
    name: card.getAttribute('data-item-name') || 'NutriExperts Item',
    category: card.getAttribute('data-item-category') || 'Product',
    variant: card.getAttribute('data-item-variant') || 'Standard',
    price: parseFloat(card.getAttribute('data-item-price') || '0'),
    qty: qty
  };

  const cart = getCart();
  const key = item.id + '::' + item.variant;
  const existing = cart.find(function (c) { return (c.id + '::' + c.variant) === key; });
  if (existing) existing.qty += item.qty;
  else cart.push(item);

  saveCart(cart);
  if (isBuyNow) {
    openCartDrawer();
  } else {
    showCartToast(item.name + ' added to cart');
  }
}

function updateCartQty(index, delta) {
  const cart = getCart();
  if (!cart[index]) return;
  cart[index].qty += delta;
  if (cart[index].qty <= 0) cart.splice(index, 1);
  saveCart(cart);
}

function removeCartItem(index) {
  const cart = getCart();
  cart.splice(index, 1);
  saveCart(cart);
}

function renderCartBadge() {
  const count = getCart().reduce(function (sum, item) { return sum + item.qty; }, 0);
  document.querySelectorAll('.js-cart-count').forEach(function (badge) {
    badge.textContent = String(count);
    badge.classList.toggle('is-empty', count === 0);
  });
}

function injectCartUI() {
  if (document.getElementById('cart-drawer')) return;

  if (!document.getElementById('cart-body')) {
  const drawer = document.createElement('div');
  drawer.className = 'cart-drawer';
  drawer.id = 'cart-drawer';
  drawer.setAttribute('aria-hidden', 'true');
  drawer.innerHTML = ''
    + '<div class="cart-backdrop" onclick="closeCartDrawer()"></div>'
    + '<aside class="cart-panel" role="dialog" aria-modal="true" aria-label="Cart and Checkout">'
    + '  <div class="cart-head">'
    + '    <h2 style="font-size:1.375rem;">Cart &amp; Checkout</h2>'
    + '    <button type="button" class="icon-btn" onclick="closeCartDrawer()" aria-label="Close cart">✕</button>'
    + '  </div>'
    + '  <div class="cart-body" id="cart-body"></div>'
    + '  <div class="cart-checkout-box" id="cart-checkout-box"></div>'
    + '</aside>';
  document.body.appendChild(drawer);
  }

  const toast = document.createElement('div');
  toast.className = 'cart-toast';
  toast.id = 'cart-toast';
  toast.setAttribute('role', 'status');
  toast.innerHTML = '<span id="cart-toast-msg"></span> <button type="button" class="btn btn-warm btn-sm" onclick="openCartDrawer()">View Cart</button>';
  document.body.appendChild(toast);
}

let toastTimer = null;
function showCartToast(msg) {
  const toast = document.getElementById('cart-toast');
  const msgEl = document.getElementById('cart-toast-msg');
  if (!toast || !msgEl) return;
  msgEl.textContent = msg;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { toast.classList.remove('show'); }, 3000);
}

function openCartDrawer() {
  if (!document.body.classList.contains('cart-page')) {
    window.location.href = 'cart.html';
    return;
  }
  renderCartDrawer();
  document.getElementById('cart-body')?.scrollIntoView({ behavior: 'smooth' });
}

function closeCartDrawer() {
  const drawer = document.getElementById('cart-drawer');
  if (!drawer) return;
  drawer.classList.remove('is-open');
  drawer.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('cart-open');
}

function renderCartDrawer() {
  const body = document.getElementById('cart-body');
  const footer = document.getElementById('cart-checkout-box');
  if (!body || !footer) return;

  const draft = {};
  ['co-name', 'co-phone', 'co-email', 'co-notes'].forEach(function (id) {
    const field = document.getElementById(id);
    if (field) draft[id] = field.value;
  });

  const cart = getCart();
  if (!cart.length) {
    body.innerHTML = ''
      + '<div class="card">'
      + '  <h3 style="margin-bottom:8px;">Your cart is empty</h3>'
      + '  <p style="font-size:0.9375rem;color:var(--ink-soft);margin-bottom:16px;">Add a diet plan or a whole-food product from the Shop.</p>'
      + '  <a href="shop.html" class="btn btn-primary btn-sm" onclick="closeCartDrawer()">Go to Shop</a>'
      + '</div>';
    footer.innerHTML = '';
    return;
  }

  let subtotal = 0;
  let html = '';
  cart.forEach(function (item, idx) {
    const line = item.price * item.qty;
    subtotal += line;
    html += ''
      + '<div class="cart-item">'
      + '  <div>'
      + '    <div style="font-size:0.8125rem;font-weight:600;color:var(--accent);">' + escapeHtml(item.category) + '</div>'
      + '    <div style="font-weight:700;">' + escapeHtml(item.name) + '</div>'
      + '    <div style="font-size:0.875rem;color:var(--ink-soft);">' + escapeHtml(item.variant) + ' · ' + formatINR(item.price) + '</div>'
      + '  </div>'
      + '  <div style="display:flex;flex-direction:column;align-items:flex-end;gap:8px;">'
      + '    <div class="qty-ctrl">'
      + '      <button type="button" onclick="updateCartQty(' + idx + ', -1)" aria-label="Decrease">−</button>'
      + '      <span>' + item.qty + '</span>'
      + '      <button type="button" onclick="updateCartQty(' + idx + ', 1)" aria-label="Increase">+</button>'
      + '    </div>'
      + '    <strong>' + formatINR(line) + '</strong>'
      + '    <button type="button" class="cart-remove" onclick="removeCartItem(' + idx + ')">Remove</button>'
      + '  </div>'
      + '</div>';
  });

  const u = currentUserCache || {};
  html += ''
    + '<div class="card" style="padding:16px;">'
    + '  <h3 style="margin-bottom:12px;">Checkout details</h3>'
    + '  <div class="field-row">'
    + '    <div class="field"><label for="co-name">Full name</label><input type="text" id="co-name" value="' + escapeAttr(u.name || '') + '" placeholder="Your name"></div>'
    + '    <div class="field"><label for="co-phone">Phone / WhatsApp</label><input type="tel" id="co-phone" value="' + escapeAttr(u.phone || '') + '" placeholder="+91 98765 43210"></div>'
    + '  </div>'
    + '  <div class="field"><label for="co-email">Email (links order to your account)</label><input type="email" id="co-email" value="' + escapeAttr(u.email || '') + '" placeholder="you@email.com"></div>'
    + '  <div class="field" style="margin-bottom:0;"><label for="co-notes">Delivery address or health goal note</label><textarea id="co-notes" style="min-height:68px;" placeholder="Shipping address or preferred diet start date"></textarea></div>'
    + '  <div style="margin-top:12px;font-size:0.875rem;color:var(--ink-soft);">UPI ID: <strong style="color:var(--ink);">7209391717@axl</strong></div>'
    + '  <p class="form-alert" id="checkout-alert" role="alert"></p>'
    + '</div>';

  body.innerHTML = html;
  Object.keys(draft).forEach(function (id) {
    const field = document.getElementById(id);
    if (field) field.value = draft[id];
  });
  footer.innerHTML = ''
    + '<div class="cart-total-row"><span>Total payable</span><span style="font-family:var(--serif);font-size:1.5rem;">' + formatINR(subtotal) + '</span></div>'
    + '<div style="display:grid;gap:8px;">'
    + '  <button type="button" class="btn btn-primary btn-full" id="co-submit-btn" onclick="submitCartOrder()">Place Order</button>'
    + '  <button type="button" class="btn btn-warm btn-full" onclick="sendCartToWhatsApp()">Order via WhatsApp</button>'
    + '</div>';
}

async function submitCartOrder() {
  const cart = getCart();
  if (!cart.length) return;

  const customerName = (document.getElementById('co-name')?.value || '').trim();
  const customerPhone = (document.getElementById('co-phone')?.value || '').trim();
  const customerEmail = (document.getElementById('co-email')?.value || '').trim();
  const notes = (document.getElementById('co-notes')?.value || '').trim();
  const alertEl = document.getElementById('checkout-alert');
  const btn = document.getElementById('co-submit-btn');

  let firstInvalid = null;
  const nameField = document.getElementById('co-name');
  const phoneField = document.getElementById('co-phone');
  const emailField = document.getElementById('co-email');
  if (!customerName) { showFieldError(nameField, 'Enter your full name.'); firstInvalid = nameField; }
  else clearFieldError(nameField);
  if (customerPhone.replace(/\D/g, '').length < 7 || customerPhone.replace(/\D/g, '').length > 15) {
    showFieldError(phoneField, 'Enter a phone number containing 7 to 15 digits.');
    firstInvalid = firstInvalid || phoneField;
  } else clearFieldError(phoneField);
  if (!emailField.validity.valid) {
    showFieldError(emailField, 'Enter an email address such as name@example.com.');
    firstInvalid = firstInvalid || emailField;
  } else clearFieldError(emailField);
  if (firstInvalid) {
    firstInvalid.focus();
    return;
  }

  btn.disabled = true;
  btn.textContent = 'Placing order...';

  try {
    const data = await apiFetch('/api/orders', {
      method: 'POST',
      body: JSON.stringify({
        customerName: customerName,
        customerPhone: customerPhone,
        customerEmail: customerEmail,
        notes: notes,
        items: cart
      })
    });

    saveCart([]);
    const body = document.getElementById('cart-body');
    const footer = document.getElementById('cart-checkout-box');
    body.innerHTML = ''
      + '<div class="card">'
      + '  <span class="product-tag">Order saved</span>'
      + '  <h3 style="margin-bottom:8px;">Order ' + escapeHtml(data.order.order_code) + '</h3>'
      + '  <p style="font-size:0.9375rem;color:var(--ink-soft);">Total: <strong>' + formatINR(data.order.total_inr) + '</strong>. Complete UPI payment to <code>7209391717@axl</code> and track your order inside your Account.</p>'
      + '  <a href="account.html#orders" class="btn btn-primary btn-full" style="margin-top:12px;">Track Order in Account →</a>'
      + '</div>';
    footer.innerHTML = '';
  } catch (err) {
    alertEl.textContent = err.message + ' (Deploy or run server.js with Neon DATABASE_URL to save orders.)';
    alertEl.className = 'form-alert show';
    btn.disabled = false;
    btn.textContent = 'Place Order';
  }
}

function sendCartToWhatsApp() {
  const cart = getCart();
  if (!cart.length) return;
  const name = (document.getElementById('co-name')?.value || '').trim() || 'Guest';
  const phone = (document.getElementById('co-phone')?.value || '').trim() || 'Not provided';
  const notes = (document.getElementById('co-notes')?.value || '').trim() || 'None';
  const total = cart.reduce(function (s, i) { return s + i.price * i.qty; }, 0);

  const lines = cart.map(function (i) {
    return '• ' + i.name + ' (' + i.variant + ') x' + i.qty + ' = ' + formatINR(i.price * i.qty);
  }).join('\n');

  const msg = 'Hi NutriExperts, I would like to place an order:\n\n'
    + lines + '\n\nTotal: ' + formatINR(total) + '\nName: ' + name + '\nPhone: ' + phone + '\nNotes: ' + notes;
  openWhatsApp('919122770481', msg);
}

/* ---------- Billing Toggle & Filters ---------- */
function setBilling(mode, btn) {
  const toggle = btn.closest('.billing-toggle');
  if (toggle) {
    toggle.querySelectorAll('button').forEach(function (b) { b.classList.remove('active'); });
    btn.classList.add('active');
  }

  document.querySelectorAll('[data-price-monthly]').forEach(function (el) {
    const val = mode === 'quarterly' ? el.getAttribute('data-price-quarterly') : el.getAttribute('data-price-monthly');
    const unit = mode === 'quarterly' ? el.getAttribute('data-unit-quarterly') : el.getAttribute('data-unit-monthly');
    const rawNum = mode === 'quarterly' ? el.getAttribute('data-num-quarterly') : el.getAttribute('data-num-monthly');
    const variantLabel = mode === 'quarterly' ? '3-Month Plan' : 'Monthly Plan';

    const numSpan = el.querySelector('.price-val');
    const perSpan = el.querySelector('.per');
    if (numSpan && val) numSpan.textContent = val;
    if (perSpan && unit) perSpan.textContent = unit;

    const card = el.closest('.js-buy-card');
    if (card && rawNum) {
      card.setAttribute('data-item-price', rawNum);
      card.setAttribute('data-item-variant', variantLabel);
    }
  });
}

function filterCards(containerSelector, category, btn) {
  const container = document.querySelector(containerSelector);
  if (!container) return;

  const bar = btn.closest('.filter-bar');
  if (bar) {
    bar.querySelectorAll('.filter-btn').forEach(function (b) { b.classList.remove('active'); });
    btn.classList.add('active');
  }

  container.querySelectorAll('[data-category]').forEach(function (card) {
    const cats = (card.getAttribute('data-category') || '').split(' ');
    const match = category === 'all' || cats.indexOf(category) !== -1;
    card.classList.toggle('is-hidden', !match);
  });
}

function openWhatsApp(number, message) {
  window.open('https://wa.me/' + number + '?text=' + encodeURIComponent(message), '_blank', 'noopener,noreferrer');
}

function copyUpiId(upiId, btn) {
  if (!navigator.clipboard) return;
  navigator.clipboard.writeText(upiId).then(function () {
    const original = btn.textContent;
    btn.textContent = 'Copied!';
    setTimeout(function () { btn.textContent = original; }, 1600);
  });
}

function escapeHtml(str) {
  return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function escapeAttr(str) {
  return escapeHtml(str).replace(/'/g, '&#39;');
}

function showFieldError(field, reason) {
  if (!field) return;
  const container = field.closest('.field') || field.parentElement;
  const errorId = (field.id || 'input') + '-error';
  let error = document.getElementById(errorId);
  if (!error) {
    error = document.createElement('p');
    error.id = errorId;
    error.className = 'field-error';
    error.setAttribute('role', 'alert');
    container.appendChild(error);
  }
  error.textContent = reason;
  field.setAttribute('aria-invalid', 'true');
  const descriptions = (field.getAttribute('aria-describedby') || '').split(' ').filter(Boolean);
  if (!descriptions.includes(errorId)) descriptions.push(errorId);
  field.setAttribute('aria-describedby', descriptions.join(' '));
}

function clearFieldError(field) {
  const errorId = (field.id || 'input') + '-error';
  document.getElementById(errorId)?.remove();
  field.removeAttribute('aria-invalid');
  const descriptions = (field.getAttribute('aria-describedby') || '').split(' ').filter(function (id) { return id && id !== errorId; });
  if (descriptions.length) field.setAttribute('aria-describedby', descriptions.join(' '));
  else field.removeAttribute('aria-describedby');
}

function inputErrorReason(field) {
  const v = field.validity;
  if (v.badInput) return 'Enter a valid number.';
  if (v.valueMissing) return 'This field is required.';
  if (v.typeMismatch && field.type === 'email') return 'Enter an email address such as name@example.com.';
  if (v.tooShort) return 'Enter at least ' + field.minLength + ' characters.';
  if (v.tooLong) return 'Use no more than ' + field.maxLength + ' characters.';
  if (v.rangeUnderflow) return 'Enter a value of at least ' + field.min + '.';
  if (v.rangeOverflow) return 'Enter a value no greater than ' + field.max + '.';
  if (v.stepMismatch) return 'Use an increment of ' + field.step + '.';
  if (v.patternMismatch) return field.title || 'Use the requested format.';
  return field.validationMessage || 'Check this value and try again.';
}

/* ---------- Init ---------- */
document.addEventListener('DOMContentLoaded', function () {
  document.addEventListener('invalid', function (event) {
    const field = event.target;
    if (field.matches('input, select, textarea')) showFieldError(field, inputErrorReason(field));
  }, true);
  document.addEventListener('input', function (event) {
    const field = event.target;
    if (field.matches('input, select, textarea') && field.getAttribute('aria-invalid') === 'true' && field.validity.valid) clearFieldError(field);
  });
  updateThemeLabels();
  injectCartUI();
  renderCartBadge();
  syncAccountNav();
  if (document.body.classList.contains('cart-page')) {
    renderCartDrawer();
    syncAccountNav().then(renderCartDrawer);
  }

  document.querySelectorAll('.js-buy-card[data-item-id]').forEach(addDetailLink);
  if (document.querySelector('#products .product-card-main') && document.getElementById('shop')) {
    syncHomeProduct();
  }
  const shopSearch = document.getElementById('shop-search');
  if (shopSearch) {
    shopSearch.addEventListener('input', function () {
      const query = shopSearch.value.trim().toLowerCase();
      let count = 0;
      document.querySelectorAll('.shop-page .js-buy-card').forEach(function (card) {
        const match = !query || (card.textContent + ' ' + card.dataset.itemName).toLowerCase().includes(query);
        card.classList.toggle('is-hidden', !match);
        if (match) count++;
      });
      document.querySelector('.shop-page .product-coming-soon')?.classList.toggle('is-hidden', Boolean(query));
      document.getElementById('shop-search-status').textContent = query ? count + ' matching items' : '';
    });
  }

  const toggle = document.querySelector('.nav-toggle');
  const drawer = document.getElementById('mobile-drawer');
  if (toggle && drawer) {
    toggle.addEventListener('click', function () {
      const open = toggle.getAttribute('aria-expanded') === 'true';
      toggle.setAttribute('aria-expanded', String(!open));
      drawer.classList.toggle('is-open', !open);
      drawer.setAttribute('aria-hidden', String(open));
      document.body.classList.toggle('nav-open', !open);
    });

    drawer.addEventListener('click', function (e) {
      if (e.target === drawer || e.target.closest('a')) {
        toggle.setAttribute('aria-expanded', 'false');
        drawer.classList.remove('is-open');
        drawer.setAttribute('aria-hidden', 'true');
        document.body.classList.remove('nav-open');
      }
    });
  }

  document.addEventListener('click', function (e) {
    if (!e.target.closest('.more-menu-wrap')) {
      closeMoreMenus();
    }
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      closeMoreMenus();
      closeCartDrawer();
    }
  });
});

function addDetailLink(card) {
  const title = card.querySelector('h3');
  if (!title || card.querySelector('.detail-link')) return;
  const link = document.createElement('a');
  link.className = 'detail-link';
  link.href = 'details.html?id=' + encodeURIComponent(card.dataset.itemId);
  link.textContent = card.dataset.itemCategory === 'Diet Plan' ? 'View diet details →' : 'View product details →';
  title.insertAdjacentElement('afterend', link);
}

async function syncHomeProduct() {
  try {
    const response = await fetch('shop.html');
    if (!response.ok) return;
    const doc = new DOMParser().parseFromString(await response.text(), 'text/html');
    const current = document.querySelector('#products .product-card-main');
    const source = Array.from(doc.querySelectorAll('.product-card-main')).find(function (card) {
      return card.dataset.itemId === current?.dataset.itemId;
    });
    if (!current || !source) return;
    const replacement = source.cloneNode(true);
    addDetailLink(replacement);
    current.replaceWith(replacement);
  } catch (err) {}
}

// Reveal content as it enters the viewport, without hiding it if motion is disabled.
(function enhancePageMotion() {
  if (!('IntersectionObserver' in window) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const cards = document.querySelectorAll('.section-head, .plan-card, .product-card-main, .transform-card, .dietitian-card, .condition-card');
  const observer = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (!entry.isIntersecting) return;
      entry.target.classList.add('reveal-shown');
      observer.unobserve(entry.target);
    });
  }, { threshold: 0 });

  cards.forEach(function (card) {
    if (card.getBoundingClientRect().top <= window.innerHeight) return;
    card.classList.add('reveal-pending');
    observer.observe(card);
  });
})();
