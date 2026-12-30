/* ==========================================================================
   The Gilded Age Explorer — Application Logic
   Zero-build static ES5/ES6+ vanilla JS, works on GitHub Pages AND file://
   ========================================================================== */

(function () {
  'use strict';

  const IOS_MAX_WIDTH = 767;
  const IPAD_MAX_WIDTH = 1179;

  const state = {
    data: null,
    activeSeason: '1',
    activeHousehold: 'all',
    searchQuery: '',
    selectedId: null,
    sheetOpen: false,
    viewOverride: null, // null = auto-detect ('ios' | 'ipad' | 'laptop')
    dataSource: 'fallback'
  };

  // Cached DOM references
  const dom = {
    seasonSubtitle: document.getElementById('seasonSubtitle'),
    seasonSwitcher: document.getElementById('seasonSwitcher'),
    viewSwitcher: document.getElementById('viewSwitcher'),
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
     Data Loading (JSON over HTTP/GitHub Pages, automatic JS fallback on file://)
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
     Data Helpers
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
    // Auto-activate a season as soon as any character has data for it
    return (state.data.characters || []).some((c) => Boolean(getSeasonEntry(c, seasonObj.id)));
  }

  function getSeasonCharacters(seasonId = state.activeSeason) {
    return (state.data.characters || []).filter((c) => Boolean(getSeasonEntry(c, seasonId)));
  }

  /**
   * Builds a deduplicated list of relationships for a character in the active season.
   * Combines explicit outgoing relationships AND reverse links from other characters,
   * so adding a link on one side still lights up the full network automatically.
   */
  function getCharacterRelationships(characterId, seasonId = state.activeSeason) {
    const character = getCharacterById(characterId);
    const entry = getSeasonEntry(character, seasonId);
    if (!entry) return [];

    const byTarget = new Map();
    const explicit = Array.isArray(entry.relationships) ? entry.relationships : [];

    explicit.forEach((rel) => {
      const targetChar = getCharacterById(rel.target);
      if (!targetChar || !getSeasonEntry(targetChar, seasonId)) return;
      byTarget.set(rel.target, {
        target: rel.target,
        type: rel.type || 'Connection',
        note: rel.note || ''
      });
    });

    // Discover reverse connections if another character points to characterId
    getSeasonCharacters(seasonId).forEach((other) => {
      if (other.id === characterId || byTarget.has(other.id)) return;
      const otherEntry = getSeasonEntry(other, seasonId);
      const reverseMatch = (otherEntry.relationships || []).find((r) => r.target === characterId);
      if (reverseMatch) {
        byTarget.set(other.id, {
          target: other.id,
          type: reverseMatch.type || 'Connected',
          note: reverseMatch.note || ''
        });
      }
    });

    return Array.from(byTarget.values());
  }

  function getFilteredCharacters() {
    const query = state.searchQuery.trim().toLowerCase();
    const hhMap = getHouseholdMap();

    return getSeasonCharacters().filter((char) => {
      if (state.activeHousehold !== 'all' && char.household !== state.activeHousehold) {
        return false;
      }
      if (!query) return true;

      const entry = getSeasonEntry(char);
      const hh = hhMap[char.household];
      const haystack = [
        char.name,
        char.actor,
        char.role,
        hh ? hh.label : '',
        entry ? entry.status : '',
        entry ? entry.bio : ''
      ]
        .join(' ')
        .toLowerCase();

      return haystack.includes(query);
    });
  }

  function getInitials(char) {
    if (char.initials) return char.initials;
    return char.name
      .split(/\s+/)
      .filter((part) => !/^(mr\.|mrs\.|miss|ms\.|chef|dr\.)$/i.test(part))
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
    // On actual phones (< 768px), always stay in native iOS view
    if (window.innerWidth <= IOS_MAX_WIDTH) return 'ios';
    return state.viewOverride || getNaturalView();
  }

  function isMobileViewport() {
    return getActiveView() === 'ios';
  }

  function applyViewportLayout() {
    const natural = getNaturalView();
    const active = getActiveView();

    document.body.dataset.activeView = active;

    // Only wrap in a simulated device frame when viewing a smaller form factor on a larger screen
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

    // Close mobile sheet cleanly when switching into iPad or Laptop split-view
    if (active !== 'ios' && state.sheetOpen) {
      closeSheet();
    }
  }

  /* ------------------------------------------------------------------------
     Avatar Markup with Graceful Monogram Fallback
     ------------------------------------------------------------------------ */
  function createAvatarElement(char, hh, extraClass = '') {
    const wrapper = document.createElement('div');
    wrapper.className = `avatar ${extraClass}`.trim();
    const fallbackBg = char.color || (hh ? hh.color : '#252a38');
    const ringColor = extraClass.includes('detail-avatar') ? '#d4af37' : '#9e8229';
    wrapper.style.setProperty('--avatar-bg', fallbackBg);
    wrapper.style.setProperty('--avatar-ring', ringColor);

    const monogram = document.createElement('span');
    monogram.className = 'avatar-monogram';
    monogram.setAttribute('aria-hidden', 'true');
    monogram.textContent = getInitials(char);

    const img = document.createElement('img');
    img.className = 'avatar-img';
    img.src = `images/${char.id}.png`;
    img.alt = char.name;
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
     Rendering: Seasons, Filters, Legend, Grid, Banner, Detail Panel
     ------------------------------------------------------------------------ */
  function renderSeasonSwitcher() {
    const seasons = (state.data.meta && state.data.meta.seasons) || [];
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
          // Clear selection if selected character isn't in the newly chosen season
          if (state.selectedId && !getSeasonEntry(getCharacterById(state.selectedId), season.id)) {
            state.selectedId = null;
            closeSheet();
          }
          renderAll();
        });
      }

      dom.seasonSwitcher.appendChild(btn);
    });

    const activeSeasonObj = seasons.find((s) => s.id === state.activeSeason);
    if (activeSeasonObj) {
      dom.seasonSubtitle.textContent =
        activeSeasonObj.subtitle || `${activeSeasonObj.label} · ${activeSeasonObj.year || ''}`;
    }
  }

  function renderHouseholdFilters() {
    const seasonChars = getSeasonCharacters();
    const counts = { all: seasonChars.length };
    seasonChars.forEach((c) => {
      counts[c.household] = (counts[c.household] || 0) + 1;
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

    const selected = getCharacterById(state.selectedId);
    if (!selected) {
      dom.networkBanner.hidden = true;
      return;
    }

    const rels = getCharacterRelationships(selected.id);
    dom.networkBannerText.innerHTML = `Highlighting <strong>${escapeHtml(selected.name)}</strong> &amp; ${rels.length} ${
      rels.length === 1 ? 'connection' : 'connections'
    }`;
    dom.networkBanner.hidden = false;
  }

  function renderGrid() {
    const filtered = getFilteredCharacters();
    const totalSeason = getSeasonCharacters().length;
    const hhMap = getHouseholdMap();

    dom.characterCount.textContent =
      filtered.length === totalSeason
        ? `${totalSeason} Characters`
        : `Showing ${filtered.length} of ${totalSeason} Characters`;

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

    filtered.forEach((char) => {
      const hh = hhMap[char.household];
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

      card.appendChild(createAvatarElement(char, hh));

      const nameEl = document.createElement('h3');
      nameEl.className = 'card-name';
      nameEl.textContent = char.name;
      card.appendChild(nameEl);

      const roleEl = document.createElement('p');
      roleEl.className = 'card-role';
      roleEl.textContent = char.actor || char.role || '';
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

    const char = getCharacterById(state.selectedId);
    const entry = getSeasonEntry(char);
    if (!char || !entry) {
      dom.detailContent.hidden = true;
      dom.detailPlaceholder.hidden = false;
      return;
    }

    const hhMap = getHouseholdMap();
    const hh = hhMap[char.household];
    const rels = getCharacterRelationships(char.id);
    const seasonObj = ((state.data.meta && state.data.meta.seasons) || []).find(
      (s) => s.id === state.activeSeason
    );

    dom.detailPlaceholder.hidden = true;
    dom.detailContent.hidden = false;
    dom.detailContent.innerHTML = '';

    // Header
    const header = document.createElement('div');
    header.className = 'detail-header';
    header.appendChild(createAvatarElement(char, hh, 'detail-avatar'));

    const titleGroup = document.createElement('div');
    titleGroup.className = 'detail-title-group';
    titleGroup.innerHTML = `
      <div class="detail-top-row">
        <h2 class="detail-name">${escapeHtml(char.name)}</h2>
        <button type="button" class="detail-close" id="detailCloseBtn" aria-label="Close character details">&times;</button>
      </div>
      ${char.role ? `<p class="detail-role">${escapeHtml(char.role)}</p>` : ''}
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

    // Bio & Season Status Section
    const bioSection = document.createElement('section');
    bioSection.className = 'detail-section';
    bioSection.innerHTML = `
      <h3 class="detail-section-label">
        <span>${escapeHtml(seasonObj ? seasonObj.label : `Season ${state.activeSeason}`)} Dossier</span>
        ${seasonObj && seasonObj.year ? `<span>${escapeHtml(seasonObj.year)}</span>` : ''}
      </h3>
      ${entry.status ? `<div class="status-callout">${escapeHtml(entry.status)}</div>` : ''}
      <p class="detail-bio">${escapeHtml(entry.bio || 'No biography available for this season yet.')}</p>
    `;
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
      emptyLi.textContent = 'No relationships recorded for this season yet.';
      list.appendChild(emptyLi);
    } else {
      rels.forEach((rel) => {
        const targetChar = getCharacterById(rel.target);
        if (!targetChar) return;
        const targetHh = hhMap[targetChar.household];

        const li = document.createElement('li');
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'relationship-item';

        btn.appendChild(createAvatarElement(targetChar, targetHh, 'rel-mini-avatar'));

        const body = document.createElement('div');
        body.className = 'rel-body';
        body.innerHTML = `
          <div class="rel-top">
            <span class="rel-name">${escapeHtml(targetChar.name)}</span>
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
    renderHouseholdFilters();
    renderLegend();
    renderNetworkBanner();
    renderGrid();
    renderDetailPanel();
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
    // If the target character is hidden by the active household/search filter, clear filters so it's visible on the grid
    const visible = getFilteredCharacters().some((c) => c.id === id);
    if (!visible) {
      state.activeHousehold = 'all';
      state.searchQuery = '';
      dom.searchInput.value = '';
      dom.searchClear.hidden = true;
      renderHouseholdFilters();
    }

    selectCharacter(id, { toggleIfSame: false, openDrawer: true });

    // Scroll the newly selected card gently into view on desktop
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
    // Allow layout frame so CSS opacity transition runs smoothly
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

    // Swipe-down gesture on iOS bottom sheet handle bar for native-like dismissal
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
          // Ensure split-view (iPad/Laptop) has a character displayed if nothing is selected
          if (targetView !== 'ios' && !state.selectedId && state.data) {
            const defaultCharId = state.data.meta && state.data.meta.defaultCharacter;
            if (defaultCharId && getSeasonEntry(getCharacterById(defaultCharId))) {
              selectCharacter(defaultCharId, { toggleIfSame: false, openDrawer: false });
            }
          }
        });
      });
    }

    document.addEventListener('keydown', (event) => {
      if (event.key === '/' && document.activeElement !== dom.searchInput) {
        event.preventDefault();
        dom.searchInput.focus();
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
      state.activeSeason = (state.data.meta && state.data.meta.defaultSeason) || '1';

      // Pre-select the default character (Marian) on desktop so the sticky dossier is populated immediately,
      // while leaving mobile uncluttered on initial load so users see the full portrait grid first.
      const defaultCharId = state.data.meta && state.data.meta.defaultCharacter;
      if (!isMobileViewport() && defaultCharId && getSeasonEntry(getCharacterById(defaultCharId))) {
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
