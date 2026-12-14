let currentUser = null; 
let allProducts = []; 
let currentCategory = 'Tudo'; 
let userFavorites = [];
let filterMin = null; 
let filterMax = null;
let currentSort = 'recentes';
let selectedProduct = null;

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

function focusSearch() { document.getElementById('searchInput').focus(); }

function clearSearch() {
  document.getElementById('searchInput').value = '';
  document.getElementById('clearSearchBtn').style.display = 'none';
  applyFilters();
}

// ==========================================
// FILTROS
// ==========================================
function openFilterModal() { 
  document.getElementById('filterModal').style.display = 'flex'; 
  document.body.style.overflow = 'hidden';
  // Preencher os valores atuais
  if (filterMin !== null) document.getElementById('filterMinPrice').value = filterMin;
  if (filterMax !== null) document.getElementById('filterMaxPrice').value = filterMax;
  document.getElementById('sortSelect').value = currentSort;
}

function closeFilterModal(event) {
  if (event && event.target !== event.currentTarget) return;
  document.getElementById('filterModal').style.display = 'none';
  document.body.style.overflow = 'auto';
}

function applyPriceFilter() {
  filterMin = document.getElementById('filterMinPrice').value ? parseFloat(document.getElementById('filterMinPrice').value) : null;
  filterMax = document.getElementById('filterMaxPrice').value ? parseFloat(document.getElementById('filterMaxPrice').value) : null;
  currentSort = document.getElementById('sortSelect').value;
  closeFilterModal();
  applyFilters();
  showToast('Filtro aplicado!', 'success');
}

function clearFilters() {
  document.getElementById('filterMinPrice').value = '';
  document.getElementById('filterMaxPrice').value = '';
  document.getElementById('sortSelect').value = 'recentes';
  filterMin = null; filterMax = null; currentSort = 'recentes';
  closeFilterModal();
  applyFilters();
}

// ==========================================
// INICIALIZAÇÃO
// ==========================================
async function init() {
  const { data: { session } } = await supabaseClient.auth.getSession();
  if (!session) { window.location.href = 'index.html'; return; }
  currentUser = session.user.id;
  await loadFavorites();
  await loadProducts();

  // Mostrar ou esconder o botão de limpar pesquisa
  document.getElementById('searchInput').addEventListener('input', (e) => {
    document.getElementById('clearSearchBtn').style.display = e.target.value.length > 0 ? 'block' : 'none';
  });
}

async function loadFavorites() {
  const { data } = await supabaseClient.from('favorites').select('product_id').eq('user_id', currentUser);
  if (data) userFavorites = data.map(f => f.product_id);
}

async function loadProducts() {
  const grid = document.getElementById('productsGrid');
  const { data: products, error } = await supabaseClient
    .from('products')
    .select('id, name, price, image_url, category, stock, description, seller_id, created_at, profiles!seller_id(is_premium, vacation_mode)')
    .order('created_at', { ascending: false });
    
  if (error) { grid.innerHTML = `<p style="color: #ff3366; grid-column: span 2; text-align: center;">Erro ao carregar.</p>`; return; }
  
  allProducts = products || [];
  applyFilters();
}

function filterProducts() { applyFilters(); }

function setCategory(category, element) {
  currentCategory = category;
  document.querySelectorAll('.category-item').forEach(el => el.classList.remove('active'));
  element.classList.add('active');
  applyFilters();
}

function applyFilters() {
  const grid = document.getElementById('productsGrid');
  const searchTerm = document.getElementById('searchInput').value.toLowerCase();
  let filtered = allProducts;
  
  // Filtros básicos
  filtered = filtered.filter(p => !p.profiles || p.profiles.vacation_mode !== true);
  filtered = filtered.filter(p => p.stock === null || p.stock > 0);
  
  // Categoria
  if (currentCategory !== 'Tudo') filtered = filtered.filter(p => p.category === currentCategory);
  
  // Pesquisa
  if (searchTerm) filtered = filtered.filter(p => p.name.toLowerCase().includes(searchTerm));

  // Preço
  if (filterMin !== null) filtered = filtered.filter(p => p.price >= filterMin);
  if (filterMax !== null) filtered = filtered.filter(p => p.price <= filterMax);
  
  // Ordenação
  filtered.sort((a, b) => {
    if (currentSort === 'preco_asc') return a.price - b.price;
    if (currentSort === 'preco_desc') return b.price - a.price;
    // Padrão: Premium primeiro, depois mais recentes
    const aPrem = a.profiles && a.profiles.is_premium ? 1 : 0;
    const bPrem = b.profiles && b.profiles.is_premium ? 1 : 0;
    if (aPrem !== bPrem) return bPrem - aPrem;
    return new Date(b.created_at) - new Date(a.created_at);
  });

  if (filtered.length === 0) { 
    grid.innerHTML = `
      <div class="empty-market-state">
        <i class="fa-solid fa-magnifying-glass"></i>
        <h3>Nenhum produto encontrado</h3>
        <p>Tenta ajustar os filtros ou pesquisar por outro termo.</p>
        <button onclick="clearFilters()" class="btn-primary" style="padding: 10px 20px; width: auto; margin-top: 15px;">Limpar Filtros</button>
      </div>`; 
    return; 
  }

  grid.innerHTML = ''; 
  filtered.forEach(product => {
    const isSellerPremium = product.profiles && product.profiles.is_premium;
    const isFav = userFavorites.includes(product.id);
    const card = document.createElement('div'); 
    card.className = isSellerPremium ? 'product-card premium' : 'product-card';
    
    // Blindagem de imagem
    let imgUrl = product.image_url || '';
    if (imgUrl.includes('unsplash.com')) imgUrl = '';

    const premiumTag = isSellerPremium ? `<div class="premium-tag"><i class="fa-solid fa-crown"></i> Ouro</div>` : '';

    card.onclick = () => openProductSheet(product);

    card.innerHTML = `
      ${premiumTag}
      <div class="product-actions-top">
        <div class="action-btn-card ${isFav ? 'active' : ''}" onclick="event.stopPropagation(); toggleFavorite('${product.id}', this)"><i class="${isFav ? 'fa-solid' : 'fa-regular'} fa-heart"></i></div>
      </div>
      ${imgUrl ? `<img src="${imgUrl}" alt="${product.name}" class="product-image" onerror="this.style.display='none'; this.parentElement.innerHTML += '<div class=\\'product-image img-fallback\\'><i class=\\'fa-solid fa-image-slash\\'></i></div>'">` : `<div class="product-image img-fallback"><i class="fa-solid fa-image-slash"></i></div>`}
      <div class="product-info">
        <div class="product-title">${product.name}</div>
        <div class="product-price">${formatKz(product.price)}</div>
        <div class="product-location"><i class="fa-solid fa-location-dot"></i> Luanda</div>
      </div>`;
    grid.appendChild(card);
  });
}

