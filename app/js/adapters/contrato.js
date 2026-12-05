/**
 * CONTRATO DE ADAPTADORES DE SENSORES (para portar a Wear OS u otra plataforma)
 *
 * El núcleo (../core) no toca ningún sensor. Un adaptador solo tiene que:
 *
 *   iniciar(callbacks, opciones)  -> Promise<{movimiento, gps, audio}>  (cada uno "ok" | texto de error | "omitido")
 *   detener()                     -> void
 *
 *   callbacks.movimiento({t, ax, ay, az, gx, gy, gz})   t en ms (reloj monótono); a en m/s² CON gravedad; g en °/s
 *   callbacks.gps({t, lat, lon, precision})             precision en metros
 *   callbacks.audio({t, db})                            nivel dBFS (nunca se guarda audio)
 *   callbacks.estado(texto)                             mensajes para el usuario
 *
 * Adaptadores incluidos: sensores_web.js (navegador) y simulador.js (datos sintéticos).
 * Un adaptador Wear OS equivaldría a: SensorManager (TYPE_ACCELEROMETER, TYPE_GYROSCOPE) +
 * FusedLocationProvider + AudioRecord, normalizando a estos mismos objetos.
 */
export const CAMPOS_MOVIMIENTO = ["t", "ax", "ay", "az", "gx", "gy", "gz"];
