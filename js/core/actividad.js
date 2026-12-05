import { G, NIVELES, UMBRAL_ACTIVO_RMS, VENTANA_MS } from "./constantes.js";

export function nivelDeRms(rms) {
  let nivel = NIVELES[0];
  for (const n of NIVELES) if (rms >= n.desde) nivel = n;
  return nivel;
}

/**
 * Agrupa las muestras en ventanas de 1 s y calcula, por ventana, el RMS de la
 * aceleración dinámica |mag - g|. Esa medida no depende de cómo esté orientado el celular.
 * Con el RMS se clasifica la intensidad (relativa) y se acumula el tiempo activo.
 */
export class MonitorActividad {
  constructor({ ventana_ms = VENTANA_MS, umbralActivo = UMBRAL_ACTIVO_RMS } = {}) {
    this.ventana_ms = ventana_ms;
    this.umbralActivo = umbralActivo;
    this.reiniciar();
  }

  reiniciar() {
    this.ventanas = [];
    this.tiempo_activo_ms = 0;
    this._suma = 0;
    this._n = 0;
    this._pico = 0;
    this._inicio = null; // inicio de la ventana en curso
    this._rms_activas = 0;
    this._n_activas = 0;
  }

  /** Empieza a contar ventanas desde `t` (inicio de la sesión). */
  iniciar(t) {
    this._inicio = t;
  }

  /** @returns ventanas cerradas por esta muestra */
  procesar(t, mag) {
    if (this._inicio === null) this._inicio = t;
    const cerradas = this._cerrarHasta(t);
    const dyn = Math.abs(mag - G);
    this._suma += dyn * dyn;
    this._n += 1;
    if (mag > this._pico) this._pico = mag;
    return cerradas;
  }

  /** Cierra ventanas por tiempo aunque no lleguen muestras (pantalla apagada, sensor ausente). */
  avanzar(t) {
    if (this._inicio === null) return [];
    return this._cerrarHasta(t);
  }

  _cerrarHasta(t) {
    const cerradas = [];
    while (t - this._inicio >= this.ventana_ms) {
      const fin = this._inicio + this.ventana_ms;
      const v = { t_ini: this._inicio, t_fin: fin };
      if (this._n > 0) {
        v.rms = Math.sqrt(this._suma / this._n);
        v.pico = this._pico;
        v.nivel = nivelDeRms(v.rms).id;
        v.activa = v.rms >= this.umbralActivo;
        if (v.activa) {
          this.tiempo_activo_ms += this.ventana_ms;
          this._rms_activas += v.rms;
          this._n_activas += 1;
        }
      } else {
        v.rms = null; // sin muestras: no se inventa un nivel
        v.pico = null;
        v.nivel = null;
        v.activa = false;
      }
      this.ventanas.push(v);
      cerradas.push(v);
      this._inicio = fin;
      this._suma = 0;
      this._n = 0;
      this._pico = 0;
    }
    return cerradas;
  }

  get intensidad_media() {
    return this._n_activas ? this._rms_activas / this._n_activas : 0;
  }

  get nivelMedio() {
    return this._n_activas ? nivelDeRms(this.intensidad_media).id : "reposo";
  }
}
