let currentUser = null; 
let allProducts = []; 
let currentCategory = 'Tudo'; 
let userFavorites = [];
let filterMin = null; 
let filterMax = null;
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

function openFilterModal() { document.getElementById('filterModal').style.display = 'flex'; /* ... */ }

async function init() {
  const { data: { session } } = await supabaseClient.auth.getSession();
  if (!session) { window.location.href = 'index.html'; return; }
  currentUser = session.user.id;
  await loadFavorites();
  await loadProducts();
}

async function loadFavorites() {
  const { data } = await supabaseClient.from('favorites').select('product_id').eq('user_id', currentUser);
  if (data) userFavorites = data.map(f => f.product_id);
}

async function loadProducts() {
  const grid = document.getElementById('productsGrid');
  const { data: products, error } = await supabaseClient
    .from('products')
    .select('id, name, price, image_url, category, stock, description, seller_id, profiles!seller_id(is_premium, vacation_mode)')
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
  
  filtered = filtered.filter(p => !p.profiles || p.profiles.vacation_mode !== true);
  filtered = filtered.filter(p => p.stock === null || p.stock > 0);
  
  if (currentCategory !== 'Tudo') filtered = filtered.filter(p => p.category === currentCategory);
  if (searchTerm) filtered = filtered.filter(p => p.name.toLowerCase().includes(searchTerm));
  
  filtered.sort((a, b) => {
    const aPrem = a.profiles && a.profiles.is_premium ? 1 : 0;
    const bPrem = b.profiles && b.profiles.is_premium ? 1 : 0;
    return bPrem - aPrem;
  });

  if (filtered.length === 0) { 
    grid.innerHTML = '<p style="color: white; grid-column: span 2; text-align: center;">Nenhum produto encontrado.</p>'; 
    return; 
  }

  grid.innerHTML = ''; 
  filtered.forEach(product => {
    const isSellerPremium = product.profiles && product.profiles.is_premium;
    const isFav = userFavorites.includes(product.id);
    const card = document.createElement('div'); card.className = isSellerPremium ? 'product-card premium' : 'product-card';
    const imgUrl = product.image_url || 'https://via.placeholder.com/150?text=Sem+Foto';
    const premiumTag = isSellerPremium ? `<div class="premium-tag"><i class="fa-solid fa-crown"></i> Ouro</div>` : '';

    card.onclick = () => openProductSheet(product);

    card.innerHTML = `
      ${premiumTag}
      <div class="product-actions-top">
        <div class="action-btn-card ${isFav ? 'active' : ''}" onclick="event.stopPropagation(); toggleFavorite('${product.id}', this)"><i class="${isFav ? 'fa-solid' : 'fa-regular'} fa-heart"></i></div>
      </div>
      <img src="${imgUrl}" alt="${product.name}" class="product-image" onerror="this.src='https://via.placeholder.com/150?text=Erro'">
      <div class="product-info">
        <div class="product-title">${product.name}</div>
        <div class="product-price">${formatKz(product.price)}</div>
        <div class="product-location"><i class="fa-solid fa-location-dot"></i> Luanda</div>
      </div>`;
    grid.appendChild(card);
  });
}

// ✅ INTERATIVIDADE DO PRODUTO (BOTTOM SHEET)
function openProductSheet(product) {
  selectedProduct = product;
  if (navigator.vibrate) navigator.vibrate(30); // Háptico no telemóvel

  document.getElementById('sheetImage').src = product.image_url || 'https://via.placeholder.com/400?text=Sem+Foto';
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
    if (navigator.vibrate) navigator.vibrate([30, 50, 30]); // Háptico de coração
    showToast('Adicionado aos favoritos!', 'success');
  }
  applyFilters(); // Atualiza o grid por trás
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