// ==========================================
// INTERATIVIDADE DO PRODUTO (BOTTOM SHEET)
// ==========================================
function openProductSheet(product) {
  selectedProduct = product;
  if (navigator.vibrate) navigator.vibrate(30); 

  const sheetImage = document.getElementById('sheetImage');
  let sheetImgUrl = product.image_url || '';
  if (sheetImgUrl.includes('unsplash.com')) sheetImgUrl = '';

  if (sheetImgUrl) {
    sheetImage.src = sheetImgUrl;
    sheetImage.style.display = 'block';
  } else {
    sheetImage.src = '';
    sheetImage.style.display = 'none';
  }

  document.getElementById('sheetTitle').innerText = product.name;
  document.getElementById('sheetPrice').innerText = formatKz(product.price);
  document.getElementById('sheetDesc').innerText = product.description || 'Sem descrição disponível para este produto.';
  
  const favIcon = document.getElementById('sheetFavIcon');
  const isFav = userFavorites.includes(product.id);
  favIcon.className = isFav ? 'fa-solid fa-heart' : 'fa-regular fa-heart';
  favIcon.style.color = isFav ? '#ff3366' : 'white';

  document.getElementById('productSheetOverlay').style.display = 'flex';
  document.body.style.overflow = 'hidden';
}

function closeProductSheet(event) {
  if (event && event.target !== event.currentTarget) return;
  document.getElementById('productSheetOverlay').style.display = 'none';
  document.body.style.overflow = 'auto';
  selectedProduct = null;
}

async function toggleSheetFavorite() {
  if (!selectedProduct) return;
  const icon = document.getElementById('sheetFavIcon');
  const isFav = userFavorites.includes(selectedProduct.id);
  
  if (isFav) {
    await supabaseClient.from('favorites').delete().eq('product_id', selectedProduct.id).eq('user_id', currentUser);
    userFavorites = userFavorites.filter(id => id !== selectedProduct.id);
    icon.className = 'fa-regular fa-heart'; icon.style.color = 'white';
  } else {
    await supabaseClient.from('favorites').insert([{ product_id: selectedProduct.id, user_id: currentUser }]);
    userFavorites.push(selectedProduct.id);
    icon.className = 'fa-solid fa-heart'; icon.style.color = '#ff3366';
    if (navigator.vibrate) navigator.vibrate([30, 50, 30]); 
    showToast('Adicionado aos favoritos!', 'success');
  }
  applyFilters(); 
}

function quickBuy() {
  if (!selectedProduct) return;
  window.location.href = `produto.html?id=${selectedProduct.id}`;
}

function chatWithSeller() {
  if (!selectedProduct) return;
  window.location.href = `conversa.html?seller_id=${selectedProduct.seller_id}`;
}

async function toggleFavorite(productId, btnElement) {
  const isFav = userFavorites.includes(productId);
  if (isFav) {
    await supabaseClient.from('favorites').delete().eq('product_id', productId).eq('user_id', currentUser);
    userFavorites = userFavorites.filter(id => id !== productId);
    btnElement.classList.remove('active'); btnElement.innerHTML = '<i class="fa-regular fa-heart"></i>';
  } else {
    await supabaseClient.from('favorites').insert([{ product_id: productId, user_id: currentUser }]);
    userFavorites.push(productId);
    btnElement.classList.add('active'); btnElement.innerHTML = '<i class="fa-solid fa-heart"></i>';
    if (navigator.vibrate) navigator.vibrate([30, 50, 30]);
    showToast('Adicionado aos favoritos!', 'success');
  }
}

init();