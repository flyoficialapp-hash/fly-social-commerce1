/* ═══════════════════════════════════════════════
   FLY · Momentos (Stories) v2.0
   Ver quem viu + Reações guardadas
   ═══════════════════════════════════════════════ */

let currentUser = null;
let allStories = [];
let userGroups = [];
let currentGroupIndex = 0;
let currentStoryIndex = 0;
let storyTimer = null;
let selectedMediaFile = null;
let selectedMediaType = null;
let viewCountsCache = {}; // { storyId: count }
let currentViewsStoryId = null;
let reactionsCache = {}; // { storyId: [{emoji, total, reacted_by_me}] }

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

// ═══════════════════════════════════════════════
// INIT
// ═══════════════════════════════════════════════
async function init() {
  const { data: { session } } = await supabaseClient.auth.getSession();
  if (!session) { window.location.href = 'index.html'; return; }
  currentUser = session.user.id;
  await loadStories();
}

// ═══════════════════════════════════════════════
// CARREGAR STORIES
// ═══════════════════════════════════════════════
async function loadStories() {
  const list = document.getElementById('momentosList');
  list.innerHTML = `
    <div class="skeleton-story"><div class="skeleton-story-avatar"></div><div class="skeleton-story-info"><div class="skeleton-story-name"></div><div class="skeleton-story-time"></div></div></div>
    <div class="skeleton-story"><div class="skeleton-story-avatar"></div><div class="skeleton-story-info"><div class="skeleton-story-name"></div><div class="skeleton-story-time"></div></div></div>
  `;

  const { data: stories, error } = await supabaseClient
    .from('stories')
    .select(`*, profiles:user_id ( username, avatar_url )`)
    .gt('expires_at', new Date().toISOString())
    .order('created_at', { ascending: false })
    .limit(100);

  if (error) {
    list.innerHTML = `<div class="empty-momentos"><i class="fa-solid fa-triangle-exclamation"></i><h3>Erro ao carregar</h3><p>${escapeHtml(error.message)}</p></div>`;
    return;
  }

  allStories = stories || [];

  // Agrupar por user
  const grouped = {};
  allStories.forEach(story => {
    if (!grouped[story.user_id]) {
      grouped[story.user_id] = {
        userId: story.user_id,
        username: story.profiles?.username || 'Utilizador FLY',
        avatar: story.profiles?.avatar_url || '../assets/default-avatar.png',
        stories: [],
      };
    }
    grouped[story.user_id].stories.push(story);
  });

  userGroups = Object.values(grouped).sort((a, b) => {
    if (a.userId === currentUser) return -1;
    if (b.userId === currentUser) return 1;
    return new Date(b.stories[0].created_at) - new Date(a.stories[0].created_at);
  });

  // ✅ Carregar contagem de visualizações das minhas stories
  await loadViewCounts();

  renderStoriesList();
}

async function loadViewCounts() {
  const myStoryIds = allStories.filter(s => s.user_id === currentUser).map(s => s.id);
  if (myStoryIds.length === 0) { viewCountsCache = {}; return; }

  const { data, error } = await supabaseClient.rpc('get_my_story_view_counts', { p_story_ids: myStoryIds });
  if (error || !data) { viewCountsCache = {}; return; }

  viewCountsCache = {};
  data.forEach(row => { viewCountsCache[row.story_id] = row.view_count; });
}

