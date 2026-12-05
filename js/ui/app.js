import { PERFILES, G } from "../core/constantes.js";
import { Sesion } from "../core/sesion.js";
import { Almacen } from "../core/almacen.js";
import { resumenCSV, serieCSV, golpesCSV } from "../core/csv.js";
import { formatearRitmo } from "../core/gps.js";
import { SensoresWeb } from "../adapters/sensores_web.js";
import { SimuladorSensores } from "../adapters/simulador.js";
import { GraficaVivo } from "./grafica.js";

const $ = (id) => document.getElementById(id);
const reloj = () => performance.now();
const almacen = new Almacen(window.localStorage);

let sesion = null;
let adaptador = null;
let esDemo = false;
let temporizador = null;
let ultimoBorrador = 0;
const avisos = new Map(); // avisos de sensores por clave (gps, movimiento…)

const grafAcc = new GraficaVivo($("graf-acc"), {
  ventana_s: 30, ymin: 0, ymax: 30, paso_ms: 30,
  lineas: [
    { y: () => G, color: "#4a6a85", etiqueta: "gravedad" },
    { y: () => (sesion && sesion.umbral) || 16, color: "#ff5d6c", etiqueta: "umbral" },
  ],
});
const grafVel = new GraficaVivo($("graf-vel"), { ventana_s: 120, ymin: 0, ymax: 5, color: "#6ab0ff", paso_ms: 1000 });

// ---------- utilidades de formato ----------
const mmss = (s) => {
  s = Math.max(0, Math.floor(s));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};
const NIVEL_TXT = { reposo: "Reposo", ligera: "Ligera", moderada: "Moderada", alta: "Alta" };
const fmtDist = (m) => (m == null ? "—" : m >= 1000 ? `${(m / 1000).toFixed(2)} km` : `${Math.round(m)} m`);

