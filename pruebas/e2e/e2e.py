#!/usr/bin/env python3
"""Pruebas de extremo a extremo en Chrome (emulando un celular) con datos SIMULADOS.

Los adaptadores reales (DeviceMotion, Geolocation, micrófono) se ejercitan así:
- movimiento: se despachan DeviceMotionEvent sintéticos en tiempo real (generados con simulador.js)
- GPS: Playwright emula posiciones con context.set_geolocation
- micrófono: Chrome con --use-fake-device-for-media-stream (señal de prueba, no un micrófono real)
Uso: python3 pruebas/e2e/e2e.py   (levanta su propio servidor en 127.0.0.1:8099)
"""
import csv, io, json, subprocess, sys, time, math, struct, tempfile, wave
from pathlib import Path
from playwright.sync_api import sync_playwright

RAIZ = Path(__file__).resolve().parents[2]
CAP = RAIZ / "pruebas" / "capturas"
CAP.mkdir(exist_ok=True)
URL = "http://127.0.0.1:8099/index.html"
resultados = []

def chequear(nombre, ok, detalle=""):
    resultados.append({"prueba": nombre, "ok": bool(ok), "detalle": detalle})
    print(("OK   " if ok else "FALLA"), nombre, "-", detalle, flush=True)

INYECTAR = """
async ({escenario, dur_s, opts}) => {
  const sim = await import('/js/adapters/simulador.js');
  const {muestras, verdad} = sim.generarMovimiento({escenario, dur_s, hz: 50, ...opts});
  window.__verdad = verdad;
  const t0 = performance.now();
  let i = 0;
  window.__inyeccion = new Promise((fin) => {
    const timer = setInterval(() => {
      const ahora = performance.now() - t0;
      while (i < muestras.length && muestras[i].t <= ahora) {
        const m = muestras[i++];
        window.dispatchEvent(new DeviceMotionEvent('devicemotion', {
          accelerationIncludingGravity: {x: m.ax, y: m.ay, z: m.az},
          rotationRate: {alpha: m.gx, beta: m.gy, gamma: m.gz}, interval: 20,
        }));
      }
      if (i >= muestras.length) { clearInterval(timer); fin(verdad); }
    }, 10);
  });
  return true;
}
"""

def crear_tono():
    """WAV de prueba: 0,5 s de tono fuerte cada 2 s sobre un fondo casi silencioso (se repite en bucle)."""
    ruta = Path(tempfile.gettempdir()) / "entrenamiento_tono_prueba.wav"
    w = wave.open(str(ruta), "wb"); w.setnchannels(1); w.setsampwidth(2); w.setframerate(48000)
    for i in range(48000 * 6):
        t = i / 48000
        amp = 0.3 if (t % 2) < 0.5 else 0.002
        w.writeframes(struct.pack("<h", int(32767 * amp * math.sin(2 * math.pi * 440 * t))))
    w.close()
    return str(ruta)