async function renderStoriesList() {
  const list = document.getElementById('momentosList');
  const empty = document.getElementById('emptyMomentos');

  if (userGroups.length === 0) {
    list.innerHTML = '';
    empty.style.display = 'block';
    return;
  }

  empty.style.display = 'none';
  list.innerHTML = '';

  const { data: views } = await supabaseClient
    .from('story_views')
    .select('story_id')
    .eq('viewer_id', currentUser);
  const viewedIds = new Set((views || []).map(v => v.story_id));

  userGroups.forEach((group, index) => {
    const hasUnseen = group.stories.some(s => !viewedIds.has(s.id));
    const latestStory = group.stories[0];
    const isMyStory = group.userId === currentUser;

    // ✅ Se for minha, calcular total de views da group
    let totalViewsInGroup = 0;
    if (isMyStory) {
      group.stories.forEach(s => {
        totalViewsInGroup += (viewCountsCache[s.id] || 0);
      });
    }

    const card = document.createElement('div');
    card.className = `story-card ${hasUnseen ? 'unseen' : 'seen'}`;
    card.onclick = () => openViewer(index);

    card.innerHTML = `
      <div class="story-avatar-wrap">
        <div class="story-avatar-ring">
          <img src="${escapeHtml(group.avatar)}" class="story-avatar" onerror="this.src='../assets/default-avatar.png'">
        </div>
      </div>
      <div class="story-info">
        <div class="story-name">
          ${escapeHtml(group.username)}
          ${hasUnseen ? '<span class="badge-new">Novo</span>' : ''}
        </div>
        <div class="story-meta">
          <i class="fa-regular fa-clock"></i> ${timeAgo(latestStory.created_at)}
          · <span class="story-count">${group.stories.length} ${group.stories.length === 1 ? 'story' : 'stories'}</span>
          ${isMyStory ? `<span class="story-views-badge"><i class="fa-solid fa-eye"></i> ${totalViewsInGroup}</span>` : ''}
        </div>
      </div>
    `;
    list.appendChild(card);
  });
}

// ═══════════════════════════════════════════════
// VIEWER FULLSCREEN
// ═══════════════════════════════════════════════
function openViewer(groupIndex) {
  currentGroupIndex = groupIndex;
  currentStoryIndex = 0;
  document.getElementById('storyViewer').classList.add('active');
  renderProgressBars();
  renderCurrentStory();
}

function renderProgressBars() {
  const group = userGroups[currentGroupIndex];
  const progress = document.getElementById('storyProgress');
  progress.innerHTML = '';

  group.stories.forEach((s, idx) => {
    const seg = document.createElement('div');
    seg.className = 'progress-segment' + (idx < currentStoryIndex ? ' completed' : '') + (idx === currentStoryIndex ? ' active' : '');
    seg.innerHTML = '<div class="progress-segment-fill"></div>';
    progress.appendChild(seg);
  });
}

async function renderCurrentStory() {
  const group = userGroups[currentGroupIndex];
  if (!group) return closeViewer();

  const story = group.stories[currentStoryIndex];
  if (!story) return closeViewer();

  document.getElementById('storyAuthorAvatar').src = group.avatar;
  document.getElementById('storyAuthorName').innerText = group.username;
  document.getElementById('storyTime').innerText = timeAgo(story.created_at);

  const img = document.getElementById('storyImg');
  const vid = document.getElementById('storyVid');

  clearTimeout(storyTimer);
  img.style.display = 'none';
  vid.style.display = 'none';
  img.removeAttribute('src');
  vid.pause();
  vid.removeAttribute('src');

  if (story.media_type === 'video') {
    vid.style.display = 'block';
    vid.src = story.media_url;
    vid.muted = false;
    vid.play().catch(e => console.log('Autoplay bloqueado'));
    vid.onended = nextStory;
  } else {
    img.style.display = 'block';
    img.src = story.media_url;
    storyTimer = setTimeout(nextStory, 5000);
  }

  renderProgressBars();

  const isMyStory = group.userId === currentUser;

  // ✅ Mostrar footer correto
  if (isMyStory) {
    document.getElementById('storyFooter').style.display = 'none';
    document.getElementById('storyFooterOwner').style.display = 'flex';
    await refreshViewCountForCurrent(story.id);
  } else {
    document.getElementById('storyFooter').style.display = 'flex';
    document.getElementById('storyFooterOwner').style.display = 'none';
    markStoryViewed(story.id);
  }

  // ✅ Carregar e mostrar reações
  await loadReactionsForCurrent(story.id);
}

async function refreshViewCountForCurrent(storyId) {
  const { data } = await supabaseClient.rpc('get_my_story_view_counts', { p_story_ids: [storyId] });
  const count = data && data[0] ? data[0].view_count : 0;
  viewCountsCache[storyId] = count;
  const el = document.getElementById('storyViewsCount');
  if (el) el.innerText = count;
}

async function markStoryViewed(storyId) {
  try {
    await supabaseClient.from('story_views').insert([{ story_id: storyId, viewer_id: currentUser }]);
  } catch (err) { /* ignora duplicados */ }
}

