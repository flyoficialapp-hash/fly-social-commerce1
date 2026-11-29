// js/utils.js

// 1. Proteção contra XSS (Injeção de HTML)
function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');
}

// 2. Formatar Moeda Angolana
function formatKz(value) {
  if (!value) return '0 Kz';
  return new Intl.NumberFormat('pt-AO', { style: 'currency', currency: 'AOA' }).format(value).replace('AOA', 'Kz');
}

// 3. Notificações Toast (Aquele popup elegante)
function showToast(message, type = 'success') {
  // Se já existir um toast, remove-o para não acumular
  const existingToast = document.querySelector('.fly-toast');
  if (existingToast) existingToast.remove();

  const toast = document.createElement('div');
  toast.className = `fly-toast ${type}`;
  toast.innerHTML = `<i class="fa-solid ${type === 'success' ? 'fa-check-circle' : 'fa-exclamation-circle'}"></i> ${message}`;
  document.body.appendChild(toast);
  
  void toast.offsetWidth;
  toast.classList.add('show');
  
  setTimeout(() => { 
    toast.classList.remove('show'); 
    setTimeout(() => toast.remove(), 300); 
  }, 3000);
}

// 4. Tempo Relativo (Há 5 min, Há 2h)
function timeAgo(dateString) { 
  const date = new Date(dateString); 
  const now = new Date(); 
  const seconds = Math.floor((now - date) / 1000); 
  if (seconds < 60) return 'Agora mesmo'; 
  const minutes = Math.floor(seconds / 60); 
  if (minutes < 60) return `Há ${minutes} min`; 
  const hours = Math.floor(minutes / 60); 
  if (hours < 24) return `Há ${hours}h`; 
  return date.toLocaleDateString('pt-PT'); 
}

// 5. Atualizar o Badge do Chat Globalmente
async function updateGlobalChatBadge(userId) {
  if (!userId) return;
  const { count } = await supabaseClient.from('messages').select('*', { count: 'exact', head: true }).eq('receiver_id', userId).eq('is_read', false);
  const badge = document.getElementById('chat-badge');
  if (badge) { 
    if (count > 0) { badge.innerText = count; badge.style.display = 'flex'; } 
    else { badge.style.display = 'none'; } 
  }
}