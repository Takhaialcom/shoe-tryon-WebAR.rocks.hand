// Bottom carousel of shoes + selection state. Pure DOM.

export class CatalogUI {
  constructor(container, shoes, onSelect) {
    this.onSelect = onSelect;
    this.items = new Map();
    this.el = container;
    this.el.innerHTML = '';

    shoes.forEach((shoe) => {
      const btn = document.createElement('button');
      btn.className = 'shoe-item';
      btn.setAttribute('aria-label', shoe.name);
      btn.innerHTML = `
        <div class="thumb">${shoe.thumbnail
          ? `<img src="${shoe.thumbnail}" alt="">`
          : `<span>${initials(shoe.name)}</span>`}</div>
        <div class="meta"><div class="name">${escapeHtml(shoe.name)}</div>
        ${shoe.price ? `<div class="price">${escapeHtml(shoe.price)}</div>` : ''}</div>`;
      btn.addEventListener('click', () => this.onSelect(shoe.id));
      this.el.appendChild(btn);
      this.items.set(shoe.id, btn);
    });
  }

  setSelected(id) {
    this.items.forEach((btn, key) => btn.classList.toggle('selected', key === id));
    const btn = this.items.get(id);
    if (btn) btn.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  }

  setLoading(id, isLoading) {
    const btn = this.items.get(id);
    if (btn) btn.classList.toggle('loading', isLoading);
  }

  setThumbnail(id, url) {
    const btn = this.items.get(id);
    if (!btn) return;
    const thumb = btn.querySelector('.thumb');
    if (!thumb.querySelector('img')) thumb.innerHTML = `<img src="${url}" alt="">`;
  }
}

function initials(name) {
  return escapeHtml(name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase());
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
