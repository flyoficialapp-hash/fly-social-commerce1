/* ═══════════════════════════════════════════════
   FLY · index.part1.js (v4.1 — Refined)
   ═══════════════════════════════════════════════ */

// ═══════════════════════════════════════════════
// UTILITÁRIOS
// ═══════════════════════════════════════════════

function haptic(ms = 12) { if (navigator.vibrate) navigator.vibrate(ms); }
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

function setLoading(btn, isLoading, text = 'A processar...') {
  if (!btn) return;
  const textEl = btn.querySelector('.btn-text');
  if (isLoading) {
    btn.dataset.original = textEl ? textEl.innerHTML : btn.innerHTML;
    if (textEl) textEl.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> ${text}`;
    else btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> ${text}`;
    btn.disabled = true;
    btn.classList.add('is-loading');
  } else {
    if (textEl) textEl.innerHTML = btn.dataset.original;
    else btn.innerHTML = btn.dataset.original;
    btn.disabled = false;
    btn.classList.remove('is-loading');
  }
}

// Mapear erros do Supabase para PT amigável
function mapAuthError(err) {
  if (!err || !err.message) return 'Algo falhou. Tenta novamente.';
  const m = err.message.toLowerCase();
  if (m.includes('invalid login credentials')) return 'E-mail ou palavra-passe incorretos.';
  if (m.includes('email not confirmed')) return 'Confirma o teu e-mail antes de entrar.';
  if (m.includes('user already registered') || m.includes('already registered')) return 'Este e-mail já está registado. Tenta entrar.';
  if (m.includes('password should be at least')) return 'A palavra-passe é demasiado curta.';
  if (m.includes('rate limit') || m.includes('for security purposes')) return 'Demasiadas tentativas. Aguarda um minuto.';
  if (m.includes('invalid email')) return 'E-mail inválido.';
  if (m.includes('network')) return 'Erro de rede. Verifica a tua ligação.';
  if (m.includes('user not found')) return 'Conta não encontrada.';
  return err.message;
}

function debounce(fn, wait) {
  let t; return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), wait); };
}

