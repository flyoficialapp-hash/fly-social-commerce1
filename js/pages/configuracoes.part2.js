let currentUser = null;
const LANGS = [
  { code: 'pt', name: 'Português' }, { code: 'en', name: 'Inglês' }, { code: 'es', name: 'Espanhol' },
  { code: 'fr', name: 'Francês' }, { code: 'de', name: 'Alemão' }, { code: 'it', name: 'Italiano' },
  { code: 'ru', name: 'Russo' }, { code: 'ja', name: 'Japonês' }, { code: 'zh-CN', name: 'Chinês' },
  { code: 'ar', name: 'Árabe' }, { code: 'sw', name: 'Suaíli' }, { code: 'ko', name: 'Coreano' },
  { code: 'nl', name: 'Holandês' }, { code: 'tr', name: 'Turco' }, { code: 'hi', name: 'Hindi' },
  { code: 'af', name: 'Africâner' }, { code: 'sq', name: 'Albanês' }, { code: 'am', name: 'Amárico' },
  { code: 'az', name: 'Azerbaijano' }, { code: 'eu', name: 'Basco' }, { code: 'be', name: 'Bielorrusso' },
  { code: 'bn', name: 'Bengali' }, { code: 'bs', name: 'Bósnio' }, { code: 'bg', name: 'Búlgaro' },
  { code: 'ca', name: 'Catalão' }, { code: 'ceb', name: 'Cebuano' }, { code: 'ny', name: 'Chichewa' },
  { code: 'hr', name: 'Croata' }, { code: 'cs', name: 'Checo' }, { code: 'da', name: 'Dinamarquês' },
  { code: 'eo', name: 'Esperanto' }, { code: 'et', name: 'Estónio' }, { code: 'tl', name: 'Filipino' },
  { code: 'fi', name: 'Finlandês' }, { code: 'ka', name: 'Georgiano' }, { code: 'el', name: 'Grego' },
  { code: 'gu', name: 'Gujarati' }, { code: 'ht', name: 'Crioulo Haitiano' }, { code: 'he', name: 'Hebraico' },
  { code: 'hu', name: 'Húngaro' }
];

function showToast(message, type = 'success') {
  const toast = document.createElement('div');
  toast.className = `fly-toast ${type}`;
  toast.innerHTML = `<i class="fa-solid ${type === 'success' ? 'fa-check-circle' : 'fa-exclamation-circle'}"></i> ${message}`;
  document.body.appendChild(toast);
  void toast.offsetWidth;
  toast.classList.add('show');
  setTimeout(() => { toast.classList.remove('show'); setTimeout(() => toast.remove(), 300); }, 3000);
}

function openModal(id) { document.getElementById(id).style.display = 'flex'; }
function closeModal(id) { document.getElementById(id).style.display = 'none'; }

async function init() {
  const { data: { session } } = await supabaseClient.auth.getSession();
  if (!session) { window.location.href = 'index.html'; return; }
  currentUser = session.user.id;

  const select = document.getElementById('languageSelect');
  select.innerHTML = '';
  LANGS.forEach(l => { const opt = document.createElement('option'); opt.value = l.code; opt.innerText = l.name; select.appendChild(opt); });

  const { data: profile } = await supabaseClient
    .from('profiles')
    .select('language, is_private, vacation_mode, is_2fa_enabled, push_notifications, email_notifications, payment_iban, payment_multicaixa, delivery_address, message_privacy, notify_likes, notify_follows, hide_online_status, font_size')
    .eq('id', currentUser)
    .single();
  
  if (profile) {
    document.getElementById('languageSelect').value = profile.language || 'pt';
    document.getElementById('toggle2FA').checked = profile.is_2fa_enabled || false;
    document.getElementById('togglePrivate').checked = profile.is_private || false;
    document.getElementById('toggleHideOnline').checked = profile.hide_online_status || false;
    document.getElementById('toggleNotifyLikes').checked = profile.notify_likes !== false;
    document.getElementById('toggleNotifyFollows').checked = profile.notify_follows !== false;
    document.getElementById('togglePush').checked = profile.push_notifications !== false;
    document.getElementById('toggleVacation').checked = profile.vacation_mode || false;
    document.getElementById('messagePrivacySelect').value = profile.message_privacy || 'todos';
    document.getElementById('paymentIban').value = profile.payment_iban || '';
    document.getElementById('paymentMulticaixa').value = profile.payment_multicaixa || '';
    document.getElementById('deliveryAddress').value = profile.delivery_address || '';
  }
}

