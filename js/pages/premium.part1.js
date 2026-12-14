function showToast(message, type = 'success') {
  const toast = document.createElement('div');
  toast.className = `fly-toast ${type}`;
  toast.innerHTML = `<i class="fa-solid ${type === 'success' ? 'fa-check-circle' : 'fa-exclamation-circle'}"></i> ${message}`;
  document.body.appendChild(toast);
  void toast.offsetWidth;
  toast.classList.add('show');
  setTimeout(() => { toast.classList.remove('show'); setTimeout(() => toast.remove(), 300); }, 3000);
}

async function ativarPremium(plano) {
  // ✅ Validação do plano
  const validPlans = ['mensal', 'trimestral', 'anual'];
  if (!validPlans.includes(plano)) {
    showToast('Plano inválido.', 'error');
    return;
  }

  const confirmar = confirm(`Confirmas a assinatura do plano ${plano.toUpperCase()}?\n\n(Nota: Ambiente de teste. O Premium será ativado instantaneamente sem cobrança real).`);
  if (!confirmar) return;

  const { data: { session } } = await supabaseClient.auth.getSession();
  if (!session) { window.location.href = 'index.html'; return; }

  // ✅ BUG CORRIGIDO: Agora passa o plano como parâmetro
  const { data, error } = await supabaseClient.rpc('activate_premium', { plan: plano });

  if (error) { 
    console.error('Erro ao ativar premium:', error);
    showToast('Erro ao ativar: ' + error.message, 'error'); 
  } else { 
    showToast('Parabéns! Agora és um utilizador Premium FLY. 🎉👑', 'success'); 
    setTimeout(() => { window.location.href = 'perfil.html'; }, 2000);
  }
}