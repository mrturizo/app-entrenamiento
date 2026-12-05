# App de entrenamiento con el celular (PWA, v0.1)

Proyecto personal de Martín (5 dic 2026). En vez de comprar un reloj, el **celular puesto en el brazo** hace de reloj de entreno: cuenta golpes o repeticiones, mide tiempo activo e intensidad, registra distancia y ritmo por GPS, dibuja una gráfica en vivo y guarda las sesiones en el propio dispositivo (localStorage) con exportación a CSV. Sin librerías, sin cuentas, sin servidor: son archivos estáticos.

Nace de dos bases: `../juego_tenis_wii` (lectura de DeviceMotion en el navegador) y `../reloj_muneca` (umbral de swing 16 m/s², histéresis 12 m/s², antirrebote 350 ms, validado 4/4 en el simulador).

## Qué hace la v1
| Función | Cómo |
|---|---|
| Golpes de tenis / repeticiones | `DetectorGolpes`: umbral con histéresis y antirrebote sobre \|a\| (con gravedad). Umbral ajustable en pantalla. Registra pico de aceleración y de giro por golpe |
| Tiempo activo e intensidad | Ventanas de 1 s, RMS de \|a − g\|; niveles reposo / ligera / moderada / alta (relativos, sin calorías) |
| Distancia y ritmo (GPS) | Filtro de Kalman escalar, descarte por precisión > 30 m y saltos > 12 m/s, anti-jitter; ritmo actual (30 s) y medio |
| Micrófono | Solo el **nivel** en dBFS (no se graba ni se guarda audio) |
| Gráfica en vivo | Aceleración (30 s) con umbral y marcas de golpe; velocidad GPS (2 min) |
| Sesiones | localStorage; borrador cada 10 s y recuperación si se cierra la pestaña; CSV de resumen, serie a 1 Hz y golpes |
| Modo demo | Datos simulados, marcados «DEMO», para ver la app sin celular |

## Estructura
```
app/                 lo que se sirve (estático)  index.html, manifest, sw.js, icons/, css/
  js/core/           lógica pura, sin DOM ni sensores (portable)
  js/adapters/       sensores_web.js, simulador.js, contrato.js
  js/ui/             app.js, grafica.js
pruebas/nucleo.test.js   20 pruebas unitarias (node --test), datos simulados
pruebas/e2e/e2e.py       20 pruebas en Chrome móvil emulado (Playwright)
pruebas/capturas/        capturas de pantalla + resultados_e2e.json
docs/                    PROBAR_EN_EL_CELULAR.md, PORTABILIDAD.md, RESULTADOS_PRUEBAS.md
```

## Correr
```bash
cd /workspace/proyectos/app_entrenamiento_celular
node --test pruebas/*.test.js            # unitarias (≈0,2 s)
python3 pruebas/e2e/e2e.py               # extremo a extremo (≈100 s; levanta su servidor en :8099)
python3 -m http.server 8080 --bind 127.0.0.1 --directory app   # abrir http://localhost:8080
```
Para probar en el celular (HTTPS obligatorio): ver `docs/PROBAR_EN_EL_CELULAR.md`.

## Limitaciones conocidas (v1)
- **Todo se validó con datos simulados y un Chrome emulado; no hay todavía datos de un brazo real.** Los umbrales (sobre todo el de repeticiones: 12,5 m/s²) son puntos de partida y hay que calibrarlos con tu celular.
- El detector de tenis cuenta cualquier pico ≥ umbral: un trote fuerte con el celular en el brazo podría dispararlo. Distingue golpe de otro movimiento solo por magnitud (no clasifica tipo de golpe).
- Con la pantalla apagada o la app en segundo plano el navegador suele dejar de entregar movimiento; la app pide *wake lock* para mantener la pantalla encendida, pero no todos los navegadores lo permiten.
- GPS: el primer medio minuto «calienta» (distancia y ritmo van atrasados); es un filtro de caminar/correr, no de ciclismo ni vehículo (descarta > 12 m/s).
- La intensidad es relativa (m/s² de movimiento del brazo), no gasto energético ni frecuencia cardíaca.
- localStorage se llena hacia las ~15 horas de sesiones (1 fila/segundo); si se llena, la app avisa y no pierde lo anterior.
- iPhone: necesita permiso de «Movimiento y orientación» (la app lo pide); sin probar en iOS real.
- No hay asistente de voz ni Wear OS todavía (ver `docs/PORTABILIDAD.md`).
