/* ═══════════════════════════════════════════════
   FLY · Grupos (Lista + Criar) v1.1
   Fix: URLs vazias ("" não null) causavam erro
   ═══════════════════════════════════════════════ */

let currentUser = null;
let currentTab = 'meus';
let myGroups = [];
let allPublicGroups = [];
let selectedCoverFile = null;

// ─── INIT ──────────────────────────────────────
document.addEventListener('DOMContentLoaded', async () => {
  const { data: { session } } = await supabaseClient.auth.getSession();
  if (!session) { window.location.href = 'index.html'; return; }
  currentUser = session.user.id;
  await loadGroups();
});

// ─── CARREGAR GRUPOS ──────────────────────────
async function loadGroups() {
  const listEl = document.getElementById('groupsList');
  listEl.innerHTML = `<div class="empty-groups"><i class="fa-solid fa-spinner fa-spin"></i><p>A carregar...</p></div>`;

  // Grupos onde o user é membro
  const { data: memberships } = await supabaseClient
    .from('group_members')
    .select('group_id, role')
    .eq('user_id', currentUser)
    .eq('status', 'active');

  const myGroupIds = (memberships || []).map(m => m.group_id);

  if (myGroupIds.length > 0) {
    const { data: gs } = await supabaseClient
      .from('groups')
      .select('*')
      .in('id', myGroupIds)
      .order('updated_at', { ascending: false });
    myGroups = gs || [];
  } else {
    myGroups = [];
  }

  // Grupos públicos (para explorar)
  const { data: pub } = await supabaseClient
    .from('groups')
    .select('*')
    .eq('is_private', false)
    .order('members_count', { ascending: false })
    .limit(50);
  allPublicGroups = pub || [];

  renderGroups();
}

function renderGroups() {
  const listEl = document.getElementById('groupsList');
  let source = currentTab === 'meus' ? myGroups : allPublicGroups;

  if (source.length === 0) {
    listEl.innerHTML = `<div class="empty-groups">
      <i class="fa-solid fa-users"></i>
      <p>${currentTab === 'meus' ? 'Ainda não estás em nenhum grupo.' : 'Sem grupos públicos ainda.'}</p>
    </div>`;
    return;
  }

  listEl.innerHTML = source.map(g => renderGroupCard(g)).join('');
}

function renderGroupCard(g) {
  const initial = (g.name || 'G').charAt(0).toUpperCase();
  
  // ✅ FIX: só usa a URL se não for vazia ("" ou espaços)
  const imgSrc = (g.avatar_url && g.avatar_url.trim()) 
              || (g.cover_url && g.cover_url.trim()) 
              || '';
  
  const avatarHtml = imgSrc
    ? `<img src="${escapeHtml(imgSrc)}" class="group-card-avatar" onerror="this.outerHTML='<div class=&quot;group-card-avatar&quot;>${initial}</div>'">`
    : `<div class="group-card-avatar">${initial}</div>`;
  
  const lockIcon = g.is_private ? '<i class="fa-solid fa-lock"></i>' : '';
  return `
    <div class="group-card" onclick="openGroup('${g.id}')">
      ${avatarHtml}
      <div class="group-card-info">
        <h3>${escapeHtml(g.name)} ${lockIcon}</h3>
        <p>${escapeHtml(g.description || 'Sem descrição')}</p>
        <div class="group-card-meta">
          <i class="fa-solid fa-user-group"></i>
          ${g.members_count || 0} membros
        </div>
      </div>
      <i class="fa-solid fa-chevron-right group-card-chevron"></i>
    </div>`;
}

// ─── TABS ─────────────────────────────────────
function switchGroupTab(tab) {
  currentTab = tab;
  document.querySelectorAll('.tab-g').forEach(t => t.classList.toggle('active', t.dataset.tab === tab));
  renderGroups();
}

