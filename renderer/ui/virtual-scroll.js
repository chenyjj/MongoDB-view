const ROW_HEIGHT = 32;
const BUFFER_SIZE = 5;

class VirtualScroll {
  constructor(container, viewport, renderRow) {
    this.container = container;
    this.viewport = viewport;
    this.renderRow = renderRow;
    this.docs = [];
    this.fields = [];
    this.rafId = null;

    this._onScroll = () => {
      if (this.rafId) return;
      this.rafId = requestAnimationFrame(() => {
        this.rafId = null;
        this.render();
      });
    };

    this.container.addEventListener('scroll', this._onScroll, { passive: true });
  }

  setData(docs, fields) {
    this.docs = docs;
    this.fields = fields;
    this.container.style.height = docs.length * ROW_HEIGHT + 'px';
    this.render();
  }

  render() {
    const scrollTop = this.container.scrollTop;
    const containerHeight = this.container.clientHeight;

    const startIdx = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - BUFFER_SIZE);
    const endIdx = Math.min(
      this.docs.length,
      Math.ceil((scrollTop + containerHeight) / ROW_HEIGHT) + BUFFER_SIZE
    );

    const fragment = document.createDocumentFragment();
    for (let i = startIdx; i < endIdx; i++) {
      fragment.appendChild(this.renderRow(this.docs[i], this.fields, i));
    }

    this.viewport.innerHTML = '';
    this.viewport.appendChild(fragment);
    this.viewport.style.transform = `translateY(${startIdx * ROW_HEIGHT}px)`;
  }

  destroy() {
    this.container.removeEventListener('scroll', this._onScroll);
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }
}
