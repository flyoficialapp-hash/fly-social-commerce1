let currentUser = null;
let currentTab = 'denuncias';
let totalAdminsCount = 0;

function showToast(message, type = 'success') {
  const toast = document.createElement('div');
  toast.className = `fly-toast ${type}`;
  toast.innerHTML = `<i class="fa-solid ${type === 'success' ? 'fa-check-circle' : 'fa-exclamation-circle'}"></i> ${message}`;
  document.body.appendChild(toast);
  void toast.offsetWidth;
  toast.classList.add('show');
  setTimeout(() => { toast.classList.remove('show'); setTimeout(() => toast.remove(), 300); }, 3000);
}

async function init() {
  const { data: { session } } = await supabaseClient.auth.getSession();
  if (!session) { window.location.href = 'index.html'; return; }
  currentUser = session.user.id;

  const { data: profile } = await supabaseClient.from('profiles').select('is_admin').eq('id', currentUser).single();
  if (!profile || !profile.is_admin) {
    alert('Acesso negado. Apenas administradores podem aceder a esta página.');
    window.location.href = 'home.html';
    return;
  }

  await countAdmins(); 
  loadContent();
}

async function countAdmins() {
  const { count } = await supabaseClient
    .from('profiles')
    .select('*', { count: 'exact', head: true })
    .eq('is_admin', true);
  totalAdminsCount = count || 0;
}

function switchTab(tab, el) {
  currentTab = tab;
  document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
  el.classList.add('active');
  loadContent();
}

