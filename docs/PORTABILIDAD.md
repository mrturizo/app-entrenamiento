# Portabilidad a Wear OS (y a asistente de voz) — cómo está separado el código

```
app/js/core/        LÓGICA (sin DOM, sin sensores, sin reloj del sistema)   <- se reutiliza tal cual
  constantes.js       perfiles (tenis, repeticiones, caminar/correr), niveles de intensidad
  detector.js         DetectorGolpes: umbral + histéresis + antirrebote (misma lógica del firmware Wokwi)
  actividad.js        MonitorActividad: ventanas de 1 s, RMS dinámico, tiempo activo, intensidad
  gps.js              RastroGPS: Kalman escalar, anti-jitter, descarte por precisión/velocidad, ritmo
  sesion.js           Sesion: único punto de entrada; produce el registro y la serie a 1 Hz
  csv.js, almacen.js  exportación y persistencia (almacen recibe cualquier objeto tipo localStorage)
app/js/adapters/    SENSORES (todo lo que cambia por plataforma)
  contrato.js         el contrato: movimiento({t,ax,ay,az,gx,gy,gz}), gps({t,lat,lon,precision}), audio({t,db})
  sensores_web.js     DeviceMotion + Geolocation + micrófono del navegador
  simulador.js        datos sintéticos (pruebas y modo demo)
app/js/ui/          INTERFAZ (DOM, canvas)                                  <- se reescribe por plataforma
```

Garantía comprobable: una prueba automática falla si algún archivo de `core/` menciona `document`, `window`, `navigator`, `performance.now` o `Date.now`.

## Rutas para llegar a un reloj
1. **PWA en Wear OS**: Wear OS no ejecuta PWAs directamente; la vía realista es una app nativa mínima (Kotlin) que muestre una pantalla y use el mismo núcleo.
2. **Núcleo en un WebView / motor JS**: la app Kotlin lee `SensorManager` (acelerómetro, giroscopio), `FusedLocationProvider` y `AudioRecord`, normaliza a los objetos del contrato y se los pasa al núcleo JS (por ejemplo con `WebView.evaluateJavascript` o una librería de JS embebida). Cero cambios en `core/`.
3. **Reescribir el núcleo en Kotlin**: son ~640 líneas sin dependencias; las pruebas JS sirven de especificación (mismas entradas simuladas → mismas salidas).
4. **Asistente por voz desde el reloj**: queda fuera de esta v1. El micrófono de v1 solo mide nivel de ruido (no graba ni transcribe). En el reloj habría que añadir captura de voz, un servicio de reconocimiento y un puente a un asistente: es otro hito, y cualquier cuenta o clave que pida necesita tu aprobación.

## Qué NO se ha hecho
No hay código Wear OS ni se ha probado en un reloj (no tienes reloj y no se compró ninguno). Solo se dejó la estructura lista.
