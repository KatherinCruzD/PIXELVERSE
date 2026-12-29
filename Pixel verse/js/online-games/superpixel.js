/* PIXELVERSE — LUMINA QUEST (superpixel) 2-Player Online Co-op View
   Reuses js/games/lumina/{worlds,worlds-campaign,audio,physics,renderer}.js
   with real-time Socket.IO sync, smooth partner interpolation, smart co-op
   midpoint camera with auto-rescue, disconnect pause banner, and mobile touch controls. */
(function () {
  'use strict';
  const PV = window.PV;
  if (!PV || typeof PV.registerOnlineGame !== 'function') return;

  const W = 960;
  const H = 540;
  const TILE = 32;
  const LUMINA_SCRIPTS = [
    'js/games/lumina/worlds.js',
    'js/games/lumina/worlds-campaign.js',
    'js/games/lumina/audio.js',
    'js/games/lumina/physics.js',
    'js/games/lumina/renderer.js'
  ];

  let luminaLoadPromise = null;
  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.async = false;
      s.onload = () => resolve(true);
      s.onerror = () => {
        if (s.parentNode) s.parentNode.removeChild(s);
        reject(new Error('No se pudo cargar ' + src));
      };
      document.head.appendChild(s);
    });
  }
  function ensureLuminaLoaded() {
    const L = window.PV_LUMINA;
    if (L && L.createLuminaSim && L.createLuminaRenderer && L.createLuminaAudio && L.WORLDS && L.WORLDS[4] && L.WORLDS[4].levels.length === 4) {
      return Promise.resolve(L);
    }
    if (luminaLoadPromise) return luminaLoadPromise;
    luminaLoadPromise = (async () => {
      for (const src of LUMINA_SCRIPTS) {
        await loadScript(src);
      }
      return window.PV_LUMINA;
    })().catch(err => {
      luminaLoadPromise = null;
      throw err;
    });
    return luminaLoadPromise;
  }

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

  function findLevelDef(L, worldNum, levelNum) {
    const w = (L.WORLDS || []).find(x => x.id === Number(worldNum)) || L.WORLDS[0];
    const lvl = (w && w.levels && w.levels[Math.max(0, Math.min(w.levels.length - 1, Number(levelNum) - 1))]) || L.WORLDS[0].levels[0];
    return { world: w, levelDef: lvl };
  }

  function makePartnerActor(charId, name, x, y) {
    return {
      id: 'p2',
      characterId: charId === 'moss' ? 'moss' : 'astra',
      label: name || (charId === 'moss' ? 'MOSS' : 'ASTRA'),
      x: x || 120,
      y: y || 378,
      tx: x || 120,
      ty: y || 378,
      w: 24,
      h: 38,
      vx: 0,
      vy: 0,
      facing: 1,
      onGround: true,
      crouching: false,
      hp: 3,
      invulnTimer: 0,
      animState: 'idle',
      animTime: 0,
      expression: 'happy',
      doubleJumpSpin: 0,
      scarfHistory: Array.from({ length: 6 }, () => ({ x: (x || 120) + 12, y: (y || 378) + 18 }))
    };
  }

  PV.registerOnlineGame('superpixel', function createLuminaCoopView(ctx) {
    const container = ctx.container;
    const ac = new AbortController();
    const sig = ac.signal;

    let destroyed = false;
    let L = null;
    let audio = null;
    let renderer = null;
    let simHandle = null;
    let partner = null;
    let curLevelId = null;
    let curState = ctx.state || null;
    let restoredSelfOnce = false;
    let sentExit = false;
    let musicMuted = false;

    let rafId = 0;
    let lastTs = 0;
    let accTime = 0;
    let camX = 0;
    let lagTimer = 0;
    let lastSyncSendAt = 0;
    let worldClock = 0;

    const keys = { left: false, right: false, down: false, run: false, jumpHeld: false, jumpQueued: false };
    const touch = { left: false, right: false, down: false, run: false, jumpHeld: false };

    container.innerHTML = `<div class="lq-coop-wrap">
      <div class="lq-coop-hud">
        <div class="lq-coop-hud-l">
          <span class="lq-chip" data-lq="lvl">LUMINA CO-OP</span>
          <span class="lq-chip" data-lq="char">ASTRA</span>
          <span class="lq-chip" data-lq="gems">◆ 0/3</span>
        </div>
        <div class="lq-coop-hud-r">
          <span class="lq-chip" data-lq="lives">♥ 5</span>
          <span class="lq-chip" data-lq="score">0 PTS</span>
          <button class="lq-chip lq-coop-mute" type="button" data-lq="mute" title="Silenciar música">♫ ON</button>
        </div>
      </div>
      <div class="lq-coop-stage">
        <canvas class="lq-canvas" width="${W}" height="${H}" data-lq="canvas"></canvas>
        <div class="lq-coop-banner" data-lq="banner" hidden></div>
        <div class="lq-coop-overlay" data-lq="overlay" hidden></div>
      </div>
      <div class="lq-coop-touch" data-lq="touch">
        <div class="lq-ct-left">
          <button type="button" class="lq-ct-btn" data-tc="left" aria-label="Izquierda">◀</button>
          <button type="button" class="lq-ct-btn lq-ct-down" data-tc="down" aria-label="Agacharse">▼</button>
          <button type="button" class="lq-ct-btn" data-tc="right" aria-label="Derecha">▶</button>
        </div>
        <div class="lq-ct-right">
          <button type="button" class="lq-ct-btn lq-ct-run" data-tc="run" aria-label="Correr">CORRER</button>
          <button type="button" class="lq-ct-btn lq-ct-jump" data-tc="jump" aria-label="Saltar">SALTAR</button>
        </div>
      </div>
    </div>`;

    const canvas = container.querySelector('[data-lq="canvas"]');
    const cctx = canvas ? canvas.getContext('2d') : null;
    const hudLvl = container.querySelector('[data-lq="lvl"]');
    const hudChar = container.querySelector('[data-lq="char"]');
    const hudGems = container.querySelector('[data-lq="gems"]');
    const hudLives = container.querySelector('[data-lq="lives"]');
    const hudScore = container.querySelector('[data-lq="score"]');
    const muteBtn = container.querySelector('[data-lq="mute"]');
    const bannerEl = container.querySelector('[data-lq="banner"]');
    const overlayEl = container.querySelector('[data-lq="overlay"]');

    function isTypingTarget(el) {
      if (!el) return false;
      const tag = (el.tagName || '').toLowerCase();
      return tag === 'input' || tag === 'textarea' || tag === 'select' || el.isContentEditable;
    }

    function bindInputs() {
      window.addEventListener('keydown', e => {
        if (destroyed || isTypingTarget(e.target)) return;
        const k = e.key.toLowerCase();
        if (['arrowleft', 'arrowright', 'arrowup', 'arrowdown', ' '].includes(k)) e.preventDefault();
        if (audio) audio.unlock();
        if (k === 'arrowleft' || k === 'a') keys.left = true;
        else if (k === 'arrowright' || k === 'd') keys.right = true;
        else if (k === 'arrowdown' || k === 's') keys.down = true;
        else if (k === 'shift') keys.run = true;
        else if (k === ' ' || k === 'arrowup' || k === 'w') {
          if (!keys.jumpHeld) keys.jumpQueued = true;
          keys.jumpHeld = true;
        }
      }, { signal: sig });

      window.addEventListener('keyup', e => {
        const k = e.key.toLowerCase();
        if (k === 'arrowleft' || k === 'a') keys.left = false;
        else if (k === 'arrowright' || k === 'd') keys.right = false;
        else if (k === 'arrowdown' || k === 's') keys.down = false;
        else if (k === 'shift') keys.run = false;
        else if (k === ' ' || k === 'arrowup' || k === 'w') keys.jumpHeld = false;
      }, { signal: sig });

      window.addEventListener('blur', () => {
        keys.left = keys.right = keys.down = keys.run = keys.jumpHeld = false;
        touch.left = touch.right = touch.down = touch.run = touch.jumpHeld = false;
      }, { signal: sig });

      if (muteBtn) {
        muteBtn.addEventListener('click', () => {
          musicMuted = !musicMuted;
          if (audio) {
            audio.setMusicMuted(musicMuted);
            audio.setSfxMuted(musicMuted);
          }
          muteBtn.textContent = musicMuted ? '♫ OFF' : '♫ ON';
        }, { signal: sig });
      }

      const touchBtns = container.querySelectorAll('[data-tc]');
      touchBtns.forEach(btn => {
        const act = btn.dataset.tc;
        const setPressed = down => {
          btn.classList.toggle('pressed', down);
          if (audio && down) audio.unlock();
          if (act === 'jump') {
            if (down && !touch.jumpHeld) keys.jumpQueued = true;
            touch.jumpHeld = down;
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
          const btn = e.target.closest('[data-lq-act]');
          if (!btn || btn.disabled) return;
          btn.disabled = true;
          if (btn.dataset.lqAct === 'next') ctx.action('next_level', {});
          else if (btn.dataset.lqAct === 'finish') ctx.action('finish_coop', {});
        }, { signal: sig });
      }
    }

    function setupLevel(state) {
      if (!L || !state) return;
      const lvlId = state.levelId || ((state.world || 1) + '-' + (state.level || 1));
      const { world, levelDef } = findLevelDef(L, state.world || 1, state.level || 1);
      const myChar = state.myCharacter === 'moss' ? 'moss' : 'astra';
      const myInfo = Array.isArray(state.players) ? state.players.find(p => p.userId === ctx.me) : null;
      const partnerInfo = Array.isArray(state.players) ? state.players.find(p => p.userId !== ctx.me) : null;
      const isNewLevel = curLevelId !== lvlId;

      curLevelId = lvlId;
      sentExit = false;
      lagTimer = 0;

      simHandle = L.createLuminaSim(levelDef, {
        characterId: myChar,
        coop: true,
        lives: state.teamLives || 5,
        score: state.teamScore || 0
      });
      simHandle.sim.player.label = (myInfo && myInfo.name) || (myChar === 'astra' ? 'ASTRA' : 'MOSS');

      const partnerChar = (partnerInfo && partnerInfo.characterId) || (myChar === 'astra' ? 'moss' : 'astra');
      const px = partnerInfo && Number.isFinite(partnerInfo.x) ? partnerInfo.x : simHandle.sim.spawnX + 36;
      const py = partnerInfo && Number.isFinite(partnerInfo.y) ? partnerInfo.y : simHandle.sim.spawnY;
      partner = makePartnerActor(partnerChar, (partnerInfo && partnerInfo.name) || partnerChar.toUpperCase(), px, py);
      simHandle.sim.players = [simHandle.sim.player, partner];

      if (!restoredSelfOnce && myInfo && Number.isFinite(myInfo.x) && Number.isFinite(myInfo.y)) {
        simHandle.sim.player.x = myInfo.x;
        simHandle.sim.player.y = myInfo.y;
      }
      restoredSelfOnce = true;

      if (state.shared && typeof simHandle.applyCoopShared === 'function') {
        simHandle.applyCoopShared(state.shared);
      }

      if (isNewLevel) {
        camX = clamp(simHandle.sim.player.x - W * 0.35, 0, Math.max(0, simHandle.sim.worldW - W));
        if (audio) {
          audio.startMusic(levelDef.boss ? (levelDef.boss.id === 'automata' ? 'finalBoss' : 'boss') : (world.musicKey || 'meadow'));
        }
      }
      updateHud(state, world, levelDef);
    }

    function updateHud(state, worldOpt, levelOpt) {
      if (!state) return;
      if (hudLvl) {
        const w = worldOpt || (L && findLevelDef(L, state.world, state.level).world);
        const name = (levelOpt && levelOpt.name) || (L && findLevelDef(L, state.world, state.level).levelDef.name) || '';
        hudLvl.textContent = (state.levelId || '1-1') + (name ? ' · ' + name : (w ? ' · ' + w.name : ''));
      }
      if (hudChar) {
        const c = state.myCharacter === 'moss' ? 'moss' : 'astra';
        hudChar.textContent = c === 'astra' ? 'ASTRA' : 'MOSS';
        hudChar.classList.toggle('is-astra', c === 'astra');
        hudChar.classList.toggle('is-moss', c === 'moss');
      }
      if (hudGems) {
        const gems = (state.shared && Array.isArray(state.shared.gems)) ? state.shared.gems : [];
        hudGems.textContent = '◆ ' + gems.filter(Boolean).length + '/3';
      }
      if (hudLives) hudLives.textContent = '♥ ' + (state.teamLives != null ? state.teamLives : 5);
      if (hudScore) hudScore.textContent = PV.fmt(state.teamScore || 0) + ' PTS';
    }

    function updateOverlays(state) {
      if (!state || !overlayEl || !bannerEl) return;
      const partnerInfo = Array.isArray(state.players) ? state.players.find(p => p.userId !== ctx.me) : null;
      const exitArr = (state.shared && Array.isArray(state.shared.exitReached)) ? state.shared.exitReached : [];
      const meAtExit = exitArr.includes(ctx.me);
      const partnerAtExit = partnerInfo && exitArr.includes(partnerInfo.userId);

      if (state.phase === 'paused_disconnect') {
        bannerEl.hidden = true;
        overlayEl.hidden = false;
        overlayEl.innerHTML = `<div class="lq-coop-card">
          <div class="lq-coop-kicker">PARTIDA PAUSADA</div>
          <h3>Esperando reconexión de ${PV.esc(state.disconnectedName || 'tu compañero')}…</h3>
          <p>Tu posición, las gemas y el progreso del nivel están guardados. Al reconectarse continuarán aquí mismo.</p>
        </div>`;
        return;
      }

      if (state.phase === 'level_clear') {
        bannerEl.hidden = true;
        overlayEl.hidden = false;
        const gems = (state.shared && Array.isArray(state.shared.gems)) ? state.shared.gems.filter(Boolean).length : 0;
        const isLast = state.world === 5 && state.level === 4;
        const isHost = state.hostId === ctx.me;
        overlayEl.innerHTML = `<div class="lq-coop-card is-clear">
          <div class="lq-coop-kicker">¡NIVEL ${PV.esc(state.levelId || '')} COMPLETADO!</div>
          <h3>¡Gran trabajo en equipo!</h3>
          <p>Gemas: <b>${gems}/3</b> · Puntaje del equipo: <b>${PV.fmt(state.teamScore || 0)} pts</b></p>
          ${isHost
            ? `<div class="lq-coop-btns">
                ${isLast ? '' : '<button class="btn btn-primary btn-sm" type="button" data-lq-act="next">SIGUIENTE NIVEL →</button>'}
                <button class="btn btn-ghost btn-sm" type="button" data-lq-act="finish">TERMINAR Y VER PODIO</button>
              </div>`
            : '<p class="lq-coop-wait">Esperando a que el anfitrión elija continuar o ver el podio…</p>'}
        </div>`;
        return;
      }

      overlayEl.hidden = true;
      if (meAtExit && !partnerAtExit) {
        bannerEl.hidden = false;
        bannerEl.textContent = '¡En el portal! Esperando a ' + ((partnerInfo && partnerInfo.name) || 'tu compañero') + '…';
      } else if (partnerAtExit && !meAtExit) {
        bannerEl.hidden = false;
        bannerEl.textContent = '¡' + ((partnerInfo && partnerInfo.name) || 'Tu compañero') + ' te espera en el portal de salida!';
      } else {
        bannerEl.hidden = true;
      }
    }

    function applyState(nextState) {
      if (destroyed || !nextState) return;
      curState = nextState;
      if (!L) return;
      const lvlId = nextState.levelId || ((nextState.world || 1) + '-' + (nextState.level || 1));
      if (!simHandle || curLevelId !== lvlId) {
        setupLevel(nextState);
      } else {
        if (nextState.shared && typeof simHandle.applyCoopShared === 'function') {
          simHandle.applyCoopShared(nextState.shared);
        }
        simHandle.sim.score = nextState.teamScore || 0;
        simHandle.sim.player.lives = nextState.teamLives != null ? nextState.teamLives : 5;
        const exitArr = (nextState.shared && Array.isArray(nextState.shared.exitReached)) ? nextState.shared.exitReached : [];
        if (!exitArr.includes(ctx.me)) sentExit = false;
        const partnerInfo = Array.isArray(nextState.players) ? nextState.players.find(p => p.userId !== ctx.me) : null;
        if (partner && partnerInfo) {
          partner.tx = Number.isFinite(partnerInfo.x) ? partnerInfo.x : partner.tx;
          partner.ty = Number.isFinite(partnerInfo.y) ? partnerInfo.y : partner.ty;
          partner.label = partnerInfo.name || partner.label;
        }
        updateHud(nextState);
      }
      updateOverlays(nextState);
    }

    function rescueLocalToPartner(reasonText) {
      if (!simHandle || !partner) return;
      const me = simHandle.sim.player;
      me.x = clamp(partner.x - partner.facing * 22, 0, simHandle.sim.worldW - me.w);
      me.y = Math.max(32, partner.y - 18);
      me.vx = 0;
      me.vy = -120;
      me.jumpsLeft = 2;
      me.invulnTimer = 2.0;
      if (simHandle.sim.spawnBurst) simHandle.sim.spawnBurst(me.x + me.w * 0.5, me.y + me.h * 0.5, '#67E8F9', 12, 220, 220, 'star');
      if (simHandle.sim.addPopup) simHandle.sim.addPopup(me.x + me.w * 0.5, me.y - 16, reasonText || '¡RESCATE!', '#67E8F9');
      ctx.action('world_event', { kind: 'rescue', x: me.x, y: me.y }, { silent: true });
    }

    function handleSimEvents(events) {
      if (!events || !events.length || !simHandle) return;
      const sim = simHandle.sim;
      for (const ev of events) {
        if (audio && ['jump', 'doubleJump', 'land', 'spring', 'coin', 'gem', 'block', 'break', 'stomp', 'armorClank', 'hurt', 'checkpoint', 'secret', 'switch', 'bossRoar', 'bossHit', 'bossDefeated', 'phaseShift', 'wind', 'laser', 'lava'].includes(ev.type)) {
          audio.play(ev.type);
        }
        if (ev.type === 'coin') {
          if (ev.block) ctx.action('world_event', { kind: 'block_use', c: ev.c, r: ev.r, heart: false }, { silent: true });
          else if (ev.c != null && ev.r != null) ctx.action('world_event', { kind: 'coin', c: ev.c, r: ev.r }, { silent: true });
        } else if (ev.type === 'break' && ev.c != null && ev.r != null) {
          ctx.action('world_event', { kind: 'block_break', c: ev.c, r: ev.r }, { silent: true });
        } else if (ev.type === 'gem') {
          if (ev.block) ctx.action('world_event', { kind: 'block_use', c: ev.c, r: ev.r, heart: !!ev.heart }, { silent: true });
          else if (ev.gemId != null) ctx.action('world_event', { kind: 'gem', gemId: ev.gemId }, { silent: true });
        } else if (ev.type === 'switch') {
          ctx.action('world_event', { kind: 'switch', state: !!ev.state }, { silent: true });
        } else if (ev.type === 'checkpoint') {
          ctx.action('world_event', { kind: 'checkpoint', x: ev.spawnX, y: ev.spawnY }, { silent: true });
        } else if (ev.type === 'secret') {
          ctx.action('world_event', { kind: 'secret', id: ev.id }, { silent: true });
        } else if (ev.type === 'stomp' && ev.enemyIndex != null) {
          ctx.action('world_event', { kind: 'enemy_defeat', enemyIndex: ev.enemyIndex }, { silent: true });
        } else if (ev.type === 'bossHit' || ev.type === 'phaseShift' || ev.type === 'bossDefeated') {
          ctx.action('world_event', { kind: 'boss_hit' }, { silent: true });
        } else if (ev.type === 'coopHurt') {
          if (ev.instantKill) {
            ctx.action('world_event', { kind: 'player_hurt', instantKill: true }, { silent: true });
            const partnerAlive = partner && partner.y < sim.worldH - 48 && curState && curState.players.some(p => p.userId !== ctx.me && p.connected !== false);
            if (partnerAlive) rescueLocalToPartner('¡RESCATE!');
          }
        } else if (ev.type === 'coopExit' && !sentExit) {
          sentExit = true;
          if (audio) audio.play('checkpoint');
          ctx.action('world_event', { kind: 'reach_exit' }, { silent: true });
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
        expression: p.expression,
        crouching: p.crouching,
        hp: p.hp
      }, { silent: true });
    }

    function loop(ts) {
      if (destroyed) return;
      rafId = requestAnimationFrame(loop);
      if (!lastTs) lastTs = ts;
      const dt = Math.min(0.05, Math.max(0, (ts - lastTs) / 1000));
      lastTs = ts;
      worldClock += dt;

      if (simHandle && cctx && renderer) {
        const sim = simHandle.sim;
        const playing = curState && curState.phase === 'playing';
        if (playing) {
          accTime += dt;
          const fixed = 1 / 60;
          while (accTime >= fixed) {
            const inp = {
              left: keys.left || touch.left,
              right: keys.right || touch.right,
              down: keys.down || touch.down,
              run: keys.run || touch.run,
              jumpHeld: keys.jumpHeld || touch.jumpHeld,
              jumpPressed: keys.jumpQueued
            };
            keys.jumpQueued = false;
            const evs = simHandle.step(fixed, inp);
            handleSimEvents(evs);
            accTime -= fixed;
          }
          sendSync(ts);
        }

        /* Smooth partner interpolation & flowing scarf */
        if (partner) {
          const k = Math.min(1, dt * 16);
          partner.x += (partner.tx - partner.x) * k;
          partner.y += (partner.ty - partner.y) * k;
          partner.h = partner.crouching ? 24 : 38;
          partner.animTime += dt * (partner.animState === 'run' ? 14 : (partner.animState === 'walk' ? 9 : 4));
          const ax = partner.x + partner.w * 0.5 - partner.facing * 4;
          const ay = partner.y + (partner.crouching ? 10 : 16);
          partner.scarfHistory[0] = { x: ax, y: ay };
          for (let i = 1; i < partner.scarfHistory.length; i++) {
            const prev = partner.scarfHistory[i - 1];
            const cur = partner.scarfHistory[i];
            cur.x += (prev.x - partner.facing * 5 - cur.x) * Math.min(1, dt * 18);
            cur.y += (prev.y + Math.sin(worldClock * 9 + i) * 1.4 - cur.y) * Math.min(1, dt * 16);
          }
        }

        /* Smart Co-op Midpoint Camera + Off-screen Auto-Rescue */
        const me = sim.player;
        const maxCam = Math.max(0, sim.worldW - W);
        const partnerConnected = partner && curState && curState.players.some(p => p.userId !== ctx.me && p.connected !== false);
        let targetCamX = clamp(me.x - W * 0.42, 0, maxCam);
        if (partnerConnected && partner.y < sim.worldH - 40) {
          const dist = Math.abs(me.x - partner.x);
          if (dist < W * 0.72) {
            targetCamX = clamp(((me.x + partner.x) * 0.5) - W * 0.5, 0, maxCam);
          }
          if (playing && dist > W * 0.82) {
            lagTimer += dt;
            if (lagTimer > 2.5) {
              lagTimer = 0;
              rescueLocalToPartner('¡CON COMPAÑERO!');
            }
          } else {
            lagTimer = 0;
          }
        }
        camX += (targetCamX - camX) * Math.min(1, dt * 8);

        renderer.render(cctx, sim, camX, worldClock, null);
      }
    }

    bindInputs();
    ensureLuminaLoaded().then(loaded => {
      if (destroyed) return;
      L = loaded;
      renderer = L.createLuminaRenderer(W, H);
      audio = L.createLuminaAudio({ musicVolume: 0.34, sfxVolume: 0.65 });
      if (curState) applyState(curState);
      rafId = requestAnimationFrame(loop);
    }).catch(err => {
      if (destroyed) return;
      console.error('[lumina coop load]', err);
      container.innerHTML = `<div class="onl-error">${PV.icon('close', 22)}<span>NO SE PUDO CARGAR LUMINA QUEST</span></div>`;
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
          partner.expression = row.expression || 'happy';
          partner.crouching = !!row.crouching;
          partner.hp = Number.isFinite(row.hp) ? row.hp : partner.hp;
        } else if (ev.type === 'coop_event' && ev.by !== ctx.me && simHandle) {
          if (ev.kind === 'coin' && audio) audio.play('coin');
          else if (ev.kind === 'gem' && audio) audio.play('gem');
          else if (ev.kind === 'switch' && audio) audio.play('switch');
          else if (ev.kind === 'checkpoint' && audio) audio.play('checkpoint');
          else if (ev.kind === 'boss_hit' && audio) audio.play(ev.bossDefeated ? 'bossDefeated' : 'bossHit');
          else if (ev.kind === 'rescue' && simHandle.sim.spawnBurst) {
            simHandle.sim.spawnBurst(ev.x + 12, ev.y + 18, '#67E8F9', 10, 180, 180, 'star');
          }
        }
      },
      destroy() {
        destroyed = true;
        if (rafId) cancelAnimationFrame(rafId);
        ac.abort();
        if (audio) {
          try { audio.destroy(); } catch (_) {}
          audio = null;
        }
      }
    };
  });
})();
