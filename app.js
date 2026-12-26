// =====================================================================
// app.js — Lo que hace funcionar la app.
//
// Partes:
//   1. Guardar y leer datos (posición, marcas, tamaño de letra)
//   2. Cargar el texto de la Biblia
//   3. Mostrar un capítulo
//   4. Ir a un pasaje
//   5. Las opciones de un versículo (subrayado, nota, etiquetas)
//   6. Las secciones Notas, Subrayados y Etiquetas
//   7. Sincronizar con otros dispositivos
//   8. Arranque
// =====================================================================
{
const $ = (id) => document.getElementById(id);

// ---------------------------------------------------------------------
// 1. GUARDAR Y LEER DATOS
// Todo se guarda en el propio dispositivo (localStorage). De que las
// marcas lleguen también al otro dispositivo se ocupa sincro.js.
// ---------------------------------------------------------------------
const almacen = {
  leer(clave, porDefecto) {
    try {
      const v = localStorage.getItem("biblia." + clave);
      return v ? JSON.parse(v) : porDefecto;
    } catch { return porDefecto; }
  },
  guardar(clave, valor) {
    try { localStorage.setItem("biblia." + clave, JSON.stringify(valor)); } catch {}
  },
};

// Las marcas se guardan por versículo con una clave tipo "43.3.16"
// (libro 43 = Juan, capítulo 3, versículo 16). Así sirven para
// cualquier versión de la Biblia que añadamos después.
// Cada marca: { color: "amarillo", nota: "…", etiquetas: ["fe"], fecha: 123 }
let marcas = almacen.leer("marcas", {});
const guardarMarcas = () => { almacen.guardar("marcas", marcas); Sincro.cambio(); };
const claveVersiculo = (l, c, v) => `${l}.${c}.${v}`;

const COLORES = ["rojo", "amarillo", "verde", "azul", "naranja"];
// Ya no se ofrecen, pero lo que se subrayó con ellos se sigue viendo
const COLORES_ANTIGUOS = ["morado", "rosa"];

let biblia = null;                 // la versión que se está leyendo
let rv1909 = null;                 // la versión que viene con la app
let versionId = almacen.leer("version", "rv1909");
let pos = almacen.leer("posicion", { libro: 43, capitulo: 1 });
let letra = almacen.leer("letra", 19);
// Ajustes: dónde se dice "Azul, con nota…" y si suena un aviso
let ajustes = { avisoPosicion: "principio", sonido: true, ...almacen.leer("ajustes", {}) };

// Leer en voz alta un aviso corto sin mover el foco
function avisar(texto) {
  const caja = $("avisos");
  caja.textContent = "";
  setTimeout(() => { caja.textContent = texto; }, 50);
}

const nombreLibro = (num) => LIBROS[num - 1].nombre;
const habladoLibro = (num) => LIBROS[num - 1].hablado;
const referencia = (l, c, v) => `${nombreLibro(l)} ${c}${v ? ":" + v : ""}`;
const referenciaHablada = (l, c, v) =>
  `${habladoLibro(l)}, capítulo ${c}${v ? ", versículo " + v : ""}`;

// ---------------------------------------------------------------------
// 2. CARGAR EL TEXTO DE LA BIBLIA
// ---------------------------------------------------------------------
async function cargarBiblia() {
  const titulo = $("titulo-capitulo");
  const resp = await fetch("datos/rv1909.json?v=21");
  if (!resp.ok) throw new Error("No se pudo descargar el texto");
  // Leemos poco a poco para enseñar cuánto lleva descargado
  const lector = resp.body.getReader();
  const trozos = [];
  let recibido = 0;
  for (;;) {
    const { done, value } = await lector.read();
    if (done) break;
    trozos.push(value);
    recibido += value.length;
    titulo.textContent = `Cargando la Biblia… ${(recibido / 1e6).toFixed(1)} MB`;
  }
  const texto = await new Blob(trozos).text();
  const datos = JSON.parse(texto);
  datos.id = "rv1909";
  datos.abrev = "RV1909";
  return datos;
}

// ---------------------------------------------------------------------
// 3. MOSTRAR UN CAPÍTULO
// ---------------------------------------------------------------------
// Escapar texto para meterlo en HTML sin riesgos
const esc = (s) => String(s).replace(/[&<>"']/g, (ch) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));

// "amor, fe y gracia"
function enumerar(lista) {
  return lista.length < 2 ? lista.join("") : lista.slice(0, -1).join(", ") + " y " + lista[lista.length - 1];
}

// Lo que VoiceOver dice de un versículo marcado:
// "Amarillo, con nota, etiquetas amor y fe."
function describirMarca(m) {
  if (!m) return "";
  const partes = [];
  if (m.color) partes.push(m.color);
  if (m.nota) partes.push("con nota");
  if (m.etiquetas?.length) {
    partes.push((m.etiquetas.length === 1 ? "etiqueta " : "etiquetas ") + enumerar(m.etiquetas));
  }
  return partes.length ? `${mayus(partes.join(", "))}.` : "";
}

// "SEÑOR" en mayúsculas lo escribimos "Señor" en versalitas: se ve
// igual de especial, pero VoiceOver lo lee como palabra y no letra a letra
const versalitas = (html) => html.replace(/(^|[^\p{L}])(\p{Lu})(\p{Lu}{2,})(?=[^\p{L}]|$)/gu,
  (_, antes, primera, resto) => `${antes}<span class="vs">${primera}${resto.toLowerCase()}</span>`);

// ¿iPhone o iPad? (el iPad moderno dice ser un Mac, pero tiene pantalla táctil)
const tactil = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

function htmlVersiculo(v, texto) {
  if (texto == null) return "";   // versículo que esta versión no incluye
  const m = marcas[claveVersiculo(pos.libro, pos.capitulo, v)];
  // Con "Leer marcas: no" el versículo se lee y se ve limpio
  const detalles = ajustes.detalles !== false;
  const desc = detalles ? describirMarca(m) : "";
  const visibles = [];
  if (detalles && m?.nota) visibles.push("nota");
  if (detalles && m?.etiquetas?.length) visibles.push(m.etiquetas.join(", "));
  // Según los ajustes, el aviso va antes o después del texto
  const aviso = desc ? `<span class="solo-lector">${esc(desc)} </span>` : "";
  const alPrincipio = ajustes.avisoPosicion !== "final";
  const elegido = seleccion.has(v);
  const clases = [detalles && m?.color ? "c-" + m.color : "", elegido ? "elegido" : ""].join(" ").trim();
  // En iPhone/iPad el versículo es una "opción" de una lista que se puede
  // seleccionar: VoiceOver lo activa directamente al tocar dos veces y dice
  // "seleccionado" él solo (y nada en los que no lo están).
  // En el Mac es texto que se puede enfocar: así VoiceOver lo lee como
  // texto normal al leer seguido. Con role="text" el versículo es un solo
  // elemento (no número y texto sueltos), y VoiceOver no pierde el sitio
  // cuando se añade o se quita "Seleccionado".
  const rol = tactil
    ? `role="option" aria-selected="${elegido}" tabindex="-1"`
    : `role="text" tabindex="0"`;
  const prefijo = !tactil && elegido ? "Seleccionado. " : "";
  return `<li class="${clases}"${tactil ? ' role="presentation"' : ""}>
    <div ${rol} class="vers" data-v="${v}" id="v-${v}"${desc ? ' data-marcado=""' : ""}>
      <span class="solo-lector sel-aviso">${prefijo}</span>${alPrincipio ? aviso : ""}<span class="num">${v}</span>
      <span class="txt">${versalitas(esc(texto))}</span>${
        visibles.length ? `<span class="marca-nota" aria-hidden="true">· ${esc(visibles.join(" · "))}</span>` : ""
      }${alPrincipio ? "" : " " + aviso}
    </div>
  </li>`;
}

// ---------------------------------------------------------------------
// SONIDO AL PASAR POR UN VERSÍCULO MARCADO
// Un "ding" suave, hecho con el propio navegador (sin archivos de audio).
// Los navegadores solo dejan sonar audio después de que la persona haya
// tocado algo, así que lo preparamos en el primer toque.
// ---------------------------------------------------------------------
let audio = null;
function prepararAudio() {
  if (audio || !ajustes.sonido) return;
  try {
    audio = new (window.AudioContext || window.webkitAudioContext)();
  } catch { audio = null; }
}
addEventListener("pointerdown", prepararAudio, true);
addEventListener("keydown", prepararAudio, true);

let ultimoDing = 0;
function ding() {
  if (!ajustes.sonido || ajustes.detalles === false || !audio) return;
  const ahora = Date.now();
  if (ahora - ultimoDing < 250) return;   // que no suene en ráfaga
  ultimoDing = ahora;
  try {
    if (audio.state === "suspended") audio.resume();
    const t = audio.currentTime;
    // Dos notas cortas y suaves, de grave a agudo
    for (const [frec, inicio] of [[660, 0], [990, 0.09]]) {
      const osc = audio.createOscillator();
      const vol = audio.createGain();
      osc.type = "sine";
      osc.frequency.value = frec;
      vol.gain.setValueAtTime(0.0001, t + inicio);
      vol.gain.exponentialRampToValueAtTime(0.18, t + inicio + 0.015);
      vol.gain.exponentialRampToValueAtTime(0.0001, t + inicio + 0.22);
      osc.connect(vol).connect(audio.destination);
      osc.start(t + inicio);
      osc.stop(t + inicio + 0.25);
    }
  } catch {}
}

// Cuando el foco (de VoiceOver o del teclado) llega a un versículo marcado
$("versiculos").addEventListener("focusin", (e) => {
  if (e.target.closest("[data-marcado]")) ding();
});

function prepararVersiculo(el) {
  el.addEventListener("click", () => alternarVersiculo(el));
  nombrarVersiculo(el);
}

// En el Mac, todo lo que VoiceOver dice del versículo va en su nombre:
// "Seleccionado. Azul, con nota. 16 Porque de tal manera…"
function nombrarVersiculo(el) {
  if (tactil) return;
  const copia = el.cloneNode(true);
  copia.querySelectorAll("[aria-hidden=true]").forEach((x) => x.remove());
  el.setAttribute("aria-label", copia.textContent.replace(/\s+/g, " ").trim());
}

// Repinta un solo versículo cuando cambian sus marcas
function repintarVersiculo(v) {
  const el = $("v-" + v);
  if (!el) return;
  el.closest("li").outerHTML = htmlVersiculo(v, biblia.libros[pos.libro - 1][pos.capitulo - 1][v - 1]);
  prepararVersiculo($("v-" + v));
}

function mostrarCapitulo({ enfocar = true, versiculo = null } = {}) {
  const versos = biblia.libros[pos.libro - 1][pos.capitulo - 1];
  const h2 = $("titulo-capitulo");
  h2.textContent = `${nombreLibro(pos.libro)} ${pos.capitulo}`;
  // VoiceOver leerá "Primera de Corintios, capítulo 13" en vez de "1 Corintios 13"
  h2.setAttribute("aria-label", referenciaHablada(pos.libro, pos.capitulo));
  $("versiculos").innerHTML = versos.map((t, i) => htmlVersiculo(i + 1, t)).join("");
  // Cada versículo atiende su propio toque, y no la lista entera: Safari
  // solo deja a VoiceOver pulsar (VO + espacio) lo que tiene su propio
  // "click". Si no, VoiceOver simula un clic de ratón y se pierde el foco.
  $("versiculos").querySelectorAll(".vers").forEach(prepararVersiculo);
  if (tactil) {
    $("versiculos").setAttribute("role", "listbox");
    $("versiculos").setAttribute("aria-multiselectable", "true");
    $("versiculos").setAttribute("aria-label", "Versículos");
  }

  rellenarRango();
  // Botones de capítulo anterior y siguiente, con el nombre del capítulo
  // ("Juan 4"), para saber a dónde llevan antes de tocarlos
  for (const [id, paso, texto] of [["btn-anterior", -1, "Anterior"], ["btn-siguiente", 1, "Siguiente"]]) {
    const destino = capituloVecino(paso);
    const b = $(id);
    b.disabled = !destino;
    b.innerHTML = destino
      ? `<span class="pequeno">${paso < 0 ? "‹ " : ""}${texto}${paso > 0 ? " ›" : ""}</span>` +
        `<span>${esc(referencia(destino.libro, destino.capitulo))}</span>`
      : texto;
    b.setAttribute("aria-label", destino
      ? `Capítulo ${texto.toLowerCase()}: ${referenciaHablada(destino.libro, destino.capitulo)}`
      : `No hay capítulo ${texto.toLowerCase()}`);
  }

  almacen.guardar("posicion", pos);

  if (versiculo) {
    const b = $("v-" + versiculo);
    if (b) {
      b.focus();
      b.scrollIntoView({ block: "center" });
      b.classList.add("destacado");
      setTimeout(() => b.classList.remove("destacado"), 1700);
    }
  } else if (enfocar) {
    h2.focus();
    window.scrollTo(0, $("lectura").offsetTop - 12);
  }
}

function irA(libro, capitulo, versiculo = null) {
  const caps = biblia.libros[libro - 1].length;
  capitulo = Math.min(Math.max(1, capitulo), caps);
  const nVers = biblia.libros[libro - 1][capitulo - 1].length;
  if (versiculo) versiculo = Math.min(Math.max(1, versiculo), nVers);
  pos = { libro, capitulo };
  seleccion = new Set();
  cerrarOpciones();
  if (vistaActual !== "leer") mostrarVista("leer", false);
  mostrarCapitulo({ versiculo });
}

// El capítulo de antes (paso -1) o de después (paso 1); null si no hay.
// Al acabar un libro, pasa al primer capítulo del siguiente.
function capituloVecino(paso) {
  let { libro, capitulo } = pos;
  capitulo += paso;
  if (capitulo < 1) {
    if (libro === 1) return null;
    libro--;
    capitulo = biblia.libros[libro - 1].length;
  } else if (capitulo > biblia.libros[libro - 1].length) {
    if (libro === 66) return null;
    libro++;
    capitulo = 1;
  }
  return { libro, capitulo };
}

function pasarCapitulo(paso) {
  const destino = capituloVecino(paso);
  if (destino) irA(destino.libro, destino.capitulo);
}

// ---------------------------------------------------------------------
// VERSÍCULO DEL DÍA
// Sale arriba, en Leer, con el texto de la versión elegida. El botón abre
// su capítulo desde el principio; abajo están el anterior y el siguiente.
// ---------------------------------------------------------------------
let delDia = null;         // { libro, capitulo, versiculo }

// La RV1909 trae dentro del texto el título del salmo, con la primera
// palabra en mayúsculas ("Salmo de David. JEHOVÁ es mi pastor"), y en el
// 119 la letra hebrea ("Nun. Lámpara es á mis pies"). Aquí sobran.
function sinTituloDeSalmo(texto, { libro, capitulo, versiculo }) {
  if (biblia.id !== "rv1909" || libro !== 19) return texto;
  if (capitulo === 119) return texto.replace(/^\p{L}+\. /u, "");
  if (versiculo !== 1) return texto;
  return texto.replace(/^.*?[.:] ([¡¿]?\p{Lu})(\p{Lu}+)(?!\p{L})/u,
    (_, inicial, resto) => inicial + resto.toLowerCase());
}

function pintarVersiculoDelDia() {
  delDia = versiculoDelDia(new Date());
  const { libro, capitulo, versiculo } = delDia;
  const texto = biblia.libros[libro - 1]?.[capitulo - 1]?.[versiculo - 1];
  // Hay versiones sin todos los libros, por ejemplo solo el Nuevo Testamento
  $("caja-dia").hidden = !texto;
  if (!texto) return;
  $("dia-texto").innerHTML = versalitas(esc(sinTituloDeSalmo(texto, delDia)));
  $("dia-referencia").textContent = referenciaHablada(libro, capitulo, versiculo);
}

$("btn-dia").addEventListener("click", () => irA(delDia.libro, delDia.capitulo));

// En el iPhone la app puede seguir abierta de un día para otro
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && biblia) pintarVersiculoDelDia();
});