def main():
    tono = crear_tono()
    srv = subprocess.Popen([sys.executable, "-m", "http.server", "8099", "--bind", "127.0.0.1", "--directory", str(RAIZ / "app")],
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(1)
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(
                executable_path="/usr/bin/google-chrome", headless=True,
                args=["--no-sandbox", "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", f"--use-file-for-fake-audio-capture={tono}"],
            )
            ctx = browser.new_context(
                viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True,
                permissions=["geolocation", "microphone", "accelerometer", "gyroscope"], geolocation={"latitude": 3.45, "longitude": -76.53, "accuracy": 5},
                accept_downloads=True, locale="es-CO", timezone_id="America/Bogota",
            )
            page = ctx.new_page()
            errores = []
            page.on("pageerror", lambda e: errores.append(str(e)))
            page.on("console", lambda m: errores.append(m.text) if m.type == "error" else None)
            page.goto(URL)
            page.wait_for_selector("#btn-iniciar")
            chequear("contexto seguro en localhost", page.inner_text("#seguro").startswith("Contexto seguro"), page.inner_text("#seguro"))
            page.screenshot(path=str(CAP / "01_inicio.png"))

            # ---- A. Tenis con los tres sensores reales (eventos inyectados) ----
            page.select_option("#modo", "tenis")
            page.check("#s-gps")
            page.click("#btn-iniciar")
            page.wait_for_selector("#vista-vivo:not([hidden])")
            # GPS emulado: ~3 m/s hacia el este mientras se inyecta el movimiento
            lon0, lat0 = -76.53, 3.45
            m_por_grado_lon = 111320 * math.cos(math.radians(lat0))
            tarea = {"escenario": "tenis", "dur_s": 24, "opts": {"semilla": 42, "n_golpes": 8}}
            page.evaluate(INYECTAR, tarea)  # arranca en segundo plano
            for s_ in range(26):
                ctx.set_geolocation({"latitude": lat0, "longitude": lon0 + (3.0 * s_) / m_por_grado_lon, "accuracy": 5})
                if s_ == 15:
                    page.screenshot(path=str(CAP / "02_en_vivo_tenis.png"))
                time.sleep(1)
            res = {"v": page.evaluate("() => window.__inyeccion")}
            vivo = page.evaluate("() => { const s = window.__entrenamiento.sesion; return s.vivo(performance.now()); }")
            n_golpes = len(res["v"]["golpes"])
            chequear("tenis: conteo en vivo = golpes sembrados", vivo["conteo"] == n_golpes, f"{vivo['conteo']} de {n_golpes}")
            chequear("tenis: todos los sensores activos", all(vivo["sensores"].values()), json.dumps(vivo["sensores"]))
            chequear("gráfica en vivo con puntos y marcas", page.evaluate("() => window.__entrenamiento.grafAcc.ultimoDibujo.puntos > 100 && window.__entrenamiento.grafAcc.ultimoDibujo.marcas >= 1"))
            chequear("tiempo activo > 0", vivo["tiempo_activo_s"] > 3, f"{vivo['tiempo_activo_s']:.0f} s")
            page.click("#btn-detener")
            page.wait_for_selector("#vista-config:not([hidden])")
            time.sleep(0.3)
            reg = page.evaluate("() => JSON.parse(localStorage.getItem('entrenamiento.sesiones.v1'))[0]")
            chequear("guardado en localStorage", reg["conteo"] == n_golpes and reg["perfil"] == "tenis", f"conteo={reg['conteo']} serie={len(reg['serie'])} filas")
            chequear("micrófono: ve el tono fuerte (≥ -20 dBFS) y el silencio (< -45)", reg["mic_max_db"] is not None and reg["mic_max_db"] >= -20 and min(f[8] for f in reg["serie"] if f[8] is not None) < -45, f"máx {reg['mic_max_db']} dBFS, mín por segundo {min(f[8] for f in reg['serie'] if f[8] is not None)}")
            dist = reg["distancia_m"]
            chequear("GPS (emulado, 3 m/s ≈ 24 s): distancia en rango", dist is not None and 35 <= dist <= 90, f"{dist} m (esperado ≈ 70)")
            page.screenshot(path=str(CAP / "03_historial.png"), full_page=True)

            # ---- B. Persistencia y exportación CSV ----
            page.reload(); page.wait_for_selector("#lista li")
            chequear("la sesión sigue tras recargar", page.locator("#lista li").count() == 1, page.inner_text("#lista li .d"))
            with page.expect_download() as d:
                page.click("#btn-csv-resumen")
            txt = Path(d.value.path()).read_text(encoding="utf-8-sig")
            filas = list(csv.reader(io.StringIO(txt)))
            chequear("CSV resumen: encabezado y 1 sesión", len(filas) == 2 and filas[0][0] == "id", f"{len(filas)-1} fila(s); conteo={filas[1][filas[0].index('conteo')]}")
            with page.expect_download() as d2:
                page.click('#lista li button[data-accion="serie"]')
            filas2 = list(csv.reader(io.StringIO(Path(d2.value.path()).read_text(encoding="utf-8-sig"))))
            chequear("CSV serie: 1 fila por segundo", abs((len(filas2) - 1) - reg["duracion_s"]) <= 2, f"{len(filas2)-1} filas, duración {reg['duracion_s']} s")
            with page.expect_download() as d3:
                page.click('#lista li button[data-accion="golpes"]')
            filas3 = list(csv.reader(io.StringIO(Path(d3.value.path()).read_text(encoding="utf-8-sig"))))
            chequear("CSV golpes: 8 filas", len(filas3) - 1 == n_golpes, f"{len(filas3)-1}")

            # ---- C. Repeticiones ----
            page.select_option("#modo", "repeticiones")
            page.uncheck("#s-gps"); page.uncheck("#s-mic")
            page.click("#btn-iniciar"); page.wait_for_selector("#vista-vivo:not([hidden])")
            page.evaluate(INYECTAR, {"escenario": "repeticiones", "dur_s": 14, "opts": {"semilla": 5, "n_reps": 5}}); page.evaluate("() => window.__inyeccion")
            vivo = page.evaluate("() => window.__entrenamiento.sesion.vivo(performance.now())")
            chequear("repeticiones: conteo en vivo = 5", vivo["conteo"] == 5, f"{vivo['conteo']}")
            page.screenshot(path=str(CAP / "04_en_vivo_repeticiones.png"))
            page.click("#btn-detener"); page.wait_for_selector("#vista-config:not([hidden])")

            # ---- D. Sin datos de movimiento (escritorio sin IMU): avisa en lugar de inventar ----
            page.select_option("#modo", "tenis")
            page.uncheck("#s-gps"); page.uncheck("#s-mic")
            page.click("#btn-iniciar"); page.wait_for_selector("#vista-vivo:not([hidden])")
            time.sleep(3.6)
            msg = page.inner_text("#msg-vivo")
            vivo = page.evaluate("() => window.__entrenamiento.sesion.vivo(performance.now())")
            chequear("sin eventos: avisa y no inventa datos", "Sin datos de movimiento" in msg and vivo["conteo"] == 0 and vivo["nivel_actual"] in (None,), msg)
            page.click("#btn-detener"); page.wait_for_selector("#vista-config:not([hidden])")

            # ---- E. Modo demo + borrador recuperable ----
            page.click("#btn-demo"); page.wait_for_selector("#vista-vivo:not([hidden])")
            time.sleep(12)
            page.screenshot(path=str(CAP / "05_modo_demo.png"))
            chequear("demo: marca DEMO visible y cuenta golpes", page.is_visible("#v-demo") and int(page.inner_text("#v-conteo")) >= 3, f"conteo={page.inner_text('#v-conteo')}")
            tiene_borrador = page.evaluate("() => localStorage.getItem('entrenamiento.borrador.v1') !== null")
            chequear("borrador guardado a mitad de sesión", tiene_borrador)
            page.reload(); page.wait_for_selector("#lista li")
            textos = page.locator("#lista li .t").all_inner_texts()
            chequear("tras cerrar a medias, la sesión se recupera", any("recuperada" in t for t in textos), "; ".join(textos[:2]))

            # ---- F. Archivos de la PWA ----
            r = page.request.get("http://127.0.0.1:8099/manifest.webmanifest")
            chequear("manifest.webmanifest sirve JSON válido", r.ok and json.loads(r.text())["display"] == "standalone")
            page.wait_for_timeout(1500)
            sw = page.evaluate("async () => { const r = await Promise.race([navigator.serviceWorker.ready, new Promise(x => setTimeout(() => x(null), 4000))]); return !!(r && r.active); }")
            chequear("service worker registrado", sw)
            chequear("sin errores de JavaScript en consola", not errores, "; ".join(errores[:3]))
            browser.close()
    finally:
        srv.terminate()
    ok = sum(r["ok"] for r in resultados)
    (RAIZ / "pruebas" / "capturas" / "resultados_e2e.json").write_text(json.dumps(resultados, ensure_ascii=False, indent=2))
    print(f"\n{ok}/{len(resultados)} pruebas e2e OK")
    sys.exit(0 if ok == len(resultados) else 1)

if __name__ == "__main__":
    main()
