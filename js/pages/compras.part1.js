let currentUser = null; 
let currentOrderForReview = null; 
let selectedRating = 0;
let allOrders = [];
let currentFilter = 'todos';
let userAddress = 'Não definida';
let currentReceiptOrderId = null;
let currentCancelOrderId = null;

function formatKz(value) { return new Intl.NumberFormat('pt-AO', { style: 'currency', currency: 'AOA' }).format(value).replace('AOA', 'Kz'); }
function escapeHtml(str) { if (str === null || str === undefined) return ''; return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;'); }
function showToast(message, type = 'success') {
  const toast = document.createElement('div');
  toast.className = `fly-toast ${type}`;
  toast.innerHTML = `<i class="fa-solid ${type === 'success' ? 'fa-check-circle' : 'fa-exclamation-circle'}"></i> ${message}`;
  document.body.appendChild(toast); void toast.offsetWidth; toast.classList.add('show');
  setTimeout(() => { toast.classList.remove('show'); setTimeout(() => toast.remove(), 300); }, 3000);
}
function updateGlobalChatBadge(userId) {
  if (!userId) return;
  supabaseClient.from('messages').select('*', { count: 'exact', head: true }).eq('receiver_id', userId).eq('is_read', false).then(({ count }) => {
    const badge = document.getElementById('chat-badge');
    if (badge) { if (count > 0) { badge.innerText = count; badge.style.display = 'flex'; } else { badge.style.display = 'none'; } }
  });
}

async function loadMyPurchases() {
  const { data: { session } } = await supabaseClient.auth.getSession();
  if (!session) { window.location.href = 'index.html'; return; }
  currentUser = session.user.id;
  
  updateGlobalChatBadge(currentUser); 
  setInterval(() => updateGlobalChatBadge(currentUser), 10000);

  const { data: profile } = await supabaseClient.from('profiles').select('delivery_address').eq('id', currentUser).single();
  if (profile && profile.delivery_address) userAddress = profile.delivery_address;

  const list = document.getElementById('ordersList');
  if (list) list.innerHTML = `<div class="skeleton-order-card"></div><div class="skeleton-order-card"></div>`;

  const { data: orders, error } = await supabaseClient
    .from('orders')
    .select(`*, products ( name, image_url ), profiles:seller_id ( username, avatar_url )`)
    .eq('buyer_id', currentUser)
    .order('created_at', { ascending: false });

  if (error) { 
    if (list) list.innerHTML = `<p style="color:var(--danger); text-align:center;">Erro ao carregar compras.</p>`; 
    return; 
  }
  
  allOrders = orders || [];
  filterAndRenderOrders();
}

function setFilter(filter) {
  currentFilter = filter;
  document.querySelectorAll('.filter-tab').forEach(t => t.classList.remove('active'));
  const activeTab = document.getElementById(`filter-${filter}`) || document.querySelector(`.filter-tab[onclick*="setFilter('${filter}')"]`);
  if (activeTab) activeTab.classList.add('active');
  filterAndRenderOrders();
}

function filterAndRenderOrders() {
  const searchInput = document.getElementById('searchOrdersInput');
  const searchTerm = searchInput ? searchInput.value.toLowerCase() : '';
  
  let filtered = allOrders;
  if (currentFilter !== 'todos') {
    filtered = filtered.filter(o => o.status === currentFilter);
  }
  if (searchTerm) {
    filtered = filtered.filter(o => {
      const pName = o.products ? o.products.name.toLowerCase() : '';
      const sName = o.profiles ? o.profiles.username.toLowerCase() : '';
      return pName.includes(searchTerm) || sName.includes(searchTerm);
    });
  }

  renderOrders(filtered);
}

async function renderOrders(filtered) {
  const list = document.getElementById('ordersList');
  if (!list) return;

  if (filtered.length === 0) {
    list.innerHTML = `<div class="empty-state"><i class="fa-solid fa-box-open"></i><h3>Nenhum pedido encontrado</h3><p>Não tens compras que correspondam à pesquisa.</p></div>`;
    return;
  }

  list.innerHTML = '';

  // ✅ OTIMIZAÇÃO: Buscar todas as reviews de uma vez
  const orderIds = filtered.map(o => o.id);
  let reviewedIds = new Set();
  if (orderIds.length > 0) {
    const { data: existingReviews } = await supabaseClient.from('reviews').select('order_id').in('order_id', orderIds);
    if (existingReviews) reviewedIds = new Set(existingReviews.map(r => r.order_id));
  }

  filtered.forEach(order => {
    const productName = order.products ? escapeHtml(order.products.name) : 'Produto apagado';
    const productImg = order.products && order.products.image_url ? order.products.image_url : 'https://via.placeholder.com/60?text=Sem+Foto';
    const sellerName = order.profiles ? escapeHtml(order.profiles.username) : 'Vendedor';
    const sellerAvatar = order.profiles && order.profiles.avatar_url ? order.profiles.avatar_url : '../assets/default-avatar.png';
    const date = new Date(order.created_at).toLocaleDateString('pt-PT');

    const deliveryDate = new Date(order.created_at);
    deliveryDate.setDate(deliveryDate.getDate() + 5);
    const deliveryStr = deliveryDate.toLocaleDateString('pt-PT', { day: '2-digit', month: 'short' });

    let step1 = 'active', step2 = '', step3 = '', step4 = '', progressWidth = '0%';
    let statusCancelled = false;
    let statusClass = `status-${order.status}`;
    let statusBadge = '';

    if (order.status === 'pendente') statusBadge = `<span class="status-badge badge-pendente">Pendente</span>`;
    if (order.status === 'preparando') { step2 = 'active'; progressWidth = '33%'; statusBadge = `<span class="status-badge badge-preparando">A Preparar</span>`; }
    if (order.status === 'enviado') { step2 = 'active'; step3 = 'active'; progressWidth = '66%'; statusBadge = `<span class="status-badge badge-enviado">Enviado</span>`; }
    if (order.status === 'concluido') { step2 = 'active'; step3 = 'active'; step4 = 'active'; progressWidth = '100%'; statusBadge = `<span class="status-badge badge-concluido">Concluído</span>`; }
    
    if (order.status === 'cancelado') { 
      statusCancelled = true;
      step1 = 'cancelled'; progressWidth = '0%'; 
      statusBadge = `<span class="status-badge badge-cancelado">Cancelado</span>`;
    }

    const hasReviewed = reviewedIds.has(order.id);

    let actionButtons = `
      <button class="btn-action btn-chat" onclick="event.stopPropagation(); window.location.href='conversa.html?seller_id=${order.seller_id}'">
        <i class="fa-solid fa-comment"></i> Falar com Vendedor
      </button>
    `;

    if (order.status === 'pendente') {
      actionButtons += `<button class="btn-action btn-cancel-order" onclick="event.stopPropagation(); openCancelModal('${order.id}')"><i class="fa-solid fa-xmark"></i> Cancelar Pedido</button>`;
    }

    if (order.status === 'enviado') {
      actionButtons += `<button class="btn-action btn-confirm" onclick="event.stopPropagation(); confirmReceipt('${order.id}', this)"><i class="fa-solid fa-box-check"></i> Confirmar Recebimento</button>`;
    }

    if (order.status === 'concluido') {
      actionButtons += `<button class="btn-action btn-rebuy" onclick="event.stopPropagation(); window.location.href='produto.html?id=${order.product_id}'"><i class="fa-solid fa-rotate-right"></i> Comprar Novamente</button>`;
      if (hasReviewed) { 
        actionButtons += `<button class="btn-action btn-reviewed"><i class="fa-solid fa-check"></i> Avaliado</button>`; 
      } else { 
        actionButtons += `<button class="btn-action btn-review" onclick="event.stopPropagation(); openReviewModal('${order.id}', '${order.seller_id}')"><i class="fa-solid fa-star"></i> Avaliar Vendedor</button>`; 
      }
    }

    const deliveryHtml = (order.status !== 'concluido' && order.status !== 'cancelado') ? `<div class="delivery-estimate"><i class="fa-solid fa-truck-fast"></i> Previsão de entrega: até ${deliveryStr}</div>` : '';
    const cancelledHtml = statusCancelled ? `<div class="cancelled-text"><i class="fa-solid fa-ban"></i> Este pedido foi cancelado.</div>` : '';

    list.innerHTML += `
      <div class="order-card ${statusClass}" onclick="openReceiptModal('${order.id}')">
        <div class="order-header"><span>Pedido #${order.id.split('-')[0].toUpperCase()}</span><span>${date}</span>${statusBadge}</div>
        
        <div class="order-product" style="${statusCancelled ? 'opacity: 0.5;' : ''}">
          <img src="${escapeHtml(productImg)}" onerror="this.src='https://via.placeholder.com/60?text=Erro'">
          <div class="order-product-info">
            <h4>${productName}</h4>
            <p>${formatKz(order.total_price)}</p>
            <div style="font-size:0.75rem; color:var(--text-muted); margin-top:5px;">Vendedor: <strong>${sellerName}</strong></div>
          </div>
        </div>

        <div class="order-timeline">
          <div class="timeline-track"></div>
          <div class="timeline-progress" style="width: ${progressWidth};"></div>
          
          <div class="timeline-step ${step1}"><div class="step-circle ${step1}"><i class="fa-solid ${step1==='cancelled'?'fa-xmark':'fa-check'}"></i></div><span>${step1==='cancelled'?'Cancelado':'Pago'}</span></div>
          <div class="timeline-step ${step2}"><div class="step-circle ${step2}"><i class="fa-solid fa-check"></i></div><span>A preparar</span></div>
          <div class="timeline-step ${step3}"><div class="step-circle ${step3}"><i class="fa-solid fa-check"></i></div><span>Enviado</span></div>
          <div class="timeline-step ${step4}"><div class="step-circle ${step4}"><i class="fa-solid fa-check"></i></div><span>Concluído</span></div>
        </div>

        ${deliveryHtml}
        ${cancelledHtml}

        <div class="order-actions" style="${statusCancelled ? 'display: none;' : ''}">
          ${actionButtons}
        </div>
      </div>`;
  });
}

function openCancelModal(orderId) {
  currentCancelOrderId = orderId;
  const modal = document.getElementById('cancelConfirmModal');
  if (modal) modal.style.display = 'flex';
}

function closeCancelModal() {
  const modal = document.getElementById('cancelConfirmModal');
  if (modal) modal.style.display = 'none';
  currentCancelOrderId = null;
}

async function executeCancelOrder() {
  if (!currentCancelOrderId) return;
  
  const btn = document.getElementById('btnConfirmCancel');
  if (btn) { btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> A cancelar...'; btn.disabled = true; }

  const { error } = await supabaseClient.rpc('cancel_order', { 
    p_order_id: currentCancelOrderId 
  });
  
  if (error) { 
    showToast('Erro ao cancelar: ' + error.message, 'error'); 
    if (btn) { btn.innerHTML = 'Sim, Cancelar'; btn.disabled = false; }
    return; 
  }

  closeCancelModal();
  showToast('Pedido cancelado e stock reposto.', 'success');
  loadMyPurchases();
}

async function openReceiptModal(orderId) {
  const order = allOrders.find(o => o.id === orderId);
  if (!order) return;
  currentReceiptOrderId = orderId;

  const { data: tx } = await supabaseClient.from('transactions').select('method').eq('order_id', orderId).maybeSingle();
  let methodStr = 'Pago na Entrega';
  if (tx) {
    if (tx.method === 'multicaixa') methodStr = 'Multicaixa Express';
    else if (tx.method === 'transferencia') methodStr = 'Transferência Bancária';
    else if (tx.method === 'cartao') methodStr = 'Cartão de Crédito/Débito';
  }

  const el = id => document.getElementById(id);
  if (el('receiptOrderId')) el('receiptOrderId').innerText = `#${order.id.split('-')[0].toUpperCase()}`;
  if (el('receiptDate')) el('receiptDate').innerText = new Date(order.created_at).toLocaleString('pt-PT');
  if (el('receiptProduct')) el('receiptProduct').innerText = order.products ? order.products.name : 'Produto apagado';
  if (el('receiptSeller')) el('receiptSeller').innerText = order.profiles ? order.profiles.username : 'Vendedor';
  if (el('receiptMethod')) el('receiptMethod').innerText = methodStr;
  if (el('receiptAddress')) el('receiptAddress').innerText = userAddress;
  if (el('receiptTotal')) el('receiptTotal').innerText = formatKz(order.total_price);

  if (el('receiptModal')) el('receiptModal').style.display = 'flex';
}

function closeReceiptModal() {
  const modal = document.getElementById('receiptModal');
  if (modal) modal.style.display = 'none';
  currentReceiptOrderId = null;
}

function downloadReceiptPDF(btn) {
  if (!currentReceiptOrderId) { showToast('Nenhum pedido selecionado.', 'error'); return; }
  const element = document.getElementById('receiptBox');
  if (!element) return;

  const originalHTML = btn.innerHTML;
  btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> A gerar PDF...';
  btn.disabled = true;

  const clone = element.cloneNode(true);
  clone.querySelectorAll('button').forEach(b => b.remove());
  clone.style.background = '#ffffff'; clone.style.color = '#000000'; clone.style.border = '1px solid #cccccc'; clone.style.boxShadow = 'none'; clone.style.padding = '20px'; clone.style.width = '100%'; clone.style.maxWidth = '100%';
  clone.querySelectorAll('h3, p, span').forEach(el => el.style.color = '#000000');
  clone.querySelectorAll('.receipt-header, .receipt-total').forEach(el => el.style.borderColor = '#cccccc');
  const totalEl = clone.querySelector('.receipt-total');
  if (totalEl) totalEl.style.color = '#0066ff';

  const opt = { margin: 10, filename: `Recibo_FLY_${currentReceiptOrderId.split('-')[0].toUpperCase()}.pdf`, image: { type: 'jpeg', quality: 0.98 }, html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff' }, jsPDF: { unit: 'mm', format: 'a5', orientation: 'portrait' } };

  html2pdf().set(opt).from(clone).save().then(() => { btn.innerHTML = originalHTML; btn.disabled = false; showToast('PDF descarregado com sucesso!', 'success'); }).catch(err => { console.error(err); btn.innerHTML = originalHTML; btn.disabled = false; showToast('Erro ao gerar PDF.', 'error'); });
}

async function reportOrderIssue() {
  if (!currentReceiptOrderId) return;
  const btn = document.getElementById('btnReportIssue');
  if (btn) { btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> A abrir ticket...'; btn.disabled = true; }
  const order = allOrders.find(o => o.id === currentReceiptOrderId);
  const productName = order && order.products ? order.products.name : 'Produto';
  const { error } = await supabaseClient.from('support_tickets').insert([{ user_id: currentUser, subject: `Problema com o Pedido #${currentReceiptOrderId.split('-')[0].toUpperCase()}`, message: `O utilizador reportou um problema com o pedido do produto "${productName}".` }]);
  if (btn) { btn.innerHTML = '<i class="fa-solid fa-circle-exclamation"></i> Tenho um problema com este pedido'; btn.disabled = false; }
  if (error) { showToast('Erro ao abrir ticket.', 'error'); } else { showToast('Ticket de suporte aberto! A equipa falará contigo em breve.', 'success'); closeReceiptModal(); }
}

async function confirmReceipt(orderId, btn) {
  if (!confirm('Confirmas que já recebeste o produto? O vendedor será notificado.')) return;
  const originalText = btn.innerHTML;
  btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> A confirmar...'; btn.disabled = true;
  const { error } = await supabaseClient.from('orders').update({ status: 'concluido' }).eq('id', orderId);
  if (error) { showToast('Erro ao confirmar.', 'error'); btn.innerHTML = originalText; btn.disabled = false; } else { showToast('Recebimento confirmado! Obrigado.', 'success'); loadMyPurchases(); }
}

function openReviewModal(orderId, sellerId) { 
  currentOrderForReview = { orderId, sellerId }; 
  selectedRating = 0; 
  updateStarsUI(0); 
  const commentEl = document.getElementById('reviewComment');
  if (commentEl) commentEl.value = ''; 
  const modal = document.getElementById('reviewModal');
  if (modal) modal.style.display = 'flex'; 
}
function closeReviewModal() { const modal = document.getElementById('reviewModal'); if (modal) modal.style.display = 'none'; }
function setRating(rating) { selectedRating = rating; updateStarsUI(rating); }
function updateStarsUI(rating) { const stars = document.querySelectorAll('#starsContainer i'); stars.forEach((star, index) => { if (index < rating) star.classList.add('active'); else star.classList.remove('active'); }); }

async function submitReview() {
  if (!currentOrderForReview) { showToast('Nenhum pedido selecionado.', 'error'); return; }
  if (selectedRating === 0) { showToast('Escolhe pelo menos 1 estrela.', 'error'); return; }
  
  const btn = document.getElementById('btnSubmitReview'); 
  if (!btn) return;
  btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>'; 
  btn.disabled = true;

  const { data: existing } = await supabaseClient.from('reviews').select('id').eq('order_id', currentOrderForReview.orderId).maybeSingle();
  if (existing) {
    showToast('Já avaliaste este pedido.', 'error');
    btn.innerHTML = 'Enviar'; 
    btn.disabled = false;
    return;
  }

  const commentEl = document.getElementById('reviewComment');
  const comment = commentEl ? commentEl.value.trim() : '';
  
  const { error } = await supabaseClient.from('reviews').insert([{ 
    order_id: currentOrderForReview.orderId, 
    reviewer_id: currentUser, 
    seller_id: currentOrderForReview.sellerId, 
    rating: selectedRating, 
    comment: comment 
  }]);
  
  if (error) { showToast('Erro ao enviar avaliação: ' + error.message, 'error'); btn.innerHTML = 'Enviar'; btn.disabled = false; return; }
  closeReviewModal(); showToast('Obrigado pela tua avaliação! ⭐', 'success'); loadMyPurchases(); 
}

loadMyPurchases();