// ---------------------------------------------------------------------
// 4. IR A UN PASAJE ESCRITO O DICTADO
// ---------------------------------------------------------------------
$("form-ir").addEventListener("submit", (e) => {
  e.preventDefault();
  const campo = $("campo-pasaje");
  const p = interpretarPasaje(campo.value);
  if (!p || !biblia) {
    avisar(`No he entendido "${campo.value}". Prueba, por ejemplo, Juan 3:16.`);
    campo.focus();
    return;
  }
  campo.value = "";
  irA(p.libro, p.capitulo, p.versiculo);
  if (p.hasta && p.hasta > p.versiculo) {
    // "Juan 3:16-18": vamos al 16 y dejamos seleccionados del 16 al 18
    const nVers = biblia.libros[pos.libro - 1][pos.capitulo - 1].length;
    seleccionarRango(p.versiculo, Math.min(p.hasta, nVers));
    $("v-" + p.versiculo)?.focus();
    avisar(`${p.versiculo} al ${Math.min(p.hasta, nVers)} seleccionados`);
  }
});

$("btn-anterior").addEventListener("click", () => pasarCapitulo(-1));
$("btn-siguiente").addEventListener("click", () => pasarCapitulo(1));

// Tamaño de letra
function aplicarLetra() {
  document.documentElement.style.setProperty("--letra", letra + "px");
  almacen.guardar("letra", letra);
}
$("btn-menos").addEventListener("click", () => {
  letra = Math.max(15, letra - 2); aplicarLetra(); avisar(`${letra} puntos`);
});
$("btn-mas").addEventListener("click", () => {
  letra = Math.min(34, letra + 2); aplicarLetra(); avisar(`${letra} puntos`);
});

// Ajustes de avisos
function pintarAjustes() {
  $("aviso-principio").checked = ajustes.avisoPosicion !== "final";
  $("aviso-final").checked = ajustes.avisoPosicion === "final";
  $("aviso-sonido").checked = ajustes.sonido;
}
for (const id of ["aviso-principio", "aviso-final", "aviso-sonido"]) {
  $(id).addEventListener("change", () => {
    ajustes.avisoPosicion = $("aviso-final").checked ? "final" : "principio";
    ajustes.sonido = $("aviso-sonido").checked;
    almacen.guardar("ajustes", ajustes);
    if (ajustes.sonido) { prepararAudio(); ding(); }
    if (biblia) mostrarCapitulo({ enfocar: false });
  });
}
pintarAjustes();

// ---------------------------------------------------------------------
// 5. LAS OPCIONES DE UN VERSÍCULO
// Se abren al final del capítulo, como una parte más de la página (sin
// ventana emergente, que daba problemas de foco con VoiceOver).
// Todo se guarda en el momento: no hay botón "Guardar" que se pueda
// quedar fuera de la pantalla en un iPhone pequeño.
// ---------------------------------------------------------------------
const opcionesUno = $("opciones-uno");
const opcionesVarios = $("opciones-varios");
let abierto = null;        // { libro, capitulo, versiculo }

const hayOpciones = () => !opcionesUno.hidden || !opcionesVarios.hidden;

// Enseña las opciones y lleva el foco a su título. Va por pasos para que
// VoiceOver no se pierda: si el botón "Opciones" desaparece mientras está
// en él, al avanzar salta al final de la página.
let abriendo = false;      // la barra sigue a la vista mientras se abren
let esperas = [];
function mostrarOpciones(panel, titulo) {
  esperas.forEach(clearTimeout);
  abriendo = true;
  panel.hidden = false;
  actualizarBarra();
  esperas = [
    // 1) cuando VoiceOver ya conoce las opciones, el foco va al título
    setTimeout(() => {
      titulo.focus({ preventScroll: true });
      panel.scrollIntoView({ block: "start" });
    }, 100),
    // 2) con el foco ya fuera de la barra, se quita
    setTimeout(() => { abriendo = false; actualizarBarra(); }, 600),
  ];
}

