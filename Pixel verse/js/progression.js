/* Server-backed presentation of player progression. Preferences remain local. */
(function () {
  'use strict';
  const PV = window.PV;
  let queue = Promise.resolve();
  let snapshot = null;
  function applyProfile(user) {
    if (!user) return;
    const s = PV.state;
    if (user.name || user.username) s.name = user.name || user.username;
    if (user.avatar) s.avatar = user.avatar;
    if (user.equipped) Object.assign(s.cosmetics, user.equipped);
    if (Number.isFinite(Number(user.xp))) s.xp = Number(user.xp);
    if (Number.isFinite(Number(user.coins))) s.coins = Number(user.coins);
    snapshot = { ...(snapshot || {}), ...user };
    PV.refreshChrome();
  }
  PV.progression = {
    get ready() { return !!snapshot; },
    get wallet() { return snapshot || {}; },
    applyProfile,
    async refresh() {
      await PV.net.ensureGuest();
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
        Object.keys(PV.state.best).forEach(id => { PV.state.best[id] = 0; PV.state.playCounts[id] = 0; });
        (stats.records || []).forEach(r => {
          if (!(r.game_id in PV.state.best)) return;
          PV.state.best[r.game_id] = Number(r.best_score) || 0;
          PV.state.playCounts[r.game_id] = Number(r.plays_count) || 0;
          plays += PV.state.playCounts[r.game_id];
        });
        PV.state.gamesPlayed = plays;
      } catch (err) { /* Keep the last available statistics on a failed request. */ }
      try {
        this.progress = await this.board();
        PV.state.achievements = Object.fromEntries((this.progress.achievements || [])
          .filter(a => a.unlocked_at).map(a => [a.id, Date.parse(a.unlocked_at)]));
        const existing = new Map(PV.D.ACHIEVEMENTS.map(a => [a.id, a]));
        PV.D.ACHIEVEMENTS.splice(0, PV.D.ACHIEVEMENTS.length, ...(this.progress.achievements || []).map(a => ({
          color: '#9E7BFF', icon: 'medal', rarity: 'comun', ...existing.get(a.id),
          id: a.id, title: a.title, desc: a.rule_key || '', xp: Number(a.xp_reward) || 0
        })));
      } catch (err) { this.progress = null; }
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
      return PV.net.api('GET', '/api/rankings/' + encodeURIComponent(gameId || 'global'));
    },
    async catalog() { return PV.net.api('GET', '/api/economy/catalog'); },
    async board() { return PV.net.api('GET', '/api/economy/progress'); },
    async startMatch(gameId) {
      await PV.net.ensureGuest();
      return PV.net.api('POST', '/api/matches/start', { gameId });
    },
    async finishMatch(match, score, win) {
      const out = await PV.net.api('POST', '/api/matches/finish', { ...match, score, win: !!win });
      try { await this.refresh(); } catch (err) { this.report(err); }
      return out;
    },
    report(error) {
      PV.toast({ title: 'No se pudo sincronizar', msg: error.message || 'Inténtalo de nuevo.', icon: 'close', color: '#FF5C72' });
    }
  };
  PV.progression.refresh().then(() => {
    window.dispatchEvent(new CustomEvent('pv:progression-ready'));
  }).catch(() => {});
})();
