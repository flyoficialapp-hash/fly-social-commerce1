let productData = null; let currentUser = null;
let isFavorited = false;

function formatKz(value) { return new Intl.NumberFormat('pt-AO', { style: 'currency', currency: 'AOA' }).format(value).replace('AOA', 'Kz'); }

function showToast(message, type = 'success') {
  const toast = document.createElement('div');
  toast.className = `fly-toast ${type}`;
  toast.innerHTML = `<i class="fa-solid ${type === 'success' ? 'fa-check-circle' : 'fa-exclamation-circle'}"></i> ${message}`;
  document.body.appendChild(toast);
  void toast.offsetWidth;
  toast.classList.add('show');
  setTimeout(() => { toast.classList.remove('show'); setTimeout(() => toast.remove(), 300); }, 3000);
}

async function shareProduct() {
  if (!productData) return;
  const url = window.location.href;
  const text = `Vê este produto no FLY: ${productData.name} por ${formatKz(productData.price)}. ${url}`;
  
  if (navigator.share) {
    try { await navigator.share({ title: 'FLY', text: text, url: url }); return; } catch (err) {}
  }
  try { await navigator.clipboard.writeText(text); showToast('Link do produto copiado!', 'success'); } catch (err) { showToast('Erro ao copiar link.', 'error'); }
}

async function toggleFavorite() {
  if (!currentUser || !productData) return;
  const icon = document.getElementById('favIcon');
  
  if (isFavorited) {
    await supabaseClient.from('favorites').delete().eq('product_id', productData.id).eq('user_id', currentUser);
    isFavorited = false;
    icon.classList.remove('fa-solid', 'active');
    icon.classList.add('fa-regular');
    showToast('Removido dos favoritos', 'success');
  } else {
    await supabaseClient.from('favorites').insert([{ product_id: productData.id, user_id: currentUser }]);
    isFavorited = true;
    icon.classList.remove('fa-regular');
    icon.classList.add('fa-solid', 'active');
    showToast('Adicionado aos favoritos!', 'success');
  }
}

async function loadProductDetails() {
  const urlParams = new URLSearchParams(window.location.search); const productId = urlParams.get('id');
  if (!productId) { alert('Produto não encontrado!'); window.location.href = 'mercado.html'; return; }

  const { data: { session } } = await supabaseClient.auth.getSession(); if (session) currentUser = session.user.id;
  
  const { data: product, error } = await supabaseClient.from('products').select('*').eq('id', productId).single();
  if (error || !product) { document.getElementById('loading').innerText = 'Erro ao carregar.'; return; }
  
  productData = product;
  let sellerName = "Vendedor FLY"; let sellerAvatar = 'default-avatar.png';
  let isSellerOnVacation = false;
  
  if (product.seller_id) {
    const { data: seller } = await supabaseClient.from('profiles').select('username, avatar_url, vacation_mode').eq('id', product.seller_id).single();
    if (seller) { 
      sellerName = seller.username; 
      if(seller.avatar_url) sellerAvatar = seller.avatar_url; 
      if (seller.vacation_mode) isSellerOnVacation = true;
    }
  }

  if (currentUser) {
    const { data: fav } = await supabaseClient.from('favorites').select('id').eq('product_id', productId).eq('user_id', currentUser).maybeSingle();
    if (fav) {
      isFavorited = true;
      const icon = document.getElementById('favIcon');
      icon.classList.remove('fa-regular');
      icon.classList.add('fa-solid', 'active');
    }
  }

  document.getElementById('loading').style.display = 'none';
  document.getElementById('productContent').style.display = 'block';
  document.getElementById('actionBar').style.display = 'flex';

  document.getElementById('pImage').src = product.image_url || 'https://via.placeholder.com/300';
  document.getElementById('pName').innerText = product.name;
  document.getElementById('pPrice').innerText = formatKz(product.price);
  document.getElementById('pDescription').innerText = product.description || 'Sem descrição.';
  document.getElementById('pSellerName').innerText = sellerName;
  document.getElementById('pSellerAvatar').src = sellerAvatar;

  const btnBuy = document.getElementById('btnBuy');

  if (currentUser === product.seller_id) {
    document.getElementById('sellerActions').style.display = 'flex';
    btnBuy.innerText = 'Este produto é teu'; 
    btnBuy.disabled = true; 
  } else {
    document.getElementById('btnChat').onclick = () => { window.location.href = `conversa.html?seller_id=${product.seller_id}`; };
    
    if (isSellerOnVacation) {
      document.getElementById('vacationWarning').style.display = 'block';
      btnBuy.innerHTML = '<i class="fa-solid fa-umbrella-beach"></i> Vendedor de Férias';
      btnBuy.disabled = true;
    } else if (product.stock !== null && product.stock <= 0) {
      btnBuy.innerHTML = '<i class="fa-solid fa-ban"></i> Produto Esgotado';
      btnBuy.disabled = true;
      btnBuy.style.background = 'var(--text-muted)';
    }
  }
}

function editProduct() { window.location.href = `criar_produto.html?id=${productData.id}`; }
function openConfirmDelete() { document.getElementById('deleteConfirmModal').style.display = 'flex'; }
function closeConfirmDelete() { document.getElementById('deleteConfirmModal').style.display = 'none'; }

async function executeDelete() {
  closeConfirmDelete();
  const { error } = await supabaseClient.from('products').delete().eq('id', productData.id);
  if (error) { showToast('Erro ao apagar: ' + error.message, 'error'); } 
  else { showToast('Anúncio apagado com sucesso!', 'success'); setTimeout(() => window.location.href = 'mercado.html', 1500); }
}

async function buyProduct() {
  if (!currentUser || !productData) return;
  const btn = document.getElementById('btnBuy'); 
  btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> A processar...'; btn.disabled = true;

  try {
    // ✅ 1. Descontar o stock de forma atómica na Base de Dados (via RPC)
    if (productData.stock !== null) {
      const { error: stockError } = await supabaseClient.rpc('decrement_stock', { p_product_id: productData.id });
      if (stockError) throw new Error("Produto esgotado! Alguém comprou antes de ti.");
    }

    // 2. Criar a encomenda
    const { data: newOrder, error: orderError } = await supabaseClient.from('orders').insert([{ 
      buyer_id: currentUser, seller_id: productData.seller_id, product_id: productData.id, total_price: productData.price, status: 'pendente' 
    }]).select().single();

    if (orderError) throw orderError;
    
    // 3. Notificar o vendedor
    await supabaseClient.from('notifications').insert([{ user_id: productData.seller_id, sender_id: currentUser, type: 'order', post_id: null }]);
    
    window.location.href = `checkout.html?order_id=${newOrder.id}`;

  } catch (error) {
    showToast(error.message, 'error'); 
    btn.innerHTML = '<i class="fa-solid fa-cart-shopping"></i> Comprar'; 
    btn.disabled = false; 
  }
}

loadProductDetails();