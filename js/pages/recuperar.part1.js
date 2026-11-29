/* ═══════════════════════════════════════════════
   FLY · recuperar.part1.js (v4.1 — Refined)
   ═══════════════════════════════════════════════ */

const EMAIL_DOMAINS = ['gmail.com', 'outlook.com', 'hotmail.com', 'yahoo.com', 'icloud.com', 'live.com', 'protonmail.com'];

function shakeCard() {
  const card = document.getElementById('authCard');
  if (!card) return;
  card.classList.remove('shake'); void card.offsetWidth; card.classList.add('shake');
}
function pulseSuccess() {
  const card = document.getElementById('authCard');
  if (!card) return;
  card.classList.remove('pulse-success'); void card.offsetWidth; card.classList.add('pulse-success');
}
function haptic(ms = 12) { if (navigator.vibrate) navigator.vibrate(ms); }

function mapAuthError(err) {
  if (!err || !err.message) return 'Algo falhou. Tenta novamente.';
  const m = err.message.toLowerCase();
  if (m.includes('for security purposes') || m.includes('rate limit')) return 'Aguarda um pouco antes de tentar novamente.';
  if (m.includes('user not found')) return 'Não existe conta com este e-mail.';
  if (m.includes('invalid email')) return 'E-mail inválido.';
  if (m.includes('network')) return 'Erro de rede. Verifica a tua ligação.';
  return err.message;
}

function suggestEmailDomain(inputEl, suggestEl) {
  if (!inputEl || !suggestEl) return;
  const val = inputEl.value.trim();
  const atIdx = val.indexOf('@');
  if (atIdx === -1 || atIdx === val.length - 1) { suggestEl.classList.remove('show'); return; }
  const local = val.slice(0, atIdx);
  const domain = val.slice(atIdx + 1).toLowerCase();
  const matches = EMAIL_DOMAINS.filter(d => d.startsWith(domain) && d !== domain);
  if (matches.length === 0 || domain === '') { suggestEl.classList.remove('show'); return; }
  const best = matches[0];
  suggestEl.innerHTML = `Quiseste dizer <button type="button">${local}@${best}</button>?`;
  suggestEl.classList.add('show');
  const btn = suggestEl.querySelector('button');
  if (btn) btn.onclick = () => { inputEl.value = `${local}@${best}`; suggestEl.classList.remove('show'); inputEl.focus(); };
}

function setupOffline() {
  const banner = document.getElementById('offlineBanner');
  if (!banner) return;
  const update = () => banner.classList.toggle('show', !navigator.onLine);
  window.addEventListener('online', update);
  window.addEventListener('offline', update);
  update();
}

function startCountdown(seconds, btnEl, wrapEl, progressEl, textEl, secsEl) {
  let remaining = seconds;
  const total = seconds;
  btnEl.disabled = true;
  btnEl.style.opacity = '0.5';
  wrapEl.hidden = false;
  btnEl.querySelector('.btn-text').innerHTML = `<i class="fa-solid fa-hourglass-half"></i> Link enviado`;

  const update = () => {
    const pct = (remaining / total) * 100;
    if (progressEl) progressEl.setAttribute('stroke-dasharray', `${pct} 100`);
    if (textEl) textEl.textContent = remaining;
    if (secsEl) secsEl.textContent = remaining + 's';
  };
  update();

  const iv = setInterval(() => {
    remaining--;
    if (remaining <= 0) {
      clearInterval(iv);
      wrapEl.hidden = true;
      btnEl.disabled = false;
      btnEl.style.opacity = '';
      btnEl.querySelector('.btn-text').innerHTML = 'Reenviar Link <i class="fa-solid fa-rotate-right"></i>';
    } else { update(); }
  }, 1000);
}

// ═══════════════════════════════════════════════
// INIT
// ═══════════════════════════════════════════════

window.addEventListener('DOMContentLoaded', () => {
  setupOffline();
  const emailEl = document.getElementById('recoveryEmail');
  const suggestEl = document.getElementById('recoveryEmailSuggest');
  if (emailEl && suggestEl) {
    emailEl.addEventListener('input', () => suggestEmailDomain(emailEl, suggestEl));
    emailEl.addEventListener('blur', () => setTimeout(() => suggestEl.classList.remove('show'), 150));
  }
});

// ═══════════════════════════════════════════════
// SUBMIT
// ═══════════════════════════════════════════════

const recoveryForm = document.getElementById('recoveryForm');

if (recoveryForm) {
  recoveryForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('recoveryEmail').value.trim();
    const btn = document.getElementById('btnRecover');
    const msg = document.getElementById('message');
    const wrap = document.getElementById('countdownWrap');
    const progressEl = document.getElementById('cdProgress');
    const textEl = document.getElementById('cdText');
    const secsEl = document.getElementById('cdSecs');

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      msg.style.color = 'var(--danger)'; msg.innerText = 'Introduz um e-mail válido.';
      shakeCard(); return;
    }

    if (!navigator.onLine) {
      msg.style.color = 'var(--danger)'; msg.innerText = 'Sem ligação à internet.';
      shakeCard(); return;
    }

    btn.disabled = true;
    btn.classList.add('is-loading');
    btn.querySelector('.btn-text').innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> A enviar...';
    if (msg) msg.innerText = '';
    haptic(10);

    const { error } = await supabaseClient.auth.resetPasswordForEmail(email, {
      redirectTo: 'https://flyoficial-app.pages.dev/redefinir.html'
    });

    btn.classList.remove('is-loading');

    if (error) {
      msg.style.color = 'var(--danger)'; msg.innerText = mapAuthError(error);
      btn.querySelector('.btn-text').innerHTML = 'Enviar Link <i class="fa-solid fa-paper-plane"></i>';
      btn.disabled = false; shakeCard(); return;
    }

    msg.style.color = 'var(--success)'; msg.innerText = 'Link enviado! Verifica a tua caixa de entrada (e a pasta de spam).';
    pulseSuccess(); haptic([10, 40, 10]);

    const steps = document.querySelectorAll('.recovery-timeline .tl-step');
    const lines = document.querySelectorAll('.recovery-timeline .tl-line');
    if (steps[0]) { steps[0].classList.remove('active'); steps[0].classList.add('done'); }
    if (steps[1]) { steps[1].classList.add('active'); }
    if (lines[0]) lines[0].classList.add('done');

    if (wrap && progressEl && textEl && secsEl) {
      startCountdown(60, btn, wrap, progressEl, textEl, secsEl);
    } else {
      // ✅ FIX: Bloqueio de segurança se o botão do countdown falhar
      setTimeout(() => { btn.disabled = false; btn.querySelector('.btn-text').innerHTML = 'Reenviar Link'; }, 60000);
    }
  });
}