// Generadores de datos sintéticos de sensores + un adaptador que los emite en tiempo real.
// Todo es SIMULADO: sirve para pruebas automáticas y para el "modo demo" de la app.
import { G } from "../core/constantes.js";

export function prng(semilla = 1) {
  let a = semilla >>> 0;
  const uni = () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const gauss = () => {
    const u = Math.max(uni(), 1e-12), v = uni();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };
  return { uni, gauss };
}

/**
 * Movimiento del acelerómetro/giroscopio.
 * escenario: "reposo" | "caminar" | "correr" | "tenis" | "repeticiones"
 * Devuelve {muestras, verdad} con verdad.golpes = tiempos (ms) de los eventos sembrados.
 */
export function generarMovimiento({
  escenario = "reposo", dur_s = 30, hz = 50, semilla = 1, t0 = 0,
  n_golpes = null, amplitud = [15, 22], golpes_suaves = 0, n_reps = null, periodo_rep_s = 2.2, amp_rep = 3.5,
  ruido = 0.15,
} = {}) {
  const { uni, gauss } = prng(semilla);
  const dt = 1000 / hz;
  const n = Math.round(dur_s * hz);
  const inclinacion = 0.15; // rad, el celular no está perfectamente plano
  const gx0 = G * Math.sin(inclinacion), gz0 = G * Math.cos(inclinacion);

  const eventos = []; // {t_ms, A, dirx, diry, sigma_ms}
  if (escenario === "tenis") {
    let tc = 1500;
    while (tc < dur_s * 1000 - 800 && (n_golpes == null || eventos.length < n_golpes)) {
      const ang = uni() * 2 * Math.PI;
      eventos.push({
        t_ms: tc, A: amplitud[0] + uni() * (amplitud[1] - amplitud[0]),
        dx: Math.cos(ang), dy: Math.sin(ang), sigma_ms: 35 + uni() * 25, suave: false,
      });
      tc += 2000 + uni() * 1000;
    }
    for (let i = 0; i < golpes_suaves; i++) {
      const ang = uni() * 2 * Math.PI;
      eventos.push({ t_ms: 800 + i * 3300 + uni() * 500, A: 4 + uni() * 2, dx: Math.cos(ang), dy: Math.sin(ang), sigma_ms: 60, suave: true });
    }
  }
  const verdad = { golpes: eventos.filter((e) => !e.suave).map((e) => e.t_ms), reps: 0 };

  const muestras = [];
  for (let i = 0; i < n; i++) {
    const tms = i * dt;
    const ts = tms / 1000;
    let ax = gx0, ay = 0, az = gz0, giro = 0;
    if (escenario === "caminar" || escenario === "correr") {
      const f = escenario === "caminar" ? 1.8 : 2.8;
      const amp = escenario === "caminar" ? 2.5 : 5;
      az += amp * Math.sin(2 * Math.PI * f * ts);
      ax += 0.4 * amp * Math.sin(2 * Math.PI * f * ts + 1);
      giro = 40 + 25 * Math.sin(2 * Math.PI * f * ts);
    } else if (escenario === "repeticiones") {
      const inicio = 1.5, fin = inicio + (n_reps ?? 0) * periodo_rep_s;
      if (n_reps != null && ts >= inicio && ts < fin) {
        // un ciclo completo de seno por repetición; sube primero
        az += amp_rep * Math.sin((2 * Math.PI * (ts - inicio)) / periodo_rep_s);
        giro = 120 * Math.abs(Math.cos((2 * Math.PI * (ts - inicio)) / periodo_rep_s));
      }
    }
    let gGiro = giro;
    for (const e of eventos) {
      const z = (tms - e.t_ms) / e.sigma_ms;
      if (Math.abs(z) < 5) {
        const p = e.A * Math.exp(-0.5 * z * z);
        ax += p * e.dx; ay += p * e.dy;
        gGiro += (e.suave ? 150 : 500 + e.A * 20) * Math.exp(-0.5 * z * z);
      }
    }
    ax += gauss() * ruido; ay += gauss() * ruido; az += gauss() * ruido;
    muestras.push({
      t: t0 + tms, ax, ay, az,
      gx: gGiro * 0.8 + gauss() * 2, gy: gGiro * 0.5 + gauss() * 2, gz: gGiro * 0.3 + gauss() * 2,
    });
  }
  if (escenario === "repeticiones") verdad.reps = n_reps ?? 0;
  return { muestras, verdad };
}