function setupCapsLock(inputId, warnId) {
  const input = document.getElementById(inputId);
  const warn = document.getElementById(warnId);
  if (!input || !warn) return;
  const check = (e) => {
    if (typeof e.getModifierState === 'function') warn.classList.toggle('show', e.getModifierState('CapsLock'));
  };
  input.addEventListener('keydown', check);
  input.addEventListener('keyup', check);
  input.addEventListener('blur', () => warn.classList.remove('show'));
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

const EMAIL_DOMAINS = ['gmail.com', 'outlook.com', 'hotmail.com', 'yahoo.com', 'icloud.com', 'live.com', 'protonmail.com'];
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

function togglePassword(inputId, iconElement) {
  const input = document.getElementById(inputId);
  if (!input || !iconElement) return;
  if (input.type === 'password') {
    input.type = 'text'; iconElement.classList.replace('fa-eye-slash', 'fa-eye');
    iconElement.setAttribute('aria-label', 'Esconder palavra-passe');
  } else {
    input.type = 'password'; iconElement.classList.replace('fa-eye', 'fa-eye-slash');
    iconElement.setAttribute('aria-label', 'Mostrar palavra-passe');
  }
  haptic(6);
}

function switchAuth(mode) {
  const toggle = document.getElementById('authToggle');
  const tabLogin = document.getElementById('tabLogin');
  const tabRegister = document.getElementById('tabRegister');
  const formLogin = document.getElementById('loginForm');
  const formRegister = document.getElementById('registerForm');
  const title = document.getElementById('authTitle');
  const messageEl = document.getElementById('message');
  if (!toggle || !tabLogin || !tabRegister || !formLogin || !formRegister) return;

  if (mode === 'register') {
    toggle.style.transform = 'translateX(100%)';
    tabRegister.classList.add('active'); tabLogin.classList.remove('active');
    formLogin.classList.remove('active-form'); formRegister.classList.add('active-form');
    if (title) title.innerText = 'Junta-te à Revolução!';
  } else {
    toggle.style.transform = 'translateX(0)';
    tabLogin.classList.add('active'); tabRegister.classList.remove('active');
    formRegister.classList.remove('active-form'); formLogin.classList.add('active-form');
    if (title) title.innerText = 'Bem-vindo de volta!';
  }
  if (messageEl) messageEl.innerText = '';
  haptic(8);
}

// ═══════════════════════════════════════════════
// INIT
// ═══════════════════════════════════════════════

const loginForm = document.getElementById('loginForm');
const registerForm = document.getElementById('registerForm');
const messageEl = document.getElementById('message');

window.addEventListener('DOMContentLoaded', () => {
  setupOffline();

  const params = new URLSearchParams(window.location.search);
  if (params.get('suspended') === '1' && messageEl) {
    messageEl.style.color = 'var(--danger)';
    messageEl.innerText = 'A tua conta foi suspensa. Contacta o suporte.';
    shakeCard();
  }

  const savedEmail = localStorage.getItem('fly_last_email');
  const emailEl = document.getElementById('email');
  if (savedEmail && emailEl) emailEl.value = savedEmail;

  setupCapsLock('password', 'loginCaps');
  setupCapsLock('regPassword', 'regCaps');

  const regPassword = document.getElementById('regPassword');
  const regStrength = document.getElementById('regStrength');
  const regStrengthLabel = document.getElementById('regStrengthLabel');
  const regReqs = document.getElementById('regReqs');
  if (regPassword) {
    regPassword.addEventListener('input', () => {
      updatePasswordStrength(regPassword.value, regStrength, regStrengthLabel);
      updatePasswordReqs(regPassword.value, regReqs);
    });
  }

  const regEmail = document.getElementById('regEmail');
  const regEmailSuggest = document.getElementById('regEmailSuggest');
  if (regEmail) {
    regEmail.addEventListener('input', () => suggestEmailDomain(regEmail, regEmailSuggest));
    regEmail.addEventListener('blur', () => setTimeout(() => regEmailSuggest?.classList.remove('show'), 150));
  }

  const usernameEl = document.getElementById('username');
  const usernameStatus = document.getElementById('usernameStatus');
  if (usernameEl && usernameStatus) {
    const checkUsername = debounce(async (val) => {
      if (!val || val.length < 3) {
        usernameStatus.classList.remove('is-visible', 'is-ok', 'is-error', 'is-loading');
        usernameStatus.textContent = ''; return;
      }
      if (!/^[a-zA-Z0-9_]+$/.test(val)) {
        usernameStatus.classList.add('is-visible', 'is-error');
        usernameStatus.classList.remove('is-ok', 'is-loading');
        usernameStatus.textContent = 'Inválido'; return;
      }
      usernameStatus.classList.add('is-visible', 'is-loading');
      usernameStatus.classList.remove('is-ok', 'is-error');
      usernameStatus.textContent = '...';
      try {
        const { data, error } = await supabaseClient.from('profiles').select('id').eq('username', val).maybeSingle();
        if (error) { usernameStatus.classList.remove('is-visible', 'is-ok', 'is-error', 'is-loading'); usernameStatus.textContent = ''; return; }
        if (data) {
          usernameStatus.classList.add('is-visible', 'is-error');
          usernameStatus.classList.remove('is-ok', 'is-loading');
          usernameStatus.textContent = 'Em uso';
        } else {
          usernameStatus.classList.add('is-visible', 'is-ok');
          usernameStatus.classList.remove('is-error', 'is-loading');
          usernameStatus.textContent = 'Disponível';
        }
      } catch { usernameStatus.classList.remove('is-visible', 'is-ok', 'is-error', 'is-loading'); }
    }, 500);
    usernameEl.addEventListener('input', (e) => checkUsername(e.target.value.trim()));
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
// LOGIN
// ═══════════════════════════════════════════════

if (loginForm) {
  loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('email').value.trim();
    const password = document.getElementById('password').value;
    const remember = document.getElementById('rememberEmail')?.checked;
    const btn = loginForm.querySelector('button[type="submit"]');

    if (!email || !password) {
      messageEl.style.color = 'var(--danger)'; messageEl.innerText = 'Preenche e-mail e palavra-passe.';
      shakeCard(); return;
    }
    if (!navigator.onLine) {
      messageEl.style.color = 'var(--danger)'; messageEl.innerText = 'Sem ligação à internet.';
      shakeCard(); return;
    }

    messageEl.style.color = 'var(--neon-blue)'; messageEl.innerText = 'A entrar...';
    setLoading(btn, true, 'A entrar...');
    haptic(10);

    const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });

    if (error) {
      messageEl.style.color = 'var(--danger)'; messageEl.innerText = mapAuthError(error);
      setLoading(btn, false); shakeCard(); return;
    }

    if (remember) localStorage.setItem('fly_last_email', email);
    else localStorage.removeItem('fly_last_email');

    const { data: profile } = await supabaseClient.from('profiles').select('is_suspended, username').eq('id', data.user.id).single();

    if (profile && profile.is_suspended) {
      await supabaseClient.auth.signOut();
      messageEl.style.color = 'var(--danger)'; messageEl.innerText = 'Conta suspensa. Contacta o suporte.';
      setLoading(btn, false); shakeCard(); return;
    }

    messageEl.innerText = '';
    const overlay = document.getElementById('successOverlay');
    const successName = document.getElementById('successName');
    if (successName) {
      const uname = profile?.username ? `Olá, @${profile.username}!` : 'Olá!';
      successName.textContent = uname;
    }
    overlay?.classList.add('show');
    pulseSuccess(); haptic([10, 40, 10]);
    setTimeout(() => { window.location.href = 'home.html'; }, 1000);
  });
}

