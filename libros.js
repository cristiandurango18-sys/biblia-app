// =====================================================================
// libros.js — La lista de los 66 libros de la Biblia.
//
// Cada libro tiene:
//   nombre:  cómo se escribe en pantalla
//   hablado: cómo queremos que lo lea VoiceOver ("Primera de Corintios"
//            suena mucho mejor que "uno Corintios")
//   abrev:   abreviaturas que se pueden escribir al buscar un pasaje
// =====================================================================

const LIBROS = [
  ["Génesis", "", "gn gen"],
  ["Éxodo", "", "ex exo"],
  ["Levítico", "", "lv lev"],
  ["Números", "", "nm num"],
  ["Deuteronomio", "", "dt deut"],
  ["Josué", "", "jos"],
  ["Jueces", "", "jue jc"],
  ["Rut", "", "rt"],
  ["1 Samuel", "Primera de Samuel", "1s 1sa 1sam"],
  ["2 Samuel", "Segunda de Samuel", "2s 2sa 2sam"],
  ["1 Reyes", "Primera de Reyes", "1r 1re 1rey"],
  ["2 Reyes", "Segunda de Reyes", "2r 2re 2rey"],
  ["1 Crónicas", "Primera de Crónicas", "1cr 1cro"],
  ["2 Crónicas", "Segunda de Crónicas", "2cr 2cro"],
  ["Esdras", "", "esd"],
  ["Nehemías", "", "ne neh"],
  ["Ester", "", "est"],
  ["Job", "", "jb"],
  ["Salmos", "", "sal sl salmo"],
  ["Proverbios", "", "pr prov"],
  ["Eclesiastés", "", "ec ecl"],
  ["Cantares", "", "cnt cant cantar cantardeloscantares"],
  ["Isaías", "", "is isa"],
  ["Jeremías", "", "jer"],
  ["Lamentaciones", "", "lm lam"],
  ["Ezequiel", "", "ez eze"],
  ["Daniel", "", "dn dan"],
  ["Oseas", "", "os"],
  ["Joel", "", "jl"],
  ["Amós", "", "am"],
  ["Abdías", "", "abd"],
  ["Jonás", "", "jon"],
  ["Miqueas", "", "mi miq"],
  ["Nahúm", "", "nah"],
  ["Habacuc", "", "hab"],
  ["Sofonías", "", "sof"],
  ["Hageo", "", "hag"],
  ["Zacarías", "", "zac"],
  ["Malaquías", "", "mal"],
  ["Mateo", "", "mt mat"],
  ["Marcos", "", "mr mc mar"],
  ["Lucas", "", "lc luc"],
  ["Juan", "", "jn"],
  ["Hechos", "", "hch hech hechosdelosapostoles"],
  ["Romanos", "", "ro rom"],
  ["1 Corintios", "Primera de Corintios", "1co 1cor"],
  ["2 Corintios", "Segunda de Corintios", "2co 2cor"],
  ["Gálatas", "", "ga gal"],
  ["Efesios", "", "ef efe"],
  ["Filipenses", "", "fil flp"],
  ["Colosenses", "", "col"],
  ["1 Tesalonicenses", "Primera de Tesalonicenses", "1ts 1tes"],
  ["2 Tesalonicenses", "Segunda de Tesalonicenses", "2ts 2tes"],
  ["1 Timoteo", "Primera de Timoteo", "1ti 1tim"],
  ["2 Timoteo", "Segunda de Timoteo", "2ti 2tim"],
  ["Tito", "", "tit"],
  ["Filemón", "", "flm"],
  ["Hebreos", "", "he heb"],
  ["Santiago", "", "stg sant"],
  ["1 Pedro", "Primera de Pedro", "1p 1pe 1ped"],
  ["2 Pedro", "Segunda de Pedro", "2p 2pe 2ped"],
  ["1 Juan", "Primera de Juan", "1jn"],
  ["2 Juan", "Segunda de Juan", "2jn"],
  ["3 Juan", "Tercera de Juan", "3jn"],
  ["Judas", "", "jud"],
  ["Apocalipsis", "", "ap apoc"],
].map(([nombre, hablado, abrev], i) => ({
  num: i + 1,
  nombre,
  hablado: hablado || nombre,
  abrev: abrev.split(" "),
}));

// Quita tildes, mayúsculas y espacios: "1 Corintios" -> "1corintios".
// Así da igual cómo lo escriba o lo dicte la persona.
function normalizar(texto) {
  return texto
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ñ/g, "n");
}

// Números dichos con palabras, porque al dictar no siempre salen en cifras
const NUMEROS = Object.fromEntries([
  "cero",
  "uno primero primera", "dos segundo segunda", "tres tercero tercera",
  "cuatro cuarto", "cinco quinto", "seis sexto", "siete septimo",
  "ocho octavo", "nueve noveno", "diez decimo",
  "once", "doce", "trece", "catorce", "quince", "dieciseis", "diecisiete",
  "dieciocho", "diecinueve", "veinte", "veintiuno", "veintidos",
  "veintitres", "veinticuatro", "veinticinco", "veintiseis",
  "veintisiete", "veintiocho", "veintinueve",
].flatMap((palabras, n) => palabras.split(" ").map((p) => [p, n])));
["treinta", "cuarenta", "cincuenta", "sesenta", "setenta", "ochenta", "noventa", "cien"]
  .forEach((p, i) => { NUMEROS[p] = 30 + i * 10; });
