(() => {
  'use strict';

  let scheduleData = [];
  let trackerData = {};
  let dirHandle = null;
  let currentDateStr = getLocalDateString(new Date());

  const DB_NAME = 'EliteTrackerDB';
  const STORE_NAME = 'handles';
  const ALLOWED_TABS = new Set(['tracker', 'history', 'manage', 'deploy']);

  const DEFAULT_SCHEDULE = [
    {
      id: 'task-1',
      startTime: '06:00',
      endTime: '07:00',
      time: '6:00 AM - 7:00 AM',
      activity: 'Morning Workout & Physical Training',
      desc: 'Cardio exercise and weight lifting routine',
      category: 'Health',
      isProductive: true,
      subtasks: [
        { id: 'sub-1-1', startTime: '06:00', endTime: '06:30', title: 'Cardio & Warm-up' },
        { id: 'sub-1-2', startTime: '06:30', endTime: '07:00', title: 'Strength Training Routine' },
      ],
    },
    {
      id: 'task-2',
      startTime: '07:30',
      endTime: '08:30',
      time: '7:30 AM - 8:30 AM',
      activity: 'German Language Learning',
      desc: 'Duolingo & vocabulary practice for A2 proficiency',
      category: 'Lang',
      isProductive: true,
      subtasks: [],
    },
    {
      id: 'task-3',
      startTime: '09:00',
      endTime: '12:00',
      time: '9:00 AM - 12:00 PM',
      activity: 'DevOps & Cloud Engineering Focus',
      desc: 'Kubernetes, Terraform, & CI/CD pipeline development',
      category: 'CI',
      isProductive: true,
      subtasks: [],
    },
    {
      id: 'task-4',
      startTime: '13:00',
      endTime: '15:30',
      time: '1:00 PM - 3:30 PM',
      activity: 'Stock Market & Equity Options Analysis',
      desc: 'Review market trends, technicals, and investments',
      category: 'Finance',
      isProductive: true,
      subtasks: [],
    },
    {
      id: 'task-5',
      startTime: '16:00',
      endTime: '18:00',
      time: '4:00 PM - 6:00 PM',
      activity: 'Technical Content & System Architecture',
      desc: 'Video editing, documentation, and cloud architecture study',
      category: 'CI',
      isProductive: true,
      subtasks: [],
    },
  ];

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

  function safeId(value, prefix) {
    const raw = typeof value === 'string' ? value.trim() : '';
    if (/^[a-zA-Z0-9_-]{1,64}$/.test(raw)) return raw;
    return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  }

  function safeTime24(value) {
    if (typeof value !== 'string') return '';
    const trimmed = value.trim();
    return /^\d{2}:\d{2}$/.test(trimmed) ? trimmed : '';
  }

  function normalizeScheduleData(raw) {
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((item) => item && typeof item === 'object')
      .map((item) => ({
        id: safeId(item.id, 'task'),
        startTime: safeTime24(item.startTime),
        endTime: safeTime24(item.endTime),
        time: safeText(item.time).slice(0, 60),
        activity: safeText(item.activity).trim().slice(0, 300) || 'Untitled Task',
        desc: safeText(item.desc).slice(0, 1000),
        category: safeText(item.category).trim().slice(0, 60) || 'General',
        isProductive: item.isProductive === true,
        subtasks: Array.isArray(item.subtasks)
          ? item.subtasks
              .filter((sub) => sub && typeof sub === 'object')
              .map((sub) => ({
                id: safeId(sub.id, 'sub'),
                startTime: safeTime24(sub.startTime),
                endTime: safeTime24(sub.endTime),
                title: safeText(sub.title).trim().slice(0, 300) || 'Untitled Subtask',
              }))
          : [],
      }));
  }

  function normalizeNotesMap(rawMap) {
    const clean = {};
    if (!rawMap || typeof rawMap !== 'object' || Array.isArray(rawMap)) return clean;
    for (const [k, v] of Object.entries(rawMap)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      if (typeof k === 'string' && typeof v === 'string' && v.trim()) {
        clean[k] = v.slice(0, 5000);
      }
    }
    return clean;
  }

  function normalizeTrackerData(raw) {
    const clean = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return clean;
    for (const [dateStr, rec] of Object.entries(raw)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) continue;
      if (!rec || typeof rec !== 'object' || Array.isArray(rec)) continue;
      const checkedTasks = Array.isArray(rec.checkedTasks)
        ? rec.checkedTasks.filter((id) => typeof id === 'string' && id.length <= 64)
        : [];
      const notes = rec.notes && typeof rec.notes === 'object' ? rec.notes : {};
      clean[dateStr] = {
        checkedTasks,
        notes: {
          taskNotes: normalizeNotesMap(notes.taskNotes),
          subtaskNotes: normalizeNotesMap(notes.subtaskNotes),
        },
      };
    }
    return clean;
  }

  function getLocalDateString(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  function formatTime12h(time24) {
    if (!time24) return '';
    const parts = time24.split(':');
    if (parts.length < 2) return time24;
    let h = parseInt(parts[0], 10);
    const m = parts[1];
    const modifier = h >= 12 ? 'PM' : 'AM';
    h = h % 12;
    h = h ? h : 12;
    return `${h}:${m} ${modifier}`;
  }

  function formatTimeRange(startTime, endTime) {
    if (startTime && endTime) {
      return `${formatTime12h(startTime)} - ${formatTime12h(endTime)}`;
    }
    return '';
  }

  function getFormattedTimeRange(task) {
    if (task.startTime && task.endTime) {
      return formatTimeRange(task.startTime, task.endTime);
    }
    return task.time || '';
  }

  function calculateTaskDurationHours(task) {
    if (task.startTime && task.endTime) {
      const [startH, startM] = task.startTime.split(':').map(Number);
      const [endH, endM] = task.endTime.split(':').map(Number);

      const startMinutes = startH * 60 + startM;
      const endMinutes = endH * 60 + endM;

      let diff = endMinutes - startMinutes;
      if (diff < 0) diff += 24 * 60;
      return diff / 60;
    }
    return 0;
  }

  function calculateProductiveMetrics(checkedSet) {
    let totalTarget = 0;
    let completedHours = 0;

    scheduleData.forEach((task) => {
      if (task.isProductive === true) {
        const hours = calculateTaskDurationHours(task);
        totalTarget += hours;
        if (checkedSet.has(String(task.id)) || checkedSet.has(task.id)) {
          completedHours += hours;
        }
      }
    });

    const roundTarget = Math.round(totalTarget * 100) / 100;
    const roundCompleted = Math.round(completedHours * 100) / 100;
    const percentage = roundTarget > 0 ? Math.min(100, Math.round((roundCompleted / roundTarget) * 100)) : 0;

    return { totalTarget: roundTarget, completedHours: roundCompleted, percentage };
  }

  function openDB() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = (e) => {
        e.target.result.createObjectStore(STORE_NAME);
      };
      request.onsuccess = (e) => resolve(e.target.result);
      request.onerror = (e) => reject(e.target.error);
    });
  }

  async function saveHandleToDB(handle) {
    try {
      const db = await openDB();
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(handle, 'dirHandle');
      await new Promise((resolve, reject) => {
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error || new Error('Saving folder access was aborted.'));
      });
      db.close();
    } catch (err) {
      console.error('Error saving handle to IndexedDB:', err);
      throw err;
    }
  }

  async function getHandleFromDB() {
    try {
      const db = await openDB();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get('dirHandle');
        req.onsuccess = () => {
          db.close();
          resolve(req.result);
        };
        req.onerror = () => {
          db.close();
          reject(req.error);
        };
      });
    } catch {
      return null;
    }
  }

  async function connectFolder() {
    try {
      if (!dirHandle) {
        dirHandle = await window.showDirectoryPicker();
        await saveHandleToDB(dirHandle);
      }
      let permission = await dirHandle.queryPermission({ mode: 'readwrite' });
      if (permission !== 'granted') {
        permission = await dirHandle.requestPermission({ mode: 'readwrite' });
      }
      if (permission !== 'granted') {
        throw new Error('Permission denied.');
      }

      await loadDataFromFolder();
      setConnectedUI();
      showNotification('Successfully connected to local folder!', 'success');
    } catch (err) {
      if (err.name !== 'AbortError') {
        showNotification('Failed to access folder: ' + err.message, 'error');
      }
    }
  }

  function setConnectedUI() {
    const btn = document.getElementById('connectBtn');
    btn.className = 'px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-semibold flex items-center shadow transition';
    btn.innerHTML = '<i class="fa-solid fa-folder-check mr-1.5"></i> Folder Connected';
    document.getElementById('folderStatusText').className = 'text-xs text-emerald-400';
    document.getElementById('folderStatusText').textContent = 'Connected to local files';
  }

  function setNeedsPermissionUI() {
    const btn = document.getElementById('connectBtn');
    btn.className = 'px-3 py-1.5 bg-amber-600 hover:bg-amber-500 text-white rounded-lg text-xs font-semibold flex items-center shadow transition';
    btn.innerHTML = '<i class="fa-solid fa-lock-open mr-1.5"></i> Restore Folder Access';
    document.getElementById('folderStatusText').className = 'text-xs text-amber-400';
    document.getElementById('folderStatusText').textContent = 'Click "Restore Folder Access" to resume';
  }

  async function loadDataFromFolder() {
    if (!dirHandle) return;

    try {
      try {
        const taskFileHandle = await dirHandle.getFileHandle('tasks-input.json', { create: false });
        const taskFile = await taskFileHandle.getFile();
        const taskText = await taskFile.text();
        scheduleData = normalizeScheduleData(JSON.parse(taskText));
      } catch {
        scheduleData = DEFAULT_SCHEDULE;
        await saveScheduleToFile();
      }

      try {
        const trackerFileHandle = await dirHandle.getFileHandle('tasks-tracker.json', { create: false });
        const trackerFile = await trackerFileHandle.getFile();
        const trackerText = await trackerFile.text();
        trackerData = normalizeTrackerData(JSON.parse(trackerText));
      } catch {
        trackerData = {};
        await saveTrackerToFile();
      }

      renderApp();
    } catch (err) {
      showNotification('Error reading JSON files: ' + err.message, 'error');
    }
  }

  async function saveScheduleToFile() {
    if (!dirHandle) return;
    try {
      const scheduleFileHandle = await dirHandle.getFileHandle('tasks-input.json', { create: true });
      const writable = await scheduleFileHandle.createWritable();
      await writable.write(JSON.stringify(scheduleData, null, 2));
      await writable.close();
    } catch (err) {
      showNotification('Error saving tasks-input.json: ' + err.message, 'error');
    }
  }

  async function saveTrackerToFile() {
    if (!dirHandle) return;
    try {
      const trackerFileHandle = await dirHandle.getFileHandle('tasks-tracker.json', { create: true });
      const writable = await trackerFileHandle.createWritable();
      await writable.write(JSON.stringify(trackerData, null, 2));
      await writable.close();
    } catch (err) {
      showNotification('Error saving tasks-tracker.json: ' + err.message, 'error');
    }
  }

  function ensureTrackerDateStructure(dateStr) {
    if (!trackerData[dateStr]) {
      trackerData[dateStr] = { checkedTasks: [], notes: { taskNotes: {}, subtaskNotes: {} } };
    }
    if (!Array.isArray(trackerData[dateStr].checkedTasks)) {
      trackerData[dateStr].checkedTasks = [];
    }
    if (!trackerData[dateStr].notes || typeof trackerData[dateStr].notes !== 'object') {
      trackerData[dateStr].notes = { taskNotes: {}, subtaskNotes: {} };
    }
    if (!trackerData[dateStr].notes.taskNotes || typeof trackerData[dateStr].notes.taskNotes !== 'object') {
      trackerData[dateStr].notes.taskNotes = {};
    }
    if (!trackerData[dateStr].notes.subtaskNotes || typeof trackerData[dateStr].notes.subtaskNotes !== 'object') {
      trackerData[dateStr].notes.subtaskNotes = {};
    }
  }

  function switchTab(tab) {
    if (!ALLOWED_TABS.has(tab)) return;

    ALLOWED_TABS.forEach((t) => {
      const cap = t.charAt(0).toUpperCase() + t.slice(1);
      document.getElementById(`view${cap}`)?.classList.add('hidden');
      const btn = document.getElementById(`tab${cap}`);
      if (btn) {
        btn.classList.remove('bg-indigo-600', 'text-white', 'shadow');
        btn.classList.add('text-slate-400');
      }
      const mobBtn = document.getElementById(`mobTab${cap}`);
      if (mobBtn) {
        mobBtn.classList.remove('text-indigo-400');
        mobBtn.classList.add('text-slate-400');
      }
    });

    const activeCap = tab.charAt(0).toUpperCase() + tab.slice(1);
    document.getElementById(`view${activeCap}`)?.classList.remove('hidden');
    const activeBtn = document.getElementById(`tab${activeCap}`);
    if (activeBtn) {
      activeBtn.classList.add('bg-indigo-600', 'text-white', 'shadow');
      activeBtn.classList.remove('text-slate-400');
    }
    const activeMobBtn = document.getElementById(`mobTab${activeCap}`);
    if (activeMobBtn) {
      activeMobBtn.classList.add('text-indigo-400');
      activeMobBtn.classList.remove('text-slate-400');
    }

    if (tab === 'history') {
      renderHistoryView();
    } else if (tab === 'manage') {
      renderManageView();
    }
  }

  function goToToday() {
    currentDateStr = getLocalDateString(new Date());
    document.getElementById('trackerDate').value = currentDateStr;
    switchTab('tracker');
    renderApp();
  }

  async function toggleTask(taskId) {
    if (!dirHandle) {
      alert('Please connect your local data folder first.');
      return;
    }

    ensureTrackerDateStructure(currentDateStr);
    const record = trackerData[currentDateStr];
    const index = record.checkedTasks.indexOf(taskId);
    if (index > -1) {
      record.checkedTasks.splice(index, 1);
    } else {
      record.checkedTasks.push(taskId);
    }

    await saveTrackerToFile();
    renderApp();
  }

  async function resetToday() {
    if (!dirHandle) return;
    if (confirm('Are you sure you want to reset all checkboxes for this date?')) {
      ensureTrackerDateStructure(currentDateStr);
      trackerData[currentDateStr].checkedTasks = [];
      await saveTrackerToFile();
      renderApp();
      showNotification('Day progress reset successfully.', 'info');
    }
  }

  function renderApp() {
    const dateObj = new Date(currentDateStr + 'T00:00:00');
    const options = { weekday: 'long', year: 'numeric', month: 'short', day: 'numeric' };
    document.getElementById('currentDisplayDate').textContent = dateObj.toLocaleDateString('en-US', options);

    const dayOfWeek = dateObj.getDay();
    const isSunday = dayOfWeek === 0;

    const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    document.getElementById('dayNameBadge').textContent = dayNames[dayOfWeek];

    const holidayNotice = document.getElementById('holidayNotice');
    const sundayBanner = document.getElementById('sundayBanner');

    if (isSunday) {
      holidayNotice.classList.remove('hidden');
      sundayBanner.classList.remove('hidden');
    } else {
      holidayNotice.classList.add('hidden');
      sundayBanner.classList.add('hidden');
    }

    ensureTrackerDateStructure(currentDateStr);
    const record = trackerData[currentDateStr];
    const checkedSet = new Set(record.checkedTasks);
    const dateNotes = record.notes || { taskNotes: {}, subtaskNotes: {} };

    const prodMetrics = calculateProductiveMetrics(checkedSet);
    document.getElementById('prodTargetPercent').textContent = `${prodMetrics.percentage}%`;
    document.getElementById('prodProgressBar').style.width = `${prodMetrics.percentage}%`;
    document.getElementById('productiveHoursText').textContent = `${prodMetrics.completedHours} / ${prodMetrics.totalTarget} Hours`;

    if (scheduleData.length === 0) {
      document.getElementById('scheduleList').innerHTML = `
        <div class="p-8 text-center text-slate-400">
          Please click <strong class="text-indigo-400">"Connect Data Folder"</strong> above to load your files.
        </div>
      `;
      return;
    }

    let html = '';
    scheduleData.forEach((item) => {
      const isChecked = checkedSet.has(item.id);
      const isProd = item.isProductive === true;
      const displayTime = getFormattedTimeRange(item);
      const taskNote = (dateNotes.taskNotes && dateNotes.taskNotes[item.id]) || '';
      const safeItemId = escapeHtml(item.id);
      const safeActivity = escapeHtml(item.activity);

      let subtasksHtml = '';
      if (item.subtasks && item.subtasks.length > 0) {
        subtasksHtml += '<div class="mt-3 pl-4 border-l-2 border-slate-700 space-y-2">';
        item.subtasks.forEach((sub) => {
          const isSubChecked = checkedSet.has(sub.id);
          const subTimeRange = formatTimeRange(sub.startTime, sub.endTime);
          const subNote = (dateNotes.subtaskNotes && dateNotes.subtaskNotes[sub.id]) || '';
          const safeSubId = escapeHtml(sub.id);
          const safeSubTitle = escapeHtml(sub.title);

          subtasksHtml += `
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2 rounded-lg bg-slate-900/50 hover:bg-slate-900/80 transition">
              <div class="flex items-center space-x-3">
                <input type="checkbox" id="${safeSubId}" ${isSubChecked ? 'checked' : ''} data-action="toggle-task" data-task-id="${safeSubId}"
                  class="w-4 h-4 rounded border-slate-700 text-indigo-500 focus:ring-indigo-400 bg-slate-950 cursor-pointer">
                <div>
                  <span class="font-mono text-[11px] font-semibold text-indigo-300 mr-2">${escapeHtml(subTimeRange)}</span>
                  <span class="text-xs font-medium text-slate-200 ${isSubChecked ? 'line-through text-slate-400' : ''}">${safeSubTitle}</span>
                </div>
              </div>
              <div class="flex items-center space-x-2 pl-7 sm:pl-0">
                <button type="button" data-action="open-note" data-note-type="subtask" data-target-id="${safeSubId}" data-item-title="${safeSubTitle}"
                  class="text-xs ${subNote ? 'text-amber-400 font-semibold' : 'text-slate-400 hover:text-indigo-300'} transition flex items-center">
                  <i class="fa-solid fa-sticky-note mr-1 text-[11px]"></i>
                  ${subNote ? 'Edit Note' : '+ Note'}
                </button>
              </div>
            </div>
            ${subNote ? `
              <div class="ml-7 bg-amber-500/10 border border-amber-500/30 rounded-lg p-2 text-xs text-amber-200 flex items-start justify-between">
                <div class="flex items-start space-x-2">
                  <i class="fa-solid fa-note-sticky text-amber-400 mt-0.5"></i>
                  <span>${escapeHtml(subNote)}</span>
                </div>
                <button type="button" data-action="open-note" data-note-type="subtask" data-target-id="${safeSubId}" data-item-title="${safeSubTitle}" class="text-amber-400 hover:text-amber-300 text-[10px] ml-2">Edit</button>
              </div>
            ` : ''}
          `;
        });
        subtasksHtml += '</div>';
      }

      html += `
        <div class="p-4 sm:px-6 sm:py-5 space-y-3 hover:bg-slate-700/20 transition-all ${isChecked ? 'bg-slate-900/30' : ''}">
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div class="flex items-start sm:items-center space-x-4">
              <input type="checkbox" id="${safeItemId}" ${isChecked ? 'checked' : ''} data-action="toggle-task" data-task-id="${safeItemId}"
                class="w-5 h-5 mt-0.5 sm:mt-0 rounded border-slate-700 text-indigo-600 focus:ring-indigo-500 bg-slate-900 cursor-pointer">
              <div>
                <div class="flex items-center space-x-2 flex-wrap gap-y-1">
                  <span class="font-mono text-xs font-semibold px-2.5 py-1 bg-slate-900 border border-slate-700 text-indigo-300 rounded-lg">${escapeHtml(displayTime)}</span>
                  <h4 class="font-semibold text-slate-100 text-base ${isChecked ? 'line-through text-slate-400' : ''}">${safeActivity}</h4>
                  ${!isProd ? '<span class="px-2 py-0.5 bg-slate-700/50 text-slate-400 border border-slate-600 text-[10px] font-medium rounded-full"><i class="fa-solid fa-mug-hot mr-1"></i>Non-Productive</span>' : ''}
                </div>
                <p class="text-xs text-slate-400 mt-1">${escapeHtml(item.desc)}</p>
              </div>
            </div>
            <div class="flex items-center space-x-3">
              <button type="button" data-action="open-note" data-note-type="task" data-target-id="${safeItemId}" data-item-title="${safeActivity}"
                class="px-2.5 py-1 rounded-lg text-xs font-medium border ${taskNote ? 'bg-amber-500/20 border-amber-500/40 text-amber-300' : 'bg-slate-900 border-slate-700 text-slate-300 hover:text-indigo-300'} transition flex items-center">
                <i class="fa-solid fa-note-sticky mr-1.5 text-xs text-amber-400"></i>
                ${taskNote ? 'Edit Task Note' : '+ Task Note'}
              </button>
              <span class="inline-block px-3 py-1 rounded-full text-xs font-medium bg-slate-900 border border-slate-700 text-slate-300">
                ${escapeHtml(item.category)}
              </span>
            </div>
          </div>

          ${taskNote ? `
            <div class="ml-9 bg-indigo-500/10 border border-indigo-500/30 rounded-xl p-3 text-xs text-indigo-200 flex items-start justify-between">
              <div class="flex items-start space-x-2">
                <i class="fa-solid fa-quote-left text-indigo-400 mt-0.5"></i>
                <div>
                  <strong class="font-semibold block text-indigo-300 mb-0.5">Task Note:</strong>
                  <span>${escapeHtml(taskNote)}</span>
                </div>
              </div>
              <button type="button" data-action="open-note" data-note-type="task" data-target-id="${safeItemId}" data-item-title="${safeActivity}" class="text-indigo-400 hover:text-indigo-300 text-xs ml-3 font-semibold">Edit</button>
            </div>
          ` : ''}

          ${subtasksHtml}
        </div>
      `;
    });

    document.getElementById('scheduleList').innerHTML = html;

    const total = scheduleData.length;
    const completed = record.checkedTasks.filter((id) => scheduleData.some((t) => t.id === id)).length;
    const missed = total - completed;
    const percent = total > 0 ? Math.round((completed / total) * 100) : 0;

    document.getElementById('completedCount').textContent = String(completed);
    document.getElementById('totalCount').textContent = String(total);
    document.getElementById('missedCount').textContent = String(missed);
    document.getElementById('completionPercent').textContent = `${percent}%`;
    document.getElementById('progressBar').style.width = `${percent}%`;
  }

  function renderHistoryView() {
    const dates = Object.keys(trackerData).sort().reverse();
    let containerHtml = '';

    if (dates.length === 0) {
      containerHtml = '<div class="text-center py-8 text-slate-400 text-sm">No historical tracking data recorded yet.</div>';
    } else {
      dates.forEach((dateStr) => {
        const rec = trackerData[dateStr];
        const compCount = (rec.checkedTasks || []).filter((id) => scheduleData.some((t) => t.id === id)).length;
        const missCount = Math.max(0, scheduleData.length - compCount);
        const pct = scheduleData.length > 0 ? Math.round((compCount / scheduleData.length) * 100) : 0;
        const checkedSet = new Set(rec.checkedTasks || []);
        const uncompletedItems = scheduleData.filter((i) => !checkedSet.has(i.id));
        const safeDateStr = escapeHtml(dateStr);

        containerHtml += `
          <div class="bg-slate-900/60 border border-slate-700 rounded-xl p-4 sm:p-5 space-y-3">
            <div class="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 border-b border-slate-800 pb-3">
              <div>
                <h4 class="font-bold text-white text-base">${safeDateStr}</h4>
                <p class="text-xs text-slate-400">Completion: <strong class="text-indigo-400">${pct}%</strong> (${compCount}/${scheduleData.length} tasks)</p>
              </div>
              <button type="button" data-action="switch-date" data-date="${safeDateStr}" class="px-3 py-1.5 bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-300 border border-indigo-500/30 rounded-lg text-xs font-semibold transition">
                <i class="fa-solid fa-eye mr-1"></i> View Date
              </button>
            </div>
            <div>
              <span class="text-xs font-semibold text-slate-400 uppercase tracking-wider block mb-2">Uncompleted Tasks (${missCount}):</span>
              ${uncompletedItems.length === 0 ? '<span class="text-xs text-emerald-400 font-medium">✨ All tasks completed successfully!</span>' : `
                <div class="flex flex-wrap gap-1.5">
                  ${uncompletedItems.map((item) => `
                    <span class="px-2.5 py-1 bg-rose-500/10 text-rose-300 border border-rose-500/30 text-xs rounded-lg">
                      <i class="fa-solid fa-xmark mr-1"></i>${escapeHtml(getFormattedTimeRange(item))} - ${escapeHtml(item.activity)}
                    </span>
                  `).join('')}
                </div>
              `}
            </div>
          </div>
        `;
      });
    }

    document.getElementById('historyListContainer').innerHTML = containerHtml;
  }

  function renderManageView() {
    const tbody = document.getElementById('manageTaskTableBody');
    if (scheduleData.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="6" class="py-8 text-center text-slate-400">
            No tasks available. Click <strong class="text-indigo-400">"Add New Task"</strong> to create one.
          </td>
        </tr>
      `;
      return;
    }

    let html = '';
    scheduleData.forEach((task, index) => {
      const isProd = task.isProductive === true;
      const displayTime = getFormattedTimeRange(task);
      const subtasks = task.subtasks || [];
      const safeTaskId = escapeHtml(task.id);

      html += `
        <tr class="hover:bg-slate-700/20 transition">
          <td class="py-3 px-4 font-mono text-xs text-slate-400 align-top">
            <div class="flex items-center space-x-1 mt-1">
              <button type="button" data-action="move-task" data-index="${index}" data-direction="-1" ${index === 0 ? 'disabled class="opacity-30 cursor-not-allowed text-slate-500"' : 'class="text-indigo-400 hover:text-indigo-300"'} title="Move Up">
                <i class="fa-solid fa-arrow-up text-xs"></i>
              </button>
              <button type="button" data-action="move-task" data-index="${index}" data-direction="1" ${index === scheduleData.length - 1 ? 'disabled class="opacity-30 cursor-not-allowed text-slate-500"' : 'class="text-indigo-400 hover:text-indigo-300"'} title="Move Down">
                <i class="fa-solid fa-arrow-down text-xs"></i>
              </button>
              <span class="ml-1">${index + 1}</span>
            </div>
          </td>
          <td class="py-3 px-4 font-mono text-xs text-indigo-300 align-top">
            <div class="mt-1">${escapeHtml(displayTime)}</div>
          </td>
          <td class="py-3 px-4 align-top space-y-2">
            <div class="font-medium text-slate-200">${escapeHtml(task.activity)}</div>
            <div class="text-xs text-slate-400">${escapeHtml(task.desc || '')}</div>

            <div class="pt-2 border-t border-slate-700/50 space-y-1.5">
              <div class="flex items-center justify-between">
                <span class="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Subtasks (${subtasks.length})</span>
                <button type="button" data-action="add-subtask" data-task-id="${safeTaskId}" class="text-indigo-400 hover:text-indigo-300 text-xs font-medium flex items-center">
                  <i class="fa-solid fa-plus text-[10px] mr-1"></i> Add Subtask
                </button>
              </div>
              ${subtasks.length === 0 ? '<div class="text-[11px] text-slate-500 italic">No subtasks configured</div>' : `
                <div class="space-y-1">
                  ${subtasks.map((sub) => {
                    const safeSubId = escapeHtml(sub.id);
                    return `
                      <div class="flex items-center justify-between bg-slate-900/60 p-1.5 rounded-lg border border-slate-700/60 text-xs">
                        <div class="flex items-center space-x-2">
                          <span class="font-mono text-[10px] text-indigo-300 bg-slate-950 px-1.5 py-0.5 rounded border border-slate-800">${escapeHtml(formatTimeRange(sub.startTime, sub.endTime))}</span>
                          <span class="text-slate-200">${escapeHtml(sub.title)}</span>
                        </div>
                        <div class="flex items-center space-x-1.5">
                          <button type="button" data-action="edit-subtask" data-task-id="${safeTaskId}" data-sub-id="${safeSubId}" class="text-indigo-400 hover:text-indigo-300 p-1" title="Edit Subtask">
                            <i class="fa-solid fa-pen text-[10px]"></i>
                          </button>
                          <button type="button" data-action="delete-subtask" data-task-id="${safeTaskId}" data-sub-id="${safeSubId}" class="text-rose-400 hover:text-rose-300 p-1" title="Delete Subtask">
                            <i class="fa-solid fa-trash text-[10px]"></i>
                          </button>
                        </div>
                      </div>
                    `;
                  }).join('')}
                </div>
              `}
            </div>
          </td>
          <td class="py-3 px-4 align-top">
            <span class="px-2 py-0.5 rounded-full text-xs font-medium bg-slate-900 border border-slate-700 text-slate-300 inline-block mt-1">
              ${escapeHtml(task.category)}
            </span>
          </td>
          <td class="py-3 px-4 align-top">
            <div class="mt-1">
              ${isProd ? '<span class="px-2 py-0.5 bg-indigo-500/10 text-indigo-400 border border-indigo-500/30 text-[10px] rounded-full">Productive</span>' : '<span class="px-2 py-0.5 bg-slate-700/50 text-slate-400 border border-slate-600 text-[10px] rounded-full">Non-Productive</span>'}
            </div>
          </td>
          <td class="py-3 px-4 text-right space-x-2 align-top">
            <div class="mt-1">
              <button type="button" data-action="edit-task" data-task-id="${safeTaskId}" class="p-1.5 text-indigo-400 hover:text-indigo-300 transition" title="Edit Task">
                <i class="fa-solid fa-pen-to-square"></i>
              </button>
              <button type="button" data-action="delete-task" data-task-id="${safeTaskId}" class="p-1.5 text-rose-400 hover:text-rose-300 transition" title="Delete Task">
                <i class="fa-solid fa-trash-can"></i>
              </button>
            </div>
          </td>
        </tr>
      `;
    });

    tbody.innerHTML = html;
  }

  function openTaskModal(taskId = null) {
    if (!dirHandle) {
      alert('Please connect your local data folder first.');
      return;
    }

    const modal = document.getElementById('taskModal');
    const card = document.getElementById('taskModalCard');
    const title = document.getElementById('taskModalTitle');
    const editId = document.getElementById('editTaskId');

    if (taskId) {
      title.textContent = 'Edit Task';
      const task = scheduleData.find((t) => t.id === taskId);
      if (task) {
        editId.value = task.id;
        document.getElementById('taskStartTime').value = task.startTime || '';
        document.getElementById('taskEndTime').value = task.endTime || '';
        document.getElementById('taskActivity').value = task.activity;
        document.getElementById('taskDesc').value = task.desc || '';
        document.getElementById('taskCategory').value = task.category;
        document.getElementById('taskIsProductive').checked = task.isProductive === true;
      }
    } else {
      title.textContent = 'Add New Task';
      document.getElementById('taskForm').reset();
      document.getElementById('taskIsProductive').checked = true;
      editId.value = '';
    }

    modal.classList.remove('opacity-0', 'pointer-events-none');
    card.classList.remove('scale-95');
    card.classList.add('scale-100');
  }

  function closeTaskModal() {
    const modal = document.getElementById('taskModal');
    const card = document.getElementById('taskModalCard');
    card.classList.remove('scale-100');
    card.classList.add('scale-95');
    modal.classList.add('opacity-0', 'pointer-events-none');
  }

  async function saveTaskForm(e) {
    e.preventDefault();
    const editId = document.getElementById('editTaskId').value;
    const startTime = document.getElementById('taskStartTime').value;
    const endTime = document.getElementById('taskEndTime').value;
    const activity = document.getElementById('taskActivity').value.trim();
    const desc = document.getElementById('taskDesc').value.trim();
    const category = document.getElementById('taskCategory').value.trim();
    const isProductive = document.getElementById('taskIsProductive').checked;
    const timeStr = formatTimeRange(startTime, endTime);

    if (editId) {
      const index = scheduleData.findIndex((t) => t.id === editId);
      if (index > -1) {
        const existingSubtasks = scheduleData[index].subtasks || [];
        scheduleData[index] = {
          id: editId,
          startTime,
          endTime,
          time: timeStr,
          activity,
          desc,
          category,
          isProductive,
          subtasks: existingSubtasks,
        };
      }
    } else {
      const newId = 'task-' + Date.now();
      scheduleData.push({
        id: newId,
        startTime,
        endTime,
        time: timeStr,
        activity,
        desc,
        category,
        isProductive,
        subtasks: [],
      });
    }

    await saveScheduleToFile();
    closeTaskModal();
    renderManageView();
    renderApp();
    showNotification('Tasks saved successfully!', 'success');
  }

  async function deleteTask(taskId) {
    if (!confirm('Are you sure you want to delete this task?')) return;
    scheduleData = scheduleData.filter((t) => t.id !== taskId);
    await saveScheduleToFile();
    renderManageView();
    renderApp();
    showNotification('Task deleted successfully.', 'info');
  }

  async function moveTask(index, direction) {
    const newIndex = index + direction;
    if (newIndex < 0 || newIndex >= scheduleData.length) return;
    const temp = scheduleData[index];
    scheduleData[index] = scheduleData[newIndex];
    scheduleData[newIndex] = temp;
    await saveScheduleToFile();
    renderManageView();
    renderApp();
  }

  function openSubtaskModal(parentId, subtaskId = null) {
    if (!dirHandle) {
      alert('Please connect your local data folder first.');
      return;
    }

    const modal = document.getElementById('subtaskModal');
    const card = document.getElementById('subtaskModalCard');
    const title = document.getElementById('subtaskModalTitle');

    document.getElementById('subtaskParentId').value = parentId;
    document.getElementById('subtaskId').value = subtaskId || '';

    const parentTask = scheduleData.find((t) => t.id === parentId);
    if (!parentTask) return;

    if (subtaskId) {
      title.textContent = 'Edit Subtask';
      const sub = parentTask.subtasks.find((s) => s.id === subtaskId);
      if (sub) {
        document.getElementById('subtaskStartTime').value = sub.startTime || '';
        document.getElementById('subtaskEndTime').value = sub.endTime || '';
        document.getElementById('subtaskTitle').value = sub.title;
      }
    } else {
      title.textContent = 'Add Subtask';
      document.getElementById('subtaskForm').reset();
      document.getElementById('subtaskParentId').value = parentId;
    }

    modal.classList.remove('opacity-0', 'pointer-events-none');
    card.classList.remove('scale-95');
    card.classList.add('scale-100');
  }

  function closeSubtaskModal() {
    const modal = document.getElementById('subtaskModal');
    const card = document.getElementById('subtaskModalCard');
    card.classList.remove('scale-100');
    card.classList.add('scale-95');
    modal.classList.add('opacity-0', 'pointer-events-none');
  }

  async function saveSubtaskForm(e) {
    e.preventDefault();
    const parentId = document.getElementById('subtaskParentId').value;
    const subtaskId = document.getElementById('subtaskId').value;
    const startTime = document.getElementById('subtaskStartTime').value;
    const endTime = document.getElementById('subtaskEndTime').value;
    const title = document.getElementById('subtaskTitle').value.trim();

    const parentTask = scheduleData.find((t) => t.id === parentId);
    if (!parentTask) return;
    if (!parentTask.subtasks) parentTask.subtasks = [];

    if (subtaskId) {
      const subIndex = parentTask.subtasks.findIndex((s) => s.id === subtaskId);
      if (subIndex > -1) {
        parentTask.subtasks[subIndex] = { id: subtaskId, startTime, endTime, title };
      }
    } else {
      const newSubId = 'sub-' + Date.now();
      parentTask.subtasks.push({ id: newSubId, startTime, endTime, title });
    }

    await saveScheduleToFile();
    closeSubtaskModal();
    renderManageView();
    renderApp();
    showNotification('Subtask saved successfully!', 'success');
  }

  async function deleteSubtask(parentId, subtaskId) {
    if (!confirm('Are you sure you want to delete this subtask?')) return;
    const parentTask = scheduleData.find((t) => t.id === parentId);
    if (parentTask && parentTask.subtasks) {
      parentTask.subtasks = parentTask.subtasks.filter((s) => s.id !== subtaskId);
      await saveScheduleToFile();
      renderManageView();
      renderApp();
      showNotification('Subtask deleted successfully.', 'info');
    }
  }

  function openNoteModal(type, targetId, itemTitle) {
    if (!dirHandle) {
      alert('Please connect your local data folder first.');
      return;
    }

    ensureTrackerDateStructure(currentDateStr);
    const modal = document.getElementById('noteModal');
    const card = document.getElementById('noteModalCard');
    const deleteBtn = document.getElementById('deleteNoteBtn');

    document.getElementById('noteTargetType').value = type;
    document.getElementById('noteTargetId').value = targetId;
    document.getElementById('noteModalTitle').textContent = type === 'task' ? 'Task Note' : 'Subtask Note';
    document.getElementById('noteModalSubtitle').textContent = `${itemTitle} (${currentDateStr})`;

    const notesObj = trackerData[currentDateStr].notes;
    const existingNote = type === 'task' ? (notesObj.taskNotes[targetId] || '') : (notesObj.subtaskNotes[targetId] || '');

    document.getElementById('noteText').value = existingNote;
    deleteBtn.classList.toggle('hidden', !existingNote);

    modal.classList.remove('opacity-0', 'pointer-events-none');
    card.classList.remove('scale-95');
    card.classList.add('scale-100');
  }

  function closeNoteModal() {
    const modal = document.getElementById('noteModal');
    const card = document.getElementById('noteModalCard');
    card.classList.remove('scale-100');
    card.classList.add('scale-95');
    modal.classList.add('opacity-0', 'pointer-events-none');
  }

  async function saveNoteForm(e) {
    e.preventDefault();
    const type = document.getElementById('noteTargetType').value;
    const targetId = document.getElementById('noteTargetId').value;
    const text = document.getElementById('noteText').value.trim();

    ensureTrackerDateStructure(currentDateStr);
    const notesObj = trackerData[currentDateStr].notes;

    if (type === 'task') {
      notesObj.taskNotes[targetId] = text;
    } else {
      notesObj.subtaskNotes[targetId] = text;
    }

    await saveTrackerToFile();
    closeNoteModal();
    renderApp();
    showNotification('Note saved to tasks-tracker.json!', 'success');
  }

  async function deleteNote() {
    const type = document.getElementById('noteTargetType').value;
    const targetId = document.getElementById('noteTargetId').value;
    if (!confirm('Are you sure you want to delete this note?')) return;

    ensureTrackerDateStructure(currentDateStr);
    const notesObj = trackerData[currentDateStr].notes;

    if (type === 'task') {
      delete notesObj.taskNotes[targetId];
    } else {
      delete notesObj.subtaskNotes[targetId];
    }

    await saveTrackerToFile();
    closeNoteModal();
    renderApp();
    showNotification('Note deleted.', 'info');
  }

  function openHelpModal() {
    const modal = document.getElementById('helpModal');
    const card = document.getElementById('helpModalCard');
    modal.classList.remove('opacity-0', 'pointer-events-none');
    card.classList.remove('scale-95');
    card.classList.add('scale-100');
  }

  function closeHelpModal() {
    const modal = document.getElementById('helpModal');
    const card = document.getElementById('helpModalCard');
    card.classList.remove('scale-100');
    card.classList.add('scale-95');
    modal.classList.add('opacity-0', 'pointer-events-none');
  }

  function switchToDate(dateStr) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return;
    currentDateStr = dateStr;
    document.getElementById('trackerDate').value = dateStr;
    switchTab('tracker');
    renderApp();
  }

  function showNotification(message, type = 'success') {
    const notif = document.getElementById('notification');
    const text = document.getElementById('notificationText');
    text.textContent = message;

    notif.className = 'p-4 rounded-xl text-sm font-medium shadow-lg transition-all duration-300 flex items-center justify-between ';
    if (type === 'success') {
      notif.classList.add('bg-emerald-500/20', 'border', 'border-emerald-500/40', 'text-emerald-300');
    } else if (type === 'info') {
      notif.classList.add('bg-indigo-500/20', 'border', 'border-indigo-500/40', 'text-indigo-300');
    } else {
      notif.classList.add('bg-rose-500/20', 'border', 'border-rose-500/40', 'text-rose-300');
    }

    notif.classList.remove('hidden');
    setTimeout(() => {
      notif.classList.add('hidden');
    }, 4000);
  }

  function hideNotification() {
    document.getElementById('notification').classList.add('hidden');
  }

  function bindEvents() {
    document.getElementById('connectBtn')?.addEventListener('click', connectFolder);
    document.getElementById('openHelpBtn')?.addEventListener('click', openHelpModal);
    document.getElementById('closeNotificationBtn')?.addEventListener('click', hideNotification);
    document.getElementById('resetTodayBtn')?.addEventListener('click', resetToday);
    document.getElementById('addNewTaskBtn')?.addEventListener('click', () => openTaskModal());

    document.getElementById('tabTracker')?.addEventListener('click', goToToday);
    document.getElementById('mobTabTracker')?.addEventListener('click', goToToday);
    document.getElementById('tabHistory')?.addEventListener('click', () => switchTab('history'));
    document.getElementById('mobTabHistory')?.addEventListener('click', () => switchTab('history'));
    document.getElementById('tabManage')?.addEventListener('click', () => switchTab('manage'));
    document.getElementById('mobTabManage')?.addEventListener('click', () => switchTab('manage'));
    document.getElementById('tabDeploy')?.addEventListener('click', () => switchTab('deploy'));
    document.getElementById('mobTabDeploy')?.addEventListener('click', () => switchTab('deploy'));

    document.querySelectorAll('[data-close-modal="help"]').forEach((btn) => {
      btn.addEventListener('click', closeHelpModal);
    });
    document.querySelectorAll('[data-close-modal="task"]').forEach((btn) => {
      btn.addEventListener('click', closeTaskModal);
    });
    document.querySelectorAll('[data-close-modal="subtask"]').forEach((btn) => {
      btn.addEventListener('click', closeSubtaskModal);
    });
    document.querySelectorAll('[data-close-modal="note"]').forEach((btn) => {
      btn.addEventListener('click', closeNoteModal);
    });

    document.getElementById('taskForm')?.addEventListener('submit', saveTaskForm);
    document.getElementById('subtaskForm')?.addEventListener('submit', saveSubtaskForm);
    document.getElementById('noteForm')?.addEventListener('submit', saveNoteForm);
    document.getElementById('deleteNoteBtn')?.addEventListener('click', deleteNote);

    document.getElementById('helpModal')?.addEventListener('click', (e) => {
      if (e.target.id === 'helpModal') closeHelpModal();
    });
    document.getElementById('taskModal')?.addEventListener('click', (e) => {
      if (e.target.id === 'taskModal') closeTaskModal();
    });
    document.getElementById('subtaskModal')?.addEventListener('click', (e) => {
      if (e.target.id === 'subtaskModal') closeSubtaskModal();
    });
    document.getElementById('noteModal')?.addEventListener('click', (e) => {
      if (e.target.id === 'noteModal') closeNoteModal();
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closeHelpModal();
        closeTaskModal();
        closeSubtaskModal();
        closeNoteModal();
      }
    });

    document.getElementById('scheduleList')?.addEventListener('click', (e) => {
      const target = e.target.closest('[data-action]');
      if (!target) return;
      const { action, taskId, noteType, targetId, itemTitle } = target.dataset;
      if (action === 'toggle-task') {
        toggleTask(taskId);
      } else if (action === 'open-note') {
        openNoteModal(noteType, targetId, itemTitle || '');
      }
    });

    document.getElementById('historyListContainer')?.addEventListener('click', (e) => {
      const target = e.target.closest('[data-action="switch-date"]');
      if (!target) return;
      switchToDate(target.dataset.date || '');
    });

    document.getElementById('manageTaskTableBody')?.addEventListener('click', (e) => {
      const target = e.target.closest('[data-action]');
      if (!target) return;
      const { action, taskId, subId, index, direction } = target.dataset;
      if (action === 'move-task') {
        moveTask(Number(index), Number(direction));
      } else if (action === 'add-subtask') {
        openSubtaskModal(taskId);
      } else if (action === 'edit-subtask') {
        openSubtaskModal(taskId, subId);
      } else if (action === 'delete-subtask') {
        deleteSubtask(taskId, subId);
      } else if (action === 'edit-task') {
        openTaskModal(taskId);
      } else if (action === 'delete-task') {
        deleteTask(taskId);
      }
    });
  }

  window.addEventListener('DOMContentLoaded', async () => {
    bindEvents();
    const dateInput = document.getElementById('trackerDate');
    dateInput.value = currentDateStr;
    dateInput.addEventListener('change', (e) => {
      currentDateStr = e.target.value;
      renderApp();
    });

    try {
      const savedHandle = await getHandleFromDB();
      if (savedHandle) {
        dirHandle = savedHandle;
        try {
          const permission = await dirHandle.queryPermission({ mode: 'readwrite' });
          if (permission === 'granted') {
            await loadDataFromFolder();
            setConnectedUI();
            return;
          }
        } catch (err) {
          console.warn('Could not check saved folder permission:', err);
        }
        setNeedsPermissionUI();
      }
    } catch {
      console.log('No cached folder handle found.');
    }
  });
})();
