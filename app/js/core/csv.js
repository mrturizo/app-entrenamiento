import { SERIE_COLUMNAS } from "./sesion.js";

const RESUMEN_COLUMNAS = [
  "id", "inicio", "simulada", "perfil", "duracion_s", "conteo", "tiempo_activo_s", "pct_activo",
  "intensidad_media_ms2", "nivel_medio", "distancia_m", "ritmo_medio_min_km", "umbral_ms2",
  "mic_max_db", "muestras_movimiento", "fixes_gps", "fixes_descartados",
];

function celda(v) {
  if (v === null || v === undefined) return "";
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function filas(columnas, filas) {
  return [columnas.join(","), ...filas.map((f) => f.map(celda).join(","))].join("\r\n") + "\r\n";
}

/** Un renglón por sesión. */
export function resumenCSV(sesiones) {
  return filas(
    RESUMEN_COLUMNAS,
    sesiones.map((s) => RESUMEN_COLUMNAS.map((c) => s[c])),
  );
}

/** La serie de 1 Hz de una sesión. */
export function serieCSV(sesion) {
  return filas(SERIE_COLUMNAS, sesion.serie);
}

/** Los golpes uno por uno. */
export function golpesCSV(sesion) {
  return filas(
    ["n", "t_s", "pico_ms2", "pico_giro_dps"],
    sesion.golpes.map((g) => [g.n, g.t_s, g.pico_ms2, g.pico_giro_dps]),
  );
}

/** Lee de vuelta un CSV simple (lo usan las pruebas para comprobar el ida y vuelta). */
export function parsearCSV(texto) {
  const filasOut = [];
  let fila = [], cel = "", enComillas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (enComillas) {
      if (c === '"' && texto[i + 1] === '"') { cel += '"'; i++; }
      else if (c === '"') enComillas = false;
      else cel += c;
    } else if (c === '"') enComillas = true;
    else if (c === ",") { fila.push(cel); cel = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && texto[i + 1] === "\n") i++;
      fila.push(cel); cel = ""; filasOut.push(fila); fila = [];
    } else cel += c;
  }
  if (cel !== "" || fila.length) { fila.push(cel); filasOut.push(fila); }
  return filasOut;
}
