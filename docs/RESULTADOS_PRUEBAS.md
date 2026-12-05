# Resultados de pruebas (5 dic 2026, hora de Bogotá)

Todo con **datos simulados**; ninguna medición viene de un brazo real. Reproducir con `node --test pruebas/*.test.js` y `python3 pruebas/e2e/e2e.py`.

## Unitarias (node --test): 20/20 OK

- ✔ detector: cuenta exactamente 12 golpes de tenis sembrados (varias semillas)
- ✔ detector: golpes suaves (mov. que no llega al umbral) no cuentan
- ✔ detector: caminar y reposo dan 0 golpes de tenis
- ✔ detector: antirrebote y rearmado (misma lógica que el firmware)
- ✔ repeticiones: cuenta 10 ciclos simulados
- ✔ umbral personalizado se respeta y conserva la separación con el reposo
- ✔ actividad: tiempo activo e intensidad por tramos (10 s reposo, 20 s correr, 10 s reposo)
- ✔ niveles de intensidad: cortes
- ✔ actividad: una ventana sin muestras no inventa nivel ni cuenta como activa
- ✔ gps: haversine y formato de ritmo
- ✔ gps: ruta de 360 s a 3 m/s (1080 m) con ruido ±2 m: distancia a ±3 % y ritmo ≈ 5:33
- ✔ gps: quedarse quieto 2 min con ruido no acumula distancia
- ✔ gps: descarta fixes con mala precisión y saltos imposibles
- ✔ sesión completa con los tres sensores simulados: resumen coherente
- ✔ sesión sin GPS ni audio: distancia y mic quedan en null (no se inventan)
- ✔ CSV: resumen, serie y golpes hacen ida y vuelta, y escapan comas y comillas
- ✔ almacén: guarda, lista ordenado, reemplaza por id y borra
- ✔ almacén: si el almacenamiento está lleno devuelve error y no pierde lo anterior
- ✔ almacén: JSON corrupto no rompe; borrador se recupera como sesión
- ✔ el núcleo no depende del navegador (portabilidad): sin document/window/navigator/Date.now

Precisión del GPS simulado (10 semillas por caso, ruido gaussiano de posición por eje):

| Caso | Distancia real | Distancia medida (media, mín–máx) |
|---|---|---|
| 3 m/s, 360 s, σ 2 m, precisión 6 m | 1080 m | 1085 m (1078–1091), +0,5 % |
| 1,4 m/s, 600 s, σ 2 m | 840 m | 851 m (843–859), +1,3 % |
| 1,4 m/s, 600 s, σ 3 m, precisión 10 m | 840 m | 838 m (831–844), −0,3 % |
| 4 m/s, 600 s, σ 2 m | 2400 m | 2406 m (2399–2414), +0,3 % |
| Quieto 120 s, σ 2 m, precisión 8 m | 0 m | 0,8 m (0–8,4) |

(Sin el filtro de Kalman, el mismo ruido inflaba la distancia ~15 % y quieto sumaba 34 m: lo detectaron estas pruebas y se corrigió.)

## Extremo a extremo (Chrome 156 emulando celular, 390×844): 20/20 OK

| Prueba | Resultado | Detalle |
|---|---|---|
| contexto seguro en localhost | OK | Contexto seguro ✓ |
| tenis: conteo en vivo = golpes sembrados | OK | 8 de 8 |
| tenis: todos los sensores activos | OK | {"movimiento": true, "gps": true, "audio": true} |
| gráfica en vivo con puntos y marcas | OK |  |
| tiempo activo > 0 | OK | 8 s |
| guardado en localStorage | OK | conteo=8 serie=26 filas |
| micrófono: ve el tono fuerte (≥ -20 dBFS) y el silencio (< -45) | OK | máx -13.42 dBFS, mín por segundo -57.77 |
| GPS (emulado, 3 m/s ≈ 24 s): distancia en rango | OK | 71.21 m (esperado ≈ 70) |
| la sesión sigue tras recargar | OK | 8 golpes · 00:26 totales · 00:08 activos · 71 m · 5:54 min/km · intensidad Moderada |
| CSV resumen: encabezado y 1 sesión | OK | 1 fila(s); conteo=8 |
| CSV serie: 1 fila por segundo | OK | 26 filas, duración 26.21 s |
| CSV golpes: 8 filas | OK | 8 |
| repeticiones: conteo en vivo = 5 | OK | 5 |
| sin eventos: avisa y no inventa datos | OK | Sin datos de movimiento: ¿HTTPS? ¿permiso bloqueado? ¿computador sin acelerómetro? |
| demo: marca DEMO visible y cuenta golpes | OK | conteo=5 |
| borrador guardado a mitad de sesión | OK |  |
| tras cerrar a medias, la sesión se recupera | OK | Tenis (golpes) (demo) (recuperada) · 5/12/2026, 2:50 a. m.; Tenis (golpes) · 5/12/2026, 2:50 a. m. |
| manifest.webmanifest sirve JSON válido | OK |  |
| service worker registrado | OK |  |
| sin errores de JavaScript en consola | OK |  |

Cómo se simularon los sensores en el e2e: movimiento con `DeviceMotionEvent` sintéticos en tiempo real a 50 Hz (pasan por el adaptador web real); GPS con `set_geolocation` de Playwright (~3 m/s, precisión 5 m); micrófono con el dispositivo falso de Chrome reproduciendo un tono de prueba (0,5 s fuerte cada 2 s). **Lo que no prueba**: la calidad real de los sensores de un teléfono, Safari/iOS, ni el comportamiento con la pantalla apagada.

Capturas en `pruebas/capturas/`: `01_inicio.png`, `02_en_vivo_tenis.png`, `03_historial.png`, `04_en_vivo_repeticiones.png`, `05_modo_demo.png`.
