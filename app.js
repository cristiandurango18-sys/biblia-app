// =====================================================================
// app.js — Lo que hace funcionar la app.
//
// Partes:
//   1. Guardar y leer datos (posición, marcas, tamaño de letra)
//   2. Cargar el texto de la Biblia
//   3. Mostrar un capítulo
//   4. Ir a un pasaje
//   5. La ventana de un versículo (subrayado, nota, etiquetas)
//   6. La vista "Mis marcas"
//   7. Arranque
// =====================================================================
{
const $ = (id) => document.getElementById(id);

// ---------------------------------------------------------------------
// 1. GUARDAR Y LEER DATOS
// De momento todo se guarda en el propio dispositivo (localStorage).
// En la fase 4 cambiaremos solo esta parte para sincronizar iPhone y Mac.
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
const guardarMarcas = () => almacen.guardar("marcas", marcas);
const claveVersiculo = (l, c, v) => `${l}.${c}.${v}`;

const COLORES = ["amarillo", "verde", "azul", "rosa"];

let biblia = null;                 // el texto, cuando termine de cargar
let pos = almacen.leer("posicion", { libro: 43, capitulo: 1 });
let letra = almacen.leer("letra", 19);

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
  const resp = await fetch("datos/rv1909.json");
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
  return JSON.parse(texto);
}

// ---------------------------------------------------------------------
// 3. MOSTRAR UN CAPÍTULO
// ---------------------------------------------------------------------
function rellenarSelectores() {
  $("sel-libro").innerHTML = LIBROS.map(
    (l) => `<option value="${l.num}">${l.nombre}</option>`
  ).join("");
}

function rellenarCapitulos() {
  const total = biblia.libros[pos.libro - 1].length;
  const opciones = [];
  for (let c = 1; c <= total; c++) {
    opciones.push(`<option value="${c}">${c} de ${total}</option>`);
  }
  $("sel-capitulo").innerHTML = opciones.join("");
}

// Escapar texto para meterlo en HTML sin riesgos
const esc = (s) => String(s).replace(/[&<>"']/g, (ch) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));

// Lo que VoiceOver dice después del versículo si tiene marcas
function describirMarca(m) {
  if (!m) return "";
  const partes = [];
  if (m.color) partes.push(`Subrayado en ${m.color}`);
  if (m.nota) partes.push("Tiene nota");
  if (m.etiquetas?.length) partes.push(`Etiquetas: ${m.etiquetas.join(", ")}`);
  return partes.length ? partes.join(". ") + "." : "";
}

function htmlVersiculo(v, texto) {
  const m = marcas[claveVersiculo(pos.libro, pos.capitulo, v)];
  const desc = describirMarca(m);
  const visibles = [];
  if (m?.nota) visibles.push("nota");
  if (m?.etiquetas?.length) visibles.push(m.etiquetas.join(", "));
  return `<li class="${m?.color ? "c-" + m.color : ""}">
    <button type="button" data-v="${v}" aria-haspopup="dialog" id="v-${v}">
      <span class="num">${v}</span>
      <span class="txt">${esc(texto)}</span>${
        visibles.length ? `<span class="marca-nota" aria-hidden="true">· ${esc(visibles.join(" · "))}</span>` : ""
      }${desc ? `<span class="solo-lector"> ${esc(desc)}</span>` : ""}
    </button>
  </li>`;
}

function mostrarCapitulo({ enfocar = true, versiculo = null } = {}) {
  const versos = biblia.libros[pos.libro - 1][pos.capitulo - 1];
  const h2 = $("titulo-capitulo");
  h2.textContent = `${nombreLibro(pos.libro)} ${pos.capitulo}`;
  // VoiceOver leerá "Primera de Corintios, capítulo 13" en vez de "1 Corintios 13"
  h2.setAttribute("aria-label", referenciaHablada(pos.libro, pos.capitulo));
  $("versiculos").innerHTML = versos.map((t, i) => htmlVersiculo(i + 1, t)).join("");

  $("sel-libro").value = pos.libro;
  rellenarCapitulos();
  $("sel-capitulo").value = pos.capitulo;
  $("btn-anterior").disabled = pos.libro === 1 && pos.capitulo === 1;
  $("btn-siguiente").disabled =
    pos.libro === 66 && pos.capitulo === biblia.libros[65].length;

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
  mostrarVista("leer", false);
  mostrarCapitulo({ versiculo });
}

function pasarCapitulo(paso) {
  let { libro, capitulo } = pos;
  capitulo += paso;
  if (capitulo < 1) {
    if (libro === 1) return;
    libro--;
    capitulo = biblia.libros[libro - 1].length;
  } else if (capitulo > biblia.libros[libro - 1].length) {
    if (libro === 66) return;
    libro++;
    capitulo = 1;
  }
  irA(libro, capitulo);
}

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
});

