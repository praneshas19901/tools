(() => {
  'use strict';

  const DB_NAME = 'progress-timers-db';
  const STORE = 'timers';
  const colors = ['#6171eb', '#e46d78', '#e29b40', '#37a889', '#36a6bd', '#9b72d5', '#e279ad', '#78934e', '#597da9', '#697386'];
  const maxDuration = 999 * 3600 + 59 * 60 + 59;
  const pingsPerRound = 5;
  const pingGapMs = 5000;
  const repeatGapMs = 120000;
  const maxRepeatRounds = 5;
  const list = document.getElementById('timerList');
  const dialog = document.getElementById('timerDialog');
  const form = document.getElementById('timerForm');
  const pendingCompletions = new Set();
  const alarms = new Map();
  const tabFlashTimers = new Set();
  let db;
  let timers = [];
  let toastHandle;
  let tabFlashHandle;
  let dragId = null;
  let notificationPermission = Promise.resolve();
  let audioContext;
  let wakeLock = null;

  const baseTitle = document.title;
  const iconLink = document.querySelector('link[rel~="icon"]') || document.head.appendChild(Object.assign(document.createElement('link'), { rel: 'icon' }));
  const baseIcon = iconLink.getAttribute('href') || 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#6171eb"/><circle cx="32" cy="36" r="20" fill="none" stroke="white" stroke-width="5"/><path d="M24 9h16M32 9v8m0 7v13l9 5" fill="none" stroke="white" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>');
  const flashIcon = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#e34f5f"/><path d="M24 9h16M32 9v8m15-2 5 5M32 21v14l10 6" fill="none" stroke="white" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="32" cy="36" r="20" fill="none" stroke="white" stroke-width="5"/></svg>');

  const openDB = () => new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE, { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

  const persist = timer => new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(timer);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });

  const remove = id => new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(id);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });

  const load = () => new Promise((resolve, reject) => {
    const request = db.transaction(STORE).objectStore(STORE).getAll();
    request.onsuccess = () => resolve(request.result || []);
    request.onerror = () => reject(request.error);
  });

  const escapeHTML = value => String(value).replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);

  function normalizeTimer(value) {
    if (!value || typeof value !== 'object') return null;
    const id = typeof value.id === 'string' ? value.id : '';
    const name = typeof value.name === 'string' ? value.name.trim().slice(0, 80) : '';
    const duration = Number(value.duration);
    const elapsed = Number(value.elapsed);
    const startedAt = Number(value.startedAt);
    if (!id || id.length > 100 || !name || !Number.isInteger(duration) || duration < 1 || duration > maxDuration) return null;
    if (!Number.isFinite(elapsed) || elapsed < 0) return null;
    const safeElapsed = Math.min(duration, Math.floor(elapsed));
    const running = value.running === true && safeElapsed < duration && Number.isFinite(startedAt) && startedAt > 0;
    return {
      id,
      name,
      duration,
      elapsed: safeElapsed,
      startedAt: running ? startedAt : null,
      running,
      color: colors.includes(value.color) ? value.color : colors[0],
      order: Number.isFinite(Number(value.order)) ? Number(value.order) : 0
    };
  }

  const elapsed = timer => Math.min(timer.duration, Math.max(0, timer.elapsed + (timer.running ? Math.floor((Date.now() - timer.startedAt) / 1000) : 0)));
  const fmt = seconds => [Math.floor(seconds / 3600), Math.floor(seconds % 3600 / 60), seconds % 60]
    .map(number => String(number).padStart(2, '0')).join(':');

  function render() {
    if (!timers.length) {
      list.innerHTML = '<div class="empty"><strong>Your timer space is clear.</strong>Create a timer for a focus session, a break, or any goal you want to track.</div>';
      return;
    }
    list.innerHTML = timers.map(timer => {
      const done = elapsed(timer);
      const percent = timer.duration ? Math.min(100, done / timer.duration * 100) : 0;
      const complete = done >= timer.duration;
      return `<article class="card${complete ? ' complete-shake' : ''}" draggable="true" data-id="${escapeHTML(timer.id)}" style="--accent:${timer.color}"><div class="top"><span class="grip" title="Drag to reorder" aria-label="Drag to reorder">&#8944;</span><span class="name">${escapeHTML(timer.name)}</span><span class="tag">${timer.running ? 'Running' : complete ? 'Complete' : 'Paused'}</span><button class="more" data-action="edit" title="Edit timer" aria-label="Edit timer">Edit</button><button class="more delete" data-action="delete" title="Delete timer" aria-label="Delete timer">&times;</button></div><div class="progress-head"><span>${Math.floor(percent)}% complete</span><span class="clock">${fmt(done)} <span style="color:#ffffffb8;font-weight:450">/ ${fmt(timer.duration)}</span></span></div><div class="track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.floor(percent)}"><div class="fill" style="width:${percent}%"></div></div><div class="bottom"><div class="controls">${complete ? '<button class="action primary" data-action="complete">Complete</button>' : timer.running ? '<button class="action primary" data-action="pause">Pause</button>' : '<button class="action primary" data-action="start">Start</button>'}${!complete ? '<button class="action" data-action="stop">Stop</button>' : ''}</div><span class="hint">Saved on this device</span></div></article>`;
    }).join('');
  }

  function toast(message) {
    const element = document.getElementById('toast');
    element.textContent = message;
    element.classList.add('show');
    clearTimeout(toastHandle);
    toastHandle = setTimeout(() => element.classList.remove('show'), 2200);
  }

  function focusCompletedCard(id) {
    const card = list.querySelector(`[data-id="${CSS.escape(id)}"]`);
    if (card) card.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function unlockAudio() {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    try {
      if (!audioContext) audioContext = new AudioContextClass();
      if (audioContext.state !== 'running') audioContext.resume().catch(() => {});
    } catch { /* Audio is optional when the browser does not allow it. */ }
  }

  async function requestScreenWakeLock() {
    if (!('wakeLock' in navigator) || document.hidden) return;
    try {
      if (!wakeLock) {
        wakeLock = await navigator.wakeLock.request('screen');
        wakeLock.addEventListener('release', () => { wakeLock = null; });
      }
    } catch { /* Wake Lock is optional and depends on browser/device policy. */ }
  }

  async function releaseScreenWakeLock() {
    if (!wakeLock) return;
    try { await wakeLock.release(); } catch { /* The browser may already have released it. */ }
    wakeLock = null;
  }

  function updateScreenWakeLock() {
    if (timers.some(timer => timer.running)) requestScreenWakeLock();
    else releaseScreenWakeLock();
  }

  function vibrateForAlarm() {
    if (!('vibrate' in navigator)) return;
    try { navigator.vibrate([700, 250, 700, 250, 700]); } catch { /* Vibration is optional. */ }
  }

  function playPing(alarm) {
    if (!audioContext) return;
    if (alarm && alarms.get(alarm.timerId) !== alarm) return;
    try {
      if (audioContext.state !== 'running') {
        audioContext.resume().then(() => {
          if (audioContext.state === 'running') playPing(alarm);
        }).catch(() => {});
        return;
      }
      const gain = audioContext.createGain();
      const now = audioContext.currentTime;
      const fundamental = audioContext.createOscillator();
      const overtone = audioContext.createOscillator();
      const overtoneGain = audioContext.createGain();
      fundamental.type = 'sine';
      fundamental.frequency.setValueAtTime(1046.5, now);
      overtone.type = 'sine';
      overtone.frequency.setValueAtTime(1568, now);
      overtoneGain.gain.setValueAtTime(0.22, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(1, now + 0.012);
      gain.gain.setTargetAtTime(0.0001, now + 0.025, 0.16);
      fundamental.connect(gain);
      overtone.connect(overtoneGain);
      overtoneGain.connect(gain);
      gain.connect(audioContext.destination);
      fundamental.start(now);
      overtone.start(now);
      fundamental.stop(now + 0.8);
      overtone.stop(now + 0.8);
    } catch { /* Keep the visual and notification alerts available if sound fails. */ }
  }

  function clearAlarm(id) {
    const alarm = alarms.get(id);
    if (alarm) clearTimeout(alarm.timeout);
    alarms.delete(id);
    if ('vibrate' in navigator) {
      try { navigator.vibrate(0); } catch { /* Vibration is optional. */ }
    }
  }

  function runPingRound(timer, alarm) {
    if (alarms.get(timer.id) !== alarm) return;
    if (!timers.some(item => item.id === timer.id && !item.running && elapsed(item) >= item.duration)) {
      clearAlarm(timer.id);
      return;
    }
    let sent = 0;
    const ping = () => {
      if (alarms.get(timer.id) !== alarm) return;
      playPing(alarm);
      vibrateForAlarm();
      sent += 1;
      if (sent < pingsPerRound) {
        alarm.timeout = setTimeout(ping, pingGapMs);
      } else if (alarm.repeats < maxRepeatRounds) {
        alarm.repeats += 1;
        alarm.timeout = setTimeout(() => runPingRound(timer, alarm), repeatGapMs);
      } else {
        clearAlarm(timer.id);
      }
    };
    ping();
  }

  function startAlarm(timer) {
    clearAlarm(timer.id);
    const alarm = { timerId: timer.id, repeats: 0, timeout: null };
    alarms.set(timer.id, alarm);
    runPingRound(timer, alarm);
  }

  function stopTabFlash() {
    if (tabFlashHandle) {
      clearInterval(tabFlashHandle);
      tabFlashHandle = null;
    }
    document.title = baseTitle;
    iconLink.href = baseIcon;
  }

  function clearTabFlash(id) {
    tabFlashTimers.delete(id);
    if (!tabFlashTimers.size) stopTabFlash();
  }

  async function notifyCompletion(timer) {
    if (document.hidden) pendingCompletions.add(timer.id);
    else focusCompletedCard(timer.id);
    startAlarm(timer);
    tabFlashTimers.add(timer.id);
    if (!tabFlashHandle) {
      let show = true;
      tabFlashHandle = setInterval(() => {
        document.title = show ? '⏰ Timer complete!' : baseTitle;
        iconLink.href = show ? flashIcon : baseIcon;
        show = !show;
      }, 500);
    }
    if ('Notification' in window) {
      const permission = Notification.permission === 'default' ? await notificationPermission : Notification.permission;
      if (permission === 'granted') {
        new Notification('Timer complete: ' + timer.name, {
          body: 'Your timer reached 100%.',
          tag: 'timer-complete-' + timer.id,
          renotify: true,
          requireInteraction: true,
          silent: false,
          vibrate: [700, 250, 700, 250, 700],
          timestamp: Date.now()
        });
      }
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      if (alarms.size) unlockAudio();
      updateScreenWakeLock();
      tabFlashTimers.clear();
      stopTabFlash();
      pendingCompletions.forEach(focusCompletedCard);
      pendingCompletions.clear();
    }
  });

  function colorChoices(selected) {
    document.getElementById('swatches').innerHTML = colors.map((color, index) =>
      `<input class="swatch" type="radio" name="color" value="${color}" aria-label="Color ${index + 1}" title="Color ${index + 1}" style="background:${color}" ${color === selected ? 'checked' : ''} required>`
    ).join('');
  }

  function openForm(timer) {
    form.reset();
    document.getElementById('editId').value = timer?.id || '';
    document.getElementById('formTitle').textContent = timer ? 'Edit timer' : 'Create a timer';
    document.getElementById('timerName').value = timer?.name || '';
    const seconds = timer?.duration || 1500;
    document.getElementById('hours').value = Math.floor(seconds / 3600);
    document.getElementById('minutes').value = Math.floor(seconds % 3600 / 60);
    document.getElementById('seconds').value = seconds % 60;
    colorChoices(timer?.color || colors[0]);
    dialog.showModal();
    if (!timer) document.getElementById('timerName').focus();
  }

  document.getElementById('addTimer').onclick = () => openForm();
  document.getElementById('cancelDialog').onclick = () => dialog.close();

  form.onsubmit = async event => {
    event.preventDefault();
    const id = document.getElementById('editId').value;
    const old = timers.find(timer => timer.id === id);
    const duration = Number(document.getElementById('hours').value) * 3600 + Number(document.getElementById('minutes').value) * 60 + Number(document.getElementById('seconds').value);
    const name = document.getElementById('timerName').value.trim().slice(0, 80);
    const color = form.querySelector('[name=color]:checked')?.value;
    if (!name) { toast('Give your timer a name.'); return; }
    if (!Number.isInteger(duration) || duration < 1 || duration > maxDuration) { toast('Choose a target duration greater than zero.'); return; }
    if (!colors.includes(color)) { toast('Choose a valid timer color.'); return; }
    const timer = {
      id: id || crypto.randomUUID(), name, duration,
      elapsed: old ? elapsed(old) : 0,
      startedAt: old?.startedAt || null,
      running: old?.running || false,
      color,
      order: old?.order ?? timers.length
    };
    if (timer.elapsed >= duration) { timer.elapsed = duration; timer.running = false; timer.startedAt = null; }
    try {
      await persist(timer);
      timers = timers.filter(item => item.id !== timer.id);
      timers.push(timer);
      timers.sort((a, b) => a.order - b.order);
      dialog.close();
      render();
    } catch { toast('Could not save this timer. Check browser storage settings.'); }
  };

  list.addEventListener('click', async event => {
    const button = event.target.closest('[data-action]');
    if (!button) return;
    const card = button.closest('.card');
    const timer = timers.find(item => item.id === card?.dataset.id);
    if (!timer) return;
    switch (button.dataset.action) {
      case 'edit': openForm(timer); return;
      case 'delete':
        if (!confirm('Delete this timer? This cannot be undone.')) return;
        try {
          await remove(timer.id);
          clearAlarm(timer.id);
          clearTabFlash(timer.id);
          timers = timers.filter(item => item.id !== timer.id);
          updateScreenWakeLock();
          render();
        } catch { toast('Could not delete this timer.'); }
        return;
      case 'start':
        if ('Notification' in window && Notification.permission === 'default') notificationPermission = Notification.requestPermission().catch(() => 'denied');
        unlockAudio();
        if (elapsed(timer) >= timer.duration) return;
        timer.elapsed = elapsed(timer);
        timer.startedAt = Date.now();
        timer.running = true;
        break;
      case 'pause':
        clearAlarm(timer.id);
        timer.elapsed = elapsed(timer);
        timer.startedAt = null;
        timer.running = false;
        break;
      case 'stop':
        clearAlarm(timer.id);
        clearTabFlash(timer.id);
        timer.elapsed = elapsed(timer);
        timer.startedAt = null;
        timer.running = false;
        break;
      case 'complete':
        if (elapsed(timer) < timer.duration) return;
        clearAlarm(timer.id);
        clearTabFlash(timer.id);
        timer.elapsed = 0;
        timer.startedAt = null;
        timer.running = false;
        break;
      default: return;
    }
    updateScreenWakeLock();
    try { await persist(timer); render(); }
    catch { toast('Could not save this timer. Check browser storage settings.'); }
  });

  list.addEventListener('dragstart', event => {
    const card = event.target.closest('.card');
    if (!card) return;
    dragId = card.dataset.id;
    card.classList.add('dragging');
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', dragId);
  });

  list.addEventListener('dragend', event => {
    event.target.closest('.card')?.classList.remove('dragging');
    list.querySelectorAll('.over').forEach(card => card.classList.remove('over'));
  });

  list.addEventListener('dragover', event => {
    event.preventDefault();
    const target = event.target.closest('.card');
    if (!target || target.dataset.id === dragId) return;
    list.querySelectorAll('.over').forEach(card => card.classList.remove('over'));
    target.classList.add('over');
  });

  list.addEventListener('drop', async event => {
    event.preventDefault();
    const target = event.target.closest('.card');
    if (!target || !dragId || target.dataset.id === dragId) return;
    const from = timers.findIndex(timer => timer.id === dragId);
    const to = timers.findIndex(timer => timer.id === target.dataset.id);
    if (from < 0 || to < 0) return;
    const [moved] = timers.splice(from, 1);
    timers.splice(to, 0, moved);
    timers.forEach((timer, index) => { timer.order = index; });
    try { await Promise.all(timers.map(persist)); }
    catch { toast('Could not save timer order.'); }
    dragId = null;
    render();
  });

  async function init() {
    try {
      if (!('indexedDB' in window)) throw new Error('IndexedDB unavailable');
      db = await openDB();
      timers = (await load()).map(normalizeTimer).filter(Boolean).sort((a, b) => a.order - b.order);
      render();
      updateScreenWakeLock();
      setInterval(() => {
        let changed = false;
        const completed = [];
        for (const timer of timers) {
          if (timer.running && elapsed(timer) >= timer.duration) {
            timer.elapsed = timer.duration;
            timer.running = false;
            timer.startedAt = null;
            persist(timer).catch(() => {});
            completed.push(timer);
            changed = true;
          }
        }
        if (changed || timers.some(timer => timer.running)) render();
        completed.forEach(notifyCompletion);
      }, 250);
    } catch {
      list.innerHTML = '<div class="empty"><strong>Browser storage is unavailable.</strong>Open this page in a browser that supports IndexedDB and allows local site data.</div>';
    }
  }

  init();
})();
