let currentUser = null; let currentTab = 'posts';
let allSavedPosts = []; let allSavedProducts = [];

let isEditMode = false;
let selectedPostIds = new Set();
let selectedProductIds = new Set();

function showToast(message, type = 'success') {
  const toast = document.createElement('div');
  toast.className = `fly-toast ${type}`;
  toast.innerHTML = `<i class="fa-solid ${type === 'success' ? 'fa-check-circle' : 'fa-exclamation-circle'}"></i> ${message}`;
  document.body.appendChild(toast);
  void toast.offsetWidth;
  toast.classList.add('show');
  setTimeout(() => { toast.classList.remove('show'); setTimeout(() => toast.remove(), 300); }, 3000);
}

function formatKz(value) { return new Intl.NumberFormat('pt-AO', { style: 'currency', currency: 'AOA' }).format(value).replace('AOA', 'Kz'); }

async function updateBadges() {
  if (!currentUser) return;
  const { count: chatCount } = await supabaseClient.from('messages').select('*', { count: 'exact', head: true }).eq('receiver_id', currentUser).eq('is_read', false);
  const chatBadge = document.getElementById('chat-badge');
  if (chatBadge) { if (chatCount > 0) { chatBadge.innerText = chatCount; chatBadge.style.display = 'flex'; } else { chatBadge.style.display = 'none'; } }
}

async function init() {
  const { data: { session } } = await supabaseClient.auth.getSession();
  if (!session) { window.location.href = 'index.html'; return; }
  currentUser = session.user.id;
  updateBadges(); setInterval(updateBadges, 10000);
  loadContent();
}

function switchTab(tab) {
  if (isEditMode) toggleEditMode();
  currentTab = tab;
  document.getElementById('tabPosts').classList.toggle('active', tab === 'posts');
  document.getElementById('tabProdutos').classList.toggle('active', tab === 'produtos');
  const searchInput = document.getElementById('searchInput');
  if (searchInput) searchInput.value = '';
  
  const sortSelect = document.getElementById('sortSelect');
  if (tab === 'posts') {
    sortSelect.innerHTML = `<option value="recent">Recentes</option>`;
    sortSelect.disabled = true;
    sortSelect.style.opacity = '0.5';
  } else {
    sortSelect.innerHTML = `<option value="recent">Recentes</option><option value="price_asc">Preço ↑</option><option value="price_desc">Preço ↓</option>`;
    sortSelect.disabled = false;
    sortSelect.style.opacity = '1';
  }
  
  loadContent();
}

async function loadContent() {
  const area = document.getElementById('contentArea');
  const filterBar = document.getElementById('filterBar');
  const btnEditMode = document.getElementById('btnEditMode');
  
  if (filterBar) filterBar.style.display = 'flex';
  if (btnEditMode) btnEditMode.style.display = 'block';

  if (currentTab === 'posts') {
    if (area) area.innerHTML = `<div class="skeleton-post"></div><div class="skeleton-post"></div>`;
    const { data: saved, error } = await supabaseClient.from('saved_posts').select(`post_id, posts ( id, content, media_url, media_type, profiles(username, avatar_url) )`).eq('user_id', currentUser);
    
    if (error) { if (area) area.innerHTML = `<p style="color:var(--danger); text-align:center;">Erro ao carregar.</p>`; return; }
    
    if (!saved || saved.length === 0) { 
      if (filterBar) filterBar.style.display = 'none';
      if (btnEditMode) btnEditMode.style.display = 'none';
      const countEl = document.getElementById('countPostsTab');
      if (countEl) countEl.innerText = '';
      if (area) area.innerHTML = `<div class="empty-state"><i class="fa-regular fa-bookmark"></i><h3>Nenhum post guardado</h3><p>Quando guardares um post, ele aparece aqui.</p><a href="home.html" class="empty-btn">Ir ao Feed</a></div>`; 
      return; 
    }
    
    allSavedPosts = saved.map(item => item.posts).filter(p => p !== null);
    const countEl = document.getElementById('countPostsTab');
    if (countEl) countEl.innerText = `(${allSavedPosts.length})`;
    filterContent();
  } else {
    if (area) area.innerHTML = `<div class="products-grid"><div class="skeleton-card"><div class="skeleton-img"></div><div class="skeleton-text"></div><div class="skeleton-text short"></div></div><div class="skeleton-card"><div class="skeleton-img"></div><div class="skeleton-text"></div><div class="skeleton-text short"></div></div></div>`;
    const { data: favs, error: favError } = await supabaseClient.from('favorites').select('product_id').eq('user_id', currentUser);
    
    if (favError) { if (area) area.innerHTML = `<p style="color:var(--danger); text-align:center;">Erro ao carregar.</p>`; return; }
    
    if (!favs || favs.length === 0) { 
      if (filterBar) filterBar.style.display = 'none';
      if (btnEditMode) btnEditMode.style.display = 'none';
      const countEl = document.getElementById('countProdsTab');
      if (countEl) countEl.innerText = '';
      if (area) area.innerHTML = `<div class="empty-state"><i class="fa-regular fa-heart"></i><h3>Nenhum produto guardado</h3><p>Explora o mercado e guarda os teus favoritos.</p><a href="mercado.html" class="empty-btn">Ir ao Mercado</a></div>`; 
      return; 
    }
    
    const productIds = favs.map(f => f.product_id);
    const { data: products, error: prodError } = await supabaseClient.from('products').select('id, name, price, image_url').in('id', productIds);
    
    if (prodError || !products || products.length === 0) { 
      if (filterBar) filterBar.style.display = 'none';
      if (btnEditMode) btnEditMode.style.display = 'none';
      const countEl = document.getElementById('countProdsTab');
      if (countEl) countEl.innerText = '';
      if (area) area.innerHTML = `<div class="empty-state"><i class="fa-solid fa-box-open"></i><h3>Produtos indisponíveis</h3><p>Os produtos que guardaste já não estão à venda.</p><a href="mercado.html" class="empty-btn">Ir ao Mercado</a></div>`; 
      return; 
    }
    
    allSavedProducts = products;
    const countEl = document.getElementById('countProdsTab');
    if (countEl) countEl.innerText = `(${allSavedProducts.length})`;
    filterContent();
  }
}

