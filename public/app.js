const paths = {
  chat:'<path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H5l1.8-3.6A7.5 7.5 0 1 1 20 11.5Z"/><path d="M9 11.5h6"/>',
  board:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16m6-16v16"/>',
  list:'<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
  chevron:'<path d="m9 6 6 6-6 6"/>', plus:'<path d="M12 5v14M5 12h14"/>',
  paperclip:'<path d="m9 14 6-6a2 2 0 0 1 3 3l-8 8a4 4 0 0 1-6-6l8-8a5 5 0 0 1 7 7l-7 7"/>',
  search:'<circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 4 4"/>',
  flag:'<path d="M5 21V4h14l-3 4 3 4H5"/>',
  calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18"/>',
  folder:'<path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/>',
  spark:'<path d="M12 2c0 6-4 10-10 10 6 0 10 4 10 10 0-6 4-10 10-10-6 0-10-4-10-10Z"/>'
};
const svg = name => '<svg viewBox="0 0 24 24" aria-hidden="true">'+paths[name]+'</svg>';
const icon = name => '<i class="icon">'+svg(name)+'</i>';
const $ = id => document.getElementById(id);
const escape = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
document.querySelectorAll('[data-icon]').forEach(element => element.innerHTML = svg(element.dataset.icon));

const stages = [['Backlog','#9b92b2'],['In progress','#8262ee'],['In review','#e8a642'],['Done','#42a888']];
const doneStatus = stages.findIndex(([name]) => name === 'Done');
const projects = {
  'Social Media':['#f1e9ff','#6f40b8','#a981ea'],
  'Video Production':['#e3edff','#345da8','#6796ec'],
  'Client Work':['#ffecd9','#98551f','#e6a14e'],
  'Brand & Design':['#e0f4ee','#23745e','#62b99f']
};
const seed = [
  ['Plan January content pillars','Outline recurring themes and formats for next month.','Social Media',0,'Medium',18,'Maya Chen'],
  ['Build client onboarding checklist','Document the steps from kickoff to first delivery.','Client Work',0,'Low',21,'Jordan Lee'],
  ['Collect references for brand refresh','Pull typography, color, and layout references.','Brand & Design',0,'Low',22,'Avery Patel'],
  ['Edit December highlight reel','Cut the first pass and add motion graphics.','Video Production',1,'High',11,'Sam Rivera'],
  ['Write captions for next week','Draft copy for Instagram, TikTok, and LinkedIn.','Social Media',1,'Medium',12,'Maya Chen'],
  ['Design campaign pitch deck','Lay out the concept, deliverables, and timeline.','Client Work',1,'High',14,'Jordan Lee'],
  ['Review brand template pack','Check export sizes and typography across templates.','Brand & Design',2,'Medium',10,'Avery Patel'],
  ['Approve short-form video scripts','Confirm hooks, calls to action, and shot notes.','Video Production',2,'High',10,'Sam Rivera'],
  ['Schedule December launch posts','Queue approved assets across all channels.','Social Media',3,'Medium',8,'Maya Chen'],
  ['Send client recap report','Share results and next steps from the last campaign.','Client Work',3,'Low',7,'Jordan Lee']
].map(([title,description,project,status,priority,day,assignee],index) => ({
  title,description,project,status,priority,assignee,id:'sample-'+index,
  due:'2026-12-'+String(day).padStart(2,'0')
}));
const key = 'sharefold-production-v1';
let tasks = [];
let legacy = [];
try {
  const saved = JSON.parse(localStorage.getItem(key));
  if (Array.isArray(saved)) legacy = saved.filter(task => !seed.some(sample =>
    sample.id === task.id && ['title','description','project','status','priority','assignee','due']
      .every(field => sample[field] === task[field])));
} catch {}
let role = '';
let sessionToken = '';
try { sessionToken = sessionStorage.getItem('sharefold-session') || ''; } catch {}
function rememberSession(token) {
  sessionToken = token;
  try {
    if (token) sessionStorage.setItem('sharefold-session',token);
    else sessionStorage.removeItem('sharefold-session');
  } catch {}
}
let activeBoard = 'staff';
let busy = false;
let boardRequest = 0;
const dateParts = new Intl.DateTimeFormat('en',{timeZone:'America/Antigua',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
const today = ['year','month','day'].map(type => dateParts.find(part => part.type === type).value).join('-');
let month = today.slice(0,7);
let appointments = null;
let calendarRequest = 0;
let project = '';
let view = 'board';
let editing = null;
let draftId;
const uploadIds = new WeakMap();
let dragged = null;
let noticeTimer;
const board = $('board');
const form = $('taskForm');
const editor = $('editor');

const options = Object.keys(projects).map(name => '<option>'+escape(name)+'</option>').join('');
$('projectFilter').innerHTML = '<option value="">All projects</option>'+options;
form.elements.project.innerHTML = options;
form.elements.status.innerHTML = stages.map(([name],index) => '<option value="'+index+'">'+name+'</option>').join('');

function notify(message) {
  $('notice').textContent = message;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => $('notice').textContent = '', 2700);
}
async function api(path, method = 'GET', data, download = false, signal) {
  const headers = {};
  if (data !== undefined) headers['Content-Type'] = 'application/json';
  if (sessionToken) headers['X-Sharefold-Session'] = sessionToken;
  const response = await fetch('/api'+path,{
    method,
    headers,
    signal,
    body:data === undefined ? undefined : JSON.stringify(data)
  });
  if (!response.ok) {
    if (response.status === 401 && path !== '/login') setRole('');
    const error = await response.json().catch(() => ({}));
    throw new Error(error.error || 'The request failed. Please try again.');
  }
  return download ? response.blob() : response.json();
}
function setRole(value) {
  if (!value) rememberSession('');
  role = value;
  closeAssets();
  tasks = [];
  activeBoard = 'staff';
  appointments = null;
  calendarRequest++;
  boardRequest++;
  if (editor.open) editor.close();
  if ($('settings').open) $('settings').close();
  if ($('customerDialog').open) $('customerDialog').close();
  if ($('synologyDialog').open) $('synologyDialog').close();
  closeAssistant();
  $('access').hidden = Boolean(role);
  $('workspace').hidden = !role;
  $('boardPicker').hidden = role !== 'management';
  $('settingsButton').hidden = role !== 'management';
  $('activeRole').textContent = role === 'management' ? 'Management access' : 'Staff access';
  render();
  if (role) loadBoard('staff');
}
async function loadBoard(name) {
  if (busy) return;
  const request = ++boardRequest;
  if (editor.open) editor.close();
  closeAssets();
  closeAssistant();
  activeBoard = name;
  tasks = [];
  project = '';
  $('projectFilter').value = '';
  render();
  try {
    const result = await api('/boards/'+name);
    if (request === boardRequest) {
      tasks = result.tasks;
      render();
    }
  } catch (error) { notify(error.message); }
}
async function commit(task, message, remove = false, files = []) {
  if (busy || !role) return false;
  busy = true;
  const name = activeBoard;
  $('boardPicker').disabled = true;
  try {
    const path = '/boards/'+name+'/'+encodeURIComponent(task.id);
    if (remove) {
      await api(path,'DELETE',{});
    } else {
      const payload = {...task};
      delete payload.attachments;
      if (files.length) {
        $('attachmentStatus').textContent = 'Uploading files…';
        payload.uploads = await Promise.all(files.map(encodeFile));
      }
      const result = await api(path,'PUT',payload);
      task = result.task;
    }
    if (role && activeBoard === name) {
      tasks = remove ? tasks.filter(item => item.id !== task.id) : tasks.some(item => item.id === task.id)
        ? tasks.map(item => item.id === task.id ? task : item) : [...tasks,task];
      render();
      notify(message);
    }
    return true;
  } catch (error) {
    if (editor.open) $('attachmentStatus').textContent = error.message;
    else notify(error.message);
    return false;
  } finally {
    busy = false;
    $('boardPicker').disabled = false;
  }
}
function setProject(name) {
  project = name;
  $('projectFilter').value = name;
  render();
}
function card(task) {
  const [background,color] = projects[task.project];
  const fileCount = task.attachments?.length ?? 0;
  const initials = task.assignee.trim().split(/\s+/).slice(0,2).map(part => part[0] || '').join('').toUpperCase();
  const date = task.due ? new Date(task.due+'T12:00:00').toLocaleDateString('en-US',{month:'short',day:'numeric'}) : '';
  return '<article class="card" draggable="true" tabindex="0" role="button" data-id="'+escape(task.id)+'" aria-label="Edit '+escape(task.title)+'">'+
    (fileCount ? '<div class="card-cover" hidden></div>' : '')+
    '<span class="tag" style="background:'+background+';color:'+color+'">'+escape(task.project)+'</span>'+
    '<h3>'+escape(task.title)+'</h3><p>'+escape(task.description)+'</p>'+
    '<div class="card-foot"><span class="meta">'+(date ? icon('calendar')+escape(date) : '')+'</span>'+
    (fileCount ? '<span class="meta attachment-count" title="'+fileCount+' attachments">'+icon('paperclip')+fileCount+'</span>' : '')+
    '<span class="priority '+escape(task.priority)+'">'+icon('flag')+escape(task.priority)+'</span>'+
    (initials ? '<span class="avatar" style="background:'+background+';color:'+color+'" title="'+escape(task.assignee)+'" aria-label="'+escape(task.assignee)+'">'+escape(initials)+'</span>' : '')+'</div></article>';
}
function render() {
  clearBoardCovers();
  const name = activeBoard === 'management' ? 'Private Management Board' : 'Staff Board';
  $('boardTitle').textContent = name;
  $('crumbBoard').textContent = name;
  $('boardPicker').value = activeBoard;
  $('customersButton').hidden = role !== 'management' || activeBoard !== 'management';
  $('assetsButton').hidden = $('customersButton').hidden;
  $('assistantButton').hidden = $('customersButton').hidden;
  $('synologyButton').hidden = $('customersButton').hidden;
  if (!$('assetSection').hidden) $('crumbBoard').textContent = 'Asset Management';
  $('importTasks').hidden = activeBoard !== 'staff' || !legacy.length;
  const query = $('search').value.trim().toLowerCase();
  const priority = $('priorityFilter').value;
  const visible = tasks.filter(task =>
    (!project || task.project === project) && (!priority || task.priority === priority) &&
    [task.title,task.description,task.assignee,task.project].some(value => value.toLowerCase().includes(query)));
  $('total').textContent = visible.length+' '+(visible.length === 1 ? 'task' : 'tasks');
  $('workspaceNav').innerHTML = '<button class="nav '+(!project ? 'active' : '')+'" data-project="">'+icon('board')+' '+name+'</button>';
  $('projectNav').innerHTML = Object.entries(projects).map(([name,colors]) =>
    '<button class="nav '+(project === name ? 'active' : '')+'" data-project="'+escape(name)+'"><span class="pdot" style="background:'+colors[2]+'"></span>'+escape(name)+'<span class="count">'+tasks.filter(task => task.project === name).length+'</span></button>').join('');
  board.classList.toggle('list', view === 'list');
  board.classList.toggle('calendar', view === 'calendar');
  for (const [id,active] of [['boardView',view === 'board'],['listView',view === 'list'],['calendarView',view === 'calendar']]) {
    $(id).classList.toggle('active',active);
    $(id).setAttribute('aria-pressed',active);
  }
  if (view === 'calendar') {
    renderCalendar(visible);
    return;
  }
  board.innerHTML = stages.map(([name,color],index) => {
    const cards = visible.filter(task => task.status === index);
    return '<section class="column" data-status="'+index+'"><div class="column-head"><span class="dot" style="background:'+color+'"></span><h2>'+name+'</h2><span class="pill">'+cards.length+'</span><button data-add="'+index+'" aria-label="Add task to '+name+'">'+icon('plus')+'</button></div><div class="cards">'+cards.map(card).join('')+'</div><button class="add" data-add="'+index+'">'+icon('plus')+' Add task</button></section>';
  }).join('');
  loadBoardCovers(visible);
}
function openEditor(task, status = 0, due = '') {
  if (busy || !role) return;
  editing = task?.id ?? null;
  draftId = editing ?? (globalThis.crypto?.randomUUID?.() || Date.now().toString(36)+'-'+Math.random().toString(36).slice(2));
  $('editorTitle').textContent = task ? 'Edit task' : 'New task';
  $('delete').hidden = !task;
  $('completeTask').hidden = !task || task.status === doneStatus;
  $('attachmentFiles').value = '';
  $('attachmentStatus').textContent = '';
  for (const [name,value] of Object.entries(task ?? {
    title:'',description:'',project:project || Object.keys(projects)[0],status,priority:'Medium',due,assignee:''
  })) {
    if (form.elements.namedItem(name)) form.elements[name].value = value;
  }
  form.elements.title.setCustomValidity('');
  editor.showModal();
  showAttachments(task);
  form.elements.title.focus();
}
$('new').onclick = () => openEditor();
$('cancel').onclick = () => editor.close();
$('delete').onclick = async () => {
  if (!busy && confirm('Delete this task?') && await commit({id:editing},'Task deleted',true)) editor.close();
};
form.elements.title.oninput = () => form.elements.title.setCustomValidity('');
form.onsubmit = async event => {
  event.preventDefault();
  const task = Object.fromEntries([...new FormData(form)].map(([name,value]) => [name,value.trim()]));
  if (!task.title) {
    form.elements.title.setCustomValidity('Enter a task title.');
    form.reportValidity();
    return;
  }
  const completing = event.submitter === $('completeTask');
  task.status = completing ? doneStatus : Number(task.status);
  task.id = draftId;
  const message = completing ? 'Task completed and moved to Done' : editing ? 'Task updated' : 'Task added';
  const files = [...$('attachmentFiles').files];
  if (files.length > 25 || files.some(file => !file.size) ||
      files.reduce((total,file) => total+file.size,0) > 5*1024*1024) {
    $('attachmentStatus').textContent = 'Choose up to 25 nonempty files totaling 5 MB or less per save.';
    return;
  }
  if (await commit(task,message,false,files)) editor.close();
};
function encodeFile(file) {
  if (!uploadIds.has(file)) {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    uploadIds.set(file,Array.from(bytes,byte => byte.toString(16).padStart(2,'0')).join(''));
  }
  return new Promise((resolve,reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve({id:uploadIds.get(file),name:file.name,data:reader.result.split(',')[1]});
    reader.onerror = () => reject(new Error('Could not read '+file.name+'.'));
    reader.readAsDataURL(file);
  });
}
const imageTypes = {
  png:'image/png', jpg:'image/jpeg', jpeg:'image/jpeg', gif:'image/gif', webp:'image/webp',
  avif:'image/avif', heic:'image/heic', heif:'image/heif', tif:'image/tiff', tiff:'image/tiff'
};
const previewUrls = new Set();
let previewRequest;
function clearPreviews() {
  previewRequest?.abort();
  for (const url of previewUrls) URL.revokeObjectURL(url);
  previewUrls.clear();
}
editor.addEventListener('close', () => {
  if (!editor.open) clearPreviews();
});
function attachmentPath(taskId, fileId) {
  return '/boards/'+activeBoard+'/'+encodeURIComponent(taskId)+'/attachments/'+fileId;
}
function imageType(file) {
  return imageTypes[file.name.split('.').pop().toLowerCase()];
}
async function attachmentImage(taskId,file,type,signal,urls) {
  const blob = await api(attachmentPath(taskId,file.id),'GET',undefined,true,signal);
  signal.throwIfAborted();
  const url = URL.createObjectURL(blob.slice(0,blob.size,type));
  const image = new Image();
  image.src = url;
  image.alt = file.name;
  image.draggable = false;
  urls.add(url);
  try {
    await image.decode();
    signal.throwIfAborted();
    return image;
  } catch (error) {
    URL.revokeObjectURL(url);
    urls.delete(url);
    throw error;
  }
}
async function showImagePreview(container, taskId, file, type, signal) {
  try {
    const image = await attachmentImage(taskId,file,type,signal,previewUrls);
    if (!signal.aborted) container.replaceChildren(image);
  } catch {
    if (!signal.aborted) container.textContent = 'Preview unavailable. Download to view the image.';
  }
}
const coverUrls = new Set();
let coverRequest;
let coverObserver;
function clearBoardCovers() {
  coverObserver?.disconnect();
  coverRequest?.abort();
  for (const url of coverUrls) URL.revokeObjectURL(url);
  coverUrls.clear();
}
async function showCardCover(card,task,signal) {
  for (const file of task.attachments ?? []) {
    const type = imageType(file);
    if (!type) continue;
    try {
      const image = await attachmentImage(task.id,file,type,signal,coverUrls);
      if (!signal.aborted) {
        const cover = card.querySelector('.card-cover');
        cover.replaceChildren(image);
        cover.hidden = false;
      }
      return;
    } catch {
      if (signal.aborted) return;
    }
  }
}
function loadBoardCovers(visible) {
  const withImages = new Map(visible.filter(task => task.attachments?.some(imageType))
    .map(task => [task.id,task]));
  if (!withImages.size) return;
  coverRequest = new AbortController();
  const {signal} = coverRequest;
  coverObserver = new IntersectionObserver((entries,observer) => {
    if (signal.aborted) return;
    for (const {isIntersecting,target} of entries) {
      if (!isIntersecting) continue;
      observer.unobserve(target);
      showCardCover(target,withImages.get(target.dataset.id),signal);
    }
  },{rootMargin:'180px'});
  for (const card of board.querySelectorAll('.card')) {
    if (withImages.has(card.dataset.id)) coverObserver.observe(card);
  }
}
function showAttachments(task) {
  clearPreviews();
  previewRequest = new AbortController();
  const attachments = task?.attachments ?? [];
  const list = $('attachmentList');
  list.hidden = !attachments.length;
  list.replaceChildren();
  for (const file of attachments) {
    const item = document.createElement('li');
    const type = imageType(file);
    if (type) {
      const preview = document.createElement('div');
      preview.className = 'attachment-preview';
      preview.textContent = 'Loading image…';
      item.append(preview);
      showImagePreview(preview,task.id,file,type,previewRequest.signal);
    }
    item.insertAdjacentHTML('beforeend','<button type="button" data-download="'+escape(file.id)+'"><span>Download '+
      escape(file.name)+'</span><small>'+Math.ceil(file.size/1024)+' KB</small></button>');
    list.append(item);
  }
}
$('attachmentFiles').onchange = () => { $('attachmentStatus').textContent = ''; };
$('attachmentList').onclick = async event => {
  const button = event.target.closest('[data-download]');
  if (!button) return;
  const task = tasks.find(item => item.id === editing);
  const file = task?.attachments?.find(item => item.id === button.dataset.download);
  if (!file) return;
  const path = attachmentPath(task.id,file.id);
  button.disabled = true;
  try {
    const blob = await api(path,'GET',undefined,true);
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = file.name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url),30000);
  } catch (error) {
    $('attachmentStatus').textContent = error.message;
  } finally {
    button.disabled = false;
  }
};
document.querySelector('aside').onclick = event => {
  const button = event.target.closest('[data-project]');
  if (button) {
    if (!$('assetSection').hidden) closeAssets();
    setProject(button.dataset.project);
  }
};
$('projectFilter').onchange = event => setProject(event.target.value);
$('priorityFilter').onchange = render;
$('search').oninput = render;
$('boardView').onclick = () => { view = 'board'; render(); };
$('listView').onclick = () => { view = 'list'; render(); };
document.addEventListener('keydown',event => {
  if (event.key === '/' && !editor.open && !event.target.closest('input,textarea,select')) {
    event.preventDefault();
    ($('assetSection').hidden ? $('search') : $('assetSearch')).focus();
  }
});
board.onclick = event => {
  const shift = event.target.closest('[data-shift]');
  const date = event.target.closest('[data-date]');
  if (shift) changeMonth(shift.dataset.shift);
  if (date) openEditor(null,0,date.dataset.date);
  const add = event.target.closest('[data-add]');
  const item = event.target.closest('[data-id]');
  if (add) openEditor(null,Number(add.dataset.add));
  if (item) openEditor(tasks.find(task => task.id === item.dataset.id));
};
board.onkeydown = event => {
  if (event.target.matches('.card') && ['Enter',' '].includes(event.key)) {
    event.preventDefault();
    event.target.click();
  }
};
function clearDrag() {
  dragged = null;
  board.querySelectorAll('.over').forEach(column => column.classList.remove('over'));
}
board.ondragstart = event => {
  const item = event.target.closest('[data-id]');
  if (!item) return;
  dragged = item.dataset.id;
  event.dataTransfer.setData('text/plain',dragged);
  event.dataTransfer.effectAllowed = 'move';
};
board.ondragover = event => {
  const target = event.target.closest('.column');
  if (!dragged || !target) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = 'move';
  board.querySelectorAll('.column').forEach(column => column.classList.toggle('over',column === target));
};
board.ondragleave = event => {
  const column = event.target.closest('.column');
  if (column && !column.contains(event.relatedTarget)) column.classList.remove('over');
};
board.ondragend = clearDrag;
board.ondrop = event => {
  const column = event.target.closest('.column');
  if (!dragged || !column) return;
  event.preventDefault();
  const id = dragged;
  const status = Number(column.dataset.status);
  clearDrag();
  const task = tasks.find(item => item.id === id);
  if (task && task.status !== status) {
    commit({...task,status},'Moved to '+stages[status][0]);
  }
};
function renderCalendar(visible) {
  const first = new Date(month+'-01T12:00:00Z');
  const title = first.toLocaleDateString('en-US',{month:'long',year:'numeric',timeZone:'UTC'});
  const end = new Date(first);
  end.setUTCMonth(end.getUTCMonth()+1,0);
  const cells = Array.from({length:first.getUTCDay()},() => '<div class="day empty"></div>');
  for (let day=1;day<=end.getUTCDate();day++) {
    const date = month+'-'+String(day).padStart(2,'0');
    const entries = visible.filter(task => task.due === date).map(task =>
      '<button class="event" data-id="'+escape(task.id)+'" title="'+escape(task.title)+'">'+escape(task.title)+'</button>');
    for (const event of appointments?.events ?? []) {
      if (event.date === date) entries.push('<span class="event appointment">'+escape(event.time ? event.time+' · ' : '')+'Setmore appointment</span>');
    }
    cells.push('<div class="day"><button class="day-label '+(date === today ? 'today' : '')+'" data-date="'+date+'" aria-label="Add task for '+date+'">'+day+'</button>'+entries.join('')+'</div>');
  }
  while (cells.length % 7) cells.push('<div class="day empty"></div>');
  const weekdays = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(day => '<div class="weekday">'+day+'</div>');
  const status = activeBoard === 'management' ? 'Private management task due dates' :
    appointments?.error || (appointments ? (appointments.configured ? 'Setmore appointments · Antigua time' : 'Setmore calendar is ready to connect in management settings.') : 'Loading appointment calendar…');
  board.innerHTML = '<div class="calendar-head"><h2>'+escape(title)+'</h2><div class="calendar-controls">'+
    '<button data-shift="-1" aria-label="Previous month">‹</button><button data-shift="today">Today</button><button data-shift="1" aria-label="Next month">›</button></div></div>'+
    '<div class="calendar-scroll"><div class="calendar-grid">'+weekdays.concat(cells).join('')+'</div></div>'+
    '<div class="calendar-status" role="status">'+escape(status)+'</div>';
}
async function loadAppointments() {
  if (!role || activeBoard !== 'staff' || view !== 'calendar') return;
  const request = ++calendarRequest;
  appointments = null;
  render();
  try {
    const result = await api('/appointments/'+month);
    if (request === calendarRequest) appointments = result;
  } catch (error) {
    if (request === calendarRequest) appointments = {error:error.message};
  }
  if (request === calendarRequest && view === 'calendar') render();
}
function changeMonth(shift) {
  if (shift === 'today') month = today.slice(0,7);
  else {
    const next = new Date(month+'-01T12:00:00Z');
    next.setUTCMonth(next.getUTCMonth()+Number(shift));
    month = next.toISOString().slice(0,7);
  }
  appointments = null;
  render();
  loadAppointments();
}
$('calendarView').onclick = () => { view = 'calendar'; render(); loadAppointments(); };
$('boardPicker').onchange = async event => {
  appointments = null;
  calendarRequest++;
  await loadBoard(event.target.value);
  loadAppointments();
};
$('loginForm').onsubmit = async event => {
  event.preventDefault();
  const form = event.target;
  $('loginError').textContent = '';
  try {
    const result = await api('/login','POST',{code:form.elements.code.value});
    form.reset();
    rememberSession(result.token);
    setRole(result.role);
    loadAppointments();
  } catch (error) { $('loginError').textContent = error.message; }
};
$('logout').onclick = async () => {
  try { await api('/logout','POST',{}); setRole(''); } catch (error) { notify(error.message); }
};
$('importTasks').onclick = async () => {
  if (busy || activeBoard !== 'staff') return;
  if (!confirm('Copy your previous browser tasks to the shared Staff Board? Staff and management can see them.')) return;
  $('importTasks').disabled = true;
  try {
    for (const task of [...legacy]) {
      if (!role || activeBoard !== 'staff' || !await commit({...task,id:'legacy-'+task.id},'Previous task imported')) break;
      legacy = legacy.filter(item => item.id !== task.id);
    }
    if (!legacy.length) localStorage.removeItem(key);
  } finally {
    $('importTasks').disabled = false;
    render();
  }
};
const settings = $('settings');
const integrationForm = $('integrationForm');
$('settingsButton').onclick = async () => {
  integrationForm.reset();
  $('integrationStatus').textContent = 'Checking connection…';
  settings.showModal();
  try {
    const result = await api('/integration');
    $('integrationStatus').textContent = result.configured ? 'Calendar address saved.' : 'No calendar connected.';
    $('disconnect').hidden = !result.configured;
  } catch (error) { $('integrationStatus').textContent = error.message; }
};
async function saveIntegration(url) {
  $('integrationStatus').textContent = 'Saving…';
  try {
    await api('/integration','PUT',{url});
    integrationForm.reset();
    $('disconnect').hidden = !url;
    if (!url) {
      $('integrationStatus').textContent = 'Calendar disconnected.';
    } else {
      const result = await api('/appointments/'+month);
      $('integrationStatus').textContent = result.configured ? 'Calendar connected.' : 'No calendar connected.';
    }
    loadAppointments();
  } catch (error) { $('integrationStatus').textContent = error.message; }
}
integrationForm.onsubmit = event => {
  event.preventDefault();
  saveIntegration(integrationForm.elements.url.value.trim());
};
$('disconnect').onclick = () => saveIntegration('');
$('closeSettings').onclick = () => settings.close();
const customerDialog = $('customerDialog');
const customerForm = $('customerForm');
const customerConnectionForm = $('customerConnectionForm');
let customerConnected = false;
let customerBusy = false;
function updateCustomerControls() {
  $('customerFields').disabled = !customerConnected || customerBusy;
  for (const control of customerConnectionForm.elements) control.disabled = customerBusy;
  $('disconnectCustomers').hidden = !customerConnected;
  $('customerConnectionLabel').textContent = customerConnected ? 'Setmore API connected' : 'Connect Setmore API';
}
function customerStatus(message,error = false) {
  $('customerStatus').textContent = message;
  $('customerStatus').classList.toggle('error',error);
}
async function customerRequest(action) {
  if (customerBusy) return;
  customerBusy = true;
  updateCustomerControls();
  try {
    await action();
  } catch (error) {
    customerStatus(error.message,true);
  } finally {
    customerBusy = false;
    updateCustomerControls();
  }
}
$('customersButton').onclick = () => {
  customerConnected = false;
  customerForm.reset();
  customerConnectionForm.reset();
  $('customerConnection').open = false;
  customerDialog.showModal();
  customerStatus('Checking connection…');
  customerRequest(async () => {
    const result = await api('/setmore/connection');
    customerConnected = result.connected;
    $('customerConnection').open = !customerConnected;
    customerStatus(customerConnected ? '' : 'Connect Setmore to add customers.');
  });
};
customerConnectionForm.onsubmit = event => {
  event.preventDefault();
  const token = customerConnectionForm.elements.token.value.trim();
  customerRequest(async () => {
    customerStatus('Connecting to Setmore…');
    const result = await api('/setmore/connection','PUT',{token});
    customerConnectionForm.reset();
    customerConnected = result.connected;
    $('customerConnection').open = false;
    customerStatus('Setmore connected.');
  });
};
$('disconnectCustomers').onclick = () => customerRequest(async () => {
  const result = await api('/setmore/connection','DELETE',{});
  customerConnected = result.connected;
  customerConnectionForm.reset();
  customerStatus('Setmore disconnected.');
});
customerForm.onsubmit = event => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(customerForm));
  customerRequest(async () => {
    customerStatus('Saving to Setmore…');
    await api('/setmore/customers','POST',data);
    customerForm.reset();
    customerStatus('Customer added to Setmore.');
  });
};
$('closeCustomers').onclick = () => {
  if (!customerBusy) customerDialog.close();
};
customerDialog.addEventListener('cancel',event => {
  if (customerBusy) event.preventDefault();
});
customerDialog.addEventListener('close',() => {
  customerForm.reset();
  customerConnectionForm.reset();
});

