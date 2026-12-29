/* PIXELVERSE — Onboarding & Authentication Modal UI.
   Supports real Supabase Auth accounts (sign in, register, upgrade quick profile
   preserving UUID, password recovery) and local legacy cookie mode in dev. */
(function () {
  'use strict';
  const PV = window.PV;
  const esc = PV.esc;
  const icon = PV.icon;

  const STARTER_AVATARS = ['astro', 'robot', 'ninja', 'knight', 'fox', 'alienArt'];
  const AVATAR_LABELS = {
    astro: 'Astro',
    robot: 'Robot',
    ninja: 'Ninja',
    knight: 'Caballero',
    fox: 'Zorro',
    alienArt: 'Alien'
  };

  function isSupa() {
    return !!(PV.supaAuth && PV.supaAuth.enabled);
  }

  function friendlyAuthError(err) {
    const code = (err && err.code) || '';
    const msg = String((err && err.message) || '');
    if (code === 'username_taken' || /ya está en uso|ya existe/i.test(msg)) {
      return 'Ese nombre de usuario ya está en uso. Prueba con otro.';
    }
    if (code === 'invalid_credentials' || /invalid login credentials/i.test(msg)) {
      return 'Correo/usuario o contraseña incorrectos.';
    }
    if (code === 'email_not_confirmed' || /email not confirmed/i.test(msg)) {
      return 'Confirma tu correo electrónico antes de iniciar sesión.';
    }
    if (code === 'user_already_exists' || code === 'email_taken' || /already registered|already been registered/i.test(msg)) {
      return 'Ese correo ya está registrado. Inicia sesión con tu cuenta.';
    }
    if (code === 'weak_password' || /password should be at least/i.test(msg)) {
      return 'La contraseña debe tener al menos 8 caracteres.';
    }
    if (/rate limit|too many/i.test(code + ' ' + msg)) {
      return 'Demasiados intentos seguidos. Espera un momento e inténtalo de nuevo.';
    }
    if (/anonymous/i.test(msg) && /disabled/i.test(msg)) {
      return 'El perfil rápido no está disponible ahora mismo. Regístrate con correo y contraseña.';
    }
    return msg || 'No se pudo completar la operación. Inténtalo de nuevo.';
  }

  function validEmail(v) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(v || '').trim());
  }

  function normalizeName(v) {
    return String(v == null ? '' : v).trim().toUpperCase();
  }

  async function finalizeAuth(toastTitle, toastMsg) {
    if (PV.net && PV.net.socket) {
      PV.net.disconnect();
    }
    await PV.progression.refresh();
    window.dispatchEvent(new CustomEvent('pv:progression-ready'));
    PV.refreshChrome();
    PV.closeModal();
    if (toastTitle) {
      PV.sfx('win');
      PV.toast({ title: toastTitle, msg: toastMsg || '', icon: 'user', color: 'var(--a1)', duration: 3000 });
    }
  }

  function openWelcome(opts) {
    opts = opts || {};
    const upgradeOnly = opts.tab === 'upgrade' && PV.progression.authenticated && PV.state.isGuest;
    let tab = upgradeOnly ? 'upgrade' : (opts.tab || (PV.progression.authenticated ? 'login' : 'quick'));
    if (tab === 'upgrade' && !upgradeOnly) tab = 'register';
    let selectedAvatar = STARTER_AVATARS.includes(PV.state.avatar) ? PV.state.avatar : 'astro';
    let pendingVerifyEmail = '';
    let errorMsg = opts.message || '';
    let infoMsg = '';
    let busy = false;

    const m = PV.modal({
      title: upgradeOnly ? 'Vincula tu cuenta' : 'Bienvenido a PIXELVERSE',
      body: '<div id="pv-auth-root"></div>'
    });
    const root = m.el.querySelector('#pv-auth-root');

    function render() {
      const supa = isSupa();
      const tabsHTML = upgradeOnly
        ? ''
        : `<div class="auth-tabs" role="tablist" aria-label="Opciones de cuenta">
            <button type="button" role="tab" aria-selected="${tab === 'quick'}" class="auth-tab ${tab === 'quick' ? 'active' : ''}" data-auth-tab="quick">Jugar rápido</button>
            <button type="button" role="tab" aria-selected="${tab === 'login'}" class="auth-tab ${tab === 'login' ? 'active' : ''}" data-auth-tab="login">Iniciar sesión</button>
            <button type="button" role="tab" aria-selected="${tab === 'register'}" class="auth-tab ${tab === 'register' ? 'active' : ''}" data-auth-tab="register">Registrarse</button>
          </div>`;

      const alertHTML =
        (errorMsg ? `<div class="auth-err" role="alert">${esc(errorMsg)}</div>` : '') +
        (infoMsg ? `<div class="auth-info" role="status">${esc(infoMsg)}</div>` : '');

      let formHTML = '';
      if (tab === 'quick') {
        const draftName = PV.state.name || '';
        formHTML = `
          <p class="auth-lead">Entra solo con tu nombre y avatar. Puedes vincular correo después.</p>
          <form id="pv-auth-form" class="auth-form" novalidate>
            <div class="field">
              <label for="auth-username">Nombre de usuario</label>
              <input id="auth-username" maxlength="16" placeholder="Ej: LUNA_STAR" value="${esc(draftName)}" autocomplete="nickname" spellcheck="false" required>
              <span class="auth-hint">3–16 caracteres: letras (A–Z), números (0–9), _ o -</span>
            </div>
            <div class="field">
              <label>Avatar inicial</label>
              <div class="auth-avatars">
                ${STARTER_AVATARS.map(id => `<button type="button" class="auth-ava-opt ${selectedAvatar === id ? 'active' : ''}" data-auth-ava="${id}" aria-label="${esc(AVATAR_LABELS[id] || id)}" aria-pressed="${selectedAvatar === id}">
                  ${PV.avatar({ avatar: id, palette: 'astral', expression: 'happy', accessory: 'none', frame: 'default' })}
                  <span>${esc(AVATAR_LABELS[id] || id)}</span>
                </button>`).join('')}
              </div>
            </div>
            <button class="btn btn-primary btn-block" type="submit" ${busy ? 'disabled' : ''}>${busy ? 'Entrando…' : `${icon('play', 14)} Entrar a PIXELVERSE`}</button>
          </form>`;
      } else if (tab === 'login') {
        formHTML = `
          <p class="auth-lead">Accede con tu cuenta para recuperar tu nivel, monedas, récords y apariencia guardada.</p>
          <form id="pv-auth-form" class="auth-form" novalidate>
            <div class="field">
              <label for="auth-ident">${supa ? 'Correo electrónico' : 'Correo o usuario'}</label>
              <input id="auth-ident" type="${supa ? 'email' : 'text'}" placeholder="${supa ? 'tu@correo.com' : 'tu@correo.com o usuario'}" autocomplete="username" spellcheck="false" required>
            </div>
            <div class="field">
              <label for="auth-pass">Contraseña</label>
              <input id="auth-pass" type="password" placeholder="••••••••" autocomplete="current-password" required>
            </div>
            <button class="btn btn-primary btn-block" type="submit" ${busy ? 'disabled' : ''}>${busy ? 'Verificando…' : `${icon('check', 14)} Iniciar sesión`}</button>
            ${supa ? `<button class="btn btn-ghost btn-sm btn-block" type="button" data-auth-action="recover" ${busy ? 'disabled' : ''}>¿Olvidaste tu contraseña?</button>` : ''}
            ${pendingVerifyEmail && supa ? `<button class="btn btn-ghost btn-sm btn-block" type="button" data-auth-action="resend" ${busy ? 'disabled' : ''}>Reenviar correo de confirmación</button>` : ''}
          </form>`;
      } else {
        const isUpgrade = tab === 'upgrade';
        const curName = isUpgrade ? (PV.state.name || '') : '';
        formHTML = `
          <p class="auth-lead">${isUpgrade
            ? 'Vincula un correo y contraseña para conservar tu ID, nivel, récords, monedas y apariencia en cualquier dispositivo.'
            : 'Crea una cuenta real para guardar todo tu progreso de forma permanente.'}</p>
          <form id="pv-auth-form" class="auth-form" novalidate>
            <div class="field">
              <label for="auth-username">Nombre de usuario</label>
              <input id="auth-username" maxlength="16" placeholder="Ej: NOVA_PILOT" value="${esc(curName)}" autocomplete="nickname" spellcheck="false" required>
              <span class="auth-hint">3–16 caracteres: letras (A–Z), números (0–9), _ o -</span>
            </div>
            <div class="field">
              <label for="auth-email">Correo electrónico</label>
              <input id="auth-email" type="email" placeholder="tu@correo.com" autocomplete="email" spellcheck="false" required>
            </div>
            <div class="field">
              <label for="auth-pass">Contraseña</label>
              <input id="auth-pass" type="password" placeholder="Mínimo 8 caracteres" autocomplete="new-password" minlength="8" required>
            </div>
            <button class="btn btn-primary btn-block" type="submit" ${busy ? 'disabled' : ''}>${busy ? 'Guardando…' : (isUpgrade ? `${icon('shield', 14)} Guardar cuenta` : `${icon('plus', 14)} Crear cuenta`)}</button>
            ${pendingVerifyEmail && supa ? `<button class="btn btn-ghost btn-sm btn-block" type="button" data-auth-action="resend" ${busy ? 'disabled' : ''}>Reenviar correo de confirmación</button>` : ''}
          </form>`;
      }

      const brandHeadHTML = `<div class="auth-brand-head">
        <span class="auth-brand-logo"><img class="brand-logo-img" src="assets/logo-pixelverse-circle.png" alt="PIXELVERSE" width="56" height="56" decoding="async"></span>
        <div class="auth-brand-copy">
          <b>PIXEL<span>VERSE</span></b>
          <small>${upgradeOnly ? 'Conserva tu progreso en la nube' : 'Tu salón multijugador en tiempo real'}</small>
        </div>
      </div>`;

      root.innerHTML = `${brandHeadHTML}${tabsHTML}${alertHTML}${formHTML}`;
      const form = root.querySelector('#pv-auth-form');
      if (form) form.addEventListener('submit', onSubmit);
    }

    async function handleQuick() {
      const inp = root.querySelector('#auth-username');
      const name = normalizeName(inp && inp.value);
      if (!PV.validName(name)) {
        errorMsg = 'Ingresa un nombre válido (3–16 caracteres: A–Z, 0–9, _ o -).';
        render();
        return;
      }
      if (isSupa()) {
        // If an anonymous session was already created (e.g., previous attempt hit username_taken),
        // reuse it instead of creating a duplicate auth user.
        const hasTok = !!(await PV.supaAuth.getAccessToken());
        if (!hasTok) {
          await PV.supaAuth.signInAnonymously({ username: name, avatar: selectedAvatar });
        }
        const me = await PV.net.me();
        if (!me) throw new Error('No se pudo validar tu perfil con el servidor.');
        const currentName = normalizeName(me.name || me.username);
        if (currentName !== name || me.avatar !== selectedAvatar) {
          await PV.progression.update({ name, avatar: selectedAvatar });
        } else {
          PV.progression.applyProfile(me);
        }
        await finalizeAuth('Perfil creado', `Bienvenido, ${name}`);
      } else {
        const user = await PV.net.ensureGuest({ explicit: true, name, avatar: selectedAvatar });
        if (normalizeName(user.name) !== name) {
          try {
            await PV.progression.update({ name, avatar: selectedAvatar });
          } catch (err) {
            throw err;
          }
        }
        await finalizeAuth('Perfil creado', `Bienvenido, ${name}`);
      }
    }

    async function handleLogin() {
      const ident = String((root.querySelector('#auth-ident') || {}).value || '').trim();
      const pass = String((root.querySelector('#auth-pass') || {}).value || '');
      if (!ident || !pass) {
        errorMsg = 'Completa tu correo/usuario y contraseña.';
        render();
        return;
      }
      if (isSupa()) {
        if (!validEmail(ident)) {
          errorMsg = 'Introduce un correo electrónico válido.';
          render();
          return;
        }
        pendingVerifyEmail = ident;
        await PV.supaAuth.signInEmail(ident, pass);
        PV.resetUserProgress();
        await finalizeAuth('Sesión iniciada', 'Tu progreso se cargó desde la nube.');
      } else {
        const out = await PV.net.api('POST', '/api/auth/login', { identifier: ident, password: pass });
        PV.resetUserProgress();
        PV.progression.applyProfile(out.user);
        await finalizeAuth('Sesión iniciada', `Hola de nuevo, ${out.user.name}`);
      }
    }

    async function handleRegister(isUpgrade) {
      const name = normalizeName((root.querySelector('#auth-username') || {}).value);
      const email = String((root.querySelector('#auth-email') || {}).value || '').trim().toLowerCase();
      const pass = String((root.querySelector('#auth-pass') || {}).value || '');
      if (!PV.validName(name)) {
        errorMsg = 'Nombre inválido: usa 3–16 caracteres (A–Z, 0–9, _ o -).';
        render();
        return;
      }
      if (!validEmail(email)) {
        errorMsg = 'Introduce un correo electrónico válido.';
        render();
        return;
      }
      if (pass.length < 8 || pass.length > 72) {
        errorMsg = 'La contraseña debe tener entre 8 y 72 caracteres.';
        render();
        return;
      }

      if (isSupa()) {
        pendingVerifyEmail = email;
        if (isUpgrade) {
          if (name !== normalizeName(PV.state.name)) {
            await PV.progression.update({ name });
          }
          const out = await PV.supaAuth.upgradeGuestToEmail(email, pass);
          if (out && out.confirmationPending) {
            infoMsg = 'Te enviamos un correo para confirmar tu cuenta. Revisa tu bandeja y tu spam.';
            render();
            return;
          }
          await finalizeAuth('Cuenta vinculada', `Tu progreso ahora pertenece a ${email}.`);
        } else {
          const out = await PV.supaAuth.signUpEmail(email, pass, { username: name });
          if (out && out.access_token) {
            PV.resetUserProgress();
            const me = await PV.net.me();
            if (me && normalizeName(me.name) !== name) {
              try { await PV.progression.update({ name }); } catch (e) {}
            }
            await finalizeAuth('Cuenta creada', `Bienvenido, ${name}`);
          } else {
            infoMsg = 'Cuenta creada. Revisa tu correo para confirmarla antes de iniciar sesión.';
            render();
          }
        }
      } else {
        const out = await PV.net.api('POST', '/api/auth/register', { username: name, email, password: pass });
        if (!isUpgrade) PV.resetUserProgress();
        PV.progression.applyProfile(out.user);
        await finalizeAuth(out.upgraded ? 'Cuenta vinculada' : 'Cuenta creada', `Bienvenido, ${out.user.name}`);
      }
    }

    async function onSubmit(e) {
      e.preventDefault();
      if (busy) return;
      errorMsg = '';
      infoMsg = '';
      busy = true;
      const btn = root.querySelector('button[type="submit"]');
      if (btn) btn.disabled = true;
      try {
        if (tab === 'quick') await handleQuick();
        else if (tab === 'login') await handleLogin();
        else await handleRegister(tab === 'upgrade');
      } catch (err) {
        errorMsg = friendlyAuthError(err);
      } finally {
        busy = false;
        if (root.isConnected) render();
      }
    }

    root.addEventListener('click', async e => {
      const tb = e.target.closest('[data-auth-tab]');
      if (tb && !busy) {
        tab = tb.dataset.authTab;
        errorMsg = '';
        infoMsg = '';
        PV.sfx('click');
        render();
        const first = root.querySelector('input');
        if (first) first.focus();
        return;
      }
      const ava = e.target.closest('[data-auth-ava]');
      if (ava && !busy) {
        selectedAvatar = ava.dataset.authAva;
        PV.sfx('click');
        render();
        return;
      }
      const act = e.target.closest('[data-auth-action]');
      if (!act || busy) return;
      const action = act.dataset.authAction;
      if (action === 'recover') {
        const email = String((root.querySelector('#auth-ident') || {}).value || '').trim();
        if (!validEmail(email)) {
          errorMsg = 'Escribe tu correo electrónico arriba para enviarte el enlace de recuperación.';
          render();
          return;
        }
        busy = true;
        errorMsg = '';
        infoMsg = '';
        render();
        try {
          await PV.supaAuth.resetPasswordForEmail(email);
          infoMsg = 'Si el correo está registrado, recibirás un enlace para restablecer tu contraseña.';
        } catch (err) {
          errorMsg = friendlyAuthError(err);
        } finally {
          busy = false;
          if (root.isConnected) render();
        }
      } else if (action === 'resend' && pendingVerifyEmail) {
        busy = true;
        errorMsg = '';
        infoMsg = '';
        render();
        try {
          await PV.supaAuth.resendVerification(pendingVerifyEmail, tab === 'upgrade' ? 'email_change' : 'signup');
          infoMsg = 'Reenviamos el correo de confirmación a ' + pendingVerifyEmail + '.';
        } catch (err) {
          errorMsg = friendlyAuthError(err);
        } finally {
          busy = false;
          if (root.isConnected) render();
        }
      }
    });

    render();
    return m;
  }

  function openRecoveryModal() {
    if (!isSupa()) return null;
    let errorMsg = '';
    let busy = false;
    const m = PV.modal({
      title: 'Nueva contraseña',
      body: '<div id="pv-recover-root"></div>'
    });
    const root = m.el.querySelector('#pv-recover-root');
    function render() {
      root.innerHTML = `
        <p class="auth-lead">Define una nueva contraseña para tu cuenta.</p>
        ${errorMsg ? `<div class="auth-err" role="alert">${esc(errorMsg)}</div>` : ''}
        <form id="pv-recover-form" class="auth-form" novalidate>
          <div class="field">
            <label for="rec-pass">Nueva contraseña</label>
            <input id="rec-pass" type="password" minlength="8" placeholder="Mínimo 8 caracteres" autocomplete="new-password" required>
          </div>
          <button class="btn btn-primary btn-block" type="submit" ${busy ? 'disabled' : ''}>${busy ? 'Guardando…' : 'Actualizar contraseña'}</button>
        </form>`;
      root.querySelector('#pv-recover-form').addEventListener('submit', async e => {
        e.preventDefault();
        if (busy) return;
        const pass = String((root.querySelector('#rec-pass') || {}).value || '');
        if (pass.length < 8 || pass.length > 72) {
          errorMsg = 'La contraseña debe tener entre 8 y 72 caracteres.';
          render();
          return;
        }
        busy = true;
        errorMsg = '';
        render();
        try {
          await PV.supaAuth.updatePassword(pass);
          await finalizeAuth('Contraseña actualizada', 'Tu sesión está activa.');
        } catch (err) {
          errorMsg = friendlyAuthError(err);
          busy = false;
          if (root.isConnected) render();
        }
      });
    }
    render();
    return m;
  }

  async function logout() {
    try { if (PV.net && PV.net.socket) PV.net.disconnect(); } catch (e) {}
    try {
      if (isSupa()) await PV.supaAuth.signOut();
      else if (PV.net && PV.net.api) await PV.net.api('POST', '/api/auth/logout');
    } catch (e) {}
    if (PV.net) PV.net.user = null;
    PV.progression.clear();
    PV.resetUserProgress();
    PV.refreshChrome();
    window.dispatchEvent(new CustomEvent('pv:progression-ready'));
    PV.toast({ title: 'Sesión cerrada', msg: 'Inicia sesión o crea tu perfil para continuar.', icon: 'door', color: 'var(--a1)', duration: 2600 });
    openWelcome({ tab: 'login' });
  }

  PV.authUI = { openWelcome, openRecoveryModal, logout };
})();
