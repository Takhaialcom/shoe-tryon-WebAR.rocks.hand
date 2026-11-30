// Developer panel (open the page with ?debug) to fit a new shoe model by eye,
// then copy the values into models/shoes.json. Pure DOM, no three.js.

const FIELDS = [
  { key: 'scale', label: 'Scale', min: 0.5, max: 1.6, step: 0.005 },
  { key: 'offset', i: 0, label: 'Offset X (side)', min: -0.3, max: 0.3, step: 0.002 },
  { key: 'offset', i: 1, label: 'Offset Y (toe)', min: -0.3, max: 0.3, step: 0.002 },
  { key: 'offset', i: 2, label: 'Offset Z (up)', min: -0.3, max: 0.3, step: 0.002 },
  { key: 'rotation', i: 0, label: 'Pitch °', min: -30, max: 30, step: 0.5 },
  { key: 'rotation', i: 1, label: 'Roll °', min: -30, max: 30, step: 0.5 },
  { key: 'rotation', i: 2, label: 'Yaw °', min: -30, max: 30, step: 0.5 }
];

export class CalibrationPanel {
  constructor(container, onChange) {
    this.onChange = onChange;
    this.entry = null;
    this._timer = 0;

    this.el = document.createElement('div');
    this.el.className = 'calib';
    this.el.innerHTML = '<div class="calib-head"><b>Calibration</b><button data-act="toggle">–</button></div><div class="calib-body"></div>';
    container.appendChild(this.el);
    this.body = this.el.querySelector('.calib-body');

    this.inputs = FIELDS.map((f) => {
      const row = document.createElement('label');
      row.innerHTML = `<span>${f.label}</span><input type="range" min="${f.min}" max="${f.max}" step="${f.step}"><output></output>`;
      const input = row.querySelector('input');
      const out = row.querySelector('output');
      input.addEventListener('input', () => {
        const v = parseFloat(input.value);
        out.textContent = v.toFixed(3);
        this._write(f, v);
        this._emit();
      });
      this.body.appendChild(row);
      return { f, input, out };
    });

    const btns = document.createElement('div');
    btns.className = 'calib-btns';
    btns.innerHTML = '<button data-act="copy">Copy JSON</button><button data-act="reset">Reset</button>';
    this.body.appendChild(btns);
    this.status = document.createElement('div');
    this.status.className = 'calib-status';
    this.body.appendChild(this.status);

    this.el.addEventListener('click', (e) => {
      const act = e.target.dataset.act;
      if (act === 'toggle') this.el.classList.toggle('collapsed');
      if (act === 'copy') this._copy();
      if (act === 'reset' && this._original) { this.setEntry(this._original); this._emit(); }
    });
  }

  setEntry(entry) {
    this._original = JSON.parse(JSON.stringify(entry));
    this.entry = JSON.parse(JSON.stringify(entry));
    this.entry.offset = this.entry.offset || [0, 0, 0];
    this.entry.rotation = this.entry.rotation || [0, 0, 0];
    this.entry.scale = this.entry.scale ?? 1;
    this.inputs.forEach(({ f, input, out }) => {
      const v = f.i === undefined ? this.entry[f.key] : this.entry[f.key][f.i];
      input.value = v;
      out.textContent = Number(v).toFixed(3);
    });
  }

  setStatus(text) { this.status.textContent = text; }

  _write(f, v) {
    if (f.i === undefined) this.entry[f.key] = v;
    else this.entry[f.key][f.i] = v;
  }

  // Debounced: rebuilding the shoe (incl. mirrored left copy) is not free.
  _emit() {
    clearTimeout(this._timer);
    this._timer = setTimeout(() => this.onChange(JSON.parse(JSON.stringify(this.entry))), 120);
  }

  _copy() {
    const round = (x) => Math.round(x * 1000) / 1000;
    const e = Object.assign({}, this.entry, {
      scale: round(this.entry.scale),
      offset: this.entry.offset.map(round),
      rotation: this.entry.rotation.map(round)
    });
    const json = JSON.stringify(e, null, 2);
    (navigator.clipboard ? navigator.clipboard.writeText(json) : Promise.reject())
      .then(() => this.setStatus('Copied - paste it into models/shoes.json'))
      .catch(() => { console.log(json); this.setStatus('Printed to the console'); });
  }
}
