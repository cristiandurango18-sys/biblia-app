// =====================================================================
// sincro.js — Que lo que marques en el Mac aparezca en el iPhone y al revés.
//
// Las marcas se siguen guardando en cada dispositivo, así que la app
// funciona sin conexión. Además hay una copia en la nube (Firebase, de
// Google), y este archivo se ocupa de que todas acaben iguales.
//
// Cómo se sabe qué ha cambiado: cada dispositivo recuerda cómo estaban
// las marcas la última vez que se sincronizó (la "base"). Comparándola
// con las de aquí y con las de la nube se sabe quién añadió, cambió o
// borró cada cosa, y se juntan los cambios de los dos.
//
// Solo se suben las marcas. Las Biblias y diccionarios que se añaden
// desde un archivo no salen nunca del dispositivo.
// =====================================================================

// Los datos del proyecto de Firebase. No son secretos: lo que protege las
// marcas son la contraseña y las reglas de la base de datos
// (firebase/reglas.json). Sin ellos, la sincronización no aparece.
const NUBE = {
  clave: "AIzaSyBVk2eVD8n77pwDwxC2ESmcByaUsVNoCPo",   // "Clave de API web"
  bd: "https://biblia-c508d-default-rtdb.europe-west1.firebasedatabase.app",
};

const Sincro = (() => {
  // ---------- Juntar los cambios de dos dispositivos ----------
  const VACIA = { color: "", nota: "", etiquetas: [], fecha: 0 };
  const completa = (m) => ({ ...VACIA, ...m });
  const estaVacia = (m) => !m.color && !m.nota && !m.etiquetas.length;
  const iguales = (a, b) => {
    a = completa(a); b = completa(b);
    return a.color === b.color && a.nota === b.nota &&
      [...a.etiquetas].sort().join("\n") === [...b.etiquetas].sort().join("\n");
  };

  function juntarNota(base, aqui, nube) {
    if (aqui === nube || nube === base) return aqui;
    if (aqui === base) return nube;
    // Cambió en los dos sitios: no se pierde nada de lo escrito
    if (aqui.includes(nube)) return aqui;
    if (nube.includes(aqui)) return nube;
    return `${nube}\n${aqui}`;
  }

  function juntarMarca(base, aqui, nube) {
    const b = completa(base), a = completa(aqui), n = completa(nube);
    let color = a.color;
    if (a.color !== n.color && (a.color === b.color || (n.color !== b.color && n.fecha > a.fecha))) color = n.color;
    // Una etiqueta que ya estaba sigue si nadie la quitó; una nueva entra
    const etiquetas = [...new Set([...a.etiquetas, ...n.etiquetas])].filter((t) =>
      !b.etiquetas.includes(t) || (a.etiquetas.includes(t) && n.etiquetas.includes(t)));
    return { color, nota: juntarNota(b.nota, a.nota, n.nota), etiquetas, fecha: Math.max(a.fecha, n.fecha) };
  }

  function juntar(base, aqui, nube) {
    const todas = {};
    for (const k of new Set([...Object.keys(aqui), ...Object.keys(nube)])) {
      const m = juntarMarca(base[k], aqui[k], nube[k]);
      if (!estaVacia(m)) todas[k] = m;
    }
    return todas;
  }

  // Los versículos en los que dos juegos de marcas no coinciden
  const diferencias = (x, y) =>
    [...new Set([...Object.keys(x), ...Object.keys(y)])].filter((k) => !iguales(x[k], y[k]));

  // ---------- Lo que se recuerda en este dispositivo ----------
  const leer = (k) => { try { return JSON.parse(localStorage.getItem("biblia." + k)); } catch { return null; } };
  const guardar = (k, v) => localStorage.setItem("biblia." + k, JSON.stringify(v));
  const olvidar = (k) => localStorage.removeItem("biblia." + k);
  const sesion = () => leer("sesion");   // { uid, correo, renovar }

  // ---------- Hablar con Firebase ----------
  let pase = null;   // permiso que dura una hora: { valor, hasta, uid }

  async function pedir(url, opciones) {
    const r = await fetch(url, { ...opciones, signal: AbortSignal.timeout(20000) });
    const datos = await r.json().catch(() => null);
    if (r.ok) return datos;
    const err = new Error(datos?.error?.message || datos?.error || `Error ${r.status}`);
    err.estado = r.status;
    if (r.status === 401) pase = null;   // caducado o rechazado: se pide otro
    throw err;
  }

  async function conseguirPase() {
    const s = sesion();
    if (!s) throw new Error("SIN_SESION");
    if (pase && pase.uid === s.uid && pase.hasta > Date.now()) return pase.valor;
    let r;
    try {
      r = await pedir(`https://securetoken.googleapis.com/v1/token?key=${NUBE.clave}`, {
        method: "POST",
        body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: s.renovar }),
      });
    } catch (err) {
      // La cuenta ya no vale (por ejemplo, se cambió la contraseña)
      if (/TOKEN_EXPIRED|INVALID_REFRESH_TOKEN|USER_DISABLED|USER_NOT_FOUND/.test(err.message)) err.caducada = true;
      throw err;
    }
    if (sesion()?.uid !== s.uid) throw new Error("SIN_SESION");   // se salió mientras tanto
    guardar("sesion", { ...s, renovar: r.refresh_token });
    ponerPase(s.uid, r.id_token, r.expires_in);
    return pase.valor;
  }
  const ponerPase = (uid, valor, segundos) => {
    pase = { uid, valor, hasta: Date.now() + (segundos - 120) * 1000 };
  };

  const direccion = (uid, ruta, valor) => `${NUBE.bd}/usuarios/${uid}${ruta}.json?auth=${valor}`;

  // Firebase no admite puntos en las claves: "43.3.16" se guarda "43_3_16"
  const aNube = (k) => k.replaceAll(".", "_");
  const deNube = (marcas) => Object.fromEntries(
    Object.entries(marcas || {}).map(([k, m]) => [k.replaceAll("_", "."), completa(m)]));

  // ---------- Sincronizar ----------
  let app = null;            // lo que app.js nos deja hacer (ver iniciar)
  let enMarcha = null;
  let otraVez = false;
  let espera = null;
  let estado = { tipo: "bien", cuando: null };

  function contar(tipo) {
    estado = { tipo, cuando: tipo === "bien" ? new Date() : estado.cuando };
    app.estado();
  }

  // Una vuelta completa. La nube lleva un número de cambio ("rev"): si otro
  // dispositivo escribe entre que leemos y escribimos, las reglas rechazan
  // lo nuestro y se repite con lo último. Así nadie pisa a nadie.
  async function vuelta() {
    for (let intento = 0; intento < 5; intento++) {
      const valor = await conseguirPase();
      const { uid } = sesion();
      const nube = await pedir(direccion(uid, "", valor)) || {};
      if (sesion()?.uid !== uid) return;

      // Desde aquí hasta escribir en la nube no hay esperas, así que
      // nadie puede marcar nada a medias
      const deAntes = leer("base");
      const guardadas = leer("marcas");
      const aqui = guardadas || {};
      // Si el navegador ha borrado las marcas, no es que se quitaran
      const base = guardadas && deAntes?.uid === uid ? deAntes.marcas : {};
      const enNube = deNube(nube.marcas);
      const rev = nube.rev || 0;
      if (deAntes?.uid !== uid) guardar("marcas-antes-de-sincronizar", aqui);

      const juntas = juntar(base, aqui, enNube);
      const cambiadas = diferencias(aqui, juntas);
      if (cambiadas.length) app.recibir(juntas, cambiadas);
      guardar("base", { uid, rev, marcas: enNube });

      const porSubir = diferencias(enNube, juntas);
      if (!porSubir.length) return;
      const envio = { rev: rev + 1 };
      for (const k of porSubir) envio["marcas/" + aNube(k)] = juntas[k] || null;
      try {
        await pedir(direccion(uid, "", valor) + "&print=silent", { method: "PATCH", body: JSON.stringify(envio) });
      } catch (err) {
        if (err.estado === 401 || err.estado === 403) continue;   // otro escribió antes
        throw err;
      }
      if (sesion()?.uid === uid) guardar("base", { uid, rev: rev + 1, marcas: juntas });
      return;
    }
    throw new Error("Demasiados intentos");
  }

  // Con dos pestañas abiertas, que no lo hagan las dos a la vez
  const conTurno = (fn) => (navigator.locks ? navigator.locks.request("biblia-sincro", fn) : fn());

  function sincronizar() {
    clearTimeout(espera);
    if (!NUBE.bd || !sesion()) return Promise.resolve(false);
    if (enMarcha) { otraVez = true; return enMarcha; }
    enMarcha = (async () => {
      try {
        do { otraVez = false; await conTurno(vuelta); } while (otraVez);
        contar("bien");
        escuchar();
        return true;
      } catch (err) {
        if (err.message === "SIN_SESION") return false;
        if (err.caducada) { salir(); contar("caducada"); return false; }
        contar("pendiente");
        espera = setTimeout(sincronizar, 60000);
        return false;
      } finally { enMarcha = null; }
    })();
    return enMarcha;
  }

  // Algo ha cambiado aquí: se sube cuando se deja de tocar un momento
  function cambio() {
    if (!NUBE.bd || !sesion()) return;
    clearTimeout(espera);
    espera = setTimeout(sincronizar, 1500);
  }

  // ---------- Enterarse de los cambios del otro dispositivo ----------
  let canal = null;
  function callar() { canal?.close(); canal = null; }
  function escuchar() {
    if (canal || document.hidden || !pase || !sesion()) return;
    canal = new EventSource(direccion(pase.uid, "/rev", pase.valor));
    canal.addEventListener("put", (e) => {
      const rev = JSON.parse(e.data).data || 0;
      if (rev !== (leer("base")?.rev || 0)) sincronizar();
    });
    // El permiso dura una hora: se pide otro y se vuelve a escuchar
    const renovar = () => { callar(); pase = null; espera = setTimeout(sincronizar, 1000); };
    canal.addEventListener("auth_revoked", renovar);
    canal.addEventListener("cancel", renovar);
    canal.onerror = () => {
      if (canal?.readyState !== EventSource.CLOSED) return;   // vuelve él solo
      callar(); pase = null;
      clearTimeout(espera);
      espera = setTimeout(sincronizar, 60000);
    };
  }

  // ---------- Entrar y salir ----------
  const cuenta = (accion, datos) =>
    pedir(`https://identitytoolkit.googleapis.com/v1/accounts:${accion}?key=${NUBE.clave}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(datos),
    });

  // Con `nueva` se crea la cuenta y se entra directamente en ella
  async function entrar(correo, contrasena, nueva = false) {
    const r = await cuenta(nueva ? "signUp" : "signInWithPassword",
      { email: correo, password: contrasena, returnSecureToken: true });
    guardar("sesion", { uid: r.localId, correo: r.email, renovar: r.refreshToken });
    ponerPase(r.localId, r.idToken, r.expiresIn);
    return sincronizar();
  }

  // Google envía un correo con un enlace para elegir otra contraseña
  const recuperar = (correo) => cuenta("sendOobCode", { requestType: "PASSWORD_RESET", email: correo });

  // Las marcas se quedan en el dispositivo; solo deja de sincronizar
  function salir() {
    clearTimeout(espera);
    callar();
    pase = null;
    olvidar("sesion");
    olvidar("base");
  }

  function iniciar(funciones) {
    app = funciones;
    if (!NUBE.bd) return;
    // Al volver a la app, ponerse al día; al dejarla, subir lo pendiente
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) callar();
      sincronizar();
    });
    addEventListener("online", sincronizar);
    sincronizar();
  }

  return { iniciar, entrar, recuperar, salir, sincronizar, cambio, juntar, sesion,
    disponible: () => !!NUBE.bd, estado: () => estado };
})();