async function loadReactionsForCurrent(storyId) {
  const bar = document.getElementById('storyReactionsBar');
  
  const { data, error } = await supabaseClient.rpc('get_story_reactions_summary', { p_story_id: storyId });
  
  if (error || !data || data.length === 0) {
    bar.style.display = 'none';
    reactionsCache[storyId] = [];
    return;
  }

  reactionsCache[storyId] = data;
  bar.innerHTML = '';
  
  data.forEach(r => {
    const badge = document.createElement('div');
    badge.className = 'reaction-badge' + (r.reacted_by_me ? ' reacted-by-me' : '');
    badge.innerHTML = `<span>${r.emoji}</span><span class="count">${r.total}</span>`;
    bar.appendChild(badge);
  });
  
  bar.style.display = 'flex';
}

function nextStory() {
  const group = userGroups[currentGroupIndex];
  if (!group) return;

  if (currentStoryIndex < group.stories.length - 1) {
    currentStoryIndex++;
    renderCurrentStory();
  } else {
    if (currentGroupIndex < userGroups.length - 1) {
      currentGroupIndex++;
      currentStoryIndex = 0;
      renderCurrentStory();
    } else {
      closeViewer();
    }
  }
}

function prevStory() {
  const group = userGroups[currentGroupIndex];
  if (!group) return;

  if (currentStoryIndex > 0) {
    currentStoryIndex--;
    renderCurrentStory();
  } else {
    if (currentGroupIndex > 0) {
      currentGroupIndex--;
      currentStoryIndex = userGroups[currentGroupIndex].stories.length - 1;
      renderCurrentStory();
    }
  }
}

function closeViewer() {
  clearTimeout(storyTimer);
  document.getElementById('storyViewer').classList.remove('active');
  const vid = document.getElementById('storyVid');
  vid.pause();
  vid.removeAttribute('src');
  const img = document.getElementById('storyImg');
  img.removeAttribute('src');
  document.getElementById('storyReactionsBar').style.display = 'none';
  loadStories();
}

// ═══════════════════════════════════════════════
// ✅ REAÇÕES GUARDADAS
// ═══════════════════════════════════════════════
async function reactToStory(emoji, btn) {
  const group = userGroups[currentGroupIndex];
  if (!group) return;
  const story = group.stories[currentStoryIndex];
  if (!story) return;

  btn.classList.add('reacted');
  setTimeout(() => btn.classList.remove('reacted'), 1000);

  // Verificar se já reagiu com este emoji
  const cached = reactionsCache[story.id] || [];
  const existing = cached.find(r => r.emoji === emoji && r.reacted_by_me);

  try {
    if (existing) {
      // Remover reação
      await supabaseClient.from('story_reactions')
        .delete()
        .eq('story_id', story.id)
        .eq('user_id', currentUser)
        .eq('emoji', emoji);
      showToast('Reação removida', 'success');
    } else {
      // Adicionar reação
      const { error } = await supabaseClient.from('story_reactions')
        .insert([{ story_id: story.id, user_id: currentUser, emoji }]);
      
      if (error && !error.message.includes('duplicate')) throw error;
      showToast(`Reagiste com ${emoji}`, 'success');
    }

    // Recarregar reações
    await loadReactionsForCurrent(story.id);
  } catch (err) {
    console.error('Erro ao reagir:', err);
    showToast('Erro ao reagir.', 'error');
  }
}

// ═══════════════════════════════════════════════
// ✅ VER QUEM VIU
// ═══════════════════════════════════════════════
async function openViewersModal() {
  const group = userGroups[currentGroupIndex];
  if (!group) return;
  const story = group.stories[currentStoryIndex];
  if (!story) return;

  // Só o owner pode ver
  if (story.user_id !== currentUser) {
    showToast('Só podes ver quem viu as tuas próprias stories.', 'error');
    return;
  }

  currentViewsStoryId = story.id;
  document.getElementById('viewersModal').style.display = 'flex';
  document.getElementById('viewersList').innerHTML = '<p style="text-align: center; color: var(--text-muted);"><i class="fa-solid fa-spinner fa-spin"></i> A carregar...</p>';
  
  const { data, error } = await supabaseClient.rpc('get_story_viewers', { p_story_id: story.id });
  
  const list = document.getElementById('viewersList');
  
  if (error) {
    list.innerHTML = `<p style="text-align: center; color: var(--danger);">Erro: ${escapeHtml(error.message)}</p>`;
    return;
  }

  if (!data || data.length === 0) {
    list.innerHTML = `<div class="empty-viewers"><i class="fa-solid fa-eye-slash"></i><p>Ainda ninguém viu este momento.</p></div>`;
    return;
  }

  list.innerHTML = '';
  data.forEach(v => {
    const item = document.createElement('div');
    item.className = 'viewer-item';
    item.innerHTML = `
      <img src="${escapeHtml(v.avatar_url || '../assets/default-avatar.png')}" onerror="this.src='../assets/default-avatar.png'">
      <div class="viewer-info">
        <div class="viewer-name">${escapeHtml(v.username)}</div>
        <div class="viewer-time">${timeAgo(v.viewed_at)}</div>
      </div>
    `;
    item.onclick = () => { window.location.href = `perfil.html?id=${v.viewer_id}`; };
    list.appendChild(item);
  });
}

