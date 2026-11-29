let currentUser = null;
let fileA = null; let fileB = null;
let typeA = 'image'; let typeB = 'image';

function showToast(message, type = 'success') {
  const toast = document.createElement('div');
  toast.className = `fly-toast ${type}`;
  toast.innerHTML = `<i class="fa-solid ${type === 'success' ? 'fa-check-circle' : 'fa-exclamation-circle'}"></i> ${message}`;
  document.body.appendChild(toast);
  void toast.offsetWidth;
  toast.classList.add('show');
  setTimeout(() => { toast.classList.remove('show'); setTimeout(() => toast.remove(), 300); }, 3000);
}

function togglePrivateInput(val) {
  document.getElementById('inviteGroup').style.display = val === 'private' ? 'block' : 'none';
}

function toggleTeamMode(isTeam) {
  document.getElementById('labelA').innerText = isTeam ? 'Equipa A' : 'Opção A';
  document.getElementById('labelB').innerText = isTeam ? 'Equipa B' : 'Opção B';
  document.getElementById('textA').placeholder = isTeam ? 'Nome da Equipa A' : 'Texto Opção A';
  document.getElementById('textB').placeholder = isTeam ? 'Nome da Equipa B' : 'Texto Opção B';
}

async function init() {
  const { data: { session } } = await supabaseClient.auth.getSession();
  if (!session) { window.location.href = 'index.html'; return; }
  currentUser = session.user.id;
}

function previewMedia(event, option) {
  const file = event.target.files[0];
  if (!file) return;
  
  const fileType = file.type.split('/')[0]; // 'image', 'video', 'audio'
  
  if (option === 'A') { fileA = file; typeA = fileType; }
  if (option === 'B') { fileB = file; typeB = fileType; }

  const url = URL.createObjectURL(file);
  const previewDiv = document.getElementById(`preview${option}`);
  const placeholder = document.getElementById(`placeholder${option}`);
  
  if (fileType === 'video') {
    previewDiv.innerHTML = `<video src="${url}" autoplay loop muted playsinline style="width:100%; height:100%; object-fit:cover;"></video>`;
  } else if (fileType === 'audio') {
    previewDiv.innerHTML = `<div style="display:flex; flex-direction:column; align-items:center; justify-content:center; height:100%; background:rgba(0,0,0,0.5);">
      <i class="fa-solid fa-music" style="font-size:2rem; color:var(--neon); margin-bottom:10px;"></i>
      <audio src="${url}" controls style="width:90%;"></audio>
    </div>`;
  } else {
    previewDiv.innerHTML = `<img src="${url}" style="width:100%; height:100%; object-fit:cover;">`;
  }
  
  previewDiv.style.display = 'block';
  placeholder.style.display = 'none';
}

async function publishDuel() {
  const btn = document.getElementById('btnPublish');
  const question = document.getElementById('question').value.trim();
  const textA = document.getElementById('textA').value.trim() || 'Opção A';
  const textB = document.getElementById('textB').value.trim() || 'Opção B';
  const audience = document.getElementById('audience').value;
  const durationMinutes = parseInt(document.getElementById('duration').value);
  const mode = document.getElementById('mode').value;
  
  const isTeamMode = document.getElementById('isTeamMode').checked;
  const bestOfThree = document.getElementById('bestOfThree').checked;
  const allowJustification = document.getElementById('allowJustification').checked;
  const allowComments = document.getElementById('allowComments').checked;
  const allowTiebreaker = document.getElementById('allowTiebreaker').checked;

  if (!question) { showToast('Escreve a pergunta do duelo!', 'error'); return; }
  if (!fileA || !fileB) { showToast('Adiciona uma mídia para cada opção!', 'error'); return; }

  let invitedIds = [];
  if (audience === 'private') {
    const rawText = document.getElementById('invitedUsersInput').value;
    const usernames = rawText.split(',').map(u => u.trim().replace('@', '')).filter(u => u);
    if (usernames.length > 0) {
      const { data: profiles } = await supabaseClient.from('profiles').select('id').in('username', usernames);
      if (profiles) invitedIds = profiles.map(p => p.id);
    }
  }

  btn.disabled = true;
  btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> A publicar...';

  try {
    const extA = fileA.name.split('.').pop();
    const pathA = `duelos/${currentUser}_${Date.now()}_A.${extA}`;
    await supabaseClient.storage.from('fly_bucket').upload(pathA, fileA);
    const { data: urlA } = supabaseClient.storage.from('fly_bucket').getPublicUrl(pathA);

    const extB = fileB.name.split('.').pop();
    const pathB = `duelos/${currentUser}_${Date.now()}_B.${extB}`;
    await supabaseClient.storage.from('fly_bucket').upload(pathB, fileB);
    const { data: urlB } = supabaseClient.storage.from('fly_bucket').getPublicUrl(pathB);

    const endsAt = new Date();
    endsAt.setMinutes(endsAt.getMinutes() + durationMinutes);

    const { data: newDuel, error } = await supabaseClient.from('duels').insert([{
      creator_id: currentUser,
      question: question,
      option_a_text: textA,
      option_a_image: urlA.publicUrl,
      option_a_type: typeA,
      option_b_text: textB,
      option_b_image: urlB.publicUrl,
      option_b_type: typeB,
      audience: audience,
      invited_users: invitedIds,
      mode: mode,
      allow_comments: allowComments,
      is_team_mode: isTeamMode,
      best_of_three: bestOfThree,
      allow_justification: allowJustification,
      allow_tiebreaker: allowTiebreaker,
      ends_at: endsAt.toISOString()
    }]).select().single();

    if (error) throw error;

    if (audience === 'friends') {
      const { data: friendships } = await supabaseClient.from('friendships').select('requester_id, addressee_id').eq('status', 'aceite').or(`requester_id.eq.${currentUser},addressee_id.eq.${currentUser}`);
      if (friendships) {
        const notifs = friendships.map(f => ({
          user_id: f.requester_id === currentUser ? f.addressee_id : f.requester_id,
          sender_id: currentUser, type: 'duel_new', post_id: newDuel.id
        }));
        await supabaseClient.from('notifications').insert(notifs);
      }
    }
    
    if (audience === 'private' && invitedIds.length > 0) {
      const notifs = invitedIds.map(id => ({
        user_id: id, sender_id: currentUser, type: 'duel_new', post_id: newDuel.id
      }));
      await supabaseClient.from('notifications').insert(notifs);
    }

    showToast('Duelo criado com sucesso! 🏆', 'success');
    setTimeout(() => { window.location.href = 'duelos.html'; }, 1500);

  } catch (err) {
    console.error(err);
    showToast('Erro ao publicar duelo: ' + err.message, 'error');
    btn.disabled = false;
    btn.innerHTML = '<i class="fa-solid fa-paper-plane"></i> Publicar Duelo';
  }
}

init();