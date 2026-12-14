let currentUser = null;
let allSales = [];
let currentFilter = 'todos';
let searchQuery = '';

function formatKz(value) { 
  return new Intl.NumberFormat('pt-AO', { style: 'currency', currency: 'AOA' }).format(value).replace('AOA', 'Kz'); 
}

function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');
}

function showToast(message, type = 'success') {
  const toast = document.createElement('div');
  toast.className = `fly-toast ${type}`;
  toast.innerHTML = `<i class="fa-solid ${type === 'success' ? 'fa-check-circle' : 'fa-exclamation-circle'}"></i> ${message}`;
  document.body.appendChild(toast);
  void toast.offsetWidth;
  toast.classList.add('show');
  setTimeout(() => { toast.classList.remove('show'); setTimeout(() => toast.remove(), 300); }, 3000);
}

async function updateBadges() {
  if (!currentUser) return;
  const { count: chatCount } = await supabaseClient.from('messages').select('*', { count: 'exact', head: true }).eq('receiver_id', currentUser).eq('is_read', false);
  const chatBadge = document.getElementById('chat-badge');
  if (chatBadge) { if (chatCount > 0) { chatBadge.innerText = chatCount; chatBadge.style.display = 'flex'; } else { chatBadge.style.display = 'none'; } }
}

async function loadSales() {
  const { data: { session } } = await supabaseClient.auth.getSession();
  if (!session) { window.location.href = 'index.html'; return; }
  currentUser = session.user.id;
  
  updateBadges(); setInterval(updateBadges, 10000);

  const list = document.getElementById('ordersList');
  
  // ✅ Buscar pedidos
  const { data: orders, error } = await supabaseClient
    .from('orders')
    .select(`*, products ( name, image_url ), profiles:buyer_id ( username, avatar_url )`)
    .eq('seller_id', currentUser)
    .order('created_at', { ascending: false });

  if (error) { 
    if(list) list.innerHTML = `<p style="color:red; text-align:center;">Erro ao carregar pedidos.</p>`; 
    showToast('Erro ao carregar pedidos.', 'error');
    return; 
  }
  
  allSales = orders || [];
  updateStats();
  filterAndRenderOrders();
}

function updateStats() {
  let totalVendido = 0; 
  let pendentes = 0;
  let enviados = 0;
  let concluidos = 0;

  allSales.forEach(order => {
    // Só conta para o faturamento se já foi pago/avançado
    if (order.status === 'preparando' || order.status === 'enviado' || order.status === 'concluido') {
      totalVendido += order.total_price;
    }
    if (order.status === 'pendente') pendentes++;
    if (order.status === 'enviado') enviados++;
    if (order.status === 'concluido') concluidos++;
  });

  // Animação do número total
  animateValue("totalSalesDisplay", 0, totalVendido, 1500);

  const pendingEl = document.getElementById('pendingOrders');
  if (pendingEl) pendingEl.innerText = pendentes;
  
  const sentEl = document.getElementById('sentOrders');
  if (sentEl) sentEl.innerText = enviados;
  
  const completedEl = document.getElementById('completedOrders');
  if (completedEl) completedEl.innerText = concluidos;

  // Lógica da Meta (Vamos definir uma meta de 100.000 Kz para o exemplo)
  const metaMensal = 100000;
  let percentMeta = Math.round((totalVendido / metaMensal) * 100);
  if (percentMeta > 100) percentMeta = 100;

  const goalPercentEl = document.getElementById('goalPercent');
  if (goalPercentEl) goalPercentEl.innerText = `${percentMeta}%`;
  
  const goalFillEl = document.getElementById('goalFill');
  if (goalFillEl) goalFillEl.style.width = `${percentMeta}%`;
  
  if (percentMeta >= 100) {
    const subtextEl = document.querySelector('.goal-subtext');
    if (subtextEl) subtextEl.innerHTML = '<span style="color: #ffd700;"><i class="fa-solid fa-crown"></i> Meta atingida! És um Vendedor Ouro.</span>';
  }
}

// ✅ Função para animar os números a subir
function animateValue(id, start, end, duration) {
  const obj = document.getElementById(id);
  if (!obj) return;
  let startTimestamp = null;
  const step = (timestamp) => {
    if (!startTimestamp) startTimestamp = timestamp;
    const progress = Math.min((timestamp - startTimestamp) / duration, 1);
    const current = Math.floor(progress * (end - start) + start);
    
    // Formatar para Kz
    obj.innerText = formatKz(current);
    
    if (progress < 1) {
      window.requestAnimationFrame(step);
    } else {
      obj.innerText = formatKz(end);
    }
  };
  window.requestAnimationFrame(step);
}

// ✅ FUNÇÃO CORRIGIDA E BLINDADA
function setFilter(filter) {
  currentFilter = filter;
  document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
  
  // Tenta encontrar o botão da tab pelo ID
  let activeTab = document.getElementById(`tab-${filter}`);
  
  // Se não encontrar por ID, tenta encontrar pelo atributo onclick
  if (!activeTab) {
    activeTab = document.querySelector(`.tab[onclick*="setFilter('${filter}')"]`);
  }
  
  // Só adiciona a classe se o elemento existir
  if (activeTab) {
    activeTab.classList.add('active');
  }
  
  filterAndRenderOrders();
}

