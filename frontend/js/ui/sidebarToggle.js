// Collapsible sidebar: a ☰ button inside the sidebar header collapses it
// (slides to zero width via CSS, see .sidebar.collapsed in main.css); a
// second ☰ button fixed to the top-left corner appears in its place to
// reopen it, since the in-sidebar one disappears along with everything
// else once collapsed. Purely a local display preference — remembered in
// localStorage (not the server) so it survives a refresh, but defaults to
// open on a genuinely first visit or if storage isn't available at all.
(function () {
  window.App = window.App || {};

  const STORAGE_KEY = 'ffDraftAid.sidebarOpen';

  function loadOpen() {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      return stored === null ? true : stored === 'true';
    } catch (e) {
      return true; // private browsing / storage disabled — just default open
    }
  }

  function apply(open) {
    document.getElementById('sidebar').classList.toggle('collapsed', !open);
    document.getElementById('sidebar-open-btn').hidden = open;
    // The fixed open button sits right where the main content's top-left
    // corner would otherwise start (stats bar, etc.) — this class gives
    // #main-area room to clear it. See main.css.
    document.getElementById('app').classList.toggle('sidebar-collapsed', !open);
  }

  function setOpen(open) {
    try { localStorage.setItem(STORAGE_KEY, String(open)); } catch (e) { /* non-fatal */ }
    apply(open);
  }

  function wireEvents() {
    document.getElementById('sidebar-close-btn').addEventListener('click', () => setOpen(false));
    document.getElementById('sidebar-open-btn').addEventListener('click', () => setOpen(true));
    apply(loadOpen());
  }

  App.ui = App.ui || {};
  App.ui.sidebarToggle = { wireEvents };
})();
