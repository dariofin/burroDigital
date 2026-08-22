# Burro Digital — guía de desarrollo

Ver [PROJECT.md](./PROJECT.md) para el objetivo y arquitectura, y [AGENT_INSTRUCTIONS.md](./AGENT_INSTRUCTIONS.md) para el flujo de trabajo del agente.

## Versionado

Repo: github.com/dariofin/burroDigital. Versión actual: **1.0.0** (primera versión en producción, campo `version` de `package.json`).

Convención: cada vez que se sube una versión nueva a producción con un cliente, se sube `version` en `package.json` (semver) y se crea un tag de git `vX.Y.Z` sobre ese commit (`git tag -a vX.Y.Z -m "..."` + `git push origin vX.Y.Z`). Hasta nuevo aviso, se sigue trabajando sobre 1.0.0.

## Estructura

| Carpeta/archivo                                    | Rol                                                 | ¿Va a `dist/`? |
| -------------------------------------------------- | --------------------------------------------------- | -------------- |
| `index.html`, `bd.css`, `bd.js`                    | Core (lógica y estructura común)                    | Sí             |
| `.htaccess`                                        | Cabeceras de seguridad (CSP, ver "Seguridad" abajo) | Sí             |
| `config.json`                                      | Configuración del conjunto (no la edita el cliente) | Sí             |
| `assets/logo.jpg`                                  | Branding, reemplazable por FTP                      | Sí             |
| `lyrics/`                                          | Repertorio (`.txt`/`.rtf`)                          | Sí             |
| `scripts/build.js`, `package.json`                 | Herramienta de build                                | No             |
| `maqueta/`                                         | Referencias visuales de diseño                      | No             |
| `PROJECT.md`, `AGENT_INSTRUCTIONS.md`, `README.md` | Documentación                                       | No             |

## Desarrollo local

```bash
npm run build
npx serve dist       # o: python3 -m http.server 8080 (parado dentro de dist/)
```

No usar `file://` directo: la app usa `fetch` para cargar `config.json`, el listado de `lyrics/` y las letras.

## Repertorio (`lyrics/`)

- Formatos admitidos: `.txt` y `.rtf`. Cualquier otra extensión, o archivos ocultos, se ignoran.
- El prefijo numérico del nombre de archivo controla el orden: `01_presentacion.rtf`, `02_opuestos.rtf`, etc.
- El nombre visible se deriva automáticamente del nombre de archivo (sin el prefijo, guiones/guiones bajos → espacios).
- **Descubrimiento en dos niveles** (`bd.js`, `loadManifest()`):
  1. Al cargar la página, intenta leer `lyrics/` en vivo vía el listado de directorio del servidor (funciona en hosting Apache/cPanel con autoindex, que es el caso de este proyecto). Si el cliente sube/borra un archivo por FTP, alcanza con recargar la página.
  2. Si el hosting no expone ese listado, usa como respaldo `lyrics/manifest.json`, generado por `npm run build` con la misma lógica de orden/título.

## Producción

```bash
npm run build
```

Genera `dist/` con únicamente lo listado arriba como "Sí", incluyendo `lyrics/manifest.json`. Esa carpeta es la que se sube al hosting; se regenera en cada build y no se versiona.

## Estado pendiente

El diagnóstico completo (bugs, deuda técnica, funcionalidades faltantes) se resuelve de forma incremental:

- [x] `config.json` conectado (título de página y encabezado dinámicos).
- [x] Descubrimiento automático de `lyrics/` vía manifest generado en build.
- [x] Soporte `.html` removido (nunca estuvo en el objetivo del proyecto).
- [x] Prefijo BEM unificado a `bd` (antes `tvc-murga`/`tvc-theme-light`).
- [x] Velocidad de teleprompter constante en px/s (antes duración fija de 180s por tema) + botón de velocidad X1/X2/X3.
- [x] PRO1/PRO2 reales (ciclo NORMAL→PRO1→PRO2, oculta los últimos X caracteres de las líneas correspondientes).
- [ ] Botón de pantalla completa en la interfaz (la lógica en JS ya existe).

No hay una bitácora separada: este estado se actualiza a medida que se cierran pasos.

## Seguridad

`.htaccess` define una Content-Security-Policy estricta (`default-src 'self'`), porque el sitio no carga nada de terceros (sin CDN, sin fuentes externas, sin analytics). Verificado en navegador real: no genera violaciones de CSP y el teleprompter (que mueve `transform` vía JS) funciona igual. Si en el futuro se agrega algún recurso externo, hay que sumar su origen a la política en `.htaccess`.
