/* pinn. – Tasks list & task popup (js/tasks.js)
   Part of the app code that used to be a single block in index.html. Classic script, no build step:
   it is loaded right after the inline script of index.html and before the other files in js/
   (the load order is listed at the bottom of index.html and in pinn-setup.sh).
   Contents: the task list (renderTasks – groups overdue / today / later, filter by person, missed count, smart-home start buttons, shopping and input
   tasks), checking off (toggleTaskDone – queue, planned shopping → Finance, celebration animation, "On check-off"
   smart-home action), the "all tasks done" celebration and the task popup (openTaskModal, openEditTaskModal, saving –
   also offline). Two old variants for the Apple tasks calendar are kept commented out.
   openTaskModal and openEditTaskModal are wrapped by the child lock in index.html (wrapEditorsForChildLock), which
   only runs on DOMContentLoaded, after all files in js/ have loaded – so it is safe that they live here. */

const TASK_PRIO = { high: '▲', medium: '●', low: '▼' };   // priority: only shown, never changes the order
const TASK_PEN = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4"/></svg>';
const TASK_TICK = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

/* ---------- "Feita" (since 2.7.0) ----------
   The task leaves the page at once and is deleted for good a little later: the server tells the family only 10 seconds after the tick, and
   "Undo" needs the task until then. What is still waiting is remembered on this device, so closing the app loses nothing.
   Household tasks, planned shopping and tasks with an input of their own belong to other pages and stay stored, just not shown. */
const TASK_GONE_KEY = 'compartir_tasks_gone', TASK_GONE_MS = 15000;
function taskGoneRead() { try { return JSON.parse(localStorage.getItem(TASK_GONE_KEY)) || {}; } catch (e) { return {}; } }
function taskGoneWrite(o) { try { localStorage.setItem(TASK_GONE_KEY, JSON.stringify(o)); } catch (e) { /* storage full: the task stays done and hidden */ } }
function taskGoneSweep() {
  if (!taskRecordsLoaded) return;
  const wait = taskGoneRead(), now = Date.now(), due = [];
  Object.keys(wait).forEach(id => {
    if (now - wait[id] < TASK_GONE_MS) return;
    const rec = taskRecords.find(t => t.id === id);
    if (rec && rec.done) due.push(id);
    else if (!rec && now - wait[id] < 30 * 864e5) return;   // may belong to the other profile of this device
    delete wait[id];
  });
  if (!due.length) return;
  taskGoneWrite(wait);
  due.forEach(queueTaskDelete);
  rebuildTaskRecords();
  flushOutbox();
}
function taskFinish(task) {
  const act = taskActionFor(task), plain = !act && !task.household && !childLockActive() && !shoppingPlanForTask(task.id);
  toggleTaskDone(task);
  if (act) return;   // its own window ticks it off
  if (plain) { taskGoneWrite({ ...taskGoneRead(), [task.id]: Date.now() }); setTimeout(taskGoneSweep, TASK_GONE_MS + 500); }
  undoToast(tk(plain ? 'tasks.goneToast' : 'tasks.doneToast', { title: i18nT(task.title) }), () => {
    const wait = taskGoneRead(); delete wait[task.id]; taskGoneWrite(wait);
    if (taskRecords.some(t => t.id === task.id)) toggleTaskDone({ ...task, done: true });
  });
}
// A bar at the bottom with "Undo"; the next one replaces it (also used by the shopping list)
let undoTimer = null;
function undoToast(text, undo) {
  let bar = document.getElementById('undoToast');
  if (!bar) {
    document.body.insertAdjacentHTML('beforeend', '<div id="undoToast" role="status"><span></span><button type="button"></button></div>');
    bar = document.getElementById('undoToast');
  }
  const close = () => { clearTimeout(undoTimer); bar.hidden = true; };
  bar.firstChild.textContent = text;
  bar.lastChild.textContent = tk('common.undo');
  bar.lastChild.onclick = () => { close(); undo(); };
  bar.hidden = false;
  clearTimeout(undoTimer);
  undoTimer = setTimeout(close, 7000);
}

