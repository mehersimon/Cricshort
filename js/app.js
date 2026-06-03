/* ================================================================
   app.js – Main Application Controller for CricShort
   Handles screen navigation, modal, toast, PWA registration
================================================================ */

/* ──────────────────────────────────────────────────────────────
   MODAL SYSTEM
────────────────────────────────────────────────────────────── */
const Modal = {
  show(title, bodyHTML) {
    document.getElementById('modal-title').textContent = title;
    document.getElementById('modal-body').innerHTML    = bodyHTML;
    document.getElementById('modal-overlay').style.display = 'flex';
    // prevent scroll bleed
    document.body.style.overflow = 'hidden';
  },
  hide() {
    document.getElementById('modal-overlay').style.display = 'none';
    document.body.style.overflow = '';
  },
};

/* Tap outside modal to close (only if modal has a cancel-safe context) */
document.getElementById('modal-overlay').addEventListener('click', (e) => {
  if (e.target === document.getElementById('modal-overlay')) {
    // Don't close modals that require selection (next batsman, next bowler)
    // Only close info modals. We check via a data attribute.
    const box = document.getElementById('modal-box');
    if (box.dataset.closeable === 'true') Modal.hide();
  }
});

/* ──────────────────────────────────────────────────────────────
   APP NAVIGATION
────────────────────────────────────────────────────────────── */
const App = {
  screens: ['home','setup','scoring','scorecard','result','history','history-detail'],

  goTo(name) {
    // Hide all screens
    this.screens.forEach(s => {
      const el = document.getElementById('screen-' + s);
      if (el) el.classList.remove('active');
    });
    // Show target
    const target = document.getElementById('screen-' + name);
    if (target) {
      target.classList.add('active');
      target.scrollTop = 0;
    }

    // Screen-specific hooks
    if (name === 'setup') {
      Setup.reset();
    }
    if (name === 'history') {
      History.load();
    }
    if (name === 'scoring') {
      Scorer.refresh();
    }
  },

  toast(msg, duration = 2500) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(App._toastTimer);
    App._toastTimer = setTimeout(() => el.classList.remove('show'), duration);
  },

  _toastTimer: null,
};

/* ──────────────────────────────────────────────────────────────
   ONLINE / OFFLINE BADGE
────────────────────────────────────────────────────────────── */
function updateOnlineStatus() {
  const badge = document.getElementById('offline-badge');
  if (badge) {
    badge.textContent = navigator.onLine ? '' : '📡 Offline Mode';
    badge.style.display = navigator.onLine ? 'none' : '';
  }
}
window.addEventListener('online',  updateOnlineStatus);
window.addEventListener('offline', updateOnlineStatus);
updateOnlineStatus();

/* ──────────────────────────────────────────────────────────────
   SERVICE WORKER REGISTRATION
────────────────────────────────────────────────────────────── */
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js')
      .then(reg => console.log('[CricShort] SW registered:', reg.scope))
      .catch(err => console.warn('[CricShort] SW registration failed:', err));
  });
}

/* ──────────────────────────────────────────────────────────────
   INIT
────────────────────────────────────────────────────────────── */
window.addEventListener('DOMContentLoaded', () => {
  DB.open().then(() => {
    console.log('[CricShort] DB ready');
  }).catch(e => {
    console.error('[CricShort] DB error:', e);
  });
});

/* Prevent accidental browser back navigation during scoring */
history.pushState(null, '', location.href);
window.addEventListener('popstate', () => {
  history.pushState(null, '', location.href);
});