function checkPasswordStrength(password) {
  const bar1 = document.getElementById('bar1');
  const bar2 = document.getElementById('bar2');
  const bar3 = document.getElementById('bar3');
  const text = document.getElementById('strengthText');
  
  bar1.style.background = '#333'; bar2.style.background = '#333'; bar3.style.background = '#333';
  
  if (password.length === 0) {
    text.innerText = 'Insere uma senha';
    text.style.color = 'var(--text-muted)';
    return;
  }
  
  let strength = 0;
  if (password.length >= 6) strength++;
  if (password.length >= 10) strength++;
  if (/[A-Z]/.test(password) && /[0-9]/.test(password)) strength++;
  if (/[^A-Za-z0-9]/.test(password)) strength++;

  if (strength <= 1) {
    bar1.style.background = 'var(--danger)';
    text.innerText = 'Fraca';
    text.style.color = 'var(--danger)';
  } else if (strength <= 3) {
    bar1.style.background = '#ffb300';
    bar2.style.background = '#ffb300';
    text.innerText = 'Média';
    text.style.color = '#ffb300';
  } else {
    bar1.style.background = 'var(--success)';
    bar2.style.background = 'var(--success)';
    bar3.style.background = 'var(--success)';
    text.innerText = 'Forte';
    text.style.color = 'var(--success)';
  }
}

async function savePassword() {
  const currentPass = document.getElementById('currentPassword').value;
  const newPass = document.getElementById('newPassword').value;
  if (!currentPass) { showToast('Insere a tua palavra-passe atual.', 'error'); return; }
  if (newPass.length < 6) { showToast('A nova senha deve ter 6+ caracteres.', 'error'); return; }
  
  const btn = document.getElementById('btnSavePassword');
  btn.innerHTML = 'A validar...'; btn.disabled = true;
  
  const email = (await supabaseClient.auth.getUser()).data.user.email;
  const { error: authError } = await supabaseClient.auth.signInWithPassword({ email, password: currentPass });
  
  if (authError) { showToast('Palavra-passe atual incorreta.', 'error'); btn.innerHTML = 'Guardar'; btn.disabled = false; return; }
  
  const { error } = await supabaseClient.auth.updateUser({ password: newPass });
  btn.innerHTML = 'Guardar'; btn.disabled = false;
  if (error) { showToast('Erro: ' + error.message, 'error'); } else { showToast('Palavra-passe alterada!', 'success'); closeModal('modalPassword'); checkPasswordStrength(''); }
}

async function changeFontSize(size) {
  localStorage.setItem('fly_font_size', size);
  if (size === 'small') document.documentElement.style.fontSize = '14px';
  else if (size === 'large') document.documentElement.style.fontSize = '18px';
  else document.documentElement.style.fontSize = '16px';

  const { error } = await supabaseClient.from('profiles').update({ font_size: size }).eq('id', currentUser);
  if (error) { showToast('Erro ao guardar tamanho.', 'error'); }
  else { showToast('Tamanho da fonte atualizado!', 'success'); closeModal('modalFontSize'); }
}

async function logoutOtherDevices() {
  if (!confirm('Isto vai terminar a sessão em todos os outros dispositivos. Continuar?')) return;
  const { error } = await supabaseClient.auth.signOut({ scope: 'others' });
  if (error) { showToast('Erro: ' + error.message, 'error'); }
  else { showToast('Outras sessões terminadas com sucesso.', 'success'); }
}

async function clearCache() {
  if (!confirm('Isto vai limpar ficheiros temporários. Continuar?')) return;
  const lang = localStorage.getItem('fly_language');
  const font = localStorage.getItem('fly_font_size');
  localStorage.clear();
  if (lang) localStorage.setItem('fly_language', lang);
  if (font) localStorage.setItem('fly_font_size', font);
  showToast('Cache limpa! A recarregar...', 'success');
  setTimeout(() => window.location.reload(), 1500);
}

async function submitTicket() {
  const subject = document.getElementById('ticketSubject').value;
  const message = document.getElementById('ticketMessage').value.trim();
  if (!message) { showToast('Escreve uma mensagem.', 'error'); return; }

  const btn = document.getElementById('btnSubmitTicket');
  btn.innerHTML = 'A enviar...'; btn.disabled = true;

  const { error } = await supabaseClient.from('support_tickets').insert([{
    user_id: currentUser, subject: subject, message: message
  }]);

  btn.innerHTML = 'Enviar'; btn.disabled = false;

  if (error) { showToast('Erro ao enviar: ' + error.message, 'error'); }
  else { 
    showToast('Ticket enviado! A equipa responderá em breve.', 'success'); 
    closeModal('modalHelp'); 
    document.getElementById('ticketMessage').value = '';
  }
}

