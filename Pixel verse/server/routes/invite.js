'use strict';
/* /r/:code — tiny Open Graph landing page for shared invite links (WhatsApp, Discord…)
   that redirects the browser to the SPA room view. */
const express = require('express');
const { normalizeCode, isValidCode } = require('../util/ids');
const { GAME_TITLES } = require('../util/validate');

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function inviteRoutes(roomManager, config) {
  const r = express.Router();
  const baseFrontend = String((config && config.frontendUrl) || '').replace(/\/+$/, '');

  r.get('/:code', (req, res) => {
    const code = normalizeCode(req.params.code);
    const valid = isValidCode(code);
    const snap = valid && roomManager ? roomManager.getSnapshot(code) : null;
    let title = 'Sala ' + (valid ? code : '') + ' — PIXELVERSE';
    let desc = 'Únete a una sala multijugador de PIXELVERSE y juega con amigos.';
    if (snap) {
      const game = GAME_TITLES[snap.gameId] || 'Minijuegos';
      const players = snap.players.filter(p => p.connected).length;
      title = 'Únete a la sala ' + code + ' de ' + game + ' — PIXELVERSE';
      desc = players + '/' + snap.maxPlayers + ' jugadores en la sala' + (snap.state === 'lobby' ? ' · esperando jugadores' : ' · partida en curso');
    }
    const target = (baseFrontend ? baseFrontend : '') + (valid ? '/#/room/' + code : '/#/rooms');
    res.setHeader('Cache-Control', 'no-store');
    res.type('html').send(`<!DOCTYPE html>
<html lang="es"><head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="PIXELVERSE">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta name="twitter:card" content="summary">
<meta name="theme-color" content="#05060e">
<meta http-equiv="refresh" content="0; url=${esc(target)}">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 8 8'%3E%3Crect width='8' height='8' fill='%2305060e'/%3E%3Crect x='1' y='1' width='2' height='2' fill='%2322e6ff'/%3E%3Crect x='5' y='5' width='2' height='2' fill='%23ff2bd6'/%3E%3C/svg%3E">
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#05060e;color:#e9edff;font-family:system-ui,sans-serif;text-align:center;padding:24px}a{color:#22e6ff;font-weight:700}</style>
</head><body>
<p>Abriendo la sala <b>${esc(code)}</b> de PIXELVERSE…</p>
<p><a href="${esc(target)}">Entrar ahora</a></p>
</body></html>`);
  });

  return r;
}

module.exports = { inviteRoutes };
