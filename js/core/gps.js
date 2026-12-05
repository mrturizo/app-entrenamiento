const R_TIERRA = 6371008.8; // m

export function haversine(lat1, lon1, lat2, lon2) {
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLon = (lon2 - lon1) * rad;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R_TIERRA * Math.asin(Math.min(1, Math.sqrt(a)));
}

export function formatearRitmo(min_por_km) {
  if (min_por_km == null || !isFinite(min_por_km)) return "—";
  let m = Math.floor(min_por_km);
  let s = Math.round((min_por_km - m) * 60);
  if (s === 60) { m += 1; s = 0; }
  return `${m}:${String(s).padStart(2, "0")}`;
}

/**
 * Acumula distancia y ritmo a partir de fixes GPS {t, lat, lon, precision}.
 * - Descarta fixes con precisión peor que `maxPrecision` m.
 * - Descarta saltos con velocidad imposible para caminar o correr (`maxVel` m/s).
 * - Suaviza la posición con un filtro de Kalman escalar (peso según la precisión de cada fix).
 * - Anti-jitter: solo suma cuando la posición filtrada se alejó del último punto contado más que
 *   max(minSegmento, precisión), así quedarse quieto no acumula metros.
 */
export class RastroGPS {
  constructor({ maxPrecision = 30, maxVel = 12, minSegmento = 3, ventanaRitmo_ms = 30000, velEsperada = 3 } = {}) {
    this.maxPrecision = maxPrecision;
    this.maxVel = maxVel;
    this.minSegmento = minSegmento;
    this.ventanaRitmo_ms = ventanaRitmo_ms;
    this.velEsperada = velEsperada; // m/s: ruido de proceso del filtro
    this.reiniciar();
  }

  reiniciar() {
    this.distancia_m = 0;
    this.fixes_aceptados = 0;
    this.fixes_descartados = 0;
    this.descartes = { precision: 0, velocidad: 0 };
    this._origen = null; // {lat, lon} del primer fix: origen del plano local
    this._f = null; // posición filtrada {x, y, P, t} en metros
    this._ref = null; // último punto filtrado que ya contó para la distancia {x, y}
    this._t_primer_fix = null;
    this._ultimo_avance_t = null;
    this._hist = []; // {t, d}
    this.ultima_precision = null;
    this.vel_ms = null;
  }

  _aPlano(lat, lon) {
    const rad = Math.PI / 180;
    return {
      x: (lon - this._origen.lon) * rad * R_TIERRA * Math.cos(this._origen.lat * rad),
      y: (lat - this._origen.lat) * rad * R_TIERRA,
    };
  }

  procesar(fix) {
    const { t, lat, lon } = fix;
    const precision = Math.max(fix.precision ?? 0, 1);
    this.ultima_precision = fix.precision ?? 0;
    if (precision > this.maxPrecision) {
      this.fixes_descartados++;
      this.descartes.precision++;
      return { aceptado: false, motivo: "precision" };
    }
    if (!this._origen) {
      this._origen = { lat, lon };
      this._f = { x: 0, y: 0, P: precision * precision, t };
      this._ref = { x: 0, y: 0 };
      this._t_primer_fix = t;
      this.fixes_aceptados++;
      this._hist.push({ t, d: 0 });
      return { aceptado: true, avance_m: 0 };
    }
    const z = this._aPlano(lat, lon);
    const dt = (t - this._f.t) / 1000;
    // salto imposible: se compara el fix crudo con la posición filtrada
    const dCrudo = Math.hypot(z.x - this._f.x, z.y - this._f.y);
    if (dt > 0 && dCrudo / dt > this.maxVel) {
      this.fixes_descartados++;
      this.descartes.velocidad++;
      return { aceptado: false, motivo: "velocidad" };
    }
    this.fixes_aceptados++;
    // filtro de Kalman escalar por eje con ruido de proceso ~ velEsperada²·dt
    const Pp = this._f.P + this.velEsperada * this.velEsperada * Math.max(dt, 0);
    const K = Pp / (Pp + precision * precision);
    this._f = { x: this._f.x + K * (z.x - this._f.x), y: this._f.y + K * (z.y - this._f.y), P: (1 - K) * Pp, t };
    const d = Math.hypot(this._f.x - this._ref.x, this._f.y - this._ref.y);
    let avance = 0;
    if (d >= Math.max(this.minSegmento, precision)) {
      avance = d;
      this.distancia_m += d;
      this._ref = { x: this._f.x, y: this._f.y };
      this._ultimo_avance_t = t;
    }
    this._hist.push({ t, d: this.distancia_m });
    while (this._hist.length > 2 && t - this._hist[1].t > this.ventanaRitmo_ms) this._hist.shift();
    const a0 = this._hist[0];
    const b0 = this._hist[this._hist.length - 1];
    const dtv = (b0.t - a0.t) / 1000;
    this.vel_ms = dtv >= 5 ? (b0.d - a0.d) / dtv : null;
    return { aceptado: true, avance_m: avance };
  }

  /** Ritmo actual (min/km) sobre la ventana reciente, o null si casi no te mueves. */
  get ritmo_actual() {
    if (this.vel_ms == null || this.vel_ms < 0.3) return null;
    return 1000 / this.vel_ms / 60;
  }

  /** Ritmo medio (min/km): tiempo desde el primer fix hasta el último avance / distancia. */
  get ritmo_medio() {
    if (this.distancia_m < 20 || this._ultimo_avance_t === null) return null;
    const seg = (this._ultimo_avance_t - this._t_primer_fix) / 1000;
    return seg / 60 / (this.distancia_m / 1000);
  }
}
