import test from "node:test";
import assert from "node:assert/strict";
import { DetectorGolpes } from "../app/js/core/detector.js";
import { MonitorActividad, nivelDeRms } from "../app/js/core/actividad.js";
import { RastroGPS, haversine, formatearRitmo } from "../app/js/core/gps.js";
import { Sesion } from "../app/js/core/sesion.js";
import { resumenCSV, serieCSV, golpesCSV, parsearCSV } from "../app/js/core/csv.js";
import { Almacen } from "../app/js/core/almacen.js";
import { generarMovimiento, generarRuta, generarAudio } from "../app/js/adapters/simulador.js";

function correr(sesion, muestras, fixes = [], audio = []) {
  const todo = [
    ...muestras.map((m) => ({ t: m.t, k: "m", d: m })),
    ...fixes.map((f) => ({ t: f.t, k: "g", d: f })),
    ...audio.map((a) => ({ t: a.t, k: "a", d: a })),
  ].sort((a, b) => a.t - b.t);
  for (const e of todo) {
    if (e.k === "m") sesion.movimiento(e.d);
    else if (e.k === "g") sesion.gpsFix(e.d);
    else sesion.audio(e.d);
  }
  const fin = todo[todo.length - 1].t;
  sesion.avanzar(fin);
  return fin;
}

test("detector: cuenta exactamente 12 golpes de tenis sembrados (varias semillas)", () => {
  for (const semilla of [1, 2, 3, 4, 5]) {
    const { muestras, verdad } = generarMovimiento({ escenario: "tenis", dur_s: 45, n_golpes: 12, semilla });
    const s = new Sesion({ perfil: "tenis" });
    correr(s, muestras);
    assert.equal(verdad.golpes.length, 12);
    assert.equal(s.detector.conteo, 12, `semilla ${semilla}`);
    // cada golpe detectado cae cerca del instante sembrado (±150 ms)
    s.detector.golpes.forEach((g, i) => assert.ok(Math.abs(g.t - verdad.golpes[i]) < 150, `golpe ${i}`));
  }
});

test("detector: golpes suaves (mov. que no llega al umbral) no cuentan", () => {
  const { muestras, verdad } = generarMovimiento({ escenario: "tenis", dur_s: 40, n_golpes: 8, golpes_suaves: 6, semilla: 11 });
  const s = new Sesion({ perfil: "tenis" });
  correr(s, muestras);
  assert.equal(s.detector.conteo, verdad.golpes.length);
});

test("detector: caminar y reposo dan 0 golpes de tenis", () => {
  for (const escenario of ["reposo", "caminar"]) {
    const { muestras } = generarMovimiento({ escenario, dur_s: 60, semilla: 3 });
    const s = new Sesion({ perfil: "tenis" });
    correr(s, muestras);
    assert.equal(s.detector.conteo, 0, escenario);
  }
});

test("detector: antirrebote y rearmado (misma lógica que el firmware)", () => {
  const d = new DetectorGolpes({ umbral: 16, reposo: 12, antirrebote_ms: 350 });
  // dos cruces separados 100 ms pero sin pasar por reposo: 1 solo golpe
  d.procesar({ t: 0, mag: 18 });
  d.procesar({ t: 50, mag: 14 });
  d.procesar({ t: 100, mag: 19 });
  assert.equal(d.conteo, 1);
  // baja a reposo y vuelve a subir tras el antirrebote: 2º golpe
  d.procesar({ t: 200, mag: 10 });
  d.procesar({ t: 300, mag: 20 }); // antirrebote (300 < 350): no
  assert.equal(d.conteo, 1);
  d.procesar({ t: 320, mag: 10 });
  d.procesar({ t: 400, mag: 20 });
  assert.equal(d.conteo, 2);
  // el pico se actualiza mientras dura el evento
  d.procesar({ t: 420, mag: 25, giro: 700 });
  assert.equal(d.golpes[1].pico_acc, 25);
  assert.equal(d.golpes[1].pico_giro, 700);
});