function toggleEditMode() {
  isEditMode = !isEditMode;
  const btn = document.getElementById('btnEditMode');
  const body = document.body;
  const bulkBar = document.getElementById('bulkActionBar');
  if (!btn || !bulkBar) return;

  if (isEditMode) {
    btn.innerText = 'Concluir';
    btn.classList.add('active');
    body.classList.add('edit-mode-on');
    bulkBar.classList.add('show');
    selectedPostIds.clear(); selectedProductIds.clear();
    updateBulkBar();
  } else {
    btn.innerText = 'Editar';
    btn.classList.remove('active');
    body.classList.remove('edit-mode-on');
    bulkBar.classList.remove('show');
    selectedPostIds.clear(); selectedProductIds.clear();
  }
  filterContent();
}

function toggleSelection(event, id, type) {
  if (!isEditMode) return;
  event.stopPropagation();
  const set = type === 'post' ? selectedPostIds : selectedProductIds;
  if (set.has(id)) set.delete(id); else set.add(id);
  updateBulkBar();
  filterContent();
}

function updateBulkBar() {
  const totalSelected = selectedPostIds.size + selectedProductIds.size;
  const countEl = document.getElementById('selectedCount');
  const deleteBtn = document.getElementById('btnBulkDelete');
  if (countEl) countEl.innerText = `${totalSelected} selecionado(s)`;
  if (deleteBtn) deleteBtn.disabled = totalSelected === 0;
}