$("sel-libro").addEventListener("change", (e) => irA(+e.target.value, 1));
$("sel-capitulo").addEventListener("change", (e) => irA(pos.libro, +e.target.value));
$("btn-anterior").addEventListener("click", () => pasarCapitulo(-1));
$("btn-siguiente").addEventListener("click", () => pasarCapitulo(1));

// Tamaño de letra
function aplicarLetra() {
  document.documentElement.style.setProperty("--letra", letra + "px");
  almacen.guardar("letra", letra);
}
$("btn-menos").addEventListener("click", () => {
  letra = Math.max(15, letra - 2); aplicarLetra(); avisar(`Letra a ${letra} puntos`);
});
$("btn-mas").addEventListener("click", () => {
  letra = Math.min(34, letra + 2); aplicarLetra(); avisar(`Letra a ${letra} puntos`);
});

// ---------------------------------------------------------------------
// 5. LA VENTANA DE UN VERSÍCULO
// ---------------------------------------------------------------------
const dialogo = $("dialogo");
let abierto = null;        // { libro, capitulo, versiculo }
let borrador = null;       // copia de la marca mientras se edita
let botonOrigen = null;    // para devolver el foco al cerrar

$("versiculos").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-v]");
  if (b) abrirVersiculo(pos.libro, pos.capitulo, +b.dataset.v, b);
});

function todasLasEtiquetas() {
  const cuenta = {};
  for (const m of Object.values(marcas)) {
    for (const t of m.etiquetas || []) cuenta[t] = (cuenta[t] || 0) + 1;
  }
  return Object.keys(cuenta).sort((a, b) => a.localeCompare(b, "es"));
}

function abrirVersiculo(libro, capitulo, versiculo, origen) {
  abierto = { libro, capitulo, versiculo };
  botonOrigen = origen;
  const m = marcas[claveVersiculo(libro, capitulo, versiculo)] || {};
  borrador = { color: m.color || "", nota: m.nota || "", etiquetas: [...(m.etiquetas || [])] };

  $("dlg-titulo").textContent = referencia(libro, capitulo, versiculo);
  $("dlg-titulo").setAttribute("aria-label", referenciaHablada(libro, capitulo, versiculo));
  $("dlg-texto").textContent = biblia.libros[libro - 1][capitulo - 1][versiculo - 1];

  $("dlg-colores").innerHTML = ["", ...COLORES].map((c) => `
    <label><input type="radio" name="color" value="${c}" ${borrador.color === c ? "checked" : ""}>
    ${c ? `<span class="muestra" style="background:var(--${c})" aria-hidden="true"></span>` : ""}
    ${c ? c[0].toUpperCase() + c.slice(1) : "Sin subrayar"}</label>`).join("");

  $("dlg-nota").value = borrador.nota;
  $("dlg-nueva").value = "";
  pintarEtiquetas();
  // iPhones con iOS anterior al 15.4 no tienen showModal: usamos show()
  if (dialogo.showModal) dialogo.showModal(); else dialogo.setAttribute("open", "");
  $("dlg-titulo").focus();
}