test("repeticiones: cuenta 10 ciclos simulados", () => {
  const { muestras } = generarMovimiento({ escenario: "repeticiones", dur_s: 40, n_reps: 10, semilla: 5 });
  const s = new Sesion({ perfil: "repeticiones" });
  correr(s, muestras);
  assert.equal(s.detector.conteo, 10);
});

test("umbral personalizado se respeta y conserva la separación con el reposo", () => {
  const d = DetectorGolpes.dePerfil("tenis", 20);
  assert.equal(d.umbral, 20);
  assert.equal(d.reposo, 16);
});

test("actividad: tiempo activo e intensidad por tramos (10 s reposo, 20 s correr, 10 s reposo)", () => {
  const a = generarMovimiento({ escenario: "reposo", dur_s: 10, semilla: 1, t0: 0 }).muestras;
  const b = generarMovimiento({ escenario: "correr", dur_s: 20, semilla: 2, t0: 10000 }).muestras;
  const c = generarMovimiento({ escenario: "reposo", dur_s: 10, semilla: 3, t0: 30000 }).muestras;
  const s = new Sesion({ perfil: "caminar_correr" });
  correr(s, [...a, ...b, ...c]);
  const r = s.registro();
  assert.ok(r.tiempo_activo_s >= 19 && r.tiempo_activo_s <= 21, `tiempo activo ${r.tiempo_activo_s}`);
  assert.ok(r.duracion_s >= 39.9 && r.duracion_s <= 40.1);
  assert.ok(r.pct_activo > 45 && r.pct_activo < 55);
  assert.ok(["moderada", "alta"].includes(r.nivel_medio), r.nivel_medio);
  const filas = r.serie.map((f) => f[3]);
  assert.ok(filas.slice(0, 9).every((n) => n === "reposo"), "primeros 9 s en reposo");
  assert.ok(filas.slice(11, 29).every((n) => n !== "reposo"), "tramo de carrera no es reposo");
  assert.equal(r.conteo, null);
});

test("niveles de intensidad: cortes", () => {
  assert.equal(nivelDeRms(0.1).id, "reposo");
  assert.equal(nivelDeRms(1).id, "ligera");
  assert.equal(nivelDeRms(3).id, "moderada");
  assert.equal(nivelDeRms(8).id, "alta");
});

test("actividad: una ventana sin muestras no inventa nivel ni cuenta como activa", () => {
  const m = new MonitorActividad();
  m.iniciar(0);
  m.avanzar(3000);
  assert.equal(m.ventanas.length, 3);
  assert.ok(m.ventanas.every((v) => v.rms === null && v.activa === false));
  assert.equal(m.tiempo_activo_ms, 0);
});

test("gps: haversine y formato de ritmo", () => {
  // 0.001° de latitud ≈ 111.2 m
  assert.ok(Math.abs(haversine(3.45, -76.53, 3.451, -76.53) - 111.2) < 0.5);
  assert.equal(formatearRitmo(5.5), "5:30");
  assert.equal(formatearRitmo(5.999), "6:00");
  assert.equal(formatearRitmo(null), "—");
});

test("gps: ruta de 360 s a 3 m/s (1080 m) con ruido ±2 m: distancia a ±3 % y ritmo ≈ 5:33", () => {
  for (const semilla of [1, 2, 3]) {
    const { fixes, verdad } = generarRuta({ v_ms: 3, dur_s: 360, semilla, precision: 6, sigma_m: 2 });
    const g = new RastroGPS();
    fixes.forEach((f) => g.procesar(f));
    const err = Math.abs(g.distancia_m - verdad.distancia_m) / verdad.distancia_m;
    assert.ok(err < 0.03, `semilla ${semilla}: ${g.distancia_m.toFixed(0)} m vs ${verdad.distancia_m} (${(err * 100).toFixed(1)} %)`);
    const ritmo = g.ritmo_medio;
    assert.ok(Math.abs(ritmo - 1000 / 3 / 60) < 0.35, `ritmo ${ritmo}`);
    assert.ok(Math.abs(g.ritmo_actual - 5.55) < 0.8, `ritmo actual ${g.ritmo_actual}`);
  }
});