async function loadContent() {
  const area = document.getElementById('contentArea');
  area.innerHTML = `<div class="skeleton-admin-card"></div><div class="skeleton-admin-card"></div>`;

  if (currentTab === 'denuncias') {
    const { data: reports } = await supabaseClient.from('reports').select(`*, profiles:reporter_id(username)`).eq('status', 'pendente').order('created_at', { ascending: false });
    if (!reports || reports.length === 0) { area.innerHTML = `<div class="empty-state"><i class="fa-solid fa-check-circle" style="color:var(--success);"></i><p>Nenhuma denúncia pendente. Tudo limpo!</p></div>`; return; }
    area.innerHTML = '';
    reports.forEach(r => {
      const reporterName = r.profiles?.username || 'Alguém';
      area.innerHTML += `
        <div class="admin-card">
          <div class="admin-card-header">
            <div>
              <div class="admin-card-title">Denúncia de ${reporterName}</div>
              <div style="font-size:0.75rem; color:var(--text-muted); margin-top:5px;">Alvo ID: ${r.target_id.substring(0,8)}...</div>
            </div>
            <div class="admin-card-type">${r.target_type.toUpperCase()}</div>
          </div>
          <div class="report-reason">"${r.reason}"</div>
          <div class="admin-actions">
            <button class="btn-action btn-ignore" onclick="resolveReport('${r.id}', 'ignorado')"><i class="fa-solid fa-xmark"></i> Ignorar</button>
            <button class="btn-action btn-delete" onclick="resolveReport('${r.id}', 'resolvido', '${r.target_type}', '${r.target_id}')"><i class="fa-solid fa-trash"></i> Apagar Alvo</button>
          </div>
        </div>
      `;
    });
  } 
  else if (currentTab === 'duelos') {
    const { data: duels } = await supabaseClient.from('duels').select(`*, profiles:creator_id(username)`).order('created_at', { ascending: false }).limit(30);
    if (!duels || duels.length === 0) { area.innerHTML = `<div class="empty-state"><i class="fa-solid fa-trophy"></i><p>Nenhum duelo criado.</p></div>`; return; }
    area.innerHTML = '';
    duels.forEach(d => {
      area.innerHTML += `
        <div class="admin-card">
          <div class="admin-card-header">
            <div>
              <div class="admin-card-title">${d.question}</div>
              <div style="font-size:0.75rem; color:var(--text-muted); margin-top:5px;">Por: ${d.profiles?.username || 'Desconhecido'}</div>
            </div>
            <div class="admin-card-type">${d.status.toUpperCase()}</div>
          </div>
          <div class="admin-actions">
            <button class="btn-action btn-delete" onclick="deleteDuel('${d.id}')"><i class="fa-solid fa-trash"></i> Apagar Duelo</button>
            ${d.status === 'active' ? `<button class="btn-action btn-end" onclick="endDuel('${d.id}')"><i class="fa-solid fa-flag-checkered"></i> Encerrar Agora</button>` : ''}
          </div>
        </div>
      `;
    });
  }
  else if (currentTab === 'comentarios') {
    const { data: comments } = await supabaseClient.from('duel_comments').select(`*, profiles:user_id(username)`).order('created_at', { ascending: false }).limit(30);
    if (!comments || comments.length === 0) { area.innerHTML = `<div class="empty-state"><i class="fa-solid fa-comment-slash"></i><p>Nenhum comentário recente.</p></div>`; return; }
    area.innerHTML = '';
    comments.forEach(c => {
      area.innerHTML += `
        <div class="admin-card">
          <div class="admin-card-header">
            <div class="admin-card-title">${c.profiles?.username || 'Desconhecido'}</div>
            <div class="admin-card-type">COMENTÁRIO</div>
          </div>
          <div style="font-size:0.9rem; color:#ddd;">"${c.content}"</div>
          <div class="admin-actions">
            <button class="btn-action btn-delete" onclick="deleteComment('${c.id}')"><i class="fa-solid fa-trash"></i> Apagar Comentário</button>
          </div>
        </div>
      `;
    });
  }
  else if (currentTab === 'utilizadores') {
    const { data: users } = await supabaseClient.from('profiles').select('*').order('username', { ascending: true });
    if (!users || users.length === 0) { area.innerHTML = `<div class="empty-state"><i class="fa-solid fa-users"></i><p>Nenhum utilizador encontrado.</p></div>`; return; }
    area.innerHTML = '';
    
    users.forEach(u => {
      const avatar = u.avatar_url || 'default-avatar.png';
      const isAdmin = u.is_admin;
      const isSuspended = u.is_suspended;
      const isMe = u.id === currentUser;

      let badges = `<span class="badge-role role-user">Membro</span>`;
      if (isAdmin) badges = `<span class="badge-role role-admin">Admin</span>`;
      if (isSuspended) badges += ` <span class="badge-role role-suspended">Suspenso</span>`;

      let adminBtn = '';
      let suspendBtn = '';

      if (!isMe) {
        adminBtn = isAdmin 
          ? `<button class="btn-action btn-demote" onclick="toggleAdmin('${u.id}', false)"><i class="fa-solid fa-arrow-down"></i> Rebaixar</button>`
          : `<button class="btn-action btn-promote" onclick="toggleAdmin('${u.id}', true)"><i class="fa-solid fa-arrow-up"></i> Promover a Admin</button>`;

        suspendBtn = isSuspended
          ? `<button class="btn-action btn-reactivate" onclick="toggleSuspend('${u.id}', false)"><i class="fa-solid fa-check"></i> Reativar</button>`
          : `<button class="btn-action btn-suspend" onclick="toggleSuspend('${u.id}', true)"><i class="fa-solid fa-ban"></i> Suspender</button>`;
      } else {
        if (isAdmin) {
          if (totalAdminsCount <= 1) {
            adminBtn = `<button class="btn-action btn-disabled" onclick="showToast('Não podes rebaixar o único Admin do sistema.', 'error')"><i class="fa-solid fa-lock"></i> Último Admin</button>`;
          } else {
            adminBtn = `<button class="btn-action btn-demote" onclick="toggleAdmin('${u.id}', false)"><i class="fa-solid fa-arrow-down"></i> Rebaixar</button>`;
          }
        }
        
        if (isSuspended) {
          suspendBtn = `<button class="btn-action btn-reactivate" onclick="toggleSuspend('${u.id}', false)"><i class="fa-solid fa-check"></i> Reativar</button>`;
        } else {
          suspendBtn = `<button class="btn-action btn-disabled" onclick="showToast('Não podes suspender a tua própria conta.', 'error')"><i class="fa-solid fa-ban"></i> Suspender</button>`;
        }
      }

      area.innerHTML += `
        <div class="user-admin-card">
          <div class="user-admin-info">
            <img src="${avatar}">
            <div>
              <div class="user-admin-name">${u.username || 'Sem nome'} ${isMe ? '(Tu)' : ''}</div>
              <div class="user-admin-badges">${badges}</div>
            </div>
          </div>
          <div style="display:flex; flex-direction:column; gap:5px;">
            ${adminBtn}
            ${suspendBtn}
          </div>
        </div>
      `;
    });
  }
  else if (currentTab === 'logs') {
    const { data: logs } = await supabaseClient.from('admin_logs').select(`*, profiles:admin_id(username)`).order('created_at', { ascending: false }).limit(50);
    if (!logs || logs.length === 0) { area.innerHTML = `<div class="empty-state"><i class="fa-solid fa-clipboard-list"></i><p>Nenhuma ação registada.</p></div>`; return; }
    area.innerHTML = '';
    logs.forEach(l => {
      const date = new Date(l.created_at).toLocaleString('pt-PT');
      area.innerHTML += `
        <div class="admin-card" style="padding: 10px 15px;">
          <div style="font-size:0.85rem; color:white;"><strong>${l.profiles?.username || 'Admin'}</strong> - ${l.action}</div>
          <div style="font-size:0.75rem; color:var(--text-muted);">${l.details || ''} • ${date}</div>
        </div>
      `;
    });
  }
}

