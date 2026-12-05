// Adaptador de sensores del navegador: DeviceMotion, Geolocation y micrófono (solo nivel).
// Cumple el contrato de contrato.js. Los sensores de movimiento y el micrófono exigen HTTPS o localhost.

export class SensoresWeb {
  constructor({ ventana = window, reloj = () => performance.now() } = {}) {
    this.win = ventana;
    this.reloj = reloj;
    this._onMotion = null;
    this._watchId = null;
    this._stream = null;
    this._ctx = null;
    this._timerAudio = null;
    this._timerSinDatos = null;
    this._wake = null;
  }

  /** Debe llamarse DENTRO del gesto del usuario (clic) para que iOS muestre el permiso. */
  async pedirPermisoMovimiento() {
    const DM = this.win.DeviceMotionEvent;
    if (typeof DM === "undefined") return "Este navegador no expone DeviceMotionEvent.";
    if (typeof DM.requestPermission === "function") {
      try {
        const r = await DM.requestPermission();
        if (r !== "granted") return `Permiso de movimiento: ${r}`;
      } catch (e) {
        return `No se pudo pedir el permiso de movimiento: ${e}`;
      }
    }
    return "ok";
  }

  async iniciar(cb, opciones = {}) {
    const { movimiento = true, gps = true, audio = true } = opciones;
    const estado = { movimiento: "omitido", gps: "omitido", audio: "omitido" };

    if (movimiento) {
      estado.movimiento = await this.pedirPermisoMovimiento();
      if (estado.movimiento === "ok") {
        let llegaron = 0;
        this._onMotion = (e) => {
          const a = e.accelerationIncludingGravity;
          if (!a || a.x == null || a.y == null || a.z == null) return;
          llegaron++;
          const r = e.rotationRate || {};
          cb.movimiento?.({
            t: this.reloj(), ax: a.x, ay: a.y, az: a.z,
            gx: r.alpha ?? 0, gy: r.beta ?? 0, gz: r.gamma ?? 0,
          });
        };
        this.win.addEventListener("devicemotion", this._onMotion);
        // Si en 3 s no llega nada, avisamos (escritorio sin IMU, HTTP sin seguro, permiso bloqueado).
        this._timerSinDatos = setTimeout(() => {
          if (llegaron === 0) cb.estado?.("Sin datos de movimiento: ¿HTTPS? ¿permiso bloqueado? ¿computador sin acelerómetro?", "movimiento");
        }, 3000);
      }
    }

    if (gps) {
      if (!this.win.navigator.geolocation) estado.gps = "Este navegador no tiene geolocalización.";
      else {
        estado.gps = "ok";
        this._watchId = this.win.navigator.geolocation.watchPosition(
          (pos) => {
            cb.estado?.(null, "gps"); // el aviso de GPS se borra en cuanto llega un fix
            cb.gps?.({
              t: this.reloj(), lat: pos.coords.latitude, lon: pos.coords.longitude, precision: pos.coords.accuracy,
            });
          },
          (err) => {
            const motivo = { 1: "permiso denegado", 2: "posición no disponible (¿sin señal?)", 3: "tiempo agotado esperando señal" }[err.code];
            cb.estado?.(`GPS: ${motivo || err.message || "error desconocido"}`, "gps");
          },
          { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 },
        );
      }
    }

    if (audio) estado.audio = await this._iniciarAudio(cb);

    try {
      if (this.win.navigator.wakeLock) this._wake = await this.win.navigator.wakeLock.request("screen");
    } catch { /* no es crítico */ }

    return estado;
  }

  async _iniciarAudio(cb) {
    try {
      const md = this.win.navigator.mediaDevices;
      if (!md || !md.getUserMedia) return "Este navegador no permite usar el micrófono (¿falta HTTPS?).";
      this._stream = await md.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
      const AC = this.win.AudioContext || this.win.webkitAudioContext;
      this._ctx = new AC();
      // En el celular el contexto puede quedar suspendido si pasó el gesto del usuario esperando el permiso.
      if (this._ctx.state === "suspended") await this._ctx.resume().catch(() => {});
      const src = this._ctx.createMediaStreamSource(this._stream);
      const an = this._ctx.createAnalyser();
      an.fftSize = 1024;
      src.connect(an);
      const buf = new Float32Array(an.fftSize);
      this._timerAudio = setInterval(() => {
        an.getFloatTimeDomainData(buf);
        let s = 0;
        for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i];
        const rms = Math.sqrt(s / buf.length);
        if (rms === 0) return; // el flujo aún no entrega señal (arranque): no se inventa un nivel
        cb.audio?.({ t: this.reloj(), db: Math.max(-100, 20 * Math.log10(rms || 1e-5)) });
      }, 100);
      return "ok";
    } catch (e) {
      return `Micrófono: ${e && e.name ? e.name : e}`;
    }
  }

  detener() {
    if (this._onMotion) this.win.removeEventListener("devicemotion", this._onMotion);
    this._onMotion = null;
    if (this._timerSinDatos) clearTimeout(this._timerSinDatos);
    if (this._watchId !== null) this.win.navigator.geolocation.clearWatch(this._watchId);
    this._watchId = null;
    if (this._timerAudio) clearInterval(this._timerAudio);
    this._timerAudio = null;
    if (this._stream) this._stream.getTracks().forEach((t) => t.stop());
    this._stream = null;
    if (this._ctx) this._ctx.close().catch(() => {});
    this._ctx = null;
    if (this._wake) this._wake.release().catch(() => {});
    this._wake = null;
  }
}