// Las cierra sin mover el foco: quien llama decide a dónde va
function cerrarOpciones() {
  esperas.forEach(clearTimeout);
  abriendo = false;
  opcionesUno.hidden = true;
  opcionesVarios.hidden = true;
  abierto = null;
  actualizarBarra();
}

// La tecla Escape también las cierra
for (const [panel, boton] of [[opcionesUno, "dlg-cerrar"], [opcionesVarios, "dv-cancelar"]]) {
  panel.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { e.preventDefault(); $(boton).click(); }
  });
}

$("versiculos").addEventListener("keydown", (e) => {
  const d = e.target.closest("div[data-v]");
  if (d && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); d.click(); }
});

// La marca del versículo abierto (o una vacía)
function marcaAbierta() {
  const { libro, capitulo, versiculo } = abierto;
  return marcas[claveVersiculo(libro, capitulo, versiculo)] ||
    { color: "", nota: "", etiquetas: [] };
}

// Guarda la marca del versículo abierto; si queda vacía, la borra
function guardarMarcaAbierta(m) {
  const { libro, capitulo, versiculo } = abierto;
  const clave = claveVersiculo(libro, capitulo, versiculo);
  if (!m.color && !m.nota && !m.etiquetas.length) delete marcas[clave];
  else marcas[clave] = { ...m, fecha: Date.now() };
  guardarMarcas();
  repintarVersiculo(versiculo);
}

function todasLasEtiquetas() {
  const cuenta = {};
  for (const m of Object.values(marcas)) {
    for (const t of m.etiquetas || []) cuenta[t] = (cuenta[t] || 0) + 1;
  }
  return cuenta;
}
const nombresEtiquetas = () =>
  Object.keys(todasLasEtiquetas()).sort((a, b) => a.localeCompare(b, "es"));

const mayus = (c) => c[0].toUpperCase() + c.slice(1);

// SUBRAYADO EN EL MAC: los colores van plegados detrás de un botón
// ("Subrayado: azul"). Así VoiceOver pasa por encima con un solo paso, y
// quien quiera cambiar el color lo pulsa y entra. En iPhone y iPad se
// quedan a la vista. `prefijo` es "dlg" (un versículo) o "dv" (varios).
function prepararSubrayado(prefijo) {
  if (tactil) return;
  const grupo = $(prefijo + "-subrayado");
  const colores = $(prefijo + "-colores");
  // El grupo deja de anunciarse: el botón ya dice "Subrayado"
  grupo.setAttribute("role", "presentation");
  grupo.querySelector("legend").hidden = true;
  const boton = document.createElement("button");
  boton.type = "button";
  boton.id = prefijo + "-abrir-colores";
  boton.className = "abrir-colores";
  boton.setAttribute("aria-controls", colores.id);
  colores.before(boton);
  boton.addEventListener("click", () => plegarColores(prefijo, !colores.hidden));
}

function plegarColores(prefijo, plegar) {
  if (tactil) return;
  $(prefijo + "-colores").hidden = plegar;
  $(prefijo + "-abrir-colores").setAttribute("aria-expanded", !plegar);
  nombrarSubrayado(prefijo);
}

// El botón dice el color elegido: "Subrayado: azul"
function nombrarSubrayado(prefijo) {
  const elegido = $(prefijo + "-colores").querySelector(".elegido");
  const texto = `Subrayado: ${elegido.dataset.nombre.toLowerCase()}`;
  $(prefijo + "-abrir-colores").textContent = texto;
  $(prefijo + "-abrir-colores").setAttribute("aria-label", `${texto}, desplegable`);
}

// LOS COLORES son botones con un solo nombre, primero el estado y después
// el color: "Seleccionado, Azul" o "No seleccionado, Verde". (Con botones
// de opción normales VoiceOver decía el nombre dos veces y no el estado.)
function pintarColores(prefijo, opciones, elegido) {
  $(prefijo + "-colores").innerHTML = opciones.map(([c, nombre]) =>
    `<button type="button" data-color="${c}" data-nombre="${nombre}">${
      c && c !== "quitar" ? `<span class="muestra" style="background:var(--${c})" aria-hidden="true"></span>` : ""
    }${nombre}</button>`).join("");
  elegirColor(prefijo, elegido);
  plegarColores(prefijo, true);
}

// Cambia el color elegido sin repintar, para que VoiceOver no pierda el sitio
function elegirColor(prefijo, color) {
  for (const b of $(prefijo + "-colores").children) {
    const activo = b.dataset.color === color;
    b.classList.toggle("elegido", activo);
    b.setAttribute("aria-label", `${activo ? "Seleccionado" : "No seleccionado"}, ${b.dataset.nombre}`);
  }
  if (!tactil) nombrarSubrayado(prefijo);
}

const colorElegido = (prefijo) => $(prefijo + "-colores").querySelector(".elegido").dataset.color;

for (const prefijo of ["dlg", "dv"]) {
  $(prefijo + "-colores").addEventListener("click", (e) => {
    const b = e.target.closest("[data-color]");
    if (!b) return;
    elegirColor(prefijo, b.dataset.color);
    b.focus();
    avisar(`Seleccionado, ${b.dataset.nombre}`);
    // Con un solo versículo se guarda al elegir; con varios, al aplicar
    if (prefijo === "dlg") {
      const m = marcaAbierta();
      m.color = b.dataset.color;
      guardarMarcaAbierta(m);
    }
  });
}

prepararSubrayado("dlg");
prepararSubrayado("dv");

function pintarColoresDe(m) {
  const colores = COLORES_ANTIGUOS.includes(m.color) ? [...COLORES, m.color] : COLORES;
  pintarColores("dlg", [["", "Sin subrayar"], ...colores.map((c) => [c, mayus(c)])], m.color || "");
}

function abrirVersiculo(libro, capitulo, versiculo) {
  abierto = { libro, capitulo, versiculo };
  const m = marcaAbierta();

  $("dlg-titulo").textContent = referencia(libro, capitulo, versiculo);
  $("dlg-titulo").setAttribute("aria-label", referenciaHablada(libro, capitulo, versiculo));
  $("dlg-texto").textContent = biblia.libros[libro - 1][capitulo - 1][versiculo - 1] || "Este versículo no está en esta versión.";

  pintarColoresDe(m);

  $("dlg-nota").value = m.nota || "";
  $("dlg-nueva").value = "";
  pintarEtiquetas();
  pintarPalabrasStrong(libro, capitulo, versiculo);
  mostrarOpciones(opcionesUno, $("dlg-titulo"));
}

// Palabras del versículo con su número Strong: cada una es un botón
// que lleva a su definición en el diccionario
function pintarPalabrasStrong(libro, capitulo, versiculo) {
  const palabras = biblia.strong?.[libro - 1]?.[capitulo - 1]?.[versiculo - 1];
  $("dlg-strong").hidden = !palabras?.length;
  $("dlg-strong").open = false;
  // Si esta versión no tiene números Strong, decimos cómo conseguirlos
  const aviso = $("dlg-strong-aviso");
  aviso.hidden = true;
  if (!palabras?.length) {
    const conStrong = Modulos.lista().find((v) => v.strong);
    if (/strong/i.test(biblia.nombre) && !biblia.strong) {
      aviso.textContent = "Esta versión se añadió con una versión anterior de la app. Para ver las palabras originales, vuelve a añadir su archivo en Ajustes.";
      aviso.hidden = false;
    } else if (conStrong) {
      aviso.textContent = `Las palabras originales (Strong) están en la versión ${conStrong.nombre}. Cámbiala en "Versión" para verlas.`;
      aviso.hidden = false;
    }
    return;
  }
  $("dlg-palabras").innerHTML = palabras.flatMap(([frase, nums]) => nums.map((n) =>
    `<li><button type="button" data-strong="${esc(n)}" aria-label="${esc(frase)}, ${esc(numeroHablado(n))}">
      <span class="frase">${esc(frase)}</span> <span class="num-strong">${esc(n)}</span></button></li>`)).join("");
}

let origenStrong = null;   // el versículo desde el que se fue al diccionario

$("dlg-palabras").addEventListener("click", async (e) => {
  const clave = e.target.closest("[data-strong]")?.dataset.strong;
  if (!clave) return;
  const desde = { ...abierto };
  cerrarVersiculo();
  origenStrong = desde;
  mostrarVista("diccionario", false);
  await pintarDiccionario();
  if (!diccionario) { $("titulo-diccionario").focus(); return; }
  historialDic = [];
  $("dic-entrada").dataset.clave = "";
  $("dic-resultados").innerHTML = "";
  $("dic-resumen").textContent = "";
  abrirEntrada(clave);
});

// Nota: se guarda mientras se escribe
$("dlg-nota").addEventListener("input", (e) => {
  const m = marcaAbierta();
  m.nota = e.target.value.trim();
  guardarMarcaAbierta(m);
});

function pintarEtiquetas() {
  const actuales = marcaAbierta().etiquetas;
  $("dlg-etiquetas").innerHTML = actuales.length
    ? actuales.map((t) =>
        `<li><button type="button" data-quitar="${esc(t)}" aria-label="Quitar etiqueta ${esc(t)}">${esc(t)} ✕</button></li>`).join("")
    : `<li class="ayuda">Sin etiquetas.</li>`;
  const sugeridas = nombresEtiquetas().filter((t) => !actuales.includes(t));
  $("dlg-sugeridas-caja").hidden = !sugeridas.length;
  $("dlg-sugeridas").innerHTML = sugeridas.map((t) =>
    `<li><button type="button" data-poner="${esc(t)}" aria-label="Añadir etiqueta ${esc(t)}">+ ${esc(t)}</button></li>`).join("");
}

