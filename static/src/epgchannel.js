let currentEPGChannelName = null;

// module-level cache of channel -> epg_id mappings
let epgMappings = {};

/**
 * Fetches all channel EPG mappings into the module-level cache.
 * Called on page load and after any mapping change.
 * @returns {Promise<void>}
 */
async function loadEPGMappings() {
    try {
        epgMappings = await apiCall('/api/channels/epg-mappings');
    } catch (error) {
        epgMappings = {};
    }
}

/**
 * Returns true if the given channel has an EPG mapping assigned.
 * @param {string} channelName
 * @returns {boolean}
 */
function hasEPGMapping(channelName) {
    return !!epgMappings[channelName];
}

/**
 * Updates the EPG readiness flag and re-renders the channel lists when it
 * changes, so the EPG controls flip between loading and ready states.
 * @param {boolean} ready
 */
function setEPGReady(ready) {
    if (ready === epgReady) return;
    epgReady = ready;
    if (allChannels) renderCurrentPage();
}

/**
 * Opens the EPG channel mapping modal for a channel, loading the
 * current mapping and initializing the search input.
 * @param {string} channelName - Channel to map EPG for
 * @returns {Promise<void>}
 */
async function showEPGChannelModal(channelName) {
    currentEPGChannelName = channelName;
    document.getElementById('epg-channel-modal-title').textContent = `EPG Mapping - ${channelName}`;
    document.getElementById('epg-channel-search').value = '';
    document.getElementById('epg-channel-results').innerHTML = '';
    document.getElementById('epg-channel-current').textContent = 'Loading current mapping...';

    try {
        const mapping = await apiCall(`/api/channels/${encodeURIComponent(channelName)}/epg`);
        renderCurrentEPGMapping(mapping);
    } catch (error) {
        document.getElementById('epg-channel-current').textContent = 'No mapping set';
    }

    showModal('epg-channel-modal');

    // wire up search with debounce after modal is shown
    const searchInput = document.getElementById('epg-channel-search');
    searchInput.oninput = debounceEPGSearch;
    searchInput.focus();

    document.getElementById('clear-epg-channel-btn').onclick = clearEPGChannelMapping;
}

/**
 * Renders the current EPG mapping status in the modal header area.
 * @param {Object} mapping - Mapping object with epg_id and epg_name
 */
function renderCurrentEPGMapping(mapping) {
    const el = document.getElementById('epg-channel-current');
    if (mapping.epg_id) {
        el.innerHTML = `Current mapping: <span class="epg-current-name text-pn-white font-semibold"></span> <span class="epg-current-id text-pn-text-dim"></span><div class="text-xs text-pn-text-dim mt-1 epg-now hidden">Now: <span class="epg-now-title"></span></div>`;
        el.querySelector('.epg-current-name').textContent = mapping.epg_name;
        el.querySelector('.epg-current-id').textContent = `(${mapping.epg_id})`;
        if (mapping.now) {
            el.querySelector('.epg-now-title').textContent = mapping.now;
            el.querySelector('.epg-now').classList.remove('hidden');
        }
    } else {
        el.textContent = 'No mapping set';
    }
}

let epgSearchTimer = null;

/**
 * Debounced handler for the EPG channel search input.
 * Waits 300ms after last keystroke before firing the search.
 */
function debounceEPGSearch() {
    clearTimeout(epgSearchTimer);
    epgSearchTimer = setTimeout(runEPGChannelSearch, 300);
}

/**
 * Fetches fuzzy search results from the EPG index and renders them.
 * @returns {Promise<void>}
 */
async function runEPGChannelSearch() {
    const q = document.getElementById('epg-channel-search').value.trim();
    const resultsEl = document.getElementById('epg-channel-results');

    if (!q) {
        resultsEl.innerHTML = '';
        return;
    }

    resultsEl.innerHTML = '<div class="text-sm text-pn-text-dim">Searching...</div>';

    try {
        const results = await apiCall(`/api/epg/search?q=${encodeURIComponent(q)}`);
        renderEPGSearchResults(results);
    } catch (error) {
        resultsEl.innerHTML = '<div class="text-sm text-pn-danger">Search failed</div>';
    }
}

/**
 * Renders EPG search result rows. Each row shows the channel ID and
 * display names and is clickable to select that mapping.
 * @param {Array<Object>} results - EPGChannel entries from search API
 */
function renderEPGSearchResults(results) {
    const el = document.getElementById('epg-channel-results');

    if (!results || results.length === 0) {
        el.innerHTML = '<div class="text-sm text-pn-text-dim">No results found</div>';
        return;
    }

    el.innerHTML = results.map((ch, i) => {
        const names = (ch.DisplayNames || []).join(', ');
        return `
            <div class="flex justify-between items-center px-3 py-2 bg-pn-input border border-pn-border rounded-pn hover:border-pn-accent cursor-pointer transition-colors epg-result-row"
                data-epg-index="${i}">
                <div>
                    <div class="text-sm font-semibold text-pn-white">${escapeHtml(ch.ID)}</div>
                    <div class="text-xs text-pn-text-dim">${escapeHtml(names)}</div>
                </div>
                <svg class="w-4 h-4 text-pn-text-dim" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7"></path>
                </svg>
            </div>
        `;
    }).join('');

    // store results array for index-based lookup on click
    el._epgResults = results;

    el.onclick = function (e) {
        const row = e.target.closest('.epg-result-row');
        if (!row) return;
        const idx = parseInt(row.dataset.epgIndex, 10);
        const ch = el._epgResults[idx];
        if (ch) selectEPGChannel(ch.ID, (ch.DisplayNames || [''])[0]);
    };
}

/**
 * Saves the selected EPG channel mapping for the current channel.
 * @param {string} epgID - XMLTV channel id value
 * @param {string} epgName - Primary display name
 * @returns {Promise<void>}
 */
async function selectEPGChannel(epgID, epgName) {
    try {
        await apiCall(`/api/channels/${encodeURIComponent(currentEPGChannelName)}/epg`, {
            method: 'POST',
            body: JSON.stringify({ epg_id: epgID, epg_name: epgName })
        });
        showNotification(`EPG mapped to ${epgName} for ${currentEPGChannelName}`, 'success');
        try {
            renderCurrentEPGMapping(await apiCall(`/api/channels/${encodeURIComponent(currentEPGChannelName)}/epg`));
        } catch (error) {
            renderCurrentEPGMapping({ epg_id: epgID, epg_name: epgName });
        }
        document.getElementById('epg-channel-search').value = '';
        document.getElementById('epg-channel-results').innerHTML = '';
    } catch (error) {
        showNotification('Failed to save EPG mapping', 'danger');
    }
}

/**
 * Clears the EPG channel mapping for the current channel after confirmation.
 * @returns {Promise<void>}
 */
async function clearEPGChannelMapping() {
    if (!confirm(`Clear EPG mapping for ${currentEPGChannelName}?`)) return;

    try {
        await apiCall(`/api/channels/${encodeURIComponent(currentEPGChannelName)}/epg`, {
            method: 'DELETE'
        });
        showNotification(`EPG mapping cleared for ${currentEPGChannelName}`, 'success');
        renderCurrentEPGMapping({ epg_id: '', epg_name: '' });
    } catch (error) {
        showNotification('Failed to clear EPG mapping', 'danger');
    }
}