function closeViewersModal(event) {
  if (event && event.target !== event.currentTarget) return;
  document.getElementById('viewersModal').style.display = 'none';
  currentViewsStoryId = null;
}

// ═══════════════════════════════════════════════
// CRIAR MOMENTO
// ═══════════════════════════════════════════════
function openCreateStory() {
  selectedMediaFile = null;
  selectedMediaType = null;
  document.getElementById('storyPreviewImg').style.display = 'none';
  document.getElementById('storyPreviewVideo').style.display = 'none';
  document.getElementById('storyUploadPlaceholder').style.display = 'flex';
  document.getElementById('btnPublishStory').disabled = true;
  document.getElementById('storyMediaInput').value = '';
  document.getElementById('createStoryModal').style.display = 'flex';
}

function closeCreateStory() {
  document.getElementById('createStoryModal').style.display = 'none';
  selectedMediaFile = null;
  selectedMediaType = null;
}

function previewStory(event) {
  const file = event.target.files[0];
  if (!file) return;

  const isVideo = file.type.startsWith('video/');
  const sizeMB = file.size / 1024 / 1024;
  const maxMB = isVideo ? 30 : 10;

  if (sizeMB > maxMB) {
    showToast(`Ficheiro muito grande (${sizeMB.toFixed(1)}MB). Máx: ${maxMB}MB.`, 'error');
    event.target.value = '';
    return;
  }

  selectedMediaFile = file;
  selectedMediaType = isVideo ? 'video' : 'image';

  const img = document.getElementById('storyPreviewImg');
  const vid = document.getElementById('storyPreviewVideo');
  const placeholder = document.getElementById('storyUploadPlaceholder');

  img.style.display = 'none';
  vid.style.display = 'none';
  placeholder.style.display = 'none';

  const url = URL.createObjectURL(file);
  if (isVideo) {
    vid.src = url;
    vid.style.display = 'block';
  } else {
    img.src = url;
    img.style.display = 'block';
  }

  document.getElementById('btnPublishStory').disabled = false;
}

async function publishStory() {
  if (!selectedMediaFile) return;

  const btn = document.getElementById('btnPublishStory');
  btn.disabled = true;
  btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> A publicar...';

  try {
    const fileExt = selectedMediaFile.name.split('.').pop();
    const fileName = `stories/${currentUser}_${Date.now()}.${fileExt}`;

    const { error: uploadError } = await supabaseClient.storage.from('fly_bucket').upload(fileName, selectedMediaFile);
    if (uploadError) throw uploadError;

    const { data: publicUrl } = supabaseClient.storage.from('fly_bucket').getPublicUrl(fileName);
    const mediaUrl = publicUrl.publicUrl;

    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

    const { error: dbError } = await supabaseClient.from('stories').insert([{
      user_id: currentUser,
      media_url: mediaUrl,
      media_type: selectedMediaType,
      expires_at: expiresAt,
    }]);
    if (dbError) throw dbError;

    showToast('Momento publicado! 🎉', 'success');
    closeCreateStory();
    await loadStories();

  } catch (err) {
    console.error('Erro ao publicar story:', err);
    showToast('Erro: ' + err.message, 'error');
    btn.disabled = false;
    btn.innerHTML = '<i class="fa-solid fa-paper-plane"></i> Publicar Momento';
  }
}

// ═══════════════════════════════════════════════
// TECLADO
// ═══════════════════════════════════════════════
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (document.getElementById('viewersModal').style.display === 'flex') closeViewersModal();
    else closeViewer();
  }
  if (e.key === 'ArrowRight') nextStory();
  if (e.key === 'ArrowLeft') prevStory();
});

init();