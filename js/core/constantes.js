// Constantes compartidas del núcleo. Sin DOM, sin Date.now, sin APIs del navegador:
// el núcleo solo recibe muestras con su tiempo `t` (ms, reloj monótono).

export const G = 9.80665; // m/s²

// Perfiles de detección de golpes / repeticiones.
// `tenis` conserva el umbral del firmware del prototipo Wokwi (16 m/s², reposo 12, antirrebote 350 ms).
// `repeticiones` está SIN calibrar con datos reales: es un punto de partida ajustable en la interfaz.
export const PERFILES = {
  tenis: {
    id: "tenis",
    nombre: "Tenis (golpes)",
    etiquetaConteo: "Golpes",
    cuenta: true,
    umbral: 16,
    reposo: 12,
    antirrebote_ms: 350,
    usaGPS: false,
  },
  repeticiones: {
    id: "repeticiones",
    nombre: "Repeticiones",
    etiquetaConteo: "Repeticiones",
    cuenta: true,
    umbral: 12.5,
    reposo: 11,
    antirrebote_ms: 500,
    usaGPS: false,
  },
  caminar_correr: {
    id: "caminar_correr",
    nombre: "Caminar / correr (GPS)",
    etiquetaConteo: "—",
    cuenta: false,
    umbral: null,
    reposo: null,
    antirrebote_ms: null,
    usaGPS: true,
  },
};

// Niveles de intensidad según el RMS de la aceleración dinámica de cada ventana de 1 s (m/s²).
// Son niveles RELATIVOS, no calibrados contra gasto energético: no se estiman calorías.
export const NIVELES = [
  { id: "reposo", nombre: "Reposo", desde: 0 },
  { id: "ligera", nombre: "Ligera", desde: 0.6 },
  { id: "moderada", nombre: "Moderada", desde: 2 },
  { id: "alta", nombre: "Alta", desde: 5 },
];

export const UMBRAL_ACTIVO_RMS = 0.6; // una ventana con RMS >= esto cuenta como tiempo activo
export const VENTANA_MS = 1000;
