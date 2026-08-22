# Manual de uso — Burro Digital

## `config.json`

Archivo de configuración de la instalación. No lo edita el cliente final, pero cambia entre instalaciones (cada conjunto tiene el suyo).

```json
{
  "conjunto": "La Francesa",
  "tituloPagina": "BURRO DIGITAL"
}
```

| Campo          | Para qué sirve                                                                                                                                     |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `conjunto`     | Nombre del conjunto. Se usa para armar el `<h1>` ("BURRO DIGITAL {conjunto}"), el `aria-label` de la app, el `alt` del logo y la meta descripción. |
| `tituloPagina` | Texto que aparece en la pestaña del navegador (`document.title`).                                                                                  |

Para instalarlo en otro conjunto: **solo hay que editar estos dos valores** (y reemplazar `assets/logo.jpg`). No hace falta tocar `index.html` ni `bd.js`.

## Cómo ejecutar el build

```bash
npm run build
```

Qué hace: genera (o regenera) la carpeta `dist/` con únicamente lo necesario para producción (`index.html`, `bd.css`, `bd.js`, `config.json`, `assets/`, `lyrics/` + `manifest.json`, `.htaccess`). Esa carpeta `dist/` es la que se sube al hosting por FTP.

Hay que correrlo de nuevo cada vez que:

- se agrega, quita o renombra un archivo en `lyrics/` (por si el hosting no soporta listado en vivo de directorio, ver [README.md](./README.md)),
- se cambia `config.json`,
- se reemplaza el logo.
- se va a subir una versión a producción

## Build por cliente (multi-conjunto)

`dist/` se ramifica solo: `npm run build` lee `config.json` → `conjunto` y genera `dist/<Conjunto>/` (ej. `dist/LaFrancesa/`, `dist/LaZafada/`). Pero `config.json`, `assets/logo.jpg` y `lyrics/` en la raíz son **un solo activo a la vez** — hay que "cambiar de cliente" antes de buildear otro.

Backups de config por cliente en `_DEV/<Cliente>/config.json`. Comando para buildear cada uno:

```bash
# La Francesa (ya activo hoy)
cp _DEV/LaFrancesa/config.json config.json && npm run build

# La Zafada (cuando su logo/letras estén listos en _DEV/LaZafada/)
cp _DEV/LaZafada/config.json config.json
cp _DEV/LaZafada/img/logo.jpg assets/logo.jpg
cp _DEV/LaZafada/txt/*.rtf lyrics/   # o .txt — con prefijo numérico, ej. 01_tema.rtf
npm run build
```

Cada build genera su propia carpeta dentro de `dist/`; no se pisan entre sí.