async function changeLanguage(langCode) {
  localStorage.setItem('fly_language', langCode);
  const { error } = await supabaseClient.from('profiles').update({ language: langCode }).eq('id', currentUser);
  if (error) { showToast('Erro ao guardar idioma.', 'error'); } else { showToast('Idioma guardado!', 'success'); }
}

async function updateSetting(column, checkbox) {
  const newValue = checkbox.checked;
  const { error } = await supabaseClient.from('profiles').update({ [column]: newValue }).eq('id', currentUser);
  if (error) { checkbox.checked = !newValue; showToast('Erro ao guardar definição.', 'error'); } else { showToast('Definição guardada!', 'success'); }
}

async function saveMessagePrivacy(value) {
  const { error } = await supabaseClient.from('profiles').update({ message_privacy: value }).eq('id', currentUser);
  if (error) { showToast('Erro ao guardar privacidade.', 'error'); } else { showToast('Privacidade de mensagens atualizada.', 'success'); }
}

async function saveEmail() {
  const currentPass = document.getElementById('currentPasswordEmail').value;
  const newEmail = document.getElementById('newEmail').value;
  if (!currentPass) { showToast('Confirma a tua palavra-passe atual.', 'error'); return; }
  if (!newEmail) { showToast('Insere um e-mail válido.', 'error'); return; }
  
  const btn = document.getElementById('btnSaveEmail');
  btn.innerHTML = 'A validar...'; btn.disabled = true;
  
  const oldEmail = (await supabaseClient.auth.getUser()).data.user.email;
  const { error: authError } = await supabaseClient.auth.signInWithPassword({ email: oldEmail, password: currentPass });
  
  if (authError) { showToast('Palavra-passe atual incorreta.', 'error'); btn.innerHTML = 'Guardar'; btn.disabled = false; return; }
  
  const { error } = await supabaseClient.auth.updateUser({ email: newEmail });
  btn.innerHTML = 'Guardar'; btn.disabled = false;
  if (error) { showToast('Erro: ' + error.message, 'error'); } else { showToast('Link enviado para o novo e-mail!', 'success'); closeModal('modalEmail'); }
}

async function savePaymentData() {
  const iban = document.getElementById('paymentIban').value.trim();
  const multi = document.getElementById('paymentMulticaixa').value.trim();
  if (multi && !/^9\d{8}$/.test(multi)) { showToast('Nº de Multicaixa inválido (9 dígitos).', 'error'); return; }
  
  const btn = document.getElementById('btnSavePayment');
  btn.innerHTML = 'A guardar...'; btn.disabled = true;
  const { error } = await supabaseClient.from('profiles').update({ payment_iban: iban, payment_multicaixa: multi }).eq('id', currentUser);
  btn.innerHTML = 'Guardar'; btn.disabled = false;
  if (error) { showToast('Erro: ' + error.message, 'error'); } else { showToast('Dados guardados!', 'success'); closeModal('modalPayment'); }
}

async function saveAddress() {
  const addr = document.getElementById('deliveryAddress').value.trim();
  const btn = document.getElementById('btnSaveAddress');
  btn.innerHTML = 'A guardar...'; btn.disabled = true;
  const { error } = await supabaseClient.from('profiles').update({ delivery_address: addr }).eq('id', currentUser);
  btn.innerHTML = 'Guardar'; btn.disabled = false;
  if (error) { showToast('Erro: ' + error.message, 'error'); } else { showToast('Endereço guardado!', 'success'); closeModal('modalAddress'); }
}

async function executeDeleteAccount() {
  const text = document.getElementById('confirmDeleteText').value.trim();
  if (text !== 'APAGAR') { showToast('Escreve exatamente "APAGAR" para confirmar.', 'error'); return; }
  
  const btn = document.getElementById('btnDeleteAccount');
  btn.innerHTML = 'A apagar...'; btn.disabled = true;
  const { error } = await supabaseClient.rpc('delete_my_account');
  if (error) { showToast('Erro ao apagar conta: ' + error.message, 'error'); btn.innerHTML = 'Apagar'; btn.disabled = false; } 
  else { await supabaseClient.auth.signOut(); window.location.href = 'index.html'; }
}

async function logout() { 
  if(confirm('Terminar sessão?')) { await supabaseClient.auth.signOut(); window.location.href = 'index.html'; } 
}

init();