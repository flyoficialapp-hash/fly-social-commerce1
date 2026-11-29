/* ═══════════════════════════════════════════════
   FLY · redefinir.part1.js (v4.1 — Refined)
   PKCE + Confetti + Checklist + Caps Lock
   ═══════════════════════════════════════════════ */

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
  if (m.includes('should be at least')) return 'A palavra-passe é demasiado curta.';
  if (m.includes('network')) return 'Erro de rede. Verifica a tua ligação.';
  if (m.includes('session')) return 'Sessão expirada. Pede um novo link.';
  return err.message;
}

function togglePassword(inputId, iconElement) {
  const input = document.getElementById(inputId);
  if (!input || !iconElement) return;
  if (input.type === 'password') {
    input.type = 'text'; iconElement.classList.replace('fa-eye-slash', 'fa-eye');
  } else {
    input.type = 'password'; iconElement.classList.replace('fa-eye', 'fa-eye-slash');
  }
  haptic(6);
}

function updatePasswordStrength(password, meterEl, labelEl) {
  if (!meterEl) return;
  let score = 0;
  if (password.length >= 8) score++;
  if (/[A-Z]/.test(password)) score++;
  if (/[0-9]/.test(password)) score++;
  if (/[^A-Za-z0-9]/.test(password)) score++;
  if (password.length === 0) score = 0;
  meterEl.dataset.strength = String(score);
  if (labelEl) {
    const labels = ['Muito fraca', 'Fraca', 'Média', 'Boa', 'Forte'];
    labelEl.textContent = password ? labels[score] : 'Força da palavra-passe';
  }
}

function updatePasswordReqs(password, listEl) {
  if (!listEl) return;
  const reqs = { len: password.length >= 8, upper: /[A-Z]/.test(password), digit: /[0-9]/.test(password), special: /[^A-Za-z0-9]/.test(password) };
  listEl.querySelectorAll('li[data-req]').forEach(li => li.classList.toggle('met', !!reqs[li.dataset.req]));
}

function setupCapsLock(inputId, warnId) {
  const input = document.getElementById(inputId);
  const warn = document.getElementById(warnId);
  if (!input || !warn) return;
  const check = (e) => { if (typeof e.getModifierState === 'function') warn.classList.toggle('show', e.getModifierState('CapsLock')); };
  input.addEventListener('keydown', check);
  input.addEventListener('keyup', check);
  input.addEventListener('blur', () => warn.classList.remove('show'));
}

function setupOffline() {
  const banner = document.getElementById('offlineBanner');
  if (!banner) return;
  const update = () => banner.classList.toggle('show', !navigator.onLine);
  window.addEventListener('online', update);
  window.addEventListener('offline', update);
  update();
}

function fireConfetti() {
  const layer = document.getElementById('confettiLayer');
  if (!layer) return;
  const colors = ['#00ccff', '#0066ff', '#7e22ce', '#fbbf24', '#22c55e', '#ef4444'];
  for (let i = 0; i < 60; i++) {
    const p = document.createElement('div');
    p.className = 'confetti-piece';
    p.style.left = Math.random() * 100 + '%';
    p.style.background = colors[Math.floor(Math.random() * colors.length)];
    p.style.animationDuration = (1.6 + Math.random() * 1.4) + 's';
    p.style.animationDelay = (Math.random() * 0.3) + 's';
    p.style.width = (6 + Math.random() * 8) + 'px';
    p.style.height = (8 + Math.random() * 10) + 'px';
    layer.appendChild(p);
    setTimeout(() => p.remove(), 3500);
  }
}

// ═══════════════════════════════════════════════
// INIT
// ═══════════════════════════════════════════════