function renderTasks() {
  taskGoneSweep();
  try { menuRender(); } catch (e) { /* Menu not built yet */ }
  try { ntRefresh(); } catch (e) { /* Bell not ready yet */ }
  updateAppBadge();
  const list = document.getElementById('taskList');
  const empty = document.getElementById('emptyTasks');
  list.innerHTML = '';

  const taskItems = deriveTasks();
  // Tasks that were just checked off count with their new state already, before the server confirms.
  taskItems.forEach(t => {
    if (taskDoneOverrides.has(t.id)) t.done = taskDoneOverrides.get(t.id);
  });
  const sorted = taskItems.filter(t => !t.done).sort((a, b) => {
    const ad = a.dueDate ? a.dueDate + 'T' + (a.fromTime || '23:59') : '9999';
    const bd = b.dueDate ? b.dueDate + 'T' + (b.fromTime || '23:59') : '9999';
    return ad.localeCompare(bd);
  });

  /* COMMENTED OUT (tasks calendar):
  if (!appleCalendar.taskCalendarName) {
    count.textContent = '';
    empty.textContent = 'Noch kein Aufgaben-Kalender eingerichtet - siehe Einstellungen -> Kalender-Import.';
    empty.classList.remove('hidden');
    return;
  }
  */
  if (!taskRecordsLoaded) {
    empty.textContent = tk('tasks.loading');
    empty.classList.remove('hidden');
    return;
  }
  // Filter by person: only their tasks
  const shown = sorted.filter(matchesActiveMemberFilter);
  empty.textContent = tk(sorted.length ? 'tasks.emptyFilter' : 'tasks.empty');
  empty.classList.toggle('hidden', shown.length > 0);
  taskFilterButton();

  const today = isoDate(new Date()), boxes = {};
  shown.forEach(task => {
    const late = !!task.dueDate && task.dueDate < today;
    const group = late ? 'overdue' : task.dueDate === today ? 'today' : 'later';
    if (!boxes[group]) {
      list.insertAdjacentHTML('beforeend', `<h3 class="task-group${late ? ' is-late' : ''}">${escapeHtml(group === 'today' ? tk('common.today') : tk('tasks.group.' + group))}</h3><div class="task-box"></div>`);
      boxes[group] = list.lastElementChild;
    }
    const assignees = assigneesForTask(task);
    const notesDisplay = stripAssignedLine(task.description);
    // How often a household task was not done before - as a separate field at the bottom right.
    const missCount = task.missed || 0;
    const displayTitle = i18nT(task.title);
    // Smart home: start buttons of the linked cleaning task or bin
    const smartStart = smartStartActionsForTask(task);
    const smartAuto = smartAutoForTask(task);
    // Task with its own input (e.g. reading the meters): tapping opens the input
    const taskAct = taskActionFor(task);

    // Shopping task: tapping opens the shopping list(s)
    const taskPlan = shoppingPlanForTask(task.id);
    const opensShopping = !taskAct && !!(taskPlan && taskPlan.listIds.some(id => getShoppingList(id)) && isViewAllowed('lists'));
    const card = document.createElement('div');
    card.className = 'task-row' + (opensShopping || taskAct ? ' task-card-shopping' : '') + (pastelOf(task.color) ? ' has-pastel' : '');
    if (pastelOf(task.color)) card.style.background = task.color;
    const when = [group === 'today' ? '' : taskDayLabel(task.dueDate), task.hasTimeWindow ? tk('cal.timeRange', { from: task.fromTime, to: task.toTime }) : ''].filter(Boolean).join(', ');
    const who = assignees.length > 1 && assignees.length === members.length ? tk('tasks.everyone') : assignees.map(memberLabel).join(', ');
    const info = [TASK_PRIO[task.priority] ? escapeHtml(tk('tasks.prioOf', { p: tk('tasks.prio.' + task.priority) })) : '', when ? `<span class="${late ? 'is-late' : ''}">${escapeHtml(when)}</span>` : '', escapeHtml(who)].filter(Boolean);
    card.innerHTML = `
      <i class="task-bar${task.priority === 'high' ? ' is-high' : ''}" aria-hidden="true"></i>
      <div class="task-main">
        <div class="task-title">${escapeHtml(displayTitle)}</div>
        ${info.length ? `<div class="task-sub">${info.join(' · ')}</div>` : ''}
        ${notesDisplay ? `<div class="task-sub whitespace-pre-line">${escapeHtml(localizeNotes(notesDisplay))}</div>` : ''}
        ${shoppingPlanBadgeHtml(task)}
        ${smartAuto ? `<div class="task-sub">${escapeHtml(tk('tasks.autoStarts', { icon: smartAuto.device.icon, action: smartAuto.action.label, time: smartAuto.time }))}</div>` : ''}
        ${taskAct ? `<div class="flex flex-wrap gap-1.5 mt-2"><button type="button" class="task-act-btn sh-run">${escapeHtml(taskAct.label)}</button></div>` : ''}
        ${smartStart.length ? `<div class="flex flex-wrap gap-1.5 mt-2">${smartStart.map(x => `<button type="button" class="smart-run-btn sh-run" data-action="${escapeHtml(x.action.id)}">▶ ${escapeHtml(x.device.icon)} ${escapeHtml(x.action.label)}</button>`).join('')}</div>` : ''}
        ${task.remindAt ? `<div class="task-sub">${escapeHtml(tk('tasks.remindAt', { time: task.remindAt }))}</div>` : ''}
        ${missCount > 0 ? `<div class="task-sub">${escapeHtml(tk('tasks.missed', { n: missCount }))}</div>` : ''}
        ${task.pending && outboxBlocked ? `<div class="task-sub">${PENDING_MARK}${escapeHtml(tk('tasks.pendingSync'))}</div>` : ''}
      </div>
      <div class="task-btns">
        <button type="button" class="edit-task" data-id="${task.id}" aria-label="${escapeHtml(tk('common.edit') + ': ' + displayTitle)}">${TASK_PEN}</button>
        <button type="button" class="task-tick task-toggle-done" data-id="${task.id}" aria-label="${escapeHtml(tk('tasks.markDone') + ': ' + displayTitle)}">${TASK_TICK}<span>${escapeHtml(tk('tasks.doneOne'))}</span></button>
      </div>
    `;
    if (pendingTaskToggles.has(task.id)) {
      card.querySelectorAll('button').forEach(b => { b.disabled = true; });
    }
    card.querySelector('.task-toggle-done').addEventListener('click', () => taskFinish(task));
    card.querySelectorAll('.smart-run-btn').forEach(btn => btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const hit = smartStart.find(x => x.action.id === btn.dataset.action);
      if (hit) runSmartActionForTask(task, hit);
    }));
    if (taskAct) {
      card.addEventListener('click', (e) => {
        if (e.target.closest('button') && !e.target.closest('.task-act-btn')) return; // Check off, edit, delete keep their own action
        taskAct.run();
      });
    }
    if (opensShopping) {
      card.addEventListener('click', (e) => {
        if (e.target.closest('button')) return; // Check off, edit, delete keep their own action
        openShoppingForTask(task.id);
      });
    }
    card.querySelector('.edit-task').addEventListener('click', () => openEditTaskModal(task));
    boxes[group].appendChild(card);
  });
}
// Only by hand, from the form of the task, and only after the question (since 2.6.0)
document.getElementById('taskDeleteBtn').addEventListener('click', async () => {
  const task = taskRecords.find(x => x.id === editingTaskId);
  if (!task || !confirm(tk('tasks.confirmDelete', { title: i18nT(task.title) }))) return;
  closeTaskModal();
  // Remove right away; the deletion on the NAS is submitted (possibly later)
  queueTaskDelete(task.id);
  removeShoppingPlan(task.id);
  rebuildTaskRecords();
  renderTasks();
  await flushOutbox();
  notifyIfQueuedOffline();
});
// "Yesterday", "Today", "Tomorrow", otherwise the weekday with the date (the year only if it is another one)
function taskDayLabel(iso) {
  if (!iso) return '';
  const day = new Date(iso + 'T12:00:00'), now = new Date(isoDate(new Date()) + 'T12:00:00'), diff = Math.round((day - now) / 864e5);
  const text = Math.abs(diff) <= 1 ? new Intl.RelativeTimeFormat(sysLocale(), { numeric: 'auto' }).format(diff, 'day')
    : day.toLocaleDateString(sysLocale(), Math.abs(diff) > 300 ? { day: 'numeric', month: 'long', year: 'numeric' } : { weekday: 'long', day: 'numeric', month: 'long' });
  return text.charAt(0).toLocaleUpperCase(sysLocale()) + text.slice(1);
}
// The button "Filter" shows the people; it stays open while somebody is chosen, so nobody wonders where the other tasks are
let taskFilterOpen = false;
// Shared by Tasks, Pantry and Recipes: the button names how many filters are on, its panel stays open while one is
function filterButton(btnId, panelId, n, wanted) {
  const btn = document.getElementById(btnId), open = wanted || n > 0;
  btn.textContent = tk('shop.filter.button') + (n ? ` (${n})` : '');
  btn.setAttribute('aria-expanded', String(open));
  document.getElementById(panelId).classList.toggle('hidden', !open);
}
function taskFilterButton() {
  const n = activeMemberFilter.size;
  document.getElementById('taskFilterBtn').classList.toggle('hidden', members.length < 2 && !n);
  filterButton('taskFilterBtn', 'memberChipsTasks', n, taskFilterOpen);
}
document.getElementById('taskFilterBtn').addEventListener('click', () => {
  taskFilterOpen = document.getElementById('memberChipsTasks').classList.contains('hidden');
  if (!taskFilterOpen && activeMemberFilter.size) { activeMemberFilter.clear(); renderMemberChips(); renderTasks(); } else taskFilterButton();
});

