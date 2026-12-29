/* PIXELVERSE — SUPER MARIO BROS (mariobros) 2-Player Online Co-op Client
   Reuses js/games/mariobros.js (window.PV_MARIOBROS) with Socket.IO sync,
   smooth Mario/Luigi interpolation, remote fireballs, shared camera with bubble rescue,
   disconnect pause, and comfortable mobile/tablet touch controls. */
(function () {
  'use strict';
  const PV = window.PV;
  if (!PV || typeof PV.registerOnlineGame !== 'function') return;

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

  function ensureMarioLoaded() {
    if (window.PV_MARIOBROS) return Promise.resolve(window.PV_MARIOBROS);
    return PV.loadGame('mariobros').then(ok => {
      if (!ok || !window.PV_MARIOBROS) throw new Error('No se pudo cargar SUPER MARIO BROS.');
      return window.PV_MARIOBROS;
    });
  }

  function makePartnerActor(charId, name, x, y) {
    const isLuigi = charId === 'luigi';
    return {
      id: 'p2',
      characterId: isLuigi ? 'luigi' : 'mario',
      label: name || (isLuigi ? 'LUIGI' : 'MARIO'),
      showTag: true,
      x: x || 132,
      y: y || 416,
      tx: x || 132,
      ty: y || 416,
      w: 22,
      h: isLuigi ? 30 : 28,
      vx: 0,
      vy: 0,
      facing: 1,
      power: 'small',
      crouching: false,
      invuln: 0,
      animState: 'idle',
      animTime: 0
    };
  }

  PV.registerOnlineGame('mariobros', function createMarioCoopView(ctx) {
    const container = ctx.container;
    const ac = new AbortController();
    const sig = ac.signal;

    let destroyed = false;
    let M = null;
    let renderer = null;
    let simHandle = null;
    let partner = null;
    let curLevelId = null;
    let curState = ctx.state || null;
    let restoredSelfOnce = false;
    let sentFlag = false;
    let muted = false;

    let rafId = 0;
    let lastTs = 0;
    let accTime = 0;
    let camX = 0;
    let lagTimer = 0;
    let lastSyncSendAt = 0;
    let worldClock = 0;

    const keys = { left: false, right: false, down: false, run: false, jumpHeld: false, jumpQueued: false, fireQueued: false };
    const touch = { left: false, right: false, down: false, run: false, jumpHeld: false };

    container.innerHTML = `<div class="mb-coop-wrap">
      <div class="mb-coop-hud">
        <div class="mb-coop-hud-l">
          <span class="lq-chip" data-mb="lvl">1-1</span>
          <span class="lq-chip" data-mb="char">MARIO</span>
          <span class="lq-chip lq-coins" data-mb="coins">● 0</span>
        </div>
        <div class="mb-coop-hud-r">
          <span class="lq-chip lq-hp" data-mb="lives">♥ 5</span>
          <span class="lq-chip" data-mb="score">0 PTS</span>
          <button class="lq-chip lq-coop-mute" type="button" data-mb="mute" title="Silenciar audio">♫ ON</button>
        </div>
      </div>
      <div class="mb-coop-stage">
        <canvas class="mb-canvas" width="960" height="540" data-mb="canvas"></canvas>
        <div class="lq-coop-banner" data-mb="banner" hidden></div>
        <div class="lq-coop-overlay" data-mb="overlay" hidden></div>
      </div>
      <div class="mb-coop-touch" data-mb="touch">
        <div class="lq-ct-left">
          <button type="button" class="lq-ct-btn" data-tc="left" aria-label="Izquierda">◀</button>
          <button type="button" class="lq-ct-btn" data-tc="right" aria-label="Derecha">▶</button>
        </div>
        <div class="lq-ct-right">
          <button type="button" class="lq-ct-btn lq-ct-run" data-tc="run" aria-label="Correr o Fuego">CORRER / FUEGO</button>
          <button type="button" class="lq-ct-btn lq-ct-jump" data-tc="jump" aria-label="Saltar">SALTAR</button>
        </div>
      </div>
    </div>`;

    const canvas = container.querySelector('[data-mb="canvas"]');
    const cctx = canvas ? canvas.getContext('2d') : null;
    const hudLvl = container.querySelector('[data-mb="lvl"]');
    const hudChar = container.querySelector('[data-mb="char"]');
    const hudCoins = container.querySelector('[data-mb="coins"]');
    const hudLives = container.querySelector('[data-mb="lives"]');
    const hudScore = container.querySelector('[data-mb="score"]');
    const muteBtn = container.querySelector('[data-mb="mute"]');
    const bannerEl = container.querySelector('[data-mb="banner"]');
    const overlayEl = container.querySelector('[data-mb="overlay"]');

    function isTypingTarget(el) {
      if (!el) return false;
      const tag = (el.tagName || '').toLowerCase();
      return tag === 'input' || tag === 'textarea' || tag === 'select' || el.isContentEditable;
    }

    function playSound(name) {
      if (muted || !M) return;
      M.playSfx(name);
    }

    function bindInputs() {
      window.addEventListener('keydown', e => {
        if (destroyed || isTypingTarget(e.target)) return;
        const k = e.key.toLowerCase();
        if (['arrowleft', 'arrowright', 'arrowup', 'arrowdown', ' '].includes(k)) e.preventDefault();
        if (k === 'arrowleft' || k === 'a') keys.left = true;
        else if (k === 'arrowright' || k === 'd') keys.right = true;
        else if (k === 'arrowdown' || k === 's') keys.down = true;
        else if (k === 'shift' || k === 'f' || k === 'x') {
          if (!keys.run) keys.fireQueued = true;
          keys.run = true;
        } else if (k === ' ' || k === 'arrowup' || k === 'w') {
          if (!keys.jumpHeld) keys.jumpQueued = true;
          keys.jumpHeld = true;
        }
      }, { signal: sig });

      window.addEventListener('keyup', e => {
        const k = e.key.toLowerCase();
        if (k === 'arrowleft' || k === 'a') keys.left = false;
        else if (k === 'arrowright' || k === 'd') keys.right = false;
        else if (k === 'arrowdown' || k === 's') keys.down = false;
        else if (k === 'shift' || k === 'f' || k === 'x') keys.run = false;
        else if (k === ' ' || k === 'arrowup' || k === 'w') keys.jumpHeld = false;
      }, { signal: sig });

      window.addEventListener('blur', () => {
        keys.left = keys.right = keys.down = keys.run = keys.jumpHeld = false;
        touch.left = touch.right = touch.down = touch.run = touch.jumpHeld = false;
      }, { signal: sig });

      if (muteBtn) {
        muteBtn.addEventListener('click', () => {
          muted = !muted;
          muteBtn.textContent = muted ? '♫ OFF' : '♫ ON';
        }, { signal: sig });
      }

      container.querySelectorAll('[data-tc]').forEach(btn => {
        const act = btn.dataset.tc;
        const setPressed = down => {
          btn.classList.toggle('pressed', down);
          if (act === 'jump') {
            if (down && !touch.jumpHeld) keys.jumpQueued = true;
            touch.jumpHeld = down;
          } else if (act === 'run') {
            if (down && !touch.run) keys.fireQueued = true;
            touch.run = down;
          } else {
            touch[act] = down;
          }
        };
        btn.addEventListener('pointerdown', e => { e.preventDefault(); setPressed(true); }, { signal: sig });
        btn.addEventListener('pointerup', e => { e.preventDefault(); setPressed(false); }, { signal: sig });
        btn.addEventListener('pointercancel', () => setPressed(false), { signal: sig });
        btn.addEventListener('pointerleave', () => setPressed(false), { signal: sig });
      });

      if (overlayEl) {
        overlayEl.addEventListener('click', e => {
          const btn = e.target.closest('[data-mb-act]');
          if (!btn || btn.disabled) return;
          btn.disabled = true;
          if (btn.dataset.mbAct === 'next') ctx.action('next_level', {});
          else if (btn.dataset.mbAct === 'finish') ctx.action('finish_coop', {});
        }, { signal: sig });
      }
    }

    function setupLevel(state) {
      if (!M || !state) return;
      const lvlNum = clamp(Number(state.level) || 1, 1, M.LEVELS.length);
      const levelDef = M.LEVELS[lvlNum - 1] || M.LEVELS[0];
      const myChar = state.myCharacter === 'luigi' ? 'luigi' : 'mario';
      const myInfo = Array.isArray(state.players) ? state.players.find(p => p.userId === ctx.me) : null;
      const partnerInfo = Array.isArray(state.players) ? state.players.find(p => p.userId !== ctx.me) : null;
      const isNewLevel = curLevelId !== levelDef.id;

      curLevelId = levelDef.id;
      sentFlag = false;
      lagTimer = 0;

      simHandle = M.createSim(levelDef, {
        characterId: myChar,
        coop: true,
        lives: state.teamLives != null ? state.teamLives : 5,
        coins: state.teamCoins || 0,
        score: state.teamScore || 0,
        power: (myInfo && myInfo.power) || 'small'
      });
      simHandle.sim.player.label = (myInfo && myInfo.name) || (myChar === 'luigi' ? 'LUIGI' : 'MARIO');
      simHandle.sim.player.showTag = true;

      const partnerChar = (partnerInfo && partnerInfo.characterId) || (myChar === 'mario' ? 'luigi' : 'mario');
      const px = partnerInfo && Number.isFinite(partnerInfo.x) ? partnerInfo.x : simHandle.sim.spawnX + 36;
      const py = partnerInfo && Number.isFinite(partnerInfo.y) ? partnerInfo.y : simHandle.sim.spawnY;
      partner = makePartnerActor(partnerChar, (partnerInfo && partnerInfo.name) || partnerChar.toUpperCase(), px, py);
      simHandle.sim.players = [simHandle.sim.player, partner];

      if (!restoredSelfOnce && myInfo && Number.isFinite(myInfo.x) && Number.isFinite(myInfo.y)) {
        simHandle.sim.player.x = myInfo.x;
        simHandle.sim.player.y = myInfo.y;
      }
      restoredSelfOnce = true;

      if (state.shared) simHandle.applyShared(state.shared);
      if (isNewLevel) {
        camX = clamp(simHandle.sim.player.x - M.W * 0.35, 0, Math.max(0, simHandle.sim.worldW - M.W));
      }
      updateHud(state, levelDef);
    }

    function updateHud(state, levelOpt) {
      if (!state) return;
      const def = levelOpt || (M && M.LEVELS[clamp((Number(state.level) || 1) - 1, 0, M.LEVELS.length - 1)]);
      if (hudLvl) hudLvl.textContent = (state.levelId || '1-1') + (def ? ' · ' + def.name : '');
      if (hudChar) {
        const isLuigi = state.myCharacter === 'luigi';
        hudChar.textContent = isLuigi ? 'LUIGI' : 'MARIO';
        hudChar.classList.toggle('mb-role-luigi', isLuigi);
        hudChar.classList.toggle('mb-role-mario', !isLuigi);
      }
      if (hudCoins) hudCoins.textContent = '● ' + (state.teamCoins || 0);
      if (hudLives) hudLives.textContent = '♥ ' + (state.teamLives != null ? state.teamLives : 5);
      if (hudScore) hudScore.textContent = PV.fmt(state.teamScore || 0) + ' PTS';
    }

    function updateOverlays(state) {
      if (!state || !overlayEl || !bannerEl) return;
      const partnerInfo = Array.isArray(state.players) ? state.players.find(p => p.userId !== ctx.me) : null;
      const flagArr = (state.shared && Array.isArray(state.shared.flagReached)) ? state.shared.flagReached : [];
      const meAtFlag = flagArr.includes(ctx.me);
      const partnerAtFlag = partnerInfo && flagArr.includes(partnerInfo.userId);

      if (state.phase === 'paused_disconnect') {
        bannerEl.hidden = true;
        overlayEl.hidden = false;
        overlayEl.innerHTML = `<div class="lq-coop-card">
          <div class="lq-coop-kicker">PARTIDA PAUSADA</div>
          <h3>Esperando reconexión de ${PV.esc(state.disconnectedName || 'tu compañero')}…</h3>
          <p>El progreso del nivel, monedas, enemigos y checkpoint siguen guardados.</p>
        </div>`;
        return;
      }

      if (state.phase === 'level_clear') {
        bannerEl.hidden = true;
        overlayEl.hidden = false;
        const isLast = Number(state.level) >= 4;
        const isHost = state.hostId === ctx.me;
        overlayEl.innerHTML = `<div class="lq-coop-card is-clear">
          <div class="lq-coop-kicker">¡NIVEL ${PV.esc(state.levelId || '')} COMPLETADO!</div>
          <h3>¡Mario y Luigi conquistan la meta!</h3>
          <p>Puntaje del equipo: <b>${PV.fmt(state.teamScore || 0)} pts</b> · Vidas: <b>${state.teamLives}</b></p>
          ${isHost
            ? `<div class="lq-coop-btns">
                ${isLast ? '' : '<button class="btn btn-primary btn-sm" type="button" data-mb-act="next">SIGUIENTE NIVEL →</button>'}
                <button class="btn btn-ghost btn-sm" type="button" data-mb-act="finish">TERMINAR Y VER PODIO</button>
              </div>`
            : '<p class="lq-coop-wait">Esperando a que el anfitrión (Mario) continúe o abra el podio…</p>'}
        </div>`;
        return;
      }

      overlayEl.hidden = true;
      if (meAtFlag && !partnerAtFlag) {
        bannerEl.hidden = false;
        bannerEl.textContent = '¡En la bandera! Esperando a ' + ((partnerInfo && partnerInfo.name) || 'tu compañero') + '…';
      } else if (partnerAtFlag && !meAtFlag) {
        bannerEl.hidden = false;
        bannerEl.textContent = '¡' + ((partnerInfo && partnerInfo.name) || 'Tu compañero') + ' ya llegó a la bandera!';
      } else {
        bannerEl.hidden = true;
      }
    }

    function applyState(nextState) {
      if (destroyed || !nextState) return;
      curState = nextState;
      if (!M) return;
      const lvlId = nextState.levelId || ('1-' + (nextState.level || 1));
      if (!simHandle || curLevelId !== lvlId) {
        setupLevel(nextState);
      } else {
        if (nextState.shared) simHandle.applyShared(nextState.shared);
        simHandle.sim.score = nextState.teamScore || 0;
        simHandle.sim.coins = nextState.teamCoins || 0;
        simHandle.sim.lives = nextState.teamLives != null ? nextState.teamLives : 5;
        const flagArr = (nextState.shared && Array.isArray(nextState.shared.flagReached)) ? nextState.shared.flagReached : [];
        if (!flagArr.includes(ctx.me)) sentFlag = false;
        const partnerInfo = Array.isArray(nextState.players) ? nextState.players.find(p => p.userId !== ctx.me) : null;
        if (partner && partnerInfo) {
          partner.tx = Number.isFinite(partnerInfo.x) ? partnerInfo.x : partner.tx;
          partner.ty = Number.isFinite(partnerInfo.y) ? partnerInfo.y : partner.ty;
          partner.power = partnerInfo.power || partner.power;
          partner.label = partnerInfo.name || partner.label;
        }
        updateHud(nextState);
      }
      updateOverlays(nextState);
    }

    function rescueLocalToPartner(msg) {
      if (!simHandle || !partner) return;
      const me = simHandle.sim.player;
      me.x = clamp(partner.x - partner.facing * 24, 0, simHandle.sim.worldW - me.w);
      me.y = Math.max(32, partner.y - 24);
      me.vx = 0;
      me.vy = -120;
      me.invuln = 2.0;
      simHandle.addPopup(me.x + 11, me.y - 14, msg || '¡RESCATE!', '#67E8F9');
      ctx.action('world_event', { kind: 'rescue', x: me.x, y: me.y }, { silent: true });
    }

    function handleSimEvents(events) {
      if (!events || !events.length || !simHandle) return;
      const sim = simHandle.sim;
      for (const ev of events) {
        if (['jump', 'coin', 'block', 'break', 'powerup', 'fireball', 'stomp', 'kick', 'hurt', '1up', 'checkpoint', 'flag'].includes(ev.type)) {
          playSound(ev.type);
        }
        if (ev.type === 'coin') {
          if (ev.block) ctx.action('world_event', { kind: 'block_use', c: ev.c, r: ev.r, itemKind: 'coin' }, { silent: true });
          else if (ev.c != null && ev.r != null) ctx.action('world_event', { kind: 'coin', c: ev.c, r: ev.r }, { silent: true });
        } else if (ev.type === 'block' && ev.block) {
          ctx.action('world_event', { kind: 'block_use', c: ev.c, r: ev.r, itemKind: ev.itemKind || 'mushroom' }, { silent: true });
        } else if (ev.type === 'break' && ev.c != null && ev.r != null) {
          ctx.action('world_event', { kind: 'block_break', c: ev.c, r: ev.r }, { silent: true });
        } else if (ev.type === 'powerup') {
          ctx.action('world_event', { kind: 'powerup', power: ev.power }, { silent: true });
        } else if (ev.type === 'fireball') {
          ctx.action('world_event', { kind: 'fireball', x: ev.x, y: ev.y, dir: ev.dir }, { silent: true });
        } else if (ev.type === 'stomp' && ev.enemyIndex != null) {
          ctx.action('world_event', { kind: 'enemy_defeat', enemyIndex: ev.enemyIndex, bonus: ev.bonus || 200 }, { silent: true });
        } else if (ev.type === 'kick' && ev.enemyIndex != null) {
          ctx.action('world_event', { kind: 'shell_kick', enemyIndex: ev.enemyIndex, x: ev.x, y: ev.y, vx: ev.vx }, { silent: true });
        } else if (ev.type === 'checkpoint') {
          ctx.action('world_event', { kind: 'checkpoint', x: ev.x, y: ev.y }, { silent: true });
        } else if (ev.type === 'hurt') {
          ctx.action('world_event', { kind: 'player_hurt', instantKill: false, newPower: ev.newPower || 'small' }, { silent: true });
        } else if (ev.type === 'coopHurt') {
          ctx.action('world_event', { kind: 'player_hurt', instantKill: true, newPower: 'small' }, { silent: true });
          const partnerAlive = partner && partner.y < sim.worldH - 40 && curState && curState.players.some(p => p.userId !== ctx.me && p.connected !== false);
          if (partnerAlive) rescueLocalToPartner('¡BURBUJA!');
        } else if (ev.type === 'flag' && !sentFlag) {
          sentFlag = true;
          ctx.action('world_event', { kind: 'reach_flag', heightBonus: ev.heightBonus || 100 }, { silent: true });
        }
      }
    }

    function sendSync(nowMs) {
      if (!simHandle || !curState || curState.phase !== 'playing') return;
      if (nowMs - lastSyncSendAt < 70) return;
      lastSyncSendAt = nowMs;
      const p = simHandle.sim.player;
      ctx.action('sync_player', {
        x: Math.round(p.x * 10) / 10,
        y: Math.round(p.y * 10) / 10,
        vx: Math.round(p.vx),
        vy: Math.round(p.vy),
        facing: p.facing,
        animState: p.animState,
        power: p.power,
        crouching: p.crouching
      }, { silent: true });
    }

    function loop(ts) {
      if (destroyed) return;
      rafId = requestAnimationFrame(loop);
      if (!lastTs) lastTs = ts;
      const dt = Math.min(0.05, Math.max(0, (ts - lastTs) / 1000));
      lastTs = ts;
      worldClock += dt;

      if (simHandle && cctx && renderer && M) {
        const sim = simHandle.sim;
        const playing = curState && curState.phase === 'playing';
        if (playing) {
          accTime += dt;
          const fixed = 1 / 60;
          while (accTime >= fixed) {
            const evs = simHandle.step(fixed, {
              left: keys.left || touch.left,
              right: keys.right || touch.right,
              down: keys.down || touch.down,
              run: keys.run || touch.run,
              jumpHeld: keys.jumpHeld || touch.jumpHeld,
              jumpPressed: keys.jumpQueued,
              firePressed: keys.fireQueued
            });
            keys.jumpQueued = false;
            keys.fireQueued = false;
            handleSimEvents(evs);
            accTime -= fixed;
          }
          sendSync(ts);
        }

        // Smooth partner interpolation
        if (partner) {
          const k = Math.min(1, dt * 16);
          partner.x += (partner.tx - partner.x) * k;
          partner.y += (partner.ty - partner.y) * k;
          const baseH = partner.power === 'small' ? 28 : 48;
          partner.h = baseH + (partner.characterId === 'luigi' ? 2 : 0);
          partner.animTime += dt * (partner.animState === 'run' ? 14 : (partner.animState === 'walk' ? 9 : 4));
        }

        // Shared camera with gentle bubble rescue if left far behind
        const me = sim.player;
        const maxCam = Math.max(0, sim.worldW - M.W);
        const partnerConnected = partner && curState && curState.players.some(p => p.userId !== ctx.me && p.connected !== false);
        let targetCamX = clamp(me.x - M.W * 0.4, 0, maxCam);
        if (partnerConnected && partner.y < sim.worldH - 40) {
          const dist = Math.abs(me.x - partner.x);
          if (dist < M.W * 0.72) {
            targetCamX = clamp(((me.x + partner.x) * 0.5) - M.W * 0.5, 0, maxCam);
          }
          if (playing && dist > M.W * 0.85) {
            lagTimer += dt;
            if (lagTimer > 2.4) {
              lagTimer = 0;
              rescueLocalToPartner('¡CON TU COMPAÑERO!');
            }
          } else {
            lagTimer = 0;
          }
        }
        camX += (targetCamX - camX) * Math.min(1, dt * 8);
        renderer.render(cctx, sim, camX, worldClock);
      }
    }

    bindInputs();
    ensureMarioLoaded().then(loaded => {
      if (destroyed) return;
      M = loaded;
      renderer = M.createRenderer(M.W, M.H);
      if (curState) applyState(curState);
      rafId = requestAnimationFrame(loop);
    }).catch(err => {
      if (destroyed) return;
      console.error('[mariobros coop load]', err);
      container.innerHTML = `<div class="onl-error">${PV.icon('close', 22)}<span>NO SE PUDO CARGAR SUPER MARIO BROS</span></div>`;
    });

    return {
      update(state) {
        applyState(state);
      },
      event(ev) {
        if (destroyed || !ev) return;
        if (ev.type === 'coop_pos' && Array.isArray(ev.players) && partner) {
          const row = ev.players.find(p => p.userId !== ctx.me);
          if (!row) return;
          if (Number.isFinite(row.x)) partner.tx = row.x;
          if (Number.isFinite(row.y)) partner.ty = row.y;
          partner.facing = row.facing < 0 ? -1 : 1;
          partner.animState = row.animState || 'idle';
          partner.power = row.power || partner.power;
          partner.crouching = !!row.crouching;
        } else if (ev.type === 'coop_event' && ev.by !== ctx.me && simHandle) {
          if (ev.kind === 'fireball') {
            playSound('fireball');
            simHandle.sim.remoteFireballs.push({
              x: ev.x, y: ev.y, vx: (ev.dir < 0 ? -1 : 1) * 420, vy: 140, life: 2.0
            });
          } else if (ev.kind === 'shell_kick') {
            playSound('kick');
            const e = simHandle.sim.enemies[ev.enemyIndex];
            if (e) { e.state = 'shell_moving'; e.x = ev.x; e.y = ev.y; e.vx = ev.vx; }
          } else if (ev.kind === 'coin') {
            playSound(ev.gainedLife ? '1up' : 'coin');
          } else if (ev.kind === 'powerup') {
            playSound('powerup');
          } else if (ev.kind === 'checkpoint') {
            playSound('checkpoint');
          } else if (ev.kind === 'reach_flag') {
            playSound('flag');
          }
        }
      },
      destroy() {
        destroyed = true;
        if (rafId) cancelAnimationFrame(rafId);
        ac.abort();
      }
    };
  });
})();
