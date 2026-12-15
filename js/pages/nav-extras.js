/* ═══════════════════════════════════════════════
   FLY · NAV EXTRAS v1.0
   - Long-press no "+" (menu rápido)
   - Haptic feedback
   - Scroll-to-top no Início
   ═══════════════════════════════════════════════ */

(function() {
  'use strict';

  function haptic(ms = 8) {
    if (navigator.vibrate) navigator.vibrate(ms);
  }

  // ─── Long-press no botão "+" ───
  let longPressTimer = null;
  let didLongPress = false;
  let lastLongPressTime = 0;
  const LONG_PRESS_MS = 500;

  function startPress() {
    const now = Date.now();
    // Ignora se houve long-press recente (evita duplicação touch+mouse em iOS)
    if (didLongPress && (now - lastLongPressTime) < 500) return;
    didLongPress = false;
    clearTimeout(longPressTimer);
    longPressTimer = setTimeout(() => {
      didLongPress = true;
      lastLongPressTime = Date.now();
      haptic(25);
      openQuickCreateMenu();
    }, LONG_PRESS_MS);
  }

  function cancelPress() {
    clearTimeout(longPressTimer);
    longPressTimer = null;
  }

  // ─── Quick create menu ───
  function openQuickCreateMenu() {
    const modal = document.getElementById('quickCreateMenu');
    if (modal) modal.style.display = 'flex';
  }

  function closeQuickCreateMenu(event) {
    if (event && event.target !== event.currentTarget) return;
    const modal = document.getElementById('quickCreateMenu');
    if (modal) modal.style.display = 'none';
  }

  function quickCreate(type) {
    closeQuickCreateMenu();
    haptic(12);
    switch (type) {
      case 'post':
        if (typeof openModal === 'function') openModal();
        break;
      case 'story':
        window.location.href = 'momentos.html';
        break;
      case 'live':
        window.location.href = 'live.html?role=host';
        break;
      case 'duel':
        window.location.href = 'criar_duelo.html';
        break;
    }
  }

  // ─── Handle create button click ───
  window.handleCreateClick = function(e) {
    if (didLongPress) {
      e.preventDefault();
      e.stopPropagation();
      didLongPress = false;
      return false;
    }
    haptic(8);
    if (typeof openModal === 'function') openModal();
    return true;
  };

  // ─── Handle Início click (scroll-to-top se já estiver na Home) ───
  window.handleInicioClick = function(e) {
    haptic(8);
    if (window.location.pathname.includes('home.html')) {
      e.preventDefault();
      const feed = document.getElementById('feedContainer');
      if (feed) feed.scrollTo({ top: 0, behavior: 'smooth' });
      return false;
    }
    return true;
  };

  // ─── Init ───
  function init() {
    // Long-press no botão +
    const btn = document.querySelector('.create-btn-wrapper');
    if (btn) {
      btn.addEventListener('touchstart', startPress, { passive: true });
      btn.addEventListener('touchend', cancelPress);
      btn.addEventListener('touchcancel', cancelPress);
      btn.addEventListener('touchmove', cancelPress, { passive: true });
      btn.addEventListener('mousedown', startPress);
      btn.addEventListener('mouseup', cancelPress);
      btn.addEventListener('mouseleave', cancelPress);

      // Acessibilidade: teclado
      btn.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          haptic(8);
          if (typeof openModal === 'function') openModal();
        }
      });
    }

    // Haptic em todos os nav items
    document.querySelectorAll('.nav-item-new').forEach(item => {
      if (item.classList.contains('create-btn-wrapper')) return;
      item.addEventListener('touchstart', () => haptic(6), { passive: true });
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  // Expose globals
  window.openQuickCreateMenu = openQuickCreateMenu;
  window.closeQuickCreateMenu = closeQuickCreateMenu;
  window.quickCreate = quickCreate;
})();