const assetEditor = $('assetEditor');
const assetForm = $('assetForm');
let assets = [];
let assetCategories = [];
const categoryEditor = $('categoryEditor');
const categoryForm = $('categoryForm');
const assetPhotoCache = new Map();
let assetDraftPhoto = '';
let removeAssetPhoto = false;
let assetRequest = 0;
let assetBusy = false;
let assetId = '';
function closeAssets() {
  assetRequest++;
  assets = [];
  assetCategories = [];
  renderAssetCategories();
  for (const entry of assetPhotoCache.values()) releaseAssetPhoto(entry);
  assetPhotoCache.clear();
  if (categoryEditor.open) categoryEditor.close();
  $('assetRows').replaceChildren();
  $('assetLocations').replaceChildren();
  $('assetSearch').value = '';
  $('assetLocationFilter').replaceChildren(new Option('All locations',''));
  $('assetSection').hidden = true;
  $('taskSection').hidden = false;
  $('search').closest('label').hidden = false;
  $('assetsButton').setAttribute('aria-pressed','false');
  if (assetEditor.open) assetEditor.close();
  assetForm.reset();
}
function renderAssetCategories() {
  $('assetCategories').replaceChildren(...assetCategories.map(name => new Option(name,name)));
}
function rememberCategory(name) {
  if (!assetCategories.includes(name)) {
    assetCategories.push(name);
    assetCategories.sort((a,b) => a.localeCompare(b));
    renderAssetCategories();
  }
}
function releaseAssetPhoto(entry) {
  entry.controller.abort();
  if (entry.url) URL.revokeObjectURL(entry.url);
}
function loadAssetPhoto(image, asset) {
  const key = asset.id+'/'+asset.photo;
  if (!assetPhotoCache.has(key)) {
    const controller = new AbortController();
    const entry = {controller};
    entry.ready = api('/assets/'+asset.id+'/photo','GET',undefined,true,controller.signal)
      .then(blob => {
        controller.signal.throwIfAborted();
        entry.url = URL.createObjectURL(blob);
        return entry.url;
      })
      .catch(() => {
        if (assetPhotoCache.get(key) === entry) assetPhotoCache.delete(key);
      });
    assetPhotoCache.set(key,entry);
  }
  assetPhotoCache.get(key).ready.then(url => {
    if (url && image.isConnected && image.dataset.photo === key) {
      image.src = url;
      image.hidden = false;
    }
  });
}
function clearAssetDraftPhoto() {
  if (assetDraftPhoto) URL.revokeObjectURL(assetDraftPhoto);
  assetDraftPhoto = '';
  const image = $('assetPhotoPreview');
  image.removeAttribute('src');
  delete image.dataset.photo;
  image.hidden = true;
}
assetEditor.addEventListener('close',() => {
  if (!assetEditor.open) clearAssetDraftPhoto();
});
function renderAssets() {
  const picker = $('assetLocationFilter');
  const location = picker.value;
  const locations = [...new Set(assets.map(asset => asset.location))].sort((a,b) => a.localeCompare(b));
  picker.replaceChildren(new Option('All locations',''),...locations.map(name => new Option(name,name)));
  if (locations.includes(location)) picker.value = location;
  $('assetLocations').replaceChildren(...locations.map(name => new Option(name,name)));
  const query = $('assetSearch').value.trim().toLowerCase();
  const matches = assets.filter(asset => (!picker.value || asset.location === picker.value) &&
    ['name','brand','category','location','serial','notes'].some(field => (asset[field] ?? '').toLowerCase().includes(query)));
  $('assetTable').hidden = !matches.length;
  $('assetState').hidden = Boolean(matches.length);
  $('assetState').textContent = assets.length ? 'No assets match your search.' : 'No assets yet. Add your first piece of equipment.';
  $('assetRows').innerHTML = matches.map(asset => '<tr><td><div class="asset-item">'+(asset.photo ? '<img class="asset-thumb" alt="" data-photo="'+escape(asset.id+'/'+asset.photo)+'" hidden>' : '')+'<strong>'+escape(asset.name)+
    '</strong></div></td><td>'+escape(asset.brand || '—')+'</td><td>'+escape(asset.category)+'</td><td class="asset-location">'+escape(asset.location)+
    '</td><td>'+escape(asset.serial || '—')+'</td><td><button data-asset="'+escape(asset.id)+
    '" aria-label="Edit '+escape(asset.name)+'">Edit</button></td></tr>').join('');
  const byPhoto = new Map(matches.filter(asset => asset.photo).map(asset => [asset.id+'/'+asset.photo,asset]));
  for (const image of $('assetRows').querySelectorAll('[data-photo]')) loadAssetPhoto(image,byPhoto.get(image.dataset.photo));
}
$('assetsButton').onclick = async () => {
  if (!$('assetSection').hidden) {
    closeAssets();
    render();
    return;
  }
  const request = ++assetRequest;
  $('assetSection').hidden = false;
  $('taskSection').hidden = true;
  $('search').closest('label').hidden = true;
  $('assetsButton').setAttribute('aria-pressed','true');
  $('crumbBoard').textContent = 'Asset Management';
  $('assetTable').hidden = true;
  $('assetState').hidden = false;
  $('assetState').textContent = 'Loading assets…';
  $('addAsset').disabled = true;
  $('addCategory').disabled = true;
  $('assetSearch').disabled = true;
  $('assetLocationFilter').disabled = true;
  try {
    const result = await api('/assets');
    if (request !== assetRequest) return;
    assets = result.assets;
    assetCategories = result.categories;
    renderAssetCategories();
    renderAssets();
  } catch (error) {
    if (request === assetRequest) $('assetState').textContent = error.message;
  } finally {
    if (request === assetRequest) {
      $('addAsset').disabled = false;
      $('addCategory').disabled = false;
      $('assetSearch').disabled = false;
      $('assetLocationFilter').disabled = false;
    }
  }
};
function editAsset(asset) {
  assetForm.reset();
  clearAssetDraftPhoto();
  removeAssetPhoto = false;
  $('removeAssetPhoto').hidden = !asset?.photo;
  assetId = asset?.id ?? (crypto.randomUUID?.() || Date.now().toString(36)+'-'+Math.random().toString(36).slice(2));
  $('assetEditorTitle').textContent = asset ? 'Edit asset' : 'Add asset';
  $('deleteAsset').hidden = !asset;
  $('assetError').textContent = '';
  for (const [field,value] of Object.entries(asset ?? {})) {
    if (assetForm.elements.namedItem(field)) assetForm.elements[field].value = value;
  }
  assetEditor.showModal();
  if (asset?.photo) {
    const image = $('assetPhotoPreview');
    image.dataset.photo = asset.id+'/'+asset.photo;
    loadAssetPhoto(image,asset);
  }
}
$('assetPhotoFile').onchange = () => {
  clearAssetDraftPhoto();
  const file = $('assetPhotoFile').files[0];
  if (!file) return;
  removeAssetPhoto = false;
  assetDraftPhoto = URL.createObjectURL(file);
  $('assetPhotoPreview').src = assetDraftPhoto;
  $('assetPhotoPreview').hidden = false;
  $('removeAssetPhoto').hidden = false;
};
$('removeAssetPhoto').onclick = () => {
  removeAssetPhoto = true;
  $('assetPhotoFile').value = '';
  clearAssetDraftPhoto();
  $('removeAssetPhoto').hidden = true;
};
$('addAsset').onclick = () => editAsset();
$('assetRows').onclick = event => {
  const button = event.target.closest('[data-asset]');
  if (button) editAsset(assets.find(asset => asset.id === button.dataset.asset));
};
$('assetSearch').oninput = renderAssets;
$('assetLocationFilter').onchange = renderAssets;
$('cancelAsset').onclick = () => { if (!assetBusy) assetEditor.close(); };
assetEditor.addEventListener('cancel',event => { if (assetBusy) event.preventDefault(); });
async function saveAsset(data, remove = false) {
  if (assetBusy) return;
  const request = assetRequest;
  const id = assetId;
  assetBusy = true;
  $('saveAsset').disabled = true;
  $('deleteAsset').disabled = true;
  $('assetError').textContent = '';
  try {
    if (!remove) {
      const file = $('assetPhotoFile').files[0];
      if (file) {
        if (!file.size || file.size > 5*1024*1024) throw new Error('Choose a photo up to 5 MB.');
        data.photo = (await encodeFile(file)).data;
      } else if (removeAssetPhoto) {
        data.photo = null;
      }
    }
    if (request !== assetRequest) return;
    const result = await api('/assets/'+id,remove ? 'DELETE' : 'PUT',data);
    if (request !== assetRequest) return;
    const previous = assets.find(asset => asset.id === id);
    if (previous?.photo && previous.photo !== result.asset?.photo) {
      const key = id+'/'+previous.photo;
      const entry = assetPhotoCache.get(key);
      if (entry) releaseAssetPhoto(entry);
      assetPhotoCache.delete(key);
    }
    if (!remove) rememberCategory(result.asset.category);
    const existing = Boolean(previous);
    assets = remove ? assets.filter(asset => asset.id !== id) :
      existing ? assets.map(asset => asset.id === id ? result.asset : asset) : [result.asset,...assets];
    assetEditor.close();
    renderAssets();
    notify(remove ? 'Asset deleted' : 'Asset saved');
  } catch (error) {
    if (request === assetRequest) $('assetError').textContent = error.message;
  } finally {
    assetBusy = false;
    $('saveAsset').disabled = false;
    $('deleteAsset').disabled = false;
  }
}
assetForm.onsubmit = event => {
  event.preventDefault();
  saveAsset(Object.fromEntries(new FormData(assetForm)));
};
$('deleteAsset').onclick = () => {
  if (confirm('Delete this asset from the inventory?')) saveAsset({},true);
};

