/* PIXELVERSE — shared helpers for on-demand minigame modules */
(function () {
  'use strict';
  const K = (window.PV_GAMEKIT = window.PV_GAMEKIT || {});

  K.rand = (a, b) => a + Math.random() * (b - a);
  K.clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  K.setupCanvas = function (container, W, H) {
    container.innerHTML = '';
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    container.appendChild(c);
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    return { c, ctx };
  };

  K.pointer = function (c, W, H, e) {
    const r = c.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width * W, y: (e.clientY - r.top) / r.height * H };
  };
})();