function pintarEtiquetas() {
  $("dlg-etiquetas").innerHTML = borrador.etiquetas.length
    ? borrador.etiquetas.map((t) =>
        `<li><button type="button" data-quitar="${esc(t)}" aria-label="Quitar etiqueta ${esc(t)}">${esc(t)} ✕</button></li>`).join("")
    : `<li class="ayuda">Sin etiquetas.</li>`;
  const sugeridas = todasLasEtiquetas().filter((t) => !borrador.etiquetas.includes(t));
  $("dlg-sugeridas-caja").hidden = !sugeridas.length;
  $("dlg-sugeridas").innerHTML = sugeridas.map((t) =>
    `<li><button type="button" data-poner="${esc(t)}" aria-label="Añadir etiqueta ${esc(t)}">+ ${esc(t)}</button></li>`).join("");
}

function anadirEtiqueta(t) {
  t = t.trim().toLowerCase();
  if (!t) return;
  if (!borrador.etiquetas.includes(t)) borrador.etiquetas.push(t);
  pintarEtiquetas();
  avisar(`Etiqueta ${t} añadida`);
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
  borrador.etiquetas = borrador.etiquetas.filter((x) => x !== t);
  pintarEtiquetas();
  avisar(`Etiqueta ${t} quitada`);
  $("dlg-nueva").focus();
});
$("dlg-sugeridas").addEventListener("click", (e) => {
  const t = e.target.closest("[data-poner]")?.dataset.poner;
  if (!t) return;
  anadirEtiqueta(t);
  $("dlg-nueva").focus();
});

$("dlg-guardar").addEventListener("click", () => {
  const { libro, capitulo, versiculo } = abierto;
  const clave = claveVersiculo(libro, capitulo, versiculo);
  const color = dialogo.querySelector("input[name=color]:checked")?.value || "";
  const nota = $("dlg-nota").value.trim();
  const etiquetas = borrador.etiquetas;
  if (!color && !nota && !etiquetas.length) delete marcas[clave];
  else marcas[clave] = { color, nota, etiquetas, fecha: Date.now() };
  guardarMarcas();
  cerrarVersiculo();
  // Volvemos a pintar el capítulo para que se vea (y se oiga) el cambio
  if (pos.libro === libro && pos.capitulo === capitulo) {
    mostrarCapitulo({ enfocar: false });
    $("v-" + versiculo)?.focus();
  }
  if (!$("vista-marcas").hidden) pintarMarcas();
  avisar("Cambios guardados");
});

$("dlg-copiar").addEventListener("click", async () => {
  const { libro, capitulo, versiculo } = abierto;
  const texto = `${biblia.libros[libro - 1][capitulo - 1][versiculo - 1]} (${referencia(libro, capitulo, versiculo)}, RV1909)`;
  try {
    await navigator.clipboard.writeText(texto);
    avisar("Versículo copiado");
  } catch {
    avisar("No se pudo copiar");
  }
});

// Que pulsar Intro dentro de la ventana no la cierre sin guardar
$("form-versiculo").addEventListener("submit", (e) => e.preventDefault());
$("dlg-cancelar").addEventListener("click", cerrarVersiculo);
dialogo.addEventListener("close", () => {
  if (botonOrigen && document.contains(botonOrigen)) botonOrigen.focus();
});

function cerrarVersiculo() {
  if (dialogo.close) dialogo.close();
  else { dialogo.removeAttribute("open"); botonOrigen?.focus(); }
}

// ---------------------------------------------------------------------
// 6. LA VISTA "MIS MARCAS"
// ---------------------------------------------------------------------
function mostrarVista(cual, enfocar = true) {
  const leer = cual === "leer";
  $("vista-leer").hidden = !leer;
  $("vista-marcas").hidden = leer;
  $("btn-leer").toggleAttribute("aria-current", leer);
  $("btn-marcas").toggleAttribute("aria-current", !leer);
  if (leer) $("btn-leer").setAttribute("aria-current", "page");
  else $("btn-marcas").setAttribute("aria-current", "page");
  if (!leer) {
    rellenarFiltro();
    pintarMarcas();
    if (enfocar) $("titulo-marcas").focus();
  } else if (enfocar && biblia) {
    $("titulo-capitulo").focus();
  }
}
$("btn-leer").addEventListener("click", () => mostrarVista("leer"));
$("btn-marcas").addEventListener("click", () => mostrarVista("marcas"));

