/* PIXELVERSE — PIXEL PUZZLES (puzzles) Online Client (2–8 players)
   Reuses PV_PUZZLES.createInteractiveBoard for both Cooperative (shared board,
   live teammate locks/moves, authoritative snaps) and Competitive Race modes. */
(function () {
  'use strict';
  const PV = window.PV;
  if (!PV || typeof PV.registerOnlineGame !== 'function') return;

  function ensurePuzzlesReady() {
    if (window.PV_PUZZLES && window.PV_PUZZLES_CATALOG) {
      return Promise.resolve({ PZ: window.PV_PUZZLES, CAT: window.PV_PUZZLES_CATALOG });
    }
    return PV.loadGame('puzzles').then(ok => {
      if (!ok || !window.PV_PUZZLES || !window.PV_PUZZLES_CATALOG) {
        throw new Error('No se pudo cargar PIXEL PUZZLES.');
      }
      return { PZ: window.PV_PUZZLES, CAT: window.PV_PUZZLES_CATALOG };
    });
  }

  PV.registerOnlineGame('puzzles', function createPuzzlesOnlineView(ctx) {
    const container = ctx.container;
    let destroyed = false;
    let board = null;
    let PZ = null;
    let CAT = null;
    let curState = ctx.state || null;
    let mountedKey = '';

    container.innerHTML = `<div class="pz-online-wrap">
      <div class="pz-online-bar">
        <div class="pz-online-mode" data-pzo-mode>COOPERATIVO</div>
        <div class="pz-online-players" data-pzo-players></div>
      </div>
      <div class="pz-online-board" data-pzo-board>
        <div class="pz-empty">Preparando rompecabezas…</div>
      </div>
    </div>`;

    const modeEl = container.querySelector('[data-pzo-mode]');
    const playersEl = container.querySelector('[data-pzo-players]');
    const boardHost = container.querySelector('[data-pzo-board]');

    function renderPlayersBar(st) {
      if (!st || !playersEl) return;
      const isRace = st.mode === 'competitive';
      if (modeEl) {
        modeEl.textContent = isRace ? '🏁 CARRERA COMPETITIVA' : '🤝 COOPERATIVO ONLINE';
        modeEl.className = 'pz-online-mode ' + (isRace ? 'is-race' : 'is-coop');
      }
      const list = Array.isArray(st.players) ? st.players : [];
      playersEl.innerHTML = list.map(pl => {
        const isMe = pl.userId === (ctx.me && ctx.me.id);
        const pct = Math.min(100, Math.round(((pl.placedCount || 0) / Math.max(1, st.pieceCount || 1)) * 100));
        return `<span class="pz-pl-chip ${isMe ? 'is-me' : ''} ${pl.connected === false ? 'is-off' : ''}">
          <b>${PV.esc(pl.name || 'JUGADOR')}</b>
          <em>${pl.placedCount || 0}${isRace ? '/' + st.pieceCount + ' (' + pct + '%)' : ' pzs'}</em>
        </span>`;
      }).join('');
    }

    async function mountBoard(st) {
      if (destroyed || !st || !PZ || !CAT) return;
      const key = `${st.mode}|${st.pieceCount}|${st.seed}|${st.imageId}|${st.customImage ? st.customImage.length : 0}`;
      if (mountedKey === key && board) return;
      mountedKey = key;

      if (board) { board.destroy(); board = null; }
      let sourceCanvas = null;
      let title = 'Imagen personalizada';
      if (st.customImage) {
        sourceCanvas = await PZ.dataUrlToImage(st.customImage).catch(() => null);
      }
      if (!sourceCanvas) {
        const item = CAT.byId(st.imageId || 'animales_fox');
        title = item.title;
        sourceCanvas = document.createElement('canvas');
        CAT.renderPuzzleImage(item, sourceCanvas, PZ.BOARD_W, PZ.BOARD_H);
      }
      if (destroyed) return;

      const isCoop = st.mode === 'coop';
      const nameLookup = Object.fromEntries((st.players || []).map(p => [p.userId, p.name]));

      board = PZ.createInteractiveBoard(boardHost, {
        sourceCanvas,
        pieceCount: st.pieceCount,
        seed: st.seed,
        title,
        rotationEnabled: !!st.rotationEnabled,
        onlineMode: st.mode,
        myUserId: ctx.me ? ctx.me.id : 'me',
        initialPieces: isCoop ? st.pieces : null,
        initialElapsedMs: st.elapsedMs || 0,
        externalClock: false,
        onGrab(piece) {
          if (isCoop) ctx.action('grab_piece', { pieceId: piece.id });
        },
        onMove(piece) {
          if (isCoop) {
            ctx.action('move_piece', { pieceId: piece.id, x: piece.x, y: piece.y, rot: piece.rot });
          }
        },
        onPlace(piece, snapped) {
          if (isCoop) {
            ctx.action('place_piece', { pieceId: piece.id, x: piece.x, y: piece.y, rot: piece.rot, snapped });
          }
        },
        onSnap(piece) {
          if (!isCoop) {
            ctx.action('place_piece', { pieceId: piece.id });
          }
          if (PV.sfx) PV.sfx('coin');
        }
      });

      if (isCoop && Array.isArray(st.pieces)) {
        board.applyRemotePieces(st.pieces, nameLookup);
      }
    }

    ensurePuzzlesReady()
      .then(mods => {
        if (destroyed) return;
        PZ = mods.PZ;
        CAT = mods.CAT;
        if (curState) {
          renderPlayersBar(curState);
          mountBoard(curState);
        }
      })
      .catch(err => {
        if (!destroyed && boardHost) {
          boardHost.innerHTML = `<div class="pz-empty">${PV.esc(err && err.message || 'No se pudo cargar el rompecabezas.')}</div>`;
        }
      });

    return {
      update(state) {
        if (destroyed || !state) return;
        curState = state;
        renderPlayersBar(state);
        if (!PZ || !CAT) return;
        if (!board) {
          mountBoard(state);
          return;
        }
        if (typeof state.elapsedMs === 'number' && Math.abs(state.elapsedMs) > 0) {
          board.setElapsed(state.elapsedMs);
        }
        if (state.mode === 'coop' && Array.isArray(state.pieces)) {
          const nameLookup = Object.fromEntries((state.players || []).map(p => [p.userId, p.name]));
          board.applyRemotePieces(state.pieces, nameLookup);
        }
      },
      onEvent(ev) {
        if (destroyed || !board || !ev) return;
        if (ev.type === 'puzzle_move') {
          board.applyRemoteMove(ev);
        }
      },
      destroy() {
        destroyed = true;
        if (board) { board.destroy(); board = null; }
      }
    };
  });
})();
