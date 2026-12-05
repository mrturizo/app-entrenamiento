import { PERFILES } from "./constantes.js";
import { DetectorGolpes, modulo } from "./detector.js";
import { MonitorActividad } from "./actividad.js";
import { RastroGPS, formatearRitmo } from "./gps.js";

export const SERIE_COLUMNAS = [
  "t_s", "rms_ms2", "pico_ms2", "nivel", "golpes_acum", "distancia_m", "vel_ms", "ritmo_min_km", "mic_db",
];

const r2 = (v) => (v == null || !isFinite(v) ? null : Math.round(v * 100) / 100);

/**
 * Una sesión de entrenamiento. Es el único punto de entrada del núcleo:
 * el adaptador (web, simulador, o en el futuro Wear OS) le pasa muestras ya normalizadas.
 *
 * Muestra de movimiento: {t, ax, ay, az, gx?, gy?, gz?}  (m/s² con gravedad, °/s)
 * Fix GPS:               {t, lat, lon, precision?}
 * Nivel de audio:        {t, db}   (dBFS, sin guardar audio)
 * `t` siempre en ms de un reloj monótono (mismo reloj para los tres).
 */
export class Sesion {
  constructor({ perfil = "tenis", umbral = null, id = null, inicio_epoch_ms = 0, opcionesGPS = {} } = {}) {
    this.perfil = PERFILES[perfil];
    if (!this.perfil) throw new Error(`Perfil desconocido: ${perfil}`);
    this.id = id ?? `s${inicio_epoch_ms}`;
    this.inicio_epoch_ms = inicio_epoch_ms;
    this.detector = DetectorGolpes.dePerfil(this.perfil, umbral);
    this.umbral = this.detector ? this.detector.umbral : null;
    this.actividad = new MonitorActividad();
    this.gps = new RastroGPS(opcionesGPS);
    this.serie = [];
    this.n_muestras_mov = 0;
    this.n_fixes = 0;
    this.sensores = { movimiento: false, gps: false, audio: false };
    this.mic_max_db = null;
    this._mic = { suma: 0, n: 0 };
    this._mic_ultimo = null;
    this._t0 = null;
    this._t_ultimo = null;
  }

  iniciar(t) {
    this._t0 = t;
    this._t_ultimo = t;
    this.actividad.iniciar(t);
  }

  _asegurarInicio(t) {
    if (this._t0 === null) this.iniciar(t);
  }

  movimiento(m) {
    this._asegurarInicio(m.t);
    this.sensores.movimiento = true;
    this.n_muestras_mov++;
    this._t_ultimo = Math.max(this._t_ultimo, m.t);
    const mag = modulo(m.ax, m.ay, m.az);
    const giro = m.gx == null ? 0 : modulo(m.gx, m.gy ?? 0, m.gz ?? 0);
    const cerradas = this.actividad.procesar(m.t, mag);
    this._volcar(cerradas);
    let golpe = null;
    if (this.detector) {
      golpe = this.detector.procesar({ t: m.t, mag, giro });
    }
    return { mag, golpe };
  }

  gpsFix(fix) {
    this._asegurarInicio(fix.t);
    this.sensores.gps = true;
    this.n_fixes++;
    this._t_ultimo = Math.max(this._t_ultimo, fix.t);
    return this.gps.procesar(fix);
  }

  audio({ t, db }) {
    this._asegurarInicio(t);
    this.sensores.audio = true;
    this._t_ultimo = Math.max(this._t_ultimo, t);
    if (db == null || !isFinite(db)) return;
    this._mic.suma += db;
    this._mic.n += 1;
    this._mic_ultimo = db;
    if (this.mic_max_db === null || db > this.mic_max_db) this.mic_max_db = db;
  }

  /** Llamar con un temporizador de la interfaz para cerrar ventanas aunque no lleguen muestras. */
  avanzar(t) {
    if (this._t0 === null) return [];
    this._t_ultimo = Math.max(this._t_ultimo, t);
    const cerradas = this.actividad.avanzar(t);
    this._volcar(cerradas);
    return cerradas;
  }

  _volcar(ventanas) {
    for (const v of ventanas) {
      const t_s = (v.t_fin - this._t0) / 1000;
      const mic = this._mic.n ? this._mic.suma / this._mic.n : null;
      this._mic = { suma: 0, n: 0 };
      this.serie.push([
        r2(t_s),
        r2(v.rms),
        r2(v.pico),
        v.nivel,
        this.detector ? this.detector.conteo : null,
        this.sensores.gps ? r2(this.gps.distancia_m) : null,
        this.sensores.gps ? r2(this.gps.vel_ms) : null,
        this.sensores.gps ? r2(this.gps.ritmo_actual) : null,
        r2(mic),
      ]);
    }
  }

  /** Estado para pintar la pantalla en vivo. */
  vivo(t) {
    const dur = this._t0 === null ? 0 : Math.max(0, (t - this._t0) / 1000);
    const ult = this.serie[this.serie.length - 1];
    return {
      duracion_s: dur,
      conteo: this.detector ? this.detector.conteo : null,
      umbral: this.umbral,
      tiempo_activo_s: this.actividad.tiempo_activo_ms / 1000,
      nivel_actual: ult ? ult[3] : null,
      rms_actual: ult ? ult[1] : null,
      distancia_m: this.gps.distancia_m,
      ritmo_actual: this.gps.ritmo_actual,
      ritmo_texto: formatearRitmo(this.gps.ritmo_actual),
      precision_gps: this.gps.ultima_precision,
      mic_db: this._mic_ultimo,
      sensores: { ...this.sensores },
    };
  }

  /** Registro serializable (también sirve de borrador a mitad de sesión). */
  registro(t_fin = this._t_ultimo) {
    const dur = this._t0 === null ? 0 : Math.max(0, (t_fin - this._t0) / 1000);
    const activo = this.actividad.tiempo_activo_ms / 1000;
    return {
      version: 1,
      id: this.id,
      inicio: new Date(this.inicio_epoch_ms).toISOString(),
      inicio_epoch_ms: this.inicio_epoch_ms,
      perfil: this.perfil.id,
      nombre_perfil: this.perfil.nombre,
      duracion_s: r2(dur),
      umbral_ms2: this.umbral,
      conteo: this.detector ? this.detector.conteo : null,
      golpes: this.detector
        ? this.detector.golpes.map((g) => ({
            n: g.n,
            t_s: r2((g.t - this._t0) / 1000),
            pico_ms2: r2(g.pico_acc),
            pico_giro_dps: r2(g.pico_giro),
          }))
        : [],
      tiempo_activo_s: r2(activo),
      pct_activo: dur > 0 ? r2((activo / dur) * 100) : 0,
      intensidad_media_ms2: r2(this.actividad.intensidad_media),
      nivel_medio: this.actividad.nivelMedio,
      distancia_m: this.sensores.gps ? r2(this.gps.distancia_m) : null,
      ritmo_medio_min_km: this.sensores.gps ? r2(this.gps.ritmo_medio) : null,
      fixes_gps: this.n_fixes,
      fixes_descartados: this.gps.fixes_descartados,
      muestras_movimiento: this.n_muestras_mov,
      mic_max_db: r2(this.mic_max_db),
      sensores: { ...this.sensores },
      serie_columnas: SERIE_COLUMNAS,
      serie: this.serie,
    };
  }
}
