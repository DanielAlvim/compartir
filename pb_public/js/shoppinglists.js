/* pinn. – Shopping lists: views, popups & settings (js/shoppinglists.js)
   Part of the app code that used to be a single block in index.html. Classic script, no build step:
   it is loaded right after the inline script of index.html and before the other files in js/
   (the load order is listed at the bottom of index.html and in pinn-setup.sh).
   Contents: the shopping overview and detail view (openShoppingList, renderShoppingOverview, renderShoppingDetail), reordering
   the list cards by drag & drop, the rows of a shopping slip (wireShoppingRows), the combined view of a planned shopping trip,
   the popups to move content and to create/edit a list (shop, logo, main shop), Settings → Shopping (category order, main shop,
   special lists), the main-shop popup and the wiring of the shopping page (initShoppingLists). */

/* ---------- The Shopping page (since 2.7.0) ----------
   A menu with two choices: the written list and the photos of the offers. The lists per shop stay stored (recipes, receipts and the
   location use them); the written list shows the products of all of them as one, a planned shopping trip those of its lists. */
let shoppingPhotos = false;
function openShoppingList(id) { if (getShoppingList(id)) openShoppingPlanView(SHOPPING_ALL); }
function openShoppingPlanView(taskId) { shoppingGo(taskId, false); }
function openShoppingPhotos() { shoppingGo(null, true); }
function showShoppingOverview() { shoppingGo(null, false); }
function shoppingGo(plan, photos) {
  currentShoppingPlanTaskId = plan;
  shoppingPhotos = photos;
  if (plan || photos) { listsTab = 'shopping'; listsDetailId = null; }
  const input = document.getElementById('shoppingAddInput');
  input.value = '';
  input.blur();
  hideShoppingSuggestions();
  renderShoppingList();
  document.querySelector('#shoppingDetail .overflow-y-auto').scrollTop = 0;
}
// Tapping a shopping task: its products
function openShoppingForTask(taskId) {
  const plan = shoppingPlanForTask(taskId);
  if (!plan || !plan.listIds.some(id => getShoppingList(id)) || !isViewAllowed('lists')) return;
  setView('lists');
  openShoppingPlanView(taskId);
}
// Levels below the Shopping menu (door and back button, js/returnkey.js)
function shoppingDepth() {
  if (currentView !== 'lists') return 0;
  return listsTab !== 'shopping' ? (listsDetailId ? 2 : 1) : currentShoppingPlanTaskId || shoppingPhotos ? 1 : 0;
}
function shoppingBack() {
  if (listsTab !== 'shopping' && listsDetailId) lsBackToOverview(); else listsSetTab('shopping');
}
function shoppingTitle() { return listsTab !== 'shopping' ? '' : currentShoppingPlanTaskId ? tk('shop.written') : shoppingPhotos ? tk('shop.photos') : ''; }

function renderShoppingList() {
  if (currentShoppingPlanTaskId || shoppingPhotos) { listsTab = 'shopping'; listsDetailId = null; }
  // a tab of an add-on that is switched off (or not there any more) - back to shopping
  if (listsTab !== 'shopping' && !lsTypes().some(t => t.id === listsTab)) { listsTab = 'shopping'; listsDetailId = null; }
  if (lsPendingTab && typeof paAwaiting === 'function' && !paAwaiting()) lsPendingTab = '';   // its add-on did not come (switched off)
  renderListsTabs();
  if (currentShoppingPlanTaskId && !shoppingCombinedListIds().length) currentShoppingPlanTaskId = null;
  const own = listsTab === 'shopping';
  [['shoppingOverview', own && !currentShoppingPlanTaskId && !shoppingPhotos], ['shoppingDetail', own && !!currentShoppingPlanTaskId], ['shoppingPhotosView', own && shoppingPhotos]].forEach(([id, on]) => {
    const el = document.getElementById(id);
    el.classList.toggle('hidden', !on);
    el.classList.toggle('flex', on);
  });
  if (own) { lsHideGenericViews(); initShoppingListDatesIfEmpty(); } else renderGenericLists();
  if (own && currentShoppingPlanTaskId) renderShoppingDetail();
  else if (own && !shoppingPhotos) renderShoppingMenu();
  siDraw();
  if (currentView === 'lists') menuTitle();
}