NUMEROS.ciento = 100;

const esCifra = (p) => /^\d+$/.test(p || "");

// ["juan", "treinta", "y", "uno"] -> ["juan", "31"]
// Solo se juntan los números que se dicen juntos: "treinta y uno" es 31 y
// "ciento cinco" es 105, pero "tres dieciséis" son dos números, 3 y 16.
function palabrasACifras(palabras) {
  const res = [];
  for (let i = 0; i < palabras.length; i++) {
    if (!Object.hasOwn(NUMEROS, palabras[i])) { res.push(palabras[i]); continue; }
    let n = NUMEROS[palabras[i]];
    if (palabras[i] === "ciento" && NUMEROS[palabras[i + 1]] < 100) n += NUMEROS[palabras[++i]];
    const unidad = NUMEROS[palabras[i + 2]];
    if (n % 100 >= 10 && n % 10 === 0 && palabras[i + 1] === "y" && unidad >= 1 && unidad <= 9) {
      n += unidad;
      i += 2;
    }
    res.push(String(n));
  }
  return res;
}

// Palabras que acompañan al nombre del libro sin formar parte de él:
// "Evangelio según San Juan", "primera carta a los Corintios"
const RELLENO = new Set(("san santo libro carta epistola evangelio segun apostol pablo " +
  "de del la el los las a").split(" "));
const RELLENO_NUMEROS = new Set("capitulo capitulos cap versiculo versiculos vers vs v del de el".split(" "));

// Convierte lo que escribe o dicta la persona en un pasaje.
// Entiende cosas como:
//   "Juan 3:16", "jn 3 16", "1 Co 13", "primera de corintios 13 4",
//   "Salmo 23", "Génesis capítulo 1 versículo 3", "San Juan 3:16",
//   "1 de Corintios 13", "Juan tres dieciséis"
// Devuelve { libro, capitulo, versiculo, hasta } o null si no lo entiende.
function interpretarPasaje(texto) {
  let palabras = normalizar(texto)
    // "1ª", "1ra", "I" al principio -> "1"
    .replace(/^\s*(1ra|1ro|1era|1er|1a|1o|i)\b/, "1 ")
    .replace(/^\s*(2da|2do|2a|2o|ii)\b/, "2 ")
    .replace(/^\s*(3ra|3ro|3era|3er|3a|3o|iii)\b/, "3 ")
    .replace(/(\d)\s*[-–—]\s*(?=\d)/g, "$1 hasta ")
    .match(/\d+|[a-z]+/g) || [];
  palabras = palabrasACifras(palabras);

  // El número del libro: "1 Corintios", "primera carta a los Corintios"
  let numero = "";
  const primera = palabras.findIndex((p) => !RELLENO.has(p));
  if (/^[123]$/.test(palabras[primera])) {
    numero = palabras[primera];
    palabras = palabras.slice(primera + 1);
  }

  // El nombre llega hasta la primera cifra; lo demás es capítulo y versículos
  const corte = palabras.findIndex(esCifra);
  const nombre = (corte < 0 ? palabras : palabras.slice(0, corte))
    .filter((p) => !/^(capitulos?|cap|versiculos?|vers|vs|v)$/.test(p));
  const resto = (corte < 0 ? [] : palabras.slice(corte))
    .filter((p) => !RELLENO_NUMEROS.has(p))
    .map((p) => (/^(al|a|hasta)$/.test(p) ? "h" : p))
    .join(" ");
  const m = resto.match(/^(?:(\d+)(?: (\d+))?(?: h (\d+))?)?$/);
  if (!nombre.length || !m) return null;

  // Primero el nombre tal cual ("Hechos de los Apóstoles") y luego sin relleno
  const sinRelleno = nombre.filter((p) => !RELLENO.has(p));
  const libro = buscarLibro(numero + nombre.join("")) ||
    (sinRelleno.length ? buscarLibro(numero + sinRelleno.join("")) : null);
  if (!libro) return null;
  return {
    libro: libro.num,
    capitulo: m[1] ? parseInt(m[1], 10) : 1,
    versiculo: m[2] ? parseInt(m[2], 10) : null,
    hasta: m[2] && m[3] ? parseInt(m[3], 10) : null,
  };
}

function buscarLibro(clave) {
  const sinEspacios = (s) => normalizar(s).replace(/\s/g, "");
  // 1) Coincidencia exacta con el nombre o una abreviatura
  for (const l of LIBROS) {
    if (sinEspacios(l.nombre) === clave || l.abrev.includes(clave)) return l;
  }
  // 2) El nombre empieza por lo escrito: "gene" -> Génesis
  for (const l of LIBROS) {
    if (sinEspacios(l.nombre).startsWith(clave)) return l;
  }
  return null;
}