function anadirEtiqueta(t) {
  t = t.trim().toLowerCase();
  if (!t) return;
  const m = marcaAbierta();
  if (!m.etiquetas.includes(t)) m.etiquetas = [...m.etiquetas, t];
  guardarMarcaAbierta(m);
  pintarEtiquetas();
  avisar(`${t} añadida`);
}

$("dlg-anadir").addEventListener("click", () => {
  anadirEtiqueta($("dlg-nueva").value);
  $("dlg-nueva").value = "";
  $("dlg-nueva").focus();
});
$("dlg-nueva").addEventListener("keydown", (e) => {
  if (e.key === "Enter") { e.preventDefault(); $("dlg-anadir").click(); }
});
$("dlg-etiquetas").addEventListener("click", (e) => {
  const t = e.target.closest("[data-quitar]")?.dataset.quitar;
  if (!t) return;
  const m = marcaAbierta();
  m.etiquetas = m.etiquetas.filter((x) => x !== t);
  guardarMarcaAbierta(m);
  pintarEtiquetas();
  avisar(`${t} quitada`);
  $("dlg-nueva").focus();
});
$("dlg-sugeridas").addEventListener("click", (e) => {
  const t = e.target.closest("[data-poner]")?.dataset.poner;
  if (!t) return;
  anadirEtiqueta(t);
  $("dlg-nueva").focus();
});

$("dlg-copiar").addEventListener("click", async () => {
  const { libro, capitulo, versiculo } = abierto;
  const texto = `${biblia.libros[libro - 1][capitulo - 1][versiculo - 1]} (${referencia(libro, capitulo, versiculo)}, ${biblia.abrev})`;
  try {
    await navigator.clipboard.writeText(texto);
    avisar("Versículo copiado");
  } catch {
    avisar("No se pudo copiar");
  }
});

// Que pulsar Intro dentro de las opciones no haga cosas raras
$("form-versiculo").addEventListener("submit", (e) => e.preventDefault());
$("dlg-cerrar").addEventListener("click", cerrarVersiculo);

// "Listo": quita la selección y vuelve al versículo
function cerrarVersiculo() {
  const { versiculo } = abierto;
  // Primero el foco y después cerrar, para que VoiceOver no se pierda
  limpiarSeleccion();
  $("v-" + versiculo)?.focus();
  cerrarOpciones();
}

// ---------------------------------------------------------------------
// SELECCIONAR VERSÍCULOS (como en YouVersion)
// Tocar un versículo lo selecciona o lo deselecciona. Con alguno
// seleccionado aparece abajo la barra con "Marcar".
// VoiceOver solo añade "Seleccionado" a los que lo están.
// ---------------------------------------------------------------------
let seleccion = new Set();   // números de versículo seleccionados

function textoCuenta() {
  const n = seleccion.size;
  return n === 1 ? "Un versículo seleccionado" : `${n} versículos seleccionados`;
}

function actualizarBarra() {
  const hay = seleccion.size > 0;
  const enLeer = vistaActual === "leer";
  // Con las opciones abiertas la barra sobra
  const barra = hay && enLeer && (!hayOpciones() || abriendo);
  $("barra-seleccion").hidden = !barra;
  $("barra-capitulos").hidden = hay;
  // Hueco abajo para que el menú no tape los últimos versículos
  document.body.classList.toggle("con-seleccion", barra);
  $("cuenta-seleccion").textContent = hay ? textoCuenta() : "";
}

// Pinta un versículo como seleccionado o no, sin repintar el capítulo
// (así VoiceOver no pierde el sitio)
function pintarSeleccionado(v) {
  const el = $("v-" + v);
  if (!el) return;
  const activo = seleccion.has(v);
  el.closest("li").classList.toggle("elegido", activo);
  if (tactil) el.setAttribute("aria-selected", activo);
  else {
    el.querySelector(".sel-aviso").textContent = activo ? "Seleccionado. " : "";
    nombrarVersiculo(el);
    porRenovar.add(v);
  }
}

// En el Mac, VoiceOver puede recordar lo que decía un versículo antes de
// seleccionarlo y no decir "Seleccionado" al volver a él. Por eso, en
// cuanto el foco sale del versículo, lo ponemos nuevo. Nunca mientras el
// foco está en él, para no perder el sitio.
const porRenovar = new Set();
function renovarVersiculos() {
  for (const v of [...porRenovar]) {
    if (document.activeElement === $("v-" + v)) continue;
    porRenovar.delete(v);
    repintarVersiculo(v);
  }
}
$("versiculos").addEventListener("focusout", () => setTimeout(renovarVersiculos));

function alternarVersiculo(el) {
  const v = +el.dataset.v;
  if (seleccion.has(v)) seleccion.delete(v); else seleccion.add(v);
  pintarSeleccionado(v);
  const primero = seleccion.size === 1 || !opcionesUno.hidden;
  seleccionCambiada();
  // El foco se queda en el versículo, para seguir seleccionando
  el.focus({ preventScroll: true });
  renovarVersiculos();
  if (!seleccion.has(v)) avisar("No seleccionado");
  else if (primero) avisar("Seleccionado. Opciones, encima de las pestañas");
  else avisar("Seleccionado");
}

// Si se cambia la selección con las opciones abiertas:
// - las de un versículo se cierran (ya está todo guardado);
// - las de varios siguen abiertas, con lo escrito, y se ponen al día.
function seleccionCambiada() {
  if (!opcionesUno.hidden || !seleccion.size) cerrarOpciones();
  else if (!opcionesVarios.hidden) titularVarios();
  actualizarBarra();
}

function seleccionarRango(a, b) {
  if (a > b) [a, b] = [b, a];
  for (let v = a; v <= b; v++) { seleccion.add(v); pintarSeleccionado(v); }
  seleccionCambiada();
}

function limpiarSeleccion() {
  const antes = [...seleccion];
  seleccion = new Set();
  antes.forEach(pintarSeleccionado);
  actualizarBarra();
}

$("btn-cancelar-seleccion").addEventListener("click", () => {
  const primero = Math.min(...seleccion);
  limpiarSeleccion();
  $("v-" + primero)?.focus();
  avisar("Selección quitada");
});

// --- Rango ---
function rellenarRango() {
  const nVers = biblia.libros[pos.libro - 1][pos.capitulo - 1].length;
  const opciones = Array.from({ length: nVers }, (_, i) => `<option value="${i + 1}">${i + 1}</option>`).join("");
  $("sel-desde").innerHTML = opciones;
  $("sel-hasta").innerHTML = opciones;
  $("sel-desde").value = 1;
  $("sel-hasta").value = nVers;
}

$("btn-abrir-rango").addEventListener("click", () => {
  const abrir = $("panel-rango").hidden;
  $("panel-rango").hidden = !abrir;
  $("btn-abrir-rango").setAttribute("aria-expanded", abrir);
  if (abrir) $("sel-desde").focus();
});

$("btn-rango").addEventListener("click", () => {
  const a = +$("sel-desde").value, b = +$("sel-hasta").value;
  seleccionarRango(a, b);
  $("panel-rango").hidden = true;
  $("btn-abrir-rango").setAttribute("aria-expanded", "false");
  $("v-" + Math.min(a, b))?.focus();
  avisar(`${Math.min(a, b)} al ${Math.max(a, b)} seleccionados`);
});

// --- "Marcar": un versículo abre sus opciones; varios, las de varios ---
let etiquetasNuevas = [];

function titularVarios() {
  const lista = [...seleccion].sort((a, b) => a - b);
  $("dv-titulo").textContent = `Marcar ${plural(lista.length, "un versículo", "versículos")}`;
  $("dv-refs").textContent = `${nombreLibro(pos.libro)} ${pos.capitulo}: ${resumirVersiculos(lista)}`;
}

$("btn-marcar-varios").addEventListener("click", () => {
  if (seleccion.size === 1) {
    abrirVersiculo(pos.libro, pos.capitulo, [...seleccion][0]);
    return;
  }
  etiquetasNuevas = [];
  titularVarios();
  pintarColores("dv", [["", "No cambiar"], ["quitar", "Quitar subrayado"], ...COLORES.map((c) => [c, mayus(c)])], "");
  $("dv-nota").value = "";
  $("dv-nueva").value = "";
  pintarEtiquetasVarios();
  mostrarOpciones(opcionesVarios, $("dv-titulo"));
});

// [1,2,3,5,7,8] -> "1 al 3, 5, 7 y 8"
function resumirVersiculos(lista) {
  const trozos = [];
  for (let i = 0; i < lista.length; i++) {
    let j = i;
    while (j + 1 < lista.length && lista[j + 1] === lista[j] + 1) j++;
    if (j - i >= 2) trozos.push(`${lista[i]} al ${lista[j]}`);
    else for (let k = i; k <= j; k++) trozos.push(String(lista[k]));
    i = j;
  }
  return enumerar(trozos);
}

function pintarEtiquetasVarios() {
  $("dv-etiquetas").innerHTML = etiquetasNuevas.length
    ? etiquetasNuevas.map((t) =>
        `<li><button type="button" data-quitar="${esc(t)}" aria-label="Quitar ${esc(t)}">${esc(t)} ✕</button></li>`).join("")
    : `<li class="ayuda">Ninguna etiqueta nueva.</li>`;
  const sugeridas = nombresEtiquetas().filter((t) => !etiquetasNuevas.includes(t));
  $("dv-sugeridas-caja").hidden = !sugeridas.length;
  $("dv-sugeridas").innerHTML = sugeridas.map((t) =>
    `<li><button type="button" data-poner="${esc(t)}" aria-label="Añadir ${esc(t)}">+ ${esc(t)}</button></li>`).join("");
}