test("gps: quedarse quieto 2 min con ruido no acumula distancia", () => {
  const { fixes } = generarRuta({ v_ms: 0, dur_s: 120, semilla: 4, precision: 8, sigma_m: 2 });
  const g = new RastroGPS();
  fixes.forEach((f) => g.procesar(f));
  assert.ok(g.distancia_m < 5, `distancia quieto: ${g.distancia_m}`);
  assert.equal(g.ritmo_actual, null);
});

test("gps: descarta fixes con mala precisión y saltos imposibles", () => {
  const { fixes } = generarRuta({
    v_ms: 3, dur_s: 120, semilla: 6, precision: 6, sigma_m: 1,
    mala_precision: [{ desde_s: 40, hasta_s: 50, precision: 80 }],
    saltos: [{ t_s: 80, m: 500 }],
  });
  const g = new RastroGPS();
  fixes.forEach((f) => g.procesar(f));
  assert.equal(g.descartes.precision, 11);
  assert.ok(g.descartes.velocidad >= 1);
  assert.ok(Math.abs(g.distancia_m - 360) / 360 < 0.06, `distancia ${g.distancia_m}`);
});

test("sesión completa con los tres sensores simulados: resumen coherente", () => {
  const dur = 60;
  const mov = generarMovimiento({ escenario: "tenis", dur_s: dur, n_golpes: 15, semilla: 21 });
  const ruta = generarRuta({ v_ms: 1.4, dur_s: dur, semilla: 21 });
  const aud = generarAudio({ dur_s: dur, golpes_ms: mov.verdad.golpes, semilla: 21 });
  const s = new Sesion({ perfil: "tenis", inicio_epoch_ms: 1764900000000 });
  correr(s, mov.muestras, ruta.fixes, aud);
  const r = s.registro();
  assert.equal(r.conteo, 15);
  assert.equal(r.golpes.length, 15);
  assert.ok(r.golpes.every((g) => g.pico_ms2 >= 16 && g.pico_giro_dps > 300));
  assert.ok(Math.abs(r.distancia_m - 1.4 * dur) / (1.4 * dur) < 0.12, `distancia ${r.distancia_m}`);
  assert.deepEqual(r.sensores, { movimiento: true, gps: true, audio: true });
  assert.ok(r.mic_max_db > -30 && r.mic_max_db < -15);
  assert.ok(r.serie.length >= 58 && r.serie.length <= 60);
  assert.equal(r.serie[r.serie.length - 1][4], 15);
});

test("sesión sin GPS ni audio: distancia y mic quedan en null (no se inventan)", () => {
  const mov = generarMovimiento({ escenario: "tenis", dur_s: 10, n_golpes: 2, semilla: 2 });
  const s = new Sesion({ perfil: "tenis" });
  correr(s, mov.muestras);
  const r = s.registro();
  assert.equal(r.distancia_m, null);
  assert.equal(r.ritmo_medio_min_km, null);
  assert.equal(r.mic_max_db, null);
  assert.equal(r.sensores.gps, false);
});

test("CSV: resumen, serie y golpes hacen ida y vuelta, y escapan comas y comillas", () => {
  const mov = generarMovimiento({ escenario: "tenis", dur_s: 20, n_golpes: 4, semilla: 9 });
  const s1 = new Sesion({ perfil: "tenis", inicio_epoch_ms: 1000, id: 'a,"b"' });
  correr(s1, mov.muestras);
  const r1 = s1.registro();
  const s2 = new Sesion({ perfil: "caminar_correr", inicio_epoch_ms: 2000, id: "c" });
  correr(s2, generarMovimiento({ escenario: "caminar", dur_s: 10, semilla: 1 }).muestras);
  const r2 = s2.registro();

  const filas = parsearCSV(resumenCSV([r1, r2]));
  assert.equal(filas.length, 3);
  assert.equal(filas[1][0], 'a,"b"');
  assert.equal(Number(filas[1][filas[0].indexOf("conteo")]), r1.conteo);
  assert.equal(filas[2][filas[0].indexOf("conteo")], ""); // null -> vacío
  assert.equal(filas[2][filas[0].indexOf("perfil")], "caminar_correr");

  const fs = parsearCSV(serieCSV(r1));
  assert.equal(fs.length, r1.serie.length + 1);
  assert.equal(fs[0][0], "t_s");
  assert.equal(Number(fs[fs.length - 1][4]), r1.conteo);

  const fg = parsearCSV(golpesCSV(r1));
  assert.equal(fg.length, r1.golpes.length + 1);
});

