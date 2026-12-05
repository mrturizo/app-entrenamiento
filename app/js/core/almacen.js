const CLAVE = "entrenamiento.sesiones.v1";
const CLAVE_BORRADOR = "entrenamiento.borrador.v1";

/**
 * Guarda sesiones en localStorage (o en cualquier objeto con getItem/setItem/removeItem,
 * para poder probarlo sin navegador). Nunca lanza: devuelve {ok, error}.
 */
export class Almacen {
  constructor(storage) {
    this.storage = storage;
  }

  listar() {
    try {
      const txt = this.storage.getItem(CLAVE);
      const arr = txt ? JSON.parse(txt) : [];
      return Array.isArray(arr) ? arr : [];
    } catch {
      return [];
    }
  }

  guardar(sesion) {
    const todas = this.listar().filter((s) => s.id !== sesion.id);
    todas.push(sesion);
    todas.sort((a, b) => a.inicio_epoch_ms - b.inicio_epoch_ms);
    try {
      this.storage.setItem(CLAVE, JSON.stringify(todas));
      return { ok: true };
    } catch (e) {
      return { ok: false, error: `No se pudo guardar (¿almacenamiento lleno?): ${e && e.name ? e.name : e}` };
    }
  }

  borrar(id) {
    const todas = this.listar().filter((s) => s.id !== id);
    try {
      this.storage.setItem(CLAVE, JSON.stringify(todas));
      return { ok: true };
    } catch (e) {
      return { ok: false, error: String(e) };
    }
  }

  guardarBorrador(registro) {
    try {
      this.storage.setItem(CLAVE_BORRADOR, JSON.stringify(registro));
      return true;
    } catch {
      return false;
    }
  }

  leerBorrador() {
    try {
      const t = this.storage.getItem(CLAVE_BORRADOR);
      return t ? JSON.parse(t) : null;
    } catch {
      return null;
    }
  }

  quitarBorrador() {
    try { this.storage.removeItem(CLAVE_BORRADOR); } catch { /* nada */ }
  }

  /** Si quedó un borrador (la pestaña se cerró a mitad de sesión), lo pasa a sesión guardada. */
  recuperarBorrador() {
    const b = this.leerBorrador();
    if (!b) return null;
    b.recuperada = true;
    const r = this.guardar(b);
    if (r.ok) this.quitarBorrador();
    return r.ok ? b : null;
  }
}
