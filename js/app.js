/* ==========================================================================
   The Gilded Age Explorer — Application Logic
   Zero-build static ES6+ vanilla JS, works on GitHub Pages, Vercel, AND file://
   Supports episode-by-episode spoiler-free character & relationship progression.
   ========================================================================== */

(function () {
  'use strict';

  const IOS_MAX_WIDTH = 767;
  const IPAD_MAX_WIDTH = 1179;
  const STORAGE_KEY = 'tga_explorer_progress_v1';

  const state = {
    data: null,
    activeSeason: '1',
    episodeBySeason: {},
    activeHousehold: 'all',
    searchQuery: '',
    selectedId: null,
    sheetOpen: false,
    viewOverride: null, // null = auto-detect ('ios' | 'ipad' | 'laptop')
    dataSource: 'fallback'
  };

  // Cached DOM references
  const dom = {
    appHeader: document.querySelector('.app-header'),
    seasonSubtitle: document.getElementById('seasonSubtitle'),
    seasonSwitcher: document.getElementById('seasonSwitcher'),
    viewSwitcher: document.getElementById('viewSwitcher'),
    episodeBar: document.getElementById('episodeBar'),
    episodeSelect: document.getElementById('episodeSelect'),
    episodePills: document.getElementById('episodePills'),
    epPrevBtn: document.getElementById('epPrevBtn'),
    epNextBtn: document.getElementById('epNextBtn'),
    searchInput: document.getElementById('searchInput'),
    searchClear: document.getElementById('searchClear'),
    householdFilters: document.getElementById('householdFilters'),
    networkBanner: document.getElementById('networkBanner'),
    networkBannerText: document.getElementById('networkBannerText'),
    reopenDetailBtn: document.getElementById('reopenDetailBtn'),
    clearSelectionBtn: document.getElementById('clearSelectionBtn'),
    characterCount: document.getElementById('characterCount'),
    characterGrid: document.getElementById('characterGrid'),
    emptyState: document.getElementById('emptyState'),
    resetFiltersBtn: document.getElementById('resetFiltersBtn'),
    sheetBackdrop: document.getElementById('sheetBackdrop'),
    sheetHandleBar: document.getElementById('sheetHandleBar'),
    detailPanel: document.getElementById('detailPanel'),
    detailPlaceholder: document.getElementById('detailPlaceholder'),
    detailContent: document.getElementById('detailContent'),
    householdLegend: document.getElementById('householdLegend'),
    viewModeIndicator: document.getElementById('viewModeIndicator'),
    dataModeIndicator: document.getElementById('dataModeIndicator')
  };

  /* ------------------------------------------------------------------------
     Local Progress Persistence (Remembers Season & Spoiler-Free Episode)
     ------------------------------------------------------------------------ */
  function loadSavedProgress() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch (_err) {
      return null;
    }
  }

  function saveProgress() {
    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          activeSeason: state.activeSeason,
          episodeBySeason: state.episodeBySeason
        })
      );
    } catch (_err) {
      // Ignore storage errors (private mode / restricted environments)
    }
  }

  /* ------------------------------------------------------------------------
     Data Loading (JSON over HTTP/Vercel/GitHub Pages, JS fallback on file://)
     ------------------------------------------------------------------------ */
  async function loadData() {
    const isFileProtocol = window.location.protocol === 'file:';

    if (!isFileProtocol) {
      try {
        const response = await fetch('data/characters.json', { cache: 'no-cache' });
        if (response.ok) {
          const json = await response.json();
          state.dataSource = 'json';
          return json;
        }
      } catch (_err) {
        // Fall through to window.GILDED_AGE_DATA fallback
      }
    }

    if (window.GILDED_AGE_DATA) {
      state.dataSource = isFileProtocol ? 'local-file' : 'fallback';
      return window.GILDED_AGE_DATA;
    }

    throw new Error('Could not load character data from data/characters.json or data/characters.js.');
  }

  /* ------------------------------------------------------------------------
     Season & Episode Helpers
     ------------------------------------------------------------------------ */
  function getSeasonsList() {
    return (state.data && state.data.meta && state.data.meta.seasons) || [];
  }

  function getSeasonObject(seasonId = state.activeSeason) {
    return getSeasonsList().find((s) => String(s.id) === String(seasonId)) || null;
  }

  function getSeasonEpisodes(seasonId = state.activeSeason) {
    const seasonObj = getSeasonObject(seasonId);
    if (seasonObj && Array.isArray(seasonObj.episodes) && seasonObj.episodes.length > 0) {
      return seasonObj.episodes;
    }
    return [{ number: 1, title: 'Premiere' }];
  }

  function getActiveEpisode(seasonId = state.activeSeason) {
    const key = String(seasonId);
    const episodes = getSeasonEpisodes(key);
    const maxEp = episodes[episodes.length - 1].number;
    const saved = Number(state.episodeBySeason[key]);
    if (Number.isFinite(saved) && saved >= 1 && saved <= maxEp) {
      return saved;
    }
    return episodes[0].number;
  }

  function getEpisodeObject(epNumber, seasonId = state.activeSeason) {
    return getSeasonEpisodes(seasonId).find((ep) => ep.number === epNumber) || null;
  }

  function setActiveEpisode(epNumber) {
    const episodes = getSeasonEpisodes(state.activeSeason);
    const minEp = episodes[0].number;
    const maxEp = episodes[episodes.length - 1].number;
    const clamped = Math.max(minEp, Math.min(maxEp, Number(epNumber) || minEp));

    if (getActiveEpisode() === clamped) return;

    state.episodeBySeason[String(state.activeSeason)] = clamped;
    saveProgress();

    // If the currently selected character hasn't debuted yet in this earlier episode, clear selection
    if (state.selectedId && !resolveCharacterState(getCharacterById(state.selectedId))) {
      state.selectedId = null;
      closeSheet();
    }

    renderAll();
  }

  /* ------------------------------------------------------------------------
     Episode-Aware Character & Relationship Resolution (100% Spoiler-Free)
     ------------------------------------------------------------------------ */
  function getHouseholdMap() {
    const map = {};
    (state.data.households || []).forEach((hh) => {
      map[hh.id] = hh;
    });
    return map;
  }

  function getCharacterById(id) {
    return (state.data.characters || []).find((c) => c.id === id) || null;
  }

  function getSeasonEntry(character, seasonId = state.activeSeason) {
    if (!character || !character.seasons) return null;
    return character.seasons[String(seasonId)] || null;
  }

  function isSeasonAvailable(seasonObj) {
    if (seasonObj.available === true) return true;
    return (state.data.characters || []).some((c) => Boolean(getSeasonEntry(c, seasonObj.id)));
  }

  function resolveVersionedField(entries, epNum, fallback) {
    if (!Array.isArray(entries) || entries.length === 0) return fallback;
    let resolved = fallback;
    let latestEp = -Infinity;
    entries.forEach((item) => {
      const itemEp = Number(item.episode) || 1;
      if (itemEp <= epNum && itemEp >= latestEp) {
        latestEp = itemEp;
        resolved = item.value;
      }
    });
    return resolved;
  }

  /**
   * Resolves a character's spoiler-free state for the active season and episode.
   * Returns null if the character has not yet appeared by `epNum`.
   */
  function resolveCharacterState(
    character,
    seasonId = state.activeSeason,
    epNum = getActiveEpisode(seasonId)
  ) {
    const entry = getSeasonEntry(character, seasonId);
    if (!entry) return null;

    const introducedEpisode = Number(entry.introducedEpisode) || 1;
    if (epNum < introducedEpisode) return null;

    const displayName = resolveVersionedField(
      entry.nameByEpisode,
      epNum,
      entry.name || character.name
    );

    const household = resolveVersionedField(
      entry.householdByEpisode,
      epNum,
      entry.household || character.household
    );

    const role = resolveVersionedField(
      entry.roleByEpisode,
      epNum,
      entry.role || character.role || ''
    );

    const allUpdates = Array.isArray(entry.updates) ? entry.updates : [];
    const unlockedUpdates = allUpdates
      .filter((u) => (Number(u.episode) || 1) <= epNum)
      .sort((a, b) => (Number(a.episode) || 1) - (Number(b.episode) || 1));

    const hasFutureUpdates = allUpdates.some((u) => (Number(u.episode) || 1) > epNum);

    // Status progresses to the most recent unlocked update that provides a status
    let status = entry.status || '';
    for (let i = unlockedUpdates.length - 1; i >= 0; i -= 1) {
      if (unlockedUpdates[i].status) {
        status = unlockedUpdates[i].status;
        break;
      }
    }

    const isNewInEpisode = introducedEpisode === epNum && epNum > 1;
    const isUpdatedInEpisode =
      !isNewInEpisode && epNum > 1 && unlockedUpdates.some((u) => Number(u.episode) === epNum);

    return {
      character,
      entry,
      introducedEpisode,
      displayName,
      household,
      role,
      status,
      bio: entry.bio || '',
      unlockedUpdates,
      hasFutureUpdates,
      isNewInEpisode,
      isUpdatedInEpisode
    };
  }

  function getVisibleCharacters(
    seasonId = state.activeSeason,
    epNum = getActiveEpisode(seasonId)
  ) {
    const results = [];
    (state.data.characters || []).forEach((char) => {
      const resolved = resolveCharacterState(char, seasonId, epNum);
      if (resolved) results.push(resolved);
    });
    return results;
  }

  function getTotalSeasonCastCount(seasonId = state.activeSeason) {
    return (state.data.characters || []).filter((c) => Boolean(getSeasonEntry(c, seasonId))).length;
  }

  function resolveRelationshipAtEpisode(rel, epNum) {
    const fromEp = Number(rel.fromEpisode) || 1;
    if (epNum < fromEp) return null;
    if (rel.untilEpisode && epNum > Number(rel.untilEpisode)) return null;

    if (Array.isArray(rel.states) && rel.states.length > 0) {
      let chosen = null;
      let latestEp = -Infinity;
      rel.states.forEach((st) => {
        const stEp = Number(st.episode) || 1;
        if (stEp <= epNum && stEp >= latestEp) {
          latestEp = stEp;
          chosen = st;
        }
      });
      if (!chosen) return null;
      return {
        target: rel.target,
        type: chosen.type || rel.type || 'Connection',
        note: chosen.note !== undefined ? chosen.note : rel.note || '',
        updatedInEpisode: latestEp === epNum && epNum > 1
      };
    }

    return {
      target: rel.target,
      type: rel.type || 'Connection',
      note: rel.note || '',
      updatedInEpisode: fromEp === epNum && epNum > 1
    };
  }

  /**
   * Builds a deduplicated, spoiler-free list of relationships for a character
   * as of `(seasonId, epNum)`. Never reveals targets or notes from future episodes.
   */
  function getCharacterRelationships(
    characterId,
    seasonId = state.activeSeason,
    epNum = getActiveEpisode(seasonId)
  ) {
    const character = getCharacterById(characterId);
    const resolvedSelf = resolveCharacterState(character, seasonId, epNum);
    if (!resolvedSelf) return [];

    const byTarget = new Map();
    const explicit = Array.isArray(resolvedSelf.entry.relationships)
      ? resolvedSelf.entry.relationships
      : [];

    explicit.forEach((rel) => {
      const targetChar = getCharacterById(rel.target);
      if (!targetChar || !resolveCharacterState(targetChar, seasonId, epNum)) return;
      const resolvedRel = resolveRelationshipAtEpisode(rel, epNum);
      if (!resolvedRel) return;
      byTarget.set(rel.target, resolvedRel);
    });

    // Discover reverse connections if another visible character links to characterId at or before epNum
    getVisibleCharacters(seasonId, epNum).forEach((otherResolved) => {
      const other = otherResolved.character;
      if (other.id === characterId || byTarget.has(other.id)) return;
      const reverseMatch = (otherResolved.entry.relationships || []).find(
        (r) => r.target === characterId
      );
      if (!reverseMatch) return;
      const resolvedRev = resolveRelationshipAtEpisode(reverseMatch, epNum);
      if (!resolvedRev) return;
      byTarget.set(other.id, {
        target: other.id,
        type: resolvedRev.type || 'Connected',
        note: resolvedRev.note || '',
        updatedInEpisode: resolvedRev.updatedInEpisode
      });
    });

    return Array.from(byTarget.values());
  }

  function hasFutureRelationshipChanges(characterId, seasonId, epNum) {
    const character = getCharacterById(characterId);
    const entry = getSeasonEntry(character, seasonId);
    if (!entry || !Array.isArray(entry.relationships)) return false;

    return entry.relationships.some((rel) => {
      if ((Number(rel.fromEpisode) || 1) > epNum) return true;
      if (Array.isArray(rel.states)) {
        return rel.states.some((st) => (Number(st.episode) || 1) > epNum);
      }
      return false;
    });
  }

  function getFilteredCharacters() {
    const query = state.searchQuery.trim().toLowerCase();
    const hhMap = getHouseholdMap();

    return getVisibleCharacters().filter((resolved) => {
      if (state.activeHousehold !== 'all' && resolved.household !== state.activeHousehold) {
        return false;
      }
      if (!query) return true;

      const hh = hhMap[resolved.household];
      const updatesText = resolved.unlockedUpdates.map((u) => u.text).join(' ');
      const haystack = [
        resolved.displayName,
        resolved.character.actor,
        resolved.role,
        hh ? hh.label : '',
        resolved.status,
        resolved.bio,
        updatesText
      ]
        .join(' ')
        .toLowerCase();

      return haystack.includes(query);
    });
  }

  function getInitials(char, displayName) {
    if (char.initials) return char.initials;
    return (displayName || char.name)
      .split(/\s+/)
      .filter((part) => !/^(mr\.|mrs\.|miss|ms\.|chef|dr\.|rev\.|monsieur)$/i.test(part))
      .slice(0, 2)
      .map((part) => part[0])
      .join('')
      .toUpperCase();
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function getNaturalView() {
    const w = window.innerWidth;
    if (w <= IOS_MAX_WIDTH) return 'ios';
    if (w <= IPAD_MAX_WIDTH) return 'ipad';
    return 'laptop';
  }

  function getActiveView() {
    if (window.innerWidth <= IOS_MAX_WIDTH) return 'ios';
    return state.viewOverride || getNaturalView();
  }

  function isMobileViewport() {
    return getActiveView() === 'ios';
  }

  function syncHeaderOffset() {
    if (!dom.appHeader) return;
    const h = Math.ceil(dom.appHeader.getBoundingClientRect().height);
    if (h > 0) {
      document.documentElement.style.setProperty('--header-offset', `${h + 14}px`);
    }
  }

  function applyViewportLayout() {
    const natural = getNaturalView();
    const active = getActiveView();

    document.body.dataset.activeView = active;

    const shouldFrame =
      (active === 'ios' && natural !== 'ios') ||
      (active === 'ipad' && natural === 'laptop');
    document.body.dataset.previewFrame = shouldFrame ? active : 'none';

    if (dom.viewSwitcher) {
      dom.viewSwitcher.querySelectorAll('.view-btn').forEach((btn) => {
        const isCurrent = btn.dataset.view === active;
        btn.classList.toggle('is-active', isCurrent);
        btn.setAttribute('aria-pressed', String(isCurrent));
      });
    }

    if (dom.viewModeIndicator) {
      const labels = { ios: 'iOS View', ipad: 'iPad View', laptop: 'Laptop View' };
      dom.viewModeIndicator.textContent = labels[active] || 'Responsive View';
    }

    if (active !== 'ios' && state.sheetOpen) {
      closeSheet();
    }

    requestAnimationFrame(syncHeaderOffset);
  }

  /* ------------------------------------------------------------------------
     Avatar Markup with Graceful Monogram Fallback
     ------------------------------------------------------------------------ */
  function createAvatarElement(char, hh, displayName, extraClass = '') {
    const wrapper = document.createElement('div');
    wrapper.className = `avatar ${extraClass}`.trim();
    const fallbackBg = char.color || (hh ? hh.color : '#252a38');
    const ringColor = extraClass.includes('detail-avatar') ? '#d4af37' : '#9e8229';
    wrapper.style.setProperty('--avatar-bg', fallbackBg);
    wrapper.style.setProperty('--avatar-ring', ringColor);

    const monogram = document.createElement('span');
    monogram.className = 'avatar-monogram';
    monogram.setAttribute('aria-hidden', 'true');
    monogram.textContent = getInitials(char, displayName);

    const img = document.createElement('img');
    img.className = 'avatar-img';
    img.src = `images/${char.id}.png`;
    img.alt = displayName || char.name;
    img.loading = 'lazy';
    img.decoding = 'async';

    img.addEventListener('load', () => {
      img.classList.add('is-loaded');
    });
    img.addEventListener('error', () => {
      img.classList.add('is-missing');
    });

    wrapper.appendChild(monogram);
    wrapper.appendChild(img);
    return wrapper;
  }

  /* ------------------------------------------------------------------------
     Rendering: Seasons, Episode Progress Bar, Filters, Legend, Grid, Dossier
     ------------------------------------------------------------------------ */
  function renderSeasonSwitcher() {
    const seasons = getSeasonsList();
    dom.seasonSwitcher.innerHTML = '';

    seasons.forEach((season) => {
      const available = isSeasonAvailable(season);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'season-btn' + (season.id === state.activeSeason ? ' is-active' : '');
      btn.disabled = !available;
      btn.setAttribute('aria-pressed', String(season.id === state.activeSeason));

      btn.innerHTML = available
        ? escapeHtml(season.label)
        : `${escapeHtml(season.label)} <span class="season-soon-tag">Soon</span>`;

      if (available) {
        btn.addEventListener('click', () => {
          if (state.activeSeason === season.id) return;
          state.activeSeason = season.id;
          saveProgress();

          // Clear selection if selected character isn't visible in the newly chosen season/episode
          if (state.selectedId && !resolveCharacterState(getCharacterById(state.selectedId))) {
            state.selectedId = null;
            closeSheet();
          }

          // On desktop, select default character if none selected
          if (!isMobileViewport() && !state.selectedId) {
            const defaultCharId = state.data.meta && state.data.meta.defaultCharacter;
            if (defaultCharId && resolveCharacterState(getCharacterById(defaultCharId))) {
              state.selectedId = defaultCharId;
            }
          }

          renderAll();
        });
      }

      dom.seasonSwitcher.appendChild(btn);
    });

    const activeSeasonObj = getSeasonObject();
    const activeEp = getActiveEpisode();
    const epObj = getEpisodeObject(activeEp);
    if (activeSeasonObj) {
      const yearPart = activeSeasonObj.year ? ` (${activeSeasonObj.year})` : '';
      const epPart = epObj ? ` · Ep ${epObj.number}: ${epObj.title}` : '';
      dom.seasonSubtitle.textContent = `${activeSeasonObj.label}${yearPart}${epPart}`;
    }
  }

  function renderEpisodeBar() {
    const episodes = getSeasonEpisodes();
    const activeEp = getActiveEpisode();
    const minEp = episodes[0].number;
    const maxEp = episodes[episodes.length - 1].number;

    // Populate Dropdown
    dom.episodeSelect.innerHTML = '';
    episodes.forEach((ep) => {
      const opt = document.createElement('option');
      opt.value = String(ep.number);
      opt.textContent = `Ep ${ep.number} · ${ep.title}`;
      if (ep.number === activeEp) {
        opt.selected = true;
      }
      dom.episodeSelect.appendChild(opt);
    });

    dom.epPrevBtn.disabled = activeEp <= minEp;
    dom.epNextBtn.disabled = activeEp >= maxEp;

    // Populate Individual Episode Pill Buttons
    dom.episodePills.innerHTML = '';
    episodes.forEach((ep) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ep-pill';
      if (ep.number === activeEp) {
        btn.classList.add('is-active');
      } else if (ep.number < activeEp) {
        btn.classList.add('is-watched');
      }
      btn.textContent = `E${ep.number}`;
      btn.title = `Episode ${ep.number}: ${ep.title}`;
      btn.setAttribute('aria-label', `Spoiler-free through Episode ${ep.number}: ${ep.title}`);
      btn.setAttribute('aria-pressed', String(ep.number === activeEp));

      btn.addEventListener('click', () => {
        setActiveEpisode(ep.number);
      });

      dom.episodePills.appendChild(btn);
    });

    // Keep the active episode pill smoothly visible in horizontal scroll on mobile
    const activePill = dom.episodePills.querySelector('.ep-pill.is-active');
    if (activePill && typeof activePill.scrollIntoView === 'function') {
      activePill.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
    }
  }

  function renderHouseholdFilters() {
    const visibleChars = getVisibleCharacters();
    const counts = { all: visibleChars.length };
    visibleChars.forEach((resolved) => {
      counts[resolved.household] = (counts[resolved.household] || 0) + 1;
    });

    const items = [
      { id: 'all', label: 'All Cast', color: '#d4af37', bg: 'rgba(212, 175, 55, 0.18)' },
      ...(state.data.households || [])
    ];

    dom.householdFilters.innerHTML = '';

    items.forEach((item) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.role = 'tab';
      const isActive = state.activeHousehold === item.id;
      btn.className = 'filter-pill' + (isActive ? ' is-active' : '');
      btn.setAttribute('aria-selected', String(isActive));
      btn.style.setProperty('--pill-color', item.accent || item.color);
      btn.style.setProperty('--pill-bg', item.bg);

      btn.innerHTML = `
        <span class="pill-dot" aria-hidden="true"></span>
        <span>${escapeHtml(item.label)}</span>
        <span class="pill-count">${counts[item.id] || 0}</span>
      `;

      btn.addEventListener('click', () => {
        state.activeHousehold = item.id;
        renderHouseholdFilters();
        renderGrid();
      });

      dom.householdFilters.appendChild(btn);
    });
  }

  function renderLegend() {
    dom.householdLegend.innerHTML = '';
    (state.data.households || []).forEach((hh) => {
      const li = document.createElement('li');
      li.className = 'legend-item';
      li.innerHTML = `
        <span class="pill-dot" style="background:${escapeHtml(hh.color)}"></span>
        <span>${escapeHtml(hh.label)}</span>
      `;
      dom.householdLegend.appendChild(li);
    });
  }

  function renderNetworkBanner() {
    if (!state.selectedId) {
      dom.networkBanner.hidden = true;
      return;
    }

    const resolved = resolveCharacterState(getCharacterById(state.selectedId));
    if (!resolved) {
      dom.networkBanner.hidden = true;
      return;
    }

    const rels = getCharacterRelationships(resolved.character.id);
    dom.networkBannerText.innerHTML = `Highlighting <strong>${escapeHtml(resolved.displayName)}</strong> &amp; ${rels.length} ${
      rels.length === 1 ? 'connection' : 'connections'
    }`;
    dom.networkBanner.hidden = false;
  }

  function renderGrid() {
    const filtered = getFilteredCharacters();
    const visibleTotal = getVisibleCharacters().length;
    const seasonTotal = getTotalSeasonCastCount();
    const activeEp = getActiveEpisode();
    const hhMap = getHouseholdMap();

    const hiddenFutureCount = Math.max(0, seasonTotal - visibleTotal);
    const futureSuffix =
      hiddenFutureCount > 0 ? ` · ${hiddenFutureCount} debut later` : '';

    dom.characterCount.textContent =
      filtered.length === visibleTotal
        ? `${visibleTotal} Characters Through Ep ${activeEp}${futureSuffix}`
        : `Showing ${filtered.length} of ${visibleTotal} Characters (Ep ${activeEp})`;

    dom.characterGrid.innerHTML = '';

    if (filtered.length === 0) {
      dom.emptyState.hidden = false;
      dom.characterGrid.classList.remove('has-selection');
      return;
    }

    dom.emptyState.hidden = true;

    // Build relationship map for active network highlighting
    const connectionMap = new Map();
    if (state.selectedId) {
      getCharacterRelationships(state.selectedId).forEach((rel) => {
        connectionMap.set(rel.target, rel);
      });
    }

    const hasSelection = Boolean(state.selectedId);
    dom.characterGrid.classList.toggle('has-selection', hasSelection);

    const fragment = document.createDocumentFragment();

    filtered.forEach((resolved) => {
      const char = resolved.character;
      const hh = hhMap[resolved.household];
      const relCount = getCharacterRelationships(char.id).length;
      const isSelected = char.id === state.selectedId;
      const connection = connectionMap.get(char.id);
      const isConnected = Boolean(connection);

      const card = document.createElement('article');
      card.className = 'character-card';
      card.setAttribute('role', 'listitem');
      card.setAttribute('tabindex', '0');
      card.dataset.id = char.id;
      card.style.setProperty('--card-accent', hh ? hh.accent || hh.color : '#d4af37');

      if (isSelected) {
        card.classList.add('is-selected');
      } else if (isConnected) {
        card.classList.add('is-connected');
      } else if (hasSelection) {
        card.classList.add('is-dimmed');
      }

      // Top-left Episode Debut / Updated badge
      if (resolved.isNewInEpisode) {
        const epTag = document.createElement('span');
        epTag.className = 'card-ep-tag is-new';
        epTag.textContent = `New · Ep ${activeEp}`;
        card.appendChild(epTag);
      } else if (resolved.isUpdatedInEpisode) {
        const epTag = document.createElement('span');
        epTag.className = 'card-ep-tag is-updated';
        epTag.textContent = `Ep ${activeEp}`;
        card.appendChild(epTag);
      }

      // Top-right Selection / Connection ribbon
      if (isSelected) {
        const ribbon = document.createElement('span');
        ribbon.className = 'connection-ribbon';
        ribbon.textContent = 'Selected';
        card.appendChild(ribbon);
      } else if (isConnected) {
        const ribbon = document.createElement('span');
        ribbon.className = 'connection-ribbon';
        ribbon.textContent = connection.type;
        card.appendChild(ribbon);
      }

      card.appendChild(createAvatarElement(char, hh, resolved.displayName));

      const nameEl = document.createElement('h3');
      nameEl.className = 'card-name';
      nameEl.textContent = resolved.displayName;
      card.appendChild(nameEl);

      const roleEl = document.createElement('p');
      roleEl.className = 'card-role';
      roleEl.textContent = char.actor || resolved.role || '';
      card.appendChild(roleEl);

      if (hh) {
        const badge = document.createElement('span');
        badge.className = 'household-badge';
        badge.style.setProperty('--badge-fill', hh.color);
        badge.textContent = hh.shortLabel || hh.label;
        card.appendChild(badge);
      }

      const connMeta = document.createElement('span');
      connMeta.className = 'card-connections-count';
      connMeta.textContent = `${relCount} ${relCount === 1 ? 'connection' : 'connections'}`;
      card.appendChild(connMeta);

      const activate = () => selectCharacter(char.id, { toggleIfSame: true, openDrawer: true });

      card.addEventListener('click', activate);
      card.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          activate();
        }
      });

      fragment.appendChild(card);
    });

    dom.characterGrid.appendChild(fragment);
  }

  function renderDetailPanel() {
    if (!state.selectedId) {
      dom.detailContent.hidden = true;
      dom.detailPlaceholder.hidden = false;
      return;
    }

    const resolved = resolveCharacterState(getCharacterById(state.selectedId));
    if (!resolved) {
      dom.detailContent.hidden = true;
      dom.detailPlaceholder.hidden = false;
      return;
    }

    const char = resolved.character;
    const hhMap = getHouseholdMap();
    const hh = hhMap[resolved.household];
    const rels = getCharacterRelationships(char.id);
    const seasonObj = getSeasonObject();
    const activeEp = getActiveEpisode();
    const episodes = getSeasonEpisodes();
    const maxEp = episodes[episodes.length - 1].number;

    dom.detailPlaceholder.hidden = true;
    dom.detailContent.hidden = false;
    dom.detailContent.innerHTML = '';

    // Header
    const header = document.createElement('div');
    header.className = 'detail-header';
    header.appendChild(createAvatarElement(char, hh, resolved.displayName, 'detail-avatar'));

    const titleGroup = document.createElement('div');
    titleGroup.className = 'detail-title-group';
    titleGroup.innerHTML = `
      <div class="detail-top-row">
        <h2 class="detail-name">${escapeHtml(resolved.displayName)}</h2>
        <button type="button" class="detail-close" id="detailCloseBtn" aria-label="Close character details">&times;</button>
      </div>
      ${resolved.role ? `<p class="detail-role">${escapeHtml(resolved.role)}</p>` : ''}
      <div class="detail-meta-pills">
        ${
          hh
            ? `<span class="household-badge" style="--badge-fill:${escapeHtml(hh.color)}">${escapeHtml(hh.label)}</span>`
            : ''
        }
        ${char.actor ? `<span class="actor-pill">Played by ${escapeHtml(char.actor)}</span>` : ''}
      </div>
    `;
    header.appendChild(titleGroup);
    dom.detailContent.appendChild(header);

    // Bio, Status & Progressive Episode Developments Section
    const bioSection = document.createElement('section');
    bioSection.className = 'detail-section';

    const seasonLabel = seasonObj ? seasonObj.label : `Season ${state.activeSeason}`;
    const bioHeader = `
      <h3 class="detail-section-label">
        <span>${escapeHtml(seasonLabel)} Dossier</span>
        <span>Through Ep ${activeEp}</span>
      </h3>
      ${resolved.status ? `<div class="status-callout">${escapeHtml(resolved.status)}</div>` : ''}
      <p class="detail-bio">${escapeHtml(resolved.bio || 'No biography available for this season yet.')}</p>
    `;
    bioSection.innerHTML = bioHeader;

    // Progressive Episode Timeline (only shows developments <= activeEpisode)
    if (resolved.unlockedUpdates.length > 0) {
      const timelineHeading = document.createElement('h3');
      timelineHeading.className = 'detail-section-label';
      timelineHeading.style.marginTop = '16px';
      timelineHeading.innerHTML = `
        <span>Episode Developments</span>
        <span>${resolved.unlockedUpdates.length} unlocked</span>
      `;
      bioSection.appendChild(timelineHeading);

      const timeline = document.createElement('ol');
      timeline.className = 'story-timeline';

      resolved.unlockedUpdates.forEach((upd) => {
        const epNum = Number(upd.episode) || 1;
        const epObj = getEpisodeObject(epNum);
        const isCurrent = epNum === activeEp;

        const li = document.createElement('li');
        li.className = 'timeline-item' + (isCurrent ? ' is-current' : '');
        li.innerHTML = `
          <div class="timeline-meta">
            <span class="timeline-ep-tag">Ep ${epNum}${epObj ? ` · ${escapeHtml(epObj.title)}` : ''}</span>
            ${isCurrent ? '<span class="timeline-latest-badge">Current Episode</span>' : ''}
          </div>
          <p class="timeline-text">${escapeHtml(upd.text)}</p>
        `;
        timeline.appendChild(li);
      });

      bioSection.appendChild(timeline);
    }

    // Subtle Spoiler-Shield notice if later episodes exist (without leaking what happens!)
    const hasMore =
      activeEp < maxEp &&
      (resolved.hasFutureUpdates || hasFutureRelationshipChanges(char.id, state.activeSeason, activeEp));

    if (hasMore) {
      const shieldNote = document.createElement('div');
      shieldNote.className = 'spoiler-shield-note';
      shieldNote.innerHTML = `
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true">
          <path d="M12 3l7 3v6c0 4.5-3 7.8-7 9-4-1.2-7-4.5-7-9V6l7-3z"></path>
          <path d="M9.2 12.2l1.9 1.9 3.8-4.1"></path>
        </svg>
        <span>Later episode details are hidden. Advance the episode selector as you watch to unlock more.</span>
      `;
      bioSection.appendChild(shieldNote);
    }

    dom.detailContent.appendChild(bioSection);

    // Relationships Section
    const relSection = document.createElement('section');
    relSection.className = 'detail-section';

    const relHeading = document.createElement('h3');
    relHeading.className = 'detail-section-label';
    relHeading.innerHTML = `
      <span>Relationship Network</span>
      <span>${rels.length} linked</span>
    `;
    relSection.appendChild(relHeading);

    const list = document.createElement('ul');
    list.className = 'relationship-list';

    if (rels.length === 0) {
      const emptyLi = document.createElement('li');
      emptyLi.className = 'rel-note';
      emptyLi.textContent = 'No connections revealed through this episode yet.';
      list.appendChild(emptyLi);
    } else {
      rels.forEach((rel) => {
        const targetResolved = resolveCharacterState(getCharacterById(rel.target));
        if (!targetResolved) return;
        const targetChar = targetResolved.character;
        const targetHh = hhMap[targetResolved.household];

        const li = document.createElement('li');
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'relationship-item';

        btn.appendChild(
          createAvatarElement(targetChar, targetHh, targetResolved.displayName, 'rel-mini-avatar')
        );

        const body = document.createElement('div');
        body.className = 'rel-body';
        body.innerHTML = `
          <div class="rel-top">
            <span class="rel-name">${escapeHtml(targetResolved.displayName)}</span>
            <span class="rel-type">${escapeHtml(rel.type)}</span>
          </div>
          ${rel.note ? `<p class="rel-note">${escapeHtml(rel.note)}</p>` : ''}
        `;
        btn.appendChild(body);

        btn.addEventListener('click', () => {
          jumpToCharacter(targetChar.id);
        });

        li.appendChild(btn);
        list.appendChild(li);
      });
    }

    relSection.appendChild(list);
    dom.detailContent.appendChild(relSection);

    // Footer Actions
    const footerActions = document.createElement('div');
    footerActions.className = 'detail-footer-actions';
    footerActions.innerHTML = `
      <button type="button" class="btn-ghost mobile-only" id="peekGridBtn">See Highlighted Grid</button>
      <button type="button" class="btn-gold-outline" id="detailClearNetworkBtn">Clear Selection</button>
    `;
    dom.detailContent.appendChild(footerActions);

    // Wire Detail Panel Buttons
    dom.detailContent.querySelector('#detailCloseBtn').addEventListener('click', () => {
      if (isMobileViewport()) {
        closeSheet();
      } else {
        clearSelection();
      }
    });

    const peekBtn = dom.detailContent.querySelector('#peekGridBtn');
    if (peekBtn) {
      peekBtn.addEventListener('click', () => {
        closeSheet();
      });
    }

    dom.detailContent.querySelector('#detailClearNetworkBtn').addEventListener('click', () => {
      clearSelection();
    });

    dom.detailContent.scrollTop = 0;
  }

  function renderAll() {
    renderSeasonSwitcher();
    renderEpisodeBar();
    renderHouseholdFilters();
    renderLegend();
    renderNetworkBanner();
    renderGrid();
    renderDetailPanel();
    requestAnimationFrame(syncHeaderOffset);
  }

  /* ------------------------------------------------------------------------
     Selection & Mobile Sheet Controls
     ------------------------------------------------------------------------ */
  function selectCharacter(id, { toggleIfSame = false, openDrawer = true } = {}) {
    if (toggleIfSame && state.selectedId === id) {
      if (isMobileViewport() && !state.sheetOpen) {
        openSheet();
      } else {
        clearSelection();
      }
      return;
    }

    state.selectedId = id;
    renderNetworkBanner();
    renderGrid();
    renderDetailPanel();

    if (openDrawer && isMobileViewport()) {
      openSheet();
    }
  }

  function jumpToCharacter(id) {
    const visible = getFilteredCharacters().some((r) => r.character.id === id);
    if (!visible) {
      state.activeHousehold = 'all';
      state.searchQuery = '';
      dom.searchInput.value = '';
      dom.searchClear.hidden = true;
      renderHouseholdFilters();
    }

    selectCharacter(id, { toggleIfSame: false, openDrawer: true });

    if (!isMobileViewport()) {
      const card = dom.characterGrid.querySelector(`.character-card[data-id="${CSS.escape(id)}"]`);
      if (card) {
        card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    }
  }

  function clearSelection() {
    state.selectedId = null;
    closeSheet();
    renderNetworkBanner();
    renderGrid();
    renderDetailPanel();
  }

  function openSheet() {
    if (!isMobileViewport()) return;
    state.sheetOpen = true;
    dom.sheetBackdrop.hidden = false;
    requestAnimationFrame(() => {
      dom.sheetBackdrop.classList.add('is-visible');
      dom.detailPanel.classList.add('is-open');
    });
    document.body.classList.add('sheet-open');
  }

  function closeSheet() {
    state.sheetOpen = false;
    dom.detailPanel.classList.remove('is-open');
    dom.sheetBackdrop.classList.remove('is-visible');
    document.body.classList.remove('sheet-open');
    setTimeout(() => {
      if (!state.sheetOpen) {
        dom.sheetBackdrop.hidden = true;
      }
    }, 240);
  }

  /* ------------------------------------------------------------------------
     Global Event Wiring
     ------------------------------------------------------------------------ */
  function bindEvents() {
    dom.episodeSelect.addEventListener('change', (event) => {
      setActiveEpisode(Number(event.target.value));
    });

    dom.epPrevBtn.addEventListener('click', () => {
      setActiveEpisode(getActiveEpisode() - 1);
    });

    dom.epNextBtn.addEventListener('click', () => {
      setActiveEpisode(getActiveEpisode() + 1);
    });

    dom.searchInput.addEventListener('input', (event) => {
      state.searchQuery = event.target.value;
      dom.searchClear.hidden = state.searchQuery.length === 0;
      renderGrid();
    });

    dom.searchClear.addEventListener('click', () => {
      state.searchQuery = '';
      dom.searchInput.value = '';
      dom.searchClear.hidden = true;
      dom.searchInput.focus();
      renderGrid();
    });

    dom.resetFiltersBtn.addEventListener('click', () => {
      state.activeHousehold = 'all';
      state.searchQuery = '';
      dom.searchInput.value = '';
      dom.searchClear.hidden = true;
      renderHouseholdFilters();
      renderGrid();
    });

    dom.clearSelectionBtn.addEventListener('click', clearSelection);
    dom.reopenDetailBtn.addEventListener('click', openSheet);
    dom.sheetBackdrop.addEventListener('click', closeSheet);

    // Swipe-down gesture on iOS bottom sheet handle bar
    if (dom.sheetHandleBar) {
      let touchStartY = null;
      dom.sheetHandleBar.addEventListener(
        'touchstart',
        (event) => {
          touchStartY = event.touches[0].clientY;
        },
        { passive: true }
      );
      dom.sheetHandleBar.addEventListener(
        'touchend',
        (event) => {
          if (touchStartY === null) return;
          const deltaY = event.changedTouches[0].clientY - touchStartY;
          touchStartY = null;
          if (deltaY > 40 && state.sheetOpen) {
            closeSheet();
          }
        },
        { passive: true }
      );
    }

    // Device View Switcher (iOS / iPad / Laptop)
    if (dom.viewSwitcher) {
      dom.viewSwitcher.querySelectorAll('.view-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const targetView = btn.dataset.view;
          const natural = getNaturalView();
          state.viewOverride = targetView === natural ? null : targetView;
          applyViewportLayout();
          if (targetView !== 'ios' && !state.selectedId && state.data) {
            const defaultCharId = state.data.meta && state.data.meta.defaultCharacter;
            if (defaultCharId && resolveCharacterState(getCharacterById(defaultCharId))) {
              selectCharacter(defaultCharId, { toggleIfSame: false, openDrawer: false });
            }
          }
        });
      });
    }

    document.addEventListener('keydown', (event) => {
      const tag = document.activeElement ? document.activeElement.tagName : '';
      const isTyping = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

      if (event.key === '/' && !isTyping) {
        event.preventDefault();
        dom.searchInput.focus();
      } else if (event.key === '[' && !isTyping) {
        setActiveEpisode(getActiveEpisode() - 1);
      } else if (event.key === ']' && !isTyping) {
        setActiveEpisode(getActiveEpisode() + 1);
      } else if (event.key === 'Escape') {
        if (state.sheetOpen) {
          closeSheet();
        } else if (state.selectedId) {
          clearSelection();
        }
      }
    });

    window.addEventListener('resize', () => {
      applyViewportLayout();
    });
  }

  /* ------------------------------------------------------------------------
     Bootstrap
     ------------------------------------------------------------------------ */
  async function init() {
    applyViewportLayout();
    bindEvents();

    try {
      state.data = await loadData();
      const saved = loadSavedProgress();

      const defaultSeason = (state.data.meta && state.data.meta.defaultSeason) || '1';
      if (
        saved &&
        saved.activeSeason &&
        getSeasonObject(saved.activeSeason) &&
        isSeasonAvailable(getSeasonObject(saved.activeSeason))
      ) {
        state.activeSeason = String(saved.activeSeason);
      } else {
        state.activeSeason = String(defaultSeason);
      }

      if (saved && saved.episodeBySeason && typeof saved.episodeBySeason === 'object') {
        state.episodeBySeason = { ...saved.episodeBySeason };
      }

      // Pre-select default character on desktop so the sticky dossier is populated immediately
      const defaultCharId = state.data.meta && state.data.meta.defaultCharacter;
      if (!isMobileViewport() && defaultCharId && resolveCharacterState(getCharacterById(defaultCharId))) {
        state.selectedId = defaultCharId;
      }

      if (dom.dataModeIndicator) {
        dom.dataModeIndicator.textContent =
          state.dataSource === 'json'
            ? 'Loaded from data/characters.json'
            : 'Offline / Local Mode (data/characters.js)';
      }

      renderAll();
    } catch (error) {
      dom.characterCount.textContent = 'Unable to load cast data';
      dom.characterGrid.innerHTML = `
        <div class="empty-state" style="grid-column: 1 / -1;">
          <p class="empty-title">Could not load character data</p>
          <p class="empty-copy">${escapeHtml(error.message)}</p>
        </div>
      `;
    }
  }

  init();
})();
