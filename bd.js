const lyrics = document.getElementById("lyrics");
const title = document.querySelector(".bd__title");
const logoImage = document.querySelector(".bd__logo");
const nowPlayingTitle = document.getElementById("nowPlayingTitle");
const menuToggleButton = document.getElementById("menuToggleButton");
const menuBackdrop = document.getElementById("menuBackdrop");
const sidebarNav = document.getElementById("sidebarNav");
const playButton = document.getElementById("playButton");
const stopButton = document.getElementById("stopButton");
const rewindButton = document.getElementById("rewindButton");
const fullscreenToggleButton = document.getElementById("fullscreenToggleButton");
const proToggleButton = document.getElementById("proToggleButton");
const proButtonLabel = document.getElementById("proButtonLabel");
const speedToggleButton = document.getElementById("speedToggleButton");
const speedButtonLabel = document.getElementById("speedButtonLabel");
const themeToggleButton = document.getElementById("themeToggleButton");
const playToggleIconPath = document.getElementById("playToggleIconPath");
const tracklistNav = document.getElementById("tracklistNav");
const stage = document.querySelector(".bd");

// Se completa en renderTrackButtons() una vez que el manifest generado en build está disponible.
let trackButtons = [];

let animationFrameId = null;
let playbackStartedAt = null;
let playbackElapsedMs = 0;
let playbackProgress = 0;
let playbackDurationMs = 1;
let currentTrackId = null;
let trackLoadToken = 0;
let trackIsLoading = false;
let pendingPlayAfterLoad = false;
let lyricsTouchY = null;
let lyricsTouchLastTime = 0;
let lyricsTouchVelocity = 0;
let lyricsMomentumFrameId = null;

// Índice de SPEED_MULTIPLIERS; el botón de velocidad lo hace avanzar de forma cíclica.
let speedMultiplierIndex = 0;

// Índice de PRO_MODES; el botón de vista lo hace avanzar de forma cíclica (NORMAL→PRO1→PRO2).
let proModeIndex = 0;

const MANUAL_SCROLL_STEP = 140;
const THEME_STORAGE_KEY = "bd-theme";
const PLAY_STATE_IDLE = "idle";
const PLAY_STATE_PLAYING = "playing";
const PLAY_ICON_PATH = "M8 6L19 12L8 18V6Z";
const PAUSE_ICON_PATH = "M7 6H10V18H7V6ZM14 6H17V18H14V6Z";
const CONFIG_URL = "./config.json";
const LYRICS_DIR_URL = "./lyrics/";
const MANIFEST_URL = "./lyrics/manifest.json";
const SUPPORTED_LYRICS_EXTENSIONS = new Set(["txt", "rtf"]);

/* Velocidad de referencia a X1: el teleprompter avanza a esta velocidad constante (no en un tiempo fijo), así la duración real se adapta a cuánto texto tenga cada tema. */
// AJUSTAR VELOCIDAD BASE: subir este número = scroll más rápido a X1 (píxeles por segundo);
// bajarlo = más lento. X2/X3 son múltiplos directos de este valor (ver SPEED_MULTIPLIERS).

// velocidad Xn =BASE_SCROLL_SPEED_PX_PER_SECOND×n

const BASE_SCROLL_SPEED_PX_PER_SECOND = 20;
const SPEED_MULTIPLIERS = [1, 2, 3];

// NORMAL / PRO1 (oculta líneas impares de cada párrafo) / PRO2 (oculta todas las líneas).
const PRO_MODES = ["normal", "pro1", "pro2"];
const PRO_MODE_LABELS = { normal: "NORMAL", pro1: "PRO1", pro2: "PRO2" };
// AJUSTAR CANTIDAD DE CARACTERES OCULTOS EN MODO PRO: cuántos caracteres del final de cada línea
// se vuelven invisibles en PRO1/PRO2. Constante interna, no configurable por el usuario (ver PROJECT.md).
const PRO_HIDDEN_CHAR_COUNT = 10;

