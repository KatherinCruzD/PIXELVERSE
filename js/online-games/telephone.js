/* PIXELVERSE — online view: TELÉFONO ILUSTRADO (estilo Gartic Phone).
   Full HTML5 Canvas drawing pad (pointer events for mouse & touch):
   brush, eraser, flood-fill bucket, undo (25 steps), clear, 4 widths,
   16-color vivid palette + custom color picker, WebP/PNG compression.
   Supports all 9 modes + host-controlled album presentation (no forced timer). */
(function () {
  'use strict';
  const PV = window.PV;
  const esc = PV.esc, icon = PV.icon, fmt = PV.fmt;

  const LOGICAL_W = 640;
  const LOGICAL_H = 480;
  const MAX_UNDO = 25;
  const MAX_EXPORT_BYTES = 95000;
  const DRAFT_EVERY_MS = 2200;

  const VIVID_PALETTE = [
    '#0B0E1A', '#FFFFFF', '#64748B', '#EF4444',
    '#F97316', '#FACC15', '#84CC16', '#10B981',
    '#06B6D4', '#3B82F6', '#6366F1', '#A855F7',
    '#EC4899', '#92400E', '#FDE68A', '#FCA5A5'
  ];
  const WIDTHS = [3, 7, 14, 24];

  const MODE_LABEL = {
    normal: 'Normal',
    imitation: 'Imitación',
    animation: 'Animación',
    icebreaker: 'Rompehielos',
    exquisite: 'Cadáver Exquisito',
    complement: 'Complementar',
    masterpiece: 'Obra Maestra',
    story: 'Historia',
    missing: 'Falta una parte'
  };

  function clock(ms) {
    const s = Math.max(0, Math.ceil(ms / 1000));
    if (s >= 60) { const m = Math.floor(s / 60); return m + ':' + String(s % 60).padStart(2, '0'); }
    return String(s);
  }

  function hexToRgba(hex) {
    const h = String(hex || '#000000').replace('#', '');
    const full = h.length === 3 ? h.split('').map(c => c + c).join('') : h.padEnd(6, '0');
    return [
      parseInt(full.slice(0, 2), 16) || 0,
      parseInt(full.slice(2, 4), 16) || 0,
      parseInt(full.slice(4, 6), 16) || 0,
      255
    ];
  }

  function maskRect(zone) {
    if (zone === 'left') return { x: 0, y: 0, w: Math.round(LOGICAL_W * 0.42), h: LOGICAL_H };
    if (zone === 'right') return { x: Math.round(LOGICAL_W * 0.58), y: 0, w: Math.round(LOGICAL_W * 0.42), h: LOGICAL_H };
    if (zone === 'top') return { x: 0, y: 0, w: LOGICAL_W, h: Math.round(LOGICAL_H * 0.42) };
    if (zone === 'bottom') return { x: 0, y: Math.round(LOGICAL_H * 0.58), w: LOGICAL_W, h: Math.round(LOGICAL_H * 0.42) };
    return { x: Math.round(LOGICAL_W * 0.25), y: Math.round(LOGICAL_H * 0.22), w: Math.round(LOGICAL_W * 0.5), h: Math.round(LOGICAL_H * 0.56) };
  }

  function loadImg(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = src;
    });
  }

  function drawLegacyLinesToCtx(c, lines) {
    if (!Array.isArray(lines) || !lines.length) return;
    const legacyPal = ['#f6f2ea', '#0a0c1c', '#ff5c7a', '#ffb347', '#ffe93c', '#9dff3c', '#22e6ff', '#9d4dff'];
    c.save();
    c.lineCap = 'round';
    c.lineJoin = 'round';
    for (const seg of lines) {
      if (!Array.isArray(seg) || seg.length < 6) continue;
      c.strokeStyle = legacyPal[seg[4]] || '#0B0E1A';
      c.lineWidth = Math.max(1.5, seg[5] * 1.4);
      c.beginPath();
      c.moveTo((seg[0] / 1000) * LOGICAL_W, (seg[1] / 1000) * LOGICAL_H);
      c.lineTo((seg[2] / 1000) * LOGICAL_W, (seg[3] / 1000) * LOGICAL_H);
      c.stroke();
    }
    c.restore();
  }

  function exportCanvasCompressed(canvas) {
    let url = '';
    try { url = canvas.toDataURL('image/webp', 0.78); } catch (e) {}
    if (!url || !url.startsWith('data:image/webp')) {
      url = canvas.toDataURL('image/png');
    } else if (url.length > MAX_EXPORT_BYTES) {
      url = canvas.toDataURL('image/webp', 0.55);
    }
    if (url.length > 170000) {
      // Final downscale fallback to stay well below server limit
      const tmp = document.createElement('canvas');
      tmp.width = 480; tmp.height = 360;
      const tctx = tmp.getContext('2d');
      tctx.fillStyle = '#FFFFFF';
      tctx.fillRect(0, 0, tmp.width, tmp.height);
      tctx.drawImage(canvas, 0, 0, tmp.width, tmp.height);
      url = tmp.toDataURL('image/webp', 0.5);
      if (!url.startsWith('data:image/webp')) url = tmp.toDataURL('image/png');
    }
    return url;
  }

  /* ---------------- Full Gartic-style Canvas Pad ---------------- */
  function createGarticPad(root, opts) {
    opts = opts || {};
    let tool = 'brush'; // brush | eraser | fill
    let color = VIVID_PALETTE[0];
    let width = WIDTHS[1];
    let dirty = false;
    let hasInk = false;
    let enabled = opts.disabled !== true;
    let activePointer = null;
    let lastPt = null;
    let undoStack = [];
    let onionVisible = !!opts.onionSkinImage;
    let destroyed = false;

    const onionSrc = opts.onionSkinImage || '';
    const guideSrc = opts.guideStripImage || '';
    const mr = opts.maskZone ? maskRect(opts.maskZone) : null;

    root.innerHTML = `<div class="gp-wrap">
      <div class="gp-toolbar">
        <div class="gp-tools" role="group" aria-label="Herramientas de dibujo">
          <button type="button" class="gp-tool active" data-gp-tool="brush" title="Pincel">${icon('palette', 14)}<span>Pincel</span></button>
          <button type="button" class="gp-tool" data-gp-tool="eraser" title="Borrador"><span>⌫</span><span>Borrador</span></button>
          <button type="button" class="gp-tool" data-gp-tool="fill" title="Bote de pintura"><span>⬟</span><span>Relleno</span></button>
          <button type="button" class="gp-tool" data-gp-act="undo" title="Deshacer"><span>↩</span><span>Deshacer</span></button>
          <button type="button" class="gp-tool" data-gp-act="clear" title="Limpiar lienzo"><span>✕</span><span>Limpiar</span></button>
          ${onionSrc ? `<button type="button" class="gp-tool active" data-gp-act="onion" title="Mostrar u ocultar fotograma anterior"><span>👻</span><span>Guía</span></button>` : ''}
        </div>
        <div class="gp-widths" role="group" aria-label="Grosor del trazo">
          ${WIDTHS.map(w => `<button type="button" class="gp-width ${w === width ? 'active' : ''}" data-gp-width="${w}" aria-label="Grosor ${w}"><i style="width:${Math.min(18, Math.max(5, w * 0.85))}px;height:${Math.min(18, Math.max(5, w * 0.85))}px"></i></button>`).join('')}
        </div>
        <div class="gp-colors" role="group" aria-label="Paleta de colores">
          ${VIVID_PALETTE.map((c, i) => `<button type="button" class="gp-swatch ${i === 0 ? 'active' : ''}" data-gp-color="${c}" style="--sw:${c}" aria-label="Color ${c}"></button>`).join('')}
          <label class="gp-custom" title="Color personalizado"><input type="color" data-gp-custom value="${color}" aria-label="Color personalizado"></label>
        </div>
      </div>
      <div class="gp-stage">
        ${guideSrc ? `<div class="gp-guide-strip" aria-hidden="true"><img src="${esc(guideSrc)}" alt=""></div>` : ''}
        ${onionSrc ? `<img class="gp-onion" src="${esc(onionSrc)}" alt="" aria-hidden="true">` : ''}
        <canvas class="gp-canvas" width="${LOGICAL_W}" height="${LOGICAL_H}" aria-label="Lienzo de dibujo"></canvas>
        ${mr ? `<div class="gp-mask-hint" aria-hidden="true" style="left:${(mr.x / LOGICAL_W * 100).toFixed(2)}%;top:${(mr.y / LOGICAL_H * 100).toFixed(2)}%;width:${(mr.w / LOGICAL_W * 100).toFixed(2)}%;height:${(mr.h / LOGICAL_H * 100).toFixed(2)}%"><span>Completa aquí</span></div>` : ''}
      </div>
    </div>`;

    const canvas = root.querySelector('.gp-canvas');
    const c2d = canvas.getContext('2d', { willReadFrequently: true });
    const onionEl = root.querySelector('.gp-onion');

    function fillWhite() {
      c2d.fillStyle = '#FFFFFF';
      c2d.fillRect(0, 0, LOGICAL_W, LOGICAL_H);
    }

    function pushUndo() {
      try {
        undoStack.push(c2d.getImageData(0, 0, LOGICAL_W, LOGICAL_H));
        if (undoStack.length > MAX_UNDO) undoStack.shift();
      } catch (e) {}
    }

    function markDirty() {
      dirty = true;
      hasInk = true;
      if (typeof opts.onChange === 'function') opts.onChange();
    }

    fillWhite();

    // Load initial canvas image (own draft, Complementar base image, or Falta una parte masked image)
    (async () => {
      try {
        if (opts.draftImage) {
          const img = await loadImg(opts.draftImage);
          if (!destroyed) { c2d.drawImage(img, 0, 0, LOGICAL_W, LOGICAL_H); hasInk = true; }
        } else if (opts.baseImage) {
          const img = await loadImg(opts.baseImage);
          if (!destroyed) {
            c2d.drawImage(img, 0, 0, LOGICAL_W, LOGICAL_H);
            if (mr) {
              c2d.fillStyle = '#FFFFFF';
              c2d.fillRect(mr.x, mr.y, mr.w, mr.h);
            }
            hasInk = true;
          }
        } else if (Array.isArray(opts.draftLines) && opts.draftLines.length) {
          drawLegacyLinesToCtx(c2d, opts.draftLines);
          hasInk = true;
        }
      } catch (e) {}
    })();

    function pointOf(e) {
      const r = canvas.getBoundingClientRect();
      return {
        x: Math.max(0, Math.min(LOGICAL_W, (e.clientX - r.left) / (r.width || 1) * LOGICAL_W)),
        y: Math.max(0, Math.min(LOGICAL_H, (e.clientY - r.top) / (r.height || 1) * LOGICAL_H))
      };
    }

    function floodFill(startX, startY, fillHex) {
      const sx = Math.max(0, Math.min(LOGICAL_W - 1, Math.floor(startX)));
      const sy = Math.max(0, Math.min(LOGICAL_H - 1, Math.floor(startY)));
      const imgData = c2d.getImageData(0, 0, LOGICAL_W, LOGICAL_H);
      const data = imgData.data;
      const fill = hexToRgba(fillHex);
      const startIdx = (sy * LOGICAL_W + sx) * 4;
      const tr = data[startIdx], tg = data[startIdx + 1], tb = data[startIdx + 2], ta = data[startIdx + 3];
      if (Math.abs(tr - fill[0]) < 8 && Math.abs(tg - fill[1]) < 8 && Math.abs(tb - fill[2]) < 8 && Math.abs(ta - fill[3]) < 8) return;

      const tol = 36;
      const seen = new Uint8Array(LOGICAL_W * LOGICAL_H);
      const stack = [sx, sy];
      while (stack.length) {
        const y = stack.pop();
        const x = stack.pop();
        if (x < 0 || x >= LOGICAL_W || y < 0 || y >= LOGICAL_H) continue;
        const p = y * LOGICAL_W + x;
        if (seen[p]) continue;
        const i = p * 4;
        const diff = Math.abs(data[i] - tr) + Math.abs(data[i + 1] - tg) + Math.abs(data[i + 2] - tb) + Math.abs(data[i + 3] - ta);
        if (diff > tol) continue;
        seen[p] = 1;
        data[i] = fill[0];
        data[i + 1] = fill[1];
        data[i + 2] = fill[2];
        data[i + 3] = 255;
        stack.push(x + 1, y, x - 1, y, x, y + 1, x, y - 1);
      }
      c2d.putImageData(imgData, 0, 0);
    }

    function onDown(e) {
      if (!enabled || destroyed || activePointer != null) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      const pt = pointOf(e);
      pushUndo();
      if (tool === 'fill') {
        floodFill(pt.x, pt.y, color);
        markDirty();
        return;
      }
      activePointer = e.pointerId;
      try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
      lastPt = pt;
      c2d.save();
      c2d.lineCap = 'round';
      c2d.lineJoin = 'round';
      c2d.strokeStyle = tool === 'eraser' ? '#FFFFFF' : color;
      c2d.fillStyle = c2d.strokeStyle;
      c2d.lineWidth = tool === 'eraser' ? width * 1.8 : width;
      c2d.beginPath();
      c2d.arc(pt.x, pt.y, c2d.lineWidth / 2, 0, Math.PI * 2);
      c2d.fill();
      c2d.restore();
      markDirty();
    }

    function onMove(e) {
      if (activePointer !== e.pointerId || !lastPt) return;
      e.preventDefault();
      const pt = pointOf(e);
      c2d.save();
      c2d.lineCap = 'round';
      c2d.lineJoin = 'round';
      c2d.strokeStyle = tool === 'eraser' ? '#FFFFFF' : color;
      c2d.lineWidth = tool === 'eraser' ? width * 1.8 : width;
      c2d.beginPath();
      c2d.moveTo(lastPt.x, lastPt.y);
      c2d.lineTo(pt.x, pt.y);
      c2d.stroke();
      c2d.restore();
      lastPt = pt;
      markDirty();
    }

    function onUp(e) {
      if (activePointer !== e.pointerId) return;
      activePointer = null;
      lastPt = null;
      try { canvas.releasePointerCapture(e.pointerId); } catch (err) {}
    }

    function onClick(e) {
      if (!enabled) return;
      const t = e.target.closest('[data-gp-tool]');
      if (t) {
        tool = t.dataset.gpTool;
        root.querySelectorAll('[data-gp-tool]').forEach(b => b.classList.toggle('active', b === t));
        return;
      }
      const w = e.target.closest('[data-gp-width]');
      if (w) {
        width = Number(w.dataset.gpWidth) || WIDTHS[1];
        root.querySelectorAll('[data-gp-width]').forEach(b => b.classList.toggle('active', b === w));
        return;
      }
      const c = e.target.closest('[data-gp-color]');
      if (c) {
        color = c.dataset.gpColor;
        if (tool === 'eraser') {
          tool = 'brush';
          root.querySelectorAll('[data-gp-tool]').forEach(b => b.classList.toggle('active', b.dataset.gpTool === 'brush'));
        }
        root.querySelectorAll('[data-gp-color]').forEach(b => b.classList.toggle('active', b === c));
        const custom = root.querySelector('[data-gp-custom]');
        if (custom) custom.value = color;
        return;
      }
      const act = e.target.closest('[data-gp-act]');
      if (!act) return;
      if (act.dataset.gpAct === 'undo') {
        if (undoStack.length) {
          c2d.putImageData(undoStack.pop(), 0, 0);
          markDirty();
        }
      } else if (act.dataset.gpAct === 'clear') {
        pushUndo();
        fillWhite();
        hasInk = false;
        dirty = true;
        if (typeof opts.onChange === 'function') opts.onChange();
      } else if (act.dataset.gpAct === 'onion' && onionEl) {
        onionVisible = !onionVisible;
        onionEl.hidden = !onionVisible;
        act.classList.toggle('active', onionVisible);
      }
    }

    function onInput(e) {
      if (e.target.matches('[data-gp-custom]')) {
        color = e.target.value;
        if (tool === 'eraser') {
          tool = 'brush';
          root.querySelectorAll('[data-gp-tool]').forEach(b => b.classList.toggle('active', b.dataset.gpTool === 'brush'));
        }
        root.querySelectorAll('[data-gp-color]').forEach(b => b.classList.remove('active'));
      }
    }

    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
    root.addEventListener('click', onClick);
    root.addEventListener('input', onInput);

    return {
      isDirty: () => dirty,
      clearDirty: () => { dirty = false; },
      hasInk: () => hasInk,
      exportImage: () => hasInk ? exportCanvasCompressed(canvas) : null,
      setEnabled(on) {
        enabled = !!on && !destroyed;
        canvas.style.pointerEvents = enabled ? 'auto' : 'none';
        const tb = root.querySelector('.gp-toolbar');
        if (tb) tb.style.opacity = enabled ? '1' : '0.45';
      },
      destroy() {
        destroyed = true;
        canvas.removeEventListener('pointerdown', onDown);
        canvas.removeEventListener('pointermove', onMove);
        canvas.removeEventListener('pointerup', onUp);
        canvas.removeEventListener('pointercancel', onUp);
        root.removeEventListener('click', onClick);
        root.removeEventListener('input', onInput);
      }
    };
  }

  /* ---------------- Album PNG exporter + shared modal viewer ---------------- */
  async function downloadAlbumPNG(chain, mode) {
    if (!chain || !Array.isArray(chain.items)) return;
    const items = chain.items;
    const W = 680;
    const pad = 20;
    const isExquisite = mode === 'exquisite';

    if (isExquisite) {
      const draws = items.filter(it => it.type === 'drawing' && !it.blank && it.image);
      const imgs = await Promise.all(draws.map(d => loadImg(d.image).catch(() => null)));
      const valid = imgs.filter(Boolean);
      const rowH = 260;
      const out = document.createElement('canvas');
      out.width = W;
      out.height = 80 + Math.max(1, valid.length) * rowH + pad;
      const c = out.getContext('2d');
      c.fillStyle = '#0F1526'; c.fillRect(0, 0, out.width, out.height);
      c.fillStyle = '#F4F6FF'; c.font = 'bold 24px sans-serif';
      c.fillText(`Cadáver Exquisito · Álbum de ${chain.originName}`, pad, 46);
      valid.forEach((img, i) => {
        c.drawImage(img, pad, 70 + i * rowH, W - pad * 2, rowH);
      });
      const a = document.createElement('a');
      a.download = `pixelverse-cadaver-${String(chain.originName || 'album').toLowerCase()}.png`;
      a.href = out.toDataURL('image/png');
      a.click();
      return;
    }

    const rowHeights = items.map(it => it.type === 'drawing' ? 300 : 88);
    const totalH = 84 + rowHeights.reduce((a, b) => a + b + 14, 0) + pad;
    const out = document.createElement('canvas');
    out.width = W; out.height = totalH;
    const c = out.getContext('2d');
    c.fillStyle = '#0F1526'; c.fillRect(0, 0, W, totalH);
    c.fillStyle = '#F4F6FF'; c.font = 'bold 24px sans-serif';
    c.fillText(`PIXELVERSE · Álbum de ${chain.originName} (${MODE_LABEL[mode] || mode})`, pad, 46);

    let y = 76;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const h = rowHeights[i];
      c.fillStyle = '#182038';
      c.fillRect(pad, y, W - pad * 2, h);
      c.fillStyle = '#2AD4E8'; c.font = 'bold 14px sans-serif';
      c.fillText(`${i + 1}. ${it.name || ''}${it.section ? ' · ' + it.section : ''}`, pad + 14, y + 24);
      if (it.type === 'drawing') {
        if (it.image) {
          try {
            const img = await loadImg(it.image);
            c.fillStyle = '#FFFFFF';
            c.fillRect(pad + 14, y + 36, 336, 252);
            c.drawImage(img, pad + 14, y + 36, 336, 252);
          } catch (e) {}
        } else {
          c.fillStyle = '#94A3B8'; c.font = '16px sans-serif';
          c.fillText('(en blanco)', pad + 14, y + 66);
        }
      } else {
        c.fillStyle = '#F4F6FF'; c.font = 'bold 20px sans-serif';
        c.fillText(it.blank ? '(en blanco)' : `"${it.text || ''}"`, pad + 14, y + 58);
      }
      y += h + 14;
    }
    const a = document.createElement('a');
    a.download = `pixelverse-album-${String(chain.originName || 'album').toLowerCase()}.png`;
    a.href = out.toDataURL('image/png');
    a.click();
  }

  function renderAlbumItemHTML(it) {
    if (it.type === 'drawing') {
      return `<div class="onl-tp-item is-drawing">
        <span class="onl-tp-item-kicker">${esc(it.section || 'DIBUJO')}${it.blank ? ' · EN BLANCO' : ''}</span>
        ${it.image
          ? `<img class="gp-album-img" src="${esc(it.image)}" alt="Dibujo de ${esc(it.name || '')}">`
          : (Array.isArray(it.lines) && it.lines.length ? `<div class="gp-album-legacy" data-legacy-lines="1"></div>` : `<div class="onl-tp-blank">Dibujo en blanco</div>`)}
        <span class="onl-tp-item-by">${icon('palette', 11)} ${esc(it.name || '')} <span class="onl-tp-pts ${it.points > 0 ? 'ok' : 'zero'}">+${fmt(it.points || 0)}</span></span>
      </div>`;
    }
    return `<div class="onl-tp-item ${it.kind === 'write_prompt' || it.kind === 'story_start' || it.kind === 'icebreaker_answer' ? 'is-prompt' : 'is-guess'}">
      <span class="onl-tp-item-kicker">${it.kind === 'icebreaker_answer' ? 'RESPUESTA INICIAL' : (it.kind === 'write_prompt' ? 'FRASE INICIAL' : (it.kind === 'story_start' ? 'INICIO DE HISTORIA' : (it.kind === 'story_continue' ? 'CONTINUACIÓN' : 'ADIVINANZA')))}</span>
      ${it.question ? `<span class="gp-album-q">${esc(it.question)}</span>` : ''}
      <b class="onl-tp-item-text">${it.blank ? '— (en blanco)' : '«' + esc(it.text || '') + '»'}</b>
      <span class="onl-tp-item-by">${icon('user', 11)} ${esc(it.name || '')} <span class="onl-tp-pts ${it.points >= 300 ? 'hot' : (it.points > 0 ? 'ok' : 'zero')}">+${fmt(it.points || 0)}</span></span>
    </div>`;
  }

  PV.openTelephoneAlbumsModal = function (bundle) {
    if (!bundle || !Array.isArray(bundle.chains)) return;
    let idx = 0;
    const m = PV.modal({
      title: 'Álbumes de la partida',
      body: '<div id="gp-saved-modal"></div>',
      actions: [{ label: 'Cerrar', cls: 'btn-ghost' }]
    });
    const root = m.el.querySelector('#gp-saved-modal');
    function draw() {
      const ch = bundle.chains[idx] || bundle.chains[0];
      root.innerHTML = `<div class="row" style="margin-bottom:12px">
        ${bundle.chains.map((c, i) => `<button type="button" class="chip ${i === idx ? 'active' : ''}" data-saved-alb="${i}">${esc(c.originName)}</button>`).join('')}
        <button type="button" class="btn btn-primary btn-sm" style="margin-left:auto" data-saved-dl>Descargar PNG</button>
      </div>
      <div class="onl-tp-chain-items">${(ch.items || []).map(renderAlbumItemHTML).join('')}</div>`;
    }
    root.addEventListener('click', e => {
      const b = e.target.closest('[data-saved-alb]');
      if (b) { idx = Number(b.dataset.savedAlb); draw(); return; }
      if (e.target.closest('[data-saved-dl]')) downloadAlbumPNG(bundle.chains[idx], bundle.mode);
    });
    draw();
  };

  /* ---------------- Online Game View ---------------- */
  PV.registerOnlineGame('telephone', function (ctx) {
    const el = ctx.mountEl;
    el.innerHTML = `<div class="onl-tp">
      <div class="onl-tp-head">
        <div class="onl-round-pill">TURNO <b data-tp-step>—</b>/<span data-tp-total>—</span></div>
        <span class="rm-mode-pill on" data-tp-mode>NORMAL</span>
        <div class="onl-tp-kind" data-tp-kind>—</div>
        <div class="onl-timer" data-tp-timer-wrap><span>TIEMPO</span><b data-tp-timer>—</b></div>
      </div>
      <div class="onl-stop-phase" data-tp-phase></div>
      <div data-tp-body><div class="onl-loading">${icon('clock', 16)} PREPARANDO ÁLBUMES…</div></div>
    </div>`;

    const q = sel => el.querySelector(sel);
    const stepEl = q('[data-tp-step]'), totalEl = q('[data-tp-total]');
    const modeEl = q('[data-tp-mode]'), kindEl = q('[data-tp-kind]');
    const timerEl = q('[data-tp-timer]'), timerWrap = q('[data-tp-timer-wrap]'), phaseEl = q('[data-tp-phase]');
    const body = q('[data-tp-body]');

    let state = null, bodyKey = '', destroyed = false;
    let activePad = null, animTimer = 0, animFps = 3, animPlaying = true, animIdx = 0;
    let draftTimer = 0, guessDraftTimer = 0, pendingSubmit = false;
    let revealKey = '';

    function killBody() {
      if (draftTimer) { clearInterval(draftTimer); draftTimer = 0; }
      if (guessDraftTimer) { clearTimeout(guessDraftTimer); guessDraftTimer = 0; }
      if (animTimer) { clearInterval(animTimer); animTimer = 0; }
      if (activePad) { try { activePad.destroy(); } catch (e) {} activePad = null; }
      pendingSubmit = false;
    }

    function promptForWriting(s) {
      const inp = (s.you && s.you.input) || {};
      const meta = s.stepMeta || {};
      const k = s.stepKind;
      if (k === 'icebreaker_answer') {
        return { kicker: 'ROMPEHIELOS · PREGUNTA INICIAL', title: meta.question || '¿Qué se te ocurre hoy?', note: 'Responde libremente: el siguiente jugador tendrá que dibujar tu respuesta.' };
      }
      if (k === 'write_prompt') {
        return { kicker: 'TU FRASE INICIAL', title: 'Escribe una frase creativa o divertida', note: '¡No hay palabras fijas! Tú decides qué tendrá que dibujar el siguiente jugador.' };
      }
      if (k === 'story_start') {
        return { kicker: 'INICIO DE HISTORIA', title: 'Comienza la primera frase de tu historia', note: 'El siguiente jugador solo leerá esta frase y continuará el relato.' };
      }
      if (k === 'story_continue') {
        return { kicker: 'CONTINÚA LA HISTORIA', title: inp.type === 'drawing' ? 'Mira esta ilustración y continúa el relato' : 'Lee la frase anterior y continúa', note: 'Solo ves el último paso. ¡Deja volar tu imaginación!', text: inp.type === 'text' ? inp.text : '' };
      }
      return { kicker: '¿QUÉ ES ESTE DIBUJO?', title: 'Adivina lo que ves', note: 'Escribe lo que representa este dibujo para pasárselo al siguiente jugador.' };
    }

    function buildWriting(s) {
      const inp = (s.you && s.you.input) || {};
      const info = promptForWriting(s);
      const draft = (s.you && s.you.draftText) || '';
      const hasPrevDraw = inp.type === 'drawing';
      const hostSkip = s.isHost && s.endsAt == null
        ? `<button class="btn btn-ghost btn-sm" type="button" data-tp-force>Avanzar turno (Host)</button>` : '';

      body.innerHTML = `<div class="onl-tp-guessing">
        <div class="onl-tp-challenge">
          <div class="onl-dg-kicker">${icon('spark', 14)} ${esc(info.kicker)}</div>
          <b class="onl-tp-challenge-text">${esc(info.title)}</b>
          ${info.text ? `<div class="gp-prev-quote">«${esc(info.text)}»</div>` : ''}
          <p class="onl-phase-note">${esc(info.note)}</p>
        </div>
        ${hasPrevDraw ? (inp.blank || (!inp.image && !(inp.lines && inp.lines.length))
          ? `<div class="onl-tp-blank">${icon('palette', 15)} El dibujo anterior quedó en blanco. Escribe una frase divertida para continuar.</div>`
          : (inp.image
            ? `<div class="gp-ref-box"><img src="${esc(inp.image)}" alt="Dibujo anterior"></div>`
            : `<div class="gp-ref-box"><canvas class="gp-legacy-prev" width="${LOGICAL_W}" height="${LOGICAL_H}"></canvas></div>`)) : ''}
        <div class="onl-tp-answer-row">
          <input class="onl-dg-input" data-tp-text-input type="text" maxlength="90" value="${esc(draft)}" placeholder="Escribe aquí…" autocomplete="off" spellcheck="true">
          <button class="btn btn-primary" type="button" data-tp-text-btn>${icon('check', 15)} Enviar</button>
        </div>
        <div class="onl-dg-feedback ok" data-tp-sent hidden></div>
        ${hostSkip}
      </div>`;

      const leg = body.querySelector('.gp-legacy-prev');
      if (leg && inp.lines) drawLegacyLinesToCtx(leg.getContext('2d'), inp.lines);
      syncWriting(s);
    }

    function syncWriting(s) {
      const inp = body.querySelector('[data-tp-text-input]');
      const btn = body.querySelector('[data-tp-text-btn]');
      const sent = body.querySelector('[data-tp-sent]');
      const submitted = !!(s.you && s.you.submitted);
      const draft = (s.you && s.you.draftText) || '';
      if (inp) {
        if (document.activeElement !== inp && draft) inp.value = draft;
        inp.disabled = submitted || pendingSubmit;
      }
      if (btn) {
        btn.disabled = submitted || pendingSubmit;
        btn.innerHTML = submitted ? icon('check', 15) + ' Enviado' : icon('check', 15) + ' Enviar';
      }
      if (sent) {
        sent.hidden = !submitted;
        if (submitted) sent.innerHTML = `${icon('check', 14)} ¡Listo! Esperando a los demás jugadores…`;
      }
    }

    function promptForDrawing(s) {
      const inp = (s.you && s.you.input) || {};
      const meta = s.stepMeta || {};
      switch (s.stepKind) {
        case 'free_draw': return { kicker: 'IMITACIÓN · DIBUJO LIBRE', title: 'Dibuja lo que quieras', note: 'El siguiente jugador intentará copiar tu dibujo.' };
        case 'copy_draw': return { kicker: 'IMITACIÓN · COPIA EL DIBUJO', title: 'Reproduce la imagen de referencia', note: '¡Date prisa! Cada turno tiene menos tiempo.' };
        case 'anim_first': return { kicker: 'ANIMACIÓN · FOTOGRAMA 1', title: 'Dibuja la primera escena', note: 'El siguiente jugador usará tu dibujo como guía fantasma para animarlo.' };
        case 'anim_frame': return { kicker: 'ANIMACIÓN · SIGUIENTE FOTOGRAMA', title: 'Mueve ligeramente la escena', note: 'El dibujo anterior aparece detrás como capa fantasma (onion skin).' };
        case 'exquisite_section': return { kicker: `CADÁVER EXQUISITO · ${(meta.section || 'SECCIÓN').toUpperCase()}`, title: `Dibuja: ${meta.section || 'la siguiente parte'}`, note: meta.guideEdge ? 'Solo ves la franja inferior del dibujo anterior como guía de conexión.' : '¡Dibuja hasta el borde inferior para que el siguiente pueda continuar!' };
        case 'complement_start': return { kicker: 'COMPLEMENTAR · INICIO', title: 'Empieza un dibujo incompleto', note: 'Deja espacio para que el siguiente jugador lo termine sobre el mismo lienzo.' };
        case 'complement_continue': return { kicker: 'COMPLEMENTAR · CONTINÚA', title: 'Continúa y mejora el dibujo', note: 'Tu lienzo ya contiene el trazo del jugador anterior.' };
        case 'missing_draw': return { kicker: 'FALTA UNA PARTE · ESCENA', title: 'Dibuja una escena completa', note: 'Se ocultará una parte para que el siguiente jugador la complete.' };
        case 'missing_complete': return { kicker: 'FALTA UNA PARTE · COMPLETA', title: 'Rellena la zona borrada', note: 'Observa lo que queda y completa la parte que falta.' };
        case 'story_illustrate': return { kicker: 'HISTORIA · ILUSTRA', title: inp.text ? `«${inp.text}»` : 'Ilustra la historia', note: 'Dibuja este momento del relato.' };
        default: return { kicker: 'DIBUJA ESTA FRASE', title: inp.text ? `«${inp.text}»` : 'Dibuja la idea recibida', note: 'El siguiente jugador intentará adivinar qué dibujaste.' };
      }
    }

    function buildDrawing(s) {
      const inp = (s.you && s.you.input) || {};
      const meta = s.stepMeta || {};
      const info = promptForDrawing(s);
      const prevImg = inp.type === 'drawing' ? inp.image : null;
      const hostSkip = s.isHost && s.endsAt == null
        ? `<button class="btn btn-ghost btn-sm" type="button" data-tp-force>Avanzar turno (Host)</button>` : '';

      body.innerHTML = `<div class="onl-tp-drawing">
        <div class="onl-tp-challenge">
          <div class="onl-dg-kicker">${icon('palette', 14)} ${esc(info.kicker)}</div>
          <b class="onl-tp-challenge-text">${esc(info.title)}</b>
          <p class="onl-phase-note">${esc(info.note)}</p>
        </div>
        ${meta.copyRef && prevImg ? `<div class="gp-copy-grid">
          <div class="gp-ref-box"><span class="gp-ref-label">Referencia</span><img src="${esc(prevImg)}" alt="Dibujo a copiar"></div>
          <div data-gp-mount></div>
        </div>` : `<div data-gp-mount></div>`}
        <div class="onl-tp-submit-row">
          <button class="btn btn-primary" type="button" data-tp-draw-submit>${icon('check', 15)} Enviar dibujo</button>
          ${hostSkip}
        </div>
      </div>`;

      activePad = createGarticPad(body.querySelector('[data-gp-mount]'), {
        draftImage: s.you && s.you.workImage,
        draftLines: s.you && s.you.workLines,
        onionSkinImage: meta.onionSkin ? prevImg : null,
        guideStripImage: meta.guideEdge ? prevImg : null,
        baseImage: (meta.preloadedCanvas || meta.maskZone) ? prevImg : null,
        maskZone: meta.maskZone || null,
        disabled: !!(s.you && s.you.submitted)
      });

      draftTimer = setInterval(async () => {
        if (destroyed || !activePad || !activePad.isDirty() || !state || state.phase !== 'drawing') return;
        if (state.you && state.you.submitted) return;
        const img = activePad.exportImage();
        activePad.clearDirty();
        await ctx.action('draft_drawing', { image: img || '' }, { silent: true });
      }, DRAFT_EVERY_MS);

      syncDrawing(s);
    }

    function syncDrawing(s) {
      const submitted = !!(s.you && s.you.submitted);
      if (activePad) activePad.setEnabled(!submitted && !pendingSubmit);
      const btn = body.querySelector('[data-tp-draw-submit]');
      if (btn) {
        btn.disabled = submitted || pendingSubmit;
        btn.innerHTML = pendingSubmit ? icon('clock', 15) + ' Enviando…' : (submitted ? icon('check', 15) + ' Enviado · Esperando' : icon('check', 15) + ' Enviar dibujo');
      }
    }

    /* ---------------- Album Presentation (NO forced timer; host controls) ---------------- */
    function renderReveal(s) {
      const chains = Array.isArray(s.chains) ? s.chains : [];
      const rev = s.reveal || { album: 0, step: 0, totalAlbums: chains.length, totalStepsInAlbum: 0 };
      const curIdx = Math.max(0, Math.min(chains.length - 1, rev.album || 0));
      const chain = chains[curIdx];
      if (!chain) return;

      // Save full albums so the room finish screen can offer View/Download afterwards
      PV._lastTelephoneAlbums = { roomCode: ctx.roomCode, matchId: ctx.matchId, mode: s.mode, chains };

      const visibleCount = Math.min(chain.items.length, (rev.step || 0) + 1);
      const visibleItems = chain.items.slice(0, visibleCount);
      const isLastStep = visibleCount >= chain.items.length;
      const isLastAlbum = curIdx >= chains.length - 1;
      const key = `${curIdx}:${visibleCount}:${s.mode}:${s.isHost ? 'h' : 'g'}`;
      if (key === revealKey) return;
      revealKey = key;

      if (animTimer) { clearInterval(animTimer); animTimer = 0; }

      const animFrames = s.mode === 'animation'
        ? chain.items.filter(it => it.type === 'drawing' && !it.blank && it.image).map(it => it.image)
        : [];
      const exquisiteImgs = s.mode === 'exquisite' && isLastStep
        ? chain.items.filter(it => it.type === 'drawing' && !it.blank && it.image)
        : [];

      const hostControls = s.isHost
        ? `<div class="stop-host-bar">
            <button type="button" class="btn btn-ghost btn-sm" data-rev-act="reveal_prev" ${curIdx === 0 && visibleCount <= 1 ? 'disabled' : ''}>← Anterior</button>
            <button type="button" class="btn btn-primary btn-sm" data-rev-act="reveal_next">${!isLastStep ? 'Siguiente paso →' : (!isLastAlbum ? 'Siguiente álbum →' : 'Finalizar presentación →')}</button>
            ${!isLastStep ? `<button type="button" class="btn btn-ghost btn-sm" data-rev-act="reveal_all_steps">Mostrar todo el álbum</button>` : ''}
            <button type="button" class="btn btn-ghost btn-sm" data-rev-act="finish_reveal">Finalizar ahora</button>
          </div>`
        : `<p class="onl-phase-note">Esperando a que el anfitrión (<b>${esc(s.hostName || 'Anfitrión')}</b>) avance la presentación.</p>`;

      body.innerHTML = `<div class="onl-tp-reveal">
        <div class="stop-cat-tabs">
          ${chains.map((c, i) => `<button type="button" class="chip ${i === curIdx ? 'active' : ''}" ${s.isHost ? `data-rev-album="${i}"` : 'disabled'}>Álbum ${i + 1}: ${esc(c.originName)}</button>`).join('')}
          <button type="button" class="btn btn-ghost btn-sm" style="margin-left:auto" data-rev-dl>Descargar álbum (PNG)</button>
        </div>
        <section class="onl-tp-chain">
          <header class="onl-tp-chain-head">
            <span class="onl-ava" style="padding:0">${PV.avatar({ avatar: chain.originAvatar || 'astro' })}</span>
            <b>ÁLBUM DE ${esc(chain.originName || 'JUGADOR')}</b>
            <span class="onl-tp-chain-count">PASO ${visibleCount}/${chain.items.length}</span>
          </header>
          ${animFrames.length >= 2 ? `<div class="gp-anim-player">
            <img class="gp-anim-img" data-anim-img src="${esc(animFrames[0])}" alt="Animación en bucle">
            <div class="row">
              <button type="button" class="btn btn-primary btn-sm" data-anim-toggle>${animPlaying ? '⏸ Pausar' : '▶ Reproducir'}</button>
              <label class="muted" style="font-size:12px">FPS <select data-anim-fps>
                ${[2, 3, 5, 8].map(f => `<option value="${f}" ${f === animFps ? 'selected' : ''}>${f}</option>`).join('')}
              </select></label>
            </div>
          </div>` : ''}
          ${exquisiteImgs.length >= 2 ? `<div class="gp-exquisite-stitch">
            <span class="gp-ref-label">Cadáver Exquisito completo</span>
            ${exquisiteImgs.map(it => `<img src="${esc(it.image)}" alt="${esc(it.section || '')}">`).join('')}
          </div>` : ''}
          <div class="onl-tp-chain-items">${visibleItems.map(renderAlbumItemHTML).join('')}</div>
        </section>
        ${hostControls}
      </div>`;

      // Render legacy line-based drawings if any
      const legacyHolders = body.querySelectorAll('[data-legacy-lines]');
      let lh = 0;
      for (const it of visibleItems) {
        if (it.type === 'drawing' && !it.image && Array.isArray(it.lines) && it.lines.length) {
          const holder = legacyHolders[lh++];
          if (holder) {
            const cv = document.createElement('canvas');
            cv.width = LOGICAL_W; cv.height = LOGICAL_H;
            cv.className = 'gp-album-img';
            drawLegacyLinesToCtx(cv.getContext('2d'), it.lines);
            holder.appendChild(cv);
          }
        }
      }

      if (animFrames.length >= 2) {
        const startAnim = () => {
          if (animTimer) clearInterval(animTimer);
          const imgEl = body.querySelector('[data-anim-img]');
          if (!imgEl || !animPlaying) return;
          animTimer = setInterval(() => {
            if (destroyed || !imgEl.isConnected) { clearInterval(animTimer); animTimer = 0; return; }
            animIdx = (animIdx + 1) % animFrames.length;
            imgEl.src = animFrames[animIdx];
          }, Math.round(1000 / animFps));
        };
        startAnim();
      }
    }

    function update(s) {
      if (destroyed || !s) return;
      state = s;
      const phase = s.phase;
      stepEl.textContent = s.displayStep != null ? String(s.displayStep) : '—';
      totalEl.textContent = s.totalSteps != null ? String(s.totalSteps) : '—';
      modeEl.textContent = (MODE_LABEL[s.mode] || s.mode || 'Normal').toUpperCase();
      kindEl.textContent = phase === 'drawing' ? 'DIBUJANDO' : (phase === 'writing' ? 'ESCRIBIENDO' : 'PRESENTACIÓN');
      kindEl.className = 'onl-tp-kind is-' + (phase === 'writing' ? 'guessing' : phase);
      phaseEl.textContent = phase === 'reveal'
        ? 'PRESENTACIÓN DE ÁLBUMES · controlada por el anfitrión (sin reloj)'
        : (phase === 'drawing' ? 'DIBUJA Y PULSA ENVIAR' : 'ESCRIBE TU FRASE O RESPUESTA Y PULSA ENVIAR');

      const key = phase === 'reveal' ? 'reveal' : (phase + ':' + s.step + ':' + s.mode);
      if (key !== bodyKey) {
        killBody();
        revealKey = '';
        bodyKey = key;
        if (phase === 'drawing') buildDrawing(s);
        else if (phase === 'writing') buildWriting(s);
      }
      if (phase === 'drawing') syncDrawing(s);
      else if (phase === 'writing') syncWriting(s);
      else if (phase === 'reveal') renderReveal(s);
      updateTimer();
    }

    function updateTimer() {
      if (destroyed || !state) return;
      if (state.endsAt == null) {
        timerEl.textContent = '∞';
        timerWrap.classList.remove('warn');
        timerWrap.classList.add('reveal');
        return;
      }
      timerWrap.classList.remove('reveal');
      const ms = ctx.remaining(state.endsAt);
      timerEl.textContent = clock(ms);
      timerWrap.classList.toggle('warn', ms <= 5000 && ms > 0);
    }

    /* ---------------- events ---------------- */
    async function submitText() {
      if (destroyed || pendingSubmit || !state || state.phase !== 'writing') return;
      const inp = body.querySelector('[data-tp-text-input]');
      const text = inp ? inp.value.trim() : '';
      if (!text) { if (inp) inp.focus(); return; }
      if (guessDraftTimer) { clearTimeout(guessDraftTimer); guessDraftTimer = 0; }
      pendingSubmit = true;
      syncWriting(state);
      await ctx.action('submit_text', { text });
      pendingSubmit = false;
      if (state && state.phase === 'writing') syncWriting(state);
    }

    async function submitDrawing() {
      if (destroyed || pendingSubmit || !state || state.phase !== 'drawing' || !activePad) return;
      pendingSubmit = true;
      syncDrawing(state);
      const image = activePad.exportImage();
      const r = await ctx.action('submit_drawing', image ? { image } : { blank: true });
      pendingSubmit = false;
      if (r.ok && activePad) activePad.clearDirty();
      if (state && state.phase === 'drawing') syncDrawing(state);
    }

    function onBodyClick(e) {
      if (e.target.closest('[data-tp-text-btn]')) { submitText(); return; }
      if (e.target.closest('[data-tp-draw-submit]')) { submitDrawing(); return; }
      if (e.target.closest('[data-tp-force]')) { ctx.action('force_advance', {}); return; }
      const revAct = e.target.closest('[data-rev-act]');
      if (revAct && !revAct.disabled) { ctx.sfx('click'); ctx.action(revAct.dataset.revAct, {}); return; }
      const revAlb = e.target.closest('[data-rev-album]');
      if (revAlb && !revAlb.disabled) { ctx.sfx('click'); ctx.action('reveal_album', { index: Number(revAlb.dataset.revAlbum) }); return; }
      if (e.target.closest('[data-rev-dl]') && state && state.chains) {
        const idx = (state.reveal && state.reveal.album) || 0;
        downloadAlbumPNG(state.chains[idx], state.mode);
        return;
      }
      if (e.target.closest('[data-anim-toggle]')) {
        animPlaying = !animPlaying;
        revealKey = '';
        if (state) renderReveal(state);
      }
    }

    function onBodyKey(e) {
      if (e.key === 'Enter' && e.target.closest('[data-tp-text-input]') && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        submitText();
      }
    }

    function onBodyInput(e) {
      if (e.target.closest('[data-tp-text-input]')) {
        if (guessDraftTimer) clearTimeout(guessDraftTimer);
        const val = e.target.value;
        guessDraftTimer = setTimeout(() => {
          guessDraftTimer = 0;
          if (!destroyed && state && state.phase === 'writing' && !(state.you && state.you.submitted)) {
            ctx.action('draft_text', { text: val.slice(0, 90) }, { silent: true });
          }
        }, 650);
      }
    }

    function onBodyChange(e) {
      if (e.target.matches('[data-anim-fps]')) {
        animFps = Number(e.target.value) || 3;
        revealKey = '';
        if (state) renderReveal(state);
      }
    }

    body.addEventListener('click', onBodyClick);
    body.addEventListener('keydown', onBodyKey);
    body.addEventListener('input', onBodyInput);
    body.addEventListener('change', onBodyChange);
    const tick = setInterval(updateTimer, 200);

    return {
      update,
      destroy() {
        if (destroyed) return;
        destroyed = true;
        clearInterval(tick);
        body.removeEventListener('click', onBodyClick);
        body.removeEventListener('keydown', onBodyKey);
        body.removeEventListener('input', onBodyInput);
        body.removeEventListener('change', onBodyChange);
        killBody();
      }
    };
  });
})();
