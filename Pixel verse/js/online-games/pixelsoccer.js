/* PIXELVERSE — online 3D game: pixelsoccer (PIXEL SOCCER 3D Online 1v1 / 2v2)
   Lazily loads Three.js, pbr-kit and js/games/soccer/*, renders all 4 PBR stadiums,
   smoothly interpolates authoritative server ball & players, shows floating name/team
   sprites, quick tactical signals (2v2), PC + multitouch controls and full WebGL cleanup. */
(function () {
  'use strict';
  const PV = window.PV;

  const SEND_MS = 50;
  const SIGNAL_LIST = [
    { id: 'pass', key: '1', label: '¡Pásala!' },
    { id: 'attack', key: '2', label: '¡Ataco!' },
    { id: 'defend', key: '3', label: '¡Defiendo!' },
    { id: 'nice_shot', key: '4', label: '¡Buen tiro!' }
  ];

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function shortAngleDelta(from, to) {
    let d = to - from;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return d;
  }
  function fmtClock(sec) {
    const t = Math.max(0, Math.ceil(Number(sec) || 0));
    const m = Math.floor(t / 60);
    const s = t % 60;
    return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
  }

  function disposeSceneFallback(scene) {
    const geos = new Set();
    const mats = new Set();
    const texs = new Set();
    if (scene && scene.background && typeof scene.background.dispose === 'function') {
      texs.add(scene.background);
    }
    if (scene && typeof scene.traverse === 'function') {
      scene.traverse(obj => {
        if (obj.geometry && typeof obj.geometry.dispose === 'function') geos.add(obj.geometry);
        if (obj.material) {
          const list = Array.isArray(obj.material) ? obj.material : [obj.material];
          list.forEach(m => {
            if (!m) return;
            mats.add(m);
            ['map', 'bumpMap', 'roughnessMap', 'emissiveMap'].forEach(k => {
              if (m[k] && typeof m[k].dispose === 'function') texs.add(m[k]);
            });
          });
        }
      });
    }
    geos.forEach(g => g.dispose());
    mats.forEach(m => m.dispose());
    texs.forEach(t => t.dispose());
  }

  function createNameSprite(THREE, label, teamIdx, isAI, isMe) {
    if (typeof document === 'undefined' || !THREE.Sprite || !THREE.SpriteMaterial || !THREE.CanvasTexture) return null;
    try {
      const cv = document.createElement('canvas');
      cv.width = 256;
      cv.height = 72;
      const c2d = cv.getContext('2d');
      if (!c2d) return null;
      const accent = teamIdx === 0 ? '#00e5ff' : '#ff5c72';

      const draw = (txt, aiFlag, sigText) => {
        c2d.clearRect(0, 0, 256, 72);
        if (sigText) {
          c2d.fillStyle = 'rgba(250, 204, 21, 0.95)';
          c2d.fillRect(28, 0, 200, 26);
          c2d.fillStyle = '#0f172a';
          c2d.font = 'bold 16px sans-serif';
          c2d.textAlign = 'center';
          c2d.textBaseline = 'middle';
          c2d.fillText(String(sigText).slice(0, 14), 128, 13);
        }
        c2d.fillStyle = isMe ? 'rgba(0, 42, 58, 0.92)' : (aiFlag ? 'rgba(30, 41, 59, 0.72)' : 'rgba(7, 11, 24, 0.86)');
        c2d.strokeStyle = isMe ? '#facc15' : (aiFlag ? '#94a3b8' : accent);
        c2d.lineWidth = 4;
        c2d.fillRect(10, 30, 236, 36);
        c2d.strokeRect(10, 30, 236, 36);
        c2d.fillStyle = '#ffffff';
        c2d.font = 'bold 20px sans-serif';
        c2d.textAlign = 'center';
        c2d.textBaseline = 'middle';
        const shown = (txt ? String(txt).slice(0, 11) : 'BOT') + (aiFlag && !isMe ? ' [IA]' : '');
        c2d.fillText(shown, 128, 48);
      };

      draw(label, isAI, null);
      const tex = new THREE.CanvasTexture(cv);
      const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
      const sp = new THREE.Sprite(mat);
      sp.scale.set(3.2, 0.9, 1);
      sp.position.set(0, 2.95, 0);
      sp.userData = {
        label,
        isAI,
        sigText: null,
        tex,
        update(nextLabel, nextAI, nextSig) {
          if (sp.userData.label === nextLabel && sp.userData.isAI === nextAI && sp.userData.sigText === nextSig) return;
          sp.userData.label = nextLabel;
          sp.userData.isAI = nextAI;
          sp.userData.sigText = nextSig;
          draw(nextLabel, nextAI, nextSig);
          if (tex) tex.needsUpdate = true;
        }
      };
      return sp;
    } catch (_) {
      return null;
    }
  }

  function pixelSoccerOnlineFactory(ctx) {
    const root = ctx.mountEl;
    const perfMode = typeof document !== 'undefined' && document.body && document.body.classList && document.body.classList.contains('perf-mode');
    const ac = new AbortController();
    const sig = ac.signal;

    let destroyed = false;
    let rafId = 0;
    let state = null;
    let threeReady = false;
    let builtStadiumId = null;
    let renderer = null;
    let scene = null;
    let camera = null;
    let sky = null;
    let stadiumBuilt = null;
    let gpuParticles = null;
    let speedFx = null;
    let pbrSets = {};
    let ro = null;
    let audio = null;
    let ballRig = null;
    let customSent = false;
    let lastSendAt = 0;
    let lastCdVal = 4;
    let bannerTimer = 0;
    let signalFeedTimer = 0;
    let resultShown = false;

    const entityEntries = new Map(); // entityId -> { pm, sprite, sigText, sigUntil, curX..targetFacing, vx, vz, kick, tackle, cel, ctrlBy, isAI, customKey, number, team, role }
    const ballState = {
      curX: 0, curY: 0.42, curZ: 0,
      targetX: 0, targetY: 0.42, targetZ: 0,
      vx: 0, vy: 0, vz: 0,
      rotX: 0, rotZ: 0,
      isPowerShot: false,
      ownerId: null
    };
    const keys = new Set();
    const touchState = {
      joyX: 0, joyZ: 0,
      pass: false, longPass: false, shoot: false, sprint: false, tackle: false, jump: false
    };
    let lastActionBits = '';

    root.innerHTML =
      '<div class="ps-stage ps-online-stage" data-ps-stage>' +
        '<div class="hs-loading" data-ps-loading>CARGANDO ESTADIO 3D…</div>' +
        '<div class="ps-hud">' +
          '<div class="ps-scoreboard">' +
            '<span class="ps-team ps-team-a-txt">AZUL</span>' +
            '<b class="ps-score" data-ps-score>0 - 0</b>' +
            '<span class="ps-team ps-team-b-txt">ROJO</span>' +
            '<span class="ps-clock" data-ps-clock>03:00</span>' +
          '</div>' +
          '<div class="ps-hud-r">' +
            '<span class="ps-stadium-chip" data-ps-fmt>1v1</span>' +
            '<span class="ps-stadium-chip" data-ps-stadium>—</span>' +
          '</div>' +
        '</div>' +
        '<div class="ps-countdown" data-ps-cd hidden>3</div>' +
        '<div class="ps-goal-banner" data-ps-banner hidden>¡GOOOOL!</div>' +
        '<div class="ps-sig-feed" data-ps-sig-feed hidden></div>' +
        '<div class="ps-bars">' +
          '<div class="ps-bar-row"><span>POTENCIA</span><div class="ps-bar"><i class="ps-bar-power" data-ps-power style="width:0%"></i></div></div>' +
          '<div class="ps-bar-row"><span>SPRINT</span><div class="ps-bar"><i class="ps-bar-stam" data-ps-stam style="width:100%"></i></div></div>' +
        '</div>' +
        '<div class="ps-signals-bar" data-ps-signals hidden>' +
          SIGNAL_LIST.map(s => '<button type="button" class="ps-sig-btn" data-ps-sig="' + s.id + '"><kbd>' + s.key + '</kbd>' + esc(s.label) + '</button>').join('') +
        '</div>' +
        '<div class="ps-touch">' +
          '<div class="ps-joy" data-ps-joy><div class="ps-joy-knob" data-ps-knob></div></div>' +
          '<div class="ps-touch-r">' +
            '<button type="button" class="ps-tbtn ps-tbtn-sm" data-pst="sprint">SPRINT</button>' +
            '<button type="button" class="ps-tbtn ps-tbtn-sm" data-pst="tackle">ENTRADA</button>' +
            '<button type="button" class="ps-tbtn" data-pst="pass">PASE</button>' +
            '<button type="button" class="ps-tbtn ps-tbtn-sm" data-pst="longPass">LARGO</button>' +
            '<button type="button" class="ps-tbtn ps-tbtn-shoot" data-pst="shoot">TIRO</button>' +
          '</div>' +
        '</div>' +
        '<div class="ps-results-overlay" data-ps-result hidden></div>' +
      '</div>';

    const stage = root.querySelector('[data-ps-stage]');
    const loadingEl = root.querySelector('[data-ps-loading]');
    const elScore = root.querySelector('[data-ps-score]');
    const elClock = root.querySelector('[data-ps-clock]');
    const elFmt = root.querySelector('[data-ps-fmt]');
    const elStadium = root.querySelector('[data-ps-stadium]');
    const elCd = root.querySelector('[data-ps-cd]');
    const elBanner = root.querySelector('[data-ps-banner]');
    const elSigFeed = root.querySelector('[data-ps-sig-feed]');
    const elPower = root.querySelector('[data-ps-power]');
    const elStam = root.querySelector('[data-ps-stam]');
    const elSignals = root.querySelector('[data-ps-signals]');
    const elResult = root.querySelector('[data-ps-result]');

    function showBanner(text, sec) {
      if (!elBanner) return;
      elBanner.textContent = text;
      elBanner.hidden = false;
      bannerTimer = sec || 1.9;
    }

    function sendSignal(sigId) {
      if (destroyed || !state || !sigId) return;
      if (typeof ctx.action === 'function') {
        ctx.action('signal', { signalId: sigId }, { silent: true });
      }
    }

    function currentInput() {
      const moveX = clamp(
        ((keys.has('KeyD') || keys.has('ArrowRight')) ? 1 : 0) -
        ((keys.has('KeyA') || keys.has('ArrowLeft')) ? 1 : 0) + touchState.joyX,
        -1, 1
      );
      const moveZ = clamp(
        ((keys.has('KeyS') || keys.has('ArrowDown')) ? 1 : 0) -
        ((keys.has('KeyW') || keys.has('ArrowUp')) ? 1 : 0) + touchState.joyZ,
        -1, 1
      );
      return {
        moveX: Math.round(moveX * 100) / 100,
        moveZ: Math.round(moveZ * 100) / 100,
        sprint: keys.has('ShiftLeft') || keys.has('ShiftRight') || touchState.sprint,
        pass: keys.has('KeyJ') || keys.has('KeyZ') || touchState.pass,
        longPass: keys.has('KeyK') || keys.has('KeyX') || touchState.longPass,
        shoot: keys.has('Space') || keys.has('KeyL') || touchState.shoot,
        tackle: keys.has('KeyE') || touchState.tackle,
        jump: keys.has('KeyC') || touchState.jump,
        switchPlayer: keys.has('KeyQ') || keys.has('Tab')
      };
    }

    function sendInput(force) {
      if (destroyed || !state || !ctx.socket || (state.phase !== 'playing' && state.phase !== 'goal')) return;
      const inp = currentInput();
      const actionBits = [
        inp.sprint ? 1 : 0, inp.pass ? 1 : 0, inp.longPass ? 1 : 0,
        inp.shoot ? 1 : 0, inp.tackle ? 1 : 0, inp.jump ? 1 : 0, inp.switchPlayer ? 1 : 0
      ].join('');
      const bitsChanged = actionBits !== lastActionBits;
      const now = performance.now();
      if (!force && !bitsChanged && now - lastSendAt < SEND_MS) return;
      lastActionBits = actionBits;
      lastSendAt = now;
      ctx.socket.emit('game:action', {
        matchId: ctx.matchId,
        type: 'input',
        payload: inp
      });
    }

    function bindInputs() {
      const blocked = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'];
      window.addEventListener('keydown', e => {
        if (blocked.includes(e.code) && e.preventDefault) e.preventDefault();
        keys.add(e.code);
        if (state && state.format === '2v2') {
          if (e.code === 'Digit1') sendSignal('pass');
          else if (e.code === 'Digit2') sendSignal('attack');
          else if (e.code === 'Digit3') sendSignal('defend');
          else if (e.code === 'Digit4') sendSignal('nice_shot');
        }
        sendInput(true);
      }, { signal: sig });
      window.addEventListener('keyup', e => {
        keys.delete(e.code);
        sendInput(true);
      }, { signal: sig });
      window.addEventListener('blur', () => {
        keys.clear();
        Object.keys(touchState).forEach(k => { if (typeof touchState[k] === 'boolean') touchState[k] = false; });
        touchState.joyX = 0; touchState.joyZ = 0;
        sendInput(true);
      }, { signal: sig });

      const sigBtns = stage.querySelectorAll ? stage.querySelectorAll('[data-ps-sig]') : [];
      sigBtns.forEach(btn => {
        btn.addEventListener('click', () => sendSignal(btn.dataset.psSig), { signal: sig });
      });

      const joyZone = stage.querySelector('[data-ps-joy]');
      const joyKnob = stage.querySelector('[data-ps-knob]');
      let joyPid = null, joyCx = 0, joyCy = 0;
      const maxR = 44;

      if (joyZone && joyKnob && joyZone.addEventListener) {
        const updateJoy = (clientX, clientY) => {
          const dx = clientX - joyCx;
          const dy = clientY - joyCy;
          const d = Math.hypot(dx, dy);
          const clamped = Math.min(maxR, d);
          const ang = Math.atan2(dy, dx);
          const kx = Math.cos(ang) * clamped;
          const ky = Math.sin(ang) * clamped;
          joyKnob.style.transform = 'translate(' + kx + 'px, ' + ky + 'px)';
          touchState.joyX = d > 6 ? (kx / maxR) : 0;
          touchState.joyZ = d > 6 ? (ky / maxR) : 0;
        };
        const resetJoy = () => {
          joyPid = null;
          joyKnob.style.transform = 'translate(0px, 0px)';
          touchState.joyX = 0;
          touchState.joyZ = 0;
          sendInput(true);
        };
        joyZone.addEventListener('pointerdown', e => {
          e.preventDefault();
          const rect = joyZone.getBoundingClientRect ? joyZone.getBoundingClientRect() : { left: 0, top: 0, width: 100, height: 100 };
          joyCx = rect.left + rect.width * 0.5;
          joyCy = rect.top + rect.height * 0.5;
          joyPid = e.pointerId;
          if (joyZone.setPointerCapture) try { joyZone.setPointerCapture(e.pointerId); } catch (_) {}
          updateJoy(e.clientX, e.clientY);
        }, { signal: sig });
        joyZone.addEventListener('pointermove', e => {
          if (joyPid !== null && e.pointerId === joyPid) { e.preventDefault(); updateJoy(e.clientX, e.clientY); }
        }, { signal: sig });
        joyZone.addEventListener('pointerup', e => { if (e.pointerId === joyPid) resetJoy(); }, { signal: sig });
        joyZone.addEventListener('pointercancel', e => { if (e.pointerId === joyPid) resetJoy(); }, { signal: sig });
      }

      const touchBtns = stage.querySelectorAll ? stage.querySelectorAll('[data-pst]') : [];
      touchBtns.forEach(btn => {
        const key = btn.dataset.pst;
        const on = e => { e.preventDefault(); touchState[key] = true; btn.classList.add('pressed'); sendInput(true); };
        const off = e => { e.preventDefault(); touchState[key] = false; btn.classList.remove('pressed'); sendInput(true); };
        btn.addEventListener('pointerdown', on, { signal: sig });
        btn.addEventListener('pointerup', off, { signal: sig });
        btn.addEventListener('pointercancel', off, { signal: sig });
        btn.addEventListener('pointerleave', off, { signal: sig });
      });
    }
    bindInputs();

    function ensureDeps() {
      const hasSoccer = window.PV_SOCCER && window.PV_SOCCER.stadiums && window.PV_SOCCER.characters && window.PV_SOCCER.physics && window.PV_SOCCER.ai;
      const pThree = PV.loadThree ? PV.loadThree() : Promise.resolve(window.THREE);
      const pPbr = PV.loadPbrKit ? PV.loadPbrKit() : Promise.resolve(window.PV_PBR || null);
      const pSoccer = (!hasSoccer && PV.loadGame) ? PV.loadGame('pixelsoccer') : Promise.resolve(true);
      return Promise.all([pThree, pPbr, pSoccer]).then(([THREE]) => {
        if (!THREE || !THREE.Scene || !window.PV_SOCCER) {
          throw new Error('Motor 3D o módulos de Pixel Soccer no disponibles');
        }
        return THREE;
      });
    }

    function labelForEntity(ent, playersList) {
      if (ent.ctrlBy && Array.isArray(playersList)) {
        const p = playersList.find(x => x.userId === ent.ctrlBy);
        if (p) return p.name;
      }
      return ent.role === 'gk' ? 'PORTERO' : (ent.team === 0 ? 'AZUL' : 'ROJO');
    }

    function syncEntities(s, quality) {
      if (!scene || !window.THREE || !window.PV_SOCCER || !s || !Array.isArray(s.entities)) return;
      const THREE = window.THREE;
      const CH = window.PV_SOCCER.characters;
      const q = quality || { perfMode };
      const homeTeamDef = CH.getTeam('sky_athletic');
      const awayTeamDef = CH.getTeam('crimson_rovers');
      const myEntityId = s.you ? s.you.entityId : null;

      s.entities.forEach(ent => {
        const isMe = ent.id === myEntityId || ent.ctrlBy === ctx.me;
        const ownerPlayer = ent.ctrlBy && Array.isArray(s.players) ? s.players.find(p => p.userId === ent.ctrlBy) : null;
        const cust = ownerPlayer && ownerPlayer.custom ? ownerPlayer.custom : null;
        const customKey = cust ? JSON.stringify(cust) : '';
        const lbl = labelForEntity(ent, s.players);
        let entry = entityEntries.get(ent.id);

        if (!entry) {
          const teamDef = ent.team === 0 ? homeTeamDef : awayTeamDef;
          const pm = CH.buildPlayerMesh(THREE, {
            team: teamDef,
            role: ent.role,
            number: (cust && cust.number) || ent.number || 10,
            custom: ent.role === 'gk' ? null : cust
          }, q);
          const sprite = createNameSprite(THREE, lbl, ent.team, !!ent.isAI, isMe);
          if (sprite && pm.root) pm.root.add(sprite);
          pm.root.position.set(ent.x || 0, 0, ent.z || 0);
          scene.add(pm.root);
          entry = {
            id: ent.id,
            team: ent.team,
            role: ent.role,
            pm,
            sprite,
            customKey,
            sigText: null,
            sigUntil: 0,
            curX: ent.x || 0, curY: ent.y || 0, curZ: ent.z || 0, curFacing: ent.facing || 0,
            targetX: ent.x || 0, targetY: ent.y || 0, targetZ: ent.z || 0, targetFacing: ent.facing || 0,
            vx: ent.vx || 0, vz: ent.vz || 0,
            stamina: ent.stamina != null ? ent.stamina : 100,
            shootCharge: ent.shootCharge || 0,
            kick: !!ent.kick,
            tackle: !!ent.tackle,
            cel: !!ent.cel,
            ctrlBy: ent.ctrlBy || null,
            isAI: !!ent.isAI,
            isMe
          };
          entityEntries.set(ent.id, entry);
        } else {
          if (ent.role !== 'gk' && customKey && entry.customKey !== customKey) {
            scene.remove(entry.pm.root);
            const teamDef = ent.team === 0 ? homeTeamDef : awayTeamDef;
            const pm = CH.buildPlayerMesh(THREE, {
              team: teamDef,
              role: ent.role,
              number: (cust && cust.number) || ent.number || 10,
              custom: cust
            }, q);
            if (entry.sprite && pm.root) pm.root.add(entry.sprite);
            pm.root.position.set(entry.curX, 0, entry.curZ);
            scene.add(pm.root);
            entry.pm = pm;
            entry.customKey = customKey;
          }
          entry.targetX = ent.x != null ? ent.x : entry.targetX;
          entry.targetY = ent.y != null ? ent.y : entry.targetY;
          entry.targetZ = ent.z != null ? ent.z : entry.targetZ;
          entry.targetFacing = ent.facing != null ? ent.facing : entry.targetFacing;
          entry.vx = ent.vx || 0;
          entry.vz = ent.vz || 0;
          entry.stamina = ent.stamina != null ? ent.stamina : entry.stamina;
          entry.shootCharge = ent.shootCharge || 0;
          entry.kick = !!ent.kick;
          entry.tackle = !!ent.tackle;
          entry.cel = !!ent.cel;
          entry.ctrlBy = ent.ctrlBy || null;
          entry.isAI = !!ent.isAI;
          entry.isMe = isMe;
          if (entry.sprite && entry.sprite.userData && entry.sprite.userData.update) {
            const activeSig = performance.now() < entry.sigUntil ? entry.sigText : null;
            entry.sprite.userData.update(lbl, entry.isAI, activeSig);
          }
        }
      });
    }

    function applyBallTarget(b) {
      if (!b) return;
      const dist = Math.hypot((b.x || 0) - ballState.curX, (b.z || 0) - ballState.curZ);
      ballState.targetX = b.x || 0;
      ballState.targetY = b.y != null ? b.y : 0.42;
      ballState.targetZ = b.z || 0;
      ballState.vx = b.vx || 0;
      ballState.vy = b.vy || 0;
      ballState.vz = b.vz || 0;
      ballState.rotX = b.rotX || 0;
      ballState.rotZ = b.rotZ || 0;
      ballState.isPowerShot = !!b.isPowerShot;
      ballState.ownerId = b.ownerId || null;
      if (dist > 8.5) {
        ballState.curX = ballState.targetX;
        ballState.curY = ballState.targetY;
        ballState.curZ = ballState.targetZ;
      }
    }

    function playEvents(evs) {
      if (!Array.isArray(evs)) return;
      evs.forEach(ev => {
        if (ev.type === 'post_hit') {
          if (audio) audio.play('post_hit');
          showBanner('¡AL POSTE!', 0.95);
          if (gpuParticles && gpuParticles.supported) {
            gpuParticles.emitBurst(ev.x || 0, ev.y || 1.5, ev.z || 0, 0xffffff, 18, { spread: 7, upSpeed: 3.5, life: 0.45, size: 0.6 });
          }
        } else if (ev.type === 'power_shot') {
          if (audio) audio.play('power_shot');
          if (gpuParticles && gpuParticles.supported) {
            gpuParticles.emitBurst(ev.x || 0, ev.y || 0.5, ev.z || 0, 0x00e5ff, 14, { spread: 5, upSpeed: 2, life: 0.35, size: 0.65 });
          }
        } else if (ev.type === 'kick') { if (audio) audio.play('kick'); }
        else if (ev.type === 'pass') { if (audio) audio.play('pass'); }
        else if (ev.type === 'tackle' || ev.type === 'tackle_steal') { if (audio) audio.play('tackle'); }
        else if (ev.type === 'save') { if (audio) audio.play('save'); }
      });
    }

    function renderResultOverlay(s) {
      if (!elResult || resultShown) return;
      resultShown = true;
      const sc0 = (s.score && s.score[0]) || 0;
      const sc1 = (s.score && s.score[1]) || 0;
      const myTeam = s.you ? s.you.team : 0;
      const title = sc0 === sc1
        ? 'EMPATE'
        : ((sc0 > sc1 ? 0 : 1) === myTeam ? '🏆 ¡VICTORIA!' : 'DERROTA');
      elResult.hidden = false;
      elResult.innerHTML =
        '<div class="ps-results-card">' +
          '<span class="ps-kicker">FINAL DEL PARTIDO · ' + esc((s.format || '1v1').toUpperCase()) + '</span>' +
          '<h2>' + title + '</h2>' +
          '<div class="ps-final-score">AZUL <b>' + sc0 + ' - ' + sc1 + '</b> ROJO</div>' +
          '<div class="ps-res-actions">' +
            '<button type="button" class="btn btn-primary btn-sm" data-ps-ready>✓ Volver al lobby</button>' +
          '</div>' +
        '</div>';
      const btn = elResult.querySelector('[data-ps-ready]');
      if (btn && btn.addEventListener) {
        btn.addEventListener('click', () => {
          btn.disabled = true;
          ctx.action('ready_result', {}, { silent: true });
        }, { signal: sig });
      }
      if (audio) audio.play(sc0 === sc1 ? 'whistle' : (((sc0 > sc1 ? 0 : 1) === myTeam) ? 'win' : 'lose'));
    }

    function ensureWorld(s) {
      if (destroyed || !threeReady || !s || !window.THREE || !window.PV_SOCCER) return;
      if (builtStadiumId === s.stadiumId && scene) return;

      const THREE = window.THREE;
      const S = window.PV_SOCCER;
      const ST = S.stadiums, CH = S.characters;
      const PBR = (window.PV_PBR && window.PV_PBR.createPBRTextureSet) ? window.PV_PBR : null;
      const quality = PBR
        ? PBR.detectQuality({ perfMode })
        : { tier: perfMode ? 'low' : 'high', perfMode, texSize: 128, dpr: 1, antialias: !perfMode, shadows: !perfMode, shadowMapSize: 512, maxParticles: 140, bumpScale: 0.08 };

      builtStadiumId = s.stadiumId;
      const stadium = ST.getStadium(s.stadiumId);
      if (loadingEl) loadingEl.hidden = true;
      if (elStadium) elStadium.textContent = stadium.name;
      if (elFmt) elFmt.textContent = (s.format || '1v1').toUpperCase();
      if (elSignals) elSignals.hidden = s.format !== '2v2';

      try {
        renderer = new THREE.WebGLRenderer({ antialias: quality.antialias, powerPreference: 'high-performance' });
      } catch (_) {
        if (loadingEl) { loadingEl.hidden = false; loadingEl.textContent = 'WebGL no disponible en este dispositivo.'; }
        return;
      }
      if (PBR && PBR.configureRenderer) PBR.configureRenderer(THREE, renderer, quality);
      else if (renderer.setPixelRatio) renderer.setPixelRatio(quality.dpr);

      const canvas = renderer.domElement;
      if (canvas) {
        canvas.className = 'ps-canvas';
        stage.insertBefore(canvas, stage.firstChild);
      }

      scene = new THREE.Scene();
      if (PBR && PBR.createAtmosphericSky) {
        sky = PBR.createAtmosphericSky(THREE, Object.assign({ radius: 240 }, stadium.sky));
        if (sky.background) scene.background = sky.background;
        if (sky.fog) scene.fog = sky.fog;
        if (sky.mesh) scene.add(sky.mesh);
      } else {
        scene.background = new THREE.Color(stadium.sky.midColor);
      }

      pbrSets = PBR ? {
        stone: PBR.createPBRTextureSet(THREE, 'stone', { size: quality.texSize }),
        metal: PBR.createPBRTextureSet(THREE, 'metal', { size: quality.texSize }),
        neon: PBR.createPBRTextureSet(THREE, 'neon', { size: quality.texSize, accent: '#' + stadium.accent.toString(16).padStart(6, '0') })
      } : {};

      camera = new THREE.PerspectiveCamera(48, (stage.clientWidth || 800) / Math.max(1, stage.clientHeight || 500), 0.2, 360);
      const resize = () => {
        if (!camera || !renderer) return;
        const w = stage.clientWidth || 800;
        const h = Math.max(1, stage.clientHeight || 500);
        camera.aspect = w / h;
        if (camera.updateProjectionMatrix) camera.updateProjectionMatrix();
        if (renderer.setSize) renderer.setSize(w, h, false);
      };
      resize();
      if (typeof ResizeObserver !== 'undefined') { ro = new ResizeObserver(resize); ro.observe(stage); }
      window.addEventListener('resize', resize, { signal: sig });

      scene.add(new THREE.HemisphereLight(stadium.ambientColor, stadium.outerColor, stadium.ambientIntensity));
      const sun = new THREE.DirectionalLight(stadium.sky.sunColor, stadium.sunIntensity);
      sun.position.set(28, 48, 34);
      if (quality.shadows && sun.shadow && sun.shadow.mapSize) {
        sun.castShadow = true;
        sun.shadow.mapSize.width = quality.shadowMapSize;
        sun.shadow.mapSize.height = quality.shadowMapSize;
      }
      scene.add(sun);

      stadiumBuilt = ST.buildStadiumScene(THREE, stadium, pbrSets, quality);
      scene.add(stadiumBuilt.group);

      ballRig = CH.buildBallMesh(THREE, stadium.theme, ST.FIELD.ballRadius, quality);
      scene.add(ballRig.mesh);
      scene.add(ballRig.shadowMesh);

      if (PBR && PBR.createGPUParticleSystem) {
        gpuParticles = PBR.createGPUParticleSystem(THREE, { maxParticles: quality.maxParticles, pointScale: 240 });
        if (gpuParticles.supported && gpuParticles.points) scene.add(gpuParticles.points);
      }
      if (PBR && PBR.createSpeedLinesEffect) speedFx = PBR.createSpeedLinesEffect(stage);

      if (S.audio && typeof S.audio.createSoccerAudio === 'function') {
        audio = S.audio.createSoccerAudio();
        audio.startMusic(stadium.theme);
      }

      if (!customSent && CH.loadCustom) {
        customSent = true;
        ctx.action('custom', CH.loadCustom(), { silent: true });
      }

      if (s.ball) {
        ballState.curX = ballState.targetX = s.ball.x || 0;
        ballState.curY = ballState.targetY = s.ball.y != null ? s.ball.y : 0.42;
        ballState.curZ = ballState.targetZ = s.ball.z || 0;
      }
      syncEntities(s, quality);
      startLoop(stadium);
    }

    function startLoop(stadium) {
      if (rafId || destroyed) return;
      const CH = window.PV_SOCCER.characters;
      const ST = window.PV_SOCCER.stadiums;
      const camPos = { x: -4, y: 24, z: 31 };
      const camLook = { x: 0, y: 0.8, z: 0 };
      let lastNow = performance.now();

      function loop(now) {
        if (destroyed) return;
        rafId = requestAnimationFrame(loop);
        const dt = Math.min(0.05, Math.max(0, (now - lastNow) / 1000));
        lastNow = now;
        const tSec = now * 0.001;

        if (bannerTimer > 0) {
          bannerTimer -= dt;
          if (bannerTimer <= 0 && elBanner) elBanner.hidden = true;
        }
        if (signalFeedTimer > 0) {
          signalFeedTimer -= dt;
          if (signalFeedTimer <= 0 && elSigFeed) elSigFeed.hidden = true;
        }

        if (state && state.phase === 'countdown' && elCd) {
          const remMs = ctx.remaining(state.countdownEndsAt);
          const cVal = Math.max(1, Math.ceil(remMs / 1000));
          elCd.hidden = false;
          elCd.textContent = String(cVal);
          if (cVal !== lastCdVal) {
            lastCdVal = cVal;
            if (audio) audio.play('touch');
          }
        }

        if (state && (state.phase === 'playing' || state.phase === 'goal')) {
          sendInput(false);
        }

        // Smooth interpolation for entities
        const lerpE = 1 - Math.exp(-15 * dt);
        let myEntry = null;
        entityEntries.forEach(e => {
          e.curX += (e.targetX - e.curX) * lerpE;
          e.curY += (e.targetY - e.curY) * lerpE;
          e.curZ += (e.targetZ - e.curZ) * lerpE;
          e.curFacing += shortAngleDelta(e.curFacing, e.targetFacing) * lerpE;
          if (e.isMe) myEntry = e;
          CH.animatePlayerMesh(e.pm, {
            x: e.curX,
            y: e.curY,
            z: e.curZ,
            vx: e.vx,
            vz: e.vz,
            facing: e.curFacing,
            isControlled: e.isMe,
            kickAnimTimer: e.kick ? 0.2 : 0,
            tackleTimer: e.tackle ? 0.2 : 0,
            celebrateTimer: e.cel ? 1 : 0
          }, tSec);
          if (e.sprite && e.sprite.userData && e.sprite.userData.update) {
            const activeSig = now < e.sigUntil ? e.sigText : null;
            e.sprite.userData.update(e.sprite.userData.label, e.isAI, activeSig);
          }
        });

        // Smooth interpolation + light prediction for ball
        const lerpB = 1 - Math.exp(-18 * dt);
        const predX = ballState.targetX + ballState.vx * 0.015;
        const predY = ballState.targetY + ballState.vy * 0.015;
        const predZ = ballState.targetZ + ballState.vz * 0.015;
        ballState.curX += (predX - ballState.curX) * lerpB;
        ballState.curY += (Math.max(0.42, predY) - ballState.curY) * lerpB;
        ballState.curZ += (predZ - ballState.curZ) * lerpB;

        if (ballRig) {
          ballRig.mesh.position.set(ballState.curX, ballState.curY, ballState.curZ);
          ballRig.mesh.rotation.x = ballState.rotX;
          ballRig.mesh.rotation.z = ballState.rotZ;
          ballRig.shadowMesh.position.set(ballState.curX, 0.04, ballState.curZ);
          const sScale = Math.max(0.45, 1.0 - (ballState.curY - 0.42) * 0.08);
          ballRig.shadowMesh.scale.set(sScale, 1, sScale);
          if (ballRig.shadowMat) ballRig.shadowMat.opacity = Math.max(0.14, 0.48 - (ballState.curY - 0.42) * 0.05);
        }

        if (gpuParticles && gpuParticles.supported) {
          if (ballState.isPowerShot) {
            gpuParticles.emitTrail(ballState.curX, ballState.curY, ballState.curZ, stadium.theme === 'neon' ? 0xff2bd6 : 0xfacc15, { count: 3, size: 0.95, life: 0.36, gravity: 0 });
          }
          gpuParticles.update(dt);
        }

        if (stadiumBuilt) ST.updateStadiumAnim(stadiumBuilt, tSec, state && state.phase === 'goal' ? 1 : 0);

        // Dynamic camera framing ball + controlled player
        const focusX = myEntry ? myEntry.curX : ballState.curX;
        const focusZ = myEntry ? myEntry.curZ : ballState.curZ;
        let tLookX = ballState.curX * 0.68 + focusX * 0.32;
        let tLookZ = ballState.curZ * 0.65 + focusZ * 0.35;
        let tCamX = clamp(tLookX - 2.2, -24, 24);
        let tCamY = 22;
        let tCamZ = clamp(tLookZ + 29, 18, 38);
        if (state && state.phase === 'goal') {
          tLookX = ballState.curX;
          tLookZ = ballState.curZ;
          tCamX = clamp(ballState.curX * 0.72, -26, 26);
          tCamY = 12.5;
          tCamZ = clamp(ballState.curZ + 18, 12, 26);
        }
        const f = 1 - Math.exp(-5.5 * dt);
        camPos.x += (tCamX - camPos.x) * f;
        camPos.y += (tCamY - camPos.y) * f;
        camPos.z += (tCamZ - camPos.z) * f;
        camLook.x += (tLookX - camLook.x) * f;
        camLook.z += (tLookZ - camLook.z) * f;
        camera.position.set(camPos.x, camPos.y, camPos.z);
        camera.lookAt(camLook.x, 0.85, camLook.z);

        if (speedFx) speedFx.update(ballState.isPowerShot ? 0.55 : 0);
        if (sky) sky.update(camera.position, tSec);

        // HUD DOM updates
        if (state) {
          if (elScore && Array.isArray(state.score)) elScore.textContent = state.score[0] + ' - ' + state.score[1];
          if (elClock) elClock.textContent = state.goldenGoal ? 'GOL ORO' : fmtClock(state.timeLeft);
          if (elPower && myEntry) elPower.style.width = Math.round((myEntry.shootCharge || 0) * 100) + '%';
          if (elStam && myEntry) elStam.style.width = Math.round(myEntry.stamina || 0) + '%';
        }

        renderer.render(scene, camera);
      }
      rafId = requestAnimationFrame(loop);
    }

    ensureDeps().then(() => {
      if (destroyed) return;
      threeReady = true;
      if (state) ensureWorld(state);
    }).catch(() => {
      if (!destroyed && loadingEl) {
        loadingEl.hidden = false;
        loadingEl.textContent = 'No se pudo cargar el motor 3D de Pixel Soccer.';
      }
    });

    return {
      update(s) {
        if (destroyed || !s) return;
        const prevPhase = state ? state.phase : '';
        state = s;
        ensureWorld(s);
        if (elFmt) elFmt.textContent = (s.format || '1v1').toUpperCase();
        if (elSignals) elSignals.hidden = s.format !== '2v2';
        if (s.ball) applyBallTarget(s.ball);
        syncEntities(s);

        if (prevPhase === 'countdown' && s.phase === 'playing' && elCd) {
          elCd.textContent = '¡SAQUE!';
          elCd.hidden = false;
          if (audio) audio.play('whistle');
          setTimeout(() => { if (!destroyed && elCd) elCd.hidden = true; }, 700);
        } else if (s.phase === 'playing' && elCd && elCd.textContent !== '¡SAQUE!') {
          elCd.hidden = true;
        }
        if (s.phase === 'result') {
          renderResultOverlay(s);
        }
      },
      event(ev) {
        if (destroyed || !ev) return;
        if (ev.type === 'snap') {
          if (state) {
            if (Array.isArray(ev.score)) state.score = ev.score;
            if (ev.timeLeft != null) state.timeLeft = ev.timeLeft;
            if (ev.goldenGoal != null) state.goldenGoal = ev.goldenGoal;
            if (ev.phase) state.phase = ev.phase;
          }
          if (ev.ball) applyBallTarget(ev.ball);
          if (Array.isArray(ev.entities)) {
            ev.entities.forEach(u => {
              const e = entityEntries.get(u.id);
              if (!e) return;
              e.targetX = u.x;
              e.targetY = u.y || 0;
              e.targetZ = u.z;
              e.targetFacing = u.facing || 0;
              e.vx = u.vx || 0;
              e.vz = u.vz || 0;
              e.stamina = u.stamina != null ? u.stamina : e.stamina;
              e.shootCharge = u.shootCharge || 0;
              e.kick = !!u.kick;
              e.tackle = !!u.tackle;
              e.cel = !!u.cel;
              e.ctrlBy = u.ctrlBy || null;
              e.isAI = !!u.isAI;
              e.isMe = u.ctrlBy === ctx.me;
            });
          }
          if (Array.isArray(ev.events)) playEvents(ev.events);
        } else if (ev.type === 'kickoff') {
          if (elCd) {
            elCd.textContent = '¡SAQUE!';
            elCd.hidden = false;
            setTimeout(() => { if (!destroyed && elCd) elCd.hidden = true; }, 700);
          }
          if (audio) audio.play('whistle');
        } else if (ev.type === 'goal') {
          if (state && Array.isArray(ev.score)) state.score = ev.score;
          if (audio) audio.play('goal');
          const tLabel = ev.team === 0 ? 'AZUL' : 'ROJO';
          showBanner('¡GOOOOL ' + tLabel + '!', 2.4);
          if (gpuParticles && gpuParticles.supported) {
            gpuParticles.emitBurst(ballState.curX, 2.2, ballState.curZ, ev.team === 0 ? 0x00e5ff : 0xff5c72, 48, { spread: 10, upSpeed: 6, life: 1.1, size: 0.9 });
          }
        } else if (ev.type === 'golden_goal') {
          if (state) state.goldenGoal = true;
          if (audio) audio.play('whistle');
          showBanner('⚡ ¡GOL DE ORO!', 2.1);
        } else if (ev.type === 'signal') {
          const entry = ev.entityId ? entityEntries.get(ev.entityId) : null;
          if (entry) {
            entry.sigText = ev.text;
            entry.sigUntil = performance.now() + 2600;
          }
          if (elSigFeed) {
            elSigFeed.textContent = (ev.name || 'JUGADOR') + ': ' + (ev.text || '');
            elSigFeed.className = 'ps-sig-feed ' + (ev.team === 0 ? 'team-a' : 'team-b');
            elSigFeed.hidden = false;
            signalFeedTimer = 2.8;
          }
          if (audio) audio.play('touch');
        }
      },
      destroy() {
        if (destroyed) return;
        destroyed = true;
        if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
        ac.abort();
        if (ro) { ro.disconnect(); ro = null; }
        if (audio) { audio.dispose(); audio = null; }
        if (speedFx) { speedFx.dispose(); speedFx = null; }
        if (gpuParticles) { gpuParticles.dispose(); gpuParticles = null; }
        if (sky) { sky.dispose(); sky = null; }
        Object.values(pbrSets).forEach(set => { if (set && set.dispose) set.dispose(); });
        pbrSets = {};
        if (scene) {
          const disp = (window.PV_SOCCER && window.PV_SOCCER.scene && window.PV_SOCCER.scene.disposeScene) || disposeSceneFallback;
          disp(scene);
          scene = null;
        }
        if (renderer && typeof renderer.dispose === 'function') {
          renderer.dispose();
          renderer = null;
        }
        entityEntries.clear();
        ballRig = null;
        camera = null;
        stadiumBuilt = null;
        root.innerHTML = '';
      }
    };
  }

  PV.registerOnlineGame('pixelsoccer', pixelSoccerOnlineFactory);
})();