function rellenarFiltro() {
  const sel = $("sel-filtro");
  const actual = sel.value || "todo";
  const opciones = [
    ["todo", "Todo"],
    ["notas", "Notas"],
    ["subrayados", "Subrayados"],
    ...todasLasEtiquetas().map((t) => ["etq:" + t, "Etiqueta: " + t]),
  ];
  sel.innerHTML = opciones.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join("");
  sel.value = opciones.some(([v]) => v === actual) ? actual : "todo";
}
$("sel-filtro").addEventListener("change", pintarMarcas);

function pintarMarcas() {
  const filtro = $("sel-filtro").value || "todo";
  // Ordenadas en el orden de la Biblia
  const lista = Object.entries(marcas)
    .map(([clave, m]) => {
      const [l, c, v] = clave.split(".").map(Number);
      return { l, c, v, m };
    })
    .filter(({ m }) =>
      filtro === "todo" ||
      (filtro === "notas" && m.nota) ||
      (filtro === "subrayados" && m.color) ||
      (filtro.startsWith("etq:") && m.etiquetas?.includes(filtro.slice(4))))
    .sort((a, b) => a.l - b.l || a.c - b.c || a.v - b.v);

  $("resumen-marcas").textContent = lista.length
    ? `${lista.length} ${lista.length === 1 ? "versículo" : "versículos"}.`
    : "Todavía no hay nada aquí. En el modo Leer, toca un versículo para subrayarlo, escribir una nota o ponerle etiquetas.";

  $("lista-marcas").innerHTML = lista.map(({ l, c, v, m }) => {
    const texto = biblia ? biblia.libros[l - 1][c - 1][v - 1] : "";
    const extracto = texto.length > 140 ? texto.slice(0, 140) + "…" : texto;
    const detalles = [];
    if (m.nota) detalles.push("Nota: " + m.nota);
    if (m.color) detalles.push("Subrayado en " + m.color);
    if (m.etiquetas?.length) detalles.push("Etiquetas: " + m.etiquetas.join(", "));
    return `<li><button type="button" data-ir="${l}.${c}.${v}">
      <span class="ref" aria-label="${esc(referenciaHablada(l, c, v))}">${esc(referencia(l, c, v))}</span>
      <span class="extracto">${esc(extracto)}</span>
      <span class="detalle">${esc(detalles.join(". "))}</span>
    </button></li>`;
  }).join("");
}

$("lista-marcas").addEventListener("click", (e) => {
  const d = e.target.closest("[data-ir]")?.dataset.ir;
  if (!d) return;
  const [l, c, v] = d.split(".").map(Number);
  irA(l, c, v);
});

// Exportar la lista completa si se copia la página como texto
addEventListener("claude:export", (e) => {
  e.detail?.setRows?.("#lista-marcas", Object.entries(marcas).map(([k, m]) => {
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
// 7. ARRANQUE
// ---------------------------------------------------------------------
async function arrancar() {
  aplicarLetra();
  rellenarSelectores();
  try {
    biblia = await cargarBiblia();
  } catch (err) {
    $("titulo-capitulo").textContent = "No se pudo cargar la Biblia. Comprueba la conexión y vuelve a abrir la app.";
    return;
  }
  $("version").textContent = biblia.nombre;
  if (!biblia.libros[pos.libro - 1]?.[pos.capitulo - 1]) pos = { libro: 43, capitulo: 1 };
  mostrarCapitulo({ enfocar: false });
  avisar(`Listo. ${referenciaHablada(pos.libro, pos.capitulo)}.`);
}
arrancar();
}
