import { PERFILES } from "./constantes.js";

export function modulo(x, y, z) {
  return Math.sqrt(x * x + y * y + z * z);
}

/**
 * Detector de golpes / repeticiones por umbral con histéresis y antirrebote.
 * Misma lógica que el firmware del prototipo Wokwi (reloj_muneca/wokwi_swing/sketch.ino):
 * se cuenta al cruzar `umbral` si pasó el antirrebote; no vuelve a armarse hasta bajar de `reposo`.
 * Después del cruce sigue registrando el pico (aceleración y giro) del evento en curso.
 */
export class DetectorGolpes {
  constructor({ umbral, reposo, antirrebote_ms }) {
    this.umbral = umbral;
    this.reposo = reposo;
    this.antirrebote_ms = antirrebote_ms;
    this.reiniciar();
  }

  static dePerfil(perfil, umbralPersonalizado = null) {
    const p = typeof perfil === "string" ? PERFILES[perfil] : perfil;
    if (!p || !p.cuenta) return null;
    const umbral = umbralPersonalizado ?? p.umbral;
    // El reposo sigue al umbral manteniendo la misma separación del perfil.
    const reposo = umbral - (p.umbral - p.reposo);
    return new DetectorGolpes({ umbral, reposo, antirrebote_ms: p.antirrebote_ms });
  }

  reiniciar() {
    this.golpes = [];
    this._armado = true;
    this._ultimo_t = -Infinity;
    this._actual = null;
  }

  get conteo() {
    return this.golpes.length;
  }

  /** @param {{t:number, mag:number, giro?:number}} m  mag = |aceleración con gravedad| (m/s²); giro = |velocidad angular| (°/s) */
  procesar(m) {
    const { t, mag } = m;
    const giro = m.giro ?? 0;
    let nuevo = null;
    if (this._armado) {
      if (mag >= this.umbral && t - this._ultimo_t >= this.antirrebote_ms) {
        nuevo = { n: this.golpes.length + 1, t, mag, pico_acc: mag, pico_giro: giro };
        this.golpes.push(nuevo);
        this._actual = nuevo;
        this._armado = false;
        this._ultimo_t = t;
      }
    } else {
      if (this._actual) {
        if (mag > this._actual.pico_acc) this._actual.pico_acc = mag;
        if (giro > this._actual.pico_giro) this._actual.pico_giro = giro;
      }
      if (mag <= this.reposo) {
        this._armado = true;
        this._actual = null;
      }
    }
    return nuevo;
  }
}
