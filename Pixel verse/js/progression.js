/* Server-backed presentation of player progression. Preferences remain local. */
(function () {
  'use strict';
  const PV = window.PV;
  let queue = Promise.resolve();
  let snapshot = null;

  function applyProfile(user) {
    if (!user) return;
    const s = PV.state;
    if (user.id && s.userId && s.userId !== user.id && typeof PV.resetUserProgress === 'function') {
      PV.resetUserProgress();
    }
    if (user.id) s.userId = user.id;
    if (user.name || user.username) s.name = user.name || user.username;
    if (user.avatar) s.avatar = user.avatar;
    if (user.isGuest !== undefined) s.isGuest = !!user.isGuest;
    if (user.email !== undefined) s.email = user.email || null;
    if (user.equipped) {
      if (typeof PV.freshState === 'function') {
        s.cosmetics = { ...(PV.freshState().cosmetics || {}), ...user.equipped };
      } else {
        s.cosmetics = s.cosmetics || {};
        Object.assign(s.cosmetics, user.equipped);
      }
    }
    if (Number.isFinite(Number(user.xp))) s.xp = Number(user.xp);
    if (Number.isFinite(Number(user.level))) s.level = Number(user.level);
    else if (Number.isFinite(Number(user.xp))) s.level = Math.floor(Number(user.xp) / 500) + 1;
    if (Number.isFinite(Number(user.coins))) s.coins = Number(user.coins);
    snapshot = { ...(snapshot || {}), ...user };
    if (PV.net) PV.net.user = { ...(PV.net.user || {}), ...snapshot };
    if (typeof PV.save === 'function') PV.save();
    PV.refreshChrome();
  }

  async function hasActiveSession() {
    if (PV.supaAuth && PV.supaAuth.enabled) {
      const tok = await PV.supaAuth.getAccessToken();
      return !!tok;
    }
    if (PV.net && PV.net.user && PV.net.user.id) return true;
    if (PV.net && typeof PV.net.me === 'function') {
      const u = await PV.net.me();
      return !!u;
    }
    if (PV.net && typeof PV.net.ensureGuest === 'function') {
      const u = await PV.net.ensureGuest();
      return !!u;
    }
    return false;
  }

  PV.progression = {
    get ready() { return !!snapshot; },
    get authenticated() {
      return !!(snapshot && snapshot.id) || !!(PV.net && PV.net.user && PV.net.user.id);
    },
    get wallet() { return snapshot || {}; },
    applyProfile,
    clear() {
      snapshot = null;
      this.inventory = [];
      this.catalogItems = null;
      this.progress = null;
    },
    async bootstrap() {
      try {
        const res = await this.refresh();
        if (res && this.authenticated) {
          window.dispatchEvent(new CustomEvent('pv:progression-ready'));
          return { authenticated: true, user: snapshot };
        }
      } catch (err) {
        if (!err || err.code !== 'auth_required') {
          /* Keep UI usable if the backend is temporarily waking up. */
        }
      }
      return { authenticated: false, user: null };
    },
    async refresh() {
      const ok = await hasActiveSession();
      if (!ok) {
        this.clear();
        return null;
      }
      const [profile, wallet, inventory] = await Promise.all([
        PV.net.api('GET', '/api/profile'),
        PV.net.api('GET', '/api/economy/wallet'),
        PV.net.api('GET', '/api/economy/inventory')
      ]);
      applyProfile({ ...profile.user, ...wallet });
      this.inventory = inventory.items || [];
      try { this.catalogItems = (await this.catalog()).items || []; } catch (err) { this.catalogItems = null; }
      try {
        const stats = await PV.net.api('GET', '/api/economy/stats');
        let plays = 0;
        let wins = 0;
        if (PV.state.best) {
          Object.keys(PV.state.best).forEach(id => {
            PV.state.best[id] = 0;
            if (PV.state.playCounts) PV.state.playCounts[id] = 0;
            if (PV.state.winsByGame) PV.state.winsByGame[id] = 0;
          });
        }
        (stats.records || []).forEach(r => {
          const playCount = Number(r.plays_count) || 0;
          const winCount = Number(r.wins_count) || 0;
          plays += playCount;
          wins += winCount;
          if (!PV.state.best || !(r.game_id in PV.state.best)) return;
          PV.state.best[r.game_id] = Number(r.best_score) || 0;
          if (PV.state.playCounts) PV.state.playCounts[r.game_id] = playCount;
          if (PV.state.winsByGame) PV.state.winsByGame[r.game_id] = winCount;
        });
        PV.state.gamesPlayed = plays;
        PV.state.wins = wins;
      } catch (err) { /* Keep the last available statistics on a failed request. */ }
      try {
        this.progress = await this.board();
        const serverAchs = Array.isArray(this.progress && this.progress.achievements) ? this.progress.achievements : [];
        if (serverAchs.length > 0 && PV.D && Array.isArray(PV.D.ACHIEVEMENTS)) {
          PV.state.achievements = Object.fromEntries(serverAchs
            .filter(a => a.unlocked_at).map(a => [a.id, Date.parse(a.unlocked_at)]));
          const existing = new Map(PV.D.ACHIEVEMENTS.map(a => [a.id, a]));
          PV.D.ACHIEVEMENTS.splice(0, PV.D.ACHIEVEMENTS.length, ...serverAchs.map(a => ({
            color: '#9E7BFF', icon: 'medal', rarity: 'comun', ...existing.get(a.id),
            id: a.id, title: a.title, desc: a.rule_key || '', xp: Number(a.xp_reward) || 0
          })));
        }
      } catch (err) { this.progress = null; }
      try {
        const favs = await PV.net.api('GET', '/api/profile/favorites');
        if (favs && Array.isArray(favs.favorites) && Array.isArray(PV.state.favorites)) {
          const validIds = (PV.D && Array.isArray(PV.D.GAMES)) ? new Set(PV.D.GAMES.map(g => g.id)) : null;
          PV.state.favorites = favs.favorites.filter(id => !validIds || validIds.has(id));
        }
      } catch (err) { /* Keep local favorites when endpoint is unavailable. */ }
      if (typeof PV.save === 'function') PV.save();
      PV.refreshChrome();
      return this;
    },
    inventory: [],
    catalogItems: null,
    progress: null,
    update(patch) {
      const task = queue.then(async () => {
        await PV.net.ensureGuest();
        const out = await PV.net.api('PATCH', '/api/profile', patch);
        applyProfile(out.user);
        window.dispatchEvent(new CustomEvent('pv:profile-updated', { detail: out.user }));
        return out.user;
      });
      queue = task.catch(() => {});
      return task;
    },
    async purchase(itemId) {
      const idempotencyKey = crypto.randomUUID();
      const out = await PV.net.api('POST', '/api/economy/purchase', { itemId, idempotencyKey });
      try { await this.refresh(); } catch (err) { this.report(err); }
      return out;
    },
    async ranking(gameId) {
      return PV.net.api('GET', '/api/economy/leaderboard/' + encodeURIComponent(gameId || 'global'));
    },
    async catalog() { return PV.net.api('GET', '/api/economy/catalog'); },
    async board() { return PV.net.api('GET', '/api/economy/progress'); },
    async startMatch(gameId) {
      if (!this.authenticated) return null;
      return PV.net.api('POST', '/api/matches/start', { gameId });
    },
    async finishMatch(match, score, win) {
      const out = await PV.net.api('POST', '/api/matches/finish', { ...match, score, win: !!win });
      try { await this.refresh(); } catch (err) { this.report(err); }
      return out;
    },
    report(error) {
      PV.toast({ title: 'No se pudo sincronizar', msg: (error && error.message) || 'Inténtalo de nuevo.', icon: 'close', color: '#FF5C72' });
    }
  };
})();