function anadirEtiquetaVarios(t) {
  t = t.trim().toLowerCase();
  if (!t) return;
  if (!etiquetasNuevas.includes(t)) etiquetasNuevas.push(t);
  pintarEtiquetasVarios();
  avisar(`${t} añadida`);
}
$("dv-anadir").addEventListener("click", () => {
  anadirEtiquetaVarios($("dv-nueva").value);
  $("dv-nueva").value = "";
  $("dv-nueva").focus();
});
$("dv-nueva").addEventListener("keydown", (e) => {
  if (e.key === "Enter") { e.preventDefault(); $("dv-anadir").click(); }
});
$("dv-etiquetas").addEventListener("click", (e) => {
  const t = e.target.closest("[data-quitar]")?.dataset.quitar;
  if (!t) return;
  etiquetasNuevas = etiquetasNuevas.filter((x) => x !== t);
  pintarEtiquetasVarios();
  avisar(`${t} quitada`);
  $("dv-nueva").focus();
});
$("dv-sugeridas").addEventListener("click", (e) => {
  const t = e.target.closest("[data-poner]")?.dataset.poner;
  if (!t) return;
  anadirEtiquetaVarios(t);
  $("dv-nueva").focus();
});

$("form-varios").addEventListener("submit", (e) => e.preventDefault());
$("dv-cancelar").addEventListener("click", () => {
  cerrarOpciones();
  $("btn-marcar-varios").focus();
});

$("dv-aplicar").addEventListener("click", () => {
  const color = colorElegido("dv");
  const nota = $("dv-nota").value.trim();
  if (!color && !nota && !etiquetasNuevas.length) {
    avisar("Elige un color, escribe una nota o añade una etiqueta");
    return;
  }
  const lista = [...seleccion];
  for (const v of lista) {
    const clave = claveVersiculo(pos.libro, pos.capitulo, v);
    const m = { color: "", nota: "", etiquetas: [], ...marcas[clave] };
    if (color === "quitar") m.color = "";
    else if (color) m.color = color;
    // Si el versículo ya tenía nota, la nueva se añade debajo
    if (nota) m.nota = m.nota ? `${m.nota}\n${nota}` : nota;
    m.etiquetas = [...new Set([...(m.etiquetas || []), ...etiquetasNuevas])];
    if (!m.color && !m.nota && !m.etiquetas.length) delete marcas[clave];
    else marcas[clave] = { ...m, fecha: Date.now() };
  }
  guardarMarcas();

  const hecho = [];
  if (color === "quitar") hecho.push("subrayado quitado");
  else if (color) hecho.push(`en ${color}`);
  if (nota) hecho.push("con nota");
  if (etiquetasNuevas.length) hecho.push(`con ${etiquetasNuevas.length === 1 ? "etiqueta" : "etiquetas"} ${enumerar(etiquetasNuevas)}`);

  const primero = Math.min(...lista);
  seleccion = new Set();
  lista.forEach(repintarVersiculo);
  $("v-" + primero)?.focus();
  cerrarOpciones();
  avisar(`${plural(lista.length, "Un versículo", "versículos")} ${hecho.join(", ")}`);
});

// --- Leer con o sin la información de las marcas ---
function pintarBotonDetalles() {
  const si = ajustes.detalles !== false;
  $("btn-detalles").textContent = si ? "Leer marcas: sí" : "Leer marcas: no";
}
$("btn-detalles").addEventListener("click", () => {
  ajustes.detalles = ajustes.detalles === false;
  almacen.guardar("ajustes", ajustes);
  pintarBotonDetalles();
  if (biblia) mostrarCapitulo({ enfocar: false });
});
pintarBotonDetalles();

// ---------------------------------------------------------------------
// 6. LAS SECCIONES: NOTAS, SUBRAYADOS Y ETIQUETAS
// Cada sección tiene su dirección (#notas, #subrayados, #etiquetas),
// así funcionan también los botones de atrás y adelante.
// ---------------------------------------------------------------------
const VISTAS = ["leer", "notas", "subrayados", "etiquetas", "diccionario", "ajustes"];
let vistaActual = "leer";

function mostrarVista(cual, enfocar = true) {
  // Al volver a Etiquetas se ven todas, sin una búsqueda antigua
  if (cual === "etiquetas" && vistaActual !== cual) {
    $("buscar-etiqueta").value = "";
    cerrarPanelesEtiqueta();
  }
  vistaActual = cual;
  for (const v of VISTAS) {
    $("vista-" + v).hidden = v !== cual;
    // El botón de la sección abierta dice "seleccionado"
    const b = $("nav-" + v);
    b.classList.toggle("actual", v === cual);
    const nombre = b.querySelector("span")?.textContent.trim() || b.textContent.trim();
    b.setAttribute("aria-label", v === cual ? `${nombre}, seleccionado` : nombre);
  }
  if (location.hash.slice(1) !== cual && !(cual === "leer" && !location.hash)) {
    history.replaceState(null, "", "#" + cual);
  }
  if (cual !== "leer") pintarVista(cual);
  actualizarBarra();
  if (!enfocar) return;
  if (cual === "leer") { if (biblia) $("titulo-capitulo").focus(); }
  else $("titulo-" + cual).focus();
  window.scrollTo(0, 0);
}

function vistaDesdeDireccion() {
  const h = location.hash.slice(1);
  mostrarVista(VISTAS.includes(h) ? h : "leer");
}
addEventListener("hashchange", vistaDesdeDireccion);
for (const b of document.querySelectorAll(".secciones button")) {
  b.addEventListener("click", () => {
    const v = b.dataset.vista;
    if (location.hash.slice(1) === v || (v === "leer" && !location.hash)) mostrarVista(v);
    else location.hash = v;
  });
}

function pintarVista(cual) {
  if (!biblia) return;
  if (cual === "notas") pintarNotas();
  if (cual === "subrayados") pintarSubrayados();
  if (cual === "etiquetas") pintarEtiquetasVista();
  if (cual === "diccionario") pintarDiccionario();
}

// Todas las marcas como lista, en el orden de la Biblia
function listaMarcas(filtro) {
  return Object.entries(marcas)
    .map(([clave, m]) => {
      const [l, c, v] = clave.split(".").map(Number);
      return { l, c, v, m };
    })
    .filter(({ m }) => filtro(m))
    .sort((a, b) => a.l - b.l || a.c - b.c || a.v - b.v);
}

// "un versículo", "una nota", "3 versículos"...
// (con el número 1 VoiceOver diría "uno versículo", que suena mal)
const plural = (n, uno, varios) => (n === 1 ? uno : `${n} ${varios}`);

// Un elemento de lista: al tocarlo se va al versículo
function htmlElemento({ l, c, v, m }, principal) {
  const texto = biblia.libros[l - 1]?.[c - 1]?.[v - 1] || "(No está en esta versión)";
  const extracto = texto.length > 160 ? texto.slice(0, 160) + "…" : texto;
  return `<li class="${m.color ? "c-" + m.color : ""}"><button type="button" data-ir="${l}.${c}.${v}">
    <span class="ref" aria-label="${esc(referenciaHablada(l, c, v))}">${esc(referencia(l, c, v))}</span>
    ${principal ? `<span class="principal-txt">${esc(principal)}</span>` : ""}
    <span class="extracto"><span class="txt">${esc(extracto)}</span></span>
  </button></li>`;
}

// --- Notas ---
function pintarNotas() {
  let lista = listaMarcas((m) => m.nota);
  if ($("sel-orden-notas").value === "recientes") {
    lista = lista.sort((a, b) => (b.m.fecha || 0) - (a.m.fecha || 0));
  }
  $("resumen-notas").textContent = lista.length
    ? plural(lista.length, "una nota", "notas") + ". Toca una para ir al versículo."
    : "Todavía no tienes notas. En Leer, toca un versículo y escribe en el campo Nota.";
  $("lista-notas").innerHTML = lista.map((x) => htmlElemento(x, "Nota: " + x.m.nota)).join("");
}
$("sel-orden-notas").addEventListener("change", pintarNotas);

// --- Subrayados, agrupados por color ---
function pintarSubrayados() {
  const sel = $("sel-color");
  const lista = listaMarcas((m) => m.color);
  const usados = [...COLORES, ...COLORES_ANTIGUOS.filter((c) => lista.some((x) => x.m.color === c))];
  const porColor = Object.fromEntries(usados.map((c) => [c, lista.filter((x) => x.m.color === c)]));
  const elegido = porColor[sel.value] ? sel.value : "todos";
  sel.innerHTML = [`<option value="todos">Todos los colores: ${plural(lista.length, "un versículo", "versículos")}</option>`,
    ...usados.map((c) => `<option value="${c}">${mayus(c)}: ${plural(porColor[c].length, "un versículo", "versículos")}</option>`)].join("");
  sel.value = elegido;

  $("resumen-subrayados").textContent = lista.length
    ? plural(lista.length, "un versículo subrayado", "versículos subrayados") + "."
    : "Todavía no has subrayado nada. En Leer, toca un versículo y elige un color.";

  const colores = elegido === "todos" ? usados : [elegido];
  $("grupos-subrayados").innerHTML = colores
    .filter((c) => porColor[c].length || elegido !== "todos")
    .map((c) => `<section aria-labelledby="h-${c}">
      <h3 id="h-${c}"><span class="muestra" style="background:var(--${c})" aria-hidden="true"></span>
        ${mayus(c)}, ${plural(porColor[c].length, "un versículo", "versículos")}</h3>
      <ul class="lista-marcas">${porColor[c].map((x) => htmlElemento(x)).join("") ||
        `<li class="ayuda">Ningún versículo en ${c}.</li>`}</ul>
    </section>`).join("");
}
$("sel-color").addEventListener("change", pintarSubrayados);

// --- Etiquetas ---
let etiquetaAbierta = null;

// Para buscar igual con o sin acentos y mayúsculas
const sinAcentos = (s) => s.trim().toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
const resultadoBusqueda = (n) => n ? plural(n, "Una etiqueta encontrada", "etiquetas encontradas") : "Ninguna etiqueta encontrada";