const M_POR_GRADO_LAT = 111320;

/**
 * Ruta GPS recta a velocidad constante con ruido gaussiano de posición.
 * mala_precision: [{desde_s, hasta_s, precision}] fixes con precisión mala (deben descartarse).
 * saltos: [{t_s, m}] un fix aislado desplazado `m` metros hacia el norte (debe rechazarse por velocidad).
 */
export function generarRuta({
  v_ms = 3, dur_s = 120, hz = 1, precision = 6, sigma_m = 2, semilla = 1, t0 = 0,
  lat0 = 3.45, lon0 = -76.53, rumbo_grados = 90, mala_precision = [], saltos = [],
} = {}) {
  const { gauss } = prng(semilla);
  const rumbo = (rumbo_grados * Math.PI) / 180;
  const m_por_grado_lon = M_POR_GRADO_LAT * Math.cos((lat0 * Math.PI) / 180);
  const fixes = [];
  const n = Math.floor(dur_s * hz);
  for (let i = 0; i <= n; i++) {
    const ts = i / hz;
    const d = v_ms * ts;
    let este = d * Math.sin(rumbo) + gauss() * sigma_m;
    let norte = d * Math.cos(rumbo) + gauss() * sigma_m;
    let prec = precision;
    for (const mp of mala_precision) if (ts >= mp.desde_s && ts <= mp.hasta_s) prec = mp.precision;
    for (const s of saltos) if (Math.abs(ts - s.t_s) < 0.5 / hz) norte += s.m;
    fixes.push({ t: t0 + ts * 1000, lat: lat0 + norte / M_POR_GRADO_LAT, lon: lon0 + este / m_por_grado_lon, precision: prec });
  }
  return { fixes, verdad: { distancia_m: v_ms * dur_s } };
}

/** Nivel de audio sintético: ruido de fondo y un pico en cada golpe sembrado. */
export function generarAudio({ dur_s = 30, golpes_ms = [], semilla = 1, t0 = 0, hz = 10 } = {}) {
  const { gauss } = prng(semilla);
  const out = [];
  for (let i = 0; i < dur_s * hz; i++) {
    const tms = (i * 1000) / hz;
    let db = -55 + gauss() * 1.5;
    for (const g of golpes_ms) if (tms >= g - 20 && tms < g + 120) db = -22 + gauss();
    out.push({ t: t0 + tms, db });
  }
  return out;
}

/** Adaptador que reproduce un escenario en tiempo real (modo demo de la interfaz). */
export class SimuladorSensores {
  constructor({ escenario = "tenis", reloj = () => performance.now(), dur_s = 600, semilla = 7 } = {}) {
    this.escenario = escenario;
    this.reloj = reloj;
    this.dur_s = dur_s;
    this.semilla = semilla;
    this._timer = null;
  }

  async iniciar(cb) {
    const t0 = this.reloj();
    const mov = generarMovimiento({
      escenario: this.escenario === "caminar_correr" ? "correr" : this.escenario === "repeticiones" ? "repeticiones" : "tenis",
      dur_s: this.dur_s, semilla: this.semilla, t0, n_reps: this.escenario === "repeticiones" ? 100 : null,
      golpes_suaves: 0,
    });
    const gpsSim = generarRuta({ v_ms: 2.8, dur_s: this.dur_s, t0, semilla: this.semilla });
    const aud = generarAudio({ dur_s: this.dur_s, golpes_ms: mov.verdad.golpes.map((g) => g), semilla: this.semilla, t0 });
    let im = 0, ig = 0, ia = 0;
    this._timer = setInterval(() => {
      const ahora = this.reloj();
      while (im < mov.muestras.length && mov.muestras[im].t <= ahora) cb.movimiento?.(mov.muestras[im++]);
      while (ig < gpsSim.fixes.length && gpsSim.fixes[ig].t <= ahora) cb.gps?.(gpsSim.fixes[ig++]);
      while (ia < aud.length && aud[ia].t <= ahora) cb.audio?.(aud[ia++]);
    }, 20);
    cb.estado?.("Modo demo: datos SIMULADOS, no son tus sensores.");
    return { movimiento: "ok", gps: "ok", audio: "ok" };
  }

  detener() {
    if (this._timer) clearInterval(this._timer);
    this._timer = null;
  }
}
