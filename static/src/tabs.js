/**
 * Reads the saved main tab index from the kptv_active_tab cookie.
 * @returns {number} Saved tab index, or 0 when unset
 */
function getActiveTabCookie() {
    const match = document.cookie.match(/(?:^|;\s*)kptv_active_tab=([^;]*)/);
    return match ? (parseInt(decodeURIComponent(match[1]), 10) || 0) : 0;
}

/**
 * Writes the active main tab index to the kptv_active_tab cookie (session lifetime).
 * @param {number} tabIndex
 */
function setActiveTabCookie(tabIndex) {
    document.cookie = `kptv_active_tab=${encodeURIComponent(tabIndex)};path=/`;
}

/**
 * Returns true when the bottom nav "More" menu is currently open.
 * @returns {boolean}
 */
function isMoreMenuOpen() {
    const menu = document.getElementById('bn-more-menu');
    return !!menu && !menu.hidden;
}

/**
 * Opens or closes the bottom nav "More" menu, keeping its button,
 * popover and backdrop in sync.
 * @param {boolean} open - True to open the menu, false to close it
 */
function setMoreMenuOpen(open) {
    const more = document.getElementById('bn-more');
    const menu = document.getElementById('bn-more-menu');
    const backdrop = document.getElementById('bn-backdrop');
    if (!more || !menu || !backdrop) return;

    menu.hidden = !open;
    backdrop.hidden = !open;
    more.setAttribute('aria-expanded', open ? 'true' : 'false');
}

/**
 * Initializes the main navigation tab system, attaching click handlers
 * to all tab buttons (sidebar, bottom nav and "More" menu) and to the
 * source modal sub-tabs. Restores the previously active main tab from
 * the kptv_active_tab cookie and wires up the bottom nav "More" menu.
 */
function initTabs() {
    const tabContents = document.querySelectorAll('.tab-content > div');

    document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.addEventListener('click', () => switchTab(btn.getAttribute('data-tab')));
    });

    document.querySelectorAll('.source-tab-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const tabIndex = btn.getAttribute('data-tab');
            const sourceTabBtns = document.querySelectorAll('.source-tab-btn');
            const sourceTabContents = document.querySelectorAll('.source-tab-content > div');

            sourceTabBtns.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');

            sourceTabContents.forEach(content => content.classList.remove('active'));
            sourceTabContents[tabIndex].classList.add('active');
        });
    });

    document.querySelectorAll('.srctype-tab-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const tabIndex = btn.getAttribute('data-tab');
            const srcTypeBtns = document.querySelectorAll('.srctype-tab-btn');
            const srcTypeContents = document.querySelectorAll('.srctype-tab-content > div');

            srcTypeBtns.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');

            srcTypeContents.forEach(content => content.classList.remove('active'));
            srcTypeContents[tabIndex].classList.add('active');
        });
    });

    const more = document.getElementById('bn-more');
    const menu = document.getElementById('bn-more-menu');
    const backdrop = document.getElementById('bn-backdrop');
    if (more && menu && backdrop) {
        more.addEventListener('click', () => setMoreMenuOpen(!isMoreMenuOpen()));
        backdrop.addEventListener('click', () => setMoreMenuOpen(false));
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && isMoreMenuOpen()) {
                setMoreMenuOpen(false);
                more.focus();
            }
        });
        window.matchMedia('(max-width: 959px) and (orientation: portrait)').addEventListener('change', (e) => {
            if (!e.matches) setMoreMenuOpen(false);
        });
    }

    const savedTab = getActiveTabCookie();
    if (savedTab > 0 && savedTab < tabContents.length) switchTab(savedTab);
}

/**
 * Programmatically switches the active main tab by index, updating the
 * state of every button that shares the tab (sidebar, bottom nav and
 * "More" menu), the content panel visibility and the "More" button.
 * Also closes the "More" menu. Used by tab clicks, the cookie restore
 * and the stat card click handlers.
 * @param {number|string} tabIndex - Zero-based index of the tab to activate
 */
function switchTab(tabIndex) {
    const index = Number(tabIndex);
    const tabContents = document.querySelectorAll('.tab-content > div');
    if (!tabContents[index]) return;

    document.querySelectorAll('.tab-btn').forEach(b => {
        const isActive = Number(b.getAttribute('data-tab')) === index;
        b.classList.toggle('active', isActive);
        if (isActive) {
            b.setAttribute('aria-current', 'page');
        } else {
            b.removeAttribute('aria-current');
        }
    });

    const more = document.getElementById('bn-more');
    if (more) more.classList.toggle('active', !!document.querySelector('.bn-menu-item.active'));
    setMoreMenuOpen(false);

    tabContents.forEach(content => content.classList.remove('active'));
    tabContents[index].classList.add('active');
    setActiveTabCookie(index);
}