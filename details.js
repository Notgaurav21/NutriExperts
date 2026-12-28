document.addEventListener('DOMContentLoaded', async function () {
  const target = document.getElementById('detail-content');
  const id = new URLSearchParams(window.location.search).get('id');
  try {
    const response = await fetch('shop.html');
    if (!response.ok) throw new Error('Shop unavailable');
    const doc = new DOMParser().parseFromString(await response.text(), 'text/html');
    const source = Array.from(doc.querySelectorAll('.js-buy-card')).find(function (card) {
      return card.dataset.itemId === id;
    });
    if (!source) throw new Error('Item not found');
    const card = source.cloneNode(true);
    const isPlan = card.dataset.itemCategory === 'Diet Plan';
    const image = document.createElement('img');
    const planImages = ['assets/food-1.jpg', 'assets/food-2.jpg', 'assets/food-3.jpg', 'assets/food-5.jpg'];
    const planIds = ['plan-weight', 'plan-clinical', 'plan-sports', 'plan-maternal'];
    image.src = isPlan ? (planImages[planIds.indexOf(id)] || planImages[0]) : card.querySelector('img').getAttribute('src');
    image.alt = isPlan ? 'Illustrative meal for the diet plan' : card.querySelector('img').alt;
    card.querySelector('.product-media')?.remove();
    card.querySelector('.plan-thumb')?.remove();
    card.className = 'detail-info js-buy-card';
    card.querySelector('.pc-top')?.remove();
    card.querySelector('.pc-divider')?.remove();
    const title = card.querySelector('h3');
    const heading = document.createElement('h1');
    heading.textContent = title.textContent;
    title.replaceWith(heading);
    document.title = heading.textContent + ' | NutriExperts';
    if (isPlan && card.querySelector('[data-price-monthly]')) {
      const toggle = document.createElement('div');
      toggle.className = 'billing-toggle';
      ['monthly', 'quarterly'].forEach(function (mode) {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = mode === 'monthly' ? 'Monthly' : '3 months';
        if (mode === 'monthly') button.className = 'active';
        button.addEventListener('click', function () { setBilling(mode, button); });
        toggle.appendChild(button);
      });
      card.querySelector('.pc-bottom').before(toggle);
    }
    const layout = document.createElement('div');
    layout.className = 'detail-layout';
    const media = document.createElement('figure');
    media.className = 'detail-media';
    media.appendChild(image);
    if (isPlan) {
      const caption = document.createElement('figcaption');
      caption.textContent = 'Illustrative meal';
      media.appendChild(caption);
    }
    layout.append(media, card);
    target.replaceChildren(layout);
    loadItemReviews(id);
  } catch (err) {
    target.textContent = 'This item could not be loaded. Please return to the shop and try again.';
  }
});

async function loadItemReviews(id) {
  const list = document.getElementById('review-list');
  const form = document.getElementById('review-form');
  const message = document.getElementById('review-message');
  async function refresh() {
    try {
      const data = await apiFetch('/api/reviews/' + encodeURIComponent(id));
      list.replaceChildren();
      if (!data.reviews.length) list.textContent = 'No reviews yet.';
      data.reviews.forEach(function (review) {
        const entry = document.createElement('article');
        entry.className = 'review-entry';
        const title = document.createElement('strong');
        title.textContent = review.name + ' · ' + review.rating + '/5';
        const body = document.createElement('p');
        body.textContent = review.body;
        entry.append(title, body);
        list.appendChild(entry);
      });
    } catch (err) { list.textContent = 'Reviews are unavailable right now.'; }
  }
  await refresh();
  try {
    const me = await apiFetch('/api/auth/me');
    (me.user ? form : document.getElementById('review-signin')).classList.remove('is-hidden');
  } catch (err) { document.getElementById('review-signin').classList.remove('is-hidden'); }
  form.addEventListener('submit', async function (event) {
    event.preventDefault();
    try {
      await apiFetch('/api/reviews/' + encodeURIComponent(id), {
        method: 'POST', body: JSON.stringify({
          rating: document.getElementById('review-rating').value,
          body: document.getElementById('review-body').value
        })
      });
      message.textContent = 'Your review has been saved.';
      await refresh();
    } catch (err) { message.textContent = err.message; }
  });
}