// Builds the assignment line from the chosen people (as for events; language of the app since 1.185.1).
function buildAssignedNotes(baseNotes, assigneeIds) {
  if (!assigneeIds || !assigneeIds.length) return baseNotes;
  const all = assigneeIds.includes(TASK_ALL);
  const names = all ? null : assigneeIds.map(id => memberLabelRaw(memberById(id))).filter(Boolean);
  if (!all && !names.length) return baseNotes;
  return (baseNotes ? baseNotes + '\n\n' : '') + buildAssignLine(names);
}

/* ---------- "All tasks done" ----------
   If the signed-in person has done all tasks that are due so far with this task
   (earlier days + today, with a time window only from its start), a celebration animation appears.
   The push notification to the others is sent by the server (pb_hooks/pinn-tasks.js). */
function doneAnimationEnabled() {
  return !(pushConfig && pushConfig.settings && pushConfig.settings.animation === false);
}
function allMyTasksDoneUntilNow(checkedTaskId) {
  const me = currentMember();
  if (!me || !doneAnimationEnabled()) return false;
  const now = new Date();
  const today = isoDate(now);
  const hm = pad2(now.getHours()) + ':' + pad2(now.getMinutes());
  const mine = deriveTasks().filter(t => {
    if (taskDoneOverrides.has(t.id)) t.done = taskDoneOverrides.get(t.id);
    if (!t.dueDate || t.dueDate > today) return false;
    if (t.dueDate === today && t.fromTime && t.fromTime > hm) return false;
    return assigneesForTask(t).some(m => m.id === me.id);
  });
  if (!mine.some(t => t.id === checkedTaskId)) return false; // only if it was your own task
  return mine.length > 0 && mine.every(t => t.done);
}
function showAllTasksDoneCelebration() {
  const me = currentMember();
  const old = document.getElementById('allDoneCelebrate');
  if (old) old.remove();
  const box = document.createElement('div');
  box.id = 'allDoneCelebrate';
  box.className = 'done-celebrate';
  box.innerHTML = `<div class="done-celebrate-box">
    <div class="done-celebrate-icon">🎉</div>
    <div class="font-head text-2xl mt-2">${escapeHtml(me ? tk('tasks.allDoneName', { name: me.name }) : tk('tasks.allDone'))}</div>
    <div class="text-sm text-ink/60 mt-1">${escapeHtml(tk('tasks.allDoneSub'))}</div>
  </div>`;
  const dismiss = () => {
    if (!box.isConnected) return;
    box.classList.add('out');
    setTimeout(() => box.remove(), 250);
  };
  box.addEventListener('click', dismiss);
  document.body.appendChild(box);
  setTimeout(dismiss, 3800);
  if (navigator.vibrate) { try { navigator.vibrate([30, 60, 30]); } catch (e) { /* ignore */ } }
  kidConfettiRain();
  kidPlaySound('win');
}