async function executeBulkDelete() {
  const total = selectedPostIds.size + selectedProductIds.size;
  if (total === 0) return;
  if (!confirm(`Tens a certeza que queres apagar ${total} item(ns) dos guardados?`)) return;

  const btn = document.getElementById('btnBulkDelete');
  if (btn) { btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> A apagar...'; btn.disabled = true; }

  if (selectedPostIds.size > 0) { await supabaseClient.from('saved_posts').delete().in('post_id', Array.from(selectedPostIds)).eq('user_id', currentUser); }
  if (selectedProductIds.size > 0) { await supabaseClient.from('favorites').delete().in('product_id', Array.from(selectedProductIds)).eq('user_id', currentUser); }

  showToast(`${total} item(ns) removidos.`, 'success');
  toggleEditMode();
  loadContent();
}

function filterContent() {
  const searchEl = document.getElementById('searchInput');
  const sortEl = document.getElementById('sortSelect');
  const query = searchEl ? searchEl.value.toLowerCase() : '';
  const sortValue = sortEl ? sortEl.value : 'recent';
  const area = document.getElementById('contentArea');
  if (!area) return;

  if (currentTab === 'posts') {
    const filtered = allSavedPosts.filter(post => (post.content && post.content.toLowerCase().includes(query)) || (post.profiles && post.profiles.username.toLowerCase().includes(query)));
    if (filtered.length === 0) { area.innerHTML = `<div class="empty-state"><i class="fa-solid fa-magnifying-glass"></i><h3>Nenhum resultado</h3><p>Tenta pesquisar por outra palavra.</p></div>`; return; }

    area.innerHTML = '';
    filtered.forEach(post => {
      const author = post.profiles ? escapeHtml(post.profiles.username) : 'Utilizador';
      // ✅ CORREÇÃO: Caminho do avatar default
      const avatar = post.profiles && post.profiles.avatar_url ? post.profiles.avatar_url : '../assets/default-avatar.png';
      const isSelected = selectedPostIds.has(post.id);
      
      let mediaHtml = '';
      if (post.media_url) {
        if (post.media_type === 'video') mediaHtml = `<video src="${escapeHtml(post.media_url)}" style="width:100%; border-radius:8px; margin-top:8px; max-height:150px; object-fit:cover;" muted></video>`;
        else mediaHtml = `<img src="${escapeHtml(post.media_url)}" style="width:100%; border-radius:8px; margin-top:8px; max-height:150px; object-fit:cover;" onerror="this.src='https://via.placeholder.com/300?text=Imagem+Indisponivel'">`;
      }

      const clickAction = isEditMode ? `onclick="toggleSelection(event, '${post.id}', 'post')"` : `onclick="window.location.href='home.html'"`;

      area.innerHTML += `
        <div class="post-card ${isSelected ? 'selected' : ''}" ${clickAction}>
          <div class="checkbox-select"><i class="fa-solid fa-check"></i></div>
          <div class="btn-remove-fav" onclick="removeSavedPost(event, '${post.id}')"><i class="fa-solid fa-trash"></i></div>
          <div class="post-header"><img src="${escapeHtml(avatar)}"><h4>${author}</h4></div>
          <div class="post-content">${post.content || 'Publicação multimédia'}</div>
          ${mediaHtml}
        </div>`;
    });
  } else {
    let filtered = allSavedProducts.filter(p => p.name.toLowerCase().includes(query));
    if (sortValue === 'price_asc') filtered.sort((a, b) => a.price - b.price);
    else if (sortValue === 'price_desc') filtered.sort((a, b) => b.price - a.price);

    if (filtered.length === 0) { area.innerHTML = `<div class="empty-state"><i class="fa-solid fa-magnifying-glass"></i><h3>Nenhum resultado</h3><p>Tenta pesquisar por outro nome.</p></div>`; return; }

    area.innerHTML = '<div class="products-grid" id="favGrid"></div>';
    const grid = document.getElementById('favGrid');
    
    filtered.forEach(p => {
      const imgUrl = p.image_url || 'https://via.placeholder.com/150?text=Sem+Foto';
      const isSelected = selectedProductIds.has(p.id);
      const clickAction = isEditMode ? `onclick="toggleSelection(event, '${p.id}', 'product')"` : `onclick="window.location.href='produto.html?id=${p.id}'"`;

      grid.innerHTML += `
        <div class="product-card ${isSelected ? 'selected' : ''}" ${clickAction}>
          <div class="checkbox-select"><i class="fa-solid fa-check"></i></div>
          <div class="btn-remove-fav" onclick="removeFavorite(event, '${p.id}')"><i class="fa-solid fa-trash"></i></div>
          <img src="${escapeHtml(imgUrl)}" class="product-image" onerror="this.src='https://via.placeholder.com/150?text=Erro'">
          <div class="product-info"><div class="product-title">${escapeHtml(p.name)}</div><div class="product-price">${formatKz(p.price)}</div></div>
        </div>`;
    });
  }
}

async function removeSavedPost(event, postId) {
  event.stopPropagation();
  if (!confirm('Remover este post dos guardados?')) return;
  const { error } = await supabaseClient.from('saved_posts').delete().eq('post_id', postId).eq('user_id', currentUser);
  if (error) { showToast('Erro ao remover.', 'error'); } else { showToast('Post removido.', 'success'); loadContent(); }
}

async function removeFavorite(event, productId) {
  event.stopPropagation();
  if (!confirm('Remover este produto dos guardados?')) return;
  const { error } = await supabaseClient.from('favorites').delete().eq('product_id', productId).eq('user_id', currentUser);
  if (error) { showToast('Erro ao remover.', 'error'); } else { showToast('Produto removido.', 'success'); loadContent(); }
}

init();