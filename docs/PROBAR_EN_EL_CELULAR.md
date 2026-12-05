# Cómo probar la app en tu celular (los sensores exigen HTTPS)

`DeviceMotion` (acelerómetro/giroscopio), el micrófono y el service worker solo funcionan en **HTTPS** o en `localhost`. Una dirección `http://192.168.x.x:8080` desde el celular NO sirve: los sensores no se activan (la app lo avisa con «Sin HTTPS ✗»). GPS en Chrome también pide contexto seguro.

## Opción A (la más sencilla): publicar en GitHub Pages → necesita tu aprobación
1. Se crea un repositorio nuevo en tu GitHub con la carpeta `app/` (solo código; **tus sesiones nunca salen del celular**, viven en localStorage).
2. Se activa GitHub Pages. Queda una dirección `https://mrturizo.github.io/<repo>/`.
3. La abres en Chrome (Android) o Safari (iPhone), tocas **Iniciar** y aceptas permisos. En Android puedes «Instalar app» desde el menú y queda como ícono.

Aprobación que hace falta: **crear el repositorio y publicar** (acción pública). Yo no lo hago sin tu sí.

## Opción B (sin publicar nada): tu PC + cable USB, solo Android + Chrome
1. En el celular: Ajustes → Opciones de desarrollador → activar **Depuración por USB**. Conecta el cable.
2. Descarga el zip de la app a tu PC, descomprímelo y en esa carpeta:
   ```
   python -m http.server 8080 --directory app
   ```
3. En Chrome del PC abre `chrome://inspect/#devices` → **Port forwarding…** → agrega `8080` → `localhost:8080` → activa «Enable port forwarding».
4. En Chrome del celular abre `http://localhost:8080`. Para el celular eso cuenta como contexto seguro: funcionan sensores, GPS y micrófono.
5. Limitación: el cable debe seguir conectado mientras abres la página (después la app puede quedar abierta, y si la «instalas» queda guardada sin conexión). Para probar el GPS caminando conviene la opción A.

No hay aprobación pendiente para esta opción (todo queda en tu red local/PC).

## Opción C (sin publicar): túnel HTTPS temporal desde el box
Un túnel tipo Cloudflare Quick Tunnel daría una URL `https://…trycloudflare.com` temporal sin cuenta. Hoy `cloudflared` no está instalado en el box y la URL sería pública mientras dure; **necesitaría tu aprobación** (instalar el programa + exponer la app unos minutos). Solo la propongo si no quieres GitHub Pages ni cable.

## Qué comprobar en el celular (3 minutos)
1. Abre la app: arriba debe decir **Contexto seguro ✓**.
2. **Tenis**, celular amarrado al brazo, pantalla encendida, Iniciar. Haz 10 golpes al aire: el número grande debe subir. Si cuenta de más, sube el *umbral*; si se pierden, bájalo.
3. **Caminar / correr (GPS)** al aire libre 5 minutos: distancia, ritmo y gráfica de velocidad.
4. **Detener y guardar** → aparece en «Sesiones guardadas» → «CSV serie» o «Exportar resumen CSV».
5. En iPhone, Safari pide permiso de «Movimiento y orientación» al tocar Iniciar.
6. Si pasa algo raro, copia el mensaje rojo/naranja que sale debajo del gráfico.