$('addCategory').onclick = () => {
  categoryForm.reset();
  $('categoryError').textContent = '';
  categoryEditor.showModal();
};
$('cancelCategory').onclick = () => categoryEditor.close();
categoryForm.onsubmit = async event => {
  event.preventDefault();
  const submit = event.submitter;
  const request = assetRequest;
  submit.disabled = true;
  try {
    const result = await api('/asset-categories','POST',{name:categoryForm.elements.name.value.trim()});
    if (request !== assetRequest) return;
    rememberCategory(result.name);
    if (categoryEditor.open) categoryEditor.close();
    notify('Category available when adding or editing assets');
  } catch (error) {
    if (request === assetRequest) $('categoryError').textContent = error.message;
  } finally {
    submit.disabled = false;
  }
};

const assistantDialog = $('assistantDialog');
const assistantForm = $('assistantForm');
const assistantThread = $('assistantThread');
let assistantMessages = [];
let assistantRequest;
function closeAssistant() {
  assistantRequest?.abort();
  assistantRequest = null;
  assistantMessages = [];
  assistantForm.reset();
  renderAssistant();
  if (assistantDialog.open) assistantDialog.close();
  $('assistantButton').setAttribute('aria-expanded','false');
}
function renderAssistant() {
  assistantThread.hidden = !assistantMessages.length;
  assistantThread.replaceChildren(...assistantMessages.map(message => {
    const item = document.createElement('div');
    item.className = 'chat-message '+message.role;
    const label = document.createElement('strong');
    label.textContent = message.role === 'user' ? 'You' : 'AI Assistant';
    item.append(label,document.createTextNode(message.content));
    if (message.sources?.length) {
      const sources = document.createElement('small');
      sources.className = 'chat-sources';
      sources.textContent = 'Sources: '+message.sources.join(' · ');
      item.append(sources);
    }
    return item;
  }));
  assistantThread.scrollTop = assistantThread.scrollHeight;
}
$('assistantButton').onclick = async () => {
  if (assistantDialog.open) {
    closeAssistant();
    return;
  }
  const request = new AbortController();
  assistantRequest = request;
  assistantForm.hidden = true;
  $('assistantSend').disabled = false;
  $('assistantClear').disabled = false;
  assistantForm.elements.message.disabled = false;
  $('assistantStatus').textContent = 'Checking OpenAI connection…';
  assistantDialog.show();
  $('assistantButton').setAttribute('aria-expanded','true');
  try {
    const {configured} = await api('/assistant','GET',undefined,false,request.signal);
    if (request.signal.aborted) return;
    assistantForm.hidden = !configured;
    $('assistantStatus').textContent = configured ? '' : 'Chat is waiting for the OPENAI_API_KEY secret in the Cloud environment settings.';
    if (configured) assistantForm.elements.message.focus();
  } catch (error) {
    if (!request.signal.aborted) $('assistantStatus').textContent = error.message;
  }
};
$('assistantClear').onclick = () => {
  assistantMessages = [];
  assistantForm.reset();
  renderAssistant();
  $('assistantStatus').textContent = '';
  assistantForm.elements.message.focus();
};
$('assistantClose').onclick = () => {
  closeAssistant();
  $('assistantButton').focus();
};
assistantDialog.addEventListener('keydown',event => {
  if (event.key === 'Escape') {
    event.preventDefault();
    $('assistantClose').click();
  }
});
assistantForm.onsubmit = async event => {
  event.preventDefault();
  const input = assistantForm.elements.message;
  const message = input.value.trim();
  if (!message || $('assistantSend').disabled || !assistantRequest) return;
  const request = assistantRequest;
  const messages = [...assistantMessages.slice(-10).map(({role,content}) => ({role,content})),{role:'user',content:message}];
  const workspace = assistantForm.elements.workspace.checked;
  $('assistantSend').disabled = true;
  $('assistantClear').disabled = true;
  input.disabled = true;
  $('assistantStatus').textContent = 'Waiting for a reply…';
  try {
    const result = await api('/assistant','POST',{messages,workspace},false,request.signal);
    if (request.signal.aborted) return;
    assistantMessages = [...messages,{role:'assistant',content:result.text,sources:result.sources}];
    input.value = '';
    renderAssistant();
    $('assistantStatus').textContent = '';
  } catch (error) {
    if (!request.signal.aborted) $('assistantStatus').textContent = error.message;
  } finally {
    if (assistantRequest === request) {
      $('assistantSend').disabled = false;
      $('assistantClear').disabled = false;
      input.disabled = false;
      input.focus();
    }
  }
};

