/* PIXELVERSE — PIXEL PUZZLES (puzzles)
   Real Bezier jigsaw engine (12–500 pieces), 12-category catalog UI, custom image crop/compress,
   save/resume in localStorage, ascending stopwatch, and reusable interactive board for Online Co-op/Race. */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) {
    root.PV_PUZZLES = api;
    root.PV_GAMES = root.PV_GAMES || {};
    root.PV_GAMES.puzzles = api.mountSolo;
  }
})(typeof window !== 'undefined' ? window : globalThis, function (win) {
  'use strict';

  const PIECE_COUNTS = [12, 24, 48, 100, 200, 300, 500];
  const GRID_MAP = {
    12: { cols: 4, rows: 3 },
    24: { cols: 6, rows: 4 },
    48: { cols: 8, rows: 6 },
    100: { cols: 10, rows: 10 },
    200: { cols: 20, rows: 10 },
    300: { cols: 20, rows: 15 },
    500: { cols: 25, rows: 20 }
  };

  const SAVE_KEY = 'pixelverse_puzzles_save_v1';
  const RECORDS_KEY = 'pixelverse_puzzles_records_v1';
  const MAX_UPLOAD_BYTES = 12 * 1024 * 1024;
  const MAX_CUSTOM_DATAURL_LEN = 380000;
  const ACCEPTED_MIME = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
  const BOARD_W = 900;
  const BOARD_H = 600;

  function clamp(v, a, b) {
    return v < a ? a : (v > b ? b : v);
  }

  function mulberry32(seed) {
    let a = (seed >>> 0) || 1;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function gridForCount(n) {
    const num = PIECE_COUNTS.includes(Number(n)) ? Number(n) : 24;
    return GRID_MAP[num] || { cols: 6, rows: 4 };
  }

  function formatElapsed(ms) {
    const totalSec = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    const pad = v => String(v).padStart(2, '0');
    return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
  }

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  /* Deterministic jigsaw layout: straight outer edges (0), exact complementary interior tabs (+1 / -1) */
  function generatePuzzleSpec(pieceCount, seed, boardW, boardH) {
    const { cols, rows } = gridForCount(pieceCount);
    const bw = boardW || BOARD_W;
    const bh = boardH || BOARD_H;
    const pw = bw / cols;
    const ph = bh / rows;
    const rng = mulberry32(seed || 1337);

    // Horizontal edges between (r, c) and (r+1, c)
    const hEdges = Array.from({ length: rows - 1 }, () =>
      Array.from({ length: cols }, () => (rng() > 0.5 ? 1 : -1))
    );
    // Vertical edges between (r, c) and (r, c+1)
    const vEdges = Array.from({ length: rows }, () =>
      Array.from({ length: cols - 1 }, () => (rng() > 0.5 ? 1 : -1))
    );

    const pieces = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const top = r === 0 ? 0 : -hEdges[r - 1][c];
        const bottom = r === rows - 1 ? 0 : hEdges[r][c];
        const left = c === 0 ? 0 : -vEdges[r][c - 1];
        const right = c === cols - 1 ? 0 : vEdges[r][c];
        pieces.push({
          id: r * cols + c,
          row: r,
          col: c,
          top,
          right,
          bottom,
          left,
          isEdge: r === 0 || c === 0 || r === rows - 1 || c === cols - 1,
          targetX: c * pw,
          targetY: r * ph
        });
      }
    }

    return {
      pieceCount: cols * rows,
      cols,
      rows,
      boardW: bw,
      boardH: bh,
      pw,
      ph,
      pad: Math.max(pw, ph) * 0.28,
      pieces
    };
  }

  /* Smooth symmetric Bezier jigsaw tab along segment (x1,y1) -> (x2,y2).
     sign = 0 (straight), +1 (outward left of travel vector), -1 (inward) */
  function traceJigsawEdge(ctx, x1, y1, x2, y2, sign) {
    if (!sign) {
      ctx.lineTo(x2, y2);
      return;
    }
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    // Outward normal pointing to left of clockwise path (which is outside the piece!)
    const nx = uy * sign;
    const ny = -ux * sign;

    const pt = (t, h) => [x1 + dx * t + nx * (len * h), y1 + dy * t + ny * (len * h)];
    const [s1x, s1y] = pt(0.36, 0);
    const [c1x, c1y] = pt(0.41, 0.01);
    const [c2x, c2y] = pt(0.33, 0.14);
    const [n1x, n1y] = pt(0.38, 0.21);
    const [c3x, c3y] = pt(0.43, 0.28);
    const [c4x, c4y] = pt(0.57, 0.28);
    const [n2x, n2y] = pt(0.62, 0.21);
    const [c5x, c5y] = pt(0.67, 0.14);
    const [c6x, c6y] = pt(0.59, 0.01);
    const [s2x, s2y] = pt(0.64, 0);

    ctx.lineTo(s1x, s1y);
    ctx.bezierCurveTo(c1x, c1y, c2x, c2y, n1x, n1y);
    ctx.bezierCurveTo(c3x, c3y, c4x, c4y, n2x, n2y);
    ctx.bezierCurveTo(c5x, c5y, c6x, c6y, s2x, s2y);
    ctx.lineTo(x2, y2);
  }

  function tracePiecePath(ctx, ox, oy, pw, ph, piece) {
    ctx.beginPath();
    ctx.moveTo(ox, oy);
    traceJigsawEdge(ctx, ox, oy, ox + pw, oy, piece.top);
    traceJigsawEdge(ctx, ox + pw, oy, ox + pw, oy + ph, piece.right);
    traceJigsawEdge(ctx, ox + pw, oy + ph, ox, oy + ph, piece.bottom);
    traceJigsawEdge(ctx, ox, oy + ph, ox, oy, piece.left);
    ctx.closePath();
  }

  /* Save/Load helpers (safe in Node & private browsing) */
  function readJsonStorage(key, fallback) {
    try {
      const raw = win && win.localStorage && win.localStorage.getItem(key);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function writeJsonStorage(key, val) {
    try {
      if (!win || !win.localStorage) return false;
      win.localStorage.setItem(key, JSON.stringify(val));
      return true;
    } catch (_) {
      return false;
    }
  }

  function loadRecords() { return readJsonStorage(RECORDS_KEY, {}); }
  function saveRecord(key, elapsedMs, pieceCount) {
    const recs = loadRecords();
    const prev = recs[key];
    if (!prev || elapsedMs < prev.bestMs) {
      recs[key] = { bestMs: Math.round(elapsedMs), pieceCount, at: Date.now() };
      writeJsonStorage(RECORDS_KEY, recs);
      return { isNew: true, bestMs: Math.round(elapsedMs) };
    }
    return { isNew: false, bestMs: prev.bestMs };
  }

  function loadSavedGame() { return readJsonStorage(SAVE_KEY, null); }
  function saveCurrentGame(data) { return writeJsonStorage(SAVE_KEY, data); }
  function clearSavedGame() {
    try { if (win && win.localStorage) win.localStorage.removeItem(SAVE_KEY); } catch (_) {}
  }

  function isMobileDevice() {
    if (!win) return false;
    const coarse = typeof win.matchMedia === 'function' && win.matchMedia('(pointer: coarse)').matches;
    const narrow = typeof win.innerWidth === 'number' && win.innerWidth > 0 && win.innerWidth <= 820;
    return !!(coarse || narrow);
  }

  /* Load & compress a user image (JPG/JPEG/PNG/WebP) with optional crop offset & zoom */
  function loadImageFromFile(file) {
    return new Promise((resolve, reject) => {
      if (!file) return reject(new Error('No se seleccionó ningún archivo.'));
      const mime = String(file.type || '').toLowerCase();
      const extOk = /\.(jpe?g|png|webp)$/i.test(String(file.name || ''));
      if (!ACCEPTED_MIME.has(mime) && !extOk) {
        return reject(new Error('Formato no válido. Usa JPG, JPEG, PNG o WebP.'));
      }
      if (file.size > MAX_UPLOAD_BYTES) {
        return reject(new Error('La imagen supera el límite de 12 MB.'));
      }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('No se pudo leer la imagen.'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('El archivo no es una imagen válida.'));
        img.onload = () => resolve(img);
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function compressCroppedImage(img, opts) {
    const o = opts || {};
    const targetRatio = 3 / 2;
    const zoom = clamp(Number(o.zoom) || 1, 1, 3);
    const panX = clamp(Number(o.panX) || 0, -1, 1);
    const panY = clamp(Number(o.panY) || 0, -1, 1);
    const maxW = o.maxW || 960;
    const maxLen = o.maxLen || MAX_CUSTOM_DATAURL_LEN;

    const iw = img.naturalWidth || img.width;
    const ih = img.naturalHeight || img.height;
    let baseW = iw, baseH = ih;
    if (iw / ih > targetRatio) {
      baseW = ih * targetRatio;
    } else {
      baseH = iw / targetRatio;
    }
    const sw = baseW / zoom;
    const sh = baseH / zoom;
    const maxOffX = Math.max(0, (iw - sw) * 0.5);
    const maxOffY = Math.max(0, (ih - sh) * 0.5);
    const sx = clamp((iw - sw) * 0.5 + panX * maxOffX, 0, Math.max(0, iw - sw));
    const sy = clamp((ih - sh) * 0.5 + panY * maxOffY, 0, Math.max(0, ih - sh));

    const sizes = [maxW, Math.round(maxW * 0.8), 640, 520];
    const qualities = [0.84, 0.72, 0.6, 0.48];
    const mimes = ['image/webp', 'image/jpeg'];
    const cv = document.createElement('canvas');
    const ctx = cv.getContext('2d');

    for (const cw of sizes) {
      const ch = Math.round(cw / targetRatio);
      cv.width = cw;
      cv.height = ch;
      ctx.clearRect(0, 0, cw, ch);
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, cw, ch);
      for (const mime of mimes) {
        for (const q of qualities) {
          let url = '';
          try { url = cv.toDataURL(mime, q); } catch (_) { continue; }
          if (url && url.startsWith('data:image/') && url.length <= maxLen) {
            return url;
          }
        }
      }
    }
    cv.width = 480; cv.height = 320;
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, 480, 320);
    return cv.toDataURL('image/jpeg', 0.45);
  }

  function dataUrlToImage(dataUrl) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('No se pudo cargar la imagen personalizada.'));
      img.src = dataUrl;
    });
  }

  /* Custom Image Upload + Crop Modal (reusable by Solo & Lobby) */
  function openCustomImageModal(opts) {
    const o = opts || {};
    const allowPieces = o.allowPieces !== false;
    const onConfirm = o.onConfirm || (() => {});
    const modal = document.createElement('div');
    modal.className = 'pz-modal-backdrop';
    modal.innerHTML = `
      <div class="pz-modal" role="dialog" aria-modal="true" aria-label="Crear rompecabezas con mi imagen">
        <div class="pz-modal-head">
          <h3>Crear rompecabezas con mi imagen</h3>
          <button type="button" class="pz-icon-btn" data-pz-close aria-label="Cerrar">✕</button>
        </div>
        <div class="pz-modal-body">
          <label class="pz-upload-zone" data-pz-drop>
            <input type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" data-pz-file hidden>
            <b>Seleccionar JPG, PNG o WebP</b>
            <span>Máx. 12 MB · se comprime automáticamente en tu dispositivo</span>
          </label>
          <p class="pz-err" data-pz-err hidden></p>
          <div class="pz-crop-wrap" data-pz-crop-wrap hidden>
            <canvas class="pz-crop-canvas" width="480" height="320" data-pz-crop-cv></canvas>
            <div class="pz-crop-controls">
              <label>Zoom <input type="range" min="1" max="2.8" step="0.05" value="1" data-pz-zoom></label>
              <label>Horizontal <input type="range" min="-1" max="1" step="0.05" value="0" data-pz-panx></label>
              <label>Vertical <input type="range" min="-1" max="1" step="0.05" value="0" data-pz-pany></label>
              ${allowPieces ? `<label>Piezas <select data-pz-pieces>
                ${PIECE_COUNTS.map(n => `<option value="${n}" ${n === (o.defaultPieces || 24) ? 'selected' : ''}>${n} piezas</option>`).join('')}
              </select></label>` : ''}
            </div>
            <p class="pz-hint-note">En salas privadas, la imagen se comparte comprimida solo en memoria y nunca se guarda en base de datos.</p>
          </div>
        </div>
        <div class="pz-modal-foot">
          <button type="button" class="btn btn-ghost btn-sm" data-pz-close>Cancelar</button>
          <button type="button" class="btn btn-primary btn-sm" data-pz-apply disabled>Usar esta imagen</button>
        </div>
      </div>`;
    document.body.appendChild(modal);

    const fileInput = modal.querySelector('[data-pz-file]');
    const errEl = modal.querySelector('[data-pz-err]');
    const cropWrap = modal.querySelector('[data-pz-crop-wrap]');
    const cropCv = modal.querySelector('[data-pz-crop-cv]');
    const zEl = modal.querySelector('[data-pz-zoom]');
    const xEl = modal.querySelector('[data-pz-panx]');
    const yEl = modal.querySelector('[data-pz-pany]');
    const pEl = modal.querySelector('[data-pz-pieces]');
    const applyBtn = modal.querySelector('[data-pz-apply]');
    let loadedImg = null;

    function drawCropPreview() {
      if (!loadedImg) return;
      const ctx = cropCv.getContext('2d');
      const iw = loadedImg.naturalWidth || loadedImg.width;
      const ih = loadedImg.naturalHeight || loadedImg.height;
      const ratio = 3 / 2;
      let bw = iw, bh = ih;
      if (iw / ih > ratio) bw = ih * ratio; else bh = iw / ratio;
      const zoom = Number(zEl.value) || 1;
      const sw = bw / zoom, sh = bh / zoom;
      const sx = clamp((iw - sw) * 0.5 + (Number(xEl.value) || 0) * Math.max(0, (iw - sw) * 0.5), 0, Math.max(0, iw - sw));
      const sy = clamp((ih - sh) * 0.5 + (Number(yEl.value) || 0) * Math.max(0, (ih - sh) * 0.5), 0, Math.max(0, ih - sh));
      ctx.clearRect(0, 0, cropCv.width, cropCv.height);
      ctx.drawImage(loadedImg, sx, sy, sw, sh, 0, 0, cropCv.width, cropCv.height);
      // Subtle grid guide
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 1;
      for (let i = 1; i < 3; i++) {
        ctx.beginPath(); ctx.moveTo((cropCv.width / 3) * i, 0); ctx.lineTo((cropCv.width / 3) * i, cropCv.height); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, (cropCv.height / 3) * i); ctx.lineTo(cropCv.width, (cropCv.height / 3) * i); ctx.stroke();
      }
    }

    const handleFile = async file => {
      errEl.hidden = true;
      try {
        loadedImg = await loadImageFromFile(file);
        cropWrap.hidden = false;
        applyBtn.disabled = false;
        drawCropPreview();
      } catch (err) {
        errEl.textContent = err.message || 'No se pudo cargar la imagen.';
        errEl.hidden = false;
      }
    };

    fileInput.addEventListener('change', () => {
      if (fileInput.files && fileInput.files[0]) handleFile(fileInput.files[0]);
    });
    [zEl, xEl, yEl].forEach(el => el.addEventListener('input', drawCropPreview));
    modal.addEventListener('click', e => {
      if (e.target === modal || e.target.closest('[data-pz-close]')) {
        modal.remove();
        return;
      }
      if (e.target.closest('[data-pz-apply]') && loadedImg) {
        const dataUrl = compressCroppedImage(loadedImg, {
          zoom: Number(zEl.value) || 1,
          panX: Number(xEl.value) || 0,
          panY: Number(yEl.value) || 0,
          maxW: o.maxW || 900,
          maxLen: o.maxLen || MAX_CUSTOM_DATAURL_LEN
        });
        const pieces = pEl ? Number(pEl.value) || 24 : (o.defaultPieces || 24);
        modal.remove();
        onConfirm({ dataUrl, pieceCount: pieces });
      }
    });
    return { close: () => modal.remove() };
  }

  /* =====================================================================
     REUSABLE INTERACTIVE JIGSAW BOARD (Solo & Online Co-op / Race)
     ===================================================================== */
  function createInteractiveBoard(container, opts) {
    const o = opts || {};
    const pieceCount = PIECE_COUNTS.includes(Number(o.pieceCount)) ? Number(o.pieceCount) : 24;
    const seed = Number(o.seed) || 1337;
    const rotationEnabled = !!o.rotationEnabled;
    const onlineMode = o.onlineMode || null; // null | 'coop' | 'competitive'
    const isCoop = onlineMode === 'coop';
    const myUserId = o.myUserId || 'local';
    const sourceCanvas = o.sourceCanvas; // HTMLCanvasElement or HTMLImageElement (900x600 target)
    const spec = generatePuzzleSpec(pieceCount, seed, BOARD_W, BOARD_H);
    const { cols, rows, pw, ph, pad, boardW, boardH } = spec;
    const mobile = isMobileDevice();
    const lowResScale = (mobile && pieceCount >= 200) ? 0.65 : (pieceCount >= 300 ? 0.78 : 1.0);

    // Pre-render each piece into an offscreen canvas with bevel highlight & edge outline
    const pieceCanvases = new Map();
    const srcBoard = document.createElement('canvas');
    srcBoard.width = boardW;
    srcBoard.height = boardH;
    const srcCtx = srcBoard.getContext('2d');
    srcCtx.drawImage(sourceCanvas, 0, 0, boardW, boardH);

    function renderPieceCache(piece) {
      const cache = pieceCanvases.get(piece.id);
      if (cache) return cache;
      const cv = document.createElement('canvas');
      const tw = Math.ceil((pw + pad * 2) * lowResScale);
      const th = Math.ceil((ph + pad * 2) * lowResScale);
      cv.width = Math.max(8, tw);
      cv.height = Math.max(8, th);
      const g = cv.getContext('2d');
      g.scale(lowResScale, lowResScale);
      g.save();
      tracePiecePath(g, pad, pad, pw, ph, piece);
      g.clip();
      g.drawImage(
        srcBoard,
        piece.targetX - pad, piece.targetY - pad, pw + pad * 2, ph + pad * 2,
        0, 0, pw + pad * 2, ph + pad * 2
      );
      // Subtle top-left bevel highlight + bottom-right depth shade
      g.strokeStyle = 'rgba(255,255,255,0.42)';
      g.lineWidth = Math.max(1.4, Math.min(pw, ph) * 0.04);
      g.translate(-1, -1);
      tracePiecePath(g, pad, pad, pw, ph, piece);
      g.stroke();
      g.translate(2, 2);
      g.strokeStyle = 'rgba(5,10,24,0.45)';
      tracePiecePath(g, pad, pad, pw, ph, piece);
      g.stroke();
      g.restore();
      // Outer crisp stroke
      g.save();
      g.scale(lowResScale, lowResScale);
      g.strokeStyle = 'rgba(15,23,42,0.55)';
      g.lineWidth = 1.25;
      tracePiecePath(g, pad, pad, pw, ph, piece);
      g.stroke();
      g.restore();
      pieceCanvases.set(piece.id, cv);
      return cv;
    }

    // Build piece state (restore from saved state or initial tray scatter)
    const rng = mulberry32(seed + 77);
    const savedById = new Map();
    if (Array.isArray(o.initialPieces)) {
      o.initialPieces.forEach(p => savedById.set(p.id, p));
    }

    const pieces = spec.pieces.map(p => {
      const sv = savedById.get(p.id);
      const startX = sv && Number.isFinite(sv.x) ? sv.x : Math.round(60 + rng() * (boardW - 120 - pw));
      const startY = sv && Number.isFinite(sv.y) ? sv.y : Math.round(boardH + 34 + rng() * 110);
      const startRot = sv && Number.isFinite(sv.rot) ? sv.rot : (rotationEnabled ? (Math.floor(rng() * 4) * 90) : 0);
      return {
        ...p,
        x: startX,
        y: startY,
        rot: startRot,
        placed: !!(sv && sv.placed),
        placedBy: (sv && sv.placedBy) || null,
        lockedBy: (sv && sv.lockedBy) || null,
        lockedName: (sv && sv.lockedName) || null,
        z: p.id
      };
    });

    // DOM layout
    container.innerHTML = '';
    const root = document.createElement('div');
    root.className = 'pz-board-shell';
    root.innerHTML = `
      <div class="pz-toolbar">
        <div class="pz-tb-group">
          <span class="pz-pill" data-pz-progress>0 / ${spec.pieceCount}</span>
          <span class="pz-pill pz-timer" data-pz-timer>00:00</span>
          ${o.title ? `<span class="pz-pill pz-title-pill">${esc(o.title)}</span>` : ''}
        </div>
        <div class="pz-tb-group pz-tb-actions">
          <button type="button" class="pz-btn" data-pz-act="edges" title="Filtrar solo piezas de borde">Bordes</button>
          <button type="button" class="pz-btn" data-pz-act="preview" title="Mostrar/ocultar vista previa">Vista previa</button>
          ${rotationEnabled ? '<button type="button" class="pz-btn" data-pz-act="rotate" title="Rotar pieza seleccionada (R)">↻ Rotar</button>' : ''}
          <button type="button" class="pz-btn" data-pz-act="zoom-out" title="Alejar">−</button>
          <button type="button" class="pz-btn" data-pz-act="zoom-reset" title="Centrar tablero">100%</button>
          <button type="button" class="pz-btn" data-pz-act="zoom-in" title="Acercar">+</button>
          <button type="button" class="pz-btn" data-pz-act="scatter" title="Ordenar piezas en bandeja">Bandeja</button>
          ${o.onPause ? '<button type="button" class="pz-btn" data-pz-act="pause" title="Pausar">⏸</button>' : ''}
          ${o.onExit ? '<button type="button" class="pz-btn" data-pz-act="exit" title="Volver al catálogo">← Catálogo</button>' : ''}
        </div>
      </div>
      ${mobile && pieceCount >= 200 ? '<div class="pz-perf-note">Modo optimizado activo para mantener fluidez en celular (' + pieceCount + ' piezas). Usa zoom y «Bordes».</div>' : ''}
      <div class="pz-canvas-wrap" data-pz-wrap>
        <canvas class="pz-canvas" data-pz-cv></canvas>
        <div class="pz-preview-pip" data-pz-pip hidden>
          <img alt="Vista previa del rompecabezas" data-pz-pip-img>
        </div>
      </div>`;
    container.appendChild(root);

    const wrap = root.querySelector('[data-pz-wrap]');
    const canvas = root.querySelector('[data-pz-cv]');
    const ctx = canvas.getContext('2d');
    const progEl = root.querySelector('[data-pz-progress]');
    const timerEl = root.querySelector('[data-pz-timer]');
    const pipEl = root.querySelector('[data-pz-pip]');
    const pipImg = root.querySelector('[data-pz-pip-img]');
    const edgesBtn = root.querySelector('[data-pz-act="edges"]');
    const previewBtn = root.querySelector('[data-pz-act="preview"]');
    const pauseBtn = root.querySelector('[data-pz-act="pause"]');

    try { pipImg.src = srcBoard.toDataURL('image/jpeg', 0.72); } catch (_) {}

    // View camera (world coordinates -> screen)
    let viewW = 960, viewH = 560;
    let camX = boardW * 0.5;
    let camY = boardH * 0.5 + 48;
    let zoom = 0.72;
    let onlyEdges = false;
    let showPreview = false;
    let paused = false;
    let completed = false;
    let elapsedMs = Number(o.initialElapsedMs) || 0;
    let lastTick = performance.now();
    let lastSaveAt = 0;
    let lastMoveSendAt = 0;
    let zCounter = pieces.length + 1;
    let selectedPiece = null;
    let dragging = null; // { piece, offX, offY, pointerId }
    let panning = null;  // { startX, startY, camX, camY, pointerId }
    const particles = [];
    const ac = new AbortController();
    const sig = ac.signal;

    function fitBoard() {
      const r = wrap.getBoundingClientRect();
      viewW = Math.max(280, Math.floor(r.width || 800));
      viewH = Math.max(280, Math.floor(r.height || 520));
      const dpr = Math.min(win.devicePixelRatio || 1, mobile ? 1.5 : 2);
      canvas.width = Math.floor(viewW * dpr);
      canvas.height = Math.floor(viewH * dpr);
      canvas.style.width = viewW + 'px';
      canvas.style.height = viewH + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const zx = (viewW - 44) / boardW;
      const zy = (viewH - 120) / boardH;
      zoom = clamp(Math.min(zx, zy), 0.32, 1.15);
      camX = boardW * 0.5;
      camY = boardH * 0.5 + 44;
    }

    function arrangeTray(filterEdges) {
      const loose = pieces.filter(p => !p.placed && (!filterEdges || p.isEdge));
      const trayCols = Math.max(4, Math.floor((boardW + 180) / (pw + 16)));
      loose.forEach((p, idx) => {
        if (isCoop && p.lockedBy && p.lockedBy !== myUserId) return;
        const c = idx % trayCols;
        const r = Math.floor(idx / trayCols);
        p.x = Math.round(-90 + c * (pw + 16));
        p.y = Math.round(boardH + 30 + r * (ph + 16));
      });
    }

    if (!Array.isArray(o.initialPieces) || !o.initialPieces.length) {
      arrangeTray(false);
    }

    function screenToWorld(sx, sy) {
      return {
        x: (sx - viewW * 0.5) / zoom + camX,
        y: (sy - viewH * 0.5) / zoom + camY
      };
    }

    function countPlaced() {
      let n = 0;
      for (let i = 0; i < pieces.length; i++) if (pieces[i].placed) n++;
      return n;
    }

    function spawnSnapFX(cx, cy) {
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2 + Math.random() * 0.4;
        const sp = 55 + Math.random() * 75;
        particles.push({
          x: cx, y: cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
          life: 0.42 + Math.random() * 0.25, max: 0.65,
          col: i % 2 ? '#67E8F9' : '#FDE047', size: 4 + Math.random() * 3
        });
      }
    }

    function updateProgressHUD() {
      const done = countPlaced();
      if (progEl) progEl.textContent = `${done} / ${spec.pieceCount}`;
      if (timerEl) timerEl.textContent = formatElapsed(elapsedMs);
      if (typeof o.onProgress === 'function') o.onProgress(done, spec.pieceCount, elapsedMs);
    }

    function serializePieces() {
      return pieces.map(p => ({
        id: p.id, row: p.row, col: p.col,
        x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10,
        rot: p.rot, placed: p.placed, placedBy: p.placedBy
      }));
    }

    function checkComplete() {
      if (completed) return;
      if (countPlaced() === spec.pieceCount) {
        completed = true;
        spawnSnapFX(boardW * 0.5, boardH * 0.5);
        if (typeof o.onComplete === 'function') {
          o.onComplete({ elapsedMs, pieceCount: spec.pieceCount, seed });
        }
      }
    }

    function trySnap(piece) {
      if (piece.placed) return false;
      const rotOk = !rotationEnabled || (piece.rot % 360 === 0);
      const tol = Math.max(16, Math.min(pw, ph) * 0.34);
      const dist = Math.hypot(piece.x - piece.targetX, piece.y - piece.targetY);
      if (rotOk && dist <= tol) {
        piece.x = piece.targetX;
        piece.y = piece.targetY;
        piece.rot = 0;
        piece.placed = true;
        piece.lockedBy = null;
        piece.lockedName = null;
        spawnSnapFX(piece.targetX + pw * 0.5, piece.targetY + ph * 0.5);
        if (typeof o.onSnap === 'function') o.onSnap(piece, countPlaced(), spec.pieceCount, elapsedMs);
        updateProgressHUD();
        checkComplete();
        return true;
      }
      return false;
    }

    function findPieceAt(wx, wy) {
      const sorted = pieces
        .filter(p => !p.placed && (!onlyEdges || p.isEdge))
        .sort((a, b) => b.z - a.z);
      for (const p of sorted) {
        if (wx >= p.x - pad * 0.25 && wx <= p.x + pw + pad * 0.25 && wy >= p.y - pad * 0.25 && wy <= p.y + ph + pad * 0.25) {
          return p;
        }
      }
      return null;
    }

    function rotatePiece(piece) {
      if (!rotationEnabled || !piece || piece.placed) return;
      if (isCoop && piece.lockedBy && piece.lockedBy !== myUserId) return;
      piece.rot = (piece.rot + 90) % 360;
      trySnap(piece);
      if (isCoop && typeof o.onMove === 'function') {
        o.onMove(piece);
      }
    }

    // Pointer controls (drag piece, pan background, wheel zoom)
    canvas.addEventListener('pointerdown', e => {
      if (paused || completed) return;
      const rect = canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const wpt = screenToWorld(sx, sy);

      const hit = findPieceAt(wpt.x, wpt.y);
      if (e.button === 2) {
        if (hit && rotationEnabled) rotatePiece(hit);
        return;
      }
      if (hit) {
        if (isCoop && hit.lockedBy && hit.lockedBy !== myUserId) return;
        selectedPiece = hit;
        hit.z = ++zCounter;
        dragging = { piece: hit, offX: wpt.x - hit.x, offY: wpt.y - hit.y, pointerId: e.pointerId };
        if (canvas.setPointerCapture) { try { canvas.setPointerCapture(e.pointerId); } catch (_) {} }
        if (isCoop && typeof o.onGrab === 'function') o.onGrab(hit);
      } else {
        panning = { startX: e.clientX, startY: e.clientY, camX, camY, pointerId: e.pointerId };
        if (canvas.setPointerCapture) { try { canvas.setPointerCapture(e.pointerId); } catch (_) {} }
      }
    }, { signal: sig });

    canvas.addEventListener('pointermove', e => {
      if (dragging && e.pointerId === dragging.pointerId) {
        const rect = canvas.getBoundingClientRect();
        const wpt = screenToWorld(e.clientX - rect.left, e.clientY - rect.top);
        const p = dragging.piece;
        if (p.placed) { dragging = null; return; }
        p.x = wpt.x - dragging.offX;
        p.y = wpt.y - dragging.offY;
        const now = performance.now();
        if (isCoop && typeof o.onMove === 'function' && now - lastMoveSendAt > 48) {
          lastMoveSendAt = now;
          o.onMove(p);
        }
      } else if (panning && e.pointerId === panning.pointerId) {
        camX = panning.camX - (e.clientX - panning.startX) / zoom;
        camY = panning.camY - (e.clientY - panning.startY) / zoom;
      }
    }, { signal: sig });

    const endPointer = e => {
      if (dragging && e.pointerId === dragging.pointerId) {
        const p = dragging.piece;
        dragging = null;
        if (isCoop && typeof o.onPlace === 'function') {
          const snapped = trySnap(p);
          o.onPlace(p, snapped);
        } else {
          trySnap(p);
          if (typeof o.onStateSave === 'function') o.onStateSave(serializePieces(), elapsedMs);
        }
      }
      if (panning && e.pointerId === panning.pointerId) {
        panning = null;
      }
    };
    canvas.addEventListener('pointerup', endPointer, { signal: sig });
    canvas.addEventListener('pointercancel', endPointer, { signal: sig });
    canvas.addEventListener('lostpointercapture', endPointer, { signal: sig });
    canvas.addEventListener('contextmenu', e => e.preventDefault(), { signal: sig });

    canvas.addEventListener('wheel', e => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.1 : 0.9;
      zoom = clamp(zoom * factor, 0.28, 2.2);
    }, { passive: false, signal: sig });

    win.addEventListener('keydown', e => {
      if (paused || completed) return;
      if ((e.key === 'r' || e.key === 'R') && rotationEnabled && selectedPiece) {
        rotatePiece(selectedPiece);
      }
    }, { signal: sig });

    root.addEventListener('click', e => {
      const btn = e.target.closest('[data-pz-act]');
      if (!btn) return;
      const act = btn.dataset.pzAct;
      if (act === 'edges') {
        onlyEdges = !onlyEdges;
        edgesBtn.classList.toggle('active', onlyEdges);
        arrangeTray(onlyEdges);
      } else if (act === 'preview') {
        showPreview = !showPreview;
        previewBtn.classList.toggle('active', showPreview);
        pipEl.hidden = !showPreview;
      } else if (act === 'rotate' && selectedPiece) {
        rotatePiece(selectedPiece);
      } else if (act === 'zoom-in') {
        zoom = clamp(zoom * 1.18, 0.28, 2.2);
      } else if (act === 'zoom-out') {
        zoom = clamp(zoom / 1.18, 0.28, 2.2);
      } else if (act === 'zoom-reset') {
        fitBoard();
      } else if (act === 'scatter') {
        arrangeTray(onlyEdges);
      } else if (act === 'pause' && o.onPause) {
        paused = !paused;
        pauseBtn.textContent = paused ? '▶' : '⏸';
        o.onPause(paused);
      } else if (act === 'exit' && o.onExit) {
        o.onExit();
      }
    }, { signal: sig });

    let ro = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(fitBoard);
      ro.observe(wrap);
    }
    win.addEventListener('resize', fitBoard, { signal: sig });
    fitBoard();
    updateProgressHUD();

    let rafId = 0;
    let destroyed = false;

    function drawFrame(now) {
      if (destroyed) return;
      rafId = requestAnimationFrame(drawFrame);
      const dt = Math.min(0.05, Math.max(0, (now - lastTick) / 1000));
      lastTick = now;

      if (!paused && !completed && !o.externalClock) {
        elapsedMs += dt * 1000;
        if (timerEl) timerEl.textContent = formatElapsed(elapsedMs);
        if (typeof o.onStateSave === 'function' && now - lastSaveAt > 3500) {
          lastSaveAt = now;
          o.onStateSave(serializePieces(), elapsedMs);
        }
      }

      // Render workspace background
      ctx.clearRect(0, 0, viewW, viewH);
      ctx.fillStyle = '#0A1022';
      ctx.fillRect(0, 0, viewW, viewH);

      ctx.save();
      ctx.translate(viewW * 0.5, viewH * 0.5);
      ctx.scale(zoom, zoom);
      ctx.translate(-camX, -camY);

      // Puzzle board mat
      ctx.fillStyle = '#111A36';
      ctx.strokeStyle = 'rgba(0,229,255,0.42)';
      ctx.lineWidth = 3 / zoom;
      ctx.fillRect(-10, -10, boardW + 20, boardH + 20);
      ctx.strokeRect(-10, -10, boardW + 20, boardH + 20);

      // Subtle guide watermark when preview is enabled
      if (showPreview) {
        ctx.save();
        ctx.globalAlpha = 0.24;
        ctx.drawImage(srcBoard, 0, 0, boardW, boardH);
        ctx.restore();
      } else {
        // Light slot grid hints
        ctx.strokeStyle = 'rgba(148,163,184,0.12)';
        ctx.lineWidth = 1 / zoom;
        for (let c = 1; c < cols; c++) {
          ctx.beginPath(); ctx.moveTo(c * pw, 0); ctx.lineTo(c * pw, boardH); ctx.stroke();
        }
        for (let r = 1; r < rows; r++) {
          ctx.beginPath(); ctx.moveTo(0, r * ph); ctx.lineTo(boardW, r * ph); ctx.stroke();
        }
      }

      // 1. Draw placed pieces cleanly on the board
      for (let i = 0; i < pieces.length; i++) {
        const p = pieces[i];
        if (!p.placed) continue;
        const cv = renderPieceCache(p);
        ctx.drawImage(cv, p.targetX - pad, p.targetY - pad, pw + pad * 2, ph + pad * 2);
      }

      // 2. Draw loose pieces sorted by z-order
      const loose = pieces
        .filter(p => !p.placed && (!onlyEdges || p.isEdge))
        .sort((a, b) => a.z - b.z);

      for (let i = 0; i < loose.length; i++) {
        const p = loose[i];
        const cv = renderPieceCache(p);
        const isHeldByOther = isCoop && p.lockedBy && p.lockedBy !== myUserId;
        const isDragged = dragging && dragging.piece === p;

        ctx.save();
        const cx = p.x + pw * 0.5;
        const cy = p.y + ph * 0.5;
        ctx.translate(cx, cy);
        if (p.rot) ctx.rotate((p.rot * Math.PI) / 180);

        if (isDragged) {
          ctx.shadowColor = 'rgba(0,0,0,0.65)';
          ctx.shadowBlur = 18;
          ctx.shadowOffsetY = 8;
        } else {
          ctx.shadowColor = 'rgba(0,0,0,0.38)';
          ctx.shadowBlur = 6;
          ctx.shadowOffsetY = 3;
        }
        ctx.drawImage(cv, -pw * 0.5 - pad, -ph * 0.5 - pad, pw + pad * 2, ph + pad * 2);
        ctx.shadowColor = 'transparent';

        if (isHeldByOther) {
          ctx.strokeStyle = '#FF5E9C';
          ctx.lineWidth = 3 / zoom;
          tracePiecePath(ctx, -pw * 0.5, -ph * 0.5, pw, ph, p);
          ctx.stroke();
        } else if (selectedPiece === p) {
          ctx.strokeStyle = '#67E8F9';
          ctx.lineWidth = 2 / zoom;
          tracePiecePath(ctx, -pw * 0.5, -ph * 0.5, pw, ph, p);
          ctx.stroke();
        }
        ctx.restore();

        // Player name tag for piece locked/moved by a teammate
        if (isHeldByOther && p.lockedName) {
          ctx.save();
          ctx.font = 'bold ' + Math.max(10, Math.round(12 / zoom)) + 'px sans-serif';
          const tw = ctx.measureText(p.lockedName).width + 12;
          const th = Math.max(16, Math.round(18 / zoom));
          ctx.fillStyle = 'rgba(255,94,156,0.92)';
          ctx.fillRect(cx - tw * 0.5, p.y - th - 6, tw, th);
          ctx.fillStyle = '#FFFFFF';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(p.lockedName, cx, p.y - th * 0.5 - 6);
          ctx.restore();
        }
      }

      // Snap celebration particles
      for (let i = particles.length - 1; i >= 0; i--) {
        const pt = particles[i];
        pt.life -= dt;
        if (pt.life <= 0) { particles.splice(i, 1); continue; }
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        ctx.globalAlpha = clamp(pt.life / pt.max, 0, 1);
        ctx.fillStyle = pt.col;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }

      ctx.restore();
    }

    rafId = requestAnimationFrame(drawFrame);

    return {
      spec,
      getPieces: () => pieces,
      serializePieces,
      setElapsed(ms) {
        elapsedMs = Math.max(0, Number(ms) || 0);
        if (timerEl) timerEl.textContent = formatElapsed(elapsedMs);
      },
      setPaused(v) {
        paused = !!v;
        if (pauseBtn) pauseBtn.textContent = paused ? '▶' : '⏸';
      },
      applyRemotePieces(remoteList, nameLookup) {
        if (!Array.isArray(remoteList)) return;
        for (const rp of remoteList) {
          const p = pieces[rp.id];
          if (!p) continue;
          if (rp.placed) {
            const wasPlaced = p.placed;
            p.placed = true;
            p.x = p.targetX;
            p.y = p.targetY;
            p.rot = 0;
            p.lockedBy = null;
            p.lockedName = null;
            p.placedBy = rp.placedBy || p.placedBy;
            if (!wasPlaced) spawnSnapFX(p.targetX + pw * 0.5, p.targetY + ph * 0.5);
            if (dragging && dragging.piece === p) dragging = null;
          } else {
            // Never move locally dragged piece if I hold the lock
            const heldByMe = dragging && dragging.piece === p && (!rp.lockedBy || rp.lockedBy === myUserId);
            p.lockedBy = rp.lockedBy || null;
            p.lockedName = rp.lockedBy ? ((nameLookup && nameLookup[rp.lockedBy]) || rp.lockedName || 'Compañero') : null;
            if (!heldByMe && Number.isFinite(rp.x) && Number.isFinite(rp.y)) {
              p.x = rp.x;
              p.y = rp.y;
              if (Number.isFinite(rp.rot)) p.rot = rp.rot;
            }
          }
        }
        updateProgressHUD();
        checkComplete();
      },
      applyRemoteMove(ev) {
        const p = pieces[ev.pieceId];
        if (!p || p.placed) return;
        if (ev.userId === myUserId) return;
        p.x = ev.x;
        p.y = ev.y;
        if (Number.isFinite(ev.rot)) p.rot = ev.rot;
        p.lockedBy = ev.userId;
        p.lockedName = ev.name || 'Compañero';
        p.z = ++zCounter;
      },
      destroy() {
        if (destroyed) return;
        destroyed = true;
        if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
        ac.abort();
        if (ro) { ro.disconnect(); ro = null; }
        pieceCanvases.clear();
        container.innerHTML = '';
      }
    };
  }

  /* =====================================================================
     SOLO MODE ENTRY POINT (mounted by js/play.js)
     ===================================================================== */
  function mountSolo(container, api) {
    const CAT = win.PV_PUZZLES_CATALOG;
    api.hud({ score: true, lives: false, time: true, combo: false, status: true });
    let activeBoard = null;
    let activeDestroy = false;
    let curCategory = 'all';
    let curQuery = '';
    let curPieces = 24;
    let curRotation = false;
    let curMode = 'solo'; // solo | timelimit_record (Desafío de Tiempo)

    function cleanupBoard() {
      if (activeBoard) { activeBoard.destroy(); activeBoard = null; }
    }

    function showSelector() {
      cleanupBoard();
      const saved = loadSavedGame();
      const records = loadRecords();
      const filtered = CAT ? CAT.filter({ category: curCategory, query: curQuery }) : [];
      api.setStatus('CATÁLOGO');

      container.innerHTML = `
        <div class="pz-lobby">
          <div class="pz-lobby-head">
            <div>
              <h2>PIXEL <em>PUZZLES</em></h2>
              <p>Piezas reales con curvas Bézier · 12 categorías · Sin límite de tiempo</p>
            </div>
            <div class="pz-head-actions">
              ${saved ? `<button type="button" class="btn btn-coral btn-sm" data-pz-resume>▶ Reanudar (${saved.placedCount || 0}/${saved.pieceCount})</button>` : ''}
              <button type="button" class="btn btn-primary btn-sm" data-pz-custom>＋ Mi imagen</button>
            </div>
          </div>

          <div class="pz-filters-bar">
            <input type="search" class="pz-search" placeholder="Buscar rompecabezas…" value="${esc(curQuery)}" data-pz-search>
            <div class="pz-select-group">
              <select data-pz-pieces-sel aria-label="Cantidad de piezas">
                ${PIECE_COUNTS.map(n => `<option value="${n}" ${n === curPieces ? 'selected' : ''}>${n} piezas</option>`).join('')}
              </select>
              <select data-pz-mode-sel aria-label="Modo de juego">
                <option value="solo" ${curMode === 'solo' ? 'selected' : ''}>Individual libre</option>
                <option value="challenge" ${curMode === 'challenge' ? 'selected' : ''}>Desafío de Tiempo (récords)</option>
              </select>
              <label class="pz-chk"><input type="checkbox" data-pz-rot-chk ${curRotation ? 'checked' : ''}> Rotación</label>
            </div>
          </div>

          <div class="pz-cat-chips">
            <button type="button" class="pz-chip ${curCategory === 'all' ? 'active' : ''}" data-pz-cat="all">Todas (24)</button>
            ${(CAT ? CAT.CATEGORIES : []).map(c => `<button type="button" class="pz-chip ${curCategory === c.id ? 'active' : ''}" data-pz-cat="${c.id}">${c.icon} ${esc(c.name)}</button>`).join('')}
          </div>

          <div class="pz-grid">
            ${filtered.map(it => {
              const rec = records[`${it.id}_${curPieces}`];
              const thumb = CAT.thumbnailDataUrl(it);
              return `<article class="pz-card" data-pz-start="${esc(it.id)}">
                <div class="pz-card-thumb" style="background:${it.palette[0]}">
                  ${thumb ? `<img src="${thumb}" alt="${esc(it.title)}" loading="lazy">` : ''}
                  <span class="pz-card-diff">${esc(it.difficulty)}</span>
                </div>
                <div class="pz-card-body">
                  <b>${esc(it.title)}</b>
                  <p>${esc(it.description)}</p>
                  <div class="pz-card-meta">
                    <span>Rec. ${it.recommendedPieces} pzs</span>
                    ${rec ? `<span class="pz-rec">🏆 ${formatElapsed(rec.bestMs)}</span>` : ''}
                  </div>
                </div>
              </article>`;
            }).join('') || '<div class="pz-empty">No se encontraron rompecabezas con ese filtro.</div>'}
          </div>
        </div>`;

      container.querySelector('[data-pz-search]')?.addEventListener('input', e => {
        curQuery = e.target.value;
        showSelector();
      });
      container.querySelector('[data-pz-pieces-sel]')?.addEventListener('change', e => {
        curPieces = Number(e.target.value) || 24;
        showSelector();
      });
      container.querySelector('[data-pz-mode-sel]')?.addEventListener('change', e => {
        curMode = e.target.value;
      });
      container.querySelector('[data-pz-rot-chk]')?.addEventListener('change', e => {
        curRotation = e.target.checked;
      });
      container.querySelectorAll('[data-pz-cat]').forEach(btn => btn.addEventListener('click', () => {
        curCategory = btn.dataset.pzCat;
        showSelector();
      }));
      container.querySelector('[data-pz-custom]')?.addEventListener('click', () => {
        openCustomImageModal({
          defaultPieces: curPieces,
          onConfirm: async ({ dataUrl, pieceCount }) => {
            curPieces = pieceCount;
            const img = await dataUrlToImage(dataUrl);
            startPuzzle({
              imageId: 'custom',
              title: 'Imagen personalizada',
              sourceCanvas: img,
              customDataUrl: dataUrl,
              pieceCount,
              rotationEnabled: curRotation,
              seed: Date.now() & 0xfffffff
            });
          }
        });
      });
      container.querySelector('[data-pz-resume]')?.addEventListener('click', async () => {
        if (!saved) return;
        let src = null;
        if (saved.customDataUrl) {
          src = await dataUrlToImage(saved.customDataUrl).catch(() => null);
        } else if (CAT) {
          const item = CAT.byId(saved.imageId);
          src = document.createElement('canvas');
          CAT.renderPuzzleImage(item, src, BOARD_W, BOARD_H);
        }
        if (!src) { clearSavedGame(); showSelector(); return; }
        startPuzzle({
          imageId: saved.imageId,
          title: saved.title || 'Rompecabezas',
          sourceCanvas: src,
          customDataUrl: saved.customDataUrl || null,
          pieceCount: saved.pieceCount || 24,
          rotationEnabled: !!saved.rotationEnabled,
          seed: saved.seed || 1337,
          initialPieces: saved.pieces,
          initialElapsedMs: saved.elapsedMs || 0
        });
      });
      container.querySelectorAll('[data-pz-start]').forEach(card => card.addEventListener('click', () => {
        const item = CAT.byId(card.dataset.pzStart);
        const cv = document.createElement('canvas');
        CAT.renderPuzzleImage(item, cv, BOARD_W, BOARD_H);
        startPuzzle({
          imageId: item.id,
          title: item.title,
          sourceCanvas: cv,
          pieceCount: curPieces,
          rotationEnabled: curRotation,
          seed: (Date.now() & 0xfffffff) || 1337
        });
      }));
    }

    function startPuzzle(cfg) {
      if (activeDestroy) return;
      cleanupBoard();
      api.setScore(0);
      api.setTime(0);
      api.setStatus(`0/${cfg.pieceCount}`);

      activeBoard = createInteractiveBoard(container, {
        sourceCanvas: cfg.sourceCanvas,
        pieceCount: cfg.pieceCount,
        seed: cfg.seed,
        title: cfg.title,
        rotationEnabled: cfg.rotationEnabled,
        initialPieces: cfg.initialPieces,
        initialElapsedMs: cfg.initialElapsedMs || 0,
        onSnap() {
          if (api.beep) api.beep('coin');
        },
        onProgress(done, total, ms) {
          api.setTime(Math.floor(ms / 1000));
          api.setScore(Math.round((done / Math.max(1, total)) * cfg.pieceCount * 100));
          api.setStatus(`${done}/${total}`);
        },
        onStateSave(piecesState, ms) {
          const placedCount = piecesState.filter(p => p.placed).length;
          if (placedCount >= cfg.pieceCount) return;
          saveCurrentGame({
            imageId: cfg.imageId,
            title: cfg.title,
            customDataUrl: cfg.customDataUrl || null,
            pieceCount: cfg.pieceCount,
            rotationEnabled: cfg.rotationEnabled,
            seed: cfg.seed,
            elapsedMs: Math.round(ms),
            placedCount,
            pieces: piecesState
          });
        },
        onPause(isPaused) {
          api.paused = isPaused;
        },
        onExit: () => showSelector(),
        onComplete({ elapsedMs, pieceCount }) {
          clearSavedGame();
          const recKey = `${cfg.imageId}_${pieceCount}`;
          const recInfo = saveRecord(recKey, elapsedMs, pieceCount);
          const timeSec = Math.max(1, Math.round(elapsedMs / 1000));
          const score = Math.min(99000, Math.max(500, pieceCount * 120 + Math.max(0, 3600 - timeSec) * (curMode === 'challenge' ? 2 : 1)));
          if (api.beep) api.beep('win');
          api.setScore(score);

          // Celebration overlay inside puzzle container
          const ov = document.createElement('div');
          ov.className = 'pz-complete-overlay';
          ov.innerHTML = `<div class="pz-complete-card">
            <div class="pz-kicker">🎉 ¡ROMPECABEZAS COMPLETADO!</div>
            <h3>${esc(cfg.title)}</h3>
            <p><b>${pieceCount} piezas</b> · Tiempo: <b>${formatElapsed(elapsedMs)}</b>${recInfo.isNew ? ' · 🏆 ¡Nuevo récord!' : ''}</p>
            <div class="pz-complete-actions">
              <button type="button" class="btn btn-primary btn-sm" data-pz-again>Volver a armar</button>
              <button type="button" class="btn btn-ghost btn-sm" data-pz-catalog>Cambiar imagen</button>
              <button type="button" class="btn btn-coral btn-sm" data-pz-finish>Finalizar y cobrar</button>
            </div>
          </div>`;
          container.appendChild(ov);
          ov.querySelector('[data-pz-again]')?.addEventListener('click', () => {
            startPuzzle({ ...cfg, seed: (Date.now() & 0xfffffff) || 999, initialPieces: null, initialElapsedMs: 0 });
          });
          ov.querySelector('[data-pz-catalog]')?.addEventListener('click', showSelector);
          ov.querySelector('[data-pz-finish]')?.addEventListener('click', () => {
            cleanupBoard();
            api.end(score, { win: true });
          });
        }
      });
    }

    showSelector();

    return {
      destroy() {
        activeDestroy = true;
        cleanupBoard();
        container.innerHTML = '';
      }
    };
  }

  return {
    PIECE_COUNTS,
    BOARD_W,
    BOARD_H,
    gridForCount,
    formatElapsed,
    generatePuzzleSpec,
    traceJigsawEdge,
    tracePiecePath,
    compressCroppedImage,
    loadImageFromFile,
    dataUrlToImage,
    openCustomImageModal,
    createInteractiveBoard,
    mountSolo
  };
});