// ─── PESQUISA ─────────────────────────────────
function filterGroups(query) {
  const q = query.trim().toLowerCase();
  const source = currentTab === 'meus' ? myGroups : allPublicGroups;
  if (!q) { renderGroups(); return; }
  const filtered = source.filter(g =>
    (g.name || '').toLowerCase().includes(q) ||
    (g.description || '').toLowerCase().includes(q)
  );
  const listEl = document.getElementById('groupsList');
  if (filtered.length === 0) {
    listEl.innerHTML = `<div class="empty-groups"><i class="fa-solid fa-magnifying-glass"></i><p>Sem resultados.</p></div>`;
    return;
  }
  listEl.innerHTML = filtered.map(g => renderGroupCard(g)).join('');
}

// ─── ABRIR GRUPO ──────────────────────────────
async function openGroup(groupId) {
  // Verificar se é membro
  const { data: member } = await supabaseClient
    .from('group_members')
    .select('id')
    .eq('group_id', groupId)
    .eq('user_id', currentUser)
    .eq('status', 'active')
    .maybeSingle();

  if (member) {
    window.location.href = `grupo.html?id=${groupId}`;
    return;
  }

  // Verificar se é público
  const { data: g } = await supabaseClient
    .from('groups').select('is_private, name').eq('id', groupId).single();

  if (!g) { showToast('Grupo não encontrado.', 'error'); return; }

  if (g.is_private) {
    showToast('Grupo privado. Precisas de convite.', 'error');
    return;
  }

  // Entrar automaticamente
  const { error } = await supabaseClient
    .from('group_members')
    .insert([{ group_id: groupId, user_id: currentUser, role: 'member', status: 'active' }]);

  if (error) {
    if (error.code === '23505') {
      window.location.href = `grupo.html?id=${groupId}`;
      return;
    }
    showToast('Erro ao entrar: ' + error.message, 'error');
    return;
  }

  showToast('Entraste no grupo!', 'success');
  window.location.href = `grupo.html?id=${groupId}`;
}

// ─── MODAL CRIAR GRUPO ────────────────────────
function openCreateGroup() {
  document.getElementById('createGroupModal').classList.add('open');
  document.getElementById('groupName').value = '';
  document.getElementById('groupDesc').value = '';
  document.getElementById('groupPrivate').checked = false;
  document.getElementById('groupCoverPreview').src = '';
  document.getElementById('coverPlaceholder').style.display = 'flex';
  selectedCoverFile = null;
}

function closeCreateGroup(event) {
  if (event && event.target !== event.currentTarget) return;
  document.getElementById('createGroupModal').classList.remove('open');
}

function previewGroupCover(event) {
  const file = event.target.files[0];
  if (!file) return;
  selectedCoverFile = file;
  const preview = document.getElementById('groupCoverPreview');
  preview.src = URL.createObjectURL(file);
  preview.style.display = 'block';
  document.getElementById('coverPlaceholder').style.display = 'none';
}

async function createGroup() {
  const name = document.getElementById('groupName').value.trim();
  const desc = document.getElementById('groupDesc').value.trim();
  const isPrivate = document.getElementById('groupPrivate').checked;
  const btn = document.getElementById('btnCreateGroup');

  if (name.length < 3) {
    showToast('Nome deve ter pelo menos 3 caracteres.', 'error'); return;
  }

  btn.disabled = true;
  btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> A criar...';

  let coverUrl = null;
  if (selectedCoverFile) {
    const ext = selectedCoverFile.name.split('.').pop();
    const fileName = `groups/${Date.now()}.${ext}`;
    const { error: upErr } = await supabaseClient.storage.from('fly_bucket').upload(fileName, selectedCoverFile);
    if (!upErr) {
      const { data } = supabaseClient.storage.from('fly_bucket').getPublicUrl(fileName);
      coverUrl = data.publicUrl;
    }
  }

  const { data: created, error } = await supabaseClient
    .from('groups')
    .insert([{
      name, description: desc, cover_url: coverUrl,
      creator_id: currentUser, is_private: isPrivate
    }])
    .select()
    .single();

  if (error) {
    showToast('Erro: ' + error.message, 'error');
    btn.disabled = false;
    btn.innerHTML = 'Criar Grupo';
    return;
  }

  showToast('Grupo criado!', 'success');
  setTimeout(() => {
    window.location.href = `grupo.html?id=${created.id}`;
  }, 800);
}