// opts.plain: tick off without the input of the task (e.g. started automatically by the smart home)
async function toggleTaskDone(task, opts = {}) {
  if (!task.id) return;
  const newDone = !task.done;
  // Since 1.167.0: a task that is completed by an input (tyre change, HU, service, meter readings, new pack of a
  // prescription medicine …) opens that short popup instead of being ticked off right away - saving it ticks it off
  // and updates the vehicle, the meters or the supply. The popup itself also offers "just tick off".
  if (newDone && !opts.plain) {
    const act = taskActionFor(task);
    if (act) { act.run(); return; }
  }

  // Re-sort and show right away - saving on the NAS runs through the queue and
  // is submitted automatically when there is no connection.
  queueTaskDone(task.id, newDone);
  rebuildTaskRecords();
  renderTasks();
  if (typeof paEmit === 'function') paEmit('task.done', paTaskView(taskRecords.find(x => x.id === task.id) || task));   // event for add-ons (since 1.192.0)
  // Planned shopping checked off? -> book the amounts per shop directly in Finance
  const plan = newDone ? shoppingPlanForTask(task.id) : null;
  const openPlan = !!(plan && !plan.bookedAt && !isCurrentUserGuest() && plan.listIds.some(id => getShoppingList(id)));
  // Last open task so far checked off? -> celebration animation (the server sends the notification 10 s later)
  if (newDone && !openPlan && allMyTasksDoneUntilNow(task.id)) showAllTasksDoneCelebration();
  if (newDone && window.pinnStreak) pinnStreak.check(); // streak of the own tasks (js/streaks.js, since 1.186.0)
  if (openPlan) openShoppingPlanDone(task.id, task.title);
  if (plan || shoppingPlanForTask(task.id)) paCall('shops.sync', false); // add-on "Location": planned shopping trips
  // Smart home: action "On check-off" (e.g. reminder LED off) - let it save briefly first, then start
  const smartDone = newDone ? smartDoneActionForTask(task) : null;
  if (smartDone) {
    await Promise.race([flushOutbox(), new Promise(r => setTimeout(r, 1500))]);
    await smartRunDone(task, smartDone);
    return;
  }
  await flushOutbox();
}