const SHOP_ICON = (d) => `<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
function renderShoppingMenu() {
  const open = shoppingOpenOf(shoppingAllListIds()), n = open.manual.length + open.recipe.length;
  const opt = (id, icon, title, sub) => `<button type="button" class="opt-card" id="${id}"><span class="opt-ico">${SHOP_ICON(icon)}</span><span class="opt-t"><b>${escapeHtml(title)}</b><span>${escapeHtml(sub)}</span></span><span class="opt-go" aria-hidden="true">›</span></button>`;
  const other = lsTypes().find(t => t.id !== 'shopping' && (t.addon ? t.count() : familyLists.some(l => l.type === t.id && lsVisible(l))));
  const box = document.getElementById('shoppingMenu');
  box.innerHTML = opt('shoppingWrittenBtn', '<path d="M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2"/>', tk('shop.written'), n ? tk('shop.toBuy', { n }) : tk('shop.nothingOpen'))
    + opt('shoppingPhotosBtn', '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>', tk('shop.photos'), siImages.length ? tk('shop.photoCount', { n: siImages.length }) : tk('shop.noPhotos'))
    + (other ? `<button type="button" class="opt-more" id="shoppingOtherBtn">${escapeHtml(tk('shop.otherLists'))} ›</button>` : '');
  document.getElementById('shoppingWrittenBtn').onclick = () => openShoppingPlanView(SHOPPING_ALL);
  document.getElementById('shoppingPhotosBtn').onclick = openShoppingPhotos;
  if (other) document.getElementById('shoppingOtherBtn').onclick = () => listsSetTab(other.id);
  if (typeof kbRenderPending === 'function') kbRenderPending(); // e-receipts of the last 48 h (js/receipts.js)
}

/* ---------- The written list: rows like the tasks ---------- */
// What is still to buy on these lists; an ingredient mirrored to the main shop counts once
function shoppingOpenOf(listIds) {
  const { from, to, valid } = shoppingRangeValues(), meal = valid && listIds.some(listHasRecipeItems) ? computeShoppingList(from, to).items : [];
  const manual = shoppingItems.filter(it => !it.done && listIds.includes(itemListId(it)));
  return {
    manual: manual.filter(it => it.important).concat(manual.filter(it => !it.important)),
    recipe: meal.filter(i => !getShoppingItemAdjustment(i.key).excluded && listIds.includes(recipeItemHomeListId(i))), from, to,
  };
}
// Task of the planned shopping trip (incl. a just checked-off, not yet confirmed state)
function shoppingPlanTask(taskId) {
  const t = deriveTasks().find(x => x.id === taskId);
  if (t && taskDoneOverrides.has(t.id)) t.done = taskDoneOverrides.get(t.id);
  return t || null;
}
function shoppingRowHtml(kind, id, name, sub, important) {
  return `<div class="task-row" data-kind="${kind}" data-id="${escapeHtml(id)}"><i class="task-bar ${important ? 'is-high' : 'is-pine'}" aria-hidden="true"></i>
    <div class="task-main"><div class="task-title">${escapeHtml(name)}</div>${sub ? `<div class="task-sub">${escapeHtml(sub)}</div>` : ''}</div>
    <div class="task-btns"><button type="button" class="shop-edit" aria-label="${escapeHtml(tk('common.edit') + ': ' + name)}">${TASK_PEN}</button>
      <button type="button" class="task-tick shop-bought" aria-label="${escapeHtml(tk('shop.boughtOne') + ': ' + name)}">${TASK_TICK}<span>${escapeHtml(tk('shop.boughtOne'))}</span></button></div></div>`;
}
function renderShoppingDetail() {
  const taskId = currentShoppingPlanTaskId, task = shoppingPlanTask(taskId), plan = shoppingPlanForTask(taskId);
  const open = shoppingOpenOf(shoppingCombinedListIds()), box = document.getElementById('shoppingListContent');
  const rows = open.manual.map(it => shoppingRowHtml('m', it.id, it.name || '', [it.qty, it.note, it.important ? tk('shop.filter.important') : ''].map(x => String(x || '').trim()).filter(Boolean).join(' · '), it.important))
    .concat(open.recipe.map(i => { const l = shoppingRecipeLabelQty(i); return shoppingRowHtml('r', i.key, l.label, [l.qtyText, tk('shop.fromMealPlan')].filter(Boolean).join(' · ')); }));
  box.innerHTML = rows.length ? `<div class="task-box">${rows.join('')}</div>` : '';
  const empty = document.getElementById('emptyShoppingList');
  empty.textContent = tk('shop.allEmpty');
  empty.classList.toggle('hidden', rows.length > 0);
  document.getElementById('copyShoppingListBtn').classList.toggle('hidden', !rows.length);
  document.getElementById('shareShoppingListBtn').classList.toggle('hidden', !rows.length || !navigator.share);
  document.getElementById('finishShoppingPlanBtn').classList.toggle('hidden', !task || !!task.done || !!(plan && plan.bookedAt));
  box.querySelectorAll('.task-row').forEach(row => {
    const { kind, id } = row.dataset, item = kind === 'r' ? open.recipe.find(i => i.key === id) : null;
    row.querySelector('.shop-edit').onclick = () => (item ? showIngredientBreakdown(item, open.from, open.to) : openShoppingItemModal({ editId: id }));
    row.querySelector('.shop-bought').onclick = () => shoppingBought(kind, id, row.querySelector('.task-title').textContent);
  });
}
// "Comprado": leaves the list at once. Bought more than an hour ago = gone for good, so "Undo" and the other phones have time.
function shoppingBought(kind, id, name) {
  const set = (done) => {
    if (kind === 'r') shoppingListAdjustments.set(id, { ...getShoppingItemAdjustment(id), excluded: done });
    else {
      const it = shoppingItems.find(x => x.id === id);
      if (!it) return;
      shoppingItems = shoppingItems.filter(x => !(x.done && x.doneAt && Date.now() - x.doneAt > 36e5)).map(x => (x.id === id ? { ...x, done, doneAt: done ? Date.now() : 0 } : x));
      if (done && it.pantryId) removePantrySiblings([it]); else if (it.pantryId) syncPantryToShopping();
      persistState();
      if (typeof paEmit === 'function') paEmit('shopping.checked', { id, name: it.name, done, listId: itemListId(it) });   // event for add-ons (since 1.192.0)
    }
    renderShoppingList();
  };
  set(true);
  undoToast(tk('shop.boughtToast', { name }), () => set(false));
}

/* ---------- Popup: create / edit list ---------- */
let shoppingListModalEditId = null;
let shoppingListModalStore = 'rewe';
let shoppingListModalLogo = '';
let shoppingListModalReopenMove = false;
let shoppingListModalMain = false;       // checkbox "Set as main shop"
let shoppingListModalMainMode = 'mirror'; // chosen mode in the list popup
let shoppingListModalCats = [];          // own order of the categories of this shop ([] = order of the family)

function shoppingListModalDraft() {
  return {
    id: shoppingListModalEditId || 'draft',
    name: document.getElementById('shoppingListNameInput').value.trim() || shoppingStoreName(shoppingStoreByKey(shoppingListModalStore)) || '',
    store: shoppingListModalStore,
    domain: shoppingListModalStore === 'custom' ? normalizeShoppingDomain(document.getElementById('shoppingListDomainInput').value) : '',
    logo: shoppingListModalLogo,
  };
}
function renderShoppingListModalMain() {
  document.getElementById('shoppingListMainShopCheck').checked = shoppingListModalMain;
  document.getElementById('shoppingListMainShopModeBlock').classList.toggle('hidden', !shoppingListModalMain);
  renderShoppingMealModeOptions('shoppingListMainShopModes', shoppingListModalMainMode, (mode) => {
    shoppingListModalMainMode = mode;
    renderShoppingListModalMain();
  });
}
// Own order of the categories for this shop (since 2.2.0): the switch copies the order of the family as a start
function renderShoppingListModalCats() {
  const own = shoppingListModalCats.length > 0;
  document.getElementById('shoppingListOwnOrderCheck').checked = own;
  const wrap = document.getElementById('shoppingListOwnOrder');
  wrap.classList.toggle('hidden', !own);
  if (!own) { wrap.replaceChildren(); return; }
  renderShoppingCategoryRows(wrap, shoppingCategoriesOrdered('', shoppingListModalCats), (order) => {
    shoppingListModalCats = order;
    renderShoppingListModalCats();
  });
}
function updateShoppingListModalPreview() {
  document.getElementById('shoppingListLogoPreview').innerHTML = shoppingListLogoHtml(shoppingListModalDraft(), 52);
  document.getElementById('removeShoppingListLogoBtn').classList.toggle('hidden', !shoppingListModalLogo);
  document.getElementById('shoppingListDomainBlock').classList.toggle('hidden', shoppingListModalStore !== 'custom');
}
function renderShoppingStorePicker() {
  const el = document.getElementById('shoppingStorePicker');
  el.innerHTML = SHOPPING_STORES.map(st => {
    const active = st.key === shoppingListModalStore;
    return `
      <button type="button" class="shopping-store-option flex flex-col items-center gap-1 rounded-xl p-1.5 transition ${active ? 'bg-pine/10 ring-2 ring-pine' : 'hover:bg-ink/5'}" data-store="${st.key}">
        ${shoppingListLogoHtml({ id: 'store-' + st.key, name: shoppingStoreName(st), store: st.key }, 40)}
        <span class="text-[10px] leading-tight text-ink/60 text-center w-full truncate">${escapeHtml(shoppingStoreName(st))}</span>
      </button>
    `;
  }).join('');
  el.querySelectorAll('.shopping-store-option').forEach(btn => {
    btn.addEventListener('click', () => {
      const nameInput = document.getElementById('shoppingListNameInput');
      const prev = shoppingStoreByKey(shoppingListModalStore);
      const next = shoppingStoreByKey(btn.dataset.store);
      // Only take over the name if none is set yet or it is still the name of the previously
      // chosen shop - don't overwrite a name typed in by the user.
      const current = nameInput.value.trim();
      if (!current || (prev && (current === prev.name || current === shoppingStoreName(prev)))) nameInput.value = next.custom ? '' : shoppingStoreName(next);
      shoppingListModalStore = next.key;
      renderShoppingStorePicker();
      updateShoppingListModalPreview();
      if (next.custom) nameInput.focus();
    });
  });
}
function openShoppingListModal(editId = null, opts = {}) {
  const existing = editId ? shoppingLists.find(l => l.id === editId) : null;
  shoppingListModalEditId = existing ? existing.id : null;
  shoppingListModalReopenMove = !!opts.reopenMove;
  shoppingListModalStore = existing ? (existing.store || 'custom') : 'rewe';
  shoppingListModalLogo = existing ? (existing.logo || '') : '';
  document.getElementById('shoppingListModalTitle').textContent = existing ? tk('lists.editList') : tk('shop.list.newTitle');
  document.getElementById('shoppingListNameInput').value = existing ? (existing.name || '') : (shoppingStoreName(shoppingStoreByKey('rewe')));
  document.getElementById('shoppingListDomainInput').value = existing ? (existing.domain || '') : '';
  document.getElementById('saveShoppingListBtn').textContent = existing ? tk('common.save') : tk('common.create');
  document.getElementById('deleteShoppingListBtn').classList.toggle('hidden', !existing || shoppingIsBaseList(existing.id));
  shoppingListModalMain = !!existing && existing.id === shoppingMainShopId();
  shoppingListModalMainMode = shoppingMealTarget.mode || 'mirror';
  shoppingListModalCats = existing ? shoppingListCategoryOrder(existing.id) : [];
  renderShoppingListModalMain();
  renderShoppingListModalCats();
  renderShoppingStorePicker();
  updateShoppingListModalPreview();
  paCall('shops.editOpen', existing ? existing.id : ''); // address of the shop (add-on "Location", since 1.175.0)
  fundListModalSetup(existing);
  document.getElementById('shoppingListModal').classList.remove('hidden');
}
function closeShoppingListModal(afterSave = false) {
  document.getElementById('shoppingListModal').classList.add('hidden');
  const reopen = shoppingListModalReopenMove;
  shoppingListModalEditId = null;
  shoppingListModalReopenMove = false;
  document.getElementById('shoppingListLogoFile').value = '';
  if (reopen && afterSave && currentShoppingListId) openShoppingMoveModal();
}
function saveShoppingListFromModal() {
  const draft = shoppingListModalDraft();
  if (!draft.name) { document.getElementById('shoppingListNameInput').focus(); return; }
  let savedId = shoppingListModalEditId;
  if (shoppingListModalEditId) {
    const id = shoppingListModalEditId;
    shoppingLists = shoppingLists.map(l => l.id === id ? { ...l, name: draft.name, store: draft.store, domain: draft.domain, logo: draft.logo, fund: fundListModalValue(l.fund), catOrder: shoppingListModalCats.slice() } : l);
  } else {
    savedId = 'sl' + Date.now() + Math.random().toString(36).slice(2, 6);
    shoppingLists = [...shoppingLists, { id: savedId, name: draft.name, store: draft.store, domain: draft.domain, logo: draft.logo, fund: fundListModalValue(''), catOrder: shoppingListModalCats.slice(), createdAt: Date.now() }];
  }
  paCall('shops.editSave', savedId, draft.name);
  const wasMain = savedId === shoppingMainShopId();
  if (shoppingListModalMain) {
    if (!wasMain || shoppingListModalMainMode !== shoppingMealTarget.mode) applyShoppingMealTarget(savedId, shoppingListModalMainMode);
    else persistState();
  } else if (wasMain) {
    applyShoppingMealTarget('', shoppingMealTarget.mode);
  } else {
    persistState();
  }
  closeShoppingListModal(true);
  renderShoppingList();
  renderShoppingSettings();
}
function deleteShoppingListFromModal() {
  const id = shoppingListModalEditId;
  const list = shoppingLists.find(l => l.id === id);
  if (!list) return;
  const count = shoppingItemsOfList(id).length;
  const msg = tk('shop.confirmDeleteList', { name: list.name }) + (count ? ' ' + tk('shop.entriesDeletedToo', { n: count }) : '');
  if (!confirm(msg)) return;
  shoppingItems = shoppingItems.filter(it => it.listId !== id);
  shoppingLists = shoppingLists.filter(l => l.id !== id);
  paCall('shops.delete', id); // Remove the shop's address/place (add-on "Location")
  if (shoppingMealTarget.listId === id) {
    shoppingMealTarget = { ...shoppingMealTarget, listId: '' };
    syncPantryToShopping();
  }
  shoppingIngredientRules = shoppingIngredientRules.map(r => r.listId === id ? { ...r, listId: '' } : r);
  persistState();
  shoppingListModalReopenMove = false;
  closeShoppingListModal();
  if (currentShoppingListId === id) currentShoppingListId = null;
  renderShoppingList();
  renderShoppingSettings();
}
// Own logo: stored as image data, scaled down to at most 128 px, so the
// family record stays small.
function readShoppingLogoFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(tk('shop.fileUnreadable')));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error(tk('shop.invalidImage')));
      img.onload = () => {
        const MAX = 128;
        const scale = Math.min(1, MAX / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w; canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        let data = canvas.toDataURL('image/png');
        if (data.length > 60000) {
          const c2 = document.createElement('canvas');
          c2.width = w; c2.height = h;
          const ctx2 = c2.getContext('2d');
          ctx2.fillStyle = '#fff'; ctx2.fillRect(0, 0, w, h);
          ctx2.drawImage(img, 0, 0, w, h);
          data = c2.toDataURL('image/jpeg', 0.85);
        }
        resolve(data);
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

/* ---------- Settings → Shopping: main shop & special lists ---------- */
// Rows with ▲ ▼ for an order of categories (Settings → Shopping and the popup of a shop); onChange gets the new order (IDs)
let shopCatFreshId = '';
function renderShoppingCategoryRows(wrap, cats, onChange) {
  wrap.innerHTML = cats.map((c, i) => `
    <div class="shop-cat-row ${c.id === shopCatFreshId ? 'shop-cat-fresh' : ''}" data-cat="${escapeHtml(c.id)}">
      <span class="w-6 text-center text-[11px] text-ink/35 shrink-0">${i + 1}.</span>
      <span class="text-base shrink-0">${escapeHtml(c.icon || '')}</span>
      <span class="flex-1 min-w-0 text-sm truncate">${escapeHtml(i18nT(c.label))}</span>
      <button type="button" class="shop-cat-move" data-move="-1" ${i === 0 ? 'disabled' : ''} aria-label="${escapeHtml(tk('common.moveUp'))}">▲</button>
      <button type="button" class="shop-cat-move" data-move="1" ${i === cats.length - 1 ? 'disabled' : ''} aria-label="${escapeHtml(tk('common.moveDown'))}">▼</button>
    </div>`).join('');
  shopCatFreshId = '';
  wrap.querySelectorAll('.shop-cat-move').forEach(btn => btn.addEventListener('click', () => {
    const id = btn.closest('.shop-cat-row').dataset.cat;
    const order = cats.map(c => c.id);
    const i = order.indexOf(id);
    const j = i + Number(btn.dataset.move);
    if (i < 0 || j < 0 || j >= order.length) return;
    [order[i], order[j]] = [order[j], order[i]];
    shopCatFreshId = id;
    onChange(order);
  }));
}
// Order of the categories on the shopping lists (Settings → Shopping), for every shop without its own order
function renderShoppingCategorySettings() {
  const wrap = document.getElementById('settingsShopCategories');
  if (!wrap) return;
  renderShoppingCategoryRows(wrap, shoppingCategoriesOrdered(), (order) => {
    shoppingCategoryOrder = order;
    persistState();
    renderShoppingCategorySettings();
    if (currentView === 'lists') renderShoppingList();
  });
}
function resetShoppingCategoryOrder() {
  if (!shoppingCategoryOrder.length) return;
  shoppingCategoryOrder = [];
  persistState();
  renderShoppingCategorySettings();
  if (currentView === 'lists') renderShoppingList();
}

function renderShoppingSettings() {
  renderShoppingCategorySettings();
  const wrap = document.getElementById('settingsIngredientRules');
  if (!wrap) return;
  // Main shop
  const mainShopId = shoppingMainShopId();
  const mainShop = mainShopId ? getShoppingList(mainShopId) : null;
  const modeInfo = shoppingMealModeInfo(shoppingMealMode());
  document.getElementById('settingsMainShopLogo').innerHTML = mainShop
    ? shoppingListLogoHtml(mainShop, 34)
    : '<div class="w-[34px] h-[34px] rounded-[9px] border-2 border-dashed border-ink/20 grid place-items-center text-ink/35">–</div>';
  document.getElementById('settingsMainShopName').textContent = mainShop ? '⭐ ' + (mainShop.name || '') : tk('shop.noMainShop');
  document.getElementById('settingsMainShopMode').textContent = mainShop && modeInfo ? modeInfo.icon + ' ' + modeInfo.label : tk('shop.mealOwnList');

  // Special lists
  document.getElementById('settingsAddMeatRuleBtn').classList.toggle('hidden', shoppingIngredientRules.some(r => r.preset === 'butcher'));
  if (!shoppingIngredientRules.length) {
    wrap.innerHTML = ('<p class="text-sm text-ink/40 italic">' + tk('shop.rule.none') + '</p>');
    return;
  }
  const listOptions = (sel) => ('<option value="">' + tk('shop.rule.chooseList') + '</option>') + shoppingLists.map(l =>
    `<option value="${escapeHtml(l.id)}" ${l.id === sel ? 'selected' : ''}>${escapeHtml(l.name || '')}${l.id === mainShopId ? (' ' + tk('shop.rule.mainSuffix')) : ''}</option>`).join('');
  wrap.innerHTML = shoppingIngredientRules.map(r => {
    const list = r.listId ? getShoppingList(r.listId) : null;
    const warn = !shoppingLists.length
      ? ('<p class="text-[11px] text-mustard mt-1">' + tk('shop.rule.createListFirst') + '</p>')
      : (!list ? ('<p class="text-[11px] text-mustard mt-1">' + tk('shop.rule.chooseListHint') + '</p>') : '');
    return `
      <div class="rounded-xl border border-ink/10 bg-white px-3 py-3 ${r.active ? '' : 'opacity-70'}" data-rule-id="${escapeHtml(r.id)}">
        <div class="flex items-center gap-2 mb-2.5">
          <span class="text-xl leading-none shrink-0">${escapeHtml(r.icon)}</span>
          <input type="text" class="rule-name flex-1 min-w-0 rounded-lg border border-ink/15 px-2.5 py-1.5 text-sm font-medium" value="${escapeHtml(r.name)}" maxlength="40" />
          <label class="shrink-0 flex items-center gap-1.5 text-xs text-ink/60 cursor-pointer select-none">
            <input type="checkbox" class="rule-active w-4 h-4" ${r.active ? 'checked' : ''} /> ${escapeHtml(tk('shop.rule.active'))}
          </label>
        </div>
        <label class="block text-[11px] uppercase tracking-wide text-ink/40 mb-1">${tk('shop.rule.toList')}</label>
        <div class="flex items-center gap-2">
          ${list ? `<div class="shrink-0">${shoppingListLogoHtml(list, 30)}</div>` : ''}
          <select class="rule-list flex-1 min-w-0 rounded-lg border border-ink/15 px-2.5 py-1.5 text-sm bg-white">${listOptions(r.listId)}</select>
        </div>
        ${warn}
        <label class="block text-[11px] uppercase tracking-wide text-ink/40 mb-1 mt-3">${tk('shop.rule.keywords')}</label>
        <textarea class="rule-keywords w-full rounded-lg border border-ink/15 px-2.5 py-1.5 text-sm leading-snug" rows="3" placeholder="${escapeHtml(tk('shop.rule.keywordsPlaceholder'))}">${escapeHtml(r.keywords.join(', '))}</textarea>
        <label class="block text-[11px] uppercase tracking-wide text-ink/40 mb-1 mt-2">${tk('shop.rule.exclude')}</label>
        <textarea class="rule-exclude w-full rounded-lg border border-ink/15 px-2.5 py-1.5 text-sm leading-snug" rows="2" placeholder="${escapeHtml(tk('shop.rule.excludePlaceholder'))}">${escapeHtml(r.exclude.join(', '))}</textarea>
        <p class="text-[11px] text-ink/40 mt-1">${tk('shop.rule.partWord')}</p>
        <div class="flex flex-wrap items-center gap-2 mt-3">
          ${r.preset && SHOPPING_RULE_PRESETS[r.preset] ? ('<button type="button" class="rule-reset px-2.5 py-1.5 rounded-lg border border-ink/15 text-xs text-ink/60 hover:text-pine hover:border-pine transition">' + tk('shop.rule.defaultKeywords') + '</button>') : ''}
          <div class="flex-1"></div>
          <button type="button" class="rule-delete px-2.5 py-1.5 rounded-lg border border-red-300 text-xs text-red-500 hover:bg-red-50 transition">${tk('common.remove')}</button>
        </div>
      </div>`;
  }).join('');

  const update = (id, patch, rerender) => {
    shoppingIngredientRules = shoppingIngredientRules.map(r => r.id === id ? { ...r, ...patch } : r);
    persistState();
    if (currentView === 'lists') renderShoppingList();
    if (rerender) renderShoppingSettings();
  };
  wrap.querySelectorAll('[data-rule-id]').forEach(card => {
    const id = card.dataset.ruleId;
    card.querySelector('.rule-name').addEventListener('change', (e) => update(id, { name: e.target.value.trim() || tk('shop.rule.name') }, false));
    card.querySelector('.rule-active').addEventListener('change', (e) => update(id, { active: e.target.checked }, true));
    card.querySelector('.rule-list').addEventListener('change', (e) => update(id, { listId: e.target.value }, true));
    card.querySelector('.rule-keywords').addEventListener('change', (e) => update(id, { keywords: splitRuleWords(e.target.value) }, false));
    card.querySelector('.rule-exclude').addEventListener('change', (e) => update(id, { exclude: splitRuleWords(e.target.value) }, false));
    const resetBtn = card.querySelector('.rule-reset');
    if (resetBtn) resetBtn.addEventListener('click', () => {
      const r = shoppingIngredientRules.find(x => x.id === id);
      const preset = r && SHOPPING_RULE_PRESETS[r.preset];
      if (!preset || !confirm(tk('shop.rule.confirmReset'))) return;
      update(id, { keywords: [...preset.keywords], exclude: [...preset.exclude] }, true);
    });
    card.querySelector('.rule-delete').addEventListener('click', () => {
      const r = shoppingIngredientRules.find(x => x.id === id);
      if (!r || !confirm(tk('shop.rule.confirmRemove', { name: r.name }))) return;
      shoppingIngredientRules = shoppingIngredientRules.filter(x => x.id !== id);
      persistState();
      if (currentView === 'lists') renderShoppingList();
      renderShoppingSettings();
    });
  });
}
function addShoppingIngredientRule(presetKey) {
  const preset = presetKey ? SHOPPING_RULE_PRESETS[presetKey] : null;
  // If there already is a butcher list, it is preselected directly
  const guess = presetKey === 'butcher' ? shoppingLists.find(l => l.store === 'butcher') : null;
  shoppingIngredientRules = [...shoppingIngredientRules, {
    id: 'ir' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    preset: presetKey || '',
    name: preset ? preset.name : tk('shop.rule.customName'),
    icon: preset ? preset.icon : '🏷️',
    listId: guess ? guess.id : '',
    keywords: preset ? [...preset.keywords] : [],
    exclude: preset ? [...preset.exclude] : [],
    active: true,
  }];
  persistState();
  if (currentView === 'lists') renderShoppingList();
  renderShoppingSettings();
}
document.getElementById('settingsMainShopBtn').addEventListener('click', openShoppingMainModal);
document.getElementById('settingsAddMeatRuleBtn').addEventListener('click', () => addShoppingIngredientRule('butcher'));
document.getElementById('settingsAddCustomRuleBtn').addEventListener('click', () => addShoppingIngredientRule(''));
document.getElementById('settingsShopCatReset').addEventListener('click', resetShoppingCategoryOrder);
document.getElementById('shoppingListOwnOrderCheck').addEventListener('change', (e) => {
  shoppingListModalCats = e.target.checked ? shoppingCategoriesOrdered().map(c => c.id) : [];
  renderShoppingListModalCats();
});

/* ---------- Popup: set main shop (from the meal planning) ---------- */
let shoppingMainModalListId = '';
let shoppingMainModalMode = 'mirror';

function renderShoppingMainModal() {
  const picker = document.getElementById('shoppingMainShopListPicker');
  const noLists = document.getElementById('shoppingMainShopNoLists');
  const modeWrap = document.getElementById('shoppingMainShopModeWrap');
  noLists.classList.toggle('hidden', shoppingLists.length > 0);
  picker.classList.toggle('hidden', !shoppingLists.length);
  const off = !shoppingMainModalListId;
  const lists = allShoppingLists().filter(l => l.id !== SHOPPING_MEAL_LIST_ID);
  picker.innerHTML = `
    <button type="button" class="shopping-main-shop-option flex flex-col items-center justify-center gap-1 rounded-xl p-2 transition ${off ? 'bg-pine/10 ring-2 ring-pine' : 'border border-ink/10 hover:bg-ink/5'}" data-list-id="">
      <div class="w-10 h-10 rounded-[10px] border-2 border-dashed border-ink/20 grid place-items-center text-ink/40 text-lg leading-none">–</div>
      <span class="text-[10px] leading-tight text-ink/60 text-center w-full truncate">${tk('shop.noMainShop')}</span>
    </button>` + lists.map(l => {
      const active = l.id === shoppingMainModalListId;
      return `
        <button type="button" class="shopping-main-shop-option flex flex-col items-center gap-1 rounded-xl p-2 transition ${active ? 'bg-pine/10 ring-2 ring-pine' : 'border border-ink/10 hover:bg-ink/5'}" data-list-id="${escapeHtml(l.id)}">
          ${shoppingListLogoHtml(l, 40)}
          <span class="text-[10px] leading-tight text-ink/60 text-center w-full truncate">${active ? '⭐ ' : ''}${escapeHtml(l.name || '')}</span>
        </button>`;
    }).join('');
  picker.querySelectorAll('.shopping-main-shop-option').forEach(btn => {
    btn.addEventListener('click', () => {
      shoppingMainModalListId = btn.dataset.listId || '';
      renderShoppingMainModal();
    });
  });
  modeWrap.classList.toggle('hidden', off);
  renderShoppingMealModeOptions('shoppingMainShopModes', shoppingMainModalMode, (mode) => {
    shoppingMainModalMode = mode;
    renderShoppingMainModal();
  });
}
function openShoppingMainModal() {
  shoppingMainModalListId = shoppingMainShopId();
  shoppingMainModalMode = shoppingMealTarget.mode || 'mirror';
  renderShoppingMainModal();
  document.getElementById('shoppingMainShopModal').classList.remove('hidden');
}
function closeShoppingMainModal() {
  document.getElementById('shoppingMainShopModal').classList.add('hidden');
}
function saveShoppingMainModal() {
  const changed = shoppingMainModalListId !== shoppingMainShopId() || shoppingMainModalMode !== shoppingMealTarget.mode;
  if (changed) applyShoppingMealTarget(shoppingMainModalListId, shoppingMainModalMode);
  closeShoppingMainModal();
  renderShoppingSettings();
  renderShoppingList();
}

(function initShoppingLists() {
  document.getElementById('shoppingListMainShopCheck').addEventListener('change', (e) => {
    shoppingListModalMain = e.target.checked;
    renderShoppingListModalMain();
  });
  document.getElementById('saveShoppingMainShopBtn').addEventListener('click', saveShoppingMainModal);
  document.getElementById('cancelShoppingMainShopBtn').addEventListener('click', closeShoppingMainModal);
  document.getElementById('closeShoppingMainShopModalBtn').addEventListener('click', closeShoppingMainModal);
  document.getElementById('shoppingMainShopModal').addEventListener('click', (e) => {
    if (e.target.id === 'shoppingMainShopModal') closeShoppingMainModal();
  });
  document.getElementById('shoppingMainShopNewListBtn').addEventListener('click', () => {
    closeShoppingMainModal();
    openShoppingListModal();
    shoppingListModalMain = true;
    renderShoppingListModalMain();
  });
  document.getElementById('saveShoppingListBtn').addEventListener('click', saveShoppingListFromModal);
  document.getElementById('cancelShoppingListBtn').addEventListener('click', () => closeShoppingListModal());
  document.getElementById('closeShoppingListModalBtn').addEventListener('click', () => closeShoppingListModal());
  document.getElementById('deleteShoppingListBtn').addEventListener('click', deleteShoppingListFromModal);
  document.getElementById('shoppingListModal').addEventListener('click', (e) => {
    if (e.target.id === 'shoppingListModal') closeShoppingListModal();
  });
  document.getElementById('shoppingListNameInput').addEventListener('input', updateShoppingListModalPreview);
  document.getElementById('shoppingListNameInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); saveShoppingListFromModal(); }
    if (e.key === 'Escape') closeShoppingListModal();
  });
  document.getElementById('shoppingListDomainInput').addEventListener('change', updateShoppingListModalPreview);
  document.getElementById('shoppingListDomainInput').addEventListener('blur', updateShoppingListModalPreview);
  document.getElementById('uploadShoppingListLogoBtn').addEventListener('click', () => document.getElementById('shoppingListLogoFile').click());
  document.getElementById('removeShoppingListLogoBtn').addEventListener('click', () => {
    shoppingListModalLogo = '';
    updateShoppingListModalPreview();
  });
  document.getElementById('shoppingListLogoFile').addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    try {
      shoppingListModalLogo = await readShoppingLogoFile(file);
      updateShoppingListModalPreview();
    } catch (err) {
      alert(tk('shop.imageLoadFailed'));
    }
    e.target.value = '';
  });
})();

// Marks this file as loaded – the start check in index.html reports missing app files
(window.PINN_PARTS = window.PINN_PARTS || []).push('shoppinglists');