const synologyDialog = $('synologyDialog');
let synologyFolder = [];
let synologyRequest;
async function browseSynology(folder) {
  synologyRequest?.abort();
  const request = new AbortController();
  synologyRequest = request;
  $('synologyEntries').replaceChildren();
  $('synologyToolbar').hidden = true;
  $('synologyStatus').textContent = 'Loading folder…';
  try {
    const query = new URLSearchParams({path:folder.join('/')});
    const result = await api('/synology?'+query,'GET',undefined,false,request.signal);
    if (request.signal.aborted) return;
    if (!result.configured) {
      $('synologyStatus').textContent = 'Connect a shared folder by configuring its HTTPS WebDAV URL and read-only credentials on the server.';
      return;
    }
    synologyFolder = folder;
    $('synologyToolbar').hidden = false;
    $('synologyBack').disabled = !folder.length;
    $('synologyPath').textContent = folder.length ? folder.join(' / ') : 'Shared folder';
    $('synologyStatus').textContent = result.entries.length ? '' : 'This folder is empty.';
    for (const entry of result.entries) {
      const row = document.createElement('li');
      const button = document.createElement('button');
      button.className = 'nas-file';
      button.type = 'button';
      const label = document.createElement('span');
      label.textContent = entry.name;
      const action = document.createElement('small');
      action.textContent = entry.folder ? 'Open folder' : 'Download';
      button.append(label,action);
      button.onclick = () => {
        const target = [...folder,entry.name];
        if (entry.folder) browseSynology(target);
        else downloadSynology(target,button,request.signal);
      };
      row.append(button);
      $('synologyEntries').append(row);
    }
  } catch (error) {
    if (!request.signal.aborted) {
      $('synologyStatus').textContent = error.message;
      $('synologyToolbar').hidden = false;
      $('synologyBack').disabled = !folder.length;
      synologyFolder = folder;
      $('synologyPath').textContent = folder.length ? folder.join(' / ') : 'Shared folder';
    }
  }
}
async function downloadSynology(path, button, signal) {
  button.disabled = true;
  $('synologyStatus').textContent = 'Downloading '+path.at(-1)+'…';
  try {
    const query = new URLSearchParams({path:path.join('/')});
    const blob = await api('/synology/download?'+query,'GET',undefined,true,signal);
    if (signal.aborted) return;
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = path.at(-1);
    link.click();
    setTimeout(() => URL.revokeObjectURL(url),30000);
    $('synologyStatus').textContent = '';
  } catch (error) {
    if (!signal.aborted) $('synologyStatus').textContent = error.message;
  } finally {
    button.disabled = false;
  }
}
$('synologyButton').onclick = () => {
  synologyDialog.showModal();
  browseSynology([]);
};
$('synologyBack').onclick = () => browseSynology(synologyFolder.slice(0,-1));
$('synologyClose').onclick = () => synologyDialog.close();
synologyDialog.addEventListener('close',() => {
  synologyRequest?.abort();
  $('synologyEntries').replaceChildren();
});

api('/session').then(result => { setRole(result.role); loadAppointments(); })
  .catch(error => $('loginError').textContent = error.message);
