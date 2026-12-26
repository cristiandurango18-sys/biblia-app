# Biblia accesible

Lector de la Biblia pensado para usarse con **VoiceOver** en iPhone y Mac.

- Ir a cualquier pasaje escribiendo o dictando ("Juan 3:16", "primera de Corintios 13", "San Juan tres dieciséis").
- Versículo del día, con un botón para leer su capítulo entero.
- Subrayados, notas y etiquetas por versículo.
- Sección "Mis marcas" con filtros.

## Archivos

| Archivo | Qué hace |
|---|---|
| `index.html` | La estructura de la página |
| `estilos.css` | El aspecto |
| `libros.js` | Los 66 libros y cómo se entienden los pasajes escritos |
| `versiculo-dia.js` | La lista de pasajes del versículo del día |
| `app.js` | Todo lo que la app hace |
| `modulos.js` | Añadir versiones desde módulos de e-Sword (.bbli, .bblx) |
| `sincro.js` | Sincronizar las marcas entre dispositivos, con Firebase |
| `firebase/reglas.json` | Quién puede leer y escribir en la base de datos de Firebase |
| `lib/` | [sql.js](https://github.com/sql-js/sql.js) 1.13.0 (licencia MIT), para leer los módulos |
| `datos/rv1909.json` | Texto de la Reina-Valera 1909 (dominio público) |

## Derechos de autor

Este repositorio solo contiene textos de dominio público. Las versiones con
derechos de autor (RVR1960, NTV, LBLA, NBV…) no se suben nunca aquí: se
cargan desde un archivo en el propio dispositivo (Ajustes → Añadir versión
desde un archivo) y se guardan solo ahí, en IndexedDB.

Texto de la RV1909 obtenido de [scrollmapper/bible_databases](https://github.com/scrollmapper/bible_databases).
En esa copia, 12 capítulos dejaban versículos vacíos al final porque su texto
estaba en el versículo o el capítulo de al lado (Jonás 1:17 aparecía como 2:1).
Aquí están repartidos con la numeración habitual, sin cambiar ninguna palabra.
