(() => {
  'use strict';

  const authMeta = document.querySelector('meta[name="neon-auth-url"]');
  const dataApiMeta = document.querySelector('meta[name="neon-data-api-url"]');
  const ENV_NEON_AUTH_URL = authMeta ? authMeta.content.trim() : '';
  const ENV_NEON_DATA_API_URL = dataApiMeta ? dataApiMeta.content.trim() : '';
  const NEON_AUTH_URL = ENV_NEON_AUTH_URL.startsWith('__') ? '' : ENV_NEON_AUTH_URL;
  const NEON_DATA_API_URL = ENV_NEON_DATA_API_URL.startsWith('__') ? '' : ENV_NEON_DATA_API_URL;

  let neonClient = null;
  let neonClientPromise = null;
  let cloudSession = null;
  let cloudReady = false;
  let syncingUserId = null;
  let saveQueue = Promise.resolve();
  let dataKey = null;
  let activeVault = null;
  let lastEnvelope = null;
  let vaultMode = 'unlock';
  let locked = true;
  let workspaceVersion = 0;
  let inactivityTimer = null;

  let appData = [];
  let showCompletedView = false;
  const supportsFileSystemAccess = typeof window.showOpenFilePicker === 'function' && typeof window.showSaveFilePicker === 'function';


  const DB_NAME = 'ProjectTrackerE2EEDB_v1';
  const STORE_DATA = 'appState';
  const DATA_KEY = 'projectsData';

  const KDF_PARAMS = Object.freeze({ memorySize: 65536, iterations: 3, parallelism: 1, hashLength: 32 });
  const MAX_ENVELOPE_BYTES = 4000000;
  const ENVELOPE_VERSION = 1;

  function bytesToBase64(bytes) {
    let binary = '';
    bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
    return btoa(binary);
  }

  function base64ToBytes(value, expectedLength, maxLength = MAX_ENVELOPE_BYTES) {
    if (typeof value !== 'string' || value.length > Math.ceil(maxLength * 4 / 3) + 8 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) {
      throw new Error('Invalid encrypted data format.');
    }
    const binary = atob(value);
    if (binary.length > maxLength || (expectedLength && binary.length !== expectedLength)) throw new Error('Invalid encrypted data length.');
    return Uint8Array.from(binary, (char) => char.charCodeAt(0));
  }

  function randomBytes(length) {
    const bytes = new Uint8Array(length);
    crypto.getRandomValues(bytes);
    return bytes;
  }

  async function deriveWrappingKey(passphrase, salt, params = KDF_PARAMS) {
    if (!window.isSecureContext || !crypto.subtle) throw new Error('Encryption requires HTTPS or localhost and Web Crypto support.');
    if (params.memorySize < 32768 || params.memorySize > 131072 || params.iterations < 2 || params.iterations > 6 || params.parallelism !== 1 || params.hashLength !== 32) {
      throw new Error('Unsupported or unsafe key-derivation parameters.');
    }
    const { argon2id } = await import('https://esm.sh/hash-wasm@4.10.0?bundle');
    const keyBytes = await argon2id({
      password: passphrase.normalize('NFKC'), salt, parallelism: params.parallelism,
      iterations: params.iterations, memorySize: params.memorySize,
      hashLength: params.hashLength, outputType: 'binary',
    });
    try {
      return await crypto.subtle.importKey('raw', keyBytes, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
    } finally {
      keyBytes.fill(0);
    }
  }

  function vaultAad(userId) {
    return new TextEncoder().encode(JSON.stringify({ user_id: userId, purpose: 'zerovault-dek-wrap', format_version: 1 }));
  }

  function recordAad(userId, recordId = 'workspace') {
    return new TextEncoder().encode(JSON.stringify({ user_id: userId, record_id: recordId, collection: 'projects', schema_version: 1, format_version: ENVELOPE_VERSION }));
  }

  function hasPassphraseSpecialCharacter(value) {
    return /[\p{P}\p{S}]/u.test(value);
  }

  async function createVault(passphrase, userId) {
    const salt = randomBytes(16);
    const nonce = randomBytes(12);
    const rawDek = randomBytes(32);
    const kek = await deriveWrappingKey(passphrase, salt);
    try {
      const dek = await crypto.subtle.importKey('raw', rawDek, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
      const wrapped = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce, additionalData: vaultAad(userId), tagLength: 128 }, kek, rawDek);
      dataKey = dek;
      activeVault = {
        format_version: 1,
        wrapping_algorithm: 'AES-256-GCM',
        kdf_algorithm: 'Argon2id',
        kdf_salt: bytesToBase64(salt),
        kdf_parameters: KDF_PARAMS,
        wrap_nonce: bytesToBase64(nonce),
        wrapped_dek: bytesToBase64(new Uint8Array(wrapped)),
        vault_version: 1,
      };
      rawDek.fill(0);
      return dek;
    } catch (err) {
      rawDek.fill(0);
      throw err;
    }
  }

  async function unlockVault(passphrase, userId, vault) {
    if (!vault || vault.format_version !== 1 || vault.kdf_algorithm !== 'Argon2id' || vault.wrapping_algorithm !== 'AES-256-GCM' || vault.vault_version !== 1) throw new Error('Unsupported key-vault format.');
    const params = vault.kdf_parameters;
    const salt = base64ToBytes(vault.kdf_salt, 16, 16);
    const nonce = base64ToBytes(vault.wrap_nonce, 12, 12);
    const wrapped = base64ToBytes(vault.wrapped_dek, null, 128);
    if (wrapped.length !== 48) throw new Error('Invalid wrapped key length.');
    const kek = await deriveWrappingKey(passphrase, salt, params);
    const rawDek = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce, additionalData: vaultAad(userId), tagLength: 128 }, kek, wrapped));
    try {
      if (rawDek.length !== 32) throw new Error('Invalid data key.');
      dataKey = await crypto.subtle.importKey('raw', rawDek, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
      activeVault = vault;
      return dataKey;
    } finally {
      rawDek.fill(0);
    }
  }

  async function encryptWorkspace(projects, userId) {
    const nonce = randomBytes(12);
    const plaintext = new TextEncoder().encode(JSON.stringify(projects));
    if (plaintext.length > MAX_ENVELOPE_BYTES) {
      plaintext.fill(0);
      throw new Error('Workspace is too large to encrypt.');
    }
    const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce, additionalData: recordAad(userId), tagLength: 128 }, dataKey, plaintext));
    plaintext.fill(0);
    return { format_version: ENVELOPE_VERSION, algorithm: 'AES-256-GCM', nonce: bytesToBase64(nonce), ciphertext: bytesToBase64(ciphertext), record_id: 'workspace', collection: 'projects', schema_version: 1 };
  }

  async function decryptWorkspace(envelope, userId) {
    if (!envelope || envelope.format_version !== ENVELOPE_VERSION || envelope.algorithm !== 'AES-256-GCM' || envelope.record_id !== 'workspace' || envelope.collection !== 'projects' || envelope.schema_version !== 1) throw new Error('Unsupported encrypted workspace format.');
    const nonce = base64ToBytes(envelope.nonce, 12, 12);
    const ciphertext = base64ToBytes(envelope.ciphertext, null, MAX_ENVELOPE_BYTES);
    if (ciphertext.length < 16) throw new Error('Encrypted workspace is truncated.');
    const plaintext = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce, additionalData: recordAad(userId), tagLength: 128 }, dataKey, ciphertext));
    try {
      const parsed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(plaintext));
      if (!Array.isArray(parsed)) throw new Error('Invalid decrypted workspace data.');
      return normalizeProjects(parsed);
    } finally {
      plaintext.fill(0);
    }
  }

  function safeText(value) {
    if (typeof value === 'string') return value;
    if (typeof value === 'number' && Number.isFinite(value)) return String(value);
    if (typeof value === 'boolean') return String(value);
    return '';
  }

  function escapeHtml(value) {
    return safeText(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function safeId(value) {
    const raw = typeof value === 'string' ? value.trim() : '';
    if (/^[a-zA-Z0-9_-]{1,64}$/.test(raw)) return raw;
    return crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + '_' + Math.random().toString(36).slice(2, 8);
  }

  function safeDateStr(value) {
    if (typeof value !== 'string') return '';
    const trimmed = value.trim();
    return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : '';
  }

  function safeNumber(value, fallback = 0) {
    const num = Number(value);
    return Number.isFinite(num) && num >= 0 ? num : fallback;
  }

  function normalizeNotes(rawNotes) {
    if (!Array.isArray(rawNotes)) return [];
    return rawNotes
      .filter((n) => n && typeof n === 'object')
      .map((n) => ({
        time: safeText(n.time).slice(0, 40),
        text: safeText(n.text).slice(0, 5000),
      }))
      .filter((n) => n.text.length > 0);
  }

  function normalizeTasks(rawTasks) {
    if (!Array.isArray(rawTasks)) return [];
    return rawTasks
      .filter((t) => t && typeof t === 'object')
      .map((t) => ({
        id: safeId(t.id),
        title: safeText(t.title).trim().slice(0, 300) || 'Untitled Task',
        budget: safeNumber(t.budget, 0),
        startDate: safeDateStr(t.startDate),
        deadline: safeDateStr(t.deadline),
        completed: Boolean(t.completed),
        notes: normalizeNotes(t.notes),
      }));
  }

  function normalizeMilestones(rawMilestones) {
    if (!Array.isArray(rawMilestones)) return [];
    return rawMilestones
      .filter((m) => m && typeof m === 'object')
      .map((m) => ({
        id: safeId(m.id),
        title: safeText(m.title).trim().slice(0, 300) || 'Untitled Milestone',
        weight: safeNumber(m.weight, 0),
        budget: safeNumber(m.budget, 0),
        startDate: safeDateStr(m.startDate),
        deadline: safeDateStr(m.deadline),
        tasks: normalizeTasks(m.tasks),
        notes: normalizeNotes(m.notes),
      }));
  }

  function normalizeProjects(rawProjects) {
    if (!Array.isArray(rawProjects)) return [];
    return rawProjects
      .filter((p) => p && typeof p === 'object')
      .map((p) => ({
        id: safeId(p.id),
        name: safeText(p.name).trim().slice(0, 300) || 'Untitled Project',
        desc: safeText(p.desc).slice(0, 5000),
        targets: safeText(p.targets).slice(0, 5000),
        budget: safeNumber(p.budget, 0),
        startDate: safeDateStr(p.startDate),
        deadline: safeDateStr(p.deadline),
        minimized: Boolean(p.minimized),
        notes: normalizeNotes(p.notes),
        milestones: normalizeMilestones(p.milestones),
      }));
  }

  function openDB() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 2);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_DATA)) {
          db.createObjectStore(STORE_DATA);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  function closeModal(modalId) {
    const modal = document.getElementById(modalId);
    if (modal) modal.classList.remove('active');
  }

  function openHelpModal() {
    const modal = document.getElementById('helpModal');
    if (modal) modal.classList.add('active');
  }

  function setupDemoWarning() {
    const banner = document.getElementById('demoWarningBanner');
    const hideButton = document.getElementById('hideDemoWarningBtn');
    const fullText = document.getElementById('demoWarningFullText');
    const compactText = document.getElementById('demoWarningCompactText');
    if (!banner || !hideButton || !fullText || !compactText) return;

    function setCompactMode(compact) {
      if (compact) {
        banner.style.position = 'fixed';
        banner.style.zIndex = '9999';
        banner.style.left = 'auto';
        banner.style.right = '12px';
        banner.style.top = 'auto';
        banner.style.bottom = '12px';
        banner.style.width = 'min(460px, calc(100vw - 24px))';
        banner.style.maxWidth = '460px';
        banner.style.margin = '0';
        banner.style.padding = '8px 10px';
        banner.style.fontSize = '0.75rem';
        banner.style.lineHeight = '1.35';
        banner.style.boxShadow = '0 4px 18px rgba(0,0,0,0.22)';
        fullText.style.display = 'none';
        compactText.style.display = 'inline';
        hideButton.textContent = 'Show at top';
        hideButton.setAttribute('aria-label', 'Show full demo warning at the top');
      } else {
        banner.style.position = 'static';
        banner.style.zIndex = '';
        banner.style.left = '';
        banner.style.right = '';
        banner.style.top = '';
        banner.style.bottom = '';
        banner.style.width = '';
        banner.style.maxWidth = '1400px';
        banner.style.margin = '12px auto';
        banner.style.padding = '14px 18px';
        banner.style.fontSize = '0.95rem';
        banner.style.lineHeight = '1.5';
        banner.style.boxShadow = '';
        fullText.style.display = 'inline';
        compactText.style.display = 'none';
        hideButton.textContent = 'Hide';
        hideButton.setAttribute('aria-label', 'Move demo warning to the bottom');
      }
      banner.dataset.compact = compact ? 'true' : 'false';
    }

    try {
      setCompactMode(localStorage.getItem('projectTrackerV2DemoWarningCompact') === 'true');
    } catch {
      setCompactMode(false);
    }
    hideButton.addEventListener('click', () => {
      const compact = banner.dataset.compact !== 'true';
      setCompactMode(compact);
      try {
        localStorage.setItem('projectTrackerV2DemoWarningCompact', compact ? 'true' : 'false');
      } catch {
        // The current page still changes layout if preferences cannot be saved.
      }
    });
  }

  function openVaultModal(show) {
    const modal = document.getElementById('vaultModal');
    if (!modal) return;
    document.getElementById('vaultModalTitle').textContent = vaultMode === 'create' ? 'Create your encryption vault' : 'Unlock encrypted workspace';
    document.getElementById('vaultModalDescription').textContent = vaultMode === 'create'
      ? 'Choose a separate passphrase with at least 14 characters and at least one punctuation mark or symbol. Losing it means the encrypted data cannot be recovered; no recovery key is implemented in this version.'
      : 'Enter the encryption passphrase you chose for this account. It is used only in this browser and is never sent to Neon.';
    document.getElementById('vaultConfirmGroup').style.display = vaultMode === 'create' ? '' : 'none';
    document.getElementById('vaultActionBtn').textContent = vaultMode === 'create' ? 'Create encrypted vault' : 'Unlock';
    document.getElementById('vaultMessage').textContent = '';
    if (show) modal.classList.add('active');
    else modal.classList.remove('active');
  }

  async function saveEncryptedCache() {
    if (!lastEnvelope || !activeVault) return;
    try {
      const db = await openDB();
      const tx = db.transaction(STORE_DATA, 'readwrite');
      tx.objectStore(STORE_DATA).put({ envelope: lastEnvelope, vault: activeVault }, `${DATA_KEY}:${cloudSession?.user?.id || 'unknown'}`);
      await new Promise((resolve, reject) => {
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      updateStatus('cloud-error');
    }
  }

  function lockVault(closeModalToo = true) {
    if (inactivityTimer) clearTimeout(inactivityTimer);
    inactivityTimer = null;
    dataKey = null;
    cloudReady = false;
    locked = true;
    appData = [];
    const pass = document.getElementById('vaultPassphrase');
    const confirmPass = document.getElementById('vaultPassphraseConfirm');
    if (pass) pass.value = '';
    if (confirmPass) confirmPass.value = '';
    if (closeModalToo) closeModal('vaultModal');
    const lockButton = document.getElementById('lockVaultBtn');
    if (lockButton) lockButton.style.display = 'none';
    render();
  }

  function resetInactivityLock() {
    if (inactivityTimer) clearTimeout(inactivityTimer);
    if (!locked) inactivityTimer = setTimeout(() => {
      lockVault(false);
      if (cloudSession) {
        vaultMode = 'unlock';
        openVaultModal(true);
      }
    }, 15 * 60 * 1000);
  }

  async function performVaultAction() {
    const passField = document.getElementById('vaultPassphrase');
    const confirmField = document.getElementById('vaultPassphraseConfirm');
    const message = document.getElementById('vaultMessage');
    const passphrase = passField.value;
    message.textContent = '';
    if (!cloudSession?.user?.id) {
      message.textContent = 'Sign in before unlocking a vault.';
      return;
    }
    const passphraseLength = Array.from(passphrase).length;
    if (vaultMode === 'create' && (passphraseLength < 14 || !hasPassphraseSpecialCharacter(passphrase) || passphrase !== confirmField.value)) {
      if (passphraseLength < 14) message.textContent = 'Use a passphrase with at least 14 characters.';
      else if (!hasPassphraseSpecialCharacter(passphrase)) message.textContent = 'Add at least one punctuation mark or symbol.';
      else message.textContent = 'The passphrases do not match.';
      return;
    }
    try {
      if (vaultMode === 'create') {
        await createVault(passphrase, cloudSession.user.id);
        const envelope = await encryptWorkspace(appData, cloudSession.user.id);
        await cloudRequest('PUT', { envelope, vault: activeVault });
        lastEnvelope = envelope;
        await saveEncryptedCache();
      } else {
        await unlockVault(passphrase, cloudSession.user.id, activeVault);
        const result = await cloudRequest('GET');
        workspaceVersion = result.version || 0;
        lastEnvelope = result.envelope;
        appData = await decryptWorkspace(result.envelope, cloudSession.user.id);
        await saveEncryptedCache();
      }
      locked = false;
      cloudReady = true;
      resetInactivityLock();
      closeModal('vaultModal');
      passField.value = '';
      confirmField.value = '';
      document.getElementById('lockVaultBtn').style.display = '';
      updateStatus('cloud-connected');
      render();
    } catch (err) {
      dataKey = null;
      passField.value = '';
      confirmField.value = '';
      message.textContent = vaultMode === 'unlock' ? 'Could not unlock the vault. Check the passphrase and try again.' : 'The encrypted vault could not be created. Check your connection and try again.';
    }
  }

  function openCloudAuth() {
    if (!NEON_AUTH_URL || !NEON_DATA_API_URL) {
      alert('Neon Auth and the Neon Data API are not configured. Set NEON_AUTH_URL and NEON_DATA_API_URL for the Pages deployment.');
      return;
    }
    document.getElementById('cloudAuthMessage').textContent = '';
    document.getElementById('cloudAuthModal').classList.add('active');
  }

  async function getNeonClient() {
    if (!NEON_AUTH_URL || !NEON_DATA_API_URL) {
      throw new Error('Neon Auth and Data API are not configured.');
    }
    if (!neonClientPromise) {
      neonClientPromise = import('https://esm.sh/@neondatabase/neon-js@0.9.0-beta?bundle')
        .then(({ createClient }) => {
          neonClient = createClient({
            auth: { url: NEON_AUTH_URL },
            dataApi: { url: NEON_DATA_API_URL },
          });
          return neonClient;
        });
    }
    return neonClientPromise;
  }

  async function refreshNeonAuthSession() {
    const client = await getNeonClient();
    const result = await client.auth.getSession();
    if (result.error) throw result.error;
    const user = result.data?.user || result.data?.session?.user || null;
    await handleCloudSession(user ? { user } : null);
  }

  async function initCloudSync() {
    if (!NEON_AUTH_URL || !NEON_DATA_API_URL) return;
    try {
      await refreshNeonAuthSession();
      window.addEventListener('focus', () => {
        refreshNeonAuthSession().catch(() => console.warn('Neon session refresh failed.'));
      });
    } catch (err) {
      updateStatus('cloud-error');
      console.error('Neon Auth initialization failed.');
    }
  }

  async function handleCloudSession(session) {
    if (!session) {
      lockVault(false);
      activeVault = null;
      lastEnvelope = null;
      cloudSession = null;
      cloudReady = false;
      syncingUserId = null;
      const signInButton = document.getElementById('cloudSignInBtn');
      signInButton.style.display = '';
      signInButton.classList.add('needs-login');
      document.getElementById('cloudSignOutBtn').style.display = 'none';
      updateStatus('locked');
      return;
    }
    if (cloudSession?.user?.id === session.user.id && (cloudReady || syncingUserId === session.user.id)) return;
    cloudSession = session;
    syncingUserId = session.user.id;
    const signInButton = document.getElementById('cloudSignInBtn');
    signInButton.style.display = 'none';
    signInButton.classList.remove('needs-login');
    const signOut = document.getElementById('cloudSignOutBtn');
    signOut.textContent = `${session.user.email} · Sign out`;
    signOut.style.display = '';
    try {
      const result = await cloudRequest('GET');
      workspaceVersion = result.version || 0;
      vaultMode = result.exists ? 'unlock' : 'create';
      activeVault = result.exists ? result.vault : null;
      openVaultModal(true);
      render();
    } catch (err) {
      cloudReady = false;
      updateStatus('cloud-error');
      document.getElementById('cloudAuthMessage').textContent = 'Encrypted cloud sync is unavailable. Check the V2 database setup and connection, then try again.';
      console.error('Encrypted cloud sync failed.');
    } finally {
      syncingUserId = null;
    }
  }

  async function cloudRequest(method, projects, expectedVersion = workspaceVersion) {
    if (!cloudSession?.user?.id) throw new Error('Please sign in again.');
    const client = await getNeonClient();
    if (method === 'GET') {
      const { data, error } = await client
        .from('project_workspaces_e2ee')
        .select('encrypted_workspace,key_vault,workspace_version')
        .limit(1);
      if (error) throw error;
      const row = data?.[0];
      return { exists: Boolean(row), envelope: row?.encrypted_workspace, vault: row?.key_vault, version: row?.workspace_version || 0 };
    }
    if (method === 'PUT') {
      const payload = {
        encrypted_workspace: projects.envelope,
        key_vault: projects.vault,
        workspace_version: expectedVersion + 1,
        updated_at: new Date().toISOString(),
      };
      const response = expectedVersion === 0
        ? await client.from('project_workspaces_e2ee').insert(payload).select('workspace_version')
        : await client.from('project_workspaces_e2ee').update(payload)
          .eq('user_id', cloudSession.user.id).eq('workspace_version', expectedVersion)
          .select('workspace_version');
      const { data, error } = response;
      if (error) throw error;
      if (!data?.length) throw new Error('Workspace changed on another device. Reload and resolve the conflict before saving.');
      workspaceVersion = data[0].workspace_version;
      return { ok: true };
    }
    throw new Error(`Unsupported Neon workspace operation: ${method}`);
  }

  async function signInCloud() {
    const email = document.getElementById('cloudEmail').value.trim();
    const password = document.getElementById('cloudPassword').value;
    try {
      const client = await getNeonClient();
      const result = await client.auth.signIn.email({ email, password });
      if (result.error) throw result.error;
      document.getElementById('cloudPassword').value = '';
      closeModal('cloudAuthModal');
      await refreshNeonAuthSession();
    } catch (err) {
      document.getElementById('cloudAuthMessage').textContent = err.message || 'Sign-in failed.';
    }
  }

  async function registerCloudUser() {
    const email = document.getElementById('cloudEmail').value.trim();
    const password = document.getElementById('cloudPassword').value;
    if (password.length < 8) {
      document.getElementById('cloudAuthMessage').textContent = 'Use a password with at least 8 characters.';
      return;
    }
    try {
      const client = await getNeonClient();
      const result = await client.auth.signUp.email({ email, password, name: email.split('@')[0] });
      if (result.error) throw result.error;
      document.getElementById('cloudPassword').value = '';
      const sessionResult = await client.auth.getSession();
      const user = sessionResult.data?.user || sessionResult.data?.session?.user || null;
      if (user) {
        closeModal('cloudAuthModal');
        await handleCloudSession({ user });
      } else {
        document.getElementById('cloudAuthMessage').textContent = 'Account created. Complete Neon Auth email verification, then sign in.';
      }
    } catch (err) {
      document.getElementById('cloudAuthMessage').textContent = err.message || 'Account creation failed.';
    }
  }

  async function signOutCloud() {
    if (neonClient) await neonClient.auth.signOut();
    closeModal('vaultModal');
    await handleCloudSession(null);
  }

  function canUseFileIO() {
    return supportsFileSystemAccess && !locked && Boolean(dataKey && cloudSession?.user?.id && cloudReady);
  }

  async function exportJSON() {
    if (!canUseFileIO()) {
      alert(supportsFileSystemAccess ? 'Sign in and unlock your workspace before exporting.' : 'This browser does not support the File System Access API required for JSON export.');
      return;
    }
    if (!confirm('This will write all projects, budgets, dates, milestones, tasks, and notes to a local JSON file in unencrypted form. Anyone with access to that file can read it. Continue?')) return;
    try {
      const handle = await window.showSaveFilePicker({
        suggestedName: 'projects.json',
        types: [{ description: 'JSON File', accept: { 'application/json': ['.json'] } }],
      });
      const writable = await handle.createWritable();
      await writable.write(JSON.stringify(appData, null, 2));
      await writable.close();
    } catch (err) {
      if (err.name !== 'AbortError') alert('Could not export the JSON file. Check the selected file and browser permissions.');
    }
  }

  async function importJSON() {
    if (!canUseFileIO()) {
      alert(supportsFileSystemAccess ? 'Sign in and unlock your workspace before importing.' : 'This browser does not support the File System Access API required for JSON import.');
      return;
    }
    try {
      const [handle] = await window.showOpenFilePicker({
        types: [{ description: 'JSON File', accept: { 'application/json': ['.json'] } }],
        multiple: false,
      });
      const file = await handle.getFile();
      if (file.size > MAX_ENVELOPE_BYTES) throw new Error('The JSON file is too large.');
      const parsed = JSON.parse(await file.text());
      if (!Array.isArray(parsed)) throw new Error('Expected a JSON array of projects.');
      if (!confirm('The selected JSON file is read in this browser and its contents will replace the current workspace. The imported data will be encrypted before it is sent to Neon. Continue?')) return;
      const previousData = JSON.parse(JSON.stringify(appData));
      appData = normalizeProjects(parsed);
      if (!await saveData()) {
        appData = previousData;
        render();
        return;
      }
      alert(`Imported and encrypted ${appData.length} project(s).`);
    } catch (err) {
      if (err.name !== 'AbortError') alert('Could not import the JSON file. Choose a valid, supported projects array and try again.');
    }
  }

  function updateStatus(mode) {
    const el = document.getElementById('storageStatus');
    if (!el) return;
    if (mode === 'cloud-connected') {
      el.className = 'storage-status status-connected';
      el.textContent = 'End-to-end encrypted to Neon';
    } else if (mode === 'locked') {
      el.className = 'storage-status status-disconnected';
      el.textContent = 'Encrypted workspace locked';
    } else if (mode === 'cloud-paused') {
      el.className = 'storage-status status-mobile';
      el.textContent = 'Cloud signed in; sync paused';
    } else {
      el.className = 'storage-status status-disconnected';
      el.textContent = 'Encrypted cloud sync failed';
    }
  }

  async function saveData() {
    render();
    if (locked || !dataKey || !cloudSession?.user?.id) {
      alert('Unlock your encrypted workspace before saving.');
      return false;
    }
    const snapshot = JSON.parse(JSON.stringify(appData));
    const savingUserId = cloudSession?.user?.id || null;
    if (!cloudReady) {
      alert('Cloud sync is not ready. This change was not saved; reconnect and unlock before trying again.');
      return false;
    }

    const saveOperation = saveQueue.then(async () => {
      if (!cloudReady || cloudSession?.user?.id !== savingUserId || !dataKey) {
        throw new Error('Vault or cloud session changed before the save completed. Please retry.');
      }
      const envelope = await encryptWorkspace(snapshot, savingUserId);
      await cloudRequest('PUT', { envelope, vault: activeVault });
      lastEnvelope = envelope;
      await saveEncryptedCache();
      updateStatus('cloud-connected');
    });
    saveQueue = saveOperation.catch(() => {});

    try {
      await saveOperation;
      return true;
    } catch (err) {
      updateStatus('cloud-error');
      console.error('Encrypted project save failed.');
      alert('Neon did not confirm this encrypted save. Check the connection or reload to resolve a concurrent change, then retry.');
      return false;
    }
  }

  function getTimestamp() {
    return new Date().toISOString().replace('T', ' ').substring(0, 16);
  }

  function getDaysRemaining(dateStr) {
    if (!dateStr) return null;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const target = new Date(dateStr);
    if (Number.isNaN(target.getTime())) return null;
    target.setHours(0, 0, 0, 0);
    return Math.ceil((target - today) / (1000 * 60 * 60 * 24));
  }

  function calculateProjectMetrics(project) {
    let totalWeight = 0;
    let weightedProgress = 0;
    let allocatedBudget = 0;

    if (project.milestones) {
      project.milestones.forEach((ms) => {
        totalWeight += parseFloat(ms.weight) || 0;
        allocatedBudget += parseFloat(ms.budget) || 0;
        if (ms.tasks && ms.tasks.length > 0) {
          const completedTasks = ms.tasks.filter((t) => t.completed).length;
          weightedProgress += (completedTasks / ms.tasks.length) * (parseFloat(ms.weight) || 0);
        }
      });
    }

    const totalBudget = parseFloat(project.budget) || 0;
    const remainingBudget = totalBudget - allocatedBudget;
    const progress = totalWeight > 0 ? Math.min(100, Math.round(weightedProgress)) : 0;
    const daysLeft = getDaysRemaining(project.deadline);

    return { progress, totalWeight: Math.round(totalWeight), allocatedBudget, remainingBudget, daysLeft };
  }

  function calculateMilestoneBudget(milestone) {
    let allocated = 0;
    if (milestone.tasks) {
      milestone.tasks.forEach((t) => {
        allocated += parseFloat(t.budget) || 0;
      });
    }
    const total = parseFloat(milestone.budget) || 0;
    return { allocated, remaining: total - allocated };
  }

  function toggleCompletedView() {
    showCompletedView = !showCompletedView;
    render();
  }

  async function toggleMinimizeProject(projId) {
    const proj = appData.find((p) => p.id === projId);
    if (proj) {
      proj.minimized = !proj.minimized;
      await saveData();
    }
  }

  async function restoreProject(projId) {
    const proj = appData.find((p) => p.id === projId);
    if (!proj) return;

    let taskUnchecked = false;
    if (proj.milestones) {
      for (const ms of proj.milestones) {
        if (ms.tasks && ms.tasks.length > 0) {
          for (const t of ms.tasks) {
            if (t.completed) {
              t.completed = false;
              taskUnchecked = true;
              break;
            }
          }
        }
        if (taskUnchecked) break;
      }
    }

    if (!taskUnchecked) {
      alert('Restored project to Active view.');
    }
    await saveData();
  }

  async function addNoteFromButton(buttonEl, level, projId, msId, taskId) {
    const container = buttonEl.closest('.add-note-inline');
    const input = container ? container.querySelector('input') : null;
    if (!input) return;
    const text = input.value.trim();
    if (!text) return;

    const proj = appData.find((p) => p.id === projId);
    if (!proj) return;

    if (level === 'project') {
      if (!proj.notes) proj.notes = [];
      proj.notes.push({ time: getTimestamp(), text });
    } else if (level === 'milestone') {
      const ms = (proj.milestones || []).find((m) => m.id === msId);
      if (!ms) return;
      if (!ms.notes) ms.notes = [];
      ms.notes.push({ time: getTimestamp(), text });
    } else if (level === 'task') {
      const ms = (proj.milestones || []).find((m) => m.id === msId);
      const task = ms ? (ms.tasks || []).find((t) => t.id === taskId) : null;
      if (!task) return;
      if (!task.notes) task.notes = [];
      task.notes.push({ time: getTimestamp(), text });
    }

    input.value = '';
    await saveData();
  }

  function openEditNoteModal(level, projId, msId, taskId, noteIdx) {
    const proj = appData.find((p) => p.id === projId);
    if (!proj) return;

    let noteText = '';
    if (level === 'project' && proj.notes?.[noteIdx]) {
      noteText = proj.notes[noteIdx].text;
    } else if (level === 'milestone') {
      const ms = (proj.milestones || []).find((m) => m.id === msId);
      if (!ms?.notes?.[noteIdx]) return;
      noteText = ms.notes[noteIdx].text;
    } else if (level === 'task') {
      const ms = (proj.milestones || []).find((m) => m.id === msId);
      const task = ms ? (ms.tasks || []).find((t) => t.id === taskId) : null;
      if (!task?.notes?.[noteIdx]) return;
      noteText = task.notes[noteIdx].text;
    } else {
      return;
    }

    document.getElementById('editNoteLevel').value = level;
    document.getElementById('editNoteProjId').value = projId || '';
    document.getElementById('editNoteMsId').value = msId || '';
    document.getElementById('editNoteTaskId').value = taskId || '';
    document.getElementById('editNoteIndex').value = String(noteIdx);
    document.getElementById('editNoteText').value = noteText;
    document.getElementById('editNoteModal').classList.add('active');
  }

  async function saveEditedNote() {
    const level = document.getElementById('editNoteLevel').value;
    const projId = document.getElementById('editNoteProjId').value;
    const msId = document.getElementById('editNoteMsId').value;
    const taskId = document.getElementById('editNoteTaskId').value;
    const noteIdx = parseInt(document.getElementById('editNoteIndex').value, 10);
    const newText = document.getElementById('editNoteText').value.trim();

    if (!newText) return alert('Note content cannot be empty.');
    if (!Number.isInteger(noteIdx) || noteIdx < 0) return;

    const proj = appData.find((p) => p.id === projId);
    if (!proj) return;

    if (level === 'project' && proj.notes?.[noteIdx]) {
      proj.notes[noteIdx].text = newText;
    } else if (level === 'milestone') {
      const ms = (proj.milestones || []).find((m) => m.id === msId);
      if (ms?.notes?.[noteIdx]) ms.notes[noteIdx].text = newText;
    } else if (level === 'task') {
      const ms = (proj.milestones || []).find((m) => m.id === msId);
      const task = ms ? (ms.tasks || []).find((t) => t.id === taskId) : null;
      if (task?.notes?.[noteIdx]) task.notes[noteIdx].text = newText;
    }

    closeModal('editNoteModal');
    await saveData();
  }

  async function deleteNote(level, projId, msId, taskId, noteIdx) {
    if (!Number.isInteger(noteIdx) || noteIdx < 0) return;
    if (!confirm('Are you sure you want to delete this note?')) return;

    const proj = appData.find((p) => p.id === projId);
    if (!proj) return;

    if (level === 'project' && Array.isArray(proj.notes)) {
      proj.notes.splice(noteIdx, 1);
    } else if (level === 'milestone') {
      const ms = (proj.milestones || []).find((m) => m.id === msId);
      if (ms && Array.isArray(ms.notes)) ms.notes.splice(noteIdx, 1);
    } else if (level === 'task') {
      const ms = (proj.milestones || []).find((m) => m.id === msId);
      const task = ms ? (ms.tasks || []).find((t) => t.id === taskId) : null;
      if (task && Array.isArray(task.notes)) task.notes.splice(noteIdx, 1);
    }

    await saveData();
  }

  function renderNotesHTML(level, notes, projId, msId = '', taskId = '') {
    const notesList = notes || [];
    const safeLevel = escapeHtml(level);
    const safeProjId = escapeHtml(projId);
    const safeMsId = escapeHtml(msId);
    const safeTaskId = escapeHtml(taskId);

    return `
      <div class="notes-section">
        <div class="notes-header">
          <span>📝 ${safeLevel.toUpperCase()} NOTES (${notesList.length})</span>
        </div>
        <div class="notes-list">
          ${notesList.map((n, idx) => `
            <div class="note-item">
              <div class="note-content">
                <span class="note-timestamp">[${escapeHtml(n.time)}]</span>
                <span>${escapeHtml(n.text)}</span>
              </div>
              <div class="note-actions">
                <button type="button" class="btn-secondary btn-xs" title="Edit Note" data-action="edit-note" data-level="${safeLevel}" data-proj-id="${safeProjId}" data-ms-id="${safeMsId}" data-task-id="${safeTaskId}" data-note-idx="${idx}">✏️</button>
                <button type="button" class="btn-danger btn-xs" title="Delete Note" data-action="delete-note" data-level="${safeLevel}" data-proj-id="${safeProjId}" data-ms-id="${safeMsId}" data-task-id="${safeTaskId}" data-note-idx="${idx}">🗑️</button>
              </div>
            </div>
          `).join('')}
        </div>
        <div class="add-note-inline">
          <input type="text" placeholder="Add note to ${safeLevel}...">
          <button type="button" class="btn-secondary btn-sm" data-action="add-note" data-level="${safeLevel}" data-proj-id="${safeProjId}" data-ms-id="${safeMsId}" data-task-id="${safeTaskId}">Add Note</button>
        </div>
      </div>
    `;
  }

  async function navigateToAndEdit(type, projId, msId = null, taskId = null) {
    closeModal('ganttModal');

    const proj = appData.find((p) => p.id === projId);
    if (!proj) return;

    if (proj.minimized) {
      proj.minimized = false;
      await saveData();
    }

    const { progress } = calculateProjectMetrics(proj);
    const isCompleted = progress === 100;
    if (showCompletedView !== isCompleted) {
      showCompletedView = isCompleted;
      render();
    }

    let targetElemId = `proj_${projId}`;
    if (type === 'milestone') targetElemId = `ms_${msId}`;
    if (type === 'task') targetElemId = `task_${taskId}`;

    setTimeout(() => {
      const targetElem = document.getElementById(targetElemId);
      if (targetElem) {
        targetElem.scrollIntoView({ behavior: 'smooth', block: 'center' });
        targetElem.classList.remove('highlight-item');
        void targetElem.offsetWidth;
        targetElem.classList.add('highlight-item');
      }

      if (type === 'project') openProjectModal(projId);
      else if (type === 'milestone') openMilestoneModal(projId, msId);
      else if (type === 'task') openTaskModal(projId, msId, taskId);
    }, 100);
  }

  function openGanttModal(projId) {
    const proj = appData.find((p) => p.id === projId);
    if (!proj) return;

    document.getElementById('ganttModalTitle').textContent = `📊 Gantt Chart - ${proj.name}`;

    const dates = [];
    const pushDate = (d) => {
      if (!d) return;
      const t = new Date(d).getTime();
      if (Number.isFinite(t)) dates.push(t);
    };

    pushDate(proj.startDate);
    pushDate(proj.deadline);

    (proj.milestones || []).forEach((ms) => {
      pushDate(ms.startDate);
      pushDate(ms.deadline);
      (ms.tasks || []).forEach((t) => {
        pushDate(t.startDate);
        pushDate(t.deadline);
      });
    });

    if (dates.length === 0) {
      document.getElementById('ganttModalBody').innerHTML = `
        <div class="empty-state">
          <p>No start or end dates set for this project, milestones, or tasks yet.</p>
          <p style="font-size: 0.8rem; margin-top: 6px;">Add dates to your project and tasks to generate the visual timeline.</p>
        </div>`;
      document.getElementById('ganttModal').classList.add('active');
      return;
    }

    const rawMinDate = Math.min(...dates);
    const rawMaxDate = Math.max(...dates);

    const startDateObj = new Date(rawMinDate);
    const endDateObj = new Date(rawMaxDate);

    const minYear = startDateObj.getFullYear();
    const minMonth = startDateObj.getMonth();
    const maxYear = endDateObj.getFullYear();
    const maxMonth = endDateObj.getMonth();

    const monthList = [];
    let curY = minYear;
    let curM = minMonth;

    while (curY < maxYear || (curY === maxYear && curM <= maxMonth)) {
      monthList.push({ year: curY, month: curM });
      curM++;
      if (curM > 11) {
        curM = 0;
        curY++;
      }
    }

    if (monthList.length < 3) {
      const last = monthList[monthList.length - 1];
      let nextM = last.month + 1;
      let nextY = last.year;
      if (nextM > 11) {
        nextM = 0;
        nextY++;
      }
      monthList.push({ year: nextY, month: nextM });
    }

    const PX_PER_MONTH = 75;
    const timelineWidthPx = monthList.length * PX_PER_MONTH;
    const sidebarWidthPx = window.innerWidth < 768 ? 180 : 340;

    const rangeStartTs = new Date(monthList[0].year, monthList[0].month, 1).getTime();
    const lastMonthIndex = monthList.length - 1;
    const rangeEndTs = new Date(monthList[lastMonthIndex].year, monthList[lastMonthIndex].month + 1, 0).getTime();
    const totalDurationTs = Math.max(rangeEndTs - rangeStartTs, 86400000);

    function calcOffsetPx(dateStr) {
      if (!dateStr) return 0;
      const ts = new Date(dateStr).getTime();
      if (!Number.isFinite(ts)) return 0;
      const ratio = Math.max(0, Math.min(1, (ts - rangeStartTs) / totalDurationTs));
      return Math.round(ratio * timelineWidthPx);
    }

    function calcWidthPx(startStr, endStr) {
      if (!startStr || !endStr) return 20;
      const s = new Date(startStr).getTime();
      const e = new Date(endStr).getTime();
      if (!Number.isFinite(s) || !Number.isFinite(e)) return 20;
      const diff = Math.max(e - s, 86400000);
      const ratio = diff / totalDurationTs;
      return Math.max(8, Math.round(ratio * timelineWidthPx));
    }

    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const formatDateLabel = (ts) => new Date(ts).toISOString().substring(0, 10);
    const ganttItemTitle = (itemName, notes) => {
      const noteLines = (notes || []).map((note) => `• ${note.text}`).join('\n');
      return escapeHtml(`${itemName}\n${noteLines || 'No notes'}`);
    };

    const safeProjId = escapeHtml(proj.id);
    let html = `
      <div style="font-size: 0.8rem; color: var(--text-muted); display: flex; justify-content: space-between; margin-bottom: 8px; flex-wrap: wrap; gap: 6px;">
        <span>📅 <strong>${escapeHtml(formatDateLabel(rawMinDate))}</strong> to <strong>${escapeHtml(formatDateLabel(rawMaxDate))}</strong> (${monthList.length} Mos)</span>
        <span>💡 <em>Tap any bar to edit</em></span>
      </div>
      <div class="gantt-scroll-wrapper">
        <div class="gantt-table" style="min-width: ${sidebarWidthPx + timelineWidthPx}px;">
          <div class="gantt-header">
            <div class="gantt-header-label">Item / Budget</div>
            <div class="gantt-header-months">
              ${monthList.map((m) => `
                <div class="gantt-month-cell">${monthNames[m.month]} '${String(m.year).slice(-2)}</div>
              `).join('')}
            </div>
          </div>
    `;

    const projLeft = calcOffsetPx(proj.startDate);
    const projW = calcWidthPx(proj.startDate, proj.deadline);
    const projBudget = safeNumber(proj.budget, 0);
    html += `
      <div class="gantt-row" style="background: rgba(59, 130, 246, 0.12);">
        <div class="gantt-label gantt-clickable" style="background: #1e293b;" data-action="gantt-edit" data-type="project" data-proj-id="${safeProjId}" title="Tap to edit project">
          <span class="gantt-label-title">📁 ${escapeHtml(proj.name)}</span>
          <span class="gantt-label-sub">Budget: ₹${projBudget}L</span>
        </div>
        <div class="gantt-timeline" style="width: ${timelineWidthPx}px;">
          <div class="gantt-bar gantt-bar-proj gantt-clickable" style="left: ${projLeft}px; width: ${projW}px;" data-action="gantt-edit" data-type="project" data-proj-id="${safeProjId}" title="Tap to edit project">
            📁 ${escapeHtml(proj.name)} (${escapeHtml(proj.startDate || 'N/A')} - ${escapeHtml(proj.deadline || 'N/A')}) [₹${projBudget}L]
          </div>
        </div>
      </div>
    `;

    (proj.milestones || []).forEach((ms) => {
      const msLeft = calcOffsetPx(ms.startDate);
      const msW = calcWidthPx(ms.startDate, ms.deadline);
      const safeMsId = escapeHtml(ms.id);
      const msBudget = safeNumber(ms.budget, 0);
      const msWeight = safeNumber(ms.weight, 0);
      html += `
        <div class="gantt-row" style="background: rgba(139, 92, 246, 0.08);">
          <div class="gantt-label gantt-clickable" style="padding-left: 16px; background: #1e293b;" data-action="gantt-edit" data-type="milestone" data-proj-id="${safeProjId}" data-ms-id="${safeMsId}" title="${ganttItemTitle(ms.title, ms.notes)}">
            <span class="gantt-label-title">🚩 ${escapeHtml(ms.title)}</span>
            <span class="gantt-label-sub">₹${msBudget}L | ${msWeight}%</span>
          </div>
          <div class="gantt-timeline" style="width: ${timelineWidthPx}px;">
            <div class="gantt-bar gantt-bar-ms gantt-clickable" style="left: ${msLeft}px; width: ${msW}px;" data-action="gantt-edit" data-type="milestone" data-proj-id="${safeProjId}" data-ms-id="${safeMsId}" title="${ganttItemTitle(ms.title, ms.notes)}">
              🚩 ${escapeHtml(ms.title)} (${escapeHtml(ms.startDate || 'N/A')} - ${escapeHtml(ms.deadline || 'N/A')}) [₹${msBudget}L]
            </div>
          </div>
        </div>
      `;

      (ms.tasks || []).forEach((t) => {
        const tLeft = calcOffsetPx(t.startDate);
        const tW = calcWidthPx(t.startDate, t.deadline);
        const safeTaskId = escapeHtml(t.id);
        const tBudget = safeNumber(t.budget, 0);
        html += `
          <div class="gantt-row">
            <div class="gantt-label gantt-clickable" style="padding-left: 28px; background: #1e293b;" data-action="gantt-edit" data-type="task" data-proj-id="${safeProjId}" data-ms-id="${safeMsId}" data-task-id="${safeTaskId}" title="${ganttItemTitle(t.title, t.notes)}">
              <span class="gantt-label-title" style="font-weight: normal; font-size: 0.78rem;">${t.completed ? '✅' : '🔹'} ${escapeHtml(t.title)}</span>
              <span class="gantt-label-sub">₹${tBudget}L</span>
            </div>
            <div class="gantt-timeline" style="width: ${timelineWidthPx}px;">
              <div class="gantt-bar gantt-bar-task ${t.completed ? 'completed' : ''} gantt-clickable" style="left: ${tLeft}px; width: ${tW}px;" data-action="gantt-edit" data-type="task" data-proj-id="${safeProjId}" data-ms-id="${safeMsId}" data-task-id="${safeTaskId}" title="${ganttItemTitle(t.title, t.notes)}">
                ${t.completed ? '✅' : '🔹'} ${escapeHtml(t.title)} (${escapeHtml(t.startDate || 'N/A')} - ${escapeHtml(t.deadline || 'N/A')}) [₹${tBudget}L]
              </div>
            </div>
          </div>
        `;
      });
    });

    html += `
        </div>
      </div>`;
    document.getElementById('ganttModalBody').innerHTML = html;
    document.getElementById('ganttModal').classList.add('active');
  }

  function render() {
    const container = document.getElementById('projectContainer');
    const toggleBtn = document.getElementById('completedToggleBtn');
    const newProjectBtn = document.getElementById('newProjectBtn');
    const importButton = document.getElementById('importJsonBtn');
    const exportButton = document.getElementById('exportJsonBtn');
    const viewTitle = document.getElementById('viewTitle');
    const viewSubtitle = document.getElementById('viewSubtitle');

    container.inert = locked;
    newProjectBtn.disabled = locked;
    toggleBtn.disabled = locked;
    importButton.disabled = !canUseFileIO();
    exportButton.disabled = !canUseFileIO();
    if (!supportsFileSystemAccess) {
      importButton.title = 'Requires a browser with the File System Access API.';
      exportButton.title = 'Requires a browser with the File System Access API.';
    }

    const completedCountTotal = appData.filter((p) => calculateProjectMetrics(p).progress === 100).length;
    toggleBtn.textContent = showCompletedView ? '← Back to Active' : `🏆 Completed (${completedCountTotal})`;
    toggleBtn.className = showCompletedView ? 'btn-purple' : 'btn-secondary';

    viewTitle.textContent = showCompletedView ? '🏆 Completed Projects' : 'Active Projects';
    viewSubtitle.textContent = showCompletedView
      ? 'Projects that reached 100% completion'
      : 'Showing currently active projects';

    const filteredProjects = appData.filter((p) => {
      const { progress } = calculateProjectMetrics(p);
      return showCompletedView ? progress === 100 : progress < 100;
    });

    if (filteredProjects.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <p style="margin-bottom: 12px;">${showCompletedView ? 'No completed projects yet.' : 'No active projects found. Create a new project to get started.'}</p>
          ${!showCompletedView ? '<button type="button" data-action="new-project">+ Create First Project</button>' : ''}
        </div>
      `;
      return;
    }

    container.innerHTML = filteredProjects.map((proj) => {
      const { progress, totalWeight, allocatedBudget, remainingBudget, daysLeft } = calculateProjectMetrics(proj);
      const weightWarning = totalWeight !== 100 ? `<div class="weight-warn">⚠️ Milestone total weight: ${totalWeight}% (Target: 100%)</div>` : '';
      const budgetWarning = remainingBudget < 0 ? `<div class="weight-warn">⚠️ Budget exceeded by ₹${Math.abs(remainingBudget).toFixed(2)} Lakhs!</div>` : '';
      const deadlineText = daysLeft !== null ? (daysLeft >= 0 ? `${daysLeft} days remaining` : `${Math.abs(daysLeft)} days overdue`) : 'N/A';
      const isMinimized = Boolean(proj.minimized);
      const safeProjId = escapeHtml(proj.id);
      const projBudget = safeNumber(proj.budget, 0);

      return `
        <div class="project-card ${isMinimized ? 'minimized' : ''}" id="proj_${safeProjId}">
          <div class="project-header">
            <div class="project-title-area">
              <h2>
                ${escapeHtml(proj.name)}
                ${progress === 100 ? '<span class="badge badge-completed">Completed</span>' : ''}
              </h2>
              ${isMinimized ? `
                <div class="minimized-summary">
                  <span>💰 <strong>Budget:</strong> ₹${projBudget} Lakhs</span>
                  <span>📅 <strong>Deadline:</strong> ${escapeHtml(proj.deadline || 'N/A')} (${escapeHtml(deadlineText)})</span>
                  <span>📊 <strong>Progress:</strong> ${progress}%</span>
                </div>
              ` : `
                <div class="project-desc">${escapeHtml(proj.desc || 'No description provided.')}</div>
              `}
            </div>
            <div style="display: flex; gap: 6px; align-items: center; flex-wrap: wrap;">
              <button type="button" class="btn-purple btn-sm" data-action="open-gantt" data-proj-id="${safeProjId}">📊 Gantt Chart</button>
              <button type="button" class="btn-secondary btn-sm" data-action="toggle-minimize" data-proj-id="${safeProjId}">
                ${isMinimized ? '▶ Expand' : '▼ Minimize'}
              </button>
              ${progress === 100 ? `<button type="button" class="btn-secondary btn-sm" style="color: var(--success); border-color: var(--success);" data-action="restore-project" data-proj-id="${safeProjId}">↩ Restore</button>` : ''}
              <button type="button" class="btn-secondary btn-sm" data-action="edit-project" data-proj-id="${safeProjId}">Edit</button>
              <button type="button" class="btn-danger btn-sm" data-action="delete-project" data-proj-id="${safeProjId}">Delete</button>
              ${!isMinimized ? `<button type="button" class="btn-sm" data-action="add-milestone" data-proj-id="${safeProjId}">+ Milestone</button>` : ''}
            </div>
          </div>

          ${!isMinimized ? `
          <div class="meta-grid">
            <div class="meta-item">
              <span class="meta-label">Target / Deliverables</span>
              <span>${escapeHtml(proj.targets || 'N/A')}</span>
            </div>
            <div class="meta-item">
              <span class="meta-label">Budget (Total / Remaining)</span>
              <span><strong>₹${projBudget} L</strong> / <span style="color: ${remainingBudget < 0 ? 'var(--danger)' : 'var(--success)'}">₹${remainingBudget.toFixed(2)} L</span></span>
              ${budgetWarning}
            </div>
            <div class="meta-item">
              <span class="meta-label">Project Dates &amp; Status</span>
              <span>📅 Start: ${escapeHtml(proj.startDate || 'N/A')} | Due: ${escapeHtml(proj.deadline || 'N/A')}</span>
              <span style="font-size: 0.75rem; color: var(--warning);">${escapeHtml(deadlineText)}</span>
            </div>
            <div class="meta-item">
              <span class="meta-label">Project Completion</span>
              <span><strong>${progress}%</strong> Complete</span>
              <div class="progress-bar-container">
                <div class="progress-bar" style="width: ${progress}%"></div>
              </div>
              ${weightWarning}
            </div>
          </div>

          ${renderNotesHTML('project', proj.notes, proj.id)}

          ${(proj.milestones || []).map((ms) => {
            const msTasks = ms.tasks || [];
            const completedCount = msTasks.filter((t) => t.completed).length;
            const msPercent = msTasks.length > 0 ? Math.round((completedCount / msTasks.length) * 100) : 0;
            const { allocated: msAllocated, remaining: msRemaining } = calculateMilestoneBudget(ms);
            const msBudgetWarn = msRemaining < 0 ? `<span style="color: var(--danger)"> (Exceeded by ₹${Math.abs(msRemaining).toFixed(2)}L)</span>` : '';
            const safeMsId = escapeHtml(ms.id);
            const msBudget = safeNumber(ms.budget, 0);
            const msWeight = safeNumber(ms.weight, 0);

            return `
            <div class="milestone-card" id="ms_${safeMsId}">
              <div class="milestone-header">
                <div class="milestone-title">
                  <span>🚩 ${escapeHtml(ms.title)}</span>
                  <span class="badge ${msPercent === 100 ? 'badge-completed' : 'badge-pending'}">${msWeight}% Weight (${msPercent}% Done)</span>
                </div>
                <div style="display: flex; gap: 6px; flex-wrap: wrap;">
                  <button type="button" class="btn-secondary btn-sm" data-action="edit-milestone" data-proj-id="${safeProjId}" data-ms-id="${safeMsId}">Edit</button>
                  <button type="button" class="btn-danger btn-sm" data-action="delete-milestone" data-proj-id="${safeProjId}" data-ms-id="${safeMsId}">Delete</button>
                  <button type="button" class="btn-sm" data-action="add-task" data-proj-id="${safeProjId}" data-ms-id="${safeMsId}">+ Task</button>
                </div>
              </div>

              <div class="milestone-submeta">
                <span>💰 Budget: ₹${msBudget}L (Allocated: ₹${msAllocated.toFixed(2)}L | Remaining: ₹${msRemaining.toFixed(2)}L)${msBudgetWarn}</span>
                <span>⏱️ Timeline: ${escapeHtml(ms.startDate || 'N/A')} to ${escapeHtml(ms.deadline || 'N/A')}</span>
              </div>

              ${renderNotesHTML('milestone', ms.notes, proj.id, ms.id)}

              <ul class="task-list">
                ${msTasks.map((task) => {
                  const safeTaskId = escapeHtml(task.id);
                  const taskBudget = safeNumber(task.budget, 0);
                  return `
                  <li class="task-item" id="task_${safeTaskId}">
                    <div class="task-top-row">
                      <div class="task-left">
                        <input type="checkbox" ${task.completed ? 'checked' : ''} data-action="toggle-task" data-proj-id="${safeProjId}" data-ms-id="${safeMsId}" data-task-id="${safeTaskId}">
                        <span style="${task.completed ? 'text-decoration: line-through; color: var(--text-muted);' : ''}">${escapeHtml(task.title)}</span>
                      </div>
                      <div class="task-meta">
                        <span>💰 ₹${taskBudget}L</span>
                        <span>📅 ${escapeHtml(task.startDate || 'N/A')} ➔ ${escapeHtml(task.deadline || 'N/A')}</span>
                        <button type="button" class="btn-secondary btn-xs" data-action="edit-task" data-proj-id="${safeProjId}" data-ms-id="${safeMsId}" data-task-id="${safeTaskId}">Edit</button>
                        <button type="button" class="btn-danger btn-xs" data-action="delete-task" data-proj-id="${safeProjId}" data-ms-id="${safeMsId}" data-task-id="${safeTaskId}">Delete</button>
                      </div>
                    </div>
                    ${renderNotesHTML('task', task.notes, proj.id, ms.id, task.id)}
                  </li>
                  `;
                }).join('')}
              </ul>
            </div>
            `;
          }).join('')}
          ` : ''}
        </div>
      `;
    }).join('');
  }

  function openProjectModal(id = null) {
    document.getElementById('projId').value = id || '';
    document.getElementById('projectModalTitle').textContent = id ? 'Edit Project' : 'Create Project';

    if (id) {
      const proj = appData.find((p) => p.id === id);
      if (!proj) return;
      document.getElementById('projName').value = proj.name;
      document.getElementById('projDesc').value = proj.desc || '';
      document.getElementById('projTargets').value = proj.targets || '';
      document.getElementById('projStartDate').value = proj.startDate || '';
      document.getElementById('projDeadline').value = proj.deadline || '';
      document.getElementById('projBudget').value = proj.budget || '';
    } else {
      document.getElementById('projName').value = '';
      document.getElementById('projDesc').value = '';
      document.getElementById('projTargets').value = '';
      document.getElementById('projStartDate').value = '';
      document.getElementById('projDeadline').value = '';
      document.getElementById('projBudget').value = '';
    }
    document.getElementById('projectModal').classList.add('active');
  }

  function openMilestoneModal(projId, msId = null) {
    document.getElementById('msProjId').value = projId;
    document.getElementById('msId').value = msId || '';
    document.getElementById('milestoneModalTitle').textContent = msId ? 'Edit Milestone' : 'Add Milestone';

    if (msId) {
      const proj = appData.find((p) => p.id === projId);
      const ms = proj ? (proj.milestones || []).find((m) => m.id === msId) : null;
      if (!ms) return;
      document.getElementById('msTitle').value = ms.title;
      document.getElementById('msWeight').value = ms.weight;
      document.getElementById('msBudget').value = ms.budget || '';
      document.getElementById('msStartDate').value = ms.startDate || '';
      document.getElementById('msDeadline').value = ms.deadline || '';
    } else {
      document.getElementById('msTitle').value = '';
      document.getElementById('msWeight').value = '10';
      document.getElementById('msBudget').value = '';
      document.getElementById('msStartDate').value = '';
      document.getElementById('msDeadline').value = '';
    }
    document.getElementById('milestoneModal').classList.add('active');
  }

  function openTaskModal(projId, msId, taskId = null) {
    document.getElementById('taskProjId').value = projId;
    document.getElementById('taskMsId').value = msId;
    document.getElementById('taskId').value = taskId || '';
    document.getElementById('taskModalTitle').textContent = taskId ? 'Edit Task' : 'Add Task';

    if (taskId) {
      const proj = appData.find((p) => p.id === projId);
      const ms = proj ? (proj.milestones || []).find((m) => m.id === msId) : null;
      const task = ms ? (ms.tasks || []).find((t) => t.id === taskId) : null;
      if (!task) return;
      document.getElementById('taskTitle').value = task.title;
      document.getElementById('taskBudget').value = task.budget || '';
      document.getElementById('taskStartDate').value = task.startDate || '';
      document.getElementById('taskDeadline').value = task.deadline || '';
    } else {
      document.getElementById('taskTitle').value = '';
      document.getElementById('taskBudget').value = '';
      document.getElementById('taskStartDate').value = '';
      document.getElementById('taskDeadline').value = '';
    }
    document.getElementById('taskModal').classList.add('active');
  }

  async function saveProject() {
    const id = document.getElementById('projId').value;
    const name = document.getElementById('projName').value.trim();
    const budget = safeNumber(document.getElementById('projBudget').value, 0);
    const startDate = safeDateStr(document.getElementById('projStartDate').value);
    const deadline = safeDateStr(document.getElementById('projDeadline').value);

    if (!name) return alert('Project Name is required.');
    if (!deadline) return alert('Project Deadline Date is required.');

    const existingProj = id ? appData.find((p) => p.id === id) : null;

    const projectData = {
      id: id ? safeId(id) : safeId(''),
      name,
      desc: document.getElementById('projDesc').value.trim(),
      targets: document.getElementById('projTargets').value.trim(),
      budget,
      startDate,
      deadline,
      minimized: existingProj ? Boolean(existingProj.minimized) : false,
      notes: existingProj ? (existingProj.notes || []) : [],
      milestones: existingProj ? (existingProj.milestones || []) : [],
    };

    let allocatedMilestones = 0;
    projectData.milestones.forEach((m) => {
      allocatedMilestones += parseFloat(m.budget) || 0;
    });
    if (budget < allocatedMilestones) {
      return alert(`Project budget (₹${budget}L) cannot be less than total already allocated to milestones (₹${allocatedMilestones}L).`);
    }

    if (id && existingProj) {
      const idx = appData.findIndex((p) => p.id === id);
      appData[idx] = projectData;
    } else {
      appData.push(projectData);
    }
    closeModal('projectModal');
    await saveData();
  }

  async function saveMilestone() {
    const projId = document.getElementById('msProjId').value;
    const msId = document.getElementById('msId').value;
    const title = document.getElementById('msTitle').value.trim();
    const weight = safeNumber(document.getElementById('msWeight').value, 0);
    const budget = safeNumber(document.getElementById('msBudget').value, 0);
    const startDate = safeDateStr(document.getElementById('msStartDate').value);
    const deadline = safeDateStr(document.getElementById('msDeadline').value);

    if (!title) return alert('Milestone Title is required.');
    if (!startDate || !deadline) return alert('Start and Deadline dates are required.');

    const proj = appData.find((p) => p.id === projId);
    if (!proj) return;
    if (!proj.milestones) proj.milestones = [];

    let otherMilestonesBudget = 0;
    proj.milestones.forEach((m) => {
      if (m.id !== msId) otherMilestonesBudget += parseFloat(m.budget) || 0;
    });

    if ((otherMilestonesBudget + budget) > (proj.budget || 0)) {
      return alert(`Milestone budget exceeds available project budget. Max available: ₹${((proj.budget || 0) - otherMilestonesBudget).toFixed(2)} Lakhs.`);
    }

    if (msId) {
      const ms = proj.milestones.find((m) => m.id === msId);
      if (!ms) return;
      ms.title = title;
      ms.weight = weight;
      ms.budget = budget;
      ms.startDate = startDate;
      ms.deadline = deadline;
    } else {
      proj.milestones.push({
        id: safeId(''),
        title,
        weight,
        budget,
        startDate,
        deadline,
        tasks: [],
        notes: [],
      });
    }
    closeModal('milestoneModal');
    await saveData();
  }

  async function saveTask() {
    const projId = document.getElementById('taskProjId').value;
    const msId = document.getElementById('taskMsId').value;
    const taskId = document.getElementById('taskId').value;
    const title = document.getElementById('taskTitle').value.trim();
    const budget = safeNumber(document.getElementById('taskBudget').value, 0);
    const startDate = safeDateStr(document.getElementById('taskStartDate').value);
    const deadline = safeDateStr(document.getElementById('taskDeadline').value);

    if (!title) return alert('Task Title is required.');
    if (!startDate || !deadline) return alert('Start and Deadline dates are required.');

    const proj = appData.find((p) => p.id === projId);
    const ms = proj ? (proj.milestones || []).find((m) => m.id === msId) : null;
    if (!ms) return;
    if (!ms.tasks) ms.tasks = [];

    let otherTasksBudget = 0;
    ms.tasks.forEach((t) => {
      if (t.id !== taskId) otherTasksBudget += parseFloat(t.budget) || 0;
    });

    if ((otherTasksBudget + budget) > (ms.budget || 0)) {
      return alert(`Task budget exceeds available milestone budget. Max available: ₹${((ms.budget || 0) - otherTasksBudget).toFixed(2)} Lakhs.`);
    }

    if (taskId) {
      const task = ms.tasks.find((t) => t.id === taskId);
      if (!task) return;
      task.title = title;
      task.budget = budget;
      task.startDate = startDate;
      task.deadline = deadline;
    } else {
      ms.tasks.push({
        id: safeId(''),
        title,
        budget,
        startDate,
        deadline,
        completed: false,
        notes: [],
      });
    }
    closeModal('taskModal');
    await saveData();
  }

  async function deleteProject(id) {
    if (confirm('Are you sure you want to delete this project?')) {
      appData = appData.filter((p) => p.id !== id);
      await saveData();
    }
  }

  async function deleteMilestone(projId, msId) {
    if (confirm('Are you sure you want to delete this milestone?')) {
      const proj = appData.find((p) => p.id === projId);
      if (!proj) return;
      proj.milestones = (proj.milestones || []).filter((m) => m.id !== msId);
      await saveData();
    }
  }

  async function deleteTask(projId, msId, taskId) {
    const proj = appData.find((p) => p.id === projId);
    const ms = proj ? (proj.milestones || []).find((m) => m.id === msId) : null;
    if (!ms) return;
    ms.tasks = (ms.tasks || []).filter((t) => t.id !== taskId);
    await saveData();
  }

  async function toggleTask(projId, msId, taskId) {
    const proj = appData.find((p) => p.id === projId);
    const ms = proj ? (proj.milestones || []).find((m) => m.id === msId) : null;
    const task = ms ? (ms.tasks || []).find((t) => t.id === taskId) : null;
    if (!task) return;
    task.completed = !task.completed;
    await saveData();
  }

  function bindStaticListeners() {
    document.getElementById('importJsonBtn')?.addEventListener('click', importJSON);
    document.getElementById('exportJsonBtn')?.addEventListener('click', exportJSON);
    document.getElementById('cloudSignInBtn')?.addEventListener('click', openCloudAuth);
    document.getElementById('cloudSignOutBtn')?.addEventListener('click', signOutCloud);
    document.getElementById('completedToggleBtn')?.addEventListener('click', toggleCompletedView);
    document.getElementById('helpBtn')?.addEventListener('click', openHelpModal);
    document.getElementById('newProjectBtn')?.addEventListener('click', () => openProjectModal());

    document.getElementById('saveProjectBtn')?.addEventListener('click', saveProject);
    document.getElementById('saveMilestoneBtn')?.addEventListener('click', saveMilestone);
    document.getElementById('saveTaskBtn')?.addEventListener('click', saveTask);
    document.getElementById('saveEditedNoteBtn')?.addEventListener('click', saveEditedNote);
    document.getElementById('registerCloudBtn')?.addEventListener('click', registerCloudUser);
    document.getElementById('signInCloudBtn')?.addEventListener('click', signInCloud);
    document.getElementById('vaultActionBtn')?.addEventListener('click', performVaultAction);
    ['pointerdown', 'keydown'].forEach((eventName) => document.addEventListener(eventName, resetInactivityLock, { passive: true }));
    document.getElementById('lockVaultBtn')?.addEventListener('click', () => {
      lockVault(true);
      if (cloudSession) {
        vaultMode = 'unlock';
        openVaultModal(true);
      }
    });

    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => {
        closeModal(btn.dataset.closeModal);
      });
    });

    document.getElementById('projectContainer')?.addEventListener('click', (e) => {
      const target = e.target.closest('[data-action]');
      if (!target) return;
      const { action, projId, msId, taskId, level, noteIdx } = target.dataset;

      if (action === 'new-project') openProjectModal();
      else if (action === 'open-gantt') openGanttModal(projId);
      else if (action === 'toggle-minimize') toggleMinimizeProject(projId);
      else if (action === 'restore-project') restoreProject(projId);
      else if (action === 'edit-project') openProjectModal(projId);
      else if (action === 'delete-project') deleteProject(projId);
      else if (action === 'add-milestone') openMilestoneModal(projId);
      else if (action === 'edit-milestone') openMilestoneModal(projId, msId);
      else if (action === 'delete-milestone') deleteMilestone(projId, msId);
      else if (action === 'add-task') openTaskModal(projId, msId);
      else if (action === 'edit-task') openTaskModal(projId, msId, taskId);
      else if (action === 'delete-task') deleteTask(projId, msId, taskId);
      else if (action === 'add-note') addNoteFromButton(target, level, projId, msId, taskId);
      else if (action === 'edit-note') openEditNoteModal(level, projId, msId, taskId, Number(noteIdx));
      else if (action === 'delete-note') deleteNote(level, projId, msId, taskId, Number(noteIdx));
    });

    document.getElementById('projectContainer')?.addEventListener('change', (e) => {
      const target = e.target;
      if (target && target.dataset?.action === 'toggle-task') {
        toggleTask(target.dataset.projId, target.dataset.msId, target.dataset.taskId);
      }
    });

    document.getElementById('ganttModalBody')?.addEventListener('click', (e) => {
      const target = e.target.closest('[data-action="gantt-edit"]');
      if (!target) return;
      const { type, projId, msId, taskId } = target.dataset;
      navigateToAndEdit(type, projId, msId || null, taskId || null);
    });
  }

  async function initApp() {
    setupDemoWarning();
    bindStaticListeners();
    if (!window.isSecureContext || !crypto.subtle || !crypto.getRandomValues) {
      updateStatus('cloud-error');
      alert('V2 encryption requires a secure context (HTTPS or localhost) and browser Web Crypto support.');
      return;
    }
    updateStatus('locked');
    render();
    initCloudSync();
  }

  initApp();
})();
