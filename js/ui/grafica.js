// Gráfica de líneas en vivo sobre <canvas>, sin librerías.
export class GraficaVivo {
  constructor(canvas, { ventana_s = 30, ymin = 0, ymax = 30, color = "#3ddc97", lineas = [], paso_ms = 0 } = {}) {
    this.c = canvas;
    this.ctx = canvas.getContext("2d");
    this.ventana_ms = ventana_s * 1000;
    this.ymin = ymin;
    this.ymax = ymax;
    this.color = color;
    this.lineas = lineas; // [{y, color, etiqueta}]
    this.paso_ms = paso_ms;
    this.pts = [];
    this.marcas = [];
    this._ult = -Infinity;
    this.ultimoDibujo = null;
  }

  reiniciar() {
    this.pts = [];
    this.marcas = [];
    this._ult = -Infinity;
  }

  agregar(t, y) {
    if (t - this._ult < this.paso_ms) return;
    this._ult = t;
    this.pts.push([t, y]);
    if (y > this.ymax) this.ymax = Math.ceil(y / 5) * 5;
  }

  marcar(t, y) {
    this.marcas.push([t, y]);
  }

  dibujar(t_ahora) {
    const { ctx, c } = this;
    const W = c.width, H = c.height;
    const t0 = t_ahora - this.ventana_ms;
    while (this.pts.length && this.pts[0][0] < t0 - 1000) this.pts.shift();
    while (this.marcas.length && this.marcas[0][0] < t0 - 1000) this.marcas.shift();
    const X = (t) => ((t - t0) / this.ventana_ms) * W;
    const Y = (v) => H - 14 - ((v - this.ymin) / (this.ymax - this.ymin)) * (H - 24);
    ctx.clearRect(0, 0, W, H);
    ctx.font = "11px system-ui, sans-serif";
    ctx.fillStyle = "#93a4b5";
    ctx.strokeStyle = "#2a3a4a";
    ctx.lineWidth = 1;
    for (const f of [0, 0.5, 1]) {
      const v = this.ymin + f * (this.ymax - this.ymin);
      ctx.beginPath(); ctx.moveTo(0, Y(v)); ctx.lineTo(W, Y(v)); ctx.stroke();
      ctx.fillText(v.toFixed(0), 4, Y(v) - 3);
    }
    for (const l of this.lineas) {
      ctx.strokeStyle = l.color; ctx.setLineDash([6, 4]);
      ctx.beginPath(); ctx.moveTo(0, Y(l.y())); ctx.lineTo(W, Y(l.y())); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = l.color; ctx.fillText(l.etiqueta, W - 6 - ctx.measureText(l.etiqueta).width, Y(l.y()) - 3);
    }
    ctx.strokeStyle = this.color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    let primero = true;
    for (const [t, y] of this.pts) {
      if (t < t0) continue;
      if (primero) { ctx.moveTo(X(t), Y(y)); primero = false; } else ctx.lineTo(X(t), Y(y));
    }
    ctx.stroke();
    ctx.fillStyle = "#ffb347";
    for (const [t, y] of this.marcas) {
      if (t < t0) continue;
      ctx.beginPath(); ctx.arc(X(t), Y(y), 5, 0, 2 * Math.PI); ctx.fill();
    }
    this.ultimoDibujo = { puntos: this.pts.length, marcas: this.marcas.length };
  }
}