/* ===== COMMENTED OUT: checking off/changing via the Apple tasks calendar =====
// Makes a real change in iCloud, based on the freshly loaded raw data
// (so it keeps repeat/reminder/link, which our form does not know) - only the title and
// any other fields passed in are overwritten.
async function updateTaskEvent(task, overrides) {
  const res = await apiFetch('/api/get-calendar-event-raw', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ href: task.pinnHref }),
  });
  const result = await res.json();
  if (result.error) throw new Error(result.error);
  if (!result.ics) throw new Error('Server hat keinen Termin-Text zurückgegeben.');
  const parsed = parseRawEventForEdit(result.ics);
  const payload = {
    title: parsed.title,
    calendarName: appleCalendar.taskCalendarName,
    allDay: parsed.allDay,
    startDate: parsed.startDate, startTime: parsed.startTime,
    endDate: parsed.endDate, endTime: parsed.endTime,
    location: parsed.location,
    notes: buildAssignedNotes(parsed.notes, parsed.assigneeIds),
    url: parsed.url,
    repeat: parsed.repeat, repeatInterval: parsed.repeatInterval, repeatEnd: parsed.repeatEnd, repeatCount: parsed.repeatCount, repeatUntil: parsed.repeatUntil,
    alert: parsed.alert,
    ...overrides,
    href: task.pinnHref,
    uid: parsed.uid,
  };
  const updateRes = await apiFetch('/api/update-calendar-event', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const updateResult = await updateRes.json();
  if (updateResult.error) throw new Error(updateResult.error);
}


async function toggleTaskDone(task) {
  if (!task.pinnHref || pendingTaskToggles.has(task.pinnHref)) return;
  pendingTaskToggles.add(task.pinnHref);
  const newTitle = task.done ? task.title : (DONE_EMOJI + task.title);

  // Re-sort and show right away instead of waiting for iCloud (that takes several seconds).
  taskDoneOverrides.set(task.pinnHref, !task.done);
  renderTasks();

  try {
    await updateTaskEvent(task, { title: newTitle });
    await syncAppleCalendarFile(false);
    taskDoneOverrides.delete(task.pinnHref);
    pendingTaskToggles.delete(task.pinnHref);
    renderTasks();
  } catch (err) {
    taskDoneOverrides.delete(task.pinnHref);
    pendingTaskToggles.delete(task.pinnHref);
    renderTasks();
    alert('Fehler beim Aktualisieren: ' + err.message);
  }
}

===== END COMMENTED OUT ===== */

function renderTaskAssigneeOptions() {
  const wrap = document.getElementById('taskAssigneeList');
  wrap.innerHTML = '';

  const allRow = document.createElement('label');
  allRow.className = 'flex items-center gap-2 text-sm px-2 py-1.5 rounded-lg hover:bg-ink/5 cursor-pointer';
  allRow.innerHTML = `<input type="checkbox" class="task-assignee-checkbox" value="${TASK_ALL}" ${pendingTaskAssignees.includes(TASK_ALL) ? 'checked' : ''} /><span class="font-medium">${escapeHtml(tk('tasks.everyone'))}</span>`;
  wrap.appendChild(allRow);

  members.forEach(m => {
    const row = document.createElement('label');
    row.className = 'flex items-center gap-2 text-sm px-2 py-1.5 rounded-lg hover:bg-ink/5 cursor-pointer';
    row.innerHTML = `
      <input type="checkbox" class="task-assignee-checkbox" value="${m.id}" ${pendingTaskAssignees.includes(m.id) ? 'checked' : ''} />
      <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background:${m.color}"></span>
      <span>${escapeHtml(memberLabel(m))}</span>
    `;
    wrap.appendChild(row);
  });

  wrap.querySelectorAll('.task-assignee-checkbox').forEach(cb => {
    cb.addEventListener('change', () => {
      if (cb.value === TASK_ALL) {
        pendingTaskAssignees = cb.checked ? [TASK_ALL] : [];
      } else {
        pendingTaskAssignees = pendingTaskAssignees.filter(id => id !== TASK_ALL);
        if (cb.checked) pendingTaskAssignees.push(cb.value);
        else pendingTaskAssignees = pendingTaskAssignees.filter(id => id !== cb.value);
      }
      renderTaskAssigneeOptions();
    });
  });
}