class FakeStorage {
  constructor(limite = Infinity) { this.d = new Map(); this.limite = limite; }
  getItem(k) { return this.d.has(k) ? this.d.get(k) : null; }
  setItem(k, v) {
    const total = [...this.d].reduce((a, [kk, vv]) => a + (kk === k ? 0 : vv.length), 0) + v.length;
    if (total > this.limite) { const e = new Error("quota"); e.name = "QuotaExceededError"; throw e; }
    this.d.set(k, v);
  }
  removeItem(k) { this.d.delete(k); }
}

test("almacén: guarda, lista ordenado, reemplaza por id y borra", () => {
  const al = new Almacen(new FakeStorage());
  const mk = (id, t) => new Sesion({ perfil: "tenis", id, inicio_epoch_ms: t }).registro(0);
  assert.deepEqual(al.listar(), []);
  assert.ok(al.guardar(mk("b", 2000)).ok);
  assert.ok(al.guardar(mk("a", 1000)).ok);
  assert.deepEqual(al.listar().map((s) => s.id), ["a", "b"]);
  al.guardar({ ...mk("a", 1000), conteo: 99 });
  assert.equal(al.listar().length, 2);
  assert.equal(al.listar()[0].conteo, 99);
  al.borrar("a");
  assert.deepEqual(al.listar().map((s) => s.id), ["b"]);
});

test("almacén: si el almacenamiento está lleno devuelve error y no pierde lo anterior", () => {
  const st = new FakeStorage(2000);
  const al = new Almacen(st);
  const chica = new Sesion({ perfil: "tenis", id: "x", inicio_epoch_ms: 1 }).registro(0);
  assert.ok(al.guardar(chica).ok);
  const grande = { ...chica, id: "y", inicio_epoch_ms: 2, serie: new Array(500).fill([1, 2, 3, "ligera", 0, null, null, null, null]) };
  const r = al.guardar(grande);
  assert.equal(r.ok, false);
  assert.match(r.error, /lleno|Quota/);
  assert.deepEqual(al.listar().map((s) => s.id), ["x"]);
});

test("almacén: JSON corrupto no rompe; borrador se recupera como sesión", () => {
  const st = new FakeStorage();
  st.setItem("entrenamiento.sesiones.v1", "{no es json");
  const al = new Almacen(st);
  assert.deepEqual(al.listar(), []);
  const s = new Sesion({ perfil: "tenis", id: "borr", inicio_epoch_ms: 5 });
  const mov = generarMovimiento({ escenario: "tenis", dur_s: 12, n_golpes: 3, semilla: 1 });
  correr(s, mov.muestras);
  al.guardarBorrador(s.registro());
  const rec = al.recuperarBorrador();
  assert.equal(rec.recuperada, true);
  assert.equal(al.listar()[0].id, "borr");
  assert.equal(al.leerBorrador(), null);
});

test("el núcleo no depende del navegador (portabilidad): sin document/window/navigator/Date.now", async () => {
  const { readFileSync, readdirSync } = await import("node:fs");
  const dir = new URL("../app/js/core/", import.meta.url);
  for (const f of readdirSync(dir)) {
    const src = readFileSync(new URL(f, dir), "utf8");
    assert.ok(!/\b(document|window|navigator|performance\.now|Date\.now)\b/.test(src.replace(/\/\/.*$/gm, "")), `${f} usa APIs del navegador`);
  }
});
