/* PIXELVERSE — lightweight Arcade Astral interaction effects */
(function () {
  'use strict';

  const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const disabled = () => document.body.classList.contains('no-anim') ||
    document.body.classList.contains('perf-mode') ||
    window.matchMedia('(pointer: coarse)').matches ||
    window.matchMedia('(hover: none)').matches;

  const TILT_SELECTOR = '.gamecard, .poster-card, .spotlight-tile, .event-card, .podium-card, .rm-podium-slot, .profile-hero .avatar-frame, .hero-stage';
  const GLARE_SELECTOR = '.gamecard, .poster-card, .spotlight-tile, .event-card, .podium-card';

  let webglSupport;
  function supportsWebGL() {
    if (webglSupport !== undefined) return webglSupport;
    try {
      const c = document.createElement('canvas');
      webglSupport = !!(window.WebGLRenderingContext && (c.getContext('webgl') || c.getContext('experimental-webgl')));
    } catch (e) { webglSupport = false; }
    return webglSupport;
  }

  function fallbackRipple(host, x, y) {
    const r = document.createElement('span');
    r.className = 'astral-ripple-fallback';
    r.style.left = x + 'px';
    r.style.top = y + 'px';
    host.appendChild(r);
    r.addEventListener('animationend', () => r.remove(), { once: true });
  }

  function webglRipple(host, x, y) {
    const canvas = document.createElement('canvas');
    canvas.className = 'astral-ripple-webgl';
    const rect = host.getBoundingClientRect();
    canvas.width = Math.max(1, Math.round(rect.width));
    canvas.height = Math.max(1, Math.round(rect.height));
    host.appendChild(canvas);
    const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: false });
    if (!gl) { canvas.remove(); fallbackRipple(host, x, y); return; }

    const vertex = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
    const fragment = 'precision mediump float;uniform vec2 r;uniform vec2 o;uniform float t;void main(){vec2 q=(gl_FragCoord.xy-o)/r.x;float d=length(q);float ring=smoothstep(.018,.0,abs(d-t*.035));float fade=smoothstep(.72,.0,t)*0.22;gl_FragColor=vec4(.35,.91,1.,ring*fade);}';
    function shader(type, source) {
      const s = gl.createShader(type); gl.shaderSource(s, source); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) return null;
      return s;
    }
    const vs = shader(gl.VERTEX_SHADER, vertex), fs = shader(gl.FRAGMENT_SHADER, fragment);
    if (!vs || !fs) { canvas.remove(); fallbackRipple(host, x, y); return; }
    const program = gl.createProgram();
    gl.attachShader(program, vs); gl.attachShader(program, fs); gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { canvas.remove(); fallbackRipple(host, x, y); return; }
    gl.useProgram(program);
    const buffer = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1,1,-1,-1,1,-1,1,1,-1,1,1]), gl.STATIC_DRAW);
    const p = gl.getAttribLocation(program, 'p'); gl.enableVertexAttribArray(p); gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    const resolution = gl.getUniformLocation(program, 'r');
    const origin = gl.getUniformLocation(program, 'o');
    const time = gl.getUniformLocation(program, 't');
    gl.uniform2f(resolution, rect.width, rect.height);
    gl.uniform2f(origin, x, rect.height - y);
    const start = performance.now();
    function frame(now) {
      const elapsed = (now - start) / 1000;
      gl.uniform1f(time, elapsed);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      if (elapsed < 0.72) requestAnimationFrame(frame); else canvas.remove();
    }
    requestAnimationFrame(frame);
  }

  function bindRipple(target) {
    if (!target || target.dataset.astralRipple) return;
    target.dataset.astralRipple = '1';
    target.classList.add('astral-ripple');
  }

  document.addEventListener('click', e => {
    if (reduced() || disabled()) return;
    const target = e.target.closest('.btn, .icon-btn, .nav-link, .quick, .gamecard-cta');
    if (!target) return;
    bindRipple(target);
    const rect = target.getBoundingClientRect();
    const x = e.clientX ? e.clientX - rect.left : rect.width / 2;
    const y = e.clientY ? e.clientY - rect.top : rect.height / 2;
    if (target.querySelector(':scope > .astral-ripple-webgl, :scope > .astral-ripple-fallback')) {
      target.querySelectorAll(':scope > .astral-ripple-webgl, :scope > .astral-ripple-fallback').forEach(n => n.remove());
    }
    if (supportsWebGL()) webglRipple(target, x, y); else fallbackRipple(target, x, y);
  });

  const boundCards = new WeakSet();
  function bindCard(card) {
    if (!card || boundCards.has(card)) return;
    boundCards.add(card);
    if (card.matches(GLARE_SELECTOR) && !card.querySelector(':scope > .holo-glare')) {
      const glare = document.createElement('span');
      glare.className = 'holo-glare';
      card.appendChild(glare);
    }
    card.classList.add('holo-card');
  }

  function initCards(root) {
    (root || document).querySelectorAll(TILT_SELECTOR).forEach(bindCard);
  }

  function tiltStrength(el) {
    if (el.matches('.hero-stage')) return [3.5, 4.5];
    if (el.matches('.spotlight-tile, .event-card')) return [4.5, 5.5];
    return [6.5, 8];
  }

  function resetTilt(card) {
    if (!card) return;
    card.style.setProperty('--tilt-rx', '0deg');
    card.style.setProperty('--tilt-ry', '0deg');
    const parallax = card.querySelector('.cover-img, .cover-sprite');
    if (parallax) {
      parallax.style.setProperty('--tilt-px', '0px');
      parallax.style.setProperty('--tilt-py', '0px');
    }
  }

  document.addEventListener('pointermove', e => {
    if (e.pointerType === 'touch' || reduced() || disabled()) return;
    const card = e.target.closest && e.target.closest(TILT_SELECTOR);
    if (!card) return;
    const rect = card.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = (e.clientX - rect.left) / rect.width - 0.5;
    const y = (e.clientY - rect.top) / rect.height - 0.5;
    if (Math.abs(x) > 0.65 || Math.abs(y) > 0.65) return;
    if (!card._tiltFrame) card._tiltFrame = requestAnimationFrame(() => {
      card._tiltFrame = 0;
      const [maxX, maxY] = tiltStrength(card);
      card.style.setProperty('--tilt-rx', (-y * maxX * 2).toFixed(2) + 'deg');
      card.style.setProperty('--tilt-ry', (x * maxY * 2).toFixed(2) + 'deg');
      card.style.setProperty('--glare-x', ((x + 0.5) * 100).toFixed(1) + '%');
      card.style.setProperty('--glare-y', ((y + 0.5) * 100).toFixed(1) + '%');
      const parallax = card.querySelector('.cover-img, .cover-sprite');
      if (parallax) {
        parallax.style.setProperty('--tilt-px', (x * 8).toFixed(1) + 'px');
        parallax.style.setProperty('--tilt-py', (y * 6).toFixed(1) + 'px');
      }
    });
  });

  document.addEventListener('pointerleave', e => {
    const card = e.target.closest && e.target.closest(TILT_SELECTOR);
    if (!card || (e.relatedTarget && card.contains(e.relatedTarget))) return;
    resetTilt(card);
  }, true);

  document.addEventListener('pointercancel', e => {
    const card = e.target.closest && e.target.closest(TILT_SELECTOR);
    resetTilt(card);
  }, true);

  const observer = new MutationObserver(mutations => {
    for (const m of mutations) {
      m.addedNodes.forEach(node => {
        if (!(node instanceof Element)) return;
        if (node.matches(TILT_SELECTOR)) bindCard(node);
        initCards(node);
      });
    }
  });

  function start() {
    initCards(document);
    observer.observe(document.getElementById('app') || document.body, { childList: true, subtree: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
