// =====================================================================
// modulos.js — Cargar Biblias y diccionarios de e-Sword desde el propio dispositivo.
//
// Los módulos de e-Sword (.bbli, .bblx) son por dentro pequeñas bases
// de datos SQLite. Las abrimos en el navegador con sql.js (en lib/),
// sacamos el texto y lo guardamos en IndexedDB, la "base de datos"
// del navegador.
//
// IMPORTANTE: los textos se quedan SOLO en el dispositivo. Nunca se
// suben a internet ni al repositorio, porque tienen derechos de autor.
// =====================================================================

const Modulos = (() => {
  // ---------- IndexedDB: guardar y leer versiones ----------
  function abrirBD() {
    return new Promise((ok, mal) => {
      const pet = indexedDB.open("biblia", 1);
      pet.onupgradeneeded = () => pet.result.createObjectStore("versiones");
      pet.onsuccess = () => ok(pet.result);
      pet.onerror = () => mal(pet.error);
    });
  }
  async function operar(modo, fn) {
    const bd = await abrirBD();
    return new Promise((ok, mal) => {
      const tx = bd.transaction("versiones", modo);
      const pet = fn(tx.objectStore("versiones"));
      tx.oncomplete = () => ok(pet?.result);
      tx.onerror = () => mal(tx.error);
    });
  }
  const guardar = (v) => operar("readwrite", (s) => s.put(v, v.id));
  const leer = (id) => operar("readonly", (s) => s.get(id));
  const borrar = (id) => operar("readwrite", (s) => s.delete(id));

  // Las listas (solo nombres) van aparte, para no cargar todos los textos
  const leerLista = (k) => { try { return JSON.parse(localStorage.getItem(k)) || []; } catch { return []; } };
  const escribirLista = (k, l) => { try { localStorage.setItem(k, JSON.stringify(l)); } catch {} };
  const lista = () => leerLista("biblia.versiones");
  const guardarLista = (l) => escribirLista("biblia.versiones", l);
  const listaDiccionarios = () => leerLista("biblia.diccionarios");
  const guardarListaDiccionarios = (l) => escribirLista("biblia.diccionarios", l);

  // ---------- sql.js: se descarga solo la primera vez que se importa ----------
  let sqlPromesa = null;
  function cargarSql() {
    if (!sqlPromesa) {
      sqlPromesa = new Promise((ok, mal) => {
        const s = document.createElement("script");
        s.src = "lib/sql-wasm.js";
        s.onload = () => initSqlJs({ locateFile: (f) => "lib/" + f }).then(ok, mal);
        s.onerror = () => mal(new Error("No se pudo cargar el lector de módulos"));
        document.head.appendChild(s);
      });
    }
    return sqlPromesa;
  }

  // ---------- Limpiar el texto de un versículo ----------
  function limpiar(t) {
    if (t == null) return null;
    t = String(t)
      .replace(/\\[a-z]+-?\d* ?/gi, "")   // códigos RTF de los .bblx
      .replace(/[{}]/g, "")
      .replace(/<[^>]*>/g, " ")           // etiquetas HTML
      .replace(/\*/g, "")                  // llamadas a notas al pie
      .replace(/\s+/g, " ")
      .trim();
    // Versículos que la versión no incluye vienen como "-.-"
    if (!/[\p{L}\p{N}]/u.test(t)) return null;
    return t;
  }

  // ---------- Importar un archivo ----------
  async function importar(archivo, alProgresar = () => {}) {
    alProgresar("Preparando el lector de módulos…");
    const SQL = await cargarSql();
    alProgresar("Leyendo el archivo…");
    const bytes = new Uint8Array(await archivo.arrayBuffer());
    let bd;
    try { bd = new SQL.Database(bytes); }
    catch { throw new Error("Este archivo no es un módulo de e-Sword."); }

    try {
      const tablas = bd.exec("SELECT name FROM sqlite_master WHERE type='table'")[0]?.values.flat() || [];
      // Diccionarios (.lexi, .dcti, .dctx): tabla Lexicon o Dictionary
      const tablaDic = ["Lexicon", "Dictionary"].find((t) => tablas.includes(t));
      if (!tablas.includes("Bible") && tablaDic) return await importarDiccionario(bd, tablas, tablaDic, archivo, alProgresar);
      if (!tablas.includes("Bible")) throw new Error("Este archivo no es una Biblia ni un diccionario (puede ser un comentario).");

      let nombre = archivo.name.replace(/\.[^.]+$/, ""), abrev = nombre;
      if (tablas.includes("Details")) {
        const d = bd.exec("SELECT Title, Abbreviation FROM Details LIMIT 1")[0]?.values[0];
        if (d) { nombre = limpiar(d[0]) || nombre; abrev = limpiar(d[1]) || abrev; }
      }

      alProgresar("Copiando los versículos…");
      // 66 libros; cada capítulo es una lista de versículos (null si falta)
      const libros = Array.from({ length: 66 }, () => []);
      const res = bd.exec("SELECT Book, Chapter, Verse, Scripture FROM Bible ORDER BY Book, Chapter, Verse")[0];
      if (!res) throw new Error("El módulo está vacío.");
      for (const [b, c, v, t] of res.values) {
        if (b < 1 || b > 66 || c < 1 || v < 1) continue;   // libros apócrifos u otros
        const caps = libros[b - 1];
        while (caps.length < c) caps.push([]);
        const vers = caps[c - 1];
        while (vers.length < v) vers.push(null);
        vers[v - 1] = limpiar(t);
      }
      if (libros.some((l) => !l.length)) throw new Error("Al módulo le faltan libros de la Biblia.");

      const id = "m-" + abrev.toLowerCase().replace(/[^a-z0-9]+/g, "-");
      const version = { id, nombre, abrev, libros };
      alProgresar("Guardando en el dispositivo…");
      await guardar(version);
      guardarLista([...lista().filter((x) => x.id !== id), { id, nombre, abrev }]);
      // Pedir al navegador que no borre estos datos para ahorrar espacio
      try { await navigator.storage?.persist?.(); } catch {}
      return version;
    } finally {
      bd.close();
    }
  }

  // ---------- Diccionarios ----------
  // Cada entrada se guarda como una lista de párrafos de texto plano
  // (sin el HTML original): la primera suele ser la palabra hebrea o
  // griega, la segunda su transliteración y el resto la definición.
  async function importarDiccionario(bd, tablas, tabla, archivo, alProgresar) {
    let nombre = archivo.name.replace(/\.[^.]+$/, ""), abrev = nombre;
    if (tablas.includes("Details")) {
      const d = bd.exec("SELECT Title, Abbreviation FROM Details LIMIT 1")[0]?.values[0];
      if (d) { nombre = limpiar(d[0]) || nombre; abrev = limpiar(d[1]) || abrev; }
    }
    alProgresar("Copiando las definiciones…");
    const res = bd.exec(`SELECT Topic, Definition FROM "${tabla}"`)[0];
    if (!res) throw new Error("El diccionario está vacío.");
    const lector = new DOMParser();
    const entradas = {};
    let strong = 0;
    for (const [tema, def] of res.values) {
      // "H0001" o "h1" -> "H1"
      const m = /^\s*([HG])0*(\d+)\s*$/i.exec(String(tema));
      const clave = m ? m[1].toUpperCase() + m[2] : String(tema).trim();
      if (m) strong++;
      const doc = lector.parseFromString(String(def || ""), "text/html");
      let parrafos = [...doc.querySelectorAll("p")]
        .map((p) => p.textContent.replace(/\s+/g, " ").trim()).filter(Boolean);
      if (!parrafos.length) parrafos = [doc.body.textContent.replace(/\s+/g, " ").trim()];
      entradas[clave] = parrafos;
    }
    const id = "d-" + abrev.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    const dic = { id, tipo: "diccionario", nombre, abrev, strong: strong > res.values.length / 2, entradas };
    alProgresar("Guardando en el dispositivo…");
    await guardar(dic);
    guardarListaDiccionarios([...listaDiccionarios().filter((x) => x.id !== id), { id, nombre, abrev, strong: dic.strong }]);
    try { await navigator.storage?.persist?.(); } catch {}
    return dic;
  }

  async function quitar(id) {
    await borrar(id);
    guardarLista(lista().filter((x) => x.id !== id));
    guardarListaDiccionarios(listaDiccionarios().filter((x) => x.id !== id));
  }

  return { importar, leer, quitar, lista, listaDiccionarios };
})();