window.addEventListener('DOMContentLoaded', () => {
  setupOffline();
  setupCapsLock('newPassword', 'resetCaps');
  const msg = document.getElementById('message');
  let sessionValid = false;

  // Função para ativar o botão
  const enableReset = () => {
    sessionValid = true;
    const btn = document.getElementById('btnReset');
    if (btn) btn.disabled = false;
    if (msg) { msg.style.color = 'var(--success)'; msg.innerText = 'Link validado! Podes criar a tua nova senha.'; }
    pulseSuccess();
  };

  // Escuta mudanças de estado (PKCE intercepta o link)
  supabaseClient.auth.onAuthStateChange((event, session) => {
    if (event === 'PASSWORD_RECOVERY' || (event === 'SIGNED_IN' && session)) enableReset();
  });

  // Verifica se já existe sessão ao carregar
  supabaseClient.auth.getSession().then(({ data }) => {
    if (data.session && !sessionValid) enableReset();
    else if (!data.session && !sessionValid) {
      // Pequeno delay para dar tempo ao PKCE de intercetar o hash
      setTimeout(() => {
        if (!sessionValid) {
          msg.style.color = 'var(--danger)';
          msg.innerText = 'Aviso: Link de recuperação inválido ou expirado. Pede um novo.';
          shakeCard();
        }
      }, 1000);
    }
  });

  // Strength + reqs
  const newPassword = document.getElementById('newPassword');
  const resetStrength = document.getElementById('resetStrength');
  const resetStrengthLabel = document.getElementById('resetStrengthLabel');
  const resetReqs = document.getElementById('resetReqs');
  if (newPassword) {
    newPassword.addEventListener('input', () => {
      updatePasswordStrength(newPassword.value, resetStrength, resetStrengthLabel);
      updatePasswordReqs(newPassword.value, resetReqs);
      const cp = document.getElementById('confirmPassword');
      if (cp && cp.value) validarConfirm();
    });
  }

  // ✅ FIX: Confirm Password com feedback visual (Check / X)
  const confirmPassword = document.getElementById('confirmPassword');
  const confirmStatus = document.getElementById('confirmStatus');
  if (confirmPassword && confirmStatus) {
    confirmPassword.addEventListener('input', validarConfirm);
  }
  function validarConfirm() {
    const pw = document.getElementById('newPassword').value;
    const cp = document.getElementById('confirmPassword').value;
    if (!cp) {
      confirmStatus.classList.remove('is-visible', 'is-ok', 'is-error');
      confirmStatus.innerHTML = '';
      return;
    }
    confirmStatus.classList.add('is-visible');
    if (pw === cp) {
      confirmStatus.classList.remove('is-error');
      confirmStatus.classList.add('is-ok');
      confirmStatus.innerHTML = '<i class="fa-solid fa-check" style="color: var(--success);"></i>';
    } else {
      confirmStatus.classList.remove('is-ok');
      confirmStatus.classList.add('is-error');
      confirmStatus.innerHTML = '<i class="fa-solid fa-xmark" style="color: var(--danger);"></i>';
    }
  }

  document.querySelectorAll('.toggle-password').forEach(el => {
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        const id = el.getAttribute('onclick')?.match(/'([^']+)'/)?.[1];
        if (id) togglePassword(id, el);
      }
    });
  });
});

// ═══════════════════════════════════════════════
// SUBMIT
// ═══════════════════════════════════════════════

document.getElementById('resetForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const newPassword = document.getElementById('newPassword').value;
  const confirmPassword = document.getElementById('confirmPassword').value;
  const btn = document.getElementById('btnReset');
  const msg = document.getElementById('message');
  const originalHTML = btn.innerHTML;

  if (newPassword.length < 6) { msg.style.color = 'var(--danger)'; msg.innerText = 'A senha deve ter pelo menos 6 caracteres.'; shakeCard(); return; }
  if (newPassword !== confirmPassword) { msg.style.color = 'var(--danger)'; msg.innerText = 'As senhas não coincidem.'; shakeCard(); return; }
  if (!navigator.onLine) { msg.style.color = 'var(--danger)'; msg.innerText = 'Sem ligação à internet.'; shakeCard(); return; }

  btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> A guardar...';
  btn.disabled = true;
  btn.classList.add('is-loading');
  haptic(10);

  const { error } = await supabaseClient.auth.updateUser({ password: newPassword });

  if (error) {
    msg.style.color = 'var(--danger)'; msg.innerText = mapAuthError(error);
    btn.innerHTML = originalHTML; btn.disabled = false; btn.classList.remove('is-loading'); shakeCard();
  } else {
    msg.style.color = 'var(--success)'; msg.innerText = 'Senha atualizada com sucesso!';
    pulseSuccess(); fireConfetti(); haptic([10, 40, 10]);
    btn.innerHTML = '<span class="btn-text"><i class="fa-solid fa-check"></i> Concluído</span>';

    document.querySelectorAll('.recovery-timeline .tl-step').forEach(s => { s.classList.remove('active'); s.classList.add('done'); });
    document.querySelectorAll('.recovery-timeline .tl-line').forEach(l => l.classList.add('done'));

    const redirectEl = document.getElementById('redirectCountdown');
    const secsEl = document.getElementById('redirectSecs');
    if (redirectEl && secsEl) {
      redirectEl.hidden = false; let secs = 3; secsEl.textContent = secs;
      const iv = setInterval(() => {
        secs--;
        if (secs <= 0) { clearInterval(iv); window.location.href = 'index.html'; }
        else secsEl.textContent = secs;
      }, 1000);
    } else {
      setTimeout(() => { window.location.href = 'index.html'; }, 2000);
    }
  }
});