// Catálogo de temas: se llena en initApp() leyendo lyrics/ en vivo (o su manifest de build como respaldo).
let TRACKS = [];

let playState = PLAY_STATE_IDLE;

const escapeHtml = (value) => value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");

const parseLine = (line) =>
  line
    .trim()
    .replace(/\s+/g, " ")
    .replace(/^\s+|\s+$/g, "");

const isMusicInfoLine = (line) => {
  const normalized = parseLine(line);

  return /^(\[\[INFO\]\]|\(|𝄞|♪)/.test(normalized);
};

const formatLyricLineHtml = (line) => {
  const normalized = parseLine(line);

  if (!normalized) {
    return "";
  }

  if (isMusicInfoLine(normalized)) {
    return `<span class="bd__lyric-line bd__lyric-line--info" data-line-kind="info">${escapeHtml(normalized.replace(/^\[\[INFO\]\]\s*/, ""))}</span>`;
  }

  return `<span class="bd__lyric-line bd__lyric-line--text" data-line-kind="text">${escapeHtml(normalized)}</span>`;
};

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

const getLyricsContentElement = () => lyrics.querySelector(".bd__lyrics-content");

const getTravelDistance = () => {
  const content = getLyricsContentElement();

  if (!content) {
    return 0;
  }

  return Math.max(content.scrollHeight - lyrics.clientHeight, 0);
};

const getActiveSpeedMultiplier = () => SPEED_MULTIPLIERS[speedMultiplierIndex];

// Cuánto falta recorrer, a la velocidad activa, expresado como duración total en ms.
// Recalcularla (en vez de fijarla por tema) es lo que hace que la velocidad percibida
// sea constante sin importar cuánto texto tenga la letra.
const computePlaybackDurationMs = () => {
  const travelDistance = getTravelDistance();

  if (travelDistance <= 0) {
    return 1;
  }

  const speedPxPerSecond = BASE_SCROLL_SPEED_PX_PER_SECOND * getActiveSpeedMultiplier();
  return (travelDistance / speedPxPerSecond) * 1000;
};

// Envuelve un cambio que puede alterar la velocidad o el alto del contenido (cambiar la
// velocidad, el modo PRO, o redimensionar la ventana): congela el scroll, aplica el cambio,
// recalcula la duración sin perder la posición actual, y retoma la reproducción si estaba activa.
const withFrozenPlayback = (mutate) => {
  const wasPlaying = animationFrameId !== null;

  if (wasPlaying) {
    stopScroll();
  }

  mutate();
  playbackDurationMs = computePlaybackDurationMs();
  syncElapsedWithProgress();
  applyPlaybackPosition();

  if (wasPlaying) {
    startScroll();
  }
};

const applyPlaybackPosition = () => {
  const content = getLyricsContentElement();

  if (!content) {
    return;
  }

  const travelDistance = getTravelDistance();
  const offset = travelDistance * playbackProgress;
  content.style.transform = `translateY(${-offset}px)`;
};

const setLyricsTransition = (value) => {
  const content = getLyricsContentElement();

  if (!content) {
    return;
  }

  content.style.transition = value;
};

const syncElapsedWithProgress = () => {
  playbackElapsedMs = playbackProgress * playbackDurationMs;
};

const setPlaybackProgress = (nextProgress) => {
  playbackProgress = clamp(nextProgress, 0, 1);
  syncElapsedWithProgress();
  applyPlaybackPosition();
};

const nudgePlaybackByPixels = (deltaPixels) => {
  const travelDistance = getTravelDistance();

  if (travelDistance <= 0) {
    setPlaybackProgress(0);
    return;
  }

  const currentOffset = playbackProgress * travelDistance;
  const nextOffset = clamp(currentOffset + deltaPixels, 0, travelDistance);
  setPlaybackProgress(nextOffset / travelDistance);
};

const stopLyricsMomentum = () => {
  if (lyricsMomentumFrameId !== null) {
    cancelAnimationFrame(lyricsMomentumFrameId);
    lyricsMomentumFrameId = null;
  }
};

const startLyricsMomentum = () => {
  if (Math.abs(lyricsTouchVelocity) < 0.012) {
    lyricsTouchVelocity = 0;
    return;
  }

  stopLyricsMomentum();

  let velocity = lyricsTouchVelocity * 12;
  let lastTimestamp = performance.now();

  const stepMomentum = (timestamp) => {
    const deltaMs = Math.max(timestamp - lastTimestamp, 1);
    lastTimestamp = timestamp;

    nudgePlaybackByPixels(velocity * deltaMs);
    velocity *= 0.87;

    if (Math.abs(velocity) < 0.018) {
      lyricsMomentumFrameId = null;
      lyricsTouchVelocity = 0;
      return;
    }

    lyricsMomentumFrameId = requestAnimationFrame(stepMomentum);
  };

  lyricsMomentumFrameId = requestAnimationFrame(stepMomentum);
};

const handleLyricsTouchStart = (event) => {
  if (event.touches.length !== 1) {
    lyricsTouchY = null;
    return;
  }

  if (animationFrameId !== null) {
    stopPlayback();
  }

  stopLyricsMomentum();
  setLyricsTransition("");
  lyricsTouchY = event.touches[0].clientY;
  lyricsTouchLastTime = performance.now();
  lyricsTouchVelocity = 0;
};

const handleLyricsTouchMove = (event) => {
  if (lyricsTouchY === null || event.touches.length !== 1) {
    return;
  }

  event.preventDefault();

  const nextTouchY = event.touches[0].clientY;
  const deltaY = lyricsTouchY - nextTouchY;
  const now = performance.now();
  const deltaMs = Math.max(now - lyricsTouchLastTime, 1);
  const instantVelocity = deltaY / deltaMs;

  lyricsTouchY = nextTouchY;
  lyricsTouchLastTime = now;
  lyricsTouchVelocity = lyricsTouchVelocity === 0 ? instantVelocity : lyricsTouchVelocity * 0.35 + instantVelocity * 0.65;
  nudgePlaybackByPixels(deltaY);
};

const handleLyricsTouchEnd = () => {
  lyricsTouchY = null;
  startLyricsMomentum();
};

const resetLyricsToTop = () => {
  setPlaybackProgress(0);
};

const setPlayState = (state) => {
  playState = state;

  if (!playButton) {
    return;
  }

  playButton.dataset.state = state;
  playButton.setAttribute("aria-label", state === PLAY_STATE_PLAYING ? "Pausar" : "Reproducir");
  playToggleIconPath?.setAttribute("d", state === PLAY_STATE_PLAYING ? PAUSE_ICON_PATH : PLAY_ICON_PATH);

  const label = playButton.querySelector(".bd__button-label");
  if (!label) {
    return;
  }

  label.textContent = state === PLAY_STATE_PLAYING ? "PAUSE" : "PLAY";
};

const closeMobileMenu = () => {
  stage?.classList.remove("bd--menu-open");
  menuToggleButton?.setAttribute("aria-expanded", "false");
};

const openMobileMenu = () => {
  stage?.classList.add("bd--menu-open");
  menuToggleButton?.setAttribute("aria-expanded", "true");
};

const toggleMobileMenu = () => {
  if (stage?.classList.contains("bd--menu-open")) {
    closeMobileMenu();
  } else {
    openMobileMenu();
  }
};

const setTrackButtonsState = (trackId) => {
  trackButtons.forEach((button) => {
    const isCurrent = button.dataset.track === trackId;
    button.setAttribute("aria-pressed", String(isCurrent));
  });
};

// Si config.json falta o está mal formado, la app sigue funcionando con estos valores.
const DEFAULT_CONFIG = { conjunto: "", tituloPagina: document.title };

const loadConfig = async () => {
  try {
    const response = await fetch(CONFIG_URL, { cache: "no-store" });

    if (!response.ok) {
      return DEFAULT_CONFIG;
    }

    return { ...DEFAULT_CONFIG, ...(await response.json()) };
  } catch {
    return DEFAULT_CONFIG;
  }
};

// El manifest se resuelve en dos pasos, de mayor a menor prioridad:
// 1) Listado en vivo de lyrics/ (funciona si el hosting expone autoindex, ej. Apache/cPanel):
//    agregar/quitar un archivo por FTP se refleja al recargar la página, sin build.
// 2) lyrics/manifest.json generado por scripts/build.js, para hostings sin autoindex.

// Igual que toFriendlyTitle() en scripts/build.js: "04_zapatos-rotos" -> "Zapatos Rotos".
const toFriendlyTitle = (nameWithoutExtension) =>
  nameWithoutExtension
    .replace(/^\d+[_-]?/, "")
    .split(/[_-]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");

// Convierte un nombre de archivo suelto en una entrada de track, o null si el formato no se admite.
const buildTrackFromFilename = (filename) => {
  const dotIndex = filename.lastIndexOf(".");

  if (dotIndex <= 0) {
    return null;
  }

  const extension = filename.slice(dotIndex + 1).toLowerCase();

  if (!SUPPORTED_LYRICS_EXTENSIONS.has(extension)) {
    return null;
  }

  const nameWithoutExtension = filename.slice(0, dotIndex);
  const prefixMatch = nameWithoutExtension.match(/^(\d+)[_-]?/);

  return {
    file: filename,
    extension,
    order: prefixMatch ? Number.parseInt(prefixMatch[1], 10) : Number.POSITIVE_INFINITY,
    id: nameWithoutExtension.replace(/^\d+[_-]?/, "").toLowerCase(),
    title: toFriendlyTitle(nameWithoutExtension),
  };
};

// Extrae nombres de archivo de una página de índice autogenerada (Apache mod_autoindex y similares).
const extractFilenamesFromDirectoryListing = (html) => {
  const filenames = new Set();

  for (const match of html.matchAll(/<a[^>]+href="([^"?]+)"/gi)) {
    const href = decodeURIComponent(match[1]);

    if (href === "" || href.includes("/") || href.startsWith(".")) {
      continue; // ignora enlaces a "..", subcarpetas, ocultos y columnas de orden ("?C=N;O=D")
    }

    filenames.add(href);
  }

  return Array.from(filenames);
};

const loadManifestFromDirectoryListing = async () => {
  try {
    const response = await fetch(LYRICS_DIR_URL, { cache: "no-store" });

    if (!response.ok) {
      return [];
    }

    const html = await response.text();
    const filenames = extractFilenamesFromDirectoryListing(html);

    return filenames
      .map(buildTrackFromFilename)
      .filter(Boolean)
      .sort((a, b) => a.order - b.order || a.file.localeCompare(b.file));
  } catch {
    return [];
  }
};

const loadManifestFromBuiltFile = async () => {
  try {
    const response = await fetch(MANIFEST_URL, { cache: "no-store" });

    if (!response.ok) {
      return [];
    }

    const manifest = await response.json();
    return Array.isArray(manifest) ? manifest : [];
  } catch {
    return [];
  }
};

const loadManifest = async () => {
  const liveTracks = await loadManifestFromDirectoryListing();
  return liveTracks.length > 0 ? liveTracks : loadManifestFromBuiltFile();
};

// Aplica la configuración del conjunto a todo lo que en el HTML queda como placeholder neutro
// (título de pestaña, encabezado, aria-labels, alt del logo y meta descripción).
const applyConfig = (config) => {
  document.title = config.tituloPagina || document.title;

  if (!config.conjunto) {
    return;
  }

  const heading = `BURRO DIGITAL ${config.conjunto}`.toUpperCase();

  if (title) {
    title.textContent = heading;
  }

  stage?.setAttribute("aria-label", `Rockola karaoke ${config.conjunto}`);
  logoImage?.setAttribute("alt", `Logotipo de ${config.conjunto}`);
  document.querySelector('meta[name="description"]')?.setAttribute("content", `Rockola karaoke de ${config.conjunto} con letras y controles de reproducción.`);
};

// Construye los botones del menú lateral a partir del manifest y conecta sus clicks.
const renderTrackButtons = (tracks) => {
  if (!tracklistNav) {
    return;
  }

  tracklistNav.innerHTML = "";

  tracks.forEach((track, index) => {
    const button = document.createElement("button");
    button.className = "bd__track-button";
    button.type = "button";
    button.dataset.track = track.id;
    button.setAttribute("aria-pressed", "false");
    button.textContent = `${String(index + 1).padStart(2, "0")} ${track.title.toUpperCase()}`;
    button.addEventListener("click", () => {
      void loadTrack(track.id);
    });

    tracklistNav.append(button);
  });

  trackButtons = Array.from(tracklistNav.querySelectorAll(".bd__track-button"));
};

const getSavedTheme = () => {
  try {
    const value = window.localStorage.getItem(THEME_STORAGE_KEY);
    return value === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
};

const setTheme = (theme) => {
  const nextTheme = theme === "dark" ? "dark" : "light";
  const isLight = nextTheme === "light";

  document.body.classList.toggle("bd-theme-light", isLight);
  themeToggleButton?.setAttribute("aria-pressed", String(isLight));
  themeToggleButton?.setAttribute("aria-label", isLight ? "Cambiar a tema oscuro" : "Cambiar a tema claro");

  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
  } catch {
    // Si localStorage falla, se mantiene el tema solo en memoria.
  }
};

const textToParagraphHtml = (text) => {
  const normalized = text
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  if (!normalized) {
    return "<p>Sin contenido.</p>";
  }

  const paragraphs = normalized
    .split(/\n\s*\n/)
    .map((chunk) =>
      chunk
        .split("\n")
        .map((line) => formatLyricLineHtml(line))
        .filter(Boolean)
        .join("<br />"),
    )
    .filter(Boolean)
    .map((chunk) => `<p>${chunk}</p>`);

  if (paragraphs.length === 0) {
    return "<p>Sin contenido.</p>";
  }

  return paragraphs.join("\n");
};

const parseRtfToHtml = (rtfContent) => {
  const decodedHex = rtfContent.replace(/\\'([0-9a-fA-F]{2})/g, (_, hex) => String.fromCharCode(Number.parseInt(hex, 16)));

  const decodedUnicode = decodedHex.replace(/\\u(-?\d+)\??/g, (_, value) => {
    const code = Number.parseInt(value, 10);

    if (!Number.isFinite(code)) {
      return "";
    }

    const normalized = code < 0 ? 65536 + code : code;
    return String.fromCharCode(normalized);
  });

  const plain = decodedUnicode
    .replace(/\\pard\b/gi, "")
    .replace(/\\par\b/gi, "\n")
    .replace(/\\line/gi, "\n")
    .replace(/\\tab/gi, "\t")
    .replace(/\\info\b/gi, "[[INFO]]")
    .replace(/\\[a-z]+-?\d*\s?/gi, "")
    .replace(/[{}]/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return textToParagraphHtml(plain);
};

// .txt y .rtf son los únicos formatos de contenido admitidos (ver PROJECT.md).
const parseLyricsContent = (extension, rawContent) => {
  if (extension === "rtf") {
    return parseRtfToHtml(rawContent);
  }

  return textToParagraphHtml(rawContent);
};

// El nombre y la extensión reales vienen del manifest: no hay que adivinar el archivo.
const fetchLyricsTrack = async (track) => {
  try {
    const response = await fetch(`./lyrics/${track.file}`, { cache: "no-store" });

    if (!response.ok) {
      return null;
    }

    const rawContent = await response.text();
    const html = parseLyricsContent(track.extension, rawContent);

    return html.trim() !== "" ? html : null;
  } catch {
    return null;
  }
};

// Oculta los últimos PRO_HIDDEN_CHAR_COUNT caracteres de una línea (no los elimina: quedan en el
// DOM con opacity:0, así conservan su espacio). Si la línea es más corta que eso, se deja intacta.
const buildProLine = (line) => {
  const normalizedLine = parseLine(line);

  if (!normalizedLine) {
    return "";
  }

  if (normalizedLine.length <= PRO_HIDDEN_CHAR_COUNT) {
    return `<span class="bd__pro-final">${escapeHtml(normalizedLine)}</span>`;
  }

  const splitIndex = normalizedLine.length - PRO_HIDDEN_CHAR_COUNT;
  const visibleText = normalizedLine.slice(0, splitIndex);
  const hiddenText = normalizedLine.slice(splitIndex);

  return [`<span class="bd__pro-final">${escapeHtml(visibleText)}</span>`, `<span class="bd__pro-ghost" aria-hidden="true">${escapeHtml(hiddenText)}</span>`].join("");
};

// PRO1: solo las líneas impares de cada párrafo (sin contar las de info). PRO2: todas.
const buildProParagraph = (paragraph, mode) => {
  const sourceHtml = paragraph.dataset.originalHtml ?? paragraph.innerHTML;
  const sandbox = document.createElement("div");
  sandbox.innerHTML = sourceHtml;
  const lineElements = Array.from(sandbox.children).filter((child) => child.classList.contains("bd__lyric-line"));

  if (lineElements.length === 0) {
    return;
  }

  let textLineIndex = 0;
  const html = lineElements
    .map((lineElement) => {
      if (lineElement.dataset.lineKind === "info") {
        return lineElement.outerHTML;
      }

      const isOddLine = textLineIndex % 2 === 1;
      textLineIndex += 1;

      const shouldHide = mode === "pro2" || (mode === "pro1" && isOddLine);

      if (!shouldHide) {
        return lineElement.outerHTML;
      }

      return buildProLine(parseLine(lineElement.textContent ?? ""));
    })
    .join("<br />");

  paragraph.innerHTML = html;
};

const bindControlActivation = (element, handler) => {
  if (!element) {
    return;
  }

  element.addEventListener("click", () => {
    handler();
  });
};

const restoreParagraph = (paragraph) => {
  if (paragraph.dataset.originalHtml) {
    paragraph.innerHTML = paragraph.dataset.originalHtml;
  }
};

const getActiveProMode = () => PRO_MODES[proModeIndex];

const updateProButtonLabel = () => {
  const label = PRO_MODE_LABELS[getActiveProMode()];

  if (proButtonLabel) {
    proButtonLabel.textContent = label;
  }

  proToggleButton?.setAttribute("aria-label", `Modo de vista: ${label}. Tocar para cambiar.`);
};

const reapplyProMode = () => {
  const mode = getActiveProMode();

  stage?.classList.toggle("bd--pro", mode !== "normal");
  proToggleButton?.classList.toggle("bd__pro-button--pro1", mode === "pro1");
  proToggleButton?.classList.toggle("bd__pro-button--pro2", mode === "pro2");

  lyrics.querySelectorAll("p").forEach((paragraph) => {
    if (!paragraph.dataset.originalHtml) {
      paragraph.dataset.originalHtml = paragraph.innerHTML;
    }

    if (mode === "normal") {
      restoreParagraph(paragraph);
    } else {
      buildProParagraph(paragraph, mode);
    }
  });

  updateProButtonLabel();
};

// Cicla NORMAL → PRO1 → PRO2 → NORMAL sin perder la posición de scroll (ver withFrozenPlayback).
const cycleProMode = () => {
  withFrozenPlayback(() => {
    proModeIndex = (proModeIndex + 1) % PRO_MODES.length;
    reapplyProMode();
  });
};

const updateSpeedButtonLabel = () => {
  const multiplier = getActiveSpeedMultiplier();

  if (speedButtonLabel) {
    speedButtonLabel.textContent = `${multiplier}x`;
  }

  speedToggleButton?.setAttribute("aria-label", `Velocidad del teleprompter: ${multiplier}x. Tocar para cambiar.`);
};

// Cambia de velocidad sin perder la posición actual: si estaba reproduciendo, la retoma.
const cycleSpeed = () => {
  withFrozenPlayback(() => {
    speedMultiplierIndex = (speedMultiplierIndex + 1) % SPEED_MULTIPLIERS.length;
    updateSpeedButtonLabel();
  });
};

const requestFullscreen = async () => {
  if (!document.fullscreenElement && stage?.requestFullscreen) {
    try {
      await stage.requestFullscreen();
    } catch {
      // Ignora fallos por permisos de navegador.
    }
  }
};

const exitFullscreen = async () => {
  if (document.fullscreenElement && document.exitFullscreen) {
    try {
      await document.exitFullscreen();
    } catch {
      // Ignora fallos y mantiene el estado actual.
    }
  }
};

const syncFullscreenToggleState = () => {
  fullscreenToggleButton?.setAttribute("aria-pressed", String(Boolean(document.fullscreenElement)));
};

const toggleFullscreen = async () => {
  if (document.fullscreenElement) {
    await exitFullscreen();
  } else {
    await requestFullscreen();
  }

  syncFullscreenToggleState();
};

const stopScroll = () => {
  stopLyricsMomentum();
  setLyricsTransition("");

  if (playbackStartedAt !== null) {
    playbackElapsedMs = clamp(performance.now() - playbackStartedAt, 0, playbackDurationMs);
    playbackProgress = playbackDurationMs > 0 ? playbackElapsedMs / playbackDurationMs : 0;
  }

  if (animationFrameId !== null) {
    cancelAnimationFrame(animationFrameId);
    animationFrameId = null;
  }

  playbackStartedAt = null;
};

const stopPlayback = () => {
  stopScroll();
  setPlayState(PLAY_STATE_IDLE);
};

const rewindPlayback = () => {
  stopPlayback();
  setLyricsTransition("transform 220ms ease");
  resetLyricsToTop();
  window.setTimeout(() => {
    setLyricsTransition("");
  }, 240);
};

const isAtEnd = () => playbackProgress >= 0.999;

const startScroll = () => {
  stopLyricsMomentum();

  if (trackIsLoading) {
    pendingPlayAfterLoad = true;
    return;
  }

  if (isAtEnd()) {
    resetLyricsToTop();
  }

  if (animationFrameId !== null) {
    return;
  }

  setPlayState(PLAY_STATE_PLAYING);
  animationFrameId = requestAnimationFrame(step);
};

const togglePlayPause = () => {
  if (animationFrameId !== null) {
    stopPlayback();
    return;
  }

  startScroll();
};

const loadTrack = async (trackId) => {
  const track = TRACKS.find((item) => item.id === trackId);
  const currentLoadToken = ++trackLoadToken;

  if (!track) {
    return;
  }

  trackIsLoading = true;
  pendingPlayAfterLoad = false;
  stopPlayback();

  const nextLyricsHtml = await fetchLyricsTrack(track);

  if (currentLoadToken !== trackLoadToken) {
    return;
  }

  if (!nextLyricsHtml) {
    lyrics.innerHTML = '<div class="bd__lyrics-content"><p>No se pudo leer el archivo de este tema.</p><p>Admite: .rtf, .txt</p></div>';
  } else {
    lyrics.innerHTML = `<div class="bd__lyrics-content">${nextLyricsHtml}</div>`;
  }

  currentTrackId = track.id;
  if (nowPlayingTitle) {
    nowPlayingTitle.textContent = track.title;
  }
  setTrackButtonsState(currentTrackId);
  reapplyProMode();
  playbackDurationMs = computePlaybackDurationMs();
  resetLyricsToTop();
  trackIsLoading = false;
  closeMobileMenu();

  if (pendingPlayAfterLoad) {
    pendingPlayAfterLoad = false;
    startScroll();
  }
};

const step = (timestamp) => {
  if (playbackStartedAt === null) {
    playbackStartedAt = timestamp - playbackElapsedMs;
  }

  playbackElapsedMs = clamp(timestamp - playbackStartedAt, 0, playbackDurationMs);
  playbackProgress = playbackDurationMs > 0 ? playbackElapsedMs / playbackDurationMs : 0;
  applyPlaybackPosition();

  const reachedEnd = playbackProgress >= 1;

  if (reachedEnd) {
    stopPlayback();
    setPlaybackProgress(1);
    return;
  }

  animationFrameId = requestAnimationFrame(step);
};

bindControlActivation(playButton, togglePlayPause);
bindControlActivation(stopButton, stopPlayback);
bindControlActivation(rewindButton, rewindPlayback);
bindControlActivation(fullscreenToggleButton, toggleFullscreen);
bindControlActivation(proToggleButton, cycleProMode);
bindControlActivation(speedToggleButton, cycleSpeed);
bindControlActivation(menuToggleButton, toggleMobileMenu);
bindControlActivation(menuBackdrop, closeMobileMenu);
bindControlActivation(themeToggleButton, () => {
  setTheme(document.body.classList.contains("bd-theme-light") ? "dark" : "light");
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    closeMobileMenu();
  }

  if (event.key === "MediaPlayPause") {
    event.preventDefault();
    togglePlayPause();
    return;
  }

  if (event.key === "MediaPlay") {
    event.preventDefault();
    if (animationFrameId === null) {
      startScroll();
    }

    return;
  }

  if (event.key === "MediaPause") {
    event.preventDefault();
    if (animationFrameId !== null) {
      stopPlayback();
    }

    return;
  }

  if (event.key === "Home") {
    event.preventDefault();
    rewindPlayback();
    return;
  }

  if (event.key === "ArrowDown") {
    event.preventDefault();
    nudgePlaybackByPixels(MANUAL_SCROLL_STEP);
    return;
  }

  if (event.key === "ArrowUp") {
    event.preventDefault();
    nudgePlaybackByPixels(-MANUAL_SCROLL_STEP);
    return;
  }

  if (event.key === "ArrowRight") {
    event.preventDefault();
    nudgePlaybackByPixels(MANUAL_SCROLL_STEP * 2);
    return;
  }

  if (event.key === "ArrowLeft") {
    event.preventDefault();
    nudgePlaybackByPixels(-MANUAL_SCROLL_STEP * 2);
  }
});

lyrics.addEventListener(
  "wheel",
  (event) => {
    event.preventDefault();
    nudgePlaybackByPixels(event.deltaY);
  },
  { passive: false },
);

lyrics.addEventListener("touchstart", handleLyricsTouchStart, { passive: true });
lyrics.addEventListener("touchmove", handleLyricsTouchMove, { passive: false });
lyrics.addEventListener("touchend", handleLyricsTouchEnd);
lyrics.addEventListener("touchcancel", handleLyricsTouchEnd);

// Si cambia el alto visible (rotar pantalla, entrar/salir de pantalla completa), recalcular la
// duración para que la velocidad en px/s se mantenga constante, sin perder la posición actual.
const handleViewportChange = () => withFrozenPlayback(() => {});

window.addEventListener("resize", handleViewportChange);
document.addEventListener("fullscreenchange", syncFullscreenToggleState);

// Arranque: primero config + manifest (en paralelo), recién ahí se puede pintar y cargar un tema.
const initApp = async () => {
  setTheme(getSavedTheme());
  setPlayState(PLAY_STATE_IDLE);
  syncFullscreenToggleState();
  updateSpeedButtonLabel();
  updateProButtonLabel();

  const [config, tracks] = await Promise.all([loadConfig(), loadManifest()]);

  applyConfig(config);
  renderTrackButtons(tracks);
  TRACKS = tracks;

  if (TRACKS.length === 0) {
    lyrics.innerHTML = '<div class="bd__lyrics-content"><p>No hay temas en lyrics/. Ejecutar "npm run build" y volver a cargar.</p></div>';
    return;
  }

  currentTrackId = TRACKS[0].id;
  setTrackButtonsState(currentTrackId);
  void loadTrack(currentTrackId);
};

void initApp();