function descargar(nombre, texto) {
  const blob = new Blob(["\ufeff" + texto], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// ---------- configuración ----------
function actualizarConfig() {
  const p = PERFILES[$("modo").value];
  $("fila-umbral").hidden = !p.cuenta;
  if (p.cuenta) $("umbral").value = p.umbral;
  $("s-gps").checked = p.usaGPS; // el GPS se activa solo para caminar/correr; se puede cambiar a mano
}
$("modo").addEventListener("change", actualizarConfig);
actualizarConfig();

const seguro = window.isSecureContext;
$("seguro").textContent = seguro ? "Contexto seguro ✓" : "Sin HTTPS ✗";
$("seguro").className = "chip " + (seguro ? "ok" : "alerta");
if (!seguro) {
  $("msg-config").textContent =
    "Esta página no está en HTTPS: el navegador bloqueará movimiento y micrófono. Ábrela por HTTPS o usa el modo demo.";
}

// ---------- sesión ----------
async function comenzar(demo) {
  if (sesion) return;
  const modo = $("modo").value;
  const p = PERFILES[modo];
  esDemo = demo;
  avisos.clear();
  const umbralUI = p.cuenta ? Number($("umbral").value) || p.umbral : null;
  const ahora = Date.now();
  sesion = new Sesion({ perfil: modo, umbral: umbralUI, inicio_epoch_ms: ahora });
  grafAcc.reiniciar(); grafVel.reiniciar();
  grafVel.ymax = 5;
  adaptador = demo ? new SimuladorSensores({ escenario: modo, reloj }) : new SensoresWeb({ reloj });

  const cb = {
    movimiento: (m) => {
      const r = sesion.movimiento(m);
      grafAcc.agregar(m.t, r.mag);
      if (r.golpe) grafAcc.marcar(m.t, r.mag);
    },
    gps: (f) => { sesion.gpsFix(f); },
    audio: (a) => sesion.audio(a),
    estado: (txt, clave = "general") => {
      if (txt) avisos.set(clave, txt); else avisos.delete(clave);
      $("msg-vivo").textContent = [...avisos.values()].join(" · ");
    },
  };

  sesion.iniciar(reloj());
  const opts = demo
    ? {}
    : { movimiento: $("s-mov").checked, gps: $("s-gps").checked, audio: $("s-mic").checked };
  $("msg-config").textContent = "";
  $("btn-iniciar").disabled = true; $("btn-demo").disabled = true;
  let estado;
  try {
    estado = await adaptador.iniciar(cb, opts);
  } catch (e) {
    $("msg-config").textContent = `No se pudo iniciar: ${e}`;
    $("btn-iniciar").disabled = false; $("btn-demo").disabled = false;
    sesion = null;
    return;
  }
  const problemas = Object.entries(estado).filter(([, v]) => v !== "ok" && v !== "omitido").map(([k, v]) => `${k}: ${v}`);
  const algunoOk = Object.values(estado).some((v) => v === "ok");
  if (!algunoOk) {
    $("msg-config").textContent = problemas.join(" · ") || "No hay ningún sensor activo.";
    adaptador.detener(); sesion = null;
    $("btn-iniciar").disabled = false; $("btn-demo").disabled = false;
    return;
  }
  sesion.iniciar(reloj()); // reinicia el cronómetro cuando ya están concedidos los permisos
  $("vista-config").hidden = true;
  $("vista-vivo").hidden = false;
  $("v-demo").hidden = !demo;
  $("v-etq-conteo").textContent = p.cuenta ? p.etiquetaConteo : "Distancia";
  $("bloque-vel").hidden = !(estado.gps === "ok");
  problemas.forEach((p, i) => avisos.set(`inicio${i}`, p));
  $("msg-vivo").textContent = [...avisos.values()].join(" · ");
  temporizador = setInterval(tic, 200);
  tic();
}

function tic() {
  if (!sesion) return;
  const t = reloj();
  sesion.avanzar(t);
  const v = sesion.vivo(t);
  $("v-tiempo").textContent = mmss(v.duracion_s);
  $("v-conteo").textContent = v.conteo == null ? fmtDist(v.distancia_m) : String(v.conteo);
  $("v-activo").textContent = mmss(v.tiempo_activo_s);
  $("v-nivel").textContent = v.nivel_actual ? NIVEL_TXT[v.nivel_actual] : "—";
  $("v-dist").textContent = v.sensores.gps ? fmtDist(v.distancia_m) : "—";
  $("v-ritmo").textContent = v.sensores.gps ? v.ritmo_texto : "—";
  $("v-mic").textContent = v.mic_db == null ? "—" : v.mic_db.toFixed(0);
  $("v-prec").textContent = v.precision_gps == null ? "—" : `±${Math.round(v.precision_gps)} m`;
  grafAcc.dibujar(t);
  if (v.sensores.gps) {
    if (sesion.gps.vel_ms != null) grafVel.agregar(t, sesion.gps.vel_ms);
    grafVel.dibujar(t);
  }
  if (t - ultimoBorrador > 10000) {
    ultimoBorrador = t;
    almacen.guardarBorrador({ ...sesion.registro(t), simulada: esDemo });
  }
}

function terminar() {
  if (!sesion) return;
  clearInterval(temporizador); temporizador = null;
  const t = reloj();
  sesion.avanzar(t);
  adaptador.detener();
  const registro = { ...sesion.registro(t), simulada: esDemo };
  const r = almacen.guardar(registro);
  almacen.quitarBorrador();
  sesion = null; adaptador = null;
  $("vista-vivo").hidden = true;
  $("vista-config").hidden = false;
  $("btn-iniciar").disabled = false; $("btn-demo").disabled = false;
  $("msg-hist").textContent = r.ok ? `Sesión guardada (${mmss(registro.duracion_s)}).` : r.error;
  renderHistorial();
}

$("btn-iniciar").addEventListener("click", () => comenzar(false));
$("btn-demo").addEventListener("click", () => comenzar(true));
$("btn-detener").addEventListener("click", terminar);

// ---------- historial ----------
function renderHistorial() {
  const lista = $("lista");
  const sesiones = almacen.listar().slice().reverse();
  lista.innerHTML = "";
  $("vacio").hidden = sesiones.length > 0;
  $("btn-csv-resumen").hidden = sesiones.length === 0;
  for (const s of sesiones) {
    const li = document.createElement("li");
    li.dataset.id = s.id;
    const fecha = new Date(s.inicio_epoch_ms).toLocaleString("es-CO", { dateStyle: "medium", timeStyle: "short" });
    const partes = [`${mmss(s.duracion_s)} totales`, `${mmss(s.tiempo_activo_s)} activos`];
    if (s.conteo != null) partes.unshift(`${s.conteo} ${PERFILES[s.perfil]?.etiquetaConteo?.toLowerCase() ?? "eventos"}`);
    if (s.distancia_m != null) partes.push(fmtDist(s.distancia_m));
    if (s.ritmo_medio_min_km != null) partes.push(`${formatearRitmo(s.ritmo_medio_min_km)} min/km`);
    partes.push(`intensidad ${NIVEL_TXT[s.nivel_medio] ?? "—"}`);
    li.innerHTML = `<div class="t"></div><div class="d"></div><div class="acc"></div>`;
    li.querySelector(".t").textContent = `${s.nombre_perfil}${s.simulada ? " (demo)" : ""}${s.recuperada ? " (recuperada)" : ""} · ${fecha}`;
    li.querySelector(".d").textContent = partes.join(" · ");
    const acc = li.querySelector(".acc");
    const mk = (txt, fn, cls = "secundario") => {
      const b = document.createElement("button");
      b.type = "button"; b.className = `${cls} chico`; b.textContent = txt; b.addEventListener("click", fn); acc.appendChild(b);
      return b;
    };
    const base = `sesion_${new Date(s.inicio_epoch_ms).toISOString().slice(0, 19).replace(/[:T]/g, "-")}`;
    mk("CSV serie", () => descargar(`${base}_serie.csv`, serieCSV(s))).dataset.accion = "serie";
    if (s.golpes && s.golpes.length) mk("CSV golpes", () => descargar(`${base}_golpes.csv`, golpesCSV(s))).dataset.accion = "golpes";
    mk("Borrar", () => {
      if (confirm("¿Borrar esta sesión de este dispositivo?")) { almacen.borrar(s.id); renderHistorial(); }
    }, "peligro").dataset.accion = "borrar";
    lista.appendChild(li);
  }
}
$("btn-csv-resumen").addEventListener("click", () => descargar("entrenamiento_resumen.csv", resumenCSV(almacen.listar())));

// ---------- arranque ----------
const recuperada = almacen.recuperarBorrador();
if (recuperada) $("msg-hist").textContent = "Se recuperó una sesión que quedó a medias.";
renderHistorial();

if ("serviceWorker" in navigator && window.isSecureContext) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}

// Ganchos para pruebas automáticas (no afectan el uso normal).
window.__entrenamiento = { get sesion() { return sesion; }, grafAcc, grafVel };
