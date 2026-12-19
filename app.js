/* =========================================================================
   SUNDAY GOALTY WORLD CHAMPIONSHIPS — PUBLIC LEAGUE STATS ENGINE
   Read-only static portal powered by league_data.json (+ Goalty Studio JSON)
   ========================================================================= */
(function () {
  const THEME_KEY = 'sgwc_theme_v2';
  const STAT_PTS = { goal1: 1, goal2: 2 };

  let DATA = null;
  let activeSeason = '2026';
  let activeView = 'leaderboard'; // 'leaderboard' | 'weeks' | 'player' | 'records'
  let statMode = 'TOTALS'; // 'TOTALS' | 'PER_NIGHT'
  let minGP = 25;
  let searchQuery = '';
  let sortCol = 'seriesWinPct';
  let sortDir = 'desc';
  let lbMobileAllCols = false;
  let showPtsHelp = false;

  let selectedWeekId = null;
  let weekTeamFilter = 'ALL'; // 'ALL' | 'Dark' | 'Light'
  let weekSortCol = 'modPlusMinus';
  let weekSortDir = 'desc';
  let weekMapLayer = 'zones'; // 'zones' | 'heat' | 'dots'
  let weekMapStat = 'goals'; // 'goals' | 'assists'
  let weekMapTeam = 'ALL'; // 'ALL' | 'Dark' | 'Light'
  let weekMapPlayer = 'ALL';
  let weekPinnedPairIdx = -1;
  let selectedPlayer = null;
  let playerSubTab = 'profile'; // 'profile' | 'compare'
  let playerStatMode = 'TOTALS'; // 'TOTALS' | 'PER_NIGHT' | 'MORE'
  let playerMapLayer = 'zones'; // 'zones' | 'heat' | 'dots'
  let playerMapStat = 'goals'; // 'goals' | 'assists'
  let formTrendStat = 'modPlusMinus'; // 'modPlusMinus' | 'goals' | 'assist' | 'totalBlocks' | 'totalTO'
  let playerLogSortCol = 'date';
  let playerLogSortDir = 'desc';
  let fieldZoomModal = null; // { title, events, pairs, emptyHint, view: 'FULL' | 'NET' }
  let ytModal = null; // { videoId, title }
  let compareA = null;
  let compareB = null;
  let compareStatMode = 'PER_DAY'; // 'PER_DAY' | 'TOTALS'

  // Sunday Fair-Team Generator state
  let tbInitialized = false;
  let tbPickerOpen = true;
  let tbSelected = new Set();
  let tbGuests = []; // [{ name, rating: 1.0 }]
  let tbLocks = new Map(); // name -> 'D' | 'L'
  let tbMetric = 'PER_GAME'; // 'PER_GAME' | 'PER_DAY'
  let tbSearch = '';
  let tbResult = null; // { dark: [], light: [], avgDark, avgLight, diff, fairnessPct }
  let tbIteration = 0;
  let tbLastSig = '';
  let tbCopied = false;

  /* ---------- Utilities ---------- */
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const slugify = (name) => String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const initials = (name) => {
    const parts = String(name || '').trim().split(/\s+/);
    return parts.length >= 2 ? (parts[0][0] + parts[1][0]).toUpperCase() : String(name || '–').slice(0, 2).toUpperCase();
  };
  const fmtSigned = (n) => {
    const v = Math.abs(n) < 0.005 ? 0 : (Number.isInteger(n) ? n : Number(n.toFixed(2)));
    return v > 0 ? `+${v}` : `${v}`;
  };
  const roundQuarter = (n) => Math.round(n * 4) / 4;
  const fmtPts = (n) => {
    const v = roundQuarter(n);
    const clean = Math.abs(v) < 0.005 ? 0 : v;
    return Number.isInteger(clean) ? String(clean) : String(Number(clean.toFixed(2)));
  };
  const fmtDec = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
  const pmClass = (n) => (n > 0 ? 'pm-pill pm-pos' : (n < 0 ? 'pm-pill pm-neg' : 'pm-pill pm-zero'));
  const signedTxtClass = (n) => (n > 0 ? 'c-green' : (n < 0 ? 'c-red' : 'c-muted'));

  function avatarHtml(name, sizeCls, toneCls = '') {
    const slug = slugify(name);
    const init = esc(initials(name));
    const imgTag = window.STANDALONE_PREVIEW
      ? ''
      : `<img src="photos/${slug}.jpg" alt="${esc(name)}" onerror="this.remove();" />`;
    return `<div class="${sizeCls} ${toneCls}">${imgTag}<span>${init}</span></div>`;
  }

  function canEmbedInlineYouTube() {
    return !window.STANDALONE_PREVIEW &&
      (window.location.protocol === 'http:' || window.location.protocol === 'https:') &&
      window.origin !== 'null';
  }

  function buildYouTubeFacade(videoId, title) {
    const thumbTag = window.STANDALONE_PREVIEW
      ? ''
      : `<img class="yt-facade-img" src="https://i.ytimg.com/vi/${esc(videoId)}/maxresdefault.jpg" alt="${esc(title)}" loading="lazy" onerror="if(!this.dataset.fb){this.dataset.fb='1';this.src='https://i.ytimg.com/vi/${esc(videoId)}/hqdefault.jpg';}else{this.remove();}" />`;
    return `
      <div class="yt-embed-shell">
        <button type="button" class="yt-facade" data-yt-play="${esc(videoId)}" data-yt-title="${esc(title)}" aria-label="Play ${esc(title)}">
          ${thumbTag}
          <span class="yt-play-btn" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="#ffffff" style="margin-left:2px;"><polygon points="6,4 20,12 6,20" /></svg>
          </span>
        </button>
      </div>
    `;
  }

  function buildPlayOfTheWeekFacade(videoId, title, potw) {
    if (!potw || !potw.src) return buildYouTubeFacade(videoId, title);
    if (!videoId) {
      return `
        <div class="yt-embed-shell potw-shell">
          <video class="potw-video" src="${esc(potw.src)}" autoplay loop muted playsinline preload="metadata"></video>
          <span class="potw-badge">Play of the Week</span>
        </div>
      `;
    }
    return `
      <div class="yt-embed-shell potw-shell">
        <button type="button" class="potw-facade" data-yt-play="${esc(videoId)}" data-yt-title="${esc(title)}" aria-label="Watch full ${esc(title)}">
          <video class="potw-video" src="${esc(potw.src)}" autoplay loop muted playsinline preload="metadata"></video>
          <span class="potw-badge">Play of the Week</span>
          <span class="potw-cta-pill">
            <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><polygon points="6,4 20,12 6,20" /></svg>
            Watch Full Video
          </span>
        </button>
      </div>
    `;
  }

  function renderYouTubeModal() {
    document.getElementById('yt-modal-backdrop')?.remove();
    if (!ytModal) return;
    const m = ytModal;
    const startSec = Number(m.start) > 0 ? Math.floor(Number(m.start)) : 0;
    const startEmbed = startSec ? `&start=${startSec}` : '';
    const startLink = startSec ? `&t=${startSec}s` : '';
    const backdrop = document.createElement('div');
    backdrop.id = 'yt-modal-backdrop';
    backdrop.className = 'yt-modal-backdrop';
    backdrop.innerHTML = `
      <div class="yt-modal" role="dialog" aria-modal="true" aria-label="${esc(m.title)}">
        <div class="yt-modal-head">
          <div class="yt-modal-title">${esc(m.title)}</div>
          <div class="toolbar-group" style="flex-shrink:0;">
            <a class="btn btn-yt" href="https://www.youtube.com/watch?v=${encodeURIComponent(m.videoId)}${startLink}" target="_blank" rel="noopener noreferrer" style="padding:5px 11px; font-size:13.5px;">YouTube ↗</a>
            <button type="button" class="btn" id="btn-close-yt-modal" style="padding:5px 11px; font-size:13.5px;">Close ×</button>
          </div>
        </div>
        <div class="yt-modal-frame">
          <iframe src="https://www.youtube.com/embed/${encodeURIComponent(m.videoId)}?autoplay=1&rel=0&playsinline=1${startEmbed}" title="${esc(m.title)}" referrerpolicy="strict-origin-when-cross-origin" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen></iframe>
        </div>
      </div>
    `;
    document.body.appendChild(backdrop);
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) { ytModal = null; renderYouTubeModal(); }
    });
    backdrop.querySelector('#btn-close-yt-modal').addEventListener('click', () => {
      ytModal = null;
      renderYouTubeModal();
    });
  }

  function wireYouTubeFacades(root) {
    root.querySelectorAll('[data-yt-play]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const vid = btn.dataset.ytPlay;
        const title = btn.dataset.ytTitle || 'Goaltimate Highlights';
        const start = btn.dataset.ytStart ? Number(btn.dataset.ytStart) : 0;
        if (!vid) return;
        const startLink = start > 0 ? `&t=${Math.floor(start)}s` : '';
        // YouTube returns Error 153 when embedded from local file:// or sandboxed preview iframes (no HTTP Referer).
        if (!canEmbedInlineYouTube()) {
          window.open(`https://www.youtube.com/watch?v=${encodeURIComponent(vid)}${startLink}`, '_blank', 'noopener,noreferrer');
          return;
        }
        ytModal = { videoId: vid, title, start };
        renderYouTubeModal();
      });
    });
  }

  /* ---------- Event-to-Stats Engine (for 2027 Goalty Studio exports) ---------- */
  function getDoubleAssistIds(events) {
    const chrono = [...(events || [])].reverse();
    const doubleIds = new Set();
    const byGame = new Map();
    for (const ev of chrono) {
      if (!byGame.has(ev.game)) byGame.set(ev.game, []);
      byGame.get(ev.game).push(ev);
    }
    for (const list of byGame.values()) {
      let pending = null;
      for (const ev of list) {
        if (pending) {
          if (pending.stat === 'assist' && ev.stat === 'goal2' && ev.team === pending.team) { doubleIds.add(pending.id); pending = null; continue; }
          if (pending.stat === 'goal2' && ev.stat === 'assist' && ev.team === pending.team) { doubleIds.add(ev.id); pending = null; continue; }
          if ((pending.stat === 'assist' && ev.stat === 'goal1' && ev.team === pending.team) ||
              (pending.stat === 'goal1' && ev.stat === 'assist' && ev.team === pending.team)) { pending = null; continue; }
          pending = null;
        }
        if (ev.stat === 'assist' || ev.stat === 'goal1' || ev.stat === 'goal2') pending = ev;
      }
    }
    return doubleIds;
  }

  function getScorePairs(events) {
    const chrono = [...(events || [])].reverse();
    const pairs = [];
    const byGame = new Map();
    for (const ev of chrono) {
      if (!byGame.has(ev.game)) byGame.set(ev.game, []);
      byGame.get(ev.game).push(ev);
    }
    for (const list of byGame.values()) {
      let pending = null;
      for (const ev of list) {
        if (pending) {
          if (pending.stat === 'assist' && (ev.stat === 'goal1' || ev.stat === 'goal2') && ev.team === pending.team) {
            pairs.push({ assistEv: pending, goalEv: ev }); pending = null; continue;
          }
          if ((pending.stat === 'goal1' || pending.stat === 'goal2') && ev.stat === 'assist' && ev.team === pending.team) {
            pairs.push({ assistEv: ev, goalEv: pending }); pending = null; continue;
          }
          pending = null;
        }
        if (ev.stat === 'assist' || ev.stat === 'goal1' || ev.stat === 'goal2') pending = ev;
      }
    }
    return pairs;
  }

  function enrichStats(r) {
    const goals = r.goals ?? (r.goal1 + r.goal2);
    const pts = r.pts ?? (r.goal1 + r.goal2 * 2);
    const totalBlocks = r.block + r.blockGS;
    const totalTO = r.drop + r.throwaway + r.taGS + r.stall;
    const toPlusMinus = goals + r.assist + totalBlocks - totalTO;
    const rawPtsScore = goals + r.assist + r.block + (r.blockGS * 0.25) - (r.drop * 0.5) - (r.throwaway * 0.25) - (r.stall * 0.25) - (r.taGS * 0.125);
    const modPlusMinus = roundQuarter(rawPtsScore);
    const denom = r.assist + r.taGS;
    const shotNum = denom > 0 ? Math.round((r.assist / denom) * 100) : -1;
    const shotPct = denom > 0 ? `${shotNum}%` : '–';
    const seriesWinPct = r.seriesPlayed > 0 ? Math.round((r.seriesWins / r.seriesPlayed) * 100) : -1;
    const gameWinPct = r.gamesPlayed > 0 ? Math.round((r.gameWins / r.gamesPlayed) * 100) : -1;
    return { ...r, goals, pts, totalBlocks, totalTO, toPlusMinus, modPlusMinus, shotNum, shotPct, seriesWinPct, gameWinPct };
  }

  function getSeriesPlayerRows(series) {
    const isBonus = !!series.isBonus;
    if (Array.isArray(series.playerStats) && series.playerStats.length > 0) {
      return series.playerStats.map((p) => enrichStats({
        seriesPlayed: isBonus ? 0 : 1,
        seriesWins: isBonus ? 0 : (((p.team === 'Dark' && series.teams.A.wins > series.teams.B.wins) || (p.team === 'Light' && series.teams.B.wins > series.teams.A.wins)) ? 1 : 0),
        ...p
      }));
    }
    // Derive from Goalty Studio events
    const winsA = series.teams?.A?.wins || 0;
    const winsB = series.teams?.B?.wins || 0;
    const totalG = winsA + winsB;
    const winner = winsA > winsB ? 'A' : (winsB > winsA ? 'B' : 'TIE');
    const doubleIds = getDoubleAssistIds(series.events || []);
    const history = Array.isArray(series.gameHistory) ? series.gameHistory : [];
    const map = new Map();

    if (history.length > 0) {
      // Use per-game roster snapshots so mid-series trades or early departures are exact.
      const part = new Map();
      const ensurePart = (pName) => {
        if (!part.has(pName)) part.set(pName, { gamesPlayed: 0, gameWins: 0, gamesA: 0, gamesB: 0 });
        return part.get(pName);
      };
      for (const g of history) {
        for (const tk of ['A', 'B']) {
          for (const pName of (g.rosters?.[tk] || [])) {
            const info = ensurePart(pName);
            info.gamesPlayed += 1;
            if (g.winner === tk) info.gameWins += 1;
            if (tk === 'A') info.gamesA += 1;
            else info.gamesB += 1;
          }
        }
      }
      for (const [pName, info] of part.entries()) {
        const primaryTk = info.gamesA > info.gamesB
          ? 'A'
          : (info.gamesB > info.gamesA ? 'B' : ((series.teams?.A?.players || []).includes(pName) ? 'A' : 'B'));
        const tName = series.teams?.[primaryTk]?.name || (primaryTk === 'A' ? 'Dark' : 'Light');
        map.set(pName, {
          name: pName, team: tName, teamKey: primaryTk,
          pts: 0, goal1: 0, goal2: 0, goals: 0, assist: 0,
          block: 0, blockGS: 0, drop: 0, throwaway: 0, taGS: 0, stall: 0,
          gamesPlayed: info.gamesPlayed, gameWins: info.gameWins,
          seriesPlayed: isBonus ? 0 : 1,
          seriesWins: !isBonus && winner === primaryTk ? 1 : 0
        });
      }
      for (const ev of (series.events || [])) {
        if (!map.has(ev.playerName)) {
          const tName = series.teams?.[ev.team]?.name || (ev.team === 'A' ? 'Dark' : 'Light');
          map.set(ev.playerName, {
            name: ev.playerName, team: tName, teamKey: ev.team,
            pts: 0, goal1: 0, goal2: 0, goals: 0, assist: 0,
            block: 0, blockGS: 0, drop: 0, throwaway: 0, taGS: 0, stall: 0,
            gamesPlayed: totalG, gameWins: ev.team === 'A' ? winsA : winsB,
            seriesPlayed: isBonus ? 0 : 1,
            seriesWins: !isBonus && winner === ev.team ? 1 : 0
          });
        }
        const r = map.get(ev.playerName);
        if (ev.stat === 'assist') r.assist += doubleIds.has(ev.id) ? 2 : 1;
        else if (r[ev.stat] !== undefined) r[ev.stat] += 1;
        if (ev.stat === 'goal1' || ev.stat === 'goal2') r.goals += 1;
        r.pts += STAT_PTS[ev.stat] || 0;
      }
      return Array.from(map.values()).map(enrichStats);
    }

    for (const tk of ['A', 'B']) {
      const tObj = series.teams?.[tk];
      if (!tObj) continue;
      const tName = tObj.name || (tk === 'A' ? 'Dark' : 'Light');
      const tWins = tk === 'A' ? winsA : winsB;
      for (const pName of (tObj.players || [])) {
        map.set(`${tk}:${pName}`, {
          name: pName, team: tName, teamKey: tk,
          pts: 0, goal1: 0, goal2: 0, goals: 0, assist: 0,
          block: 0, blockGS: 0, drop: 0, throwaway: 0, taGS: 0, stall: 0,
          gamesPlayed: totalG, gameWins: tWins,
          seriesPlayed: isBonus ? 0 : 1,
          seriesWins: !isBonus && winner === tk ? 1 : 0
        });
      }
    }
    for (const ev of (series.events || [])) {
      const key = `${ev.team}:${ev.playerName}`;
      if (!map.has(key)) {
        const tName = series.teams?.[ev.team]?.name || (ev.team === 'A' ? 'Dark' : 'Light');
        map.set(key, {
          name: ev.playerName, team: tName, teamKey: ev.team,
          pts: 0, goal1: 0, goal2: 0, goals: 0, assist: 0,
          block: 0, blockGS: 0, drop: 0, throwaway: 0, taGS: 0, stall: 0,
          gamesPlayed: totalG, gameWins: ev.team === 'A' ? winsA : winsB,
          seriesPlayed: isBonus ? 0 : 1,
          seriesWins: !isBonus && winner === ev.team ? 1 : 0
        });
      }
      const r = map.get(key);
      if (ev.stat === 'assist') r.assist += doubleIds.has(ev.id) ? 2 : 1;
      else if (r[ev.stat] !== undefined) r[ev.stat] += 1;
      if (ev.stat === 'goal1' || ev.stat === 'goal2') r.goals += 1;
      r.pts += STAT_PTS[ev.stat] || 0;
    }
    return Array.from(map.values()).map(enrichStats);
  }

  function getActiveSeriesList() {
    if (!DATA) return [];
    if (activeSeason === 'ALL') return DATA.series;
    return DATA.series.filter((s) => String(s.season) === String(activeSeason));
  }

  function getNightMvps(rows) {
    if (!rows || !rows.length) return [];
    const maxMod = Math.max(...rows.map((r) => r.modPlusMinus));
    return rows
      .filter((r) => Math.abs(r.modPlusMinus - maxMod) < 1e-6)
      .sort((a, b) => b.goals - a.goals || a.name.localeCompare(b.name));
  }

  const EXCLUDED_GLOBAL_PLAYERS = new Set(['unknown', 'empire jersey']);
  const isExcludedPlayer = (name) => EXCLUDED_GLOBAL_PLAYERS.has(String(name || '').trim().toLowerCase());
  const isCommissioner = (name) => String(name || '').trim().toLowerCase() === 'jeff bell';

  function aggregateSeasonPlayers(seriesList) {
    const map = new Map();
    const ensure = (name) => {
      if (!map.has(name)) {
        map.set(name, {
          name, pts: 0, goal1: 0, goal2: 0, goals: 0, assist: 0,
          block: 0, blockGS: 0, drop: 0, throwaway: 0, taGS: 0, stall: 0,
          seriesPlayed: 0, seriesWins: 0, seriesLosses: 0, seriesTies: 0, gamesPlayed: 0, gameWins: 0,
          nightMvps: 0,
          history: []
        });
      }
      return map.get(name);
    };

    for (const s of seriesList) {
      const isBonus = !!s.isBonus;
      const rows = getSeriesPlayerRows(s);
      const winsA = s.teams?.A?.wins || 0;
      const winsB = s.teams?.B?.wins || 0;
      const winnerTeamName = winsA > winsB ? (s.teams?.A?.name || 'Dark') : (winsB > winsA ? (s.teams?.B?.name || 'Light') : null);
      const mvps = isBonus ? [] : getNightMvps(rows.filter((x) => !isExcludedPlayer(x.name)));
      const mvpNames = new Set(mvps.map((m) => m.name));

      for (const p of rows) {
        if (isExcludedPlayer(p.name)) continue;
        const r = ensure(p.name);
        r.pts += p.pts; r.goal1 += p.goal1; r.goal2 += p.goal2; r.goals += p.goals;
        r.assist += p.assist; r.block += p.block; r.blockGS += p.blockGS;
        r.drop += p.drop; r.throwaway += p.throwaway; r.taGS += p.taGS; r.stall += p.stall;
        let wonSeries = null;
        if (!isBonus && (p.seriesPlayed ?? 1) > 0) {
          r.seriesPlayed += 1;
          wonSeries = winnerTeamName ? (p.team === winnerTeamName ? 1 : -1) : 0;
          if (wonSeries === 1) r.seriesWins += 1;
          else if (wonSeries === -1) r.seriesLosses += 1;
          else r.seriesTies += 1;
        }
        r.gamesPlayed += p.gamesPlayed || 0;
        r.gameWins += p.gameWins || 0;
        if (!isBonus && mvpNames.has(p.name)) r.nightMvps += 1;
        r.history.push({ series: s, row: p, isMvp: !isBonus && mvpNames.has(p.name), wonSeries });
      }
    }
    return Array.from(map.values()).map((raw) => {
      const enriched = enrichStats(raw);
      return { ...enriched, streak: computePlayerStreak(enriched) };
    });
  }

  function computePlayerStreak(p) {
    if (!p.history || p.history.length < 3) return null;
    const seriesHistory = p.history.filter((h) => h.wonSeries !== null);
    let winStreak = 0;
    for (const h of seriesHistory) {
      if (h.wonSeries === 1) winStreak += 1;
      else break;
    }
    let lossStreak = 0;
    for (const h of seriesHistory) {
      if (h.wonSeries === -1) lossStreak += 1;
      else break;
    }
    const last3 = p.history.slice(0, 3);
    const recentModAvg = last3.reduce((s, h) => s + h.row.modPlusMinus, 0) / 3;
    const seasonModAvg = p.modPlusMinus / Math.max(1, p.seriesPlayed);

    if (winStreak >= 3) {
      return { type: 'hot', short: `🔥 ${winStreak}W`, label: `🔥 ${winStreak}-Series Win Streak`, detail: `Won ${winStreak} straight series (${fmtPts(recentModAvg)} Pts/day last 3)` };
    }
    if (recentModAvg >= 6.0 && recentModAvg >= seasonModAvg + 1.8) {
      return { type: 'hot', short: '🔥 Hot', label: `🔥 Hot Form (${fmtPts(recentModAvg)}/day)`, detail: `Averaging ${fmtPts(recentModAvg)} Pts over last 3 days (vs ${fmtPts(seasonModAvg)} season avg)` };
    }
    if (lossStreak >= 3) {
      return { type: 'cold', short: `❄️ ${lossStreak}L`, label: `❄️ ${lossStreak}-Series Skid`, detail: `Dropped ${lossStreak} straight series (${fmtPts(recentModAvg)} Pts/day last 3)` };
    }
    if (recentModAvg <= -1.5 && recentModAvg <= seasonModAvg - 2.0) {
      return { type: 'cold', short: '❄️ Cold', label: `❄️ Cold Stretch (${fmtPts(recentModAvg)}/day)`, detail: `Averaging ${fmtPts(recentModAvg)} Pts over last 3 days (vs ${fmtPts(seasonModAvg)} season avg)` };
    }
    return null;
  }

  /* ---------- Goaltimate Field SVG Renderer (25-Yd Official Proportions) ---------- */
  let fieldSvgUid = 0;

  function pairDistanceFeet(pair) {
    if (!pair?.assistEv?.loc || !pair?.goalEv?.loc) return null;
    const dxYds = ((pair.goalEv.loc.x - pair.assistEv.loc.x) / 100) * 26;
    const dyYds = ((pair.goalEv.loc.y - pair.assistEv.loc.y) / 100) * 47;
    return Math.round(Math.hypot(dxYds, dyYds) * 3);
  }

  function computeShotProfile(events, pairs, playerName = null) {
    const evs = events || [];
    const assistEvs = evs.filter((e) => e.stat === 'assist' && e.loc && (!playerName || e.playerName === playerName));
    const goalEvs = evs.filter((e) => (e.stat === 'goal1' || e.stat === 'goal2') && e.loc && (!playerName || e.playerName === playerName));
    const thrownPairs = (pairs || []).filter((p) => p.assistEv?.loc && p.goalEv?.loc && (!playerName || p.assistEv.playerName === playerName));

    const dists = thrownPairs.map(pairDistanceFeet).filter((d) => d !== null);
    const avgDistFt = dists.length ? Math.round(dists.reduce((a, b) => a + b, 0) / dists.length) : null;
    const maxDistFt = dists.length ? Math.max(...dists) : null;

    let leftA = 0, centerA = 0, rightA = 0;
    for (const e of assistEvs) {
      const yx = (e.loc.x / 100) * 26;
      if (yx < 9.5) leftA++;
      else if (yx > 16.5) rightA++;
      else centerA++;
    }
    const totA = assistEvs.length;

    let frontG = 0, deepG = 0;
    for (const e of goalEvs) {
      const yy = (e.loc.y / 100) * 47;
      if (yy < 38.2) frontG++;
      else deepG++;
    }
    const totG = goalEvs.length;

    return {
      totA, totG, avgDistFt, maxDistFt,
      leftPct: totA ? Math.round((leftA / totA) * 100) : 0,
      centerPct: totA ? Math.round((centerA / totA) * 100) : 0,
      rightPct: totA ? Math.round((rightA / totA) * 100) : 0,
      frontPct: totG ? Math.round((frontG / totG) * 100) : 0,
      deepPct: totG ? Math.round((deepG / totG) * 100) : 0
    };
  }

  function renderShotProfileStrip(prof) {
    if (!prof || (prof.totA === 0 && prof.totG === 0)) return '';
    return `
      <div class="shot-profile-strip">
        ${prof.avgDistFt !== null ? `
          <div class="sp-row">
            <span class="sp-lbl">Assist Distance</span>
            <span class="sp-val">Avg <strong>${prof.avgDistFt} ft</strong> <span class="c-muted">·</span> Longest <strong>${prof.maxDistFt} ft</strong></span>
          </div>
        ` : ''}
        ${prof.totA > 0 ? `
          <div class="sp-block">
            <div class="sp-row">
              <span class="sp-lbl">Throw Side (${prof.totA}A)</span>
              <span class="sp-val mono">L ${prof.leftPct}% · C ${prof.centerPct}% · R ${prof.rightPct}%</span>
            </div>
            <div class="sp-split-bar">
              ${prof.leftPct > 0 ? `<div class="sp-seg sp-seg-l" style="width:${prof.leftPct}%"></div>` : ''}
              ${prof.centerPct > 0 ? `<div class="sp-seg sp-seg-c" style="width:${prof.centerPct}%"></div>` : ''}
              ${prof.rightPct > 0 ? `<div class="sp-seg sp-seg-r" style="width:${prof.rightPct}%"></div>` : ''}
            </div>
          </div>
        ` : ''}
        ${prof.totG > 0 ? `
          <div class="sp-block">
            <div class="sp-row">
              <span class="sp-lbl">Goal Catch Depth (${prof.totG}G)</span>
              <span class="sp-val mono">Front ${prof.frontPct}% · Deep ${prof.deepPct}%</span>
            </div>
            <div class="sp-split-bar">
              ${prof.frontPct > 0 ? `<div class="sp-seg sp-seg-f" style="width:${prof.frontPct}%"></div>` : ''}
              ${prof.deepPct > 0 ? `<div class="sp-seg sp-seg-d" style="width:${prof.deepPct}%"></div>` : ''}
            </div>
          </div>
        ` : ''}
      </div>
    `;
  }

  function buildFieldSvg(events, pairs, emptyHint, opts = {}) {
    const uid = ++fieldSvgUid;
    const layer = opts.layer || 'zones'; // 'zones' | 'heat' | 'dots'
    const stat = opts.stat || 'all'; // 'assists' | 'goals' | 'all'
    const highlightPair = opts.highlightPair || null;
    const view = highlightPair
      ? 'FULL'
      : (opts.view ? (opts.view === 'NET' ? 'NET' : 'FULL') : (stat === 'goals' ? 'NET' : 'FULL'));
    const zoomable = !!opts.zoomable;

    const allPlotted = (events || []).filter((e) => (e.stat === 'assist' || e.stat === 'goal1' || e.stat === 'goal2') && e.loc);
    const plotted = stat === 'assists'
      ? allPlotted.filter((e) => e.stat === 'assist')
      : (stat === 'goals' ? allPlotted.filter((e) => e.stat === 'goal1' || e.stat === 'goal2') : allPlotted);

    const toSvg = (loc) => {
      const yx = (loc.x / 100) * 26;
      const yy = (loc.y / 100) * 47;
      if (view === 'NET') {
        // Net Zoom: x in [5, 21] yd (16 yd wide -> 286px), y in [25, 45] yd (20 yd tall -> 374px)
        const sx = 16 + ((yx - 5) / 16) * 286;
        const sy = 24 + ((yy - 25) / 20) * 374;
        return { x: Math.max(8, Math.min(310, sx)), y: Math.max(8, Math.min(404, sy)) };
      }
      return { x: 16 + yx * 11, y: yy < 10 ? 12 : Math.min(404, 24 + (yy - 10) * 11) };
    };

    const heatColorForRatio = (ratio, isGoalPalette) => {
      if (ratio <= 0) return 'transparent';
      if (isGoalPalette) {
        if (ratio >= 0.78) return 'rgba(249, 115, 22, 0.62)';
        if (ratio >= 0.5) return 'rgba(250, 204, 21, 0.52)';
        if (ratio >= 0.25) return 'rgba(52, 211, 153, 0.44)';
        return 'rgba(56, 189, 248, 0.32)';
      }
      if (ratio >= 0.78) return 'rgba(239, 68, 68, 0.56)';
      if (ratio >= 0.5) return 'rgba(249, 115, 22, 0.48)';
      if (ratio >= 0.25) return 'rgba(250, 204, 21, 0.40)';
      return 'rgba(56, 189, 248, 0.30)';
    };

    let defsHtml = `
      <filter id="heat-blur-${uid}" x="-35%" y="-35%" width="170%" height="170%">
        <feGaussianBlur stdDeviation="${view === 'NET' ? 9 : 7.5}" />
      </filter>
      <clipPath id="arch-clip-${uid}">
        <path d="M 90.5 211 C 90.5 293.9, 117.9 329.4, 159 329.4 C 200.1 329.4, 227.5 293.9, 227.5 211 Z" />
      </clipPath>
      <clipPath id="field-clip-${uid}">
        <rect x="16" y="0" width="286" height="398" />
      </clipPath>
      <marker id="play-arrow-${uid}" viewBox="0 0 10 10" refX="7.5" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse">
        <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#38bdf8" />
      </marker>
    `;

    let dataLayerHtml = '';
    if (highlightPair && highlightPair.assistEv?.loc && highlightPair.goalEv?.loc) {
      const p1 = toSvg(highlightPair.assistEv.loc);
      const p2 = toSvg(highlightPair.goalEv.loc);
      const is2 = highlightPair.goalEv.stat === 'goal2';
      const distFt = pairDistanceFeet(highlightPair);
      const aInit = initials(highlightPair.assistEv.playerName);
      const gInit = initials(highlightPair.goalEv.playerName);
      // Dock caption banner cleanly at bottom of map by default (flip to top only if goal is right at bottom edge)
      const bannerTop = p2.y > 362 ? 30 : 374;
      const playCaption = `${highlightPair.assistEv.playerName} → ${highlightPair.goalEv.playerName}${is2 ? ' (2PT)' : ''}${distFt ? ` · ${distFt} ft` : ''}`;
      dataLayerHtml = `
        <rect x="16" y="0" width="286" height="398" fill="rgba(7,12,24,0.34)" />
        <line x1="${p1.x.toFixed(1)}" y1="${p1.y.toFixed(1)}" x2="${p2.x.toFixed(1)}" y2="${p2.y.toFixed(1)}" stroke="rgba(56,189,248,0.35)" stroke-width="7" stroke-linecap="round" />
        <line x1="${p1.x.toFixed(1)}" y1="${p1.y.toFixed(1)}" x2="${p2.x.toFixed(1)}" y2="${p2.y.toFixed(1)}" stroke="#38bdf8" stroke-width="2.8" stroke-dasharray="6 4" marker-end="url(#play-arrow-${uid})" />
        <circle cx="${p1.x.toFixed(1)}" cy="${p1.y.toFixed(1)}" r="10.5" fill="#0284c7" stroke="#ffffff" stroke-width="2" />
        <text x="${p1.x.toFixed(1)}" y="${(p1.y + 3.2).toFixed(1)}" text-anchor="middle" fill="#ffffff" font-size="8.5" font-weight="900">${esc(aInit)}</text>
        <circle cx="${p2.x.toFixed(1)}" cy="${p2.y.toFixed(1)}" r="10.5" fill="${is2 ? '#eab308' : '#10b981'}" stroke="#ffffff" stroke-width="2" />
        <text x="${p2.x.toFixed(1)}" y="${(p2.y + 3.2).toFixed(1)}" text-anchor="middle" fill="${is2 ? '#0f172a' : '#ffffff'}" font-size="8.5" font-weight="900">${esc(gInit)}</text>
        <g>
          <rect x="26" y="${bannerTop}" width="266" height="23" rx="11.5" fill="rgba(10,16,29,0.92)" stroke="rgba(56,189,248,0.72)" stroke-width="1.2" />
          <text x="159" y="${bannerTop + 14.8}" text-anchor="middle" fill="#f8fafc" font-size="9.5" font-weight="800">${esc(playCaption)}</text>
        </g>
      `;
    } else if (plotted.length > 0 && layer === 'zones') {
      if (view === 'NET') {
        // 6 catch zones clipped inside the Goal Area U-arch: Shallow/Deep × Left/Mid/Right
        const zones = [
          { id: 'sl', x: 90.5, y: 211, w: 45.7, h: 59, lx: 114, ly: 244, count: 0 },
          { id: 'sm', x: 136.2, y: 211, w: 45.6, h: 59, lx: 159, ly: 244, count: 0 },
          { id: 'sr', x: 181.8, y: 211, w: 45.7, h: 59, lx: 204, ly: 244, count: 0 },
          { id: 'dl', x: 90.5, y: 270, w: 45.7, h: 60, lx: 120, ly: 292, count: 0 },
          { id: 'dm', x: 136.2, y: 270, w: 45.6, h: 60, lx: 159, ly: 300, count: 0 },
          { id: 'dr', x: 181.8, y: 270, w: 45.7, h: 60, lx: 198, ly: 292, count: 0 }
        ];
        for (const ev of plotted) {
          const yx = (ev.loc.x / 100) * 26;
          const yy = (ev.loc.y / 100) * 47;
          const col = yx < 11.72 ? 0 : (yx > 14.28 ? 2 : 1);
          const row = yy < 38.2 ? 0 : 1;
          zones[row * 3 + col].count++;
        }
        const maxC = Math.max(1, ...zones.map((z) => z.count));
        const tot = plotted.length;
        const rects = zones.map((z) => `<rect x="${z.x}" y="${z.y}" width="${z.w}" height="${z.h}" fill="${heatColorForRatio(z.count / maxC, true)}" />`).join('');
        const dividers = `
          <line x1="136.2" y1="211" x2="136.2" y2="329.4" stroke="rgba(255,255,255,0.42)" stroke-width="1.15" stroke-dasharray="4 3" />
          <line x1="181.8" y1="211" x2="181.8" y2="329.4" stroke="rgba(255,255,255,0.42)" stroke-width="1.15" stroke-dasharray="4 3" />
          <line x1="90.5" y1="270" x2="227.5" y2="270" stroke="rgba(255,255,255,0.42)" stroke-width="1.15" stroke-dasharray="4 3" />
        `;
        const labels = zones.filter((z) => z.count > 0).map((z) => {
          const pct = Math.round((z.count / tot) * 100);
          return `
            <text x="${z.lx}" y="${z.ly - 1}" text-anchor="middle" fill="#ffffff" font-size="12.5" font-weight="900" style="text-shadow:0 1px 4px rgba(0,0,0,0.85);">${pct}%</text>
            <text x="${z.lx}" y="${z.ly + 10.5}" text-anchor="middle" fill="rgba(255,255,255,0.9)" font-size="8.5" font-weight="800" style="text-shadow:0 1px 3px rgba(0,0,0,0.85);">${z.count}G</text>
          `;
        }).join('');
        dataLayerHtml = `<g clip-path="url(#arch-clip-${uid})">${rects}${dividers}</g>${labels}`;
      } else {
        // 8 Assist Hot Zones: Back (15yd to back of clear zone), Mid 3-way (5-15yd), Near-Net 4-way (0-5yd, center split vertically)
        const zones = [
          { id: 'back', x: 16, y: 0, w: 286, h: 134, lx: 159, ly: 76, count: 0 },
          { id: 'ml', x: 16, y: 134, w: 104.5, h: 110, lx: 68.2, ly: 189, count: 0 },
          { id: 'mc', x: 120.5, y: 134, w: 77, h: 110, lx: 159, ly: 189, count: 0 },
          { id: 'mr', x: 197.5, y: 134, w: 104.5, h: 110, lx: 249.8, ly: 189, count: 0 },
          { id: 'nl', x: 16, y: 244, w: 104.5, h: 55, lx: 68.2, ly: 271.5, count: 0 },
          { id: 'nml', x: 120.5, y: 244, w: 38.5, h: 55, lx: 139.75, ly: 271.5, count: 0, narrow: true },
          { id: 'nmr', x: 159, y: 244, w: 38.5, h: 55, lx: 178.25, ly: 271.5, count: 0, narrow: true },
          { id: 'nr', x: 197.5, y: 244, w: 104.5, h: 55, lx: 249.8, ly: 271.5, count: 0 }
        ];
        for (const ev of plotted) {
          const yx = (ev.loc.x / 100) * 26;
          const yy = (ev.loc.y / 100) * 47;
          if (yy < 20) { zones[0].count++; continue; }
          if (yy < 30) {
            const col = yx < 9.5 ? 0 : (yx > 16.5 ? 2 : 1);
            zones[1 + col].count++;
          } else {
            if (yx < 9.5) zones[4].count++;
            else if (yx < 13) zones[5].count++;
            else if (yx <= 16.5) zones[6].count++;
            else zones[7].count++;
          }
        }
        const maxC = Math.max(1, ...zones.map((z) => z.count));
        const tot = plotted.length;
        const rects = zones.map((z) => `<rect x="${z.x}" y="${z.y}" width="${z.w}" height="${z.h}" fill="${heatColorForRatio(z.count / maxC, false)}" />`).join('');
        const gridLines = `
          <line x1="16" y1="134" x2="302" y2="134" stroke="rgba(255,255,255,0.34)" stroke-width="1.15" stroke-dasharray="4 4" />
          <line x1="16" y1="244" x2="302" y2="244" stroke="rgba(255,255,255,0.34)" stroke-width="1.15" stroke-dasharray="4 4" />
          <line x1="120.5" y1="134" x2="120.5" y2="299" stroke="rgba(255,255,255,0.30)" stroke-width="1.1" stroke-dasharray="4 4" />
          <line x1="197.5" y1="134" x2="197.5" y2="299" stroke="rgba(255,255,255,0.30)" stroke-width="1.1" stroke-dasharray="4 4" />
          <line x1="159" y1="244" x2="159" y2="299" stroke="rgba(255,255,255,0.34)" stroke-width="1.1" stroke-dasharray="3 3" />
          <text x="296" y="130" text-anchor="end" font-size="7.5" fill="rgba(255,255,255,0.55)" font-weight="800">15 YD</text>
          <text x="296" y="240" text-anchor="end" font-size="7.5" fill="rgba(255,255,255,0.55)" font-weight="800">5 YD</text>
        `;
        const labels = zones.filter((z) => z.count > 0).map((z) => {
          const pct = Math.round((z.count / tot) * 100);
          const rw = z.narrow ? 34 : 50;
          const rh = z.narrow ? 28 : 32;
          const fs = z.narrow ? 10.5 : 13;
          const subFs = z.narrow ? 8 : 9;
          return `
            <rect x="${(z.lx - rw / 2).toFixed(1)}" y="${(z.ly - rh / 2).toFixed(1)}" width="${rw}" height="${rh}" rx="7" fill="rgba(10,16,29,0.58)" />
            <text x="${z.lx.toFixed(1)}" y="${(z.ly - 1).toFixed(1)}" text-anchor="middle" fill="#ffffff" font-size="${fs}" font-weight="900">${pct}%</text>
            <text x="${z.lx.toFixed(1)}" y="${(z.ly + (z.narrow ? 9.5 : 11)).toFixed(1)}" text-anchor="middle" fill="rgba(226,232,240,0.9)" font-size="${subFs}" font-weight="800">${z.count}A</text>
          `;
        }).join('');
        dataLayerHtml = `<g clip-path="url(#field-clip-${uid})">${rects}${gridLines}</g>${labels}`;
      }
    } else if (plotted.length > 0 && layer === 'heat') {
      // High-contrast Thermal Glow heatmap
      const rOuter = view === 'NET' ? 28 : 20;
      const rMid = view === 'NET' ? 17 : 12;
      const rCore = view === 'NET' ? 9 : 6.5;
      const blobsOuter = plotted.map((ev) => {
        const pt = toSvg(ev.loc);
        const col = ev.stat === 'assist' ? '#38bdf8' : '#fde047';
        return `<circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="${rOuter}" fill="${col}" fill-opacity="0.58" />`;
      }).join('');
      const blobsMid = plotted.map((ev) => {
        const pt = toSvg(ev.loc);
        return `<circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="${rMid}" fill="#fb923c" fill-opacity="0.68" />`;
      }).join('');
      const blobsCore = plotted.map((ev) => {
        const pt = toSvg(ev.loc);
        return `<circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="${rCore}" fill="#ef4444" fill-opacity="0.82" />`;
      }).join('');
      const clipId = view === 'NET' ? `arch-clip-${uid}` : `field-clip-${uid}`;
      dataLayerHtml = `<g clip-path="url(#${clipId})" filter="url(#heat-blur-${uid})">${blobsOuter}${blobsMid}${blobsCore}</g>`;
    } else if (plotted.length > 0) {
      // Classic clean Dots layer (no spaghetti arrows unless stat === 'all')
      let pathsHtml = '';
      if (stat === 'all') {
        for (const p of (pairs || [])) {
          if (!p.assistEv.loc || !p.goalEv.loc) continue;
          const p1 = toSvg(p.assistEv.loc), p2 = toSvg(p.goalEv.loc);
          pathsHtml += `<line x1="${p1.x.toFixed(1)}" y1="${p1.y.toFixed(1)}" x2="${p2.x.toFixed(1)}" y2="${p2.y.toFixed(1)}" stroke="rgba(56,189,248,0.45)" stroke-width="1.5" stroke-dasharray="4 3" />`;
        }
      }
      const pinsHtml = plotted.map((ev) => {
        const pt = toSvg(ev.loc);
        const isA = ev.stat === 'assist';
        const is2 = ev.stat === 'goal2';
        return `<circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="${is2 ? 6 : 5}" fill="${isA ? '#38bdf8' : '#34d399'}" stroke="${is2 ? '#facc15' : '#0b1220'}" stroke-width="${is2 ? 2.2 : 1.4}"><title>${esc(ev.playerName)} · ${esc(ev.stat)}</title></circle>`;
      }).join('');
      dataLayerHtml = `${pathsHtml}${pinsHtml}`;
    }

    const emptyOverlay = (!highlightPair && plotted.length === 0)
      ? `<rect x="26" y="132" width="266" height="64" rx="10" fill="rgba(7,9,14,0.76)" stroke="rgba(255,255,255,0.18)" />
         <text x="159" y="159" text-anchor="middle" fill="#f4f7fb" font-size="12" font-weight="800">${esc(emptyHint || 'No plotted plays for this filter')}</text>
         <text x="159" y="178" text-anchor="middle" fill="#94a3b8" font-size="10">Try switching Assists / Goals or clearing filters</text>`
      : '';

    const fieldMarkup = view === 'NET'
      ? `
          <rect x="0" y="0" width="338" height="412" class="turf-margin" />
          <rect x="16" y="24" width="286" height="374" class="turf-play" />
          <line x1="16" y1="24" x2="302" y2="24" class="turf-line-soft" stroke-width="1.2" stroke-dasharray="5 5" />
          <text x="159" y="16" text-anchor="middle" font-size="9" fill="rgba(255,255,255,0.6)" font-weight="800" style="letter-spacing:0.12em;">10 YARDS OUT</text>
          <line x1="16" y1="117.5" x2="302" y2="117.5" class="turf-line-soft" stroke-width="1.2" stroke-dasharray="4 5" />
          <text x="294" y="112" text-anchor="end" font-size="8.5" fill="rgba(255,255,255,0.48)" font-weight="800">5 YD</text>
          <line x1="16" y1="211" x2="302" y2="211" class="turf-line" stroke-width="2" stroke-dasharray="8 6" />
          <path d="M 90.5 211 C 90.5 293.9, 117.9 329.4, 159 329.4 C 200.1 329.4, 227.5 293.9, 227.5 211" fill="rgba(255,255,255,0.09)" class="turf-line" stroke-width="2.4" />
          <line x1="90.5" y1="211" x2="105.4" y2="211" class="turf-line" stroke-width="2" />
          <line x1="212.6" y1="211" x2="227.5" y2="211" class="turf-line" stroke-width="2" />
          ${layer === 'zones' && plotted.length > 0 ? '' : '<text x="159" y="276" text-anchor="middle" font-size="10.5" class="turf-label">GOAL AREA</text>'}
          <line x1="105.4" y1="211" x2="212.6" y2="211" stroke="#facc15" stroke-width="5.2" stroke-linecap="round" />
          <circle cx="105.4" cy="211" r="2.7" fill="#a16207" />
          <circle cx="212.6" cy="211" r="2.7" fill="#a16207" />
          <circle cx="90.5" cy="211" r="3.6" fill="#ef4444" stroke="#fff" stroke-width="1.2" />
          <circle cx="227.5" cy="211" r="3.6" fill="#ef4444" stroke="#fff" stroke-width="1.2" />
          <circle cx="92.8" cy="249.2" r="3.6" fill="#ef4444" stroke="#fff" stroke-width="1.2" />
          <circle cx="225.2" cy="249.2" r="3.6" fill="#ef4444" stroke="#fff" stroke-width="1.2" />
          <circle cx="101.9" cy="286.4" r="3.6" fill="#ef4444" stroke="#fff" stroke-width="1.2" />
          <circle cx="216.1" cy="286.4" r="3.6" fill="#ef4444" stroke="#fff" stroke-width="1.2" />
          <circle cx="123.4" cy="317.5" r="3.6" fill="#ef4444" stroke="#fff" stroke-width="1.2" />
          <circle cx="194.6" cy="317.5" r="3.6" fill="#ef4444" stroke="#fff" stroke-width="1.2" />
          <circle cx="159" cy="329.4" r="3.6" fill="#ef4444" stroke="#fff" stroke-width="1.2" />
      `
      : `
          <rect x="0" y="0" width="338" height="412" class="turf-margin" />
          <rect x="16" y="24" width="286" height="374" class="turf-play" />
          <rect x="16" y="0" width="286" height="24" class="turf-2pt-strip" />
          <line x1="16" y1="24" x2="302" y2="24" class="turf-line" stroke-width="2" />
          <text x="159" y="15.5" text-anchor="middle" font-size="8.5" fill="#facc15" font-weight="800" style="letter-spacing:0.14em; opacity:0.85;">↑ 2-PT CLEAR ZONE</text>
          <g opacity="0.68">
            <line x1="312" y1="24" x2="326" y2="24" class="turf-line-soft" stroke-width="1.2" />
            <line x1="312" y1="299" x2="326" y2="299" class="turf-line-soft" stroke-width="1.2" />
            <line x1="319" y1="27" x2="319" y2="128" class="turf-line-soft" stroke-width="1.2" />
            <line x1="319" y1="195" x2="319" y2="296" class="turf-line-soft" stroke-width="1.2" />
            <text x="319" y="161.5" text-anchor="middle" font-size="8.5" fill="rgba(255,255,255,0.58)" font-weight="800" style="letter-spacing:0.12em;" transform="rotate(90 319 161.5)">25 YARDS</text>
          </g>
          <line x1="16" y1="24" x2="16" y2="398" class="turf-line-soft" stroke-width="1.3" />
          <line x1="302" y1="24" x2="302" y2="398" class="turf-line-soft" stroke-width="1.3" />
          <line x1="16" y1="398" x2="302" y2="398" class="turf-line-soft" stroke-width="1.1" stroke-dasharray="4 4" />
          <line x1="16" y1="299" x2="302" y2="299" class="turf-line" stroke-width="1.6" stroke-dasharray="7 5" />
          <path d="M 116.8 299 C 116.8 347.8, 133.7 368.7, 159 368.7 C 184.3 368.7, 201.2 347.8, 201.2 299" fill="rgba(255,255,255,0.08)" class="turf-line" stroke-width="2" />
          <line x1="116.8" y1="299" x2="126" y2="299" class="turf-line" stroke-width="1.6" />
          <line x1="192" y1="299" x2="201.2" y2="299" class="turf-line" stroke-width="1.6" />
          <text x="159" y="337" text-anchor="middle" font-size="8.5" class="turf-label">GOAL AREA</text>
          <line x1="126" y1="299" x2="192" y2="299" stroke="#facc15" stroke-width="4" stroke-linecap="round" />
          <circle cx="126" cy="299" r="2.1" fill="#a16207" />
          <circle cx="192" cy="299" r="2.1" fill="#a16207" />
          <circle cx="116.8" cy="299" r="2.7" fill="#ef4444" stroke="#fff" stroke-width="1" />
          <circle cx="201.2" cy="299" r="2.7" fill="#ef4444" stroke="#fff" stroke-width="1" />
          <circle cx="118.3" cy="321.9" r="2.7" fill="#ef4444" stroke="#fff" stroke-width="1" />
          <circle cx="199.7" cy="321.9" r="2.7" fill="#ef4444" stroke="#fff" stroke-width="1" />
          <circle cx="124.1" cy="343.9" r="2.7" fill="#ef4444" stroke="#fff" stroke-width="1" />
          <circle cx="193.9" cy="343.9" r="2.7" fill="#ef4444" stroke="#fff" stroke-width="1" />
          <circle cx="137.5" cy="362.0" r="2.7" fill="#ef4444" stroke="#fff" stroke-width="1" />
          <circle cx="180.5" cy="362.0" r="2.7" fill="#ef4444" stroke="#fff" stroke-width="1" />
          <circle cx="159" cy="368.7" r="2.7" fill="#ef4444" stroke="#fff" stroke-width="1" />
      `;

    return `
      <div class="field-stage ${zoomable ? 'zoomable' : ''}" ${zoomable ? 'data-zoom-field="1" title="Click to zoom in"' : ''}>
        <svg viewBox="0 0 338 412" style="width:100%; height:auto; display:block;" xmlns="http://www.w3.org/2000/svg">
          <defs>${defsHtml}</defs>
          ${fieldMarkup}
          ${dataLayerHtml}${emptyOverlay}
        </svg>
        ${zoomable ? '<span class="field-zoom-hint">Click to Zoom</span>' : ''}
      </div>
    `;
  }

  /* ---------- Navigation & State ---------- */
  function openPlayer(name) {
    selectedPlayer = name;
    playerSubTab = 'profile';
    activeView = 'player';
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  function openWeek(id) {
    const target = DATA?.series?.find((s) => s.id === id);
    if (target && activeSeason !== 'ALL' && String(target.season) !== String(activeSeason)) {
      activeSeason = String(target.season);
    }
    selectedWeekId = id;
    activeView = 'weeks';
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  window._sgwcOpenPlayer = openPlayer;
  window._sgwcOpenWeek = openWeek;

  function seasonDisplayName(key) {
    if (key === '2027-pre') return '2027 Pre-Season';
    if (key === 'ALL') return 'All-Time';
    return `${key} Season`;
  }

  function renderHeader() {
    document.querySelectorAll('[data-nav]').forEach((b) => b.classList.toggle('active', b.dataset.nav === activeView));
    const has2027Pre = DATA.series.some((s) => String(s.season) === '2027-pre');
    const has2027 = DATA.series.some((s) => String(s.season) === '2027');
    const seasonBar = document.getElementById('season-switcher');
    const opts = [
      ...(has2027Pre ? [{ key: '2027-pre', label: '2027 Pre-Season', dot: 'season-dot' }] : []),
      ...(has2027 || !has2027Pre ? [{ key: '2027', label: '2027 Season', dot: has2027 ? 'season-dot' : 'season-dot upcoming' }] : []),
      { key: '2026', label: '2026 Season', dot: '' },
      { key: 'ALL', label: 'All-Time', dot: '' }
    ];
    seasonBar.innerHTML = opts.map((o) => `
      <button type="button" class="season-pill-btn ${activeSeason === o.key ? 'active' : ''}" data-season="${o.key}">
        ${o.dot ? `<span class="${o.dot}"></span>` : ''}${o.label}
      </button>
    `).join('');
    seasonBar.querySelectorAll('[data-season]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeSeason = btn.dataset.season;
        selectedWeekId = null;
        render();
      });
    });
  }

  /* ---------- VIEW 1: SEASON LEADERBOARD ---------- */
  function renderLeaderboard(container) {
    const seriesList = getActiveSeriesList();
    if (seriesList.length === 0) {
      container.innerHTML = `
        <section class="panel upcoming-hero">
          <div class="upcoming-icon">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"><path d="M4 20V11a8 8 0 0 1 16 0v9"/><line x1="2" y1="20" x2="22" y2="20"/></svg>
          </div>
          <div class="eyebrow c-cyan">Upcoming Season</div>
          <h2 class="view-title">2027 Sunday Goalty World Championships</h2>
          <p class="view-sub" style="max-width:560px;">
            The 2027 season is set up and ready! As soon as you export your first 2027 Sunday series from <strong>Goalty Studio</strong>, the 2027 Leaderboard, Scoring Summaries, and Field Shot Heatmaps will light up here automatically.
          </p>
          <div class="upcoming-actions">
            <button type="button" class="btn btn-cyan" id="btn-jump-2026">Explore 2026 Season Stats (22 Series)</button>
            <label for="preview-2027-upload" class="btn" style="cursor:pointer;">Preview a Goalty Studio Export (.json)</label>
            <input id="preview-2027-upload" type="file" accept=".json,application/json" class="hidden" />
          </div>
        </section>
      `;
      document.getElementById('btn-jump-2026').addEventListener('click', () => { activeSeason = '2026'; render(); });
      document.getElementById('preview-2027-upload').addEventListener('change', handlePreviewStudioImport);
      return;
    }

    const allPlayers = aggregateSeasonPlayers(seriesList);
    const has2Pt = seriesList.some((s) => s.has2Pt);
    const effectiveMinGP = (minGP > 0 && !allPlayers.some((p) => p.gamesPlayed >= minGP)) ? 0 : minGP;
    const qualified = allPlayers.filter((p) => p.gamesPlayed >= effectiveMinGP);
    const podiumPool = allPlayers.filter((p) => p.gamesPlayed >= (allPlayers.some((x) => x.gamesPlayed >= 15) ? 15 : 1));

    const serWinPool = allPlayers.filter((p) => p.gamesPlayed >= 25);
    const topSerWin = [...(serWinPool.length ? serWinPool : podiumPool)].sort((a, b) => b.seriesWinPct - a.seriesWinPct || b.seriesWins - a.seriesWins || b.modPlusMinus - a.modPlusMinus)[0];
    const topGoals = [...podiumPool].sort((a, b) => (has2Pt ? b.pts - a.pts : b.goals - a.goals))[0];
    const topAssists = [...podiumPool].sort((a, b) => b.assist - a.assist)[0];
    const topBlocks = [...podiumPool].sort((a, b) => b.totalBlocks - a.totalBlocks)[0];

    const perNight = statMode === 'PER_NIGHT';
    const isMore = statMode === 'MORE';
    const filtered = qualified.filter((p) => !searchQuery || p.name.toLowerCase().includes(searchQuery.toLowerCase()));

    const valForSort = (p, col) => {
      if (col === 'name') return p.name;
      const gp = p.gamesPlayed > 0 ? p.gamesPlayed : 0;
      if (col === 'goalsPerGame') return gp ? p.goals / gp : 0;
      if (col === 'assistPerGame') return gp ? p.assist / gp : 0;
      if (col === 'gaPerGame') return gp ? (p.goals + p.assist) / gp : 0;
      if (col === 'toPerGame') return gp ? p.totalTO / gp : 0;
      if (col === 'blkPerGame') return gp ? p.totalBlocks / gp : 0;
      if (perNight && ['pts', 'goals', 'assist', 'totalBlocks', 'totalTO', 'toPlusMinus', 'modPlusMinus'].includes(col)) {
        return p.seriesPlayed > 0 ? p[col] / p.seriesPlayed : 0;
      }
      return p[col] ?? 0;
    };

    const dir = sortDir === 'asc' ? 1 : -1;
    filtered.sort((a, b) => {
      if (sortCol === 'name') return a.name.localeCompare(b.name) * dir;
      return (valForSort(a, sortCol) - valForSort(b, sortCol)) * dir || b.modPlusMinus - a.modPlusMinus;
    });

    const th = (key, label, title = '', extraCls = '') => {
      const isS = sortCol === key;
      return `<th class="sortable ${isS ? 'sorted' : ''} ${extraCls}" data-sort="${key}" title="${esc(title)}">${label}<span class="sort-arrow">${isS ? (sortDir === 'asc' ? '▲' : '▼') : ''}</span></th>`;
    };

    const totalGames = seriesList.reduce((acc, s) => acc + (s.teams?.A?.wins || 0) + (s.teams?.B?.wins || 0), 0);
    const seasonTitle = activeSeason === 'ALL' ? 'All-Time Career Leaderboard' : `${seasonDisplayName(activeSeason)} Leaderboard`;
    const latestVid = DATA.youtube?.latestVideo;
    const latestRecapSeries = latestVid
      ? (DATA.series.find((s) => !s.isBonus && s.youtubeId === latestVid.id)
        || DATA.series.find((s) => s.youtubeId === latestVid.id)
        || DATA.series.find((s) => !s.isBonus))
      : DATA.series.find((s) => !s.isBonus);

    // Latest Sunday Scoreboard Ticker data
    let sbHtml = '';
    let lastWeekTopBlk = null;
    if (latestRecapSeries) {
      const sbRows = getSeriesPlayerRows(latestRecapSeries).filter((r) => !isExcludedPlayer(r.name));
      const winsA = latestRecapSeries.teams?.A?.wins || 0;
      const winsB = latestRecapSeries.teams?.B?.wins || 0;
      const teamAName = (latestRecapSeries.teams?.A?.name || 'Dark').toUpperCase();
      const teamBName = (latestRecapSeries.teams?.B?.name || 'Light').toUpperCase();
      const sbMvp = getNightMvps(sbRows)[0];
      const sbAst = [...sbRows].sort((a, b) => b.assist - a.assist || b.modPlusMinus - a.modPlusMinus)[0];
      const sbBlk = [...sbRows].sort((a, b) => b.totalBlocks - a.totalBlocks || b.modPlusMinus - a.modPlusMinus)[0];
      lastWeekTopBlk = sbBlk && sbBlk.totalBlocks > 0 ? { player: sbBlk, label: latestRecapSeries.shortLabel } : null;
      sbHtml = `
        <div class="hero-scoreboard">
          <button type="button" class="sb-score-block" onclick="_sgwcOpenWeek('${esc(latestRecapSeries.id)}')" title="Open ${esc(latestRecapSeries.label)} recap">
            <span class="sb-tag">Last Sunday · ${esc(latestRecapSeries.shortLabel)}</span>
            <div class="sb-score">
              <span class="${winsA > winsB ? 'win' : ''}">${esc(teamAName)} ${winsA}</span>
              <span class="dash">–</span>
              <span class="${winsB > winsA ? 'win' : ''}">${esc(teamBName)} ${winsB}</span>
            </div>
          </button>
          <div class="sb-highlights">
            ${sbMvp ? `
              <button type="button" class="sb-hl-item" onclick="_sgwcOpenPlayer('${esc(sbMvp.name)}')">
                <span class="sb-hl-lbl">★ MVP</span>
                <span class="sb-hl-val">${esc(sbMvp.name)}</span>
                <span class="sb-hl-stat">${fmtPts(sbMvp.modPlusMinus)} pts · ${sbMvp.goals}G</span>
              </button>
            ` : ''}
            ${sbAst && sbAst.assist > 0 ? `
              <button type="button" class="sb-hl-item" onclick="_sgwcOpenPlayer('${esc(sbAst.name)}')">
                <span class="sb-hl-lbl">🎯 Playmaker</span>
                <span class="sb-hl-val">${esc(sbAst.name)}</span>
                <span class="sb-hl-stat">${sbAst.assist}A</span>
              </button>
            ` : ''}
            ${sbBlk && sbBlk.totalBlocks > 0 ? `
              <button type="button" class="sb-hl-item" onclick="_sgwcOpenPlayer('${esc(sbBlk.name)}')">
                <span class="sb-hl-lbl">🧱 Blocks</span>
                <span class="sb-hl-val">${esc(sbBlk.name)}</span>
                <span class="sb-hl-stat">${sbBlk.totalBlocks} BLK</span>
              </button>
            ` : ''}
          </div>
        </div>
      `;
    }

    // League Pulse Strip data
    const getSeriesStreak = (pl, targetVal) => {
      let n = 0;
      for (const h of (pl.history || [])) {
        if (h.wonSeries === targetVal) n += 1;
        else if (h.wonSeries !== null && h.wonSeries !== undefined) break;
      }
      return n;
    };
    const hotStreakPl = [...allPlayers]
      .map((pl) => ({ pl, ws: getSeriesStreak(pl, 1) }))
      .filter((x) => x.ws >= 2)
      .sort((a, b) => b.ws - a.ws || b.pl.modPlusMinus - a.pl.modPlusMinus)[0];

    const coldStreakPl = [...allPlayers]
      .map((pl) => ({ pl, ls: getSeriesStreak(pl, -1) }))
      .filter((x) => x.ls >= 2)
      .sort((a, b) => b.ls - a.ls || a.pl.modPlusMinus - b.pl.modPlusMinus)[0];

    const minHeatDays = allPlayers.filter((pl) => (pl.history?.length || 0) >= 4).length >= 3 ? 4 : 3;
    const heatingUpPl = [...allPlayers]
      .filter((pl) => (pl.history?.length || 0) >= minHeatDays)
      .map((pl) => {
        const sAvg = pl.modPlusMinus / pl.history.length;
        const l3Avg = pl.history.slice(0, 3).reduce((acc, h) => acc + (h.row.modPlusMinus || 0), 0) / 3;
        return { pl, delta: l3Avg - sAvg };
      })
      .filter((x) => x.delta > 0.2)
      .sort((a, b) => b.delta - a.delta || b.pl.modPlusMinus - a.pl.modPlusMinus)[0];

    // Sunday's Headliner: top Dark player vs top Light player from the latest week
    const getHeadlinerPair = (s) => {
      if (!s) return null;
      const rows = getSeriesPlayerRows(s).filter((r) => !isExcludedPlayer(r.name));
      const tA = s.teams?.A?.name || 'Dark';
      const tB = s.teams?.B?.name || 'Light';
      const topA = rows.filter((r) => r.team === tA).sort((a, b) => b.modPlusMinus - a.modPlusMinus || b.goals - a.goals)[0];
      const topB = rows.filter((r) => r.team === tB).sort((a, b) => b.modPlusMinus - a.modPlusMinus || b.goals - a.goals)[0];
      if (!topA || !topB) return null;
      return { a: topA.name, b: topB.name, label: s.shortLabel };
    };
    const activePlayerNames = new Set(allPlayers.map((pl) => pl.name));
    let headliner = getHeadlinerPair(latestRecapSeries);
    if (!headliner || !activePlayerNames.has(headliner.a) || !activePlayerNames.has(headliner.b)) {
      headliner = getHeadlinerPair(seriesList.find((s) => !s.isBonus) || seriesList[0]);
    }

    const heroTitleHtml = (() => {
      if (!latestVid?.title) return 'Sunday Goalty<br /><span>Highlights</span>';
      const parts = latestVid.title.split('·').map((s) => s.trim()).filter(Boolean);
      if (parts.length >= 2) return `${esc(parts[0])}<br /><span>${esc(parts.slice(1).join(' · '))}</span>`;
      return esc(latestVid.title);
    })();

    container.innerHTML = `
      ${latestVid ? `
        <section class="hero-stage">
          <div class="hero-main">
            <div class="hero-copy">
              <div class="hero-kicker"><span class="live-dot"></span> Latest Highlight Video · ${esc(DATA.youtube.channelName || '@jellorich221')}</div>
              <h2 class="hero-title">${heroTitleHtml}</h2>
              <p class="hero-desc">Catch this week's highlights right here, or head over to the best goalty YouTube channel around for past games and highlights.</p>
              <div class="hero-actions">
                ${latestRecapSeries ? `<button type="button" class="hero-btn-primary" onclick="_sgwcOpenWeek('${esc(latestRecapSeries.id)}')">Sunday Recap</button>` : ''}
                <a class="hero-btn-yt" href="${esc(latestVid.url)}" target="_blank" rel="noopener noreferrer">Watch on YouTube ↗</a>
              </div>
            </div>
            <div class="hero-media-wrap">
              ${latestRecapSeries?.playOfTheWeek?.src
                ? buildPlayOfTheWeekFacade(latestVid.id, latestVid.title, latestRecapSeries.playOfTheWeek)
                : buildYouTubeFacade(latestVid.id, latestVid.title)}
            </div>
          </div>
          ${sbHtml}
        </section>
      ` : ''}

      <section class="pulse-strip">
        ${hotStreakPl ? `
          <button type="button" class="pulse-pill" onclick="_sgwcOpenPlayer('${esc(hotStreakPl.pl.name)}')">
            <div class="pulse-icon">🔥</div>
            <div style="min-width:0;">
              <div class="pulse-kicker">Hottest Streak</div>
              <div class="pulse-main">${esc(hotStreakPl.pl.name)} <span>${hotStreakPl.ws}W</span></div>
            </div>
          </button>
        ` : ''}
        ${heatingUpPl ? `
          <button type="button" class="pulse-pill" onclick="_sgwcOpenPlayer('${esc(heatingUpPl.pl.name)}')">
            <div class="pulse-icon">📈</div>
            <div style="min-width:0;">
              <div class="pulse-kicker">Heating Up (Last 3)</div>
              <div class="pulse-main">${esc(heatingUpPl.pl.name)} <span class="c-green">+${heatingUpPl.delta.toFixed(1)}/d</span></div>
            </div>
          </button>
        ` : ''}
        ${coldStreakPl ? `
          <button type="button" class="pulse-pill" onclick="_sgwcOpenPlayer('${esc(coldStreakPl.pl.name)}')">
            <div class="pulse-icon">❄️</div>
            <div style="min-width:0;">
              <div class="pulse-kicker">Coldest Streak</div>
              <div class="pulse-main">${esc(coldStreakPl.pl.name)} <span class="c-red">${coldStreakPl.ls}L</span></div>
            </div>
          </button>
        ` : ''}
        ${headliner ? `
          <button type="button" class="pulse-pill is-rivalry" data-pulse-compare-a="${esc(headliner.a)}" data-pulse-compare-b="${esc(headliner.b)}">
            <div class="pulse-icon">⚔️</div>
            <div style="min-width:0;">
              <div class="pulse-kicker">Sunday's Headliner</div>
              <div class="pulse-main">${esc(headliner.a.split(' ')[0])} vs ${esc(headliner.b.split(' ')[0])} <span>→</span></div>
            </div>
          </button>
        ` : ''}
      </section>

      <div class="view-header">
        <div>
          <div class="eyebrow c-cyan">${seriesList.length} Sunday Series · ${totalGames} Individual Games · ${allPlayers.length} Players</div>
          <h2 class="view-title">${seasonTitle}</h2>
        </div>
      </div>

      <section class="podium-grid">
        ${topSerWin ? `
          <button type="button" class="podium-card p-mod" onclick="_sgwcOpenPlayer('${esc(topSerWin.name)}')">
            <div class="podium-left">
              <div class="podium-medal-wrap">${medalImgHtml('series_champion', 'Series Win % Leader')}</div>
              <div style="min-width:0;">
                <div class="eyebrow">Series Win % Leader</div>
                <div class="podium-name">${esc(topSerWin.name)}</div>
                <div class="podium-sub">${topSerWin.seriesWins}W–${topSerWin.seriesPlayed - topSerWin.seriesWins}L · ${topSerWin.gamesPlayed} GP</div>
              </div>
            </div>
            <div class="podium-val c-green">${topSerWin.seriesWinPct}%</div>
          </button>` : ''}
        ${topGoals ? `
          <button type="button" class="podium-card p-goals" onclick="_sgwcOpenPlayer('${esc(topGoals.name)}')">
            <div class="podium-left">
              <div class="podium-medal-wrap">${medalImgHtml('goal_machine', has2Pt ? 'Top Scorer' : 'Goal Leader')}</div>
              <div style="min-width:0;">
                <div class="eyebrow">${has2Pt ? 'Top Scorer (PTS)' : 'Goal Leader'}</div>
                <div class="podium-name">${esc(topGoals.name)}</div>
                <div class="podium-sub">${fmtDec(topGoals.goals / topGoals.seriesPlayed)} G/day · ${topGoals.assist} A</div>
              </div>
            </div>
            <div class="podium-val c-cyan">${has2Pt ? topGoals.pts : topGoals.goals}</div>
          </button>` : ''}
        ${topAssists ? `
          <button type="button" class="podium-card p-assists" onclick="_sgwcOpenPlayer('${esc(topAssists.name)}')">
            <div class="podium-left">
              <div class="podium-medal-wrap">${medalImgHtml('assist_leader', 'Assist Leader')}</div>
              <div style="min-width:0;">
                <div class="eyebrow">Assist Leader</div>
                <div class="podium-name">${esc(topAssists.name)}</div>
                <div class="podium-sub">${fmtDec(topAssists.assist / topAssists.seriesPlayed)} A/day · ${topAssists.shotPct} Shooting</div>
              </div>
            </div>
            <div class="podium-val c-sky">${topAssists.assist}</div>
          </button>` : ''}
        ${topBlocks ? `
          <button type="button" class="podium-card p-blocks" onclick="_sgwcOpenPlayer('${esc(topBlocks.name)}')">
            <div class="podium-left">
              <div class="podium-medal-wrap">${medalImgHtml('defensive_anchor', 'Block Leader')}</div>
              <div style="min-width:0;">
                <div class="eyebrow">Block Leader</div>
                <div class="podium-name">${esc(topBlocks.name)}</div>
                <div class="podium-sub">${topBlocks.block} Field · ${topBlocks.blockGS} GS</div>
              </div>
            </div>
            <div class="podium-val c-amber">${topBlocks.totalBlocks}</div>
          </button>` : ''}
      </section>

      <section class="panel">
        <div class="toolbar">
          <div class="toolbar-group">
            <input id="lb-search" type="search" class="search-input" placeholder="Search player..." value="${esc(searchQuery)}" />
            <div class="seg-bar">
              <button type="button" class="seg-btn ${effectiveMinGP === 0 ? 'active' : ''}" data-min-gp="0">All</button>
              <button type="button" class="seg-btn ${effectiveMinGP === 10 ? 'active' : ''}" data-min-gp="10">10+ GP</button>
              <button type="button" class="seg-btn ${effectiveMinGP === 25 ? 'active' : ''}" data-min-gp="25">25+ GP</button>
            </div>
          </div>
          <div class="toolbar-group toolbar-right">
            <span class="eyebrow desktop-only-hint">Click any player for full profile</span>
            <div class="seg-bar">
              <button type="button" class="seg-btn ${statMode === 'TOTALS' ? 'active' : ''}" data-stat-mode="TOTALS">Season Totals</button>
              <button type="button" class="seg-btn ${perNight ? 'active' : ''}" data-stat-mode="PER_NIGHT">Per Day Avg</button>
              <button type="button" class="seg-btn ${isMore ? 'active' : ''}" data-stat-mode="MORE">More Stats</button>
            </div>
            ${!isMore ? `<button type="button" id="btn-lb-cols" class="btn mobile-only-btn">${lbMobileAllCols ? 'Compact' : 'All Stats'}</button>` : ''}
          </div>
        </div>

        ${showPtsHelp ? `
          <div class="pts-help-card" role="region" aria-label="Points breakdown">
            <div class="pts-help-head">
              <span class="eyebrow c-cyan">How Points (Pts) Work</span>
              <button type="button" id="btn-close-pts-help" class="pts-help-close" aria-label="Close">✕</button>
            </div>
            <div class="pts-help-pills">
              <span class="pts-chip pos">Goal <strong>+1</strong></span>
              <span class="pts-chip pos">Assist <strong>+1</strong></span>
              <span class="pts-chip pos">Field Block <strong>+1</strong></span>
              <span class="pts-chip pos">Goal-Shot Block <strong>+0.25</strong></span>
              <span class="pts-chip neg">Drop <strong>−0.5</strong></span>
              <span class="pts-chip neg">Throwaway / Stall <strong>−0.25</strong></span>
              <span class="pts-chip neg">Missed Goal Shot <strong>−0.125</strong></span>
            </div>
          </div>
        ` : ''}

        <div class="table-wrap">
          <table class="data-table lb-table ${isMore || lbMobileAllCols ? 'show-all-cols' : ''}">
            <thead>
              ${isMore ? `
                <tr>
                  <th class="left col-rank" style="width:54px;">#</th>
                  <th class="left sticky-col col-divider sortable ${sortCol === 'name' ? 'sorted' : ''}" data-sort="name">Player<span class="sort-arrow">${sortCol === 'name' ? (sortDir === 'asc' ? '▲' : '▼') : ''}</span></th>
                  ${th('gamesPlayed', 'GP', 'Individual Games Played')}
                  ${th('gameWins', 'Record', 'Individual Game Win–Loss Record')}
                  ${th('gameWinPct', 'Game Win %', 'Individual Game Win Percentage')}
                  ${th('goals', 'Goals', 'Total Goals')}
                  ${th('assist', 'Assists', 'Total Assists')}
                  ${th('totalBlocks', 'Blocks', 'Total Blocks (Field + Goal-Shot)')}
                  ${th('totalTO', 'Turnovers', 'Total Turnovers (Drop + TA + TA on GS + Stall)')}
                  ${th('goalsPerGame', 'Goals/Game', 'Goals per Game')}
                  ${th('assistPerGame', 'Assists/Game', 'Assists per Game')}
                  ${th('gaPerGame', 'G+A/Game', 'Goals + Assists per Game')}
                  ${th('toPerGame', 'TO/Game', 'Turnovers per Game')}
                  ${th('blkPerGame', 'Blocks/Game', 'Blocks per Game')}
                  ${th('block', 'Blocks (reg)', 'Regular / Field Blocks (+1 pt)')}
                  ${th('blockGS', 'Blocks on GS', 'Blocks on Goal Shots (+0.25 pt)')}
                  ${th('drop', 'Drops', 'Drops (−0.5 pt)')}
                  ${th('throwaway', 'Throw Away', 'Regular Throwaways (−0.25 pt)')}
                  ${th('taGS', 'TA on GS', 'Throwaways on Goal Shots (−0.125 pt)')}
                  ${th('toPlusMinus', 'Turnover "+/-"', 'G + A + BLK + BLK_GS - Drops - TA - TA_GS - Stalls')}
                  ${th('modPlusMinus', `Points<button type="button" id="btn-pts-help" class="pts-info-btn" title="What are Points?" aria-label="What are Points?">?</button>`, 'Overall impact score: +1 for Goals, Assists & Field Blocks; +0.25 for Goal-Shot Blocks; −0.5 for Drops; −0.25 for Throwaways & Stalls; −0.125 for Missed Goal Shots.', 'col-highlight')}
                  ${th('shotNum', 'Shooting Percentage', 'Assists / (Assists + TA on GS)')}
                </tr>
              ` : `
                <tr>
                  <th class="left col-rank" style="width:54px;">#</th>
                  <th class="left sticky-col col-divider sortable ${sortCol === 'name' ? 'sorted' : ''}" data-sort="name">Player<span class="sort-arrow">${sortCol === 'name' ? (sortDir === 'asc' ? '▲' : '▼') : ''}</span></th>
                  ${th('gamesPlayed', 'GP', 'Individual Games Played', 'col-extra')}
                  ${!perNight ? th('gameWinPct', '<span class="lbl-desktop">Game Win %</span><span class="lbl-mobile">Game W%</span>', 'Individual Game Win Percentage', 'col-extra') : ''}
                  ${!perNight ? th('seriesWinPct', '<span class="lbl-desktop">Series Win %</span><span class="lbl-mobile">Series W%</span>', 'Series Win Percentage', 'col-highlight') : ''}
                  ${has2Pt ? th('pts', perNight ? 'PTS/D' : 'PTS', 'Points', 'col-extra') : ''}
                  ${th('goals', perNight ? '<span class="lbl-desktop">Goals/D</span><span class="lbl-mobile">G/D</span>' : '<span class="lbl-desktop">Goals</span><span class="lbl-mobile">G</span>', 'Goals')}
                  ${th('assist', perNight ? '<span class="lbl-desktop">Assists/D</span><span class="lbl-mobile">A/D</span>' : '<span class="lbl-desktop">Assists</span><span class="lbl-mobile">A</span>', 'Assists')}
                  ${th('totalBlocks', perNight ? '<span class="lbl-desktop">Blocks/D</span><span class="lbl-mobile">BLK/D</span>' : '<span class="lbl-desktop">Blocks</span><span class="lbl-mobile">BLK</span>', 'Field + Goal-Shot Blocks')}
                  ${th('totalTO', perNight ? 'TO/D' : 'TO', 'Total Turnovers', 'col-extra')}
                  ${th('toPlusMinus', perNight ? 'TO±/D' : 'TO +/-', 'G + A + BLK + BLK_GS - Drops - TA - TA_GS - Stalls', 'col-extra')}
                  ${th('modPlusMinus', `${perNight ? 'Pts/D' : 'Pts'}<button type="button" id="btn-pts-help" class="pts-info-btn" title="What are Pts?" aria-label="What are Pts?">?</button>`, 'Overall impact score: +1 for Goals, Assists & Field Blocks; +0.25 for Goal-Shot Blocks; −0.5 for Drops; −0.25 for Throwaways & Stalls; −0.125 for Missed Goal Shots.', perNight ? 'col-highlight' : '')}
                  ${th('shotNum', 'Shooting %', 'A / (A + TA_GS)', 'col-extra')}
                </tr>
              `}
            </thead>
            <tbody id="lb-tbody">
            </tbody>
          </table>
        </div>

        <p class="pts-footnote">
          <strong>What are Points?</strong> One stat to rule them all. Summarizes a player's performance. Goals, Assists, and field blocks are worth the most. Negative points for turnovers are reduced.
        </p>
      </section>
    `;

    const buildLbRows = () => {
      const q = searchQuery.trim().toLowerCase();
      const pool = allPlayers.filter((p) => p.gamesPlayed >= effectiveMinGP);
      const rowsData = pool.filter((p) => !q || p.name.toLowerCase().includes(q));
      rowsData.sort((a, b) => {
        if (sortCol === 'name') return a.name.localeCompare(b.name) * dir;
        return (valForSort(a, sortCol) - valForSort(b, sortCol)) * dir || b.modPlusMinus - a.modPlusMinus;
      });
      const colSpan = isMore ? 22 : ((has2Pt ? 13 : 12) - (perNight ? 2 : 0));
      return rowsData.length ? rowsData.map((p, idx) => {
        if (isMore) {
          const gp = p.gamesPlayed || 0;
          const perG = (n) => (gp > 0 ? (n / gp).toFixed(2) : '–');
          return `
            <tr>
              <td class="left mono c-muted col-rank">${idx + 1}</td>
              <td class="left sticky-col col-divider">
                <button type="button" class="player-link-btn" onclick="_sgwcOpenPlayer('${esc(p.name)}')">
                  ${esc(p.name)}${isCommissioner(p.name) ? '<span class="commish-crown" title="League Commissioner &amp; Founder">👑</span>' : ''}
                  ${p.streak ? `<span class="streak-pill ${p.streak.type === 'hot' ? 'streak-hot' : 'streak-cold'}" title="${esc(p.streak.detail)}">${esc(p.streak.short)}</span>` : ''}
                </button>
              </td>
              <td class="mono">${p.gamesPlayed}</td>
              <td class="mono">${p.gameWins}–${Math.max(0, p.gamesPlayed - p.gameWins)}</td>
              <td class="mono">${p.gameWinPct >= 0 ? p.gameWinPct + '%' : '–'}</td>
              <td class="mono">${p.goals}</td>
              <td class="mono">${p.assist}</td>
              <td class="mono" title="Field: ${p.block}, GS: ${p.blockGS}">${p.totalBlocks}</td>
              <td class="mono" title="Drop: ${p.drop}, TA: ${p.throwaway}, TA-GS: ${p.taGS}, Stall: ${p.stall}">${p.totalTO}</td>
              <td class="mono">${perG(p.goals)}</td>
              <td class="mono">${perG(p.assist)}</td>
              <td class="mono">${perG(p.goals + p.assist)}</td>
              <td class="mono">${perG(p.totalTO)}</td>
              <td class="mono">${perG(p.totalBlocks)}</td>
              <td class="mono">${p.block}</td>
              <td class="mono">${p.blockGS}</td>
              <td class="mono">${p.drop}</td>
              <td class="mono">${p.throwaway}</td>
              <td class="mono">${p.taGS}</td>
              <td class="mono ${signedTxtClass(p.toPlusMinus)}" style="font-weight:700;">${fmtSigned(p.toPlusMinus)}</td>
              <td class="col-highlight"><span class="${pmClass(p.modPlusMinus)}">${fmtPts(p.modPlusMinus)}</span></td>
              <td class="mono">${p.shotNum >= 0 ? p.shotPct : '<span class="c-muted">–</span>'}</td>
            </tr>
          `;
        }
        const div = perNight ? Math.max(1, p.seriesPlayed) : 1;
        const dVal = (n) => (perNight ? (n / div).toFixed(1) : n);
        const toPM = perNight ? p.toPlusMinus / div : p.toPlusMinus;
        const modPM = perNight ? p.modPlusMinus / div : p.modPlusMinus;
        return `
          <tr>
            <td class="left mono c-muted col-rank">${idx + 1}</td>
            <td class="left sticky-col col-divider">
              <button type="button" class="player-link-btn" onclick="_sgwcOpenPlayer('${esc(p.name)}')">
                ${esc(p.name)}${isCommissioner(p.name) ? '<span class="commish-crown" title="League Commissioner &amp; Founder">👑</span>' : ''}
                ${p.streak ? `<span class="streak-pill ${p.streak.type === 'hot' ? 'streak-hot' : 'streak-cold'}" title="${esc(p.streak.detail)}">${esc(p.streak.short)}</span>` : ''}
              </button>
            </td>
            <td class="mono col-extra">${p.gamesPlayed}</td>
            ${!perNight ? `<td class="mono col-extra" title="${p.gameWins}W / ${p.gamesPlayed}G">${p.gameWinPct >= 0 ? p.gameWinPct + '%' : '–'}</td>` : ''}
            ${!perNight ? `<td class="mono col-highlight" title="${p.seriesWins}W / ${p.seriesPlayed}S" style="font-weight:800;">${p.seriesWinPct >= 0 ? p.seriesWinPct + '%' : '–'}</td>` : ''}
            ${has2Pt ? `<td class="mono col-extra" style="font-weight:800;">${dVal(p.pts)}</td>` : ''}
            <td class="mono">${dVal(p.goals)}</td>
            <td class="mono">${dVal(p.assist)}</td>
            <td class="mono" title="Field: ${p.block}, GS: ${p.blockGS}">${dVal(p.totalBlocks)}</td>
            <td class="mono col-extra" title="Drop: ${p.drop}, TA: ${p.throwaway}, TA-GS: ${p.taGS}, Stall: ${p.stall}">${dVal(p.totalTO)}</td>
            <td class="mono col-extra ${signedTxtClass(toPM)}" style="font-weight:700;">${fmtSigned(toPM)}</td>
            <td class="${perNight ? 'col-highlight' : ''}"><span class="${pmClass(modPM)}">${fmtPts(modPM)}</span></td>
            <td class="mono col-extra">${p.shotNum >= 0 ? p.shotPct : '<span class="c-muted">–</span>'}</td>
          </tr>
        `;
      }).join('') : `
        <tr>
          <td colspan="${colSpan}" class="left c-muted" style="padding:22px 16px;">
            No players match this filter yet.
            ${minGP > 0 ? `<button type="button" class="btn" style="margin-left:12px;" data-min-gp="0">Show All Players</button>` : ''}
          </td>
        </tr>
      `;
    };

    const renderLbTbody = () => {
      const tbody = document.getElementById('lb-tbody');
      if (!tbody) return;
      tbody.innerHTML = buildLbRows();
      tbody.querySelectorAll('[data-min-gp]').forEach((b) => b.addEventListener('click', () => { minGP = Number(b.dataset.minGp); render(); }));
    };

    renderLbTbody();
    wireYouTubeFacades(container);
    container.querySelectorAll('[data-pulse-compare-a]').forEach((b) => b.addEventListener('click', () => {
      compareA = b.dataset.pulseCompareA;
      compareB = b.dataset.pulseCompareB;
      playerSubTab = 'compare';
      activeView = 'player';
      render();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }));
    document.querySelectorAll('[data-stat-mode]').forEach((b) => b.addEventListener('click', () => {
      const nextMode = b.dataset.statMode;
      if (nextMode !== statMode) {
        statMode = nextMode;
        sortCol = (statMode === 'PER_NIGHT' || statMode === 'MORE') ? 'modPlusMinus' : 'seriesWinPct';
        sortDir = 'desc';
      }
      render();
    }));
    document.querySelectorAll('[data-min-gp]').forEach((b) => b.addEventListener('click', () => { minGP = Number(b.dataset.minGp); render(); }));
    document.getElementById('btn-lb-cols')?.addEventListener('click', () => { lbMobileAllCols = !lbMobileAllCols; render(); });
    document.getElementById('btn-pts-help')?.addEventListener('click', (e) => {
      e.stopPropagation();
      showPtsHelp = !showPtsHelp;
      render();
    });
    document.getElementById('btn-close-pts-help')?.addEventListener('click', () => {
      showPtsHelp = false;
      render();
    });
    document.getElementById('lb-search').addEventListener('input', (e) => {
      searchQuery = e.target.value;
      if (searchQuery.trim().length > 0 && minGP !== 0) {
        minGP = 0;
        document.querySelectorAll('.toolbar [data-min-gp]').forEach((b) => {
          b.classList.toggle('active', Number(b.dataset.minGp) === 0);
        });
      }
      renderLbTbody();
    });
    document.querySelectorAll('th.sortable').forEach((thEl) => thEl.addEventListener('click', () => {
      const k = thEl.dataset.sort;
      if (sortCol === k) sortDir = sortDir === 'desc' ? 'asc' : 'desc';
      else { sortCol = k; sortDir = k === 'name' ? 'asc' : 'desc'; }
      render();
    }));
  }

  /* ---------- VIEW 2: WEEKLY SERIES RECAPS ---------- */
  function renderWeeks(container) {
    const seriesList = getActiveSeriesList();
    if (!seriesList.length) { renderLeaderboard(container); return; }

    let week = seriesList.find((s) => s.id === selectedWeekId) || seriesList[0];
    selectedWeekId = week.id;

    const rows = getSeriesPlayerRows(week);
    const filteredRows = weekTeamFilter === 'ALL' ? [...rows] : rows.filter((r) => r.team === weekTeamFilter);
    const wDir = weekSortDir === 'asc' ? 1 : -1;
    filteredRows.sort((a, b) => {
      if (weekSortCol === 'name') return a.name.localeCompare(b.name) * wDir;
      if (weekSortCol === 'team') return a.team.localeCompare(b.team) * wDir || b.modPlusMinus - a.modPlusMinus;
      return ((a[weekSortCol] ?? -999) - (b[weekSortCol] ?? -999)) * wDir || b.modPlusMinus - a.modPlusMinus;
    });
    const weekTh = (key, label, extraCls = '') => {
      const isS = weekSortCol === key;
      return `<th class="sortable ${isS ? 'sorted' : ''} ${extraCls}" data-week-sort="${key}">${label}<span class="sort-arrow">${isS ? (weekSortDir === 'asc' ? '▲' : '▼') : ''}</span></th>`;
    };

    const winsA = week.teams?.A?.wins || 0;
    const winsB = week.teams?.B?.wins || 0;
    const nameA = week.teams?.A?.name || 'Dark';
    const nameB = week.teams?.B?.name || 'Light';
    const mvps = getNightMvps(rows);
    const mvpNameSet = new Set(mvps.map((m) => m.name));
    const mvpLabel = 'Series MVP';

    const pipsHtml = (w, cls) => Array.from({ length: 4 }, (_, i) => `<span class="pip ${i < w ? cls : ''}"></span>`).join('');
    const pairs = week.events?.length ? getScorePairs(week.events) : [];

    container.innerHTML = `
      <div class="view-header">
        <div>
          <div class="eyebrow c-cyan">Weekly Series Archive</div>
          <h2 class="view-title">Sunday Recaps</h2>
        </div>
        <div class="toolbar-group">
          <span class="eyebrow">${seriesList.length} tracked series</span>
          <button type="button" class="btn" id="btn-share-week">Share Recap 🔗</button>
        </div>
      </div>

      <div class="recap-layout">
        <aside class="panel" style="padding:14px;">
          <div class="eyebrow" style="margin-bottom:10px;">Select Series</div>
          <div class="week-sidebar">
            ${seriesList.map((s) => {
              const wA = s.teams?.A?.wins || 0, wB = s.teams?.B?.wins || 0;
              const winTxt = wA > wB ? `Dark ${wA}–${wB}` : (wB > wA ? `Light ${wB}–${wA}` : `Tie ${wA}–${wB}`);
              return `
                <button type="button" class="week-btn ${s.id === week.id ? 'active' : ''}" data-week-id="${esc(s.id)}">
                  <div class="week-btn-top">
                    <span class="week-date">${esc(s.label)}</span>
                    <span class="week-score-pill">${winTxt}</span>
                  </div>
                  <div class="week-sub" style="display:flex; align-items:center; gap:6px;">
                    ${s.youtubeId ? '<span class="yt-pill-mini">▶ Video</span>' : ''}
                    <span style="overflow:hidden; text-overflow:ellipsis;">${s.tag ? `${esc(s.tag)} · ` : ''}${getSeriesPlayerRows(s).length} players${s.notes ? ` · ${esc(s.notes)}` : ''}</span>
                  </div>
                </button>
              `;
            }).join('')}
          </div>
        </aside>

        <div class="recap-main">
          <div class="scorebug-banner">
            <div>
              <div class="eyebrow">${esc(week.label)}${week.tag ? ` · ${esc(week.tag)}` : ''}</div>
              <div class="sb-teams" style="margin-top:6px;">
                <div class="sb-side">
                  <div>
                    <div class="sb-name c-cyan">${esc(nameA)}</div>
                    <div class="pips">${pipsHtml(winsA, 'on-a')}</div>
                  </div>
                  <div class="sb-score c-cyan">${winsA}</div>
                </div>
                <span class="sb-vs">vs</span>
                <div class="sb-side">
                  <div class="sb-score c-amber">${winsB}</div>
                  <div>
                    <div class="sb-name c-amber">${esc(nameB)}</div>
                    <div class="pips">${pipsHtml(winsB, 'on-b')}</div>
                  </div>
                </div>
              </div>
            </div>

            ${mvps.length ? `
              <div class="mvp-stack">
                ${mvps.map((mvp) => `
                  <button type="button" class="podium-card p-mod mvp-card" onclick="_sgwcOpenPlayer('${esc(mvp.name)}')">
                    <div class="podium-left">
                      ${avatarHtml(mvp.name, 'avatar-sm', 'av-mod')}
                      <div style="min-width:0;">
                        <div class="eyebrow c-gold">${mvpLabel}</div>
                        <div class="podium-name">${esc(mvp.name)}</div>
                        <div class="podium-sub">${mvp.team} · ${mvp.goals}G · ${mvp.assist}A · ${mvp.totalBlocks}B</div>
                      </div>
                    </div>
                    <div class="podium-val c-green">${fmtPts(mvp.modPlusMinus)}</div>
                  </button>
                `).join('')}
              </div>
            ` : ''}
          </div>

          ${week.notes ? `<div class="note-callout"><strong>Series Note:</strong> ${esc(week.notes)}</div>` : ''}

          ${(() => {
            const potw = week.playOfTheWeek && week.playOfTheWeek.src ? week.playOfTheWeek : null;
            const mediaShell = potw
              ? (week.youtubeId
                ? `
                  <div class="yt-embed-shell potw-shell">
                    <button type="button" class="potw-facade" data-yt-play="${esc(week.youtubeId)}" data-yt-title="Goaltimate Highlights: ${esc(week.label)}" aria-label="Watch full ${esc(week.label)} highlight video">
                      <video class="potw-video" src="${esc(potw.src)}" autoplay loop muted playsinline preload="metadata"></video>
                      <span class="potw-badge">Play of the Week</span>
                      <span class="potw-cta-pill">
                        <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><polygon points="6,4 20,12 6,20" /></svg>
                        Watch Full Video
                      </span>
                    </button>
                  </div>
                `
                : `
                  <div class="yt-embed-shell potw-shell">
                    <video class="potw-video" src="${esc(potw.src)}" autoplay loop muted playsinline preload="metadata"></video>
                    <span class="potw-badge">Play of the Week</span>
                  </div>
                `)
              : (week.youtubeId
                ? buildYouTubeFacade(week.youtubeId, `Goaltimate Highlights: ${week.label}`, 'Click to play this series highlight reel')
                : `
                  <div class="yt-embed-shell" style="display:flex; flex-direction:column; align-items:center; justify-content:center; gap:8px; padding:18px; text-align:center;">
                    <span class="yt-play-btn" style="opacity:0.85;" aria-hidden="true">
                      <svg width="24" height="24" viewBox="0 0 24 24" fill="#ffffff"><polygon points="8,5 19,12 8,19" /></svg>
                    </span>
                    <div style="font-size:16px; font-weight:800; color:#f8fafc;">Highlight Video Slot Ready</div>
                    <div style="font-size:13.5px; color:rgba(248,250,252,0.72);">Add YouTube link for ${esc(week.label)} to embed here</div>
                  </div>
                `);
            return `
              <div class="recap-media-grid ${week.recap ? '' : 'recap-media-single'}">
                ${week.recap ? `
                  <div class="recap-story">
                    <div class="eyebrow c-cyan">Sunday AI Commentator's Booth</div>
                    <p class="recap-story-text">${esc(week.recap)}</p>
                  </div>
                ` : ''}

                <section class="panel yt-recap-card">
                  ${mediaShell}
                  <div class="yt-recap-footer">
                    <div style="min-width:0;">
                      <div class="eyebrow ${potw ? 'c-gold' : 'c-red'}">${potw ? 'Play of the Week · Full Game Film' : `Game Film · ${esc(DATA.youtube?.channelName || '@jellorich221')}`}</div>
                      <div class="yt-recap-title">${esc(potw?.caption || `${week.label} Highlights`)}</div>
                    </div>
                    ${week.youtubeId
                      ? `<a class="btn btn-yt" href="https://www.youtube.com/watch?v=${esc(week.youtubeId)}" target="_blank" rel="noopener noreferrer">YouTube ↗</a>`
                      : `<a class="btn btn-yt" href="${esc(DATA.youtube?.channelUrl || 'https://www.youtube.com/@jellorich221')}/videos" target="_blank" rel="noopener noreferrer">@jellorich221 ↗</a>`}
                  </div>
                </section>
              </div>
            `;
          })()}

          <section class="panel">
            <div class="toolbar">
              <div>
                <div class="eyebrow">Series Box Score</div>
                <div style="font-size:17.5px; color:var(--text-secondary);">${rows.length} players logged</div>
              </div>
              <div class="seg-bar">
                <button type="button" class="seg-btn ${weekTeamFilter === 'ALL' ? 'active' : ''}" data-wf="ALL">All</button>
                <button type="button" class="seg-btn ${weekTeamFilter === 'Dark' ? 'active' : ''}" data-wf="Dark">${esc(nameA)}</button>
                <button type="button" class="seg-btn ${weekTeamFilter === 'Light' ? 'active' : ''}" data-wf="Light">${esc(nameB)}</button>
              </div>
            </div>

            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    ${weekTh('name', 'Player', 'left sticky-col col-divider')}
                    ${weekTh('team', 'Team', 'left')}
                    ${weekTh('gamesPlayed', 'GP')}
                    ${weekTh('gameWins', 'W')}
                    ${week.has2Pt ? weekTh('pts', 'PTS') : ''}
                    ${weekTh('goals', '<span class="lbl-desktop">Goals</span><span class="lbl-mobile">G</span>')}
                    ${weekTh('assist', '<span class="lbl-desktop">Assists</span><span class="lbl-mobile">A</span>')}
                    ${weekTh('modPlusMinus', 'Pts')}
                    ${weekTh('block', '<span class="lbl-desktop">Field Blocks</span><span class="lbl-mobile">F.BLK</span>')}
                    ${weekTh('blockGS', '<span class="lbl-desktop">Goal Blocks</span><span class="lbl-mobile">GS.BLK</span>')}
                    ${weekTh('throwaway', '<span class="lbl-desktop">Field Throwaways</span><span class="lbl-mobile">TA</span>')}
                    ${weekTh('taGS', '<span class="lbl-desktop">TA on GS</span><span class="lbl-mobile">TA GS</span>')}
                    ${weekTh('toPlusMinus', 'TO +/-')}
                    ${weekTh('shotNum', 'Shooting %')}
                  </tr>
                </thead>
                <tbody>
                  ${filteredRows.map((r) => `
                    <tr>
                      <td class="left sticky-col col-divider">
                        ${isExcludedPlayer(r.name) ? `
                          <span class="player-link-btn c-muted" style="cursor:default;">
                            <span class="team-dot ${r.team === 'Dark' ? 'dot-dark' : 'dot-light'}"></span>
                            ${esc(r.name)}
                          </span>
                        ` : `
                          <button type="button" class="player-link-btn" onclick="_sgwcOpenPlayer('${esc(r.name)}')">
                            <span class="team-dot ${r.team === 'Dark' ? 'dot-dark' : 'dot-light'}"></span>
                            ${esc(r.name)}
                            ${mvpNameSet.has(r.name) ? `<span class="badge-chip b-gold" style="padding:2px 8px; font-size:13.5px;">★ MVP</span>` : ''}
                          </button>
                        `}
                      </td>
                      <td class="left c-muted">${esc(r.team)}</td>
                      <td class="mono">${r.gamesPlayed}</td>
                      <td class="mono">${r.gameWins}</td>
                      ${week.has2Pt ? `<td class="mono" style="font-weight:800;">${r.pts}</td>` : ''}
                      <td class="mono" style="font-weight:800;">${r.goals}</td>
                      <td class="mono">${r.assist}</td>
                      <td><span class="${pmClass(r.modPlusMinus)}">${fmtPts(r.modPlusMinus)}</span></td>
                      <td class="mono">${r.block}</td>
                      <td class="mono">${r.blockGS}</td>
                      <td class="mono" title="Drop: ${r.drop}, TA: ${r.throwaway}, TA-GS: ${r.taGS}, Stall: ${r.stall}">${r.throwaway}</td>
                      <td class="mono">${r.taGS}</td>
                      <td class="mono ${signedTxtClass(r.toPlusMinus)}">${fmtSigned(r.toPlusMinus)}</td>
                      <td class="mono">${r.shotNum >= 0 ? r.shotPct : '<span class="c-muted">–</span>'}</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          </section>

          ${week.hasLocations ? (() => {
            const allWeekEvents = week.events || [];
            const mapPlayerNames = Array.from(new Set(allWeekEvents.filter((e) => (e.stat === 'assist' || e.stat === 'goal1' || e.stat === 'goal2') && e.loc && e.playerName).map((e) => e.playerName))).sort((a, b) => a.localeCompare(b));
            if (weekMapPlayer !== 'ALL' && !mapPlayerNames.includes(weekMapPlayer)) weekMapPlayer = 'ALL';
            const teamKeyFilter = weekMapTeam === 'Dark' ? 'A' : (weekMapTeam === 'Light' ? 'B' : null);
            const mapEvents = allWeekEvents.filter((e) => {
              if (teamKeyFilter && e.team !== teamKeyFilter) return false;
              if (weekMapPlayer !== 'ALL' && e.playerName !== weekMapPlayer) return false;
              return true;
            });
            const mapPairs = (pairs || []).filter((pr) => {
              if (!pr.assistEv?.loc || !pr.goalEv?.loc) return false;
              if (teamKeyFilter && pr.assistEv.team !== teamKeyFilter && pr.goalEv.team !== teamKeyFilter) return false;
              if (weekMapPlayer !== 'ALL' && pr.assistEv.playerName !== weekMapPlayer && pr.goalEv.playerName !== weekMapPlayer) return false;
              return true;
            });
            if (weekPinnedPairIdx >= mapPairs.length) weekPinnedPairIdx = -1;
            const pinnedPair = weekPinnedPairIdx >= 0 ? mapPairs[weekPinnedPairIdx] : null;
            const weekShotProf = computeShotProfile(mapEvents, mapPairs, weekMapPlayer === 'ALL' ? null : weekMapPlayer);

            return `
              <section class="panel shot-chart-panel">
                <div class="shot-chart-toolbar">
                  <div>
                    <div class="eyebrow c-cyan">Field Shot Chart &amp; Scoring Summary</div>
                    <div style="font-size:15px; color:var(--text-secondary);">Hot Zones by default · hover or tap any scoring play to light it up</div>
                  </div>
                  <div class="shot-chart-controls">
                    <div class="seg-bar">
                      <button type="button" class="seg-btn ${weekMapStat === 'goals' ? 'active' : ''}" data-wm-stat="goals">Goals</button>
                      <button type="button" class="seg-btn ${weekMapStat === 'assists' ? 'active' : ''}" data-wm-stat="assists">Assists</button>
                    </div>
                    <div class="seg-bar">
                      <button type="button" class="seg-btn ${weekMapLayer === 'zones' ? 'active' : ''}" data-wm-layer="zones">Zones</button>
                      <button type="button" class="seg-btn ${weekMapLayer === 'heat' ? 'active' : ''}" data-wm-layer="heat">Heat</button>
                      <button type="button" class="seg-btn ${weekMapLayer === 'dots' ? 'active' : ''}" data-wm-layer="dots">Dots</button>
                    </div>
                    <div class="seg-bar">
                      <button type="button" class="seg-btn ${weekMapTeam === 'ALL' ? 'active' : ''}" data-wm-team="ALL">All</button>
                      <button type="button" class="seg-btn ${weekMapTeam === 'Dark' ? 'active' : ''}" data-wm-team="Dark">${esc(nameA)}</button>
                      <button type="button" class="seg-btn ${weekMapTeam === 'Light' ? 'active' : ''}" data-wm-team="Light">${esc(nameB)}</button>
                    </div>
                    <select id="week-map-player" class="select-input shot-player-select" aria-label="Filter shot chart by player">
                      <option value="ALL" ${weekMapPlayer === 'ALL' ? 'selected' : ''}>All Players</option>
                      ${mapPlayerNames.map((n) => `<option value="${esc(n)}" ${weekMapPlayer === n ? 'selected' : ''}>${esc(n)}</option>`).join('')}
                    </select>
                  </div>
                </div>

                <div class="shot-chart-grid">
                  <div class="shot-chart-map-col">
                    <div id="week-field-slot">
                      ${buildFieldSvg(mapEvents, mapPairs, 'No plotted plays for this filter', { layer: weekMapLayer, stat: weekMapStat, highlightPair: pinnedPair })}
                    </div>
                  </div>

                  <div class="scoring-summary-col">
                    <div class="scoring-summary-head">
                      <div class="toolbar-group" style="gap:8px;">
                        <span class="eyebrow c-gold">Scoring Summary</span>
                        <span class="badge-chip">${mapPairs.length} ${mapPairs.length === 1 ? 'play' : 'plays'}</span>
                      </div>
                      <button type="button" class="btn" id="btn-clear-play-pin" style="padding:4px 10px; font-size:13px; ${pinnedPair ? '' : 'display:none;'}">Clear ×</button>
                    </div>
                    <div class="scoring-pill-list" id="week-scoring-pills">
                      ${mapPairs.length ? mapPairs.map((pr, idx) => {
                        const isDark = (pr.goalEv.team || pr.assistEv.team) === 'A';
                        const is2 = pr.goalEv.stat === 'goal2';
                        const distFt = pairDistanceFeet(pr);
                        const gTag = pr.goalEv.game ? `G${pr.goalEv.game}` : `#${idx + 1}`;
                        return `
                          <button type="button" class="play-pill ${idx === weekPinnedPairIdx ? 'active' : ''}" data-pair-idx="${idx}">
                            <span class="play-pill-left">
                              <span class="play-team-dot ${isDark ? 'is-dark' : 'is-light'}" title="${isDark ? esc(nameA) : esc(nameB)}"></span>
                              <span class="play-game-tag">${esc(gTag)}</span>
                              <span class="play-names"><strong>${esc(pr.assistEv.playerName)}</strong> <span class="play-arrow">→</span> <strong>${esc(pr.goalEv.playerName)}</strong></span>
                              ${is2 ? '<span class="play-2pt-badge">2PT</span>' : ''}
                            </span>
                            ${distFt !== null ? `<span class="play-dist mono">${distFt} ft</span>` : ''}
                          </button>
                        `;
                      }).join('') : '<div class="c-muted" style="font-size:15px; padding:12px 4px;">No paired scoring plays match this filter.</div>'}
                    </div>
                    ${renderShotProfileStrip(weekShotProf)}
                  </div>
                </div>
              </section>
            `;
          })() : `
            <div class="panel" style="display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:12px; padding:14px 18px;">
              <span class="c-muted" style="font-size:17.5px;">Imported from <strong>2026 Excel Archive</strong>. Field Shot Charts &amp; Play-by-Play Scoring Summaries unlock automatically on 2027 Goalty Studio weeks.</span>
              <span class="badge-chip">Excel Archive</span>
            </div>
          `}
        </div>
      </div>
    `;

    wireYouTubeFacades(container);
    document.querySelectorAll('[data-week-id]').forEach((b) => b.addEventListener('click', () => {
      selectedWeekId = b.dataset.weekId;
      weekMapPlayer = 'ALL';
      weekPinnedPairIdx = -1;
      render();
    }));
    document.querySelectorAll('[data-wf]').forEach((b) => b.addEventListener('click', () => { weekTeamFilter = b.dataset.wf; render(); }));
    document.querySelectorAll('[data-week-sort]').forEach((thEl) => thEl.addEventListener('click', () => {
      const k = thEl.dataset.weekSort;
      if (weekSortCol === k) weekSortDir = weekSortDir === 'desc' ? 'asc' : 'desc';
      else { weekSortCol = k; weekSortDir = (k === 'name' || k === 'team') ? 'asc' : 'desc'; }
      render();
    }));
    document.getElementById('btn-share-week')?.addEventListener('click', (e) => copyShareLink(e.currentTarget));

    // Interactive Weekly Shot Chart & Scoring Summary controls
    document.querySelectorAll('[data-wm-stat]').forEach((b) => b.addEventListener('click', () => {
      weekMapStat = b.dataset.wmStat;
      weekPinnedPairIdx = -1;
      render();
    }));
    document.querySelectorAll('[data-wm-layer]').forEach((b) => b.addEventListener('click', () => {
      weekMapLayer = b.dataset.wmLayer;
      weekPinnedPairIdx = -1;
      render();
    }));
    document.querySelectorAll('[data-wm-team]').forEach((b) => b.addEventListener('click', () => {
      weekMapTeam = b.dataset.wmTeam;
      weekPinnedPairIdx = -1;
      render();
    }));
    document.getElementById('week-map-player')?.addEventListener('change', (e) => {
      weekMapPlayer = e.target.value;
      weekPinnedPairIdx = -1;
      render();
    });

    if (week.hasLocations) {
      const teamKeyFilter = weekMapTeam === 'Dark' ? 'A' : (weekMapTeam === 'Light' ? 'B' : null);
      const mapEvents = (week.events || []).filter((e) => {
        if (teamKeyFilter && e.team !== teamKeyFilter) return false;
        if (weekMapPlayer !== 'ALL' && e.playerName !== weekMapPlayer) return false;
        return true;
      });
      const mapPairs = (pairs || []).filter((pr) => {
        if (!pr.assistEv?.loc || !pr.goalEv?.loc) return false;
        if (teamKeyFilter && pr.assistEv.team !== teamKeyFilter && pr.goalEv.team !== teamKeyFilter) return false;
        if (weekMapPlayer !== 'ALL' && pr.assistEv.playerName !== weekMapPlayer && pr.goalEv.playerName !== weekMapPlayer) return false;
        return true;
      });
      const fieldSlot = document.getElementById('week-field-slot');
      const pillList = document.getElementById('week-scoring-pills');
      const clearPinBtn = document.getElementById('btn-clear-play-pin');

      const updateWeekField = (pairIdx) => {
        if (!fieldSlot) return;
        const hp = pairIdx >= 0 && mapPairs[pairIdx] ? mapPairs[pairIdx] : null;
        fieldSlot.innerHTML = buildFieldSvg(mapEvents, mapPairs, 'No plotted plays for this filter', {
          layer: weekMapLayer, stat: weekMapStat, highlightPair: hp
        });
      };

      const syncPinUi = () => {
        if (clearPinBtn) clearPinBtn.style.display = weekPinnedPairIdx >= 0 ? '' : 'none';
        pillList?.querySelectorAll('[data-pair-idx]').forEach((el) => {
          el.classList.toggle('active', Number(el.dataset.pairIdx) === weekPinnedPairIdx);
        });
      };

      pillList?.querySelectorAll('[data-pair-idx]').forEach((btn) => {
        const idx = Number(btn.dataset.pairIdx);
        btn.addEventListener('mouseenter', () => updateWeekField(idx));
        btn.addEventListener('click', () => {
          weekPinnedPairIdx = weekPinnedPairIdx === idx ? -1 : idx;
          syncPinUi();
          updateWeekField(weekPinnedPairIdx);
        });
      });
      pillList?.addEventListener('mouseleave', () => updateWeekField(weekPinnedPairIdx));
      clearPinBtn?.addEventListener('click', () => {
        weekPinnedPairIdx = -1;
        syncPinUi();
        updateWeekField(-1);
      });
    }
  }

  /* ---------- VIEW 3: PLAYER PROFILES ---------- */
  function medalImgHtml(key, alt, multCount = 0) {
    const src = (window.MEDAL_DATA_URIS && window.MEDAL_DATA_URIS[key]) || `medals/set_b_tactical/${key}.png?v=4`;
    const badge = multCount > 1 ? `<span class="medal-count-badge">×${multCount}</span>` : '';
    return `<img src="${src}" alt="${esc(alt)}" loading="lazy" />${badge}`;
  }

  function computeAssistDistances(seriesList) {
    const list = Array.isArray(seriesList) ? seriesList : [];
    const heatmapSeriesCount = list.filter((s) => !s.isBonus && s.hasLocations).length;
    const unlocked = heatmapSeriesCount >= 3;
    const raw = new Map();

    for (const s of list) {
      if (!s.events?.length) continue;
      for (const pr of getScorePairs(s.events)) {
        const aLoc = pr.assistEv?.loc;
        const gLoc = pr.goalEv?.loc;
        const pName = pr.assistEv?.playerName;
        if (!aLoc || !gLoc || !pName || isExcludedPlayer(pName)) continue;
        const dxYds = ((gLoc.x - aLoc.x) / 100) * 26;
        const dyYds = ((gLoc.y - aLoc.y) / 100) * 47;
        const distYds = Math.hypot(dxYds, dyYds);
        if (!raw.has(pName)) raw.set(pName, { sumYds: 0, count: 0 });
        const entry = raw.get(pName);
        entry.sumYds += distYds;
        entry.count += 1;
      }
    }

    const byPlayer = new Map();
    for (const [name, info] of raw.entries()) {
      const avgYds = info.sumYds / info.count;
      byPlayer.set(name, { count: info.count, avgYds, avgFt: avgYds * 3 });
    }

    const entries = Array.from(byPlayer.entries());
    const minNeeded = entries.some(([, v]) => v.count >= 5) ? 5 : (entries.some(([, v]) => v.count >= 3) ? 3 : 1);
    const qualified = entries.filter(([, v]) => v.count >= minNeeded);

    const longestLeaderNames = new Set();
    const shortestLeaderNames = new Set();
    let longestAvgYds = 0;
    let shortestAvgYds = 0;

    if (unlocked && qualified.length > 0) {
      longestAvgYds = Math.max(...qualified.map(([, v]) => v.avgYds));
      shortestAvgYds = Math.min(...qualified.map(([, v]) => v.avgYds));
      for (const [name, v] of qualified) {
        if (Math.abs(v.avgYds - longestAvgYds) < 0.05) longestLeaderNames.add(name);
        if (Math.abs(v.avgYds - shortestAvgYds) < 0.05) shortestLeaderNames.add(name);
      }
    }

    return { unlocked, heatmapSeriesCount, minNeeded, byPlayer, longestLeaderNames, shortestLeaderNames, longestAvgYds, shortestAvgYds };
  }

  function computePlayerBadges(p, allPlayers, seriesList = []) {
    const badges = [];
    const maxMod = Math.max(...allPlayers.map((x) => x.modPlusMinus));
    const maxG = Math.max(...allPlayers.map((x) => x.goals));
    const maxA = Math.max(...allPlayers.map((x) => x.assist));
    const maxB = Math.max(...allPlayers.map((x) => x.totalBlocks));
    const serPool = allPlayers.filter((x) => x.gamesPlayed >= 25);
    const serLeadersPool = serPool.length ? serPool : allPlayers;
    const maxSerWinPct = Math.max(...serLeadersPool.map((x) => x.seriesWinPct));
    const assistDist = computeAssistDistances(seriesList);

    if (isCommissioner(p.name)) {
      badges.push({
        label: 'The Commish',
        desc: 'League Founder, Commissioner & Sunday Organizer.',
        cls: 'm-gold',
        tone: 'c-gold',
        icon: medalImgHtml('commissioner', 'The Commish')
      });
    }
    if (p.modPlusMinus === maxMod && p.modPlusMinus > 0) {
      badges.push({ label: 'MVP Leader', desc: 'Leads the league in total Points.', cls: 'm-gold', tone: 'c-gold', icon: medalImgHtml('mvp_leader', 'MVP Leader') });
    }
    if (serLeadersPool.some((x) => x.name === p.name) && p.seriesWinPct === maxSerWinPct && maxSerWinPct > 0) {
      badges.push({ label: 'Series Win % Leader', desc: `Highest Series Win % (${p.seriesWinPct}%).`, cls: 'm-gold', tone: 'c-gold', icon: medalImgHtml('series_champion', 'Series Win % Leader') });
    }
    if (p.nightMvps >= 1) {
      badges.push({
        label: p.nightMvps > 1 ? `Series MVP ×${p.nightMvps}` : 'Series MVP',
        desc: `Top Points in ${p.nightMvps} Sunday series.`,
        cls: 'm-ruby', tone: 'c-gold', icon: medalImgHtml('series_mvp', 'Series MVP', p.nightMvps)
      });
    }
    if (p.goals === maxG && p.goals > 0) {
      badges.push({ label: 'Scoring Leader', desc: 'Leads the league in total goals.', cls: 'm-flame', tone: 'c-amber', icon: medalImgHtml('scoring_leader', 'Scoring Leader') });
    }
    if (p.assist === maxA && p.assist > 0) {
      badges.push({ label: 'Assist Leader', desc: 'Leads the league in total assists.', cls: 'm-sky', tone: 'c-sky', icon: medalImgHtml('assist_leader', 'Assist Leader') });
    }
    if (p.totalBlocks === maxB && p.totalBlocks > 0) {
      badges.push({ label: 'Defensive Anchor', desc: 'Leads the league in total blocks.', cls: 'm-electric', tone: 'c-sky', icon: medalImgHtml('defensive_anchor', 'Defensive Anchor') });
    }
    if (assistDist.unlocked && assistDist.longestLeaderNames.has(p.name)) {
      const info = assistDist.byPlayer.get(p.name);
      badges.push({ label: 'Long Bomb', desc: `Longest avg assist distance (${info.avgYds.toFixed(1)} yds).`, cls: 'm-purple', tone: 'c-purple', icon: medalImgHtml('long_bomb', 'Long Bomb') });
    }
    if (assistDist.unlocked && assistDist.shortestLeaderNames.has(p.name)) {
      const info = assistDist.byPlayer.get(p.name);
      badges.push({ label: 'Tap-In Artist', desc: `Shortest avg assist distance (${info.avgYds.toFixed(1)} yds).`, cls: 'm-emerald', tone: 'c-green', icon: medalImgHtml('tap_in_artist', 'Tap-In Artist') });
    }
    if (p.seriesPlayed >= 14) {
      badges.push({ label: 'Iron Man', desc: 'Played 14+ Sunday series this season.', cls: 'm-ruby', tone: 'c-red', icon: medalImgHtml('iron_man', 'Iron Man') });
    }
    if (p.gamesPlayed >= 25 && (p.drop * 25) < p.gamesPlayed) {
      badges.push({ label: 'Golden Hands', desc: 'Under 1 drop per 25 games.', cls: 'm-gold', tone: 'c-gold', icon: medalImgHtml('golden_hands', 'Golden Hands') });
    }
    if (p.shotNum >= 45 && (p.assist + p.taGS) >= 20) {
      badges.push({ label: 'Sharpshooter', desc: '45%+ Shooting % on 20+ attempts.', cls: 'm-ruby', tone: 'c-red', icon: medalImgHtml('sharpshooter', 'Sharpshooter') });
    }
    if (p.gameWinPct >= 55 && p.gamesPlayed >= 20) {
      badges.push({ label: 'Born Winner', desc: '55%+ game win rate (20+ GP).', cls: 'm-emerald', tone: 'c-green', icon: medalImgHtml('born_winner', 'Born Winner') });
    }
    if (p.seriesPlayed >= 5 && p.totalBlocks / p.seriesPlayed >= 4.0) {
      badges.push({ label: 'Lockdown', desc: 'Averages 4.0+ blocks over 5+ series.', cls: 'm-purple', tone: 'c-purple', icon: medalImgHtml('lockdown', 'Lockdown') });
    }
    if (p.seriesPlayed >= 5 && p.goals / p.seriesPlayed >= 3.4) {
      badges.push({ label: 'Goal Machine', desc: 'Averages 3.4+ goals over 5+ series.', cls: 'm-flame', tone: 'c-amber', icon: medalImgHtml('goal_machine', 'Goal Machine') });
    }
    if (p.gamesPlayed >= 1 && (p.drop * 6) > p.gamesPlayed) {
      badges.push({ label: 'Butter Fingers', desc: 'Over 1 drop per 6 games.', cls: 'm-flame', tone: 'c-amber', icon: medalImgHtml('butter_fingers', 'Butter Fingers') });
    }
    return badges;
  }

  function computeTeammateChemistry(playerName, seriesList) {
    const mates = new Map();
    for (const s of seriesList) {
      const rows = getSeriesPlayerRows(s);
      const me = rows.find((r) => r.name === playerName);
      if (!me) continue;
      for (const other of rows) {
        if (other.name === playerName || other.team !== me.team || isExcludedPlayer(other.name)) continue;
        if (!mates.has(other.name)) mates.set(other.name, { name: other.name, nights: 0, gp: 0, wins: 0 });
        const m = mates.get(other.name);
        m.nights += 1;
        m.gp += Math.min(me.gamesPlayed || 0, other.gamesPlayed || 0);
        m.wins += Math.min(me.gameWins || 0, other.gameWins || 0);
      }
    }
    return Array.from(mates.values()).map((m) => ({
      ...m,
      winPct: m.gp > 0 ? Math.round((m.wins / m.gp) * 100) : 0
    }));
  }

  function computeScoringConnections(seriesList) {
    const thrown = new Map();   // passer -> Map<scorer, { count, goal2 }>
    const received = new Map(); // scorer -> Map<passer, { count, goal2 }>
    const duos = new Map();     // "passer||scorer" -> { passer, scorer, count, goal2 }
    let totalPairs = 0;

    for (const s of seriesList) {
      if (!s.events?.length) continue;
      for (const pr of getScorePairs(s.events)) {
        const passer = pr.assistEv?.playerName;
        const scorer = pr.goalEv?.playerName;
        if (!passer || !scorer || passer === scorer) continue;
        const is2 = pr.goalEv.stat === 'goal2' ? 1 : 0;
        totalPairs += 1;

        if (!thrown.has(passer)) thrown.set(passer, new Map());
        const tMap = thrown.get(passer);
        if (!tMap.has(scorer)) tMap.set(scorer, { name: scorer, count: 0, goal2: 0 });
        tMap.get(scorer).count += 1;
        tMap.get(scorer).goal2 += is2;

        if (!received.has(scorer)) received.set(scorer, new Map());
        const rMap = received.get(scorer);
        if (!rMap.has(passer)) rMap.set(passer, { name: passer, count: 0, goal2: 0 });
        rMap.get(passer).count += 1;
        rMap.get(passer).goal2 += is2;

        const dKey = `${passer}||${scorer}`;
        if (!duos.has(dKey)) duos.set(dKey, { passer, scorer, count: 0, goal2: 0 });
        duos.get(dKey).count += 1;
        duos.get(dKey).goal2 += is2;
      }
    }

    const toSortedList = (m) => (m ? Array.from(m.values()).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)) : []);
    return {
      totalPairs,
      thrownFor: (name) => toSortedList(thrown.get(name)),
      receivedFor: (name) => toSortedList(received.get(name)),
      topDuos: Array.from(duos.values()).sort((a, b) => b.count - a.count || a.passer.localeCompare(b.passer))
    };
  }

  const FORM_TREND_META = {
    modPlusMinus: { label: 'Points', short: 'Points', unit: 'pts', stroke: '#0ea5e9', barPos: '#22c55e', barNeg: '#fb7185', signed: true, fmt: fmtPts, avgFmt: (v) => (v >= 0 ? `+${v.toFixed(1)}` : v.toFixed(1)) },
    goals:        { label: 'Goals', short: 'Goals', unit: 'G', stroke: '#0284c7', barPos: '#22d3ee', barNeg: '#22d3ee', signed: false, fmt: (v) => String(v), avgFmt: (v) => v.toFixed(1) },
    assist:       { label: 'Assists', short: 'Assists', unit: 'A', stroke: '#2563eb', barPos: '#38bdf8', barNeg: '#38bdf8', signed: false, fmt: (v) => String(v), avgFmt: (v) => v.toFixed(1) },
    totalBlocks:  { label: 'Blocks', short: 'Blocks', unit: 'BLK', stroke: '#d97706', barPos: '#fbbf24', barNeg: '#fbbf24', signed: false, fmt: (v) => String(v), avgFmt: (v) => v.toFixed(1) },
    totalTO:      { label: 'Turnovers', short: 'TO', unit: 'TO', stroke: '#e11d48', barPos: '#fb7185', barNeg: '#fb7185', signed: false, lowerIsBetter: true, fmt: (v) => String(v), avgFmt: (v) => v.toFixed(1) },
    shotNum:      { label: 'Shooting %', short: 'Shot %', unit: '', stroke: '#059669', barPos: '#34d399', barNeg: '#34d399', signed: false, isPct: true, fmt: (v) => `${v}%`, avgFmt: (v) => `${Math.round(v)}%` }
  };

  function getPlayerCareerBestForStat(playerName, statKey) {
    let best = null;
    for (const s of DATA.series) {
      const r = getSeriesPlayerRows(s).find((x) => x.name === playerName);
      if (!r) continue;
      if (statKey === 'shotNum') {
        if ((r.assist + r.taGS) < 2 || r.shotNum < 0) continue;
      }
      const v = r[statKey];
      if (typeof v !== 'number' || Number.isNaN(v)) continue;
      if (best === null || v > best) best = v;
    }
    return best;
  }

  function buildFormTrendWidget(player, statKey = 'modPlusMinus') {
    const meta = FORM_TREND_META[statKey] || FORM_TREND_META.modPlusMinus;
    const rawChrono = [...player.history].reverse();
    const chrono = meta.isPct
      ? rawChrono.filter((h) => (h.row.shotNum ?? -1) >= 0 && ((h.row.assist || 0) + (h.row.taGS || 0)) > 0)
      : rawChrono;

    if (chrono.length < 2) {
      return `<div class="c-muted" style="padding:36px 14px; text-align:center; font-size:16.5px;">${meta.isPct ? 'Log 2+ days with goal shots to chart Shooting %.' : 'Play 2+ days to chart form over time.'}</div>`;
    }

    const vals = chrono.map((h) => h.row[statKey] ?? 0);
    const seasonAvg = vals.reduce((a, b) => a + b, 0) / vals.length;
    const last3 = vals.slice(-3);
    const last3Avg = last3.reduce((a, b) => a + b, 0) / last3.length;
    const delta = last3Avg - seasonAvg;
    const deltaGood = meta.lowerIsBetter ? delta <= -0.15 : delta >= 0.15;
    const deltaBad = meta.lowerIsBetter ? delta >= 0.15 : delta <= -0.15;
    const deltaStr = meta.isPct
      ? `${delta >= 0 ? '+' : ''}${Math.round(delta)}%`
      : `${delta >= 0 ? '+' : ''}${delta.toFixed(1)}`;
    const deltaArrow = delta > 0.05 ? '▲' : (delta < -0.05 ? '▼' : '•');
    const deltaCls = deltaGood ? 'is-up' : (deltaBad ? 'is-down' : 'is-flat');

    // Last 5 non-bonus series W/L/T (oldest -> newest, matching chart)
    const last5Results = rawChrono
      .filter((h) => h.wonSeries !== null && h.wonSeries !== undefined)
      .slice(-5);

    // Career High (all-time) & Season Best detection
    const careerBest = meta.lowerIsBetter ? null : getPlayerCareerBestForStat(player.name, statKey);
    const localBest = meta.lowerIsBetter ? null : Math.max(...vals);
    const isEligibleBest = (h, v) => {
      if (meta.lowerIsBetter) return false;
      if (v <= 0) return false;
      if (meta.isPct && ((h.row.assist || 0) + (h.row.taGS || 0)) < 2) return false;
      return true;
    };

    // 3-day rolling average
    const rolling = vals.map((_, i) => {
      const slice = vals.slice(Math.max(0, i - 2), i + 1);
      return slice.reduce((a, b) => a + b, 0) / slice.length;
    });

    // Chart geometry (dedicated left margin for Y-axis title + ticks, right margin for Avg label)
    const maxRaw = Math.max(...vals, ...rolling, seasonAvg);
    const minRaw = Math.min(...vals, ...rolling, seasonAvg);
    const maxV = meta.isPct ? Math.min(100, Math.max(50, Math.ceil(maxRaw / 10) * 10)) : Math.max(4, Math.ceil(maxRaw * 1.15));
    const minV = meta.signed ? Math.min(-2, Math.floor(minRaw * 1.15)) : 0;
    const span = Math.max(1, maxV - minV);

    const W = 680, H = 256, pL = 64, pR = 76, pT = 32, pB = 46;
    const plotW = W - pL - pR;
    const plotH = H - pT - pB;
    const n = chrono.length;
    const slotW = plotW / n;
    const barW = Math.max(8, Math.min(34, slotW * 0.56));
    const xCenter = (i) => pL + slotW * (i + 0.5);
    const yOf = (v) => pT + ((maxV - v) / span) * plotH;
    const y0 = yOf(0);
    const yAvg = yOf(seasonAvg);

    // Clean Y-axis ticks (always include 0, maxV, and minV if signed, plus nice intermediate steps)
    const rawStep = span / 4;
    const niceStep = meta.isPct
      ? (span <= 60 ? 20 : 25)
      : (rawStep <= 1 ? 1 : (rawStep <= 2 ? 2 : (rawStep <= 5 ? 5 : Math.ceil(rawStep / 5) * 5)));
    const tickSet = new Set([0, maxV]);
    if (meta.signed && minV < 0) tickSet.add(minV);
    for (let v = niceStep; v < maxV; v += niceStep) tickSet.add(v);
    if (meta.signed && minV < 0) {
      for (let v = -niceStep; v > minV; v -= niceStep) tickSet.add(v);
    }
    const yTicks = Array.from(tickSet).sort((a, b) => b - a).reduce((acc, v) => {
      const y = yOf(v);
      const tooClose = acc.some((prev) => Math.abs(prev.y - y) < 17 && v !== 0);
      if (!tooClose) acc.push({ v, y });
      return acc;
    }, []);

    const yGridSvg = yTicks.map(({ v, y }) => {
      const isZero = v === 0;
      const lbl = isZero ? (meta.isPct ? '0%' : '0') : meta.fmt(v);
      return `
        <line x1="${pL}" y1="${y.toFixed(1)}" x2="${W - pR}" y2="${y.toFixed(1)}" stroke="${isZero ? 'rgba(148,163,184,0.55)' : 'rgba(148,163,184,0.22)'}" stroke-width="${isZero ? '1.3' : '1'}" />
        <text x="${pL - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" fill="#64748b" font-size="11.5" font-weight="700" font-family="ui-monospace,monospace">${esc(lbl)}</text>
      `;
    }).join('');

    const step = Math.max(1, Math.ceil(n / 6));

    // Precompute rich metadata for each point so hover/tap readout is instant
    const pointMeta = chrono.map((h, i) => {
      const val = vals[i];
      const winsA = h.series.teams?.A?.wins || 0;
      const winsB = h.series.teams?.B?.wins || 0;
      const teamAName = h.series.teams?.A?.name || 'Dark';
      const teamBName = h.series.teams?.B?.name || 'Light';
      const resTxt = h.wonSeries === 1
        ? `${h.row.team} Win (${winsA}–${winsB})`
        : h.wonSeries === -1
          ? `${h.row.team} Loss (${winsA}–${winsB})`
          : h.wonSeries === 0
            ? `Tie (${winsA}–${winsB})`
            : `${teamAName} ${winsA}–${winsB} ${teamBName}`;
      const isCareerHigh = isEligibleBest(h, val) && careerBest !== null && val >= careerBest;
      const isSeasonBest = !isCareerHigh && isEligibleBest(h, val) && localBest !== null && val >= localBest && activeSeason !== 'ALL';
      const isCleanSheet = !!meta.lowerIsBetter && val === 0;
      return {
        idx: i,
        weekId: h.series.id,
        date: h.series.label || h.series.shortLabel,
        shortLabel: h.series.shortLabel,
        resTxt,
        wonSeries: h.wonSeries,
        valFmt: meta.fmt(val),
        ptsFmt: fmtPts(h.row.modPlusMinus),
        line: `${h.row.goals}G · ${h.row.assist}A · ${h.row.totalBlocks}B · ${h.row.totalTO}TO`,
        isMvp: !!h.isMvp,
        isCareerHigh,
        isSeasonBest,
        isCleanSheet
      };
    });

    // Default selected point: latest Career High if one exists, otherwise most recent Sunday
    let defaultIdx = n - 1;
    for (let i = n - 1; i >= 0; i--) {
      if (pointMeta[i].isCareerHigh || pointMeta[i].isSeasonBest || pointMeta[i].isCleanSheet) {
        defaultIdx = i;
        break;
      }
    }

    const barsSvg = chrono.map((h, i) => {
      const val = vals[i];
      const pm = pointMeta[i];
      const cx = xCenter(i);
      const yVal = yOf(val);
      const barTop = Math.min(yVal, y0);
      const barH = Math.max(3, Math.abs(yVal - y0));
      let fill = val >= 0 ? meta.barPos : meta.barNeg;
      if (pm.isCleanSheet) fill = '#22c55e';
      const isBest = pm.isCareerHigh || pm.isSeasonBest;
      const showTick = n <= 7 || i === 0 || i === n - 1 || (i % step === 0 && (n - 1 - i) >= Math.max(1, Math.floor(step * 0.6)));
      const wlColor = h.wonSeries === 1 ? '#22c55e' : (h.wonSeries === -1 ? '#fb7185' : '#94a3b8');
      const wlLetter = h.wonSeries === 1 ? 'W' : (h.wonSeries === -1 ? 'L' : (h.wonSeries === 0 ? 'T' : ''));
      const badgeY = Math.max(12, barTop - 8);

      return `
        <g class="form-col ${i === defaultIdx ? 'is-active' : ''}" data-form-idx="${i}" data-week-id="${esc(h.series.id)}" tabindex="0" role="button" aria-label="${esc(pm.date)}: ${esc(meta.label)} ${esc(pm.valFmt)}">
          <rect class="form-hit" x="${(cx - slotW / 2).toFixed(1)}" y="${pT - 12}" width="${slotW.toFixed(1)}" height="${plotH + 38}" fill="transparent" />
          <rect class="form-bar ${isBest ? 'is-best' : ''}" x="${(cx - barW / 2).toFixed(1)}" y="${barTop.toFixed(1)}" width="${barW.toFixed(1)}" height="${barH.toFixed(1)}" rx="4" fill="${fill}" opacity="${isBest ? '0.96' : '0.74'}" ${isBest ? 'stroke="#f59e0b" stroke-width="2"' : ''} />
          ${pm.isCareerHigh ? `<text x="${cx.toFixed(1)}" y="${badgeY.toFixed(1)}" text-anchor="middle" fill="#f59e0b" font-size="10.5" font-weight="900" font-family="system-ui,sans-serif">🏆 PB</text>` : ''}
          ${pm.isSeasonBest ? `<text x="${cx.toFixed(1)}" y="${badgeY.toFixed(1)}" text-anchor="middle" fill="#0ea5e9" font-size="10" font-weight="900" font-family="system-ui,sans-serif">BEST</text>` : ''}
          ${pm.isCleanSheet ? `<text x="${cx.toFixed(1)}" y="${Math.max(14, y0 - 8).toFixed(1)}" text-anchor="middle" fill="#16a34a" font-size="10" font-weight="900" font-family="system-ui,sans-serif">0 TO</text>` : ''}
          ${pm.isMvp ? `<text x="${cx.toFixed(1)}" y="${(pm.isCareerHigh || pm.isSeasonBest ? Math.max(10, badgeY - 12) : badgeY).toFixed(1)}" text-anchor="middle" fill="#eab308" font-size="13" font-weight="900">★</text>` : ''}
          ${wlLetter ? `<text x="${cx.toFixed(1)}" y="${(H - 22).toFixed(1)}" text-anchor="middle" fill="${wlColor}" font-size="10.5" font-weight="900" font-family="ui-monospace,monospace">${wlLetter}</text>` : ''}
          ${showTick ? `<text x="${cx.toFixed(1)}" y="${H - 6}" text-anchor="middle" fill="#64748b" font-size="11.5" font-weight="700" font-family="ui-monospace,monospace">${esc(pm.shortLabel)}</text>` : ''}
        </g>
      `;
    }).join('');

    const rollingPts = rolling.map((v, i) => `${xCenter(i).toFixed(1)},${yOf(v).toFixed(1)}`).join(' ');
    const rollingDots = rolling.map((v, i) => `<circle cx="${xCenter(i).toFixed(1)}" cy="${yOf(v).toFixed(1)}" r="3.2" fill="#ffffff" stroke="${meta.stroke}" stroke-width="2" pointer-events="none" />`).join('');
    const defPt = pointMeta[defaultIdx];
    const unitHtml = meta.unit ? `<span class="form-sum-unit">${esc(meta.unit)}</span>` : '';
    const yMid = pT + plotH / 2;

    const renderReadoutInner = (pt) => {
      const tags = [];
      if (pt.isCareerHigh) tags.push('<span class="form-tag is-pb">🏆 Career High</span>');
      else if (pt.isSeasonBest) tags.push('<span class="form-tag is-sb">🔥 Season Best</span>');
      if (pt.isMvp) tags.push('<span class="form-tag is-mvp">★ Series MVP</span>');
      if (pt.isCleanSheet) tags.push('<span class="form-tag is-clean">✨ Clean Sheet</span>');
      const resCls = pt.wonSeries === 1 ? 'c-green' : (pt.wonSeries === -1 ? 'c-red' : 'c-muted');
      return `
        <div class="form-readout-main">
          <div class="form-readout-top">
            <strong class="form-readout-date">${esc(pt.date)}</strong>
            <span class="form-readout-res ${resCls}">${esc(pt.resTxt)}</span>
            ${tags.join('')}
          </div>
          <div class="form-readout-stats">
            <span class="form-readout-val mono">${esc(meta.label)}: <strong>${esc(pt.valFmt)}</strong></span>
            <span class="c-muted">·</span>
            <span class="mono">${esc(pt.line)}</span>
            ${statKey !== 'modPlusMinus' ? `<span class="c-muted">·</span><span class="mono">${esc(pt.ptsFmt)} Pts</span>` : ''}
          </div>
        </div>
        <button type="button" class="btn form-readout-btn" onclick="_sgwcOpenWeek('${esc(pt.weekId)}')">Recap ↗</button>
      `;
    };

    const metaJson = esc(JSON.stringify(pointMeta));

    return `
      <div class="form-summary-strip">
        <div class="form-sum-tile">
          <span class="form-sum-lbl">${activeSeason === 'ALL' ? 'Career' : 'Season'} Avg</span>
          <span class="form-sum-val mono">${meta.avgFmt(seasonAvg)}${unitHtml}</span>
        </div>
        <div class="form-sum-tile">
          <span class="form-sum-lbl">Last 3 Days</span>
          <span class="form-sum-val mono">
            <span>${meta.avgFmt(last3Avg)}${unitHtml}</span>
            <span class="form-delta ${deltaCls}">${deltaArrow} ${deltaStr}</span>
          </span>
        </div>
        <div class="form-sum-tile">
          <span class="form-sum-lbl">Recent Series</span>
          <div class="form-wl-pills">
            ${last5Results.length ? last5Results.map((h) => {
              const cls = h.wonSeries === 1 ? 'is-w' : (h.wonSeries === -1 ? 'is-l' : 'is-t');
              const ch = h.wonSeries === 1 ? 'W' : (h.wonSeries === -1 ? 'L' : 'T');
              return `<span class="form-wl-pill ${cls}" title="${esc(h.series.shortLabel)}">${ch}</span>`;
            }).join('') : '<span class="c-muted" style="font-size:13px;">–</span>'}
          </div>
        </div>
      </div>

      <div class="form-chart-wrap" data-form-meta="${metaJson}" data-form-stat-label="${esc(meta.label)}" data-form-stat-key="${esc(statKey)}">
        <svg viewBox="0 0 ${W} ${H}" class="form-chart-svg">
          <text x="15" y="${yMid.toFixed(1)}" text-anchor="middle" fill="#64748b" font-size="11.5" font-weight="800" font-family="system-ui,sans-serif" letter-spacing="0.06em" transform="rotate(-90 15 ${yMid.toFixed(1)})">${esc(meta.label.toUpperCase())}</text>
          ${yGridSvg}
          <line x1="${pL}" y1="${yAvg.toFixed(1)}" x2="${W - pR}" y2="${yAvg.toFixed(1)}" stroke="${meta.stroke}" stroke-opacity="0.65" stroke-dasharray="5 4" stroke-width="1.5" />
          <text x="${W - pR + 7}" y="${(yAvg + 4).toFixed(1)}" text-anchor="start" fill="${meta.stroke}" font-size="11" font-weight="800" font-family="ui-monospace,monospace">Avg ${meta.avgFmt(seasonAvg)}</text>
          ${barsSvg}
          <polyline points="${rollingPts}" fill="none" stroke="${meta.stroke}" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round" pointer-events="none" />
          ${rollingDots}
        </svg>

        <div class="form-legend">
          <span><i class="form-leg-line" style="background:${meta.stroke};"></i> 3-day trend</span>
          <span><i class="form-leg-dash" style="border-color:${meta.stroke};"></i> Season avg</span>
          <span>🏆 Career High</span>
          <span>★ Series MVP</span>
        </div>

        <div class="form-readout" id="form-readout">
          ${renderReadoutInner(defPt)}
        </div>
      </div>
    `;
  }

  function renderPlayerProfile(container) {
    const seriesList = getActiveSeriesList();
    if (!seriesList.length) { renderLeaderboard(container); return; }

    const allPlayers = aggregateSeasonPlayers(seriesList).sort((a, b) => b.modPlusMinus - a.modPlusMinus);
    const subToggleHtml = `
      <div class="subtab-bar">
        <div class="seg-bar">
          <button type="button" class="seg-btn ${playerSubTab === 'profile' ? 'active' : ''}" data-psub="profile">Player Profile</button>
          <button type="button" class="seg-btn ${playerSubTab === 'compare' ? 'active' : ''}" data-psub="compare">Head-to-Head Compare</button>
        </div>
        <span class="eyebrow">${allPlayers.length} players in ${activeSeason === 'ALL' ? 'all-time' : seasonDisplayName(activeSeason)}</span>
      </div>
    `;

    if (playerSubTab === 'compare') {
      const alphaPlayers = [...allPlayers].sort((a, b) => a.name.localeCompare(b.name));
      if (!compareA || !allPlayers.some((x) => x.name === compareA)) compareA = selectedPlayer && allPlayers.some((x) => x.name === selectedPlayer) ? selectedPlayer : allPlayers[0]?.name;
      if (!compareB || !allPlayers.some((x) => x.name === compareB) || compareB === compareA) compareB = allPlayers.find((x) => x.name !== compareA)?.name || allPlayers[0]?.name;
      const pA = allPlayers.find((x) => x.name === compareA) || allPlayers[0];
      const pB = allPlayers.find((x) => x.name === compareB) || allPlayers[0];
      const h2h = computeHeadToHead(pA.name, pB.name, seriesList);
      const badgesA = computePlayerBadges(pA, allPlayers, seriesList);
      const badgesB = computePlayerBadges(pB, allPlayers, seriesList);

      // 5. Auto-generated Featured Matchups
      const featuredMatchups = [];
      const seenPairs = new Set();
      const addFeatured = (tag, a, b) => {
        if (!a || !b || a === b) return;
        const key = [a, b].sort().join('||');
        if (seenPairs.has(key)) return;
        seenPairs.add(key);
        featuredMatchups.push({ tag, a, b });
      };
      if (allPlayers.length >= 2) {
        addFeatured('#1 vs #2 Points', allPlayers[0].name, allPlayers[1].name);
        const byGoals = [...allPlayers].sort((a, b) => b.goals - a.goals || b.modPlusMinus - a.modPlusMinus);
        const byBlocks = [...allPlayers].sort((a, b) => b.totalBlocks - a.totalBlocks || b.modPlusMinus - a.modPlusMinus);
        const topGoal = byGoals[0];
        const topBlk = byBlocks.find((x) => x.name !== topGoal?.name) || byBlocks[0];
        if (topGoal && topBlk) addFeatured('Top Scorer vs Top Blocker', topGoal.name, topBlk.name);

        // Most Frequent Rivals (most series on opposite teams)
        const oppCounts = new Map();
        for (const s of seriesList) {
          const rows = getSeriesPlayerRows(s).filter((r) => !isExcludedPlayer(r.name));
          for (let i = 0; i < rows.length; i++) {
            for (let j = i + 1; j < rows.length; j++) {
              if (rows[i].team === rows[j].team) continue;
              const pair = [rows[i].name, rows[j].name].sort();
              const k = `${pair[0]}||${pair[1]}`;
              oppCounts.set(k, (oppCounts.get(k) || 0) + 1);
            }
          }
        }
        let bestRival = null, bestRivalN = 0;
        for (const [k, n] of oppCounts.entries()) {
          if (n > bestRivalN) { bestRivalN = n; bestRival = k; }
        }
        if (bestRival && bestRivalN >= 2) {
          const [r1, r2] = bestRival.split('||');
          addFeatured(`Most Frequent Rivals (${bestRivalN}×)`, r1, r2);
        }

        const commish = allPlayers.find((x) => isCommissioner(x.name));
        const topOther = allPlayers.find((x) => !isCommissioner(x.name));
        if (commish && topOther) addFeatured('Commish vs #1', commish.name, topOther.name);
      }

      // 2. Stat Bars (Per Day vs Season Totals) + Category Tally
      const isPerDay = compareStatMode === 'PER_DAY';
      const divA = Math.max(1, pA.seriesPlayed || 1);
      const divB = Math.max(1, pB.seriesPlayed || 1);
      const compareMetrics = [
        {
          label: isPerDay ? 'Points / Day' : 'Total Points',
          a: isPerDay ? pA.modPlusMinus / divA : pA.modPlusMinus,
          b: isPerDay ? pB.modPlusMinus / divB : pB.modPlusMinus,
          fmt: (v) => (isPerDay ? (v >= 0 ? `+${v.toFixed(1)}` : v.toFixed(1)) : fmtPts(v))
        },
        {
          label: isPerDay ? 'Goals / Day' : 'Total Goals',
          a: isPerDay ? pA.goals / divA : pA.goals,
          b: isPerDay ? pB.goals / divB : pB.goals,
          fmt: (v) => (isPerDay ? v.toFixed(1) : `${v}`)
        },
        {
          label: isPerDay ? 'Assists / Day' : 'Total Assists',
          a: isPerDay ? pA.assist / divA : pA.assist,
          b: isPerDay ? pB.assist / divB : pB.assist,
          fmt: (v) => (isPerDay ? v.toFixed(1) : `${v}`)
        },
        {
          label: isPerDay ? 'Blocks / Day' : 'Total Blocks',
          a: isPerDay ? pA.totalBlocks / divA : pA.totalBlocks,
          b: isPerDay ? pB.totalBlocks / divB : pB.totalBlocks,
          fmt: (v) => (isPerDay ? v.toFixed(1) : `${v}`)
        },
        {
          label: isPerDay ? 'TO / Day' : 'Total TO',
          sub: 'lower wins',
          lowerWins: true,
          a: isPerDay ? pA.totalTO / divA : pA.totalTO,
          b: isPerDay ? pB.totalTO / divB : pB.totalTO,
          fmt: (v) => (isPerDay ? v.toFixed(1) : `${v}`)
        },
        {
          label: 'Shooting %',
          a: Math.max(0, pA.shotNum),
          b: Math.max(0, pB.shotNum),
          fmt: (v) => `${v}%`
        },
        {
          label: 'Series Win %',
          a: Math.max(0, pA.seriesWinPct),
          b: Math.max(0, pB.seriesWinPct),
          fmt: (v) => `${v}%`
        },
        {
          label: 'Game Win %',
          a: Math.max(0, pA.gameWinPct),
          b: Math.max(0, pB.gameWinPct),
          fmt: (v) => `${v}%`
        }
      ];

      let winsA = 0, winsB = 0;
      const metricRows = compareMetrics.map((m) => {
        const diff = Number(m.a.toFixed(2)) - Number(m.b.toFixed(2));
        let winner = 'tie';
        if (diff !== 0) {
          if (m.lowerWins) winner = diff < 0 ? 'a' : 'b';
          else winner = diff > 0 ? 'a' : 'b';
        }
        if (winner === 'a') winsA += 1;
        else if (winner === 'b') winsB += 1;
        const maxVal = Math.max(1, Math.abs(m.a), Math.abs(m.b));
        const wA = Math.max(5, Math.min(100, (Math.max(0, m.a) / maxVal) * 100));
        const wB = Math.max(5, Math.min(100, (Math.max(0, m.b) / maxVal) * 100));
        return { ...m, winner, wA, wB };
      });

      const tallyHtml = winsA > winsB
        ? `<span class="c-cyan">${esc(pA.name)}</span> leads <strong>${winsA}–${winsB}</strong>`
        : winsB > winsA
          ? `<span class="c-amber">${esc(pB.name)}</span> leads <strong>${winsB}–${winsA}</strong>`
          : `All square <strong>${winsA}–${winsB}</strong>`;

      // 3. Rivalry Tug-of-War & Direct Scoring Connections
      const sameGamePct = h2h.sameGP > 0 ? Math.round((h2h.sameW / h2h.sameGP) * 100) : 0;
      const sameSeriesPct = h2h.sameNights > 0 ? Math.round((h2h.sameSeriesW / h2h.sameNights) * 100) : 0;
      const oppTotalG = h2h.aOppW + h2h.bOppW;
      const aOppGamePct = oppTotalG > 0 ? Math.round((h2h.aOppW / oppTotalG) * 100) : 50;
      const oppDecidedSeries = h2h.aOppSeriesW + h2h.bOppSeriesW;
      const aOppSeriesPct = oppDecidedSeries > 0 ? Math.round((h2h.aOppSeriesW / oppDecidedSeries) * 100) : 50;

      const connections = computeScoringConnections(seriesList);
      const aToB = connections.thrownFor(pA.name).find((x) => x.name === pB.name);
      const bToA = connections.thrownFor(pB.name).find((x) => x.name === pA.name);
      const totalConn = (aToB?.count || 0) + (bToA?.count || 0);

      // 4. Matchup Receipts (up to 8 most recent shared Sundays)
      const recentShared = [...h2h.sharedSeries].reverse().slice(0, 8);

      const renderHeroCard = (pl, badges, side) => {
        const isA = side === 'a';
        const selectId = isA ? 'cmp-a' : 'cmp-b';
        const serRec = `${pl.seriesWins}W–${pl.seriesLosses}L${pl.seriesTies ? `–${pl.seriesTies}T` : ''}`;
        const gameRec = `${pl.gameWins}W–${Math.max(0, pl.gamesPlayed - pl.gameWins)}L`;
        return `
          <div class="compare-card ${isA ? 'is-a' : 'is-b'}">
            <select id="${selectId}" class="select-input compare-card-select">
              ${alphaPlayers.map((x) => `<option value="${esc(x.name)}" ${x.name === pl.name ? 'selected' : ''}>${esc(x.name)} (${x.gamesPlayed} GP)</option>`).join('')}
            </select>
            <div class="compare-card-id">
              <button type="button" class="compare-player-btn" onclick="_sgwcOpenPlayer('${esc(pl.name)}')" title="Open ${esc(pl.name)}'s profile">
                ${avatarHtml(pl.name, 'avatar-lg', isCommissioner(pl.name) ? 'avatar-commish' : '')}
                <div class="compare-player-meta">
                  <div class="compare-player-name">${isCommissioner(pl.name) ? '👑 ' : ''}${esc(pl.name)}</div>
                  <div class="compare-player-sub">
                    <span>${pl.seriesPlayed} series · ${pl.gamesPlayed} GP</span>
                    ${pl.streak ? `<span class="streak-pill ${pl.streak.type === 'hot' ? 'streak-hot' : 'streak-cold'}" title="${esc(pl.streak.detail)}">${esc(pl.streak.short)}</span>` : ''}
                  </div>
                </div>
              </button>
            </div>
            <div class="compare-kpi-row">
              <div class="compare-kpi">
                <span class="compare-kpi-lbl">Series</span>
                <span class="compare-kpi-val">${serRec}</span>
              </div>
              <div class="compare-kpi">
                <span class="compare-kpi-lbl">Games</span>
                <span class="compare-kpi-val">${gameRec}</span>
              </div>
              <div class="compare-kpi">
                <span class="compare-kpi-lbl">MVPs</span>
                <span class="compare-kpi-val ${pl.nightMvps > 0 ? 'c-amber' : ''}">${pl.nightMvps}×</span>
              </div>
              <div class="compare-kpi">
                <span class="compare-kpi-lbl">Medals</span>
                <span class="compare-kpi-val ${badges.length > 0 ? 'c-cyan' : ''}">${badges.length}</span>
              </div>
            </div>
          </div>
        `;
      };

      container.innerHTML = `
        ${subToggleHtml}
        <section class="panel compare-panel">
          <div class="toolbar" style="margin-bottom:12px;">
            <div>
              <div class="eyebrow c-cyan">Head-to-Head Tale of the Tape</div>
              <div style="font-size:15.5px; color:var(--text-secondary); margin-top:2px;">Side-by-side stats, rivalry splits, teammate chemistry, and shared Sundays</div>
            </div>
            <button type="button" class="btn" id="btn-share-compare">Share Matchup 🔗</button>
          </div>

          ${featuredMatchups.length ? `
            <div class="featured-matchups">
              <span class="eyebrow featured-lbl">Featured:</span>
              ${featuredMatchups.map((fm) => {
                const isActive = (fm.a === pA.name && fm.b === pB.name) || (fm.a === pB.name && fm.b === pA.name);
                return `<button type="button" class="feat-chip ${isActive ? 'active' : ''}" data-feat-a="${esc(fm.a)}" data-feat-b="${esc(fm.b)}"><span class="feat-tag">${esc(fm.tag)}</span><span class="feat-names">${esc(fm.a.split(' ')[0])} vs ${esc(fm.b.split(' ')[0])}</span></button>`;
              }).join('')}
            </div>
          ` : ''}

          <div class="compare-hero-grid">
            ${renderHeroCard(pA, badgesA, 'a')}
            <div class="compare-vs-col">
              <div class="compare-vs-badge">VS</div>
              <button type="button" class="btn compare-swap-btn" id="btn-swap-compare" title="Swap left and right players">⇄ Swap</button>
            </div>
            ${renderHeroCard(pB, badgesB, 'b')}
          </div>

          <div class="compare-bars-head">
            <div class="compare-tally">${tallyHtml} <span class="compare-tally-sub">(${metricRows.length} categories)</span></div>
            <div class="seg-bar">
              <button type="button" class="seg-btn ${isPerDay ? 'active' : ''}" data-cmp-mode="PER_DAY">Per Day</button>
              <button type="button" class="seg-btn ${!isPerDay ? 'active' : ''}" data-cmp-mode="TOTALS">Season Totals</button>
            </div>
          </div>

          <div class="compare-bars">
            ${metricRows.map((m) => `
              <div class="cbar-row">
                <div class="cbar-val left ${m.winner === 'a' ? 'is-win' : m.winner === 'b' ? 'is-lose' : ''}">${m.fmt(m.a)}</div>
                <div class="cbar-track left"><div class="cbar-fill-a ${m.winner === 'a' ? 'is-win' : m.winner === 'b' ? 'is-lose' : ''}" style="width:${m.wA.toFixed(0)}%;"></div></div>
                <div class="cbar-label">
                  <span>${m.label}</span>
                  ${m.sub ? `<span class="cbar-sub">${m.sub}</span>` : ''}
                </div>
                <div class="cbar-track"><div class="cbar-fill-b ${m.winner === 'b' ? 'is-win' : m.winner === 'a' ? 'is-lose' : ''}" style="width:${m.wB.toFixed(0)}%;"></div></div>
                <div class="cbar-val right ${m.winner === 'b' ? 'is-win' : m.winner === 'a' ? 'is-lose' : ''}">${m.fmt(m.b)}</div>
              </div>
            `).join('')}
          </div>

          <div class="h2h-strip">
            <div class="h2h-box">
              <div class="h2h-box-head">
                <span class="eyebrow">Head-to-Head (Opponents)</span>
                ${h2h.oppNights > 0 ? `<span class="h2h-pill">${h2h.oppNights} series</span>` : ''}
              </div>
              ${h2h.oppNights > 0 ? `
                <div class="tug-block">
                  <div class="tug-labels">
                    <span class="c-cyan">${esc(pA.name)} <strong>${h2h.aOppW}</strong></span>
                    <span class="tug-mid">Games (${aOppGamePct}%–${100 - aOppGamePct}%)</span>
                    <span class="c-amber"><strong>${h2h.bOppW}</strong> ${esc(pB.name)}</span>
                  </div>
                  <div class="tug-bar">
                    <div class="tug-fill-a" style="width:${aOppGamePct}%;"></div>
                    <div class="tug-fill-b" style="width:${100 - aOppGamePct}%;"></div>
                  </div>
                </div>
                <div class="tug-block">
                  <div class="tug-labels">
                    <span class="c-cyan">${esc(pA.name)} <strong>${h2h.aOppSeriesW}</strong></span>
                    <span class="tug-mid">Series${h2h.oppSeriesT ? ` (${h2h.oppSeriesT}T)` : ''}</span>
                    <span class="c-amber"><strong>${h2h.bOppSeriesW}</strong> ${esc(pB.name)}</span>
                  </div>
                  <div class="tug-bar">
                    <div class="tug-fill-a" style="width:${aOppSeriesPct}%;"></div>
                    <div class="tug-fill-b" style="width:${100 - aOppSeriesPct}%;"></div>
                  </div>
                </div>
              ` : '<div class="h2h-stat-sub">Have not faced off on opposite teams yet</div>'}
            </div>

            <div class="h2h-box">
              <div class="h2h-box-head">
                <span class="eyebrow">As Teammates & Chemistry</span>
                ${h2h.sameNights > 0 ? `<span class="h2h-pill">${h2h.sameNights} series</span>` : ''}
              </div>
              ${h2h.sameNights > 0 ? `
                <div class="tug-block">
                  <div class="tug-labels">
                    <span class="c-green"><strong>${sameGamePct}%</strong> Game Win Rate</span>
                    <span class="tug-mid">${h2h.sameW}W–${h2h.sameGP - h2h.sameW}L (${h2h.sameGP} GP)</span>
                  </div>
                  <div class="tug-bar single">
                    <div class="tug-fill-win" style="width:${sameGamePct}%;"></div>
                  </div>
                </div>
                <div class="tug-block">
                  <div class="tug-labels">
                    <span class="c-cyan"><strong>${sameSeriesPct}%</strong> Series Win Rate</span>
                    <span class="tug-mid">${h2h.sameSeriesW}W–${h2h.sameSeriesL}L${h2h.sameSeriesT ? `–${h2h.sameSeriesT}T` : ''}</span>
                  </div>
                  <div class="tug-bar single">
                    <div class="tug-fill-a" style="width:${sameSeriesPct}%;"></div>
                  </div>
                </div>
              ` : '<div class="h2h-stat-sub">Have not played on the same team yet</div>'}
              ${totalConn > 0 ? `
                <div class="conn-mini">
                  <span class="eyebrow" style="font-size:11px;">Direct Scoring Connections</span>
                  <div class="conn-mini-vals">
                    <span><strong class="c-cyan">${esc(pA.name.split(' ')[0])} → ${esc(pB.name.split(' ')[0])}:</strong> ${aToB?.count || 0}G</span>
                    <span class="c-muted">·</span>
                    <span><strong class="c-amber">${esc(pB.name.split(' ')[0])} → ${esc(pA.name.split(' ')[0])}:</strong> ${bToA?.count || 0}G</span>
                  </div>
                </div>
              ` : ''}
            </div>
          </div>

          ${recentShared.length ? `
            <div class="receipts-section">
              <div class="receipts-head">
                <span class="eyebrow c-cyan">Matchup Receipts</span>
                <span class="receipts-sub">Most recent ${recentShared.length} shared ${recentShared.length === 1 ? 'Sunday' : 'Sundays'} · click any week to open its recap</span>
              </div>
              <div class="receipt-list">
                ${recentShared.map((item) => {
                  const aBetter = item.rA.modPlusMinus > item.rB.modPlusMinus;
                  const bBetter = item.rB.modPlusMinus > item.rA.modPlusMinus;
                  return `
                    <button type="button" class="receipt-row" onclick="_sgwcOpenWeek('${esc(item.series.id)}')">
                      <div class="receipt-meta">
                        <span class="receipt-date">${esc(item.series.shortLabel || item.series.date)}</span>
                        <span class="receipt-tag ${item.sameTeam ? 'is-mate' : 'is-opp'}">${item.sameTeam ? 'Teammates' : 'Opponents'}</span>
                        <span class="receipt-score">${esc(item.teamAName)} ${item.winsA}–${item.winsB} ${esc(item.teamBName)}</span>
                      </div>
                      <div class="receipt-lines">
                        <div class="receipt-player ${aBetter ? 'is-win' : ''}">
                          <span class="receipt-pname c-cyan">${esc(pA.name.split(' ')[0])}</span>
                          <span class="receipt-pts mono">${fmtPts(item.rA.modPlusMinus)}</span>
                          <span class="receipt-gab">${item.rA.goals}G · ${item.rA.assist}A · ${item.rA.totalBlocks}B</span>
                        </div>
                        <div class="receipt-player ${bBetter ? 'is-win' : ''}">
                          <span class="receipt-pname c-amber">${esc(pB.name.split(' ')[0])}</span>
                          <span class="receipt-pts mono">${fmtPts(item.rB.modPlusMinus)}</span>
                          <span class="receipt-gab">${item.rB.goals}G · ${item.rB.assist}A · ${item.rB.totalBlocks}B</span>
                        </div>
                      </div>
                    </button>
                  `;
                }).join('')}
              </div>
            </div>
          ` : ''}
        </section>
      `;

      container.querySelectorAll('[data-psub]').forEach((b) => b.addEventListener('click', () => { playerSubTab = b.dataset.psub; render(); }));
      container.querySelectorAll('[data-feat-a]').forEach((b) => b.addEventListener('click', () => {
        compareA = b.dataset.featA;
        compareB = b.dataset.featB;
        render();
      }));
      container.querySelectorAll('[data-cmp-mode]').forEach((b) => b.addEventListener('click', () => {
        compareStatMode = b.dataset.cmpMode;
        render();
      }));
      document.getElementById('btn-swap-compare')?.addEventListener('click', () => {
        const tmp = compareA;
        compareA = compareB;
        compareB = tmp;
        render();
      });
      document.getElementById('cmp-a')?.addEventListener('change', (e) => { compareA = e.target.value; render(); });
      document.getElementById('cmp-b')?.addEventListener('change', (e) => { compareB = e.target.value; render(); });
      document.getElementById('btn-share-compare')?.addEventListener('click', (e) => copyShareLink(e.currentTarget));
      return;
    }
    let p = allPlayers.find((x) => x.name === selectedPlayer)
      || allPlayers.find((x) => x.name === 'Jeff Bell')
      || allPlayers[0];
    selectedPlayer = p.name;

    const badges = computePlayerBadges(p, allPlayers, seriesList);
    const mates = computeTeammateChemistry(p.name, seriesList);
    const bestMates = [...mates].filter((m) => m.nights >= 3).sort((a, b) => b.winPct - a.winPct || b.nights - a.nights).slice(0, 4);
    const frequentMates = [...mates].sort((a, b) => b.nights - a.nights).slice(0, 4);

    // Career / Season Single-Day Highs
    const bestMod = [...p.history].sort((a, b) => b.row.modPlusMinus - a.row.modPlusMinus)[0];
    const bestG = [...p.history].sort((a, b) => b.row.goals - a.row.goals)[0];
    const bestA = [...p.history].sort((a, b) => b.row.assist - a.row.assist)[0];
    const bestB = [...p.history].sort((a, b) => b.row.totalBlocks - a.row.totalBlocks)[0];

    // Collect any Goalty Studio plotted events & rare highlights for this player
    const playerEvents = [];
    const playerPairs = [];
    const playerHighlightMap = new Map();
    let totalPlayerHighlights = 0;
    for (const s of seriesList) {
      if (s.events?.length) {
        for (const ev of s.events) {
          if (ev.playerName === p.name) playerEvents.push(ev);
        }
        for (const pr of getScorePairs(s.events)) {
          if (pr.assistEv.playerName === p.name || pr.goalEv.playerName === p.name) playerPairs.push(pr);
        }
      }
      if (Array.isArray(s.highlights) && s.highlights.length) {
        for (const h of s.highlights) {
          if (h.playerName !== p.name) continue;
          let lbl = String(h.label || h.tag || '').trim();
          if (!lbl) continue;
          if (lbl.toLowerCase() === 'hit post' || lbl.toLowerCase() === 'hitpost') lbl = 'Doink';
          const key = lbl.toLowerCase();
          if (!playerHighlightMap.has(key)) playerHighlightMap.set(key, { label: lbl, count: 0, occurrences: [] });
          const entry = playerHighlightMap.get(key);
          entry.count += 1;
          entry.occurrences.push(`${s.label}${h.game ? ` (G${h.game})` : ''}`);
          totalPlayerHighlights += 1;
        }
      }
    }
    const playerHighlights = Array.from(playerHighlightMap.values())
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));

    // Sortable Player Weekly Game Log
    const sortedHistory = [...p.history];
    const logDir = playerLogSortDir === 'asc' ? 1 : -1;
    sortedHistory.sort((a, b) => {
      if (playerLogSortCol === 'date') {
        const cmp = String(a.series.date || '').localeCompare(String(b.series.date || '')) || String(a.series.id).localeCompare(String(b.series.id));
        return cmp * logDir;
      }
      if (playerLogSortCol === 'team') {
        return String(a.row.team || '').localeCompare(String(b.row.team || '')) * logDir;
      }
      const va = a.row[playerLogSortCol] ?? -999;
      const vb = b.row[playerLogSortCol] ?? -999;
      return (va - vb) * logDir;
    });

    const logTh = (key, label, alignLeft = false, divider = false) => {
      const isS = playerLogSortCol === key;
      const cls = [alignLeft ? 'left' : '', divider ? 'sticky-col col-divider' : '', 'sortable', isS ? 'sorted' : ''].filter(Boolean).join(' ');
      return `<th class="${cls}" data-log-sort="${key}">${label}<span class="sort-arrow">${isS ? (playerLogSortDir === 'asc' ? '▲' : '▼') : ''}</span></th>`;
    };

    const connections = computeScoringConnections(seriesList);
    const favTargets = connections.thrownFor(p.name);
    const favFeeders = connections.receivedFor(p.name);
    const totalThrownPairs = favTargets.reduce((s, x) => s + x.count, 0);
    const totalRecvPairs = favFeeders.reduce((s, x) => s + x.count, 0);
    const maxTargetCount = favTargets[0]?.count || 1;
    const maxFeederCount = favFeeders[0]?.count || 1;

    const activeTrendMeta = FORM_TREND_META[formTrendStat] || FORM_TREND_META.modPlusMinus;

    container.innerHTML = `
      ${subToggleHtml}
      <div class="panel" style="padding:14px 18px;">
        <div class="toolbar" style="margin-bottom:0;">
          <div class="toolbar-group">
            <span class="eyebrow">Player Profile</span>
            <select id="player-select" class="select-input">
              ${[...allPlayers].sort((a, b) => a.name.localeCompare(b.name)).map((x) => `<option value="${esc(x.name)}" ${x.name === p.name ? 'selected' : ''}>${isCommissioner(x.name) ? '👑 ' : ''}${esc(x.name)} (${x.gamesPlayed} GP · ${fmtPts(x.modPlusMinus)} Pts)</option>`).join('')}
            </select>
          </div>
          <span class="eyebrow">${allPlayers.length} players in ${activeSeason === 'ALL' ? 'all-time' : seasonDisplayName(activeSeason)}</span>
        </div>
        <div class="player-directory">
          ${allPlayers.slice(0, 18).map((x) => `<button type="button" class="dir-chip ${x.name === p.name ? 'active' : ''}" onclick="_sgwcOpenPlayer('${esc(x.name)}')">${isCommissioner(x.name) ? '👑 ' : ''}${esc(x.name)}</button>`).join('')}
        </div>
      </div>

      <section class="panel ${isCommissioner(p.name) ? 'panel-commish' : ''}">
        <div class="profile-hero">
          <div class="profile-id">
            ${avatarHtml(p.name, `avatar-lg ${isCommissioner(p.name) ? 'avatar-commish' : ''}`)}
            <div>
              <div class="eyebrow ${isCommissioner(p.name) ? 'c-gold' : 'c-cyan'}">
                ${isCommissioner(p.name) ? '👑 League Commissioner &amp; Founder' : `${seasonDisplayName(activeSeason)} Profile`}
              </div>
              <div class="profile-name-row">
                <h2 class="profile-name">${esc(p.name)}</h2>
                ${isCommissioner(p.name) ? '<span class="commish-pill">COMMISSIONER</span>' : ''}
              </div>
              <div class="profile-badges">
                <span class="badge-chip">${p.seriesPlayed} Series (${p.seriesWins}W–${p.seriesPlayed - p.seriesWins}L)</span>
                <span class="badge-chip">${p.gamesPlayed} GP (${p.gameWins}W–${p.gamesPlayed - p.gameWins}L)</span>
                ${p.nightMvps > 0 ? `<span class="badge-chip b-gold">★ ${p.nightMvps} Series ${p.nightMvps === 1 ? 'MVP' : 'MVPs'}</span>` : ''}
                ${p.streak ? `<span class="streak-pill ${p.streak.type === 'hot' ? 'streak-hot' : 'streak-cold'}" style="padding:4px 12px; font-size:15.5px;" title="${esc(p.streak.detail)}">${esc(p.streak.label)}</span>` : ''}
              </div>
            </div>
          </div>
          <div class="toolbar-group">
            <button type="button" class="btn" id="btn-share-player">Share Profile 🔗</button>
            <button type="button" class="btn" id="btn-compare-this">Compare ${esc(p.name)} →</button>
          </div>
        </div>

        <div class="kpi-grid-6" style="margin-top:18px;">
          <div class="kpi-card">
            <span class="eyebrow">Points</span>
            <span class="kpi-val ${signedTxtClass(p.modPlusMinus)}">${fmtPts(p.modPlusMinus)}</span>
            <span class="kpi-sub">${fmtPts(p.modPlusMinus / Math.max(1, p.seriesPlayed))} / day</span>
          </div>
          <div class="kpi-card">
            <span class="eyebrow">Series MVPs</span>
            <span class="kpi-val c-gold">${p.nightMvps}</span>
            <span class="kpi-sub">of ${p.seriesPlayed} series played</span>
          </div>
          <div class="kpi-card">
            <span class="eyebrow">Game Win %</span>
            <span class="kpi-val c-cyan">${p.gameWinPct >= 0 ? p.gameWinPct + '%' : '–'}</span>
            <span class="kpi-sub">${p.gameWins}W–${p.gamesPlayed - p.gameWins}L (${p.gamesPlayed} GP)</span>
          </div>
          <div class="kpi-card">
            <span class="eyebrow">Series Win %</span>
            <span class="kpi-val c-green">${p.seriesWinPct >= 0 ? p.seriesWinPct + '%' : '–'}</span>
            <span class="kpi-sub">${p.seriesWins}W–${p.seriesLosses}L${p.seriesTies ? `–${p.seriesTies}T` : ''} (${p.seriesPlayed} Ser)</span>
          </div>
          <div class="kpi-card">
            <span class="eyebrow">Goals</span>
            <span class="kpi-val">${p.goals}</span>
            <span class="kpi-sub">${fmtDec(p.goals / Math.max(1, p.seriesPlayed))} / day</span>
          </div>
          <div class="kpi-card">
            <span class="eyebrow">Assists</span>
            <span class="kpi-val c-sky">${p.assist}</span>
            <span class="kpi-sub">${fmtDec(p.assist / Math.max(1, p.seriesPlayed))} / day</span>
          </div>
          <div class="kpi-card">
            <span class="eyebrow">Blocks</span>
            <span class="kpi-val c-amber">${p.totalBlocks}</span>
            <span class="kpi-sub">${p.block} Field · ${p.blockGS} GS</span>
          </div>
          <div class="kpi-card">
            <span class="eyebrow">Shooting %</span>
            <span class="kpi-val">${p.shotPct}</span>
            <span class="kpi-sub">${p.assist} A / ${p.assist + p.taGS} att</span>
          </div>
        </div>

        ${badges.length ? `
          <div class="medals-section">
            <div class="eyebrow c-gold">Medals &amp; Season Awards (${badges.length})</div>
            <div class="medals-grid">
              ${badges.map((b) => `
                <div class="medal-card ${b.cls}">
                  <div class="medal-emblem" aria-hidden="true">${b.icon}</div>
                  <div class="medal-body">
                    <div class="medal-title ${b.tone}">${esc(b.label)}</div>
                    <div class="medal-desc">${esc(b.desc)}</div>
                  </div>
                </div>
              `).join('')}
            </div>
          </div>
        ` : ''}

        ${playerHighlights.length ? `
          <div class="moments-shelf">
            <div class="eyebrow c-amber">✨ Highlight Reel (${totalPlayerHighlights})</div>
            <div class="moments-grid">
              ${playerHighlights.map((h) => `
                <span class="moment-chip" title="${esc(h.occurrences.join(', '))}">
                  <span class="moment-count">${h.count}&times;</span>
                  <span class="moment-tag">${esc(h.label)}</span>
                </span>
              `).join('')}
            </div>
          </div>
        ` : ''}
      </section>

      ${(() => {
        const pPerNight = playerStatMode === 'PER_NIGHT';
        const pMore = playerStatMode === 'MORE';
        const pDiv = pPerNight ? Math.max(1, p.seriesPlayed) : 1;
        const pVal = (n) => (pPerNight ? (n / pDiv).toFixed(1) : n);
        const pToPM = pPerNight ? p.toPlusMinus / pDiv : p.toPlusMinus;
        const pModPM = pPerNight ? p.modPlusMinus / pDiv : p.modPlusMinus;
        const pGp = p.gamesPlayed || 0;
        const pPerG = (n) => (pGp > 0 ? (n / pGp).toFixed(2) : '–');
        const pHas2Pt = seriesList.some((s) => s.has2Pt);
        return `
          <section class="panel">
            <div class="toolbar">
              <div>
                <div class="eyebrow">${activeSeason === 'ALL' ? 'Career' : seasonDisplayName(activeSeason)} Stat Summary</div>
                <div style="font-size:15.5px; color:var(--text-secondary);">${esc(p.name)} · ${p.seriesPlayed} ${p.seriesPlayed === 1 ? 'series' : 'series'} · ${p.gamesPlayed} GP</div>
              </div>
              <div class="seg-bar">
                <button type="button" class="seg-btn ${playerStatMode === 'TOTALS' ? 'active' : ''}" data-player-stat-mode="TOTALS">Season Totals</button>
                <button type="button" class="seg-btn ${pPerNight ? 'active' : ''}" data-player-stat-mode="PER_NIGHT">Per Day Avg</button>
                <button type="button" class="seg-btn ${pMore ? 'active' : ''}" data-player-stat-mode="MORE">More Stats</button>
              </div>
            </div>
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  ${pMore ? `
                    <tr>
                      <th>GP</th>
                      <th>Record</th>
                      <th>Game Win %</th>
                      <th>Goals</th>
                      <th>Assists</th>
                      <th>Blocks</th>
                      <th>Turnovers</th>
                      <th>Goals/Game</th>
                      <th>Assists/Game</th>
                      <th>G+A/Game</th>
                      <th>TO/Game</th>
                      <th>Blocks/Game</th>
                      <th>Blocks (reg)</th>
                      <th>Blocks on GS</th>
                      <th>Drops</th>
                      <th>Throw Away</th>
                      <th>TA on GS</th>
                      <th>Turnover "+/-"</th>
                      <th class="col-highlight">Points</th>
                      <th>Shooting Percentage</th>
                    </tr>
                  ` : `
                    <tr>
                      <th>GP</th>
                      ${!pPerNight ? '<th>Game Win %</th>' : ''}
                      ${!pPerNight ? '<th class="col-highlight">Series Win %</th>' : ''}
                      ${pHas2Pt ? `<th>${pPerNight ? 'PTS/D' : 'PTS'}</th>` : ''}
                      <th>${pPerNight ? 'Goals/D' : 'Goals'}</th>
                      <th>${pPerNight ? 'Assists/D' : 'Assists'}</th>
                      <th>${pPerNight ? 'Blocks/D' : 'Blocks'}</th>
                      <th>${pPerNight ? 'TO/D' : 'TO'}</th>
                      <th>${pPerNight ? 'TO±/D' : 'TO +/-'}</th>
                      <th class="${pPerNight ? 'col-highlight' : ''}">${pPerNight ? 'Pts/D' : 'Pts'}</th>
                      <th>Shooting %</th>
                    </tr>
                  `}
                </thead>
                <tbody>
                  ${pMore ? `
                    <tr>
                      <td class="mono">${p.gamesPlayed}</td>
                      <td class="mono">${p.gameWins}–${Math.max(0, p.gamesPlayed - p.gameWins)}</td>
                      <td class="mono">${p.gameWinPct >= 0 ? p.gameWinPct + '%' : '–'}</td>
                      <td class="mono">${p.goals}</td>
                      <td class="mono">${p.assist}</td>
                      <td class="mono" title="Field: ${p.block}, GS: ${p.blockGS}">${p.totalBlocks}</td>
                      <td class="mono" title="Drop: ${p.drop}, TA: ${p.throwaway}, TA-GS: ${p.taGS}, Stall: ${p.stall}">${p.totalTO}</td>
                      <td class="mono">${pPerG(p.goals)}</td>
                      <td class="mono">${pPerG(p.assist)}</td>
                      <td class="mono">${pPerG(p.goals + p.assist)}</td>
                      <td class="mono">${pPerG(p.totalTO)}</td>
                      <td class="mono">${pPerG(p.totalBlocks)}</td>
                      <td class="mono">${p.block}</td>
                      <td class="mono">${p.blockGS}</td>
                      <td class="mono">${p.drop}</td>
                      <td class="mono">${p.throwaway}</td>
                      <td class="mono">${p.taGS}</td>
                      <td class="mono ${signedTxtClass(p.toPlusMinus)}" style="font-weight:700;">${fmtSigned(p.toPlusMinus)}</td>
                      <td class="col-highlight"><span class="${pmClass(p.modPlusMinus)}">${fmtPts(p.modPlusMinus)}</span></td>
                      <td class="mono">${p.shotNum >= 0 ? p.shotPct : '<span class="c-muted">–</span>'}</td>
                    </tr>
                  ` : `
                    <tr>
                      <td class="mono">${p.gamesPlayed}</td>
                      ${!pPerNight ? `<td class="mono" title="${p.gameWins}W / ${p.gamesPlayed}G">${p.gameWinPct >= 0 ? p.gameWinPct + '%' : '–'}</td>` : ''}
                      ${!pPerNight ? `<td class="mono col-highlight" title="${p.seriesWins}W / ${p.seriesPlayed}S" style="font-weight:800;">${p.seriesWinPct >= 0 ? p.seriesWinPct + '%' : '–'}</td>` : ''}
                      ${pHas2Pt ? `<td class="mono" style="font-weight:800;">${pVal(p.pts)}</td>` : ''}
                      <td class="mono">${pVal(p.goals)}</td>
                      <td class="mono">${pVal(p.assist)}</td>
                      <td class="mono" title="Field: ${p.block}, GS: ${p.blockGS}">${pVal(p.totalBlocks)}</td>
                      <td class="mono" title="Drop: ${p.drop}, TA: ${p.throwaway}, TA-GS: ${p.taGS}, Stall: ${p.stall}">${pVal(p.totalTO)}</td>
                      <td class="mono ${signedTxtClass(pToPM)}" style="font-weight:700;">${fmtSigned(pToPM)}</td>
                      <td class="${pPerNight ? 'col-highlight' : ''}"><span class="${pmClass(pModPM)}">${fmtPts(pModPM)}</span></td>
                      <td class="mono">${p.shotNum >= 0 ? p.shotPct : '<span class="c-muted">–</span>'}</td>
                    </tr>
                  `}
                </tbody>
              </table>
            </div>
          </section>
        `;
      })()}

      ${(() => {
        const bio = (DATA.playerBios && DATA.playerBios[p.name])
          || `${p.name} has logged ${p.gamesPlayed} ${p.gamesPlayed === 1 ? 'game' : 'games'} with ${p.goals}G, ${p.assist}A, and ${p.totalBlocks} blocks, and is still building out the Sunday Goalty scouting tape!`;
        return `
          <div class="recap-story">
            <div class="eyebrow c-cyan">Sunday AI Scouting Report</div>
            <p class="recap-story-text">${esc(bio)}</p>
          </div>
        `;
      })()}

      <div class="profile-analytics ${playerEvents.some((e) => e.loc) ? '' : 'analytics-single'}">
        <div style="display:flex; flex-direction:column; gap:16px;">
          <section class="panel">
            <div class="toolbar form-panel-head">
              <div>
                <div class="eyebrow">Season Form Trend</div>
                <div style="font-size:15px; color:var(--text-secondary);">Hover or tap any Sunday · click to jump to recap</div>
              </div>
              <span class="badge-chip b-cyan">${p.history.length} days</span>
            </div>
            <div class="form-stat-pills" role="group" aria-label="Select stat for form trend">
              ${Object.entries(FORM_TREND_META).map(([k, m]) => `
                <button type="button" class="form-stat-pill ${formTrendStat === k ? 'active' : ''}" data-form-stat="${k}">${esc(m.short)}</button>
              `).join('')}
            </div>
            ${buildFormTrendWidget(p, formTrendStat)}
          </section>

          <div class="profile-subgrid">
            <section class="panel">
              <div class="eyebrow">Single-Day Highs</div>
              <div class="highs-grid">
                <div class="high-tile">
                  <span class="eyebrow">Best Points</span>
                  <span class="high-val c-green">${fmtPts(bestMod.row.modPlusMinus)}</span>
                  <span class="high-meta">${esc(bestMod.series.shortLabel)}</span>
                </div>
                <div class="high-tile">
                  <span class="eyebrow">Most Goals</span>
                  <span class="high-val c-cyan">${bestG.row.goals}</span>
                  <span class="high-meta">${esc(bestG.series.shortLabel)}</span>
                </div>
                <div class="high-tile">
                  <span class="eyebrow">Most Assists</span>
                  <span class="high-val c-sky">${bestA.row.assist}</span>
                  <span class="high-meta">${esc(bestA.series.shortLabel)}</span>
                </div>
                <div class="high-tile">
                  <span class="eyebrow">Most Blocks</span>
                  <span class="high-val c-amber">${bestB.row.totalBlocks}</span>
                  <span class="high-meta">${esc(bestB.series.shortLabel)}</span>
                </div>
              </div>
            </section>

            <section class="panel">
              <div class="eyebrow">Best Teammates (Min 3 Days)</div>
              <div class="chem-list">
                ${(bestMates.length ? bestMates : frequentMates).map((m) => `
                  <div class="chem-row">
                    <button type="button" class="player-link-btn" onclick="_sgwcOpenPlayer('${esc(m.name)}')">${esc(m.name)}</button>
                    <span class="mono" style="font-size:16.5px;">
                      <strong class="c-green">${m.winPct}%</strong>
                      <span class="c-muted"> (${m.wins}W–${m.gp - m.wins}L · ${m.nights}d)</span>
                    </span>
                  </div>
                `).join('') || '<div class="c-muted" style="font-size:17.5px; margin-top:8px;">Not enough shared games yet.</div>'}
              </div>
            </section>
          </div>
        </div>

        ${playerEvents.some((e) => e.loc) ? (() => {
          const pProf = computeShotProfile(playerEvents, playerPairs, p.name);
          const effStat = (playerMapStat === 'assists' && pProf.totA === 0 && pProf.totG > 0)
            ? 'goals'
            : ((playerMapStat === 'goals' && pProf.totG === 0 && pProf.totA > 0) ? 'assists' : playerMapStat);
          return `
            <section class="panel player-shot-panel">
              <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:8px;">
                <div>
                  <span class="eyebrow c-cyan">Shot &amp; Assist Profile</span>
                  <div class="mono c-muted" style="font-size:13.5px; margin-top:2px;">${pProf.totA} assists · ${pProf.totG} goals plotted</div>
                </div>
                <button type="button" class="btn" id="btn-zoom-heatmap" style="padding:4px 10px; font-size:13.5px;">Zoom</button>
              </div>
              <div class="player-map-controls">
                <div class="seg-bar">
                  <button type="button" class="seg-btn ${effStat === 'goals' ? 'active' : ''}" data-pm-stat="goals">Goals (${pProf.totG})</button>
                  <button type="button" class="seg-btn ${effStat === 'assists' ? 'active' : ''}" data-pm-stat="assists">Assists (${pProf.totA})</button>
                </div>
                <div class="seg-bar">
                  <button type="button" class="seg-btn ${playerMapLayer === 'zones' ? 'active' : ''}" data-pm-layer="zones">Zones</button>
                  <button type="button" class="seg-btn ${playerMapLayer === 'heat' ? 'active' : ''}" data-pm-layer="heat">Heat</button>
                  <button type="button" class="seg-btn ${playerMapLayer === 'dots' ? 'active' : ''}" data-pm-layer="dots">Dots</button>
                </div>
              </div>
              ${buildFieldSvg(playerEvents, playerPairs, `${p.name}'s ${effStat === 'goals' ? 'Goals' : 'Assists'}`, { layer: playerMapLayer, stat: effStat, zoomable: true })}
              ${renderShotProfileStrip(pProf)}
            </section>
          `;
        })() : ''}
      </div>

      <section class="panel">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap;">
          <div>
            <div class="eyebrow c-cyan">Scoring Connections · Assist ↔ Goal Chemistry</div>
            <div style="font-size:17px; color:var(--text-secondary);">Who ${esc(p.name)} throws goals to most, and who feeds ${esc(p.name)} most</div>
          </div>
          ${connections.totalPairs > 0
            ? `<span class="badge-chip b-cyan">${totalThrownPairs} thrown · ${totalRecvPairs} received</span>`
            : `<span class="badge-chip">2027 Goalty Studio Feature</span>`}
        </div>

        ${connections.totalPairs > 0 ? `
          <div class="conn-grid">
            <div class="conn-col">
              <div class="conn-col-head">
                <span class="eyebrow c-sky">Favorite Targets (Most Goals Thrown To)</span>
                <span class="mono c-muted" style="font-size:15px;">${totalThrownPairs} paired</span>
              </div>
              <div class="conn-list">
                ${favTargets.length ? favTargets.slice(0, 5).map((t) => {
                  const share = totalThrownPairs > 0 ? Math.round((t.count / totalThrownPairs) * 100) : 0;
                  const barW = Math.max(8, Math.round((t.count / maxTargetCount) * 100));
                  return `
                    <div class="conn-item">
                      <div class="conn-item-top">
                        <button type="button" class="player-link-btn" onclick="_sgwcOpenPlayer('${esc(t.name)}')">${esc(t.name)}</button>
                        <span class="mono">
                          <strong class="c-cyan">${t.count} ${t.count === 1 ? 'goal' : 'goals'}</strong>
                          <span class="c-muted"> (${share}%${t.goal2 ? ` · ${t.goal2}×2PT` : ''})</span>
                        </span>
                      </div>
                      <div class="conn-bar-track"><div class="conn-bar-fill conn-fill-throw" style="width:${barW}%;"></div></div>
                    </div>
                  `;
                }).join('') : '<div class="c-muted" style="font-size:16.5px;">No paired assists logged yet.</div>'}
              </div>
            </div>

            <div class="conn-col">
              <div class="conn-col-head">
                <span class="eyebrow c-green">Favorite Feeders (Most Goals Received From)</span>
                <span class="mono c-muted" style="font-size:15px;">${totalRecvPairs} paired</span>
              </div>
              <div class="conn-list">
                ${favFeeders.length ? favFeeders.slice(0, 5).map((f) => {
                  const share = totalRecvPairs > 0 ? Math.round((f.count / totalRecvPairs) * 100) : 0;
                  const barW = Math.max(8, Math.round((f.count / maxFeederCount) * 100));
                  return `
                    <div class="conn-item">
                      <div class="conn-item-top">
                        <button type="button" class="player-link-btn" onclick="_sgwcOpenPlayer('${esc(f.name)}')">${esc(f.name)}</button>
                        <span class="mono">
                          <strong class="c-green">${f.count} ${f.count === 1 ? 'goal' : 'goals'}</strong>
                          <span class="c-muted"> (${share}%${f.goal2 ? ` · ${f.goal2}×2PT` : ''})</span>
                        </span>
                      </div>
                      <div class="conn-bar-track"><div class="conn-bar-fill conn-fill-recv" style="width:${barW}%;"></div></div>
                    </div>
                  `;
                }).join('') : '<div class="c-muted" style="font-size:16.5px;">No paired goals received yet.</div>'}
              </div>
            </div>
          </div>
        ` : `
          <div class="conn-empty">
            <span>2026 Excel totals don't record who assisted each goal. <strong>Favorite Targets</strong> &amp; <strong>Favorite Feeders</strong> unlock automatically as soon as <strong>2027 Goalty Studio</strong> games are tracked!</span>
          </div>
        `}
      </section>

      <section class="panel">
        <div class="eyebrow" style="margin-bottom:12px;">Weekly Game Log (Click headers to sort · Click a date to view full series)</div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                ${logTh('date', 'Date', true, true)}
                ${logTh('team', 'Team', true)}
                ${logTh('gamesPlayed', 'GP')}
                ${logTh('gameWins', 'W')}
                ${logTh('goals', 'G')}
                ${logTh('assist', 'A')}
                ${logTh('totalBlocks', 'BLK')}
                ${logTh('totalTO', 'TO')}
                ${logTh('toPlusMinus', 'TO +/-')}
                ${logTh('modPlusMinus', 'Pts')}
                ${logTh('shotNum', 'Shooting %')}
              </tr>
            </thead>
            <tbody>
              ${sortedHistory.map(({ series, row, isMvp }) => `
                <tr>
                  <td class="left sticky-col col-divider">
                    <button type="button" class="player-link-btn" onclick="_sgwcOpenWeek('${esc(series.id)}')">
                      ${esc(series.label)}
                      ${isMvp ? `<span class="badge-chip b-gold" style="padding:2px 8px; font-size:13.5px;">★ MVP</span>` : ''}
                    </button>
                  </td>
                  <td class="left"><span class="team-dot ${row.team === 'Dark' ? 'dot-dark' : 'dot-light'}" style="display:inline-block; margin-right:7px;"></span>${esc(row.team)}</td>
                  <td class="mono">${row.gamesPlayed}</td>
                  <td class="mono">${row.gameWins}</td>
                  <td class="mono" style="font-weight:800;">${row.goals}</td>
                  <td class="mono">${row.assist}</td>
                  <td class="mono">${row.totalBlocks}</td>
                  <td class="mono">${row.totalTO}</td>
                  <td class="mono ${signedTxtClass(row.toPlusMinus)}">${fmtSigned(row.toPlusMinus)}</td>
                  <td><span class="${pmClass(row.modPlusMinus)}">${fmtPts(row.modPlusMinus)}</span></td>
                  <td class="mono">${row.shotPct}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </section>
    `;

    container.querySelectorAll('[data-psub]').forEach((b) => b.addEventListener('click', () => { playerSubTab = b.dataset.psub; render(); }));
    document.getElementById('player-select').addEventListener('change', (e) => { selectedPlayer = e.target.value; render(); });
    container.querySelectorAll('[data-player-stat-mode]').forEach((b) => {
      b.addEventListener('click', () => {
        playerStatMode = b.dataset.playerStatMode;
        render();
      });
    });
    container.querySelectorAll('[data-form-stat]').forEach((b) => {
      b.addEventListener('click', () => {
        formTrendStat = b.dataset.formStat;
        render();
      });
    });
    const formWrap = container.querySelector('.form-chart-wrap');
    if (formWrap) {
      let formPoints = [];
      try { formPoints = JSON.parse(formWrap.dataset.formMeta || '[]'); } catch { formPoints = []; }
      const statLbl = formWrap.dataset.formStatLabel || 'Points';
      const statKey = formWrap.dataset.formStatKey || 'modPlusMinus';
      const readoutEl = formWrap.querySelector('#form-readout');
      const cols = Array.from(formWrap.querySelectorAll('.form-col'));
      const updateReadout = (idx) => {
        const pt = formPoints[idx];
        if (!pt || !readoutEl) return;
        cols.forEach((c) => c.classList.toggle('is-active', Number(c.dataset.formIdx) === idx));
        const tags = [];
        if (pt.isCareerHigh) tags.push('<span class="form-tag is-pb">🏆 Career High</span>');
        else if (pt.isSeasonBest) tags.push('<span class="form-tag is-sb">🔥 Season Best</span>');
        if (pt.isMvp) tags.push('<span class="form-tag is-mvp">★ Series MVP</span>');
        if (pt.isCleanSheet) tags.push('<span class="form-tag is-clean">✨ Clean Sheet</span>');
        const resCls = pt.wonSeries === 1 ? 'c-green' : (pt.wonSeries === -1 ? 'c-red' : 'c-muted');
        readoutEl.innerHTML = `
          <div class="form-readout-main">
            <div class="form-readout-top">
              <strong class="form-readout-date">${esc(pt.date)}</strong>
              <span class="form-readout-res ${resCls}">${esc(pt.resTxt)}</span>
              ${tags.join('')}
            </div>
            <div class="form-readout-stats">
              <span class="form-readout-val mono">${esc(statLbl)}: <strong>${esc(pt.valFmt)}</strong></span>
              <span class="c-muted">·</span>
              <span class="mono">${esc(pt.line)}</span>
              ${statKey !== 'modPlusMinus' ? `<span class="c-muted">·</span><span class="mono">${esc(pt.ptsFmt)} Pts</span>` : ''}
            </div>
          </div>
          <button type="button" class="btn form-readout-btn" onclick="_sgwcOpenWeek('${esc(pt.weekId)}')">Recap ↗</button>
        `;
      };
      const isTouch = window.matchMedia && window.matchMedia('(hover: none)').matches;
      cols.forEach((col) => {
        const idx = Number(col.dataset.formIdx);
        const weekId = col.dataset.weekId;
        col.addEventListener('mouseenter', () => updateReadout(idx));
        col.addEventListener('focus', () => updateReadout(idx));
        col.addEventListener('click', () => {
          if (isTouch && !col.classList.contains('is-active')) {
            updateReadout(idx);
          } else if (weekId) {
            openWeek(weekId);
          }
        });
      });
    }
    document.getElementById('btn-share-player')?.addEventListener('click', (e) => copyShareLink(e.currentTarget));
    document.getElementById('btn-compare-this').addEventListener('click', () => {
      compareA = p.name;
      if (!compareB || compareB === compareA) {
        compareB = allPlayers.find((x) => x.name !== compareA)?.name || compareA;
      }
      playerSubTab = 'compare';
      activeView = 'player';
      render();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
    const openPlayerFieldZoom = () => {
      const pProf = computeShotProfile(playerEvents, playerPairs, p.name);
      const effStat = (playerMapStat === 'assists' && pProf.totA === 0 && pProf.totG > 0)
        ? 'goals'
        : ((playerMapStat === 'goals' && pProf.totG === 0 && pProf.totA > 0) ? 'assists' : playerMapStat);
      fieldZoomModal = {
        title: `${p.name} · ${effStat === 'goals' ? 'Goal' : 'Assist'} ${playerMapLayer === 'zones' ? 'Hot Zones' : (playerMapLayer === 'heat' ? 'Heatmap' : 'Shot Chart')}`,
        events: playerEvents,
        pairs: playerPairs,
        emptyHint: `${p.name}'s Map`,
        view: effStat === 'goals' ? 'NET' : 'FULL',
        layer: playerMapLayer,
        stat: effStat
      };
      renderFieldModal();
    };
    document.getElementById('btn-zoom-heatmap')?.addEventListener('click', openPlayerFieldZoom);
    container.querySelector('[data-zoom-field="1"]')?.addEventListener('click', openPlayerFieldZoom);
    container.querySelectorAll('[data-pm-stat]').forEach((b) => b.addEventListener('click', () => {
      playerMapStat = b.dataset.pmStat;
      render();
    }));
    container.querySelectorAll('[data-pm-layer]').forEach((b) => b.addEventListener('click', () => {
      playerMapLayer = b.dataset.pmLayer;
      render();
    }));
    container.querySelectorAll('[data-log-sort]').forEach((thEl) => {
      thEl.addEventListener('click', () => {
        const k = thEl.dataset.logSort;
        if (playerLogSortCol === k) playerLogSortDir = playerLogSortDir === 'desc' ? 'asc' : 'desc';
        else { playerLogSortCol = k; playerLogSortDir = k === 'team' ? 'asc' : 'desc'; }
        render();
      });
    });
  }

  /* ---------- VIEW 4: LEAGUE RECORDS & HEAD-TO-HEAD COMPARE ---------- */
  function computeHeadToHead(nameA, nameB, seriesList) {
    let sameNights = 0, sameGP = 0, sameW = 0, sameSeriesW = 0, sameSeriesL = 0, sameSeriesT = 0;
    let oppNights = 0, aOppW = 0, bOppW = 0, aOppSeriesW = 0, bOppSeriesW = 0, oppSeriesT = 0;
    const sharedSeries = [];
    for (const s of seriesList) {
      const rows = getSeriesPlayerRows(s);
      const rA = rows.find((r) => r.name === nameA);
      const rB = rows.find((r) => r.name === nameB);
      if (!rA || !rB) continue;
      const winsA = s.teams?.A?.wins || 0;
      const winsB = s.teams?.B?.wins || 0;
      const teamAName = s.teams?.A?.name || 'Dark';
      const teamBName = s.teams?.B?.name || 'Light';
      const winnerTeam = winsA > winsB ? teamAName : (winsB > winsA ? teamBName : null);
      const sameTeam = rA.team === rB.team;

      sharedSeries.push({ series: s, sameTeam, rA, rB, winnerTeam, winsA, winsB, teamAName, teamBName });

      if (sameTeam) {
        sameNights += 1;
        sameGP += Math.min(rA.gamesPlayed || 0, rB.gamesPlayed || 0);
        sameW += Math.min(rA.gameWins || 0, rB.gameWins || 0);
        if (!winnerTeam) sameSeriesT += 1;
        else if (winnerTeam === rA.team) sameSeriesW += 1;
        else sameSeriesL += 1;
      } else {
        oppNights += 1;
        aOppW += rA.gameWins || 0;
        bOppW += rB.gameWins || 0;
        if (!winnerTeam) oppSeriesT += 1;
        else if (winnerTeam === rA.team) aOppSeriesW += 1;
        else if (winnerTeam === rB.team) bOppSeriesW += 1;
      }
    }
    return {
      sameNights, sameGP, sameW, sameSeriesW, sameSeriesL, sameSeriesT,
      oppNights, aOppW, bOppW, aOppSeriesW, bOppSeriesW, oppSeriesT,
      sharedSeries
    };
  }

  function renderRecords(container) {
    const seriesList = getActiveSeriesList();
    if (!seriesList.length) { renderLeaderboard(container); return; }

    const allPlayers = aggregateSeasonPlayers(seriesList)
      .filter((p) => !isExcludedPlayer(p.name))
      .sort((a, b) => b.modPlusMinus - a.modPlusMinus);

    const allPerformances = [];
    for (const s of seriesList) {
      for (const row of getSeriesPlayerRows(s)) {
        if (!isExcludedPlayer(row.name)) allPerformances.push({ series: s, row });
      }
    }

    const top3By = (list, cmp) => [...list].sort(cmp).slice(0, 3);
    const topMod = top3By(allPerformances, (a, b) => b.row.modPlusMinus - a.row.modPlusMinus || b.row.goals - a.row.goals);
    const topG = top3By(allPerformances, (a, b) => b.row.goals - a.row.goals || b.row.modPlusMinus - a.row.modPlusMinus);
    const topA = top3By(allPerformances, (a, b) => b.row.assist - a.row.assist || b.row.modPlusMinus - a.row.modPlusMinus);
    const topB = top3By(allPerformances, (a, b) => b.row.totalBlocks - a.row.totalBlocks || b.row.modPlusMinus - a.row.modPlusMinus);
    const topBGS = top3By(allPerformances, (a, b) => b.row.blockGS - a.row.blockGS || b.row.totalBlocks - a.row.totalBlocks);
    const topShot = top3By(
      allPerformances.filter((x) => (x.row.assist + x.row.taGS) >= 6),
      (a, b) => b.row.shotNum - a.row.shotNum || b.row.assist - a.row.assist
    );

    const recordItems = [
      topMod.length ? { icon: 'rec_points', title: 'Most Points in a Day', top: topMod, fmtVal: (r) => fmtPts(r.modPlusMinus), cls: 'c-green' } : null,
      topG.length ? { icon: 'rec_goals', title: 'Most Goals in a Day', top: topG, fmtVal: (r) => `${r.goals} G`, cls: 'c-cyan' } : null,
      topA.length ? { icon: 'rec_assists', title: 'Most Assists in a Day', top: topA, fmtVal: (r) => `${r.assist} A`, cls: 'c-sky' } : null,
      topB.length ? { icon: 'rec_blocks', title: 'Most Blocks in a Day', top: topB, fmtVal: (r) => `${r.totalBlocks} BLK`, cls: 'c-amber' } : null,
      topBGS.length ? { icon: 'rec_gs_blocks', title: 'Most Goal-Shot Blocks', top: topBGS, fmtVal: (r) => `${r.blockGS} GS`, cls: 'c-amber' } : null,
      topShot.length ? { icon: 'rec_shooting', title: 'Best Shooting Day (6+ Att)', top: topShot, fmtVal: (r) => r.shotPct, cls: 'c-cyan' } : null
    ].filter(Boolean);

    const regs25 = allPlayers.filter((x) => x.gamesPlayed >= 25);
    const regs15 = allPlayers.filter((x) => x.gamesPlayed >= 15);
    const regs10 = allPlayers.filter((x) => x.gamesPlayed >= 10);
    const regPool = regs25.length ? regs25 : (regs15.length ? regs15 : (regs10.length ? regs10 : allPlayers));
    const minRegLabel = regs25.length ? '25+ GP' : (regs15.length ? '15+ GP' : (regs10.length ? '10+ GP' : 'all'));

    // Season & League Leaders (Ranked 1st / 2nd / 3rd)
    const assistDist = computeAssistDistances(seriesList);
    const serChampPool = regs25.length ? regs25 : allPlayers;
    const assistDistRanked = assistDist.unlocked
      ? Array.from(assistDist.byPlayer.entries())
          .filter(([, info]) => info.count >= assistDist.minNeeded)
          .map(([name, info]) => ({ name, avgYds: info.avgYds, count: info.count }))
      : [];

    const leaderRankings = [
      {
        icon: 'mvp_leader', title: 'MVP Leader', sub: 'Total Points', cls: 'c-green',
        top: top3By(allPlayers.filter((x) => x.modPlusMinus > 0), (a, b) => b.modPlusMinus - a.modPlusMinus || b.goals - a.goals)
          .map((p) => ({ name: p.name, meta: `${p.seriesPlayed} series · ${p.gamesPlayed} GP`, val: fmtPts(p.modPlusMinus) }))
      },
      {
        icon: 'series_champion', title: 'Series Win % Leader', sub: `Highest Series Win % (${regs25.length ? '25+ GP' : 'all'})`, cls: 'c-cyan',
        top: top3By(serChampPool.filter((x) => x.seriesWinPct > 0), (a, b) => b.seriesWinPct - a.seriesWinPct || b.seriesWins - a.seriesWins)
          .map((p) => ({ name: p.name, meta: `${p.seriesWins}W–${p.seriesPlayed - p.seriesWins}L (${p.gamesPlayed} GP)`, val: `${p.seriesWinPct}%` }))
      },
      {
        icon: 'scoring_leader', title: 'Scoring Leader', sub: 'Total Goals', cls: 'c-cyan',
        top: top3By(allPlayers.filter((x) => x.goals > 0), (a, b) => b.goals - a.goals || b.modPlusMinus - a.modPlusMinus)
          .map((p) => ({ name: p.name, meta: `${(p.goals / Math.max(1, p.seriesPlayed)).toFixed(1)} G/day`, val: `${p.goals} G` }))
      },
      {
        icon: 'assist_leader', title: 'Assist Leader', sub: 'Total Assists', cls: 'c-sky',
        top: top3By(allPlayers.filter((x) => x.assist > 0), (a, b) => b.assist - a.assist || b.modPlusMinus - a.modPlusMinus)
          .map((p) => ({ name: p.name, meta: `${(p.assist / Math.max(1, p.seriesPlayed)).toFixed(1)} A/day`, val: `${p.assist} A` }))
      },
      {
        icon: 'defensive_anchor', title: 'Defensive Anchor', sub: 'Total Blocks', cls: 'c-amber',
        top: top3By(allPlayers.filter((x) => x.totalBlocks > 0), (a, b) => b.totalBlocks - a.totalBlocks || b.block - a.block)
          .map((p) => ({ name: p.name, meta: `${p.block} field · ${p.blockGS} GS`, val: `${p.totalBlocks} BLK` }))
      },
      {
        icon: 'cleanest_hands', title: 'Cleanest Hands', sub: `Lowest Turnovers / Day (${minRegLabel})`, cls: 'c-green',
        top: top3By(regPool.filter((x) => x.seriesPlayed > 0), (a, b) => (a.totalTO / Math.max(1, a.seriesPlayed)) - (b.totalTO / Math.max(1, b.seriesPlayed)) || b.gamesPlayed - a.gamesPlayed)
          .map((p) => ({ name: p.name, meta: `${p.totalTO} TO in ${p.seriesPlayed} series`, val: `${(p.totalTO / Math.max(1, p.seriesPlayed)).toFixed(1)}/d` }))
      },
      ...(assistDistRanked.length ? [
        {
          icon: 'long_bomb', title: 'Long Bomb', sub: `Longest avg assist distance (${assistDist.minNeeded}+ plotted)`, cls: 'c-amber',
          top: top3By(assistDistRanked, (a, b) => b.avgYds - a.avgYds).map((x) => ({ name: x.name, meta: `${x.count} plotted assists`, val: `${x.avgYds.toFixed(1)} yds` }))
        },
        {
          icon: 'tap_in_artist', title: 'Tap-In Artist', sub: `Shortest avg assist distance (${assistDist.minNeeded}+ plotted)`, cls: 'c-sky',
          top: top3By(assistDistRanked, (a, b) => a.avgYds - b.avgYds).map((x) => ({ name: x.name, meta: `${x.count} plotted assists`, val: `${x.avgYds.toFixed(1)} yds` }))
        }
      ] : [])
    ].filter((x) => x.top.length > 0);

    // Clean Sheet counts per player (Zero Turnover Day with >= 1 positive stat)
    const cleanSheetCounts = new Map();
    for (const perf of allPerformances) {
      if (perf.row.totalTO === 0 && (perf.row.goals + perf.row.assist + perf.row.totalBlocks) > 0) {
        cleanSheetCounts.set(perf.row.name, (cleanSheetCounts.get(perf.row.name) || 0) + 1);
      }
    }

    // Milestone & Criteria Medals (Meet / Do Not Meet)
    const milestoneCatalog = [
      { key: 'commissioner', label: 'The Commish', desc: 'League Founder, Commissioner & Sunday Organizer', match: (p) => isCommissioner(p.name) },
      { key: 'series_mvp', label: 'Series MVP', desc: 'Top Points in a Sunday series', match: (p) => p.nightMvps >= 1, badgeOf: (p) => p.nightMvps > 1 ? ` ×${p.nightMvps}` : '', sortBy: (a, b) => b.nightMvps - a.nightMvps || b.modPlusMinus - a.modPlusMinus },
      { key: 'clean_sheet', label: 'Clean Sheet', desc: 'Zero Turnover Day', match: (p) => (cleanSheetCounts.get(p.name) || 0) >= 1, badgeOf: (p) => (cleanSheetCounts.get(p.name) || 0) > 1 ? ` ×${cleanSheetCounts.get(p.name)}` : '', sortBy: (a, b) => (cleanSheetCounts.get(b.name) || 0) - (cleanSheetCounts.get(a.name) || 0) || b.modPlusMinus - a.modPlusMinus },
      { key: 'iron_man', label: 'Iron Man', desc: 'Played 14+ Sunday series', match: (p) => p.seriesPlayed >= 14, sortBy: (a, b) => b.seriesPlayed - a.seriesPlayed },
      { key: 'golden_hands', label: 'Golden Hands', desc: 'Under 1 drop per 25 games (25+ GP)', match: (p) => p.gamesPlayed >= 25 && (p.drop * 25) < p.gamesPlayed },
      { key: 'sharpshooter', label: 'Sharpshooter', desc: '45%+ Shooting % on 20+ attempts', match: (p) => p.shotNum >= 45 && (p.assist + p.taGS) >= 20, sortBy: (a, b) => b.shotNum - a.shotNum },
      { key: 'born_winner', label: 'Born Winner', desc: '55%+ game win rate (20+ GP)', match: (p) => p.gameWinPct >= 55 && p.gamesPlayed >= 20, sortBy: (a, b) => b.gameWinPct - a.gameWinPct },
      { key: 'lockdown', label: 'Lockdown', desc: 'Averages 4.0+ blocks/series (5+ series)', match: (p) => p.seriesPlayed >= 5 && (p.totalBlocks / p.seriesPlayed) >= 4.0 },
      { key: 'goal_machine', label: 'Goal Machine', desc: 'Averages 3.4+ goals/series (5+ series)', match: (p) => p.seriesPlayed >= 5 && (p.goals / p.seriesPlayed) >= 3.4 },
      { key: 'butter_fingers', label: 'Butter Fingers', desc: 'Over 1 drop per 6 games', match: (p) => p.gamesPlayed >= 1 && (p.drop * 6) > p.gamesPlayed }
    ];

    // League Superlatives
    const losingPerfs = allPerformances.filter((x) => {
      const wA = x.series.teams?.A?.wins || 0, wB = x.series.teams?.B?.wins || 0;
      const winTeam = wA > wB ? (x.series.teams?.A?.name || 'Dark') : (wB > wA ? (x.series.teams?.B?.name || 'Light') : null);
      return winTeam && x.row.team !== winTeam;
    });
    const unluckiest = [...losingPerfs].sort((a, b) => b.row.modPlusMinus - a.row.modPlusMinus)[0];
    const mostTO = [...allPerformances].sort((a, b) => b.row.totalTO - a.row.totalTO)[0];
    const losingMvpCounts = new Map();
    for (const p of allPlayers) {
      const cnt = p.history.filter((h) => h.isMvp && h.wonSeries === -1).length;
      if (cnt > 0) losingMvpCounts.set(p.name, { player: p, count: cnt });
    }
    const losingMvpKing = Array.from(losingMvpCounts.values()).sort((a, b) => b.count - a.count || b.player.modPlusMinus - a.player.modPlusMinus)[0];
    // Exclude Richie from Iron Lungs per league request
    const ironLungsPool = allPlayers.filter((x) => x.name.trim().toLowerCase() !== 'richie');
    const ironLungs = [...(ironLungsPool.length ? ironLungsPool : allPlayers)].sort((a, b) => b.gamesPlayed - a.gamesPlayed || b.seriesPlayed - a.seriesPlayed)[0];
    const topSniper = [...allPlayers].filter((x) => (x.assist + x.taGS) >= 20).sort((a, b) => b.shotNum - a.shotNum || b.assist - a.assist)[0];

    const safeHandsPool = regs15.length ? regs15 : (regs10.length ? regs10 : allPlayers);
    const safeHands = [...safeHandsPool].sort((a, b) => (a.drop / Math.max(1, a.gamesPlayed)) - (b.drop / Math.max(1, b.gamesPlayed)) || b.gamesPlayed - a.gamesPlayed)[0];

    const smoothPool = allPlayers.filter((x) => x.gamesPlayed >= (regs10.length ? 10 : 1) && x.assist >= 5);
    const smoothOp = [...smoothPool].sort((a, b) => (b.assist / Math.max(0.5, b.throwaway)) - (a.assist / Math.max(0.5, a.throwaway)) || b.assist - a.assist)[0];

    const paintProtector = [...allPlayers].filter((x) => x.blockGS > 0).sort((a, b) => b.blockGS - a.blockGS || b.totalBlocks - a.totalBlocks)[0];

    const balPool = allPlayers.filter((x) => (x.goals + x.assist) >= 10);
    const perfBalanced = [...(balPool.length ? balPool : allPlayers.filter((x) => (x.goals + x.assist) >= 4))]
      .sort((a, b) => {
        const diffA = Math.abs(a.goals - a.assist) / Math.max(1, a.goals + a.assist);
        const diffB = Math.abs(b.goals - b.assist) / Math.max(1, b.goals + b.assist);
        return diffA - diffB || (b.goals + b.assist) - (a.goals + a.assist);
      })[0];

    const shootersShoot = [...allPlayers]
      .filter((x) => (x.assist + x.taGS) > 0)
      .sort((a, b) => (b.assist + b.taGS) - (a.assist + a.taGS))[0];

    const goalHogPool = allPlayers.filter((x) => x.goals >= 10);
    const goalHog = [...(goalHogPool.length ? goalHogPool : allPlayers.filter((x) => x.goals >= 4))]
      .sort((a, b) => (b.goals / Math.max(0.5, b.assist)) - (a.goals / Math.max(0.5, a.assist)) || b.goals - a.goals)[0];

    const doinkCounts = new Map();
    const twoPtCounts = new Map();
    for (const s of seriesList) {
      for (const h of (s.highlights || [])) {
        const lbl = String(h.label || h.tag || '').toLowerCase();
        if (!h.playerName || isExcludedPlayer(h.playerName)) continue;
        if (lbl === 'doink' || lbl === 'hit post' || lbl === 'hitpost') {
          doinkCounts.set(h.playerName, (doinkCounts.get(h.playerName) || 0) + 1);
        }
        if (lbl.includes('2pt') || lbl.includes('2-pt') || lbl === '2pt_attempt') {
          twoPtCounts.set(h.playerName, (twoPtCounts.get(h.playerName) || 0) + 1);
        }
      }
      for (const ev of (s.events || [])) {
        if (ev.stat === 'goal2' && ev.playerName && !isExcludedPlayer(ev.playerName)) {
          twoPtCounts.set(ev.playerName, (twoPtCounts.get(ev.playerName) || 0) + 1);
        }
      }
    }
    const doinkKing = Array.from(doinkCounts.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
    const greenLight = Array.from(twoPtCounts.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];

    const popBadge = (emoji, tone) => `<div class="pop-badge-icon pop-${tone}" aria-hidden="true">${emoji}</div>`;

    const playfulAwards = [
      unluckiest ? { imgKey: 'unluckiest_masterclass', title: 'Unluckiest Masterclass', sub: `Most Points in a series loss · ${unluckiest.series.shortLabel}`, name: unluckiest.row.name, val: fmtPts(unluckiest.row.modPlusMinus), cls: 'c-red', bar: 's-rose', onClick: `_sgwcOpenWeek('${esc(unluckiest.series.id)}')` } : null,
      mostTO ? { imgKey: 'charity_award', title: 'Charity Award', sub: `Most single-day giveaways · ${mostTO.series.shortLabel}`, name: mostTO.row.name, val: `${mostTO.row.totalTO} TO`, cls: 'c-amber', bar: 's-amber', onClick: `_sgwcOpenWeek('${esc(mostTO.series.id)}')` } : null,
      losingMvpKing ? { imgKey: 'losing_mvp_collector', title: 'Losing-Team MVP Collector', sub: 'Series MVPs won on the losing side', name: losingMvpKing.player.name, val: `${losingMvpKing.count}×`, cls: 'c-purple', bar: '', onClick: `_sgwcOpenPlayer('${esc(losingMvpKing.player.name)}')` } : null,
      ironLungs ? { imgKey: 'iron_lungs', title: 'Iron Lungs', sub: `Most total games played (${ironLungs.seriesPlayed} series)`, name: ironLungs.name, val: `${ironLungs.gamesPlayed} GP`, cls: 'c-cyan', bar: 's-cyan', onClick: `_sgwcOpenPlayer('${esc(ironLungs.name)}')` } : null,
      topSniper ? { imgKey: 'ultimate_sniper', title: 'Ultimate Sniper', sub: `Highest Shooting % (${topSniper.assist}/${topSniper.assist + topSniper.taGS} att)`, name: topSniper.name, val: topSniper.shotPct, cls: 'c-green', bar: 's-green', onClick: `_sgwcOpenPlayer('${esc(topSniper.name)}')` } : null,
      safeHands ? { imgKey: 'safe_hands', title: 'Sticky Fingers', sub: `Lowest drop rate (${safeHands.drop} drops in ${safeHands.gamesPlayed} GP)`, name: safeHands.name, val: `${safeHands.drop} DRP`, cls: 'c-green', bar: 's-green', onClick: `_sgwcOpenPlayer('${esc(safeHands.name)}')` } : null,
      smoothOp ? { imgKey: 'smooth_operator', title: 'Smooth Operator', sub: `Best Assist-to-Throwaway ratio (${smoothOp.assist}A / ${smoothOp.throwaway}TA)`, name: smoothOp.name, val: `${(smoothOp.assist / Math.max(1, smoothOp.throwaway)).toFixed(1)}:1`, cls: 'c-sky', bar: 's-cyan', onClick: `_sgwcOpenPlayer('${esc(smoothOp.name)}')` } : null,
      paintProtector ? { imgKey: 'paint_protector', title: 'Paint Protector', sub: 'Most Goal-Shot Blocks guarding the hoop', name: paintProtector.name, val: `${paintProtector.blockGS} GS`, cls: 'c-amber', bar: 's-amber', onClick: `_sgwcOpenPlayer('${esc(paintProtector.name)}')` } : null,
      perfBalanced ? { imgKey: 'perfectly_balanced', title: 'Perfectly Balanced', sub: 'Closest to a 50/50 Goals & Assists split', name: perfBalanced.name, val: `${perfBalanced.goals}G / ${perfBalanced.assist}A`, cls: 'c-purple', bar: '', onClick: `_sgwcOpenPlayer('${esc(perfBalanced.name)}')` } : null,
      shootersShoot ? { imgKey: 'shooters_gonna_shoot', title: 'Shooters Gonna Shoot', sub: `Most total goal-shot attempts (${shootersShoot.shotPct})`, name: shootersShoot.name, val: `${shootersShoot.assist + shootersShoot.taGS} Att`, cls: 'c-amber', bar: 's-amber', onClick: `_sgwcOpenPlayer('${esc(shootersShoot.name)}')` } : null,
      goalHog ? { imgKey: 'goal_hog', title: 'Goal Hog', sub: `Highest goals-to-assists ratio (${goalHog.goals}G to ${goalHog.assist}A)`, name: goalHog.name, val: `${goalHog.goals}G`, cls: 'c-red', bar: 's-rose', onClick: `_sgwcOpenPlayer('${esc(goalHog.name)}')` } : null,
      doinkKing ? { badge: popBadge('🔔', 'amber'), title: 'Doink King', sub: 'Most hoop-post doinks logged in Studio', name: doinkKing[0], val: `${doinkKing[1]}×`, cls: 'c-amber', bar: 's-amber', onClick: `_sgwcOpenPlayer('${esc(doinkKing[0])}')` } : null,
      greenLight ? { badge: popBadge('🚦', 'green'), title: 'Green Light', sub: 'Most 2-point shots & makes logged', name: greenLight[0], val: `${greenLight[1]}×`, cls: 'c-green', bar: 's-green', onClick: `_sgwcOpenPlayer('${esc(greenLight[0])}')` } : null
    ].filter(Boolean);

    const leagueConn = computeScoringConnections(seriesList);
    const topDuos = leagueConn.topDuos.slice(0, 6);
    const maxDuo = topDuos[0]?.count || 1;
    const seasonTag = activeSeason === 'ALL' ? 'All-Time' : seasonDisplayName(activeSeason);

    container.innerHTML = `
      <div class="view-header" style="align-items:flex-end;">
        <div>
          <div class="eyebrow c-cyan">Sunday Goalty Hall of Fame</div>
          <h2 class="view-title">${esc(seasonTag)} Records &amp; Awards</h2>
        </div>
        <div class="jump-pills">
          <button type="button" class="btn jump-pill" data-jump="rec-sec-leaders">Season Leaders</button>
          <button type="button" class="btn jump-pill" data-jump="rec-sec-single">Single-Day Records</button>
          <button type="button" class="btn jump-pill" data-jump="rec-sec-milestones">Milestones &amp; Medals</button>
          <button type="button" class="btn jump-pill" data-jump="rec-sec-playful">Superlatives</button>
        </div>
      </div>

      <section class="panel records-section sec-cyan" id="rec-sec-leaders">
        <div class="records-sec-head">
          <div>
            <div class="eyebrow c-cyan">Ranked Stat Leaders</div>
            <h3 class="records-sec-title">${esc(seasonTag)} Leaders</h3>
            <div class="records-sec-sub">Top 3 players in each stat race. Click any player to open their profile.</div>
          </div>
        </div>
        <div class="records-grid">
          ${leaderRankings.map((it) => {
            const first = it.top[0];
            const runners = it.top.slice(1);
            return `
              <div class="record-card record-card-podium">
                <button type="button" class="record-top-btn" onclick="_sgwcOpenPlayer('${esc(first.name)}')">
                  <div class="award-card-left">
                    <div class="award-sticker-icon">${medalImgHtml(it.icon, it.title)}</div>
                    <div style="min-width:0;">
                      <div class="eyebrow">${esc(it.title)}</div>
                      <div class="podium-name" style="margin-top:4px;">${esc(first.name)}</div>
                      <div class="podium-sub">${esc(it.sub)} · ${esc(first.meta)}</div>
                    </div>
                  </div>
                  <div class="podium-val ${it.cls}">${esc(first.val)}</div>
                </button>
                ${runners.length ? `
                  <div class="record-runners">
                    ${runners.map((ru, i) => `
                      <button type="button" class="record-runner-row" onclick="_sgwcOpenPlayer('${esc(ru.name)}')">
                        <span class="record-runner-left">
                          <span class="record-rank-tag">#${i + 2}</span>
                          <strong>${esc(ru.name)}</strong>
                          <span class="c-muted">· ${esc(ru.meta)}</span>
                        </span>
                        <span class="mono" style="font-weight:800;">${esc(ru.val)}</span>
                      </button>
                    `).join('')}
                  </div>
                ` : ''}
              </div>
            `;
          }).join('')}
        </div>

        ${topDuos.length ? `
          <div class="duos-subblock">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap; margin-bottom:10px;">
              <div>
                <div class="eyebrow c-amber">Deadliest Duos · Top Assist → Goal Connections</div>
                <div style="font-size:15.5px; color:var(--text-secondary);">The highest-scoring passer-to-receiver tandems in the league</div>
              </div>
              <span class="badge-chip b-amber">${leagueConn.totalPairs} paired goals</span>
            </div>
            <div class="duos-grid">
              ${topDuos.map((d, idx) => {
                const barW = Math.max(10, Math.round((d.count / maxDuo) * 100));
                return `
                  <div class="duo-card">
                    <div style="display:flex; align-items:center; justify-content:space-between; gap:10px;">
                      <div class="duo-names">
                        <span class="mono c-muted">#${idx + 1}</span>
                        <button type="button" class="player-link-btn c-sky" onclick="_sgwcOpenPlayer('${esc(d.passer)}')">${esc(d.passer)}</button>
                        <span class="c-muted">→</span>
                        <button type="button" class="player-link-btn c-green" onclick="_sgwcOpenPlayer('${esc(d.scorer)}')">${esc(d.scorer)}</button>
                      </div>
                      <span class="mono" style="font-weight:900; font-size:20px;">
                        <span class="c-amber">${d.count} G</span>${d.goal2 ? ` <span class="c-muted" style="font-size:14px;">(${d.goal2}×2PT)</span>` : ''}
                      </span>
                    </div>
                    <div class="conn-bar-track"><div class="conn-bar-fill conn-fill-duo" style="width:${barW}%;"></div></div>
                  </div>
                `;
              }).join('')}
            </div>
          </div>
        ` : ''}
      </section>

      <section class="panel records-section sec-gold" id="rec-sec-single">
        <div class="records-sec-head">
          <div>
            <div class="eyebrow c-gold">Single-Day Record Book</div>
            <h3 class="records-sec-title">${esc(seasonTag)} Single-Day Records</h3>
            <div class="records-sec-sub">Top 3 single-Sunday performances in every major category. Click any entry to jump to that week's recap.</div>
          </div>
        </div>
        <div class="records-grid">
          ${recordItems.map((it) => {
            const first = it.top[0];
            const runners = it.top.slice(1);
            return `
              <div class="record-card record-card-podium">
                <button type="button" class="record-top-btn" onclick="_sgwcOpenWeek('${esc(first.series.id)}')">
                  <div class="award-card-left">
                    <div class="award-sticker-icon">${medalImgHtml(it.icon, it.title)}</div>
                    <div style="min-width:0;">
                      <div class="eyebrow">${it.title}</div>
                      <div class="podium-name" style="margin-top:4px;">${esc(first.row.name)}</div>
                      <div class="podium-sub">${esc(first.series.label)} · ${esc(first.row.team)}</div>
                    </div>
                  </div>
                  <div class="podium-val ${it.cls}">${it.fmtVal(first.row)}</div>
                </button>
                ${runners.length ? `
                  <div class="record-runners">
                    ${runners.map((ru, i) => `
                      <button type="button" class="record-runner-row" onclick="_sgwcOpenWeek('${esc(ru.series.id)}')">
                        <span class="record-runner-left">
                          <span class="record-rank-tag">#${i + 2}</span>
                          <strong>${esc(ru.row.name)}</strong>
                          <span class="c-muted">· ${esc(ru.series.shortLabel)}</span>
                        </span>
                        <span class="mono" style="font-weight:800;">${it.fmtVal(ru.row)}</span>
                      </button>
                    `).join('')}
                  </div>
                ` : ''}
              </div>
            `;
          }).join('')}
        </div>
      </section>

      <section class="panel records-section sec-indigo" id="rec-sec-milestones">
        <div class="records-sec-head">
          <div>
            <div class="eyebrow c-sky">League Trophy Room</div>
            <h3 class="records-sec-title">Milestones &amp; Medals</h3>
            <div class="records-sec-sub">Badges earned by hitting specific season or single-day benchmarks. Click any player to view their profile.</div>
          </div>
        </div>
        <div class="trophy-room-grid">
          ${milestoneCatalog.map((m) => {
            const holders = allPlayers.filter((p) => m.match(p));
            if (m.sortBy) holders.sort(m.sortBy);
            const sizeCls = holders.length === 1 ? 'holders-solo' : (holders.length <= 6 ? 'holders-few' : 'holders-many');
            return `
              <div class="trophy-card ${holders.length === 1 ? 'trophy-featured' : ''}">
                <div class="trophy-icon">${medalImgHtml(m.key, m.label)}</div>
                <div class="trophy-title">${esc(m.label)}</div>
                <div class="trophy-desc">${esc(m.desc)}</div>
                <div class="trophy-holders ${sizeCls}">
                  ${holders.length
                    ? holders.map((h) => `<button type="button" class="trophy-holder-chip" onclick="_sgwcOpenPlayer('${esc(h.name)}')">${esc(h.name)}${m.badgeOf ? esc(m.badgeOf(h)) : ''}</button>`).join('')
                    : '<span class="trophy-unclaimed">Unclaimed</span>'}
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </section>

      <section class="panel records-section sec-purple" id="rec-sec-playful">
        <div class="records-sec-head">
          <div>
            <div class="eyebrow c-purple">Special Honours &amp; Infamy</div>
            <h3 class="records-sec-title">League Superlatives</h3>
            <div class="records-sec-sub">Notable specialists, unlucky heartbreaks, and standout Sunday storylines.</div>
          </div>
        </div>
        <div class="records-grid">
          ${playfulAwards.map((s) => `
            <div class="superlative-card clickable ${s.bar}" onclick="${s.onClick}">
              <div class="award-card-left">
                ${s.imgKey ? `<div class="award-sticker-icon">${medalImgHtml(s.imgKey, s.title)}</div>` : s.badge}
                <div style="min-width:0;">
                  <div class="eyebrow">${esc(s.title)}</div>
                  <div class="podium-name" style="margin-top:4px;">${esc(s.name)}</div>
                  <div class="podium-sub">${esc(s.sub)}</div>
                </div>
              </div>
              <div class="podium-val ${s.cls}">${esc(s.val)}</div>
            </div>
          `).join('')}
        </div>
      </section>
    `;

    container.querySelectorAll('[data-jump]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.getElementById(btn.dataset.jump)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    });
  }

  /* ---------- Optional Local Preview of a 2027 Goalty Studio Backup ---------- */
  function handlePreviewStudioImport(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const raw = JSON.parse(String(reader.result || '{}'));
        if (!Array.isArray(raw.savedSeries) || !raw.savedSeries.length) return;
        const added = raw.savedSeries.map((s) => ({
          id: `2027-${s.id || Math.random()}`,
          season: '2027',
          date: (s.savedAt || '2027-01-03').slice(0, 10),
          label: `${s.label || 'Series'}, 2027`,
          shortLabel: s.label || 'Series',
          tag: 'Goalty Studio Preview',
          source: 'studio',
          has2Pt: (s.events || []).some((ev) => ev.stat === 'goal2'),
          hasLocations: (s.events || []).some((ev) => ev.loc),
          notes: s.notes || '',
          teams: s.teams,
          playerStats: null,
          events: s.events || []
        }));
        DATA.series = [...added, ...DATA.series.filter((x) => x.season !== '2027')];
        activeSeason = '2027';
        render();
      } catch {}
    };
    reader.readAsText(file);
  }

  function renderFieldModal() {
    document.getElementById('field-zoom-backdrop')?.remove();
    if (!fieldZoomModal) return;
    const m = fieldZoomModal;
    const backdrop = document.createElement('div');
    backdrop.id = 'field-zoom-backdrop';
    backdrop.className = 'field-modal-backdrop';
    backdrop.innerHTML = `
      <div class="field-modal" role="dialog" aria-modal="true" aria-label="${esc(m.title)}">
        <div class="field-modal-head">
          <div>
            <div class="eyebrow c-cyan">Interactive Field View</div>
            <div style="font-size:22px; font-weight:900;">${esc(m.title)}</div>
          </div>
          <div class="toolbar-group">
            <div class="seg-bar">
              <button type="button" class="seg-btn ${m.view === 'FULL' ? 'active' : ''}" data-zoom-view="FULL">Full 25 yd</button>
              <button type="button" class="seg-btn ${m.view === 'NET' ? 'active' : ''}" data-zoom-view="NET">Net Zoom</button>
            </div>
            <button type="button" class="btn" id="btn-close-field-modal">Close ×</button>
          </div>
        </div>
        ${buildFieldSvg(m.events, m.pairs, m.emptyHint, { view: m.view, layer: m.layer || 'zones', stat: m.stat || 'all', zoomable: false })}
      </div>
    `;
    document.body.appendChild(backdrop);
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) { fieldZoomModal = null; renderFieldModal(); }
    });
    backdrop.querySelector('#btn-close-field-modal').addEventListener('click', () => {
      fieldZoomModal = null;
      renderFieldModal();
    });
    backdrop.querySelectorAll('[data-zoom-view]').forEach((b) => {
      b.addEventListener('click', () => {
        fieldZoomModal.view = b.dataset.zoomView;
        renderFieldModal();
      });
    });
  }

  /* ---------- VIEW 5: SUNDAY FAIR-TEAM GENERATOR ---------- */
  function getPlayerTbRating(p) {
    if (p.isGuest) return p.guestRating ?? 1.0;
    if (!p.gamesPlayed || p.gamesPlayed <= 0) return 0;
    return p.modPlusMinus / p.gamesPlayed;
  }

  function generateFairTeams(roster) {
    if (roster.length < 2) return null;
    const n = roster.length;
    const rated = roster.map((p) => ({ ...p, rating: getPlayerTbRating(p), lock: tbLocks.get(p.name) || null }));

    const lockedDark = rated.filter((p) => p.lock === 'D');
    const lockedLight = rated.filter((p) => p.lock === 'L');
    const free = rated.filter((p) => !p.lock);

    const targetDark = Math.ceil(n / 2);
    const darkSize = Math.max(lockedDark.length, Math.min(n - lockedLight.length, targetDark));
    const needDark = Math.max(0, Math.min(free.length, darkSize - lockedDark.length));

    const sigOf = (a, b) => {
      const sA = a.map((x) => x.name).sort().join('|');
      const sB = b.map((x) => x.name).sort().join('|');
      return sA < sB ? `${sA}::${sB}` : `${sB}::${sA}`;
    };

    const candidates = [];
    const seen = new Set();
    const trials = free.length > 1 ? 600 : 1;
    for (let t = 0; t < trials; t++) {
      const arr = [...free];
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
      }
      const dark = [...lockedDark, ...arr.slice(0, needDark)];
      const light = [...lockedLight, ...arr.slice(needDark)];
      if (!dark.length || !light.length) continue;
      const sig = sigOf(dark, light);
      if (seen.has(sig)) continue;
      seen.add(sig);

      const avgDark = dark.reduce((s, x) => s + x.rating, 0) / dark.length;
      const avgLight = light.reduce((s, x) => s + x.rating, 0) / light.length;
      const diff = Math.abs(avgDark - avgLight);
      candidates.push({ dark, light, avgDark, avgLight, diff, sig });
    }

    if (!candidates.length) return null;
    candidates.sort((a, b) => a.diff - b.diff);
    const bestDiff = candidates[0]?.diff ?? 0;
    const tolerance = 0.22;
    let pool = candidates.filter((c) => c.diff <= bestDiff + tolerance);
    if (pool.length < 12) pool = candidates.slice(0, Math.min(18, candidates.length));

    const freshPool = pool.filter((c) => c.sig !== tbLastSig);
    const pickFrom = freshPool.length ? freshPool : pool;
    const chosen = pickFrom[Math.floor(Math.random() * pickFrom.length)];
    chosen.dark.sort((a, b) => (b.lock ? 1 : 0) - (a.lock ? 1 : 0) || b.rating - a.rating);
    chosen.light.sort((a, b) => (b.lock ? 1 : 0) - (a.lock ? 1 : 0) || b.rating - a.rating);
    tbLastSig = chosen.sig;
    tbIteration += 1;
    tbCopied = false;
    return chosen;
  }

  function renderTeamBuilder(container) {
    const seriesList = getActiveSeriesList();
    // Fall back to all series if active season has < 3 series (e.g. early pre-season) so the full league roster & ratings stay available.
    const useActive = seriesList.length >= 3;
    const sourceSeries = useActive ? seriesList : (DATA?.series || []);
    const allPlayers = aggregateSeasonPlayers(sourceSeries).sort((a, b) => b.seriesPlayed - a.seriesPlayed || b.gamesPlayed - a.gamesPlayed || a.name.localeCompare(b.name));

    // First time opening Team Builder: pre-select the most recent Sunday's crew so it's ready in 1 click!
    if (!tbInitialized && sourceSeries.length > 0) {
      tbInitialized = true;
      for (const r of getSeriesPlayerRows(sourceSeries[0])) {
        if (!isExcludedPlayer(r.name)) tbSelected.add(r.name);
      }
    }

    const fmtRating = (v) => (Math.abs(v) < 0.005 ? '0.00' : v.toFixed(2));
    const metricUnit = 'pts/G';

    const rosterPool = [
      ...tbGuests.map((g) => ({ name: g.name, isGuest: true, guestRating: g.rating, gamesPlayed: 0, seriesPlayed: 0, goals: 0, assist: 0, totalBlocks: 0 })),
      ...allPlayers
    ];
    const selectedRoster = rosterPool.filter((p) => tbSelected.has(p.name));

    if (!tbResult && selectedRoster.length >= 2) {
      tbResult = generateFairTeams(selectedRoster);
    }

    const visiblePool = rosterPool.filter((p) => !tbSearch || p.name.toLowerCase().includes(tbSearch.toLowerCase()));
    const lockedCount = Array.from(tbLocks.keys()).filter((k) => tbSelected.has(k)).length;

    container.innerHTML = `
      <div class="view-header">
        <div>
          <div class="eyebrow c-cyan">Loose-Balance Matchmaker · ${useActive ? `${seasonDisplayName(activeSeason)} Ratings` : 'All-Time Ratings'}</div>
          <h2 class="view-title">Sunday Team Generator</h2>
          <div class="view-sub tb-desktop-sub">Balanced using <strong>Points per Game (Pts / GP)</strong> · Players sorted by Sunday attendance.</div>
        </div>
        <span class="badge-chip b-cyan tb-desktop-sub">Formula: Pts / GP</span>
      </div>

      <section class="panel ${tbPickerOpen ? '' : 'tb-picker-collapsed'}">
        <div class="toolbar" style="${tbPickerOpen ? '' : 'margin-bottom:0;'}">
          <div class="toolbar-group tb-picker-head-row">
            <span class="eyebrow c-cyan">${selectedRoster.length} Selected${lockedCount ? ` · ${lockedCount} Locked` : ''}</span>
            ${!tbPickerOpen ? `<button type="button" class="btn tb-toggle-picker-btn" id="tb-toggle-picker">Edit Players ▼</button>` : ''}
          </div>
          ${tbPickerOpen ? `
            <div class="toolbar-group tb-quick-btns">
              <button type="button" class="btn" id="tb-last-crew">Last Crew</button>
              <button type="button" class="btn" id="tb-top-12">Top 12</button>
              <button type="button" class="btn" id="tb-clear">Clear</button>
            </div>
          ` : ''}
        </div>

        ${tbPickerOpen ? `
          <div class="toolbar" style="margin-bottom:8px;">
            <input id="tb-search" type="search" class="search-input" placeholder="Filter players (sorted by attendance)..." value="${esc(tbSearch)}" style="flex:1; min-width:180px;" />
          </div>

          <div class="toolbar" style="margin-bottom:8px;">
            <form id="tb-guest-form" class="tb-guest-form">
              <input id="tb-guest-name" type="text" class="search-input" placeholder="Add guest player name..." />
              <div class="tb-guest-controls">
                <select id="tb-guest-tier" class="select-input" aria-label="Guest skill tier">
                  <option value="0.5">New / Casual (0.50)</option>
                  <option value="1.0" selected>Average (1.00)</option>
                  <option value="1.5">Strong (1.50)</option>
                  <option value="2.0">Star (2.00)</option>
                </select>
                <button type="submit" class="btn">+ Add Guest</button>
              </div>
            </form>
          </div>

          <div class="tb-picker-grid">
            ${visiblePool.map((p) => {
              const isSel = tbSelected.has(p.name);
              const r = getPlayerTbRating(p);
              return `
                <button type="button" class="tb-chip ${isSel ? 'selected' : ''}" data-tb-toggle="${esc(p.name)}">
                  <span class="tb-chip-name">${esc(p.name)}${p.isGuest ? ' (Guest)' : ''}</span>
                  <span class="tb-chip-stat">${fmtRating(r)}</span>
                </button>
              `;
            }).join('')}
          </div>

          <div class="tb-picker-footer">
            <button type="button" class="btn tb-toggle-picker-btn" id="tb-toggle-picker">Hide Picker ▲</button>
          </div>
        ` : ''}
      </section>

      <section class="panel">
        <div class="toolbar" style="margin-bottom:12px;">
          <div>
            <div class="eyebrow c-green">Generated Sunday Matchup</div>
            <div class="tb-matchup-hint">Use <strong>🔒</strong> to lock captains to a team, or <strong>⇄</strong> to swap sides</div>
          </div>
          <div class="toolbar-group tb-action-bar">
            <button type="button" class="btn btn-cyan" id="tb-shuffle" ${selectedRoster.length < 2 ? 'disabled style="opacity:0.45; cursor:not-allowed;"' : ''}>Shuffle Fair Teams${tbIteration ? ` (#${tbIteration + 1})` : ''}</button>
            ${tbResult ? `<button type="button" class="btn" id="tb-copy">${tbCopied ? 'Copied!' : 'Copy Teams'}</button>` : ''}
          </div>
        </div>

        ${tbResult ? `
          <div class="tb-balance-bar">
            <div class="mono tb-avg-line">
              <span class="c-cyan">Dark ${fmtRating(tbResult.avgDark)}</span>
              <span class="c-muted"> · </span>
              <span class="c-amber">Light ${fmtRating(tbResult.avgLight)}</span>
            </div>
            <span class="badge-chip b-green">Spread: ${tbResult.diff.toFixed(2)} ${metricUnit}</span>
          </div>

          <div class="tb-teams-grid">
            <div class="tb-team-card team-dark">
              <div class="tb-team-head">
                <div style="display:flex; align-items:center; gap:9px;">
                  <span class="team-dot dot-dark"></span>
                  <span class="sb-name c-cyan">Dark (${tbResult.dark.length})</span>
                </div>
                <span class="mono c-cyan" style="font-weight:800;">Avg ${fmtRating(tbResult.avgDark)}</span>
              </div>
              <div class="tb-roster-list">
                ${tbResult.dark.map((p) => {
                  const isLocked = tbLocks.get(p.name) === 'D';
                  return `
                    <div class="tb-roster-row ${isLocked ? 'is-locked-d' : ''}">
                      <span class="tb-roster-name">${esc(p.name)}${p.isGuest ? ' <span class="c-muted" style="font-size:12px;">(Guest)</span>' : ''}</span>
                      <span class="tb-roster-actions">
                        <span class="mono c-cyan tb-roster-pts">${fmtRating(p.rating)}</span>
                        <button type="button" class="tb-row-btn ${isLocked ? 'locked-d' : ''}" data-tb-lock="${esc(p.name)}" data-tb-team="D" title="${isLocked ? 'Unlock player' : 'Lock to Dark'}" aria-label="${isLocked ? 'Unlock' : 'Lock to Dark'}">${isLocked ? '🔒' : '🔓'}</button>
                        <button type="button" class="tb-row-btn" data-tb-swap="${esc(p.name)}" data-tb-from="D" title="Move to Light" aria-label="Move to Light">⇄</button>
                      </span>
                    </div>
                  `;
                }).join('')}
              </div>
            </div>

            <div class="tb-team-card team-light">
              <div class="tb-team-head">
                <div style="display:flex; align-items:center; gap:9px;">
                  <span class="team-dot dot-light"></span>
                  <span class="sb-name c-amber">Light (${tbResult.light.length})</span>
                </div>
                <span class="mono c-amber" style="font-weight:800;">Avg ${fmtRating(tbResult.avgLight)}</span>
              </div>
              <div class="tb-roster-list">
                ${tbResult.light.map((p) => {
                  const isLocked = tbLocks.get(p.name) === 'L';
                  return `
                    <div class="tb-roster-row ${isLocked ? 'is-locked-l' : ''}">
                      <span class="tb-roster-name">${esc(p.name)}${p.isGuest ? ' <span class="c-muted" style="font-size:12px;">(Guest)</span>' : ''}</span>
                      <span class="tb-roster-actions">
                        <span class="mono c-amber tb-roster-pts">${fmtRating(p.rating)}</span>
                        <button type="button" class="tb-row-btn ${isLocked ? 'locked-l' : ''}" data-tb-lock="${esc(p.name)}" data-tb-team="L" title="${isLocked ? 'Unlock player' : 'Lock to Light'}" aria-label="${isLocked ? 'Unlock' : 'Lock to Light'}">${isLocked ? '🔒' : '🔓'}</button>
                        <button type="button" class="tb-row-btn" data-tb-swap="${esc(p.name)}" data-tb-from="L" title="Move to Dark" aria-label="Move to Dark">⇄</button>
                      </span>
                    </div>
                  `;
                }).join('')}
              </div>
            </div>
          </div>
        ` : `
          <div class="conn-empty">
            <span>Select at least <strong>2 players</strong> above to generate balanced Dark vs. Light squads.</span>
          </div>
        `}
      </section>
    `;

    const recomputeTbStats = () => {
      if (!tbResult) return;
      tbResult.avgDark = tbResult.dark.length ? tbResult.dark.reduce((s, x) => s + x.rating, 0) / tbResult.dark.length : 0;
      tbResult.avgLight = tbResult.light.length ? tbResult.light.reduce((s, x) => s + x.rating, 0) / tbResult.light.length : 0;
      tbResult.diff = Math.abs(tbResult.avgDark - tbResult.avgLight);
      tbCopied = false;
    };

    container.querySelectorAll('[data-tb-toggle]').forEach((b) => {
      b.addEventListener('click', () => {
        const name = b.dataset.tbToggle;
        if (tbSelected.has(name)) {
          tbSelected.delete(name);
          tbLocks.delete(name);
        } else {
          tbSelected.add(name);
        }
        tbResult = null;
        tbIteration = 0;
        tbLastSig = '';
        render();
      });
    });
    container.querySelectorAll('[data-tb-lock]').forEach((b) => {
      b.addEventListener('click', () => {
        const name = b.dataset.tbLock;
        const team = b.dataset.tbTeam;
        if (tbLocks.get(name) === team) tbLocks.delete(name);
        else tbLocks.set(name, team);
        if (tbResult) {
          for (const x of tbResult.dark) x.lock = tbLocks.get(x.name) || null;
          for (const x of tbResult.light) x.lock = tbLocks.get(x.name) || null;
        }
        render();
      });
    });
    container.querySelectorAll('[data-tb-swap]').forEach((b) => {
      b.addEventListener('click', () => {
        if (!tbResult) return;
        const name = b.dataset.tbSwap;
        const from = b.dataset.tbFrom;
        const srcArr = from === 'D' ? tbResult.dark : tbResult.light;
        const dstArr = from === 'D' ? tbResult.light : tbResult.dark;
        const dstTeam = from === 'D' ? 'L' : 'D';
        const idx = srcArr.findIndex((x) => x.name === name);
        if (idx === -1) return;
        const [moved] = srcArr.splice(idx, 1);
        // If player was locked, move their lock to the destination team too
        if (tbLocks.has(name)) {
          tbLocks.set(name, dstTeam);
          moved.lock = dstTeam;
        }
        dstArr.push(moved);
        dstArr.sort((a, b) => (b.lock ? 1 : 0) - (a.lock ? 1 : 0) || b.rating - a.rating);
        recomputeTbStats();
        render();
      });
    });
    document.getElementById('tb-toggle-picker')?.addEventListener('click', () => {
      tbPickerOpen = !tbPickerOpen;
      render();
    });
    document.getElementById('tb-search')?.addEventListener('input', (e) => {
      const pos = e.target.selectionStart ?? e.target.value.length;
      tbSearch = e.target.value;
      render();
      const el = document.getElementById('tb-search');
      if (el) { el.focus(); el.setSelectionRange(pos, pos); }
    });
    document.getElementById('tb-last-crew')?.addEventListener('click', () => {
      tbSelected = new Set(sourceSeries[0] ? getSeriesPlayerRows(sourceSeries[0]).filter((r) => !isExcludedPlayer(r.name)).map((r) => r.name) : []);
      for (const k of Array.from(tbLocks.keys())) { if (!tbSelected.has(k)) tbLocks.delete(k); }
      tbIteration = 0;
      tbLastSig = '';
      const nextRoster = rosterPool.filter((p) => tbSelected.has(p.name));
      tbResult = nextRoster.length >= 2 ? generateFairTeams(nextRoster) : null;
      render();
    });
    document.getElementById('tb-top-12')?.addEventListener('click', () => {
      tbSelected = new Set(allPlayers.slice(0, 12).map((p) => p.name));
      for (const k of Array.from(tbLocks.keys())) { if (!tbSelected.has(k)) tbLocks.delete(k); }
      tbIteration = 0;
      tbLastSig = '';
      const nextRoster = rosterPool.filter((p) => tbSelected.has(p.name));
      tbResult = nextRoster.length >= 2 ? generateFairTeams(nextRoster) : null;
      render();
    });
    document.getElementById('tb-clear')?.addEventListener('click', () => {
      tbSelected = new Set();
      tbGuests = [];
      tbLocks.clear();
      tbResult = null;
      tbIteration = 0;
      tbLastSig = '';
      render();
    });
    document.getElementById('tb-guest-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const inp = document.getElementById('tb-guest-name');
      const tierEl = document.getElementById('tb-guest-tier');
      const name = String(inp?.value || '').trim();
      const rating = Number(tierEl?.value) || 1.0;
      if (!name) return;
      const existing = tbGuests.find((x) => x.name.toLowerCase() === name.toLowerCase());
      if (existing) {
        existing.rating = rating;
      } else if (!rosterPool.some((x) => x.name.toLowerCase() === name.toLowerCase())) {
        tbGuests.push({ name, rating });
      }
      tbSelected.add(name);
      tbResult = null;
      render();
    });
    document.getElementById('tb-shuffle')?.addEventListener('click', () => {
      if (selectedRoster.length < 2) return;
      tbResult = generateFairTeams(selectedRoster);
      render();
    });
    document.getElementById('tb-copy')?.addEventListener('click', () => {
      if (!tbResult) return;
      const lines = [
        `Sunday Team Generator · Fair Teams (Pts per Game)`,
        `DARK (${tbResult.dark.length} · avg ${fmtRating(tbResult.avgDark)}): ${tbResult.dark.map((x) => x.name).join(', ')}`,
        `LIGHT (${tbResult.light.length} · avg ${fmtRating(tbResult.avgLight)}): ${tbResult.light.map((x) => x.name).join(', ')}`
      ].join('\n');
      try { navigator.clipboard?.writeText(lines); } catch {}
      tbCopied = true;
      render();
    });
  }

  function getDefaultSeason() {
    if (!DATA?.series) return '2026';
    if (DATA.series.some((s) => String(s.season) === '2027')) return '2027';
    return '2026';
  }

  function buildShareHash() {
    const parts = [];
    if (activeView === 'player' && playerSubTab === 'compare' && compareA && compareB) parts.push(`compare=${encodeURIComponent(compareA)},${encodeURIComponent(compareB)}`);
    else if (activeView === 'player' && selectedPlayer) parts.push(`player=${encodeURIComponent(selectedPlayer)}`);
    else if (activeView === 'weeks' && selectedWeekId) parts.push(`week=${encodeURIComponent(selectedWeekId)}`);
    else if (activeView !== 'leaderboard') parts.push(`view=${encodeURIComponent(activeView)}`);
    if (activeSeason && activeSeason !== getDefaultSeason()) parts.push(`season=${encodeURIComponent(activeSeason)}`);
    return parts.length ? `#${parts.join('&')}` : '';
  }

  function syncHashFromState() {
    try {
      const next = buildShareHash();
      if (window.location.hash !== next) {
        const base = window.location.pathname + window.location.search;
        window.history.replaceState(null, '', next ? `${base}${next}` : base);
      }
    } catch {}
  }

  function applyStateFromHash() {
    const raw = (window.location.hash || '').replace(/^#/, '').trim();
    if (!raw) return;
    const params = new URLSearchParams(raw);
    const season = params.get('season');
    if (season && ['2026', '2027', '2027-pre', 'ALL'].includes(season)) activeSeason = season;

    if (params.has('player')) {
      selectedPlayer = params.get('player');
      playerSubTab = 'profile';
      activeView = 'player';
    } else if (params.has('week')) {
      selectedWeekId = params.get('week');
      activeView = 'weeks';
    } else if (params.has('compare')) {
      const pair = params.get('compare').split(',').map((s) => s.trim()).filter(Boolean);
      if (pair[0]) compareA = pair[0];
      if (pair[1]) compareB = pair[1];
      playerSubTab = 'compare';
      activeView = 'player';
    } else if (params.has('view')) {
      const v = params.get('view');
      if (['leaderboard', 'weeks', 'player', 'records', 'teams'].includes(v)) activeView = v;
    }
  }

  function copyShareLink(btnEl) {
    syncHashFromState();
    const url = window.location.href;
    try { navigator.clipboard?.writeText(url); } catch {}
    if (btnEl) {
      const orig = btnEl.textContent;
      btnEl.textContent = 'Link Copied! ✓';
      setTimeout(() => { btnEl.textContent = orig; }, 1800);
    }
  }

  function render() {
    renderHeader();
    const root = document.getElementById('app-content');
    if (activeView === 'leaderboard') renderLeaderboard(root);
    else if (activeView === 'weeks') renderWeeks(root);
    else if (activeView === 'player') renderPlayerProfile(root);
    else if (activeView === 'records') renderRecords(root);
    else if (activeView === 'teams') renderTeamBuilder(root);
    renderFieldModal();
    syncHashFromState();
  }

  /* ---------- Theme & Boot ---------- */
  function applyTheme(t) {
    document.documentElement.setAttribute('data-theme', t);
    const btn = document.getElementById('btn-theme');
    if (btn) btn.textContent = t === 'dark' ? 'Light Mode' : 'Dark Mode';
    try { localStorage.setItem(THEME_KEY, t); } catch {}
  }

  async function boot() {
    try { applyTheme(localStorage.getItem(THEME_KEY) || 'light'); } catch { applyTheme('light'); }
    document.getElementById('btn-theme').addEventListener('click', () => {
      applyTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark');
    });
    document.getElementById('brand-home').addEventListener('click', () => { activeView = 'leaderboard'; render(); });
    document.querySelectorAll('[data-nav]').forEach((b) => b.addEventListener('click', () => { activeView = b.dataset.nav; render(); }));
    window.addEventListener('hashchange', () => {
      applyStateFromHash();
      render();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (ytModal) {
          ytModal = null;
          renderYouTubeModal();
        } else if (fieldZoomModal) {
          fieldZoomModal = null;
          renderFieldModal();
        }
      }
    });

    if (window.LEAGUE_DATA) {
      DATA = window.LEAGUE_DATA;
    } else {
      const resp = await fetch('data/league_data.json');
      DATA = await resp.json();
    }

    // Default to 2027 Pre-Season when active, else 2027, else 2026!
    activeSeason = getDefaultSeason();
    applyStateFromHash();
    render();
  }

  boot();
})();
