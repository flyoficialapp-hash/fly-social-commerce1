let loggedInUser = null;
let currentAvatarUrl = "";
let currentCoverUrl = "";
let selectedAvatarFile = null;
let selectedCoverFile = null;
let currentSocialLinks = {};

const LANGS = [
  { code: 'pt', name: 'Português' }, { code: 'en', name: 'Inglês' }, { code: 'es', name: 'Espanhol' },
  { code: 'fr', name: 'Francês' }, { code: 'de', name: 'Alemão' }, { code: 'it', name: 'Italiano' },
  { code: 'ru', name: 'Russo' }, { code: 'ja', name: 'Japonês' }, { code: 'zh-CN', name: 'Chinês' },
  { code: 'ar', name: 'Árabe' }, { code: 'sw', name: 'Suaíli' }, { code: 'ko', name: 'Coreano' },
  { code: 'nl', name: 'Holandês' }, { code: 'tr', name: 'Turco' }, { code: 'hi', name: 'Hindi' },
  { code: 'af', name: 'Africâner' }, { code: 'sq', name: 'Albanês' }, { code: 'am', name: 'Amárico' },
  { code: 'az', name: 'Azerbaijano' }, { code: 'eu', name: 'Basco' }, { code: 'be', name: 'Bielorrusso' },
  { code: 'bn', name: 'Bengali' }, { code: 'bs', name: 'Bósnio' }, { code: 'bg', name: 'Búlgaro' },
  { code: 'ca', name: 'Catalão' }, { code: 'ceb', name: 'Cebuano' }, { code: 'ny', name: 'Chichewa' },
  { code: 'hr', name: 'Croata' }, { code: 'cs', name: 'Checo' }, { code: 'da', name: 'Dinamarquês' },
  { code: 'eo', name: 'Esperanto' }, { code: 'et', name: 'Estónio' }, { code: 'tl', name: 'Filipino' },
  { code: 'fi', name: 'Finlandês' }, { code: 'ka', name: 'Georgiano' }, { code: 'el', name: 'Grego' },
  { code: 'gu', name: 'Gujarati' }, { code: 'ht', name: 'Crioulo Haitiano' }, { code: 'he', name: 'Hebraico' },
  { code: 'hu', name: 'Húngaro' }
];

function showToast(message, type = 'success') {
  const toast = document.createElement('div');
  toast.className = `fly-toast ${type}`;
  toast.innerHTML = `<i class="fa-solid ${type === 'success' ? 'fa-check-circle' : 'fa-exclamation-circle'}"></i> ${message}`;
  document.body.appendChild(toast);
  void toast.offsetWidth;
  toast.classList.add('show');
  setTimeout(() => { toast.classList.remove('show'); setTimeout(() => toast.remove(), 300); }, 3000);
}

function previewAvatar(event) {
  const file = event.target.files[0];
  if (!file) return;
  selectedAvatarFile = file;
  document.getElementById('avatarPreview').src = URL.createObjectURL(file);
}

function previewCover(event) {
  const file = event.target.files[0];
  if (!file) return;
  selectedCoverFile = file;
  document.getElementById('coverPreview').src = URL.createObjectURL(file);
}

async function loadProfile() {
  const { data: { session } } = await supabaseClient.auth.getSession();
  if (!session) { window.location.href = 'index.html'; return; }
  loggedInUser = session.user.id;

  const select = document.getElementById('editLanguage');
  LANGS.forEach(l => {
    const opt = document.createElement('option');
    opt.value = l.code;
    opt.innerText = l.name;
    select.appendChild(opt);
  });

  const { data: profile, error } = await supabaseClient
    .from('profiles')
    .select('username, avatar_url, cover_url, bio, social_links, language')
    .eq('id', loggedInUser)
    .single();

  if (profile) {
    document.getElementById('editUsername').value = profile.username || '';
    document.getElementById('editBio').value = profile.bio || '';
    document.getElementById('editLanguage').value = profile.language || 'pt';
    
    currentAvatarUrl = profile.avatar_url || 'default-avatar.png';
    document.getElementById('avatarPreview').src = currentAvatarUrl;

    currentCoverUrl = profile.cover_url || 'https://via.placeholder.com/800x300/0a1f44/00ccff?text=Capa';
    document.getElementById('coverPreview').src = currentCoverUrl;

    currentSocialLinks = profile.social_links || {};
    document.getElementById('editInstagram').value = currentSocialLinks.instagram || '';
    document.getElementById('editWhatsapp').value = currentSocialLinks.whatsapp || '';
    document.getElementById('editFacebook').value = currentSocialLinks.facebook || '';
  }
}

async function saveProfile() {
  const btn = document.getElementById('btnSaveProfile');
  const newUsername = document.getElementById('editUsername').value.trim();
  const newBio = document.getElementById('editBio').value.trim();
  const newLang = document.getElementById('editLanguage').value;
  const insta = document.getElementById('editInstagram').value.trim();
  const zap = document.getElementById('editWhatsapp').value.trim();
  const face = document.getElementById('editFacebook').value.trim();

  if (!newUsername) { showToast('O nome não pode estar vazio.', 'error'); return; }

  btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> A guardar...'; 
  btn.disabled = true;

  let newAvatarUrl = currentAvatarUrl;
  let newCoverUrl = currentCoverUrl;

  if (selectedAvatarFile) {
    const fileExt = selectedAvatarFile.name.split('.').pop(); 
    const fileName = `avatars/${loggedInUser}_${Date.now()}.${fileExt}`;
    
    const { error: uploadError } = await supabaseClient.storage.from('fly_bucket').upload(fileName, selectedAvatarFile);
    
    if (uploadError) { 
      showToast('Erro na foto de perfil: ' + uploadError.message, 'error'); 
      btn.innerHTML = '<i class="fa-solid fa-check"></i> Guardar Alterações'; 
      btn.disabled = false; 
      return; 
    }
    
    const { data } = supabaseClient.storage.from('fly_bucket').getPublicUrl(fileName); 
    newAvatarUrl = data.publicUrl;
  }

  if (selectedCoverFile) {
    const fileExt = selectedCoverFile.name.split('.').pop(); 
    const fileName = `covers/${loggedInUser}_${Date.now()}.${fileExt}`;
    
    const { error: uploadError } = await supabaseClient.storage.from('fly_bucket').upload(fileName, selectedCoverFile);
    
    if (uploadError) { 
      showToast('Erro na foto de capa: ' + uploadError.message, 'error'); 
      btn.innerHTML = '<i class="fa-solid fa-check"></i> Guardar Alterações'; 
      btn.disabled = false; 
      return; 
    }
    
    const { data } = supabaseClient.storage.from('fly_bucket').getPublicUrl(fileName); 
    newCoverUrl = data.publicUrl;
  }

  const newLinks = {}; 
  if (insta) newLinks.instagram = insta; 
  if (zap) newLinks.whatsapp = zap; 
  if (face) newLinks.facebook = face;
  
  const { error: updateError } = await supabaseClient.from('profiles').update({ 
    username: newUsername, 
    avatar_url: newAvatarUrl, 
    cover_url: newCoverUrl,
    bio: newBio, 
    social_links: newLinks, 
    language: newLang 
  }).eq('id', loggedInUser);

  if (updateError) { 
    showToast('Erro: ' + updateError.message, 'error'); 
    btn.innerHTML = '<i class="fa-solid fa-check"></i> Guardar Alterações'; 
    btn.disabled = false; 
    return; 
  }
  
  showToast('Perfil atualizado com sucesso!', 'success');
  setTimeout(() => { window.location.href = 'perfil.html'; }, 1500);
}

loadProfile();