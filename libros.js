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

// Convierte lo que escribe o dicta la persona en un pasaje.
// Entiende cosas como:
//   "Juan 3:16", "jn 3 16", "1 Co 13", "primera de corintios 13 4",
//   "Salmo 23", "Génesis capítulo 1 versículo 3"
// Devuelve { libro, capitulo, versiculo } o null si no lo entiende.
function interpretarPasaje(texto) {
  let t = " " + normalizar(texto) + " ";
  // Ordinales dichos con palabras -> números
  t = t
    .replace(/\s(primera|primero|1ra|1ro|1a|1o|i)\s+(de\s+)?/g, " 1")
    .replace(/\s(segunda|segundo|2da|2do|2a|2o|ii)\s+(de\s+)?/g, " 2")
    .replace(/\s(tercera|tercero|3ra|3ro|3a|3o|iii)\s+(de\s+)?/g, " 3")
    .replace(/\b(capitulos?|cap|versiculos?|vers|vs|v|del)\b\.?/g, " ")
    // Rangos: "16-18", "16 al 18", "16 hasta 18" -> "16 h 18"
    .replace(/(\d)\s*(?:-|–|—|\bal\b|\bhasta\b|\ba\b)\s*(?=\d)/g, "$1 h ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

  // "1corintios 13 4" -> nombre del libro + números
  const m = t.match(/^([123]?\s?[a-z][a-z ]*?)\s*(\d+)?(?:\s+(\d+))?(?:\s+h\s+(\d+))?$/);
  if (!m) return null;
  const clave = m[1].replace(/\s/g, "");
  const libro = buscarLibro(clave);
  if (!libro) return null;
  return {
    libro: libro.num,
    capitulo: m[2] ? parseInt(m[2], 10) : 1,
    versiculo: m[3] ? parseInt(m[3], 10) : null,
    hasta: m[3] && m[4] ? parseInt(m[4], 10) : null,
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
