// Arma dist/ copiando solo los archivos que el hosting necesita para ejecutar el sistema.
// No hay transpilación ni minificación: el core ya es HTML/CSS/JS plano.
const { rmSync, mkdirSync, cpSync, existsSync, readdirSync, writeFileSync } = require("node:fs");
const { join, extname, basename } = require("node:path");

const root = join(__dirname, "..");
const dist = join(root, "dist");

// Archivos y carpetas que sí deben llegar a producción.
const RUNTIME_ITEMS = ["index.html", "bd.css", "bd.js", "config.json", "assets", "lyrics", ".htaccess"];

// Únicos formatos de contenido admitidos (ver PROJECT.md).
const SUPPORTED_EXTENSIONS = new Set(["txt", "rtf"]);

// Convierte "04_zapatos-rotos" en "Zapatos Rotos" (nombre amigable para la UI).
const toFriendlyTitle = (nameWithoutExtension) =>
  nameWithoutExtension
    .replace(/^\d+[_-]?/, "")
    .split(/[_-]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");

// Lee lyrics/ y arma el catálogo ordenado por prefijo numérico del nombre de archivo.
const buildLyricsManifest = () => {
  const lyricsDir = join(root, "lyrics");
  const entries = readdirSync(lyricsDir, { withFileTypes: true });

  const tracks = entries
    .filter((entry) => entry.isFile() && !entry.name.startsWith("."))
    .map((entry) => {
      const extension = extname(entry.name).slice(1).toLowerCase();
      const nameWithoutExtension = basename(entry.name, extname(entry.name));
      const prefixMatch = nameWithoutExtension.match(/^(\d+)[_-]?/);

      return {
        file: entry.name,
        extension,
        order: prefixMatch ? Number.parseInt(prefixMatch[1], 10) : Number.POSITIVE_INFINITY,
        id: nameWithoutExtension.replace(/^\d+[_-]?/, "").toLowerCase(),
        title: toFriendlyTitle(nameWithoutExtension),
      };
    })
    .filter((track) => SUPPORTED_EXTENSIONS.has(track.extension))
    .sort((a, b) => a.order - b.order || a.file.localeCompare(b.file));

  return tracks.map(({ file, extension, id, title }) => ({ file, extension, id, title }));
};

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist);

for (const item of RUNTIME_ITEMS) {
  const source = join(root, item);

  if (!existsSync(source)) {
    console.warn(`Aviso: no existe ${item}, se omite.`);
    continue;
  }

  cpSync(source, join(dist, item), { recursive: true });
}

const manifest = buildLyricsManifest();
writeFileSync(join(dist, "lyrics", "manifest.json"), JSON.stringify(manifest, null, 2));

console.log(`dist/ generado con: ${RUNTIME_ITEMS.join(", ")}`);
console.log(`lyrics/manifest.json: ${manifest.length} tema(s) — ${manifest.map((t) => t.file).join(", ")}`);