function pintarEtiquetasVista() {
  const cuenta = todasLasEtiquetas();
  const todas = nombresEtiquetas();
  if (etiquetaAbierta && !cuenta[etiquetaAbierta]) {
    etiquetaAbierta = null;
    cerrarPanelesEtiqueta();
  }
  const buscado = sinAcentos($("buscar-etiqueta").value);
  const nombres = todas.filter((t) => sinAcentos(t).includes(buscado));

  $("caja-buscar-etiqueta").hidden = !todas.length || !!etiquetaAbierta;
  $("resumen-etiquetas").hidden = !!etiquetaAbierta;
  $("resumen-etiquetas").textContent = !todas.length
    ? "Todavía no tienes etiquetas. En Leer, toca un versículo y añade una etiqueta."
    : buscado
      ? resultadoBusqueda(nombres.length)
      : plural(nombres.length, "Una etiqueta", "etiquetas") + ". Toca una para ver sus versículos, cambiarle el nombre o borrarla.";
  $("lista-etiquetas").hidden = !!etiquetaAbierta;
  $("lista-etiquetas").innerHTML = nombres.map((t) =>
    `<li><button type="button" data-etq="${esc(t)}">${esc(t)}<span class="solo-lector">,</span> <span class="cuenta">${plural(cuenta[t], "un versículo", "versículos")}</span></button></li>`).join("");

  $("caja-etiqueta").hidden = !etiquetaAbierta;
  if (etiquetaAbierta) {
    const lista = listaMarcas((m) => m.etiquetas?.includes(etiquetaAbierta));
    $("titulo-etiqueta").textContent = `${etiquetaAbierta}, ${plural(lista.length, "un versículo", "versículos")}`;
    $("lista-etiqueta").innerHTML = lista.map((x) => htmlElemento(x, x.m.nota ? "Nota: " + x.m.nota : "")).join("");
  }
}
$("lista-etiquetas").addEventListener("click", (e) => {
  const t = e.target.closest("[data-etq]")?.dataset.etq;
  if (!t) return;
  etiquetaAbierta = t;
  cerrarPanelesEtiqueta();
  pintarEtiquetasVista();
  $("titulo-etiqueta").focus();
});

// La lista se filtra mientras se escribe. El resultado se dice al hacer
// una pausa, para no hablar encima de cada letra.
let esperaBusqueda = 0;
$("buscar-etiqueta").addEventListener("input", (e) => {
  pintarEtiquetasVista();
  clearTimeout(esperaBusqueda);
  if (!e.target.value.trim()) return;
  esperaBusqueda = setTimeout(() => {
    if (document.activeElement === $("buscar-etiqueta")) avisar($("resumen-etiquetas").textContent);
  }, 800);
});
// Intro lleva al resultado, justo antes de la lista
$("buscar-etiqueta").addEventListener("keydown", (e) => {
  if (e.key !== "Enter") return;
  e.preventDefault();
  clearTimeout(esperaBusqueda);
  $("resumen-etiquetas").focus();
});

// --- Cambiar el nombre de una etiqueta o borrarla ---
// Se abren debajo de los botones, en la misma página. En todos los casos
// primero se mueve el foco y después se oculta lo anterior, para que
// VoiceOver no se pierda.
let alConfirmar = null;    // qué hacer si se dice que sí
let volverA = null;        // dónde dejar el foco si se cancela

function cerrarPanelesEtiqueta() {
  $("etq-acciones").hidden = false;
  $("etq-form").hidden = true;
  $("etq-confirmar").hidden = true;
}

function preguntar(pregunta, boton, accion, origen) {
  $("etq-pregunta").textContent = pregunta;
  $("etq-si").textContent = boton;
  alConfirmar = accion;
  volverA = origen;
  $("etq-confirmar").hidden = false;
  $("etq-pregunta").focus();
  $("etq-acciones").hidden = true;
  $("etq-form").hidden = true;
}

// Cambia una etiqueta por otra en todos los versículos; sin nombre nuevo,
// la quita. Si un versículo se queda sin nada, se borra su marca.
function reemplazarEtiqueta(vieja, nueva) {
  const cambiar = (lista) => [...new Set(lista.flatMap((t) => (t !== vieja ? [t] : nueva ? [nueva] : [])))];
  for (const [clave, m] of Object.entries(marcas)) {
    if (!m.etiquetas?.includes(vieja)) continue;
    const etiquetas = cambiar(m.etiquetas);
    if (!m.color && !m.nota && !etiquetas.length) delete marcas[clave];
    else marcas[clave] = { ...m, etiquetas, fecha: Date.now() };
    const [l, c, v] = clave.split(".").map(Number);
    if (l === pos.libro && c === pos.capitulo) repintarVersiculo(v);
  }
  guardarMarcas();
  // Si en Leer se dejaron abiertas las opciones, también se ponen al día
  etiquetasNuevas = cambiar(etiquetasNuevas);
  if (!opcionesUno.hidden) pintarEtiquetas();
  if (!opcionesVarios.hidden) pintarEtiquetasVarios();
}

function renombrarEtiqueta(nueva, aviso) {
  reemplazarEtiqueta(etiquetaAbierta, nueva);
  etiquetaAbierta = nueva;
  pintarEtiquetasVista();
  $("titulo-etiqueta").focus();
  cerrarPanelesEtiqueta();
  avisar(aviso);
}

$("etq-cambiar").addEventListener("click", () => {
  $("etq-nombre").value = etiquetaAbierta;
  $("etq-form").hidden = false;
  $("etq-nombre").focus();
  $("etq-nombre").select();
  $("etq-acciones").hidden = true;
});
$("etq-cancelar").addEventListener("click", () => {
  $("etq-acciones").hidden = false;
  $("etq-cambiar").focus();
  $("etq-form").hidden = true;
});
$("etq-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const nueva = $("etq-nombre").value.trim().toLowerCase();
  if (!nueva) {
    $("etq-nombre").focus();
    avisar("Escribe un nombre");
  } else if (nueva === etiquetaAbierta) {
    $("etq-cancelar").click();
  } else if (todasLasEtiquetas()[nueva]) {
    preguntar(`Ya tienes la etiqueta ${nueva}. ¿Quieres juntar las dos en una?`, "Juntar",
      () => renombrarEtiqueta(nueva, "Etiquetas juntadas"), "etq-nombre");
  } else {
    renombrarEtiqueta(nueva, "Nombre cambiado");
  }
});

$("etq-borrar").addEventListener("click", () => {
  const t = etiquetaAbierta;
  const n = todasLasEtiquetas()[t];
  preguntar(`¿Borrar la etiqueta ${t}? Se quitará de ${plural(n, "un versículo", "versículos")}. Los subrayados y las notas se conservan.`,
    "Borrar", () => {
      reemplazarEtiqueta(t, null);
      etiquetaAbierta = null;
      pintarEtiquetasVista();
      $("titulo-etiquetas").focus();
      cerrarPanelesEtiqueta();
      avisar(`${t} borrada`);
    }, "etq-borrar");
});
$("etq-si").addEventListener("click", () => alConfirmar());
$("etq-no").addEventListener("click", () => {
  $(volverA === "etq-nombre" ? "etq-form" : "etq-acciones").hidden = false;
  $(volverA).focus();
  $("etq-confirmar").hidden = true;
});
$("btn-todas-etiquetas").addEventListener("click", () => {
  const antes = etiquetaAbierta;
  etiquetaAbierta = null;
  cerrarPanelesEtiqueta();
  pintarEtiquetasVista();
  ($("lista-etiquetas").querySelector(`[data-etq="${CSS.escape(antes)}"]`) || $("titulo-etiquetas")).focus();
});

// Tocar cualquier versículo de una lista lleva a él
for (const id of ["lista-notas", "grupos-subrayados", "lista-etiqueta"]) {
  $(id).addEventListener("click", (e) => {
    const d = e.target.closest("[data-ir]")?.dataset.ir;
    if (!d) return;
    const [l, c, v] = d.split(".").map(Number);
    irA(l, c, v);
  });
}

// Exportar la lista completa si se copia la página como texto
addEventListener("claude:export", (e) => {
  e.detail?.setRows?.("#lista-notas", Object.entries(marcas).map(([k, m]) => {
    const [l, c, v] = k.split(".").map(Number);
    return {
      Pasaje: referencia(l, c, v),
      Nota: m.nota || "",
      Subrayado: m.color || "",
      Etiquetas: (m.etiquetas || []).join(", "),
    };
  }));
});

// ---------------------------------------------------------------------
// VERSIONES DE LA BIBLIA
// La RV1909 viene con la app. Las demás (RVR1960, NTV…) se añaden desde
// un archivo de e-Sword y se guardan solo en este dispositivo.
// ---------------------------------------------------------------------
function rellenarVersiones() {
  const versiones = [{ id: "rv1909", nombre: "Reina-Valera 1909" }, ...Modulos.lista()];
  $("sel-version").innerHTML = versiones.map((v) =>
    `<option value="${esc(v.id)}">${esc(v.nombre)}</option>`).join("");
  $("sel-version").value = versionId;
  // Lista en Ajustes, con botón para quitar cada una
  const propias = [...Modulos.lista(), ...Modulos.listaDiccionarios().map((d) => ({ ...d, nombre: d.nombre + " (diccionario)" }))];
  $("lista-versiones").innerHTML = propias.length
    ? propias.map((v) => `<li><span>${esc(v.nombre)}</span>
        <button type="button" data-quitar-version="${esc(v.id)}" aria-label="Quitar ${esc(v.nombre)}">Quitar</button></li>`).join("")
    : `<li class="ayuda">Todavía no has añadido ninguna.</li>`;
}