// ═══════════════════════════════════════════════
// REGISTO
// ═══════════════════════════════════════════════

if (registerForm) {
  registerForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const username = document.getElementById('username').value.trim();
    const email = document.getElementById('regEmail').value.trim();
    const password = document.getElementById('regPassword').value;
    const terms = document.getElementById('regTerms').checked;
    const honeypot = document.getElementById('honeypot').value;
    const btn = registerForm.querySelector('button[type="submit"]');

    if (honeypot) { messageEl.style.color = 'var(--danger)'; messageEl.innerText = 'Erro de validação.'; shakeCard(); return; }
    if (!username || username.length < 3) { messageEl.style.color = 'var(--danger)'; messageEl.innerText = 'O nome de utilizador deve ter pelo menos 3 caracteres.'; shakeCard(); return; }
    if (!/^[a-zA-Z0-9_]+$/.test(username)) { messageEl.style.color = 'var(--danger)'; messageEl.innerText = 'Usa apenas letras, números e _ no username.'; shakeCard(); return; }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { messageEl.style.color = 'var(--danger)'; messageEl.innerText = 'Introduz um e-mail válido.'; shakeCard(); return; }
    if (!password || password.length < 6) { messageEl.style.color = 'var(--danger)'; messageEl.innerText = 'A palavra-passe deve ter pelo menos 6 caracteres.'; shakeCard(); return; }
    if (!terms) { messageEl.style.color = 'var(--danger)'; messageEl.innerText = 'Aceita os Termos para continuar.'; shakeCard(); return; }
    if (!navigator.onLine) { messageEl.style.color = 'var(--danger)'; messageEl.innerText = 'Sem ligação à internet.'; shakeCard(); return; }

    messageEl.style.color = 'var(--neon-blue)'; messageEl.innerText = 'A criar conta...';
    setLoading(btn, true, 'A criar conta...');
    haptic(10);

    const { data: authData, error: authError } = await supabaseClient.auth.signUp({
      email, password,
      options: { data: { username }, emailRedirectTo: `${window.location.origin}/home.html` }
    });

    if (authError) {
      messageEl.style.color = 'var(--danger)'; messageEl.innerText = mapAuthError(authError);
      setLoading(btn, false); shakeCard(); return;
    }

    // ✅ FIX: Supabase devolve user com identities vazias se o email já existir (por segurança)
    if (authData?.user && authData.user.identities && authData.user.identities.length === 0) {
      messageEl.style.color = 'var(--danger)'; messageEl.innerText = 'Este e-mail já está registado. Tenta entrar.';
      setLoading(btn, false); shakeCard(); return;
    }

    if (authData?.user && !authData.session) {
      messageEl.style.color = 'var(--success)'; messageEl.innerText = 'Conta criada! Verifica o teu e-mail para confirmar.';
      pulseSuccess();
      setLoading(btn, false);
      btn.querySelector('.btn-text').innerHTML = '<i class="fa-solid fa-envelope-circle-check"></i> Verifica o email';
      btn.disabled = true;
      haptic([10, 40, 10]);
      return;
    }

    messageEl.style.color = 'var(--success)'; messageEl.innerText = 'Conta criada com sucesso! A entrar...';
    pulseSuccess(); haptic([10, 40, 10]);
    setTimeout(() => { window.location.href = 'home.html'; }, 1200);
  });
}