function filterAndRenderOrders() {
  const searchInput = document.getElementById('searchInput');
  searchQuery = searchInput ? searchInput.value.toLowerCase() : '';
  
  let filtered = allSales;
  if (currentFilter !== 'todos') {
    filtered = filtered.filter(o => o.status === currentFilter);
  }
  
  if (searchQuery) {
    filtered = filtered.filter(o => {
      const pName = o.products ? o.products.name.toLowerCase() : '';
      const bName = o.profiles ? o.profiles.username.toLowerCase() : '';
      return pName.includes(searchQuery) || bName.includes(searchQuery) || o.id.toLowerCase().includes(searchQuery);
    });
  }
  
  renderOrders(filtered);
}

function renderOrders(filtered) {
  const list = document.getElementById('ordersList');
  if (!list) return;

  if (filtered.length === 0) {
    list.innerHTML = `<div class="empty-state"><i class="fa-solid fa-box-open"></i><p>Nenhum pedido encontrado nesta categoria.</p></div>`;
    return;
  }

  list.innerHTML = '';
  
  filtered.forEach(order => {
    const productName = order.products ? escapeHtml(order.products.name) : 'Produto apagado';
    const productImg = order.products && order.products.image_url ? order.products.image_url : 'https://via.placeholder.com/60';
    const buyerName = order.profiles ? escapeHtml(order.profiles.username) : 'Cliente';
    const buyerAvatar = order.profiles && order.profiles.avatar_url ? order.profiles.avatar_url : 'default-avatar.png';
    const date = new Date(order.created_at).toLocaleDateString('pt-PT');

    let statusHtml = '';
    let actionBtn = '';

    if (order.status === 'pendente') {
      statusHtml = `<span class="status-badge status-pendente">Pendente</span>`;
      actionBtn = `<button class="btn-action btn-advance" onclick="updateStatus('${order.id}', 'preparando', this)"><i class="fa-solid fa-box"></i> Preparar</button>`;
    } else if (order.status === 'preparando') { 
      statusHtml = `<span class="status-badge status-preparando">Em Preparação</span>`; 
      actionBtn = `<button class="btn-action btn-advance" onclick="updateStatus('${order.id}', 'enviado', this)"><i class="fa-solid fa-truck"></i> Enviar</button>`; 
    } else if (order.status === 'enviado') { 
      statusHtml = `<span class="status-badge status-enviado">Enviado</span>`; 
      actionBtn = `<button class="btn-action btn-advance" style="background:var(--success);" onclick="updateStatus('${order.id}', 'concluido', this)"><i class="fa-solid fa-check"></i> Concluir</button>`; 
    } else if (order.status === 'concluido') { 
      statusHtml = `<span class="status-badge status-concluido">Concluído</span>`; 
      actionBtn = ''; 
    } else if (order.status === 'cancelado') {
      statusHtml = `<span class="status-badge status-cancelado">Cancelado</span>`;
      actionBtn = '';
    }

    list.innerHTML += `
      <div class="order-card status-${order.status}">
        <div class="order-header">
          <span class="order-id">#${order.id.split('-')[0].toUpperCase()}</span>
          <span>${date}</span>
          ${statusHtml}
        </div>
        
        <div class="order-product">
          <img src="${escapeHtml(productImg)}" onerror="this.src='https://via.placeholder.com/60?text=Erro'">
          <div class="order-product-info">
            <h4>${productName}</h4>
            <p>${formatKz(order.total_price)}</p>
          </div>
        </div>
        
        <div class="order-buyer">
          <img src="${escapeHtml(buyerAvatar)}" onerror="this.src='default-avatar.png'">
          <span>Cliente: <strong>${buyerName}</strong></span>
        </div>
        
        <div class="order-actions">
          <button class="btn-action btn-chat-buyer" onclick="window.location.href='conversa.html?seller_id=${order.buyer_id}'"><i class="fa-solid fa-comment"></i> Falar</button>
          ${actionBtn}
        </div>
      </div>`;
  });
}

async function updateStatus(orderId, newStatus, btnElement) {
  const confirmMsg = newStatus === 'enviado' ? 'Confirmas que já enviaste o produto? O comprador será notificado.' : 'Avançar o estado do pedido?';
  if (!confirm(confirmMsg)) return;
  
  const originalText = btnElement.innerHTML;
  btnElement.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';
  btnElement.disabled = true;

  const { error } = await supabaseClient.rpc('update_order_status_by_seller', {
    p_order_id: orderId,
    p_new_status: newStatus
  });
  
  if (error) { 
    showToast('Erro ao atualizar estado: ' + error.message, 'error'); 
    btnElement.innerHTML = originalText;
    btnElement.disabled = false;
    return; 
  }
  
  showToast('Estado do pedido atualizado!', 'success');
  loadSales(); 
}

loadSales();