async function usarVersion(id, { enfocar = false } = {}) {
  let nueva = null;
  if (id !== "rv1909") {
    try { nueva = await Modulos.leer(id); } catch {}
  }
  if (!nueva) {
    if (!rv1909) rv1909 = await cargarBiblia();
    nueva = rv1909;
  }
  biblia = nueva;
  versionId = biblia.id;
  almacen.guardar("version", versionId);
  // Por si esta versión tiene otro número de capítulos
  if (!biblia.libros[pos.libro - 1]?.[pos.capitulo - 1]) {
    pos = { libro: pos.libro, capitulo: Math.min(pos.capitulo, biblia.libros[pos.libro - 1].length) };
  }
  rellenarVersiones();
  pintarVersiculoDelDia();
  seleccion = new Set();
  cerrarOpciones();
  mostrarCapitulo({ enfocar });
  if (vistaActual !== "leer") pintarVista(vistaActual);
}

$("sel-version").addEventListener("change", async (e) => {
  await usarVersion(e.target.value);
  avisar(biblia.nombre);
});

$("btn-anadir-version").addEventListener("click", () => $("archivo-version").click());
$("archivo-version").addEventListener("change", async (e) => {
  const archivo = e.target.files[0];
  e.target.value = "";
  if (!archivo) return;
  const estado = $("estado-importar");
  try {
    const v = await Modulos.importar(archivo, (t) => { estado.textContent = t; });
    estado.textContent = `${v.nombre} añadido.`;
    avisar(`${v.nombre} añadido`);
    if (v.tipo === "diccionario") {
      dicId = v.id;
      diccionario = null;
      rellenarVersiones();
      if (vistaActual === "diccionario") pintarDiccionario();
    } else {
      await usarVersion(v.id);
    }
  } catch (err) {
    estado.textContent = err.message || "No se pudo añadir la versión.";
    avisar(estado.textContent);
  }
});

$("lista-versiones").addEventListener("click", async (e) => {
  const id = e.target.closest("[data-quitar-version]")?.dataset.quitarVersion;
  if (!id) return;
  const nombre = Modulos.lista().find((v) => v.id === id)?.nombre || "";
  await Modulos.quitar(id);
  if (dicId === id) { diccionario = null; dicId = null; }
  if (versionId === id) await usarVersion("rv1909");
  else rellenarVersiones();
  $("estado-importar").textContent = `${nombre} quitada.`;
  avisar(`${nombre} quitada`);
  $("btn-anadir-version").focus();
});

// ---------------------------------------------------------------------
// DICCIONARIO STRONG
// Se busca por número ("G26", "H1", "griego 26") o por palabra
// ("amor", "agape"). Los números que salen dentro de una definición
// son botones que llevan a esa otra entrada.
// ---------------------------------------------------------------------
let diccionario = null;            // el diccionario abierto
let dicId = almacen.leer("diccionario", null);
let indiceDic = null;              // para buscar por palabra, se hace la primera vez
let historialDic = [];             // para "Volver"

const quitarTildes = (t) => normalizar(t).replace(/[^a-z0-9 ]+/g, " ");
const idioma = (t) => /[\u0590-\u05FF]/.test(t) ? "he" : /[\u0370-\u03FF\u1F00-\u1FFF]/.test(t) ? "el" : "";
// "G26" -> "griego 26", para que VoiceOver no diga "ge veintiséis"
const numeroHablado = (c) => /^[HG]\d+$/.test(c) ? `${c[0] === "H" ? "hebreo" : "griego"} ${c.slice(1)}` : c;

async function cargarDiccionario() {
  const lista = Modulos.listaDiccionarios();
  if (!lista.length) { diccionario = null; return; }
  const id = lista.some((d) => d.id === dicId) ? dicId : lista[0].id;
  if (diccionario?.id === id) return;
  diccionario = await Modulos.leer(id);
  dicId = id;
  indiceDic = null;
  almacen.guardar("diccionario", id);
}

// Partes de una entrada: palabra original, transliteración y definición
function partesEntrada(parrafos) {
  let i = 0;
  const original = idioma(parrafos[0] || "") ? parrafos[i++] : "";
  const translit = original && parrafos[i] && parrafos[i].length < 40 ? parrafos[i++] : "";
  return { original, translit, cuerpo: parrafos.slice(i) };
}

async function pintarDiccionario() {
  await cargarDiccionario();
  const lista = Modulos.listaDiccionarios();
  $("dic-vacio").hidden = !!diccionario;
  $("dic-contenido").hidden = !diccionario;
  if (!diccionario) return;
  $("dic-elegir").hidden = lista.length < 2;
  $("sel-diccionario").innerHTML = lista.map((d) => `<option value="${esc(d.id)}">${esc(d.nombre)}</option>`).join("");
  $("sel-diccionario").value = diccionario.id;
}

$("sel-diccionario").addEventListener("change", async (e) => {
  dicId = e.target.value;
  await pintarDiccionario();
  $("dic-resultados").innerHTML = "";
  $("dic-entrada").hidden = true;
});

function buscarEnDiccionario(texto) {
  const e = diccionario.entradas;
  const q = texto.trim();
  // Por número: "G26", "g 26", "griego 26", "hebreo 1", o solo "26"
  let m = /^([hg])\s*0*(\d+)$/i.exec(q) || /^(hebreo|griego)\s*0*(\d+)$/i.exec(normalizar(q));
  if (m) {
    const clave = (m[1][0].toLowerCase() === "h" ? "H" : "G") + m[2];
    return e[clave] ? [clave] : [];
  }
  if (/^\d+$/.test(q)) return ["H" + +q, "G" + +q].filter((c) => e[c]);
  // Por palabra: primero en la transliteración, luego en la definición
  if (!indiceDic) {
    indiceDic = Object.entries(e).map(([clave, ps]) => {
      const p = partesEntrada(ps);
      return [clave, " " + quitarTildes(p.translit) + " ", " " + quitarTildes(p.cuerpo.join(" ")) + " "];
    });
  }
  const w = quitarTildes(q).trim().replace(/\s+/g, " ");
  if (w.length < 2) return [];
  // Orden: primero la palabra exacta (las entradas donde más aparece,
  // antes), luego la transliteración, y al final las que solo empiezan así
  const veces = (texto, buscado) => texto.split(buscado).length - 1;
  const puntos = [];
  for (const [clave, t, cu] of indiceDic) {
    const exacta = veces(cu, ` ${w} `);
    let p = 0;
    if (exacta) p = 300 + exacta;
    else if (t.includes(` ${w} `)) p = 200;
    else if (t.includes(` ${w}`)) p = 100;
    else if (cu.includes(` ${w}`)) p = 1;
    if (p) puntos.push([clave, p]);
  }
  return puntos.sort((x, y) => y[1] - x[1]).map(([c]) => c);
}

$("form-dic").addEventListener("submit", (ev) => {
  ev.preventDefault();
  if (!diccionario) return;
  const q = $("campo-dic").value;
  const res = buscarEnDiccionario(q);
  historialDic = [];
  $("dic-entrada").hidden = true;
  if (res.length === 1 && /^[HG]\d+$/.test(res[0])) {
    $("dic-resultados").innerHTML = "";
    $("dic-resumen").textContent = "";
    abrirEntrada(res[0]);
    return;
  }
  const mostrados = res.slice(0, 50);
  $("dic-resumen").textContent = res.length
    ? (res.length > 50 ? `${res.length} resultados. Se muestran los 50 primeros.` : plural(res.length, "Un resultado", "resultados") + ".")
    : `No he encontrado "${q}".`;
  $("dic-resultados").innerHTML = mostrados.map((c) => {
    const p = partesEntrada(diccionario.entradas[c]);
    const resumen = p.cuerpo.join(" ").slice(0, 90);
    return `<li><button type="button" data-strong="${esc(c)}">
      <span class="ref" aria-label="${esc(numeroHablado(c))}">${esc(c)}</span>${p.translit ? `, ${esc(p.translit)}` : ""}
      <span class="extracto">${esc(resumen)}…</span></button></li>`;
  }).join("");
  $("dic-resumen").focus();
});

function abrirEntrada(clave, { guardarHistorial = false } = {}) {
  const ps = diccionario.entradas[clave];
  if (!ps) { avisar(`${numeroHablado(clave)} no está en el diccionario`); return; }
  const actual = $("dic-entrada").dataset.clave;
  if (guardarHistorial && actual) historialDic.push(actual);
  const p = partesEntrada(ps);
  const caja = $("dic-entrada");
  caja.dataset.clave = clave;
  caja.hidden = false;
  $("dic-titulo").textContent = `${clave}${p.translit ? ", " + p.translit : ""}`;
  $("dic-titulo").setAttribute("aria-label", `${numeroHablado(clave)}${p.translit ? ", " + p.translit : ""}`);
  const orig = $("dic-original");
  orig.textContent = p.original;
  orig.lang = idioma(p.original);
  orig.hidden = !p.original;
  // Los números Strong dentro del texto se convierten en botones
  $("dic-cuerpo").innerHTML = p.cuerpo.map((t) => `<p>${esc(t).replace(/\b([HG])(\d{1,5})\b/g,
    (n) => `<button type="button" class="enlace-strong" data-strong="${n}" aria-label="${numeroHablado(n)}">${n}</button>`)}</p>`).join("");
  $("btn-dic-versiculo").hidden = !origenStrong;
  if (origenStrong) {
    const { libro, capitulo, versiculo } = origenStrong;
    $("btn-dic-versiculo").textContent = `Volver a ${referencia(libro, capitulo, versiculo)}`;
    $("btn-dic-versiculo").setAttribute("aria-label", `Volver a ${referenciaHablada(libro, capitulo, versiculo)}`);
  }
  $("btn-dic-volver").hidden = !historialDic.length;
  if (historialDic.length) $("btn-dic-volver").textContent = `Volver a ${historialDic[historialDic.length - 1]}`;
  $("btn-dic-volver").setAttribute("aria-label", historialDic.length ? `Volver a ${numeroHablado(historialDic[historialDic.length - 1])}` : "Volver");
  $("dic-titulo").focus();
}