// Priority and colour of the form
function taskLook(priority, color) {
  document.getElementById('taskPriority').value = TASK_PRIO[priority] ? priority : '';
  pastelPicker(document.getElementById('taskColor'), color || '', null, 'color.clear', () => document.getElementById('taskTitleInput').value.trim() || tk('color.preview'));
}
document.getElementById('taskTitleInput').addEventListener('input', () => { const box = document.getElementById('taskColor'); if (box.pastelDraw) box.pastelDraw(); });

function openTaskModal() {
  editingTaskId = null;
  setTaskShoppingMode(false);
  document.getElementById('taskModalTitle').textContent = tk('tasks.new');
  document.getElementById('saveTask').textContent = tk('common.save');
  document.getElementById('taskTitleInput').value = '';
  document.getElementById('taskNotesInput').value = '';
  document.getElementById('taskDueDate').value = isoDate(new Date());
  document.getElementById('taskTimeWindowCheckbox').checked = false;
  document.getElementById('taskTimeWindowFields').classList.add('hidden');
  document.getElementById('taskFromTime').value = '';
  document.getElementById('taskToTime').value = '';
  document.getElementById('taskFormStatus').textContent = '';
  pendingTaskAssignees = [];
  if (childLockActive() && currentMember()) pendingTaskAssignees = [currentMember().id];
  renderTaskAssigneeOptions();
  taskLook('', '');
  document.getElementById('taskDeleteBtn').classList.add('hidden');
  taskRemindLoad('taskRemindPicker', 'task', '');
  document.getElementById('taskMore').open = false;

  // COMMENTED OUT (tasks calendar): the notice "no tasks calendar" is no longer needed.
  document.getElementById('taskNoListHint').classList.add('hidden');
  document.getElementById('saveTask').disabled = false;

  document.getElementById('taskModal').classList.remove('hidden');
  document.getElementById('taskTitleInput').focus();
  armModalSnapshot('taskModal');
}
document.getElementById('openTaskModalBtn').addEventListener('click', () => openTaskModal());
function closeTaskModal() { document.getElementById('taskModal').classList.add('hidden'); }
document.getElementById('cancelTask').addEventListener('click', () => attemptCloseModal('taskModal', closeTaskModal));
wireModalOutsideClick('taskModal', closeTaskModal);
document.getElementById('taskTimeWindowCheckbox').addEventListener('change', (e) => {
  document.getElementById('taskTimeWindowFields').classList.toggle('hidden', !e.target.checked);
});

// Reads the assignment from the assignment line (any language; "everyone" stays "everyone").
function assigneeIdsFromNotes(notes) {
  const a = parseAssignLine(notes);
  if (!a.found) return [];
  if (a.all) return [TASK_ALL];
  return membersOfAssignLine(notes).map(m => m.id);
}