async function logAction(action, details) {
  await supabaseClient.from('admin_logs').insert([{ admin_id: currentUser, action, details }]);
}

async function toggleAdmin(userId, isAdmin) {
  const actionText = isAdmin ? 'promover este utilizador a Admin' : 'remover o estatuto de Admin';
  if (!confirm(`Tens a certeza que queres ${actionText}?`)) return;
  
  // ✅ ATUALIZADO: Chamada segura à função RPC
  const { error } = await supabaseClient.rpc('toggle_admin_role', { 
    target_user_id: userId, 
    make_admin: isAdmin 
  });

  if (error) { 
    showToast(error.message, 'error'); 
    return; 
  }
  
  await countAdmins();
  await logAction(isAdmin ? 'Promoveu a Admin' : 'Removeu Admin', `ID: ${userId}`);
  showToast('Permissões atualizadas!', 'success');
  loadContent();
}

async function toggleSuspend(userId, isSuspended) {
  const actionText = isSuspended ? 'suspender' : 'reativar';
  if (!confirm(`Tens a certeza que queres ${actionText} este utilizador?`)) return;
  
  const { error } = await supabaseClient.from('profiles').update({ is_suspended: isSuspended }).eq('id', userId);
  if (error) { showToast('Erro ao atualizar utilizador.', 'error'); return; }
  
  await logAction(isSuspended ? 'Suspendeu Utilizador' : 'Reativou Utilizador', `ID: ${userId}`);
  showToast('Estado atualizado!', 'success');
  loadContent();
}

async function resolveReport(reportId, status, targetType = null, targetId = null) {
  if (status === 'resolvido' && targetType && targetId) {
    if (targetType === 'duel') await supabaseClient.from('duels').delete().eq('id', targetId);
    if (targetType === 'comment') await supabaseClient.from('duel_comments').delete().eq('id', targetId);
  }
  
  await supabaseClient.from('reports').update({ status }).eq('id', reportId);
  await logAction(`Denúncia ${status}`, `ID Alvo: ${targetId || 'N/A'}`);
  showToast('Denúncia processada.', 'success');
  loadContent();
}

async function deleteDuel(duelId) {
  if (!confirm('Tens a certeza que queres apagar este duelo?')) return;
  await supabaseClient.from('duels').delete().eq('id', duelId);
  await logAction('Duelo Apagado', `ID: ${duelId}`);
  showToast('Duelo apagado.', 'success');
  loadContent();
}

async function endDuel(duelId) {
  if (!confirm('Encerrar este duelo agora?')) return;
  await supabaseClient.from('duels').update({ status: 'finished', ends_at: new Date().toISOString() }).eq('id', duelId);
  await logAction('Duelo Encerrado Manualmente', `ID: ${duelId}`);
  showToast('Duelo encerrado.', 'success');
  loadContent();
}

async function deleteComment(commentId) {
  if (!confirm('Apagar este comentário?')) return;
  await supabaseClient.from('duel_comments').delete().eq('id', commentId);
  await logAction('Comentário Apagado', `ID: ${commentId}`);
  showToast('Comentário apagado.', 'success');
  loadContent();
}

init();