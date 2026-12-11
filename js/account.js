const t = (key, values) => window.miniappI18n?.t(key, values) ?? key;
const ACCOUNT_KEY = 'caseboard.workspace-account.v1';
const SESSION_KEY = 'caseboard.workspace-session.v1';

async function passwordDigest(password, salt) {
  if (!window.crypto?.subtle) throw new Error(t('account.cryptoUnavailable'));
  const encoder = new TextEncoder();
  const material = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 210000, hash: 'SHA-256' }, material, 256);
  return Array.from(new Uint8Array(bits), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function encodeBytes(bytes) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}
function decodeBytes(value) {
  return new Uint8Array(String(value).match(/.{1,2}/g)?.map((part) => Number.parseInt(part, 16)) || []);
}

export function initWorkspaceAccount() {
  const byId = (id) => document.getElementById(id);
  const form = byId('workspaceAuthForm');
  const errorNode = byId('workspaceAuthError');
  const nameGroup = byId('workspaceAuthNameGroup');
  const confirmGroup = byId('workspaceAuthConfirmGroup');
  const submit = byId('workspaceAuthSubmit');
  const signInTab = byId('workspaceSignInTab');
  const signUpTab = byId('workspaceSignUpTab');
  let mode = 'signin';
  let profile = null;

  function showError(message) {
    if (!errorNode) return;
    errorNode.textContent = message;
    errorNode.hidden = false;
  }
  function setMode(next) {
    mode = next === 'signup' ? 'signup' : 'signin';
    const signingUp = mode === 'signup';
    nameGroup.hidden = !signingUp;
    confirmGroup.hidden = !signingUp;
    signInTab.classList.toggle('is-selected', !signingUp);
    signUpTab.classList.toggle('is-selected', signingUp);
    signInTab.setAttribute('aria-selected', String(!signingUp));
    signUpTab.setAttribute('aria-selected', String(signingUp));
    submit.textContent = t(signingUp ? 'account.createProfile' : 'account.signInLocal');
    if (errorNode) errorNode.hidden = true;
    byId('workspaceAuthPassword').autocomplete = signingUp ? 'new-password' : 'current-password';
  }
  function displayProfile(value) {
    profile = value;
    byId('workspaceAuthForm').hidden = !!value;
    byId('workspaceSignedIn').hidden = !value;
    byId('workspaceAccountName').textContent = value?.name || value?.email || '';
    byId('workspaceAccountEmail').textContent = value?.email || '';
  }

  signInTab?.addEventListener('click', () => setMode('signin'));
  signUpTab?.addEventListener('click', () => setMode('signup'));
  byId('workspaceSignOut')?.addEventListener('click', async () => {
    try {
      await window.miniappsAI?.storage?.removeItem(SESSION_KEY);
      displayProfile(null);
      setMode('signin');
      byId('workspaceAuthEmail').focus();
    } catch (error) {
      showError(t('account.storageError'));
    }
  });
  form?.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!window.miniappsAI?.storage) {
      showError(t('account.storageUnavailable'));
      return;
    }
    const email = byId('workspaceAuthEmail').value.trim().toLowerCase();
    const password = byId('workspaceAuthPassword').value;
    const name = byId('workspaceAuthName').value.trim();
    const confirm = byId('workspaceAuthConfirm').value;
    if (errorNode) errorNode.hidden = true;
    submit.disabled = true;
    try {
      const storage = window.miniappsAI.storage;
      let saved = null;
      const raw = await storage.getItem(ACCOUNT_KEY);
      if (raw) {
        try { saved = JSON.parse(raw); } catch (parseError) { throw new Error(t('account.profileUnreadable')); }
      }
      if (mode === 'signup') {
        if (saved) throw new Error(t('account.profileExists'));
        if (!name || !email || password.length < 10) throw new Error(t('account.validation'));
        if (password !== confirm) throw new Error(t('account.passwordMismatch'));
        const salt = crypto.getRandomValues(new Uint8Array(16));
        const record = { name, email, salt: encodeBytes(salt), digest: await passwordDigest(password, salt), version: 1 };
        await storage.setItem(ACCOUNT_KEY, JSON.stringify(record));
        await storage.setItem(SESSION_KEY, JSON.stringify({ name, email }));
        displayProfile({ name, email });
      } else {
        if (!saved) throw new Error(t('account.noProfile'));
        if (email !== saved.email || await passwordDigest(password, decodeBytes(saved.salt)) !== saved.digest) {
          throw new Error(t('account.credentialsInvalid'));
        }
        const session = { name: saved.name, email: saved.email };
        await storage.setItem(SESSION_KEY, JSON.stringify(session));
        displayProfile(session);
      }
      form.reset();
    } catch (error) {
      showError(error?.message || t('account.storageError'));
    } finally {
      submit.disabled = false;
    }
  });

  async function restoreSession() {
    try {
      const raw = await window.miniappsAI?.storage?.getItem(SESSION_KEY);
      if (!raw) return;
      let saved;
      try { saved = JSON.parse(raw); } catch (parseError) { throw new Error(t('account.profileUnreadable')); }
      if (saved?.email && saved?.name) displayProfile({ name: saved.name, email: saved.email });
    } catch (error) {
      showError(error?.message || t('account.storageError'));
    }
  }

  setMode('signin');
  restoreSession();
  return { getProfile: () => profile };
}