function openEditTaskModal(task) {
  const a = task ? taskRecords.find(x => x.id === task.id) : null;
  if (!a) {
    alert(tk('tasks.gone'));
    return;
  }
  editingTaskId = a.id;
  document.getElementById('taskModalTitle').textContent = tk('tasks.edit');
  document.getElementById('saveTask').textContent = tk('common.saveChanges');
  document.getElementById('taskTitleInput').value = a.title;
  document.getElementById('taskNotesInput').value = stripAssignedLine(a.notes);
  document.getElementById('taskDueDate').value = a.dueDate || isoDate(new Date());
  const hasTimeWindow = !!(a.fromTime && a.toTime);
  document.getElementById('taskTimeWindowCheckbox').checked = hasTimeWindow;
  document.getElementById('taskTimeWindowFields').classList.toggle('hidden', !hasTimeWindow);
  document.getElementById('taskFromTime').value = hasTimeWindow ? a.fromTime : '';
  document.getElementById('taskToTime').value = hasTimeWindow ? a.toTime : '';
  document.getElementById('taskFormStatus').textContent = '';
  pendingTaskAssignees = assigneeIdsFromNotes(a.notes);
  renderTaskAssigneeOptions();
  taskLook(a.priority, a.color);
  document.getElementById('taskDeleteBtn').classList.remove('hidden');
  taskRemindLoad('taskRemindPicker', 'task', a.remindAt || '');
  document.getElementById('taskMore').open = hasTimeWindow || !!a.remindAt || !!stripAssignedLine(a.notes);   // nothing that is set stays hidden
  // Planned shopping: show the choice of shopping lists as well and make it changeable
  const plan = shoppingPlanForTask(a.id);
  setTaskShoppingMode(!!plan, plan ? plan.listIds.filter(id => getShoppingList(id)) : []);
  taskTitleAuto = false;
  document.getElementById('taskNoListHint').classList.add('hidden');
  document.getElementById('saveTask').disabled = false;
  document.getElementById('taskModal').classList.remove('hidden');
  armModalSnapshot('taskModal');
}

document.getElementById('saveTask').addEventListener('click', async () => {
  const title = document.getElementById('taskTitleInput').value.trim();
  if (!title) { document.getElementById('taskTitleInput').focus(); return; }
  // Child lock: your own person always stays assigned, otherwise the task would be invisible afterwards
  if (childLockActive() && currentMember() && !pendingTaskAssignees.includes(TASK_ALL) && !pendingTaskAssignees.includes(currentMember().id)) {
    pendingTaskAssignees = [...pendingTaskAssignees, currentMember().id];
  }
  const notes = buildAssignedNotes(document.getElementById('taskNotesInput').value.trim(), pendingTaskAssignees);
  const dueDate = document.getElementById('taskDueDate').value;
  const hasTimeWindow = document.getElementById('taskTimeWindowCheckbox').checked;
  const fromTime = document.getElementById('taskFromTime').value;
  const toTime = document.getElementById('taskToTime').value;
  const statusEl = document.getElementById('taskFormStatus');

  if (!dueDate) { statusEl.textContent = tk('tasks.needDue'); return; }
  if (hasTimeWindow && (!fromTime || !toTime)) { statusEl.textContent = tk('tasks.needWindow'); return; }
  const shoppingMode = taskShoppingMode;
  const planListIds = pendingTaskShoppingLists.filter(id => getShoppingList(id));
  if (shoppingMode && !planListIds.length) { statusEl.textContent = tk('tasks.needList'); return; }

  // New tasks get their ID right here - so they can be created offline as well and
  // submitted later without duplicates.
  const isNew = !editingTaskId;
  const payload = {
    id: editingTaskId || newRecordId(),
    title,
    notes,
    dueDate,
    fromTime: hasTimeWindow ? fromTime : '',
    toTime: hasTimeWindow ? toTime : '',
    remindAt: taskRemindValue('task'),
    priority: document.getElementById('taskPriority').value,
    color: document.getElementById('taskColor').dataset.color || '',
  };

  queueTaskSave(payload, isNew);
  statusEl.textContent = '';
  document.getElementById('taskModal').classList.add('hidden');
  taskRecordsLoaded = true;
  if (shoppingMode) saveShoppingPlan(payload.id, planListIds);
  setTaskShoppingMode(false);
  rebuildTaskRecords();
  renderTasks();
  if (typeof paEmit === 'function') paEmit('task.saved', paTaskView(taskRecords.find(x => x.id === payload.id) || payload));   // event for add-ons (since 1.192.0)
  if (shoppingMode && isNew) finShowToast(tk('tasks.shoppingPlanned'));
  await flushOutbox();
  notifyIfQueuedOffline();
});