$("dic-resultados").addEventListener("click", (e) => {
  const c = e.target.closest("[data-strong]")?.dataset.strong;
  if (c) { historialDic = []; $("dic-entrada").dataset.clave = ""; abrirEntrada(c); }
});
$("dic-cuerpo").addEventListener("click", (e) => {
  const c = e.target.closest("[data-strong]")?.dataset.strong;
  if (c) abrirEntrada(c, { guardarHistorial: true });
});
$("btn-dic-versiculo").addEventListener("click", () => {
  const o = origenStrong;
  origenStrong = null;
  if (o) irA(o.libro, o.capitulo, o.versiculo);
});
// Una búsqueda nueva en el diccionario olvida el versículo de origen
$("form-dic").addEventListener("submit", () => { origenStrong = null; }, true);
$("btn-dic-volver").addEventListener("click", () => {
  const anterior = historialDic.pop();
  if (anterior) abrirEntrada(anterior);
});
$("btn-dic-anadir").addEventListener("click", () => $("archivo-version").click());

// ---------------------------------------------------------------------
// 7. SINCRONIZAR CON OTROS DISPOSITIVOS
// El trabajo lo hace sincro.js. Aquí se enseña lo que llega, sin mover el
// foco ni decir nada: VoiceOver no debe enterarse mientras se lee.
// ---------------------------------------------------------------------

// Pone al día un versículo sin cambiarlo por otro nuevo, para que
// VoiceOver no pierda el sitio si está en él
function refrescarVersiculo(v) {
  const el = $("v-" + v);
  if (!el) return;
  const molde = document.createElement("ol");
  molde.innerHTML = htmlVersiculo(v, biblia.libros[pos.libro - 1][pos.capitulo - 1][v - 1]);
  const nuevo = molde.querySelector(".vers");
  el.closest("li").className = nuevo.closest("li").className;
  el.toggleAttribute("data-marcado", nuevo.hasAttribute("data-marcado"));
  el.innerHTML = nuevo.innerHTML;
  nombrarVersiculo(el);
}

// Las listas de Notas, Subrayados y Etiquetas se rehacen enteras. Si el
// foco está en uno de sus botones, se espera a que salga.
let vistaPorPintar = false;
function refrescarVista() {
  vistaPorPintar = false;
  if (!["notas", "subrayados", "etiquetas"].includes(vistaActual)) return;
  const foco = document.activeElement;
  if (foco.id !== "buscar-etiqueta" && foco.matches("button, input, select") &&
      $("vista-" + vistaActual).contains(foco)) vistaPorPintar = true;
  else pintarVista(vistaActual);
}
$("principal").addEventListener("focusout", () => setTimeout(() => { if (vistaPorPintar) refrescarVista(); }));

// Han llegado marcas del otro dispositivo; `claves` son los versículos
// que cambian ("43.3.16")
function recibirMarcas(nuevas, claves) {
  const antes = marcas;
  marcas = nuevas;
  almacen.guardar("marcas", marcas);
  if (!biblia) return;
  for (const clave of claves) {
    const [l, c, v] = clave.split(".").map(Number);
    if (l === pos.libro && c === pos.capitulo) refrescarVersiculo(v);
  }
  if (abierto) {
    const clave = claveVersiculo(abierto.libro, abierto.capitulo, abierto.versiculo);
    if (claves.includes(clave)) refrescarOpciones(antes[clave] || {}, marcaAbierta());
  }
  if (!opcionesVarios.hidden) pintarEtiquetasVarios();
  refrescarVista();
}

// Las opciones de un versículo están abiertas y ha cambiado su marca
function refrescarOpciones(antes, m) {
  const campo = $("dlg-nota");
  if ((antes.nota || "") !== m.nota) {
    const cursor = campo.selectionStart;
    campo.value = m.nota;
    if (document.activeElement === campo) campo.setSelectionRange(cursor, cursor);
  }
  if ((antes.color || "") !== m.color) {
    if ($("dlg-colores").querySelector(`[data-color="${m.color}"]`)) elegirColor("dlg", m.color);
    else pintarColoresDe(m);
  }
  if ((antes.etiquetas || []).join("\n") !== m.etiquetas.join("\n")) pintarEtiquetas();
}

// Con la app abierta en dos pestañas, lo que se marca en una llega a la otra
addEventListener("storage", (e) => {
  if (e.key !== "biblia.marcas" || !e.newValue) return;
  const nuevas = JSON.parse(e.newValue);
  const claves = [...new Set([...Object.keys(marcas), ...Object.keys(nuevas)])]
    .filter((k) => JSON.stringify(marcas[k]) !== JSON.stringify(nuevas[k]));
  recibirMarcas(nuevas, claves);
});

// --- En Ajustes: entrar, salir y cómo va ---
function pintarSincro() {
  if (!Sincro.disponible()) return;
  const sesion = Sincro.sesion();
  const { tipo, cuando } = Sincro.estado();
  $("caja-sincro").hidden = false;
  $("form-entrar").hidden = !!sesion;
  $("sincro-dentro").hidden = !sesion;
  $("sincro-estado").textContent = tipo === "caducada"
    ? "Hay que volver a entrar para seguir sincronizando. Tus marcas siguen en este dispositivo."
    : !sesion
      ? "Entra con tu cuenta, la misma en todos tus dispositivos. Si es la primera vez, escribe tu correo y una contraseña nueva, de 6 caracteres o más, y pulsa Crear cuenta. Las marcas que ya tienes en cada dispositivo se juntan."
      : tipo === "pendiente"
        ? "Sin conexión con la nube. Tus cambios están guardados aquí y se enviarán solos."
        : cuando
          ? `Sincronizado a las ${cuando.toLocaleTimeString("es", { hour: "numeric", minute: "2-digit" })}. Cuenta: ${sesion.correo}`
          : "Sincronizando…";
}

// Lo que se dice cuando algo de la cuenta no sale bien
function errorDeCuenta(err) {
  const casos = [
    [/EMAIL_EXISTS/, "Ya hay una cuenta con ese correo. Pulsa Entrar."],
    [/WEAK_PASSWORD/, "La contraseña debe tener 6 caracteres o más"],
    [/INVALID_EMAIL|MISSING_EMAIL/, "Ese correo no está bien escrito"],
    [/ADMIN_ONLY|OPERATION_NOT_ALLOWED/, "Ahora mismo no se pueden crear cuentas nuevas"],
    [/TOO_MANY|QUOTA/, "Demasiados intentos. Espera unos minutos."],
    [/INVALID|NOT_FOUND|MISSING/, "El correo o la contraseña no son correctos"],
  ];
  return casos.find(([error]) => error.test(err.message))?.[1] || "No se pudo conectar. Comprueba la conexión.";
}

const BOTONES_CUENTA = ["btn-entrar", "btn-crear-cuenta", "btn-recuperar"];

// Hace algo con la cuenta sin que se pueda pulsar dos veces
async function conCuenta(aviso, accion) {
  if (BOTONES_CUENTA.some((id) => $(id).getAttribute("aria-disabled"))) return;
  // aria-disabled y no disabled, para que VoiceOver no pierda el botón
  BOTONES_CUENTA.forEach((id) => $(id).setAttribute("aria-disabled", "true"));
  avisar(aviso);
  try { await accion(); }
  catch (err) { avisar(errorDeCuenta(err)); }
  finally { BOTONES_CUENTA.forEach((id) => $(id).removeAttribute("aria-disabled")); }
}

function entrarEnCuenta(nueva) {
  const correo = $("sincro-correo").value.trim();
  const contrasena = $("sincro-contrasena").value;
  if (!correo || !contrasena) {
    avisar("Escribe el correo y la contraseña");
    $(correo ? "sincro-contrasena" : "sincro-correo").focus();
    return;
  }
  conCuenta(nueva ? "Creando la cuenta" : "Entrando", async () => {
    const bien = await Sincro.entrar(correo, contrasena, nueva);
    $("sincro-contrasena").value = "";
    $("sincro-dentro").hidden = false;
    $("titulo-sincro").focus();
    pintarSincro();
    avisar(!bien ? $("sincro-estado").textContent : nueva ? "Cuenta creada y sincronizada" : "Sincronizado");
  });
}

$("form-entrar").addEventListener("submit", (e) => { e.preventDefault(); entrarEnCuenta(false); });
$("btn-crear-cuenta").addEventListener("click", () => entrarEnCuenta(true));

$("btn-recuperar").addEventListener("click", () => {
  const correo = $("sincro-correo").value.trim();
  if (!correo) {
    avisar("Escribe primero tu correo");
    $("sincro-correo").focus();
    return;
  }
  conCuenta("Enviando", async () => {
    await Sincro.recuperar(correo);
    avisar("Si hay una cuenta con ese correo, recibirás un mensaje para elegir otra contraseña. Mira también en correo no deseado.");
  });
});

$("btn-sincronizar").addEventListener("click", async () => {
  avisar("Sincronizando");
  avisar(await Sincro.sincronizar() ? "Sincronizado" : $("sincro-estado").textContent);
});

$("btn-salir").addEventListener("click", () => {
  Sincro.salir();
  $("titulo-sincro").focus();
  pintarSincro();
  avisar("Has salido. Tus marcas siguen en este dispositivo.");
});

// ---------------------------------------------------------------------
// 8. ARRANQUE
// ---------------------------------------------------------------------
async function arrancar() {
  aplicarLetra();
  try {
    await usarVersion(versionId);
  } catch (err) {
    $("titulo-capitulo").textContent = "No se pudo cargar la Biblia. Comprueba la conexión y vuelve a abrir la app.";
    return;
  }
  vistaDesdeDireccion();
  pintarSincro();
  Sincro.iniciar({ recibir: recibirMarcas, estado: pintarSincro });
}
arrancar();
}