/* ===== COMMENTED OUT: editing/saving via the Apple tasks calendar =====
async function openEditTaskModal(task) {
  if (!task || !task.pinnHref) {
    alert('Diese Aufgabe kann nicht bearbeitet werden (keine iCloud-Adresse bekannt).');
    return;
  }
  document.getElementById('taskModalTitle').textContent = 'Aufgabe wird geladen …';
  document.getElementById('saveTask').disabled = true;
  document.getElementById('taskModal').classList.remove('hidden');
  try {
    const res = await apiFetch('/api/get-calendar-event-raw', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ href: task.pinnHref }),
    });
    const result = await res.json();
    if (result.error) {
      alert('Aufgabe konnte nicht geladen werden: ' + result.error);
      document.getElementById('taskModal').classList.add('hidden');
      return;
    }
    const parsed = parseRawEventForEdit(result.ics);
    editingTaskHref = task.pinnHref;
    editingTaskUid = parsed.uid;
    const isDone = parsed.title.startsWith(DONE_EMOJI);
    document.getElementById('taskTitleInput').value = isDone ? parsed.title.slice(DONE_EMOJI.length) : parsed.title;
    document.getElementById('taskNotesInput').value = parsed.notes;
    document.getElementById('taskDueDate').value = parsed.endDate;
    const hasTimeWindow = !parsed.allDay;
    document.getElementById('taskTimeWindowCheckbox').checked = hasTimeWindow;
    document.getElementById('taskTimeWindowFields').classList.toggle('hidden', !hasTimeWindow);
    document.getElementById('taskFromTime').value = hasTimeWindow ? parsed.startTime : '';
    document.getElementById('taskToTime').value = hasTimeWindow ? parsed.endTime : '';
    pendingTaskAssignees = parsed.assigneeIds;
    renderTaskAssigneeOptions();
    document.getElementById('taskNoListHint').classList.add('hidden');
    document.getElementById('taskModalTitle').textContent = 'Aufgabe bearbeiten';
    document.getElementById('saveTask').textContent = 'Änderungen speichern';
    document.getElementById('taskFormStatus').textContent = '';
    armModalSnapshot('taskModal');
  } catch (err) {
    alert('Verbindung fehlgeschlagen. Bitte NAS/Netzwerk prüfen.');
    document.getElementById('taskModal').classList.add('hidden');
  } finally {
    document.getElementById('saveTask').disabled = false;
  }
}

document.getElementById('saveTask_calendar').addEventListener('click', async () => {
  const title = document.getElementById('taskTitleInput').value.trim();
  if (!title) return;
  const notes = buildAssignedNotes(document.getElementById('taskNotesInput').value.trim(), pendingTaskAssignees);
  const dueDate = document.getElementById('taskDueDate').value;
  const hasTimeWindow = document.getElementById('taskTimeWindowCheckbox').checked;
  const fromTime = document.getElementById('taskFromTime').value;
  const toTime = document.getElementById('taskToTime').value;
  const statusEl = document.getElementById('taskFormStatus');

  if (!appleCalendar.taskCalendarName) { statusEl.textContent = 'Bitte zuerst einen Aufgaben-Kalender in den Einstellungen festlegen.'; return; }
  if (!dueDate) { statusEl.textContent = tk('tasks.needDue'); return; }
  if (hasTimeWindow && (!fromTime || !toTime)) { statusEl.textContent = tk('tasks.needWindow'); return; }

  const isEditing = !!editingTaskHref;
  const payload = hasTimeWindow ? {
    title,
    calendarName: appleCalendar.taskCalendarName,
    allDay: false,
    startDate: dueDate, startTime: fromTime,
    endDate: dueDate, endTime: toTime,
    location: '', notes, url: '',
    repeat: 'none', repeatInterval: 1, repeatEnd: 'never', repeatCount: 10, repeatUntil: '',
    alert: 'none',
  } : {
    title,
    calendarName: appleCalendar.taskCalendarName,
    allDay: true,
    startDate: dueDate, startTime: '09:00',
    endDate: dueDate, endTime: '09:00',
    location: '', notes, url: '',
    repeat: 'none', repeatInterval: 1, repeatEnd: 'never', repeatCount: 10, repeatUntil: '',
    alert: 'none',
  };

  const btn = document.getElementById('saveTask');
  btn.disabled = true;
  statusEl.textContent = isEditing ? 'Änderungen werden in iCloud gespeichert …' : 'Wird in iCloud angelegt …';

  try {
    let url = '/api/create-calendar-event';
    let body = payload;
    if (isEditing) {
      url = '/api/update-calendar-event';
      body = { ...payload, href: editingTaskHref, uid: editingTaskUid };
    }
    const res = await apiFetch(url, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const result = await res.json();
    if (result.error) {
      statusEl.textContent = 'Fehler: ' + result.error;
      btn.disabled = false;
      return;
    }
    document.getElementById('taskModal').classList.add('hidden');
    await syncAppleCalendarFile(false);
  } catch (err) {
    statusEl.textContent = 'Verbindung fehlgeschlagen. Bitte NAS/Netzwerk prüfen.';
  } finally {
    btn.disabled = false;
  }
});

===== END COMMENTED OUT ===== */

// Marks this file as loaded – the start check in index.html reports missing app files
(window.PINN_PARTS = window.PINN_PARTS || []).push('tasks');
