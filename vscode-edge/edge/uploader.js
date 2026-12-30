'use strict';
const $ = id => document.getElementById(id);
const api = globalThis.SuperbedAPI;
const fields = ['region','key','save','forget','folder','files','clear'];
const keyName = region => 'key.' + region;
const session = chrome.storage.session;
let queue = [];
let results = [];
let busy = false;
let settingsBusy = true;
let controller = null;
let generation = 0;
function status(value) { $('status').textContent = value; }
function secureSettings() {
  const region = $('region').value;
  return {region,folderId:$('folder').value.trim()};
}
async function updateKeyState() {
  const region = $('region').value;
  const seq = ++generation;
  settingsBusy = true;
  $('key').value = '';
  $('folder').value = '';
  $('keyInfo').textContent = 'Loading region settings…';
  syncControls();
  try {
    const stored = await session.get([keyName(region),'folder.'+region]);
    if (seq !== generation) return;
    $('folder').value = stored['folder.'+region] || '';
    $('keyInfo').textContent = (stored[keyName(region)]?'API key saved for this session. ':'No API key saved for this region. ')+'The browser clears session storage on restart.';
    settingsBusy = false;
    syncControls();
  } catch (err) {
    if (seq === generation) { $('keyInfo').textContent = 'Region settings could not be loaded. Reload this page to retry.'; }
    throw err;
  }
}
async function saveKey() {
  const {region, folderId} = secureSettings();
  const value = $('key').value.trim();
  if (folderId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(folderId)) {
    status('Enter a folder UUID or leave it blank.'); return;
  }
  if (/\s/.test(value)) {status('Enter a valid API key.');return;}
  if (busy || settingsBusy) return;
  settingsBusy = true; syncControls();
  try {
  const stored = await session.get(keyName(region));
  if (!value && !stored[keyName(region)]) {status('Enter your API key first.');settingsBusy=false;syncControls();return;}
  const updates = {region, ['folder.'+region]:folderId};
  if (value) updates[keyName(region)] = value;
  await session.set(updates);
  await updateKeyState();
  status('Service settings saved for this browser session.');
  } catch (err) { $('key').value=''; $('folder').value=''; $('keyInfo').textContent='Settings could not be loaded or saved. Reload this page to retry.'; throw err; }
}
async function forgetKey() {
  if (busy || settingsBusy) return;
  settingsBusy = true; syncControls();
  try {
  await session.remove(keyName($('region').value));
  await updateKeyState();
  status('The selected region API key was forgotten.');
  } catch (err) { $('key').value=''; $('folder').value=''; $('keyInfo').textContent='Settings could not be loaded or saved. Reload this page to retry.'; throw err; }
}
function drawQueue() {
  $('queue').replaceChildren();
  for (const [index,file] of queue.entries()) {
    const li = document.createElement('li');
    li.append(document.createTextNode(file.name+' ('+Math.ceil(file.size/1024)+' KiB)'));
    const button = document.createElement('button');
    button.textContent = 'Remove'; button.className='secondary';button.type='button';button.disabled=busy || settingsBusy;
    button.setAttribute('aria-label','Remove image '+(index+1));
    button.addEventListener('click',()=>{if(!busy&&!settingsBusy){queue.splice(index,1);drawQueue();}});
    li.append(button); $('queue').append(li);
  }
  $('queueStatus').textContent = queue.length?queue.length+' selected (max '+api.MAX_FILES+').':'No images selected.';
  $('upload').disabled = busy || settingsBusy || queue.length===0;
}
function addFiles(fileList) {
  if (busy || settingsBusy) return;
  const rejected = [];
  for (const file of Array.from(fileList)) {
    try {
      api.safeName(file.name);
      if (!file.size || file.size > api.MAX_BYTES) throw new Error('Image size exceeds 32 MiB or is empty.');
      if (queue.length >= api.MAX_FILES) throw new Error('At most '+api.MAX_FILES+' images.');
      queue.push(file);
    } catch (err) {rejected.push(err.message);}
  }
  drawQueue();
  if(rejected.length) status(rejected.length+' file(s) skipped: '+rejected[0]);
}
function renderOutput() {
  const format = $('format').value;
  $('output').value = results.map(r=>{
    if(format==='markdown') return api.md(r.name,r.url);
    if(format==='html') return api.html(r.name,r.url);
    // Escape bracket delimiters for BBCode, where square brackets are syntax.
    if(format==='ubb') return '[img]'+r.url.replace(/\[/g,'%5B').replace(/\]/g,'%5D')+'[/img]';
    return r.url;
  }).join('\n');
  $('copy').disabled = !results.length;
}
function syncControls() {
  for (const id of fields) $(id).disabled=busy || settingsBusy;
  $('cancel').disabled=!busy;
  drawQueue();
}
function setBusy(value) { busy=value; syncControls(); }
async function uploadAll() {
  if (busy || settingsBusy || !queue.length) return;
  setBusy(true);
  const {region,folderId} = secureSettings();
  let stored;
  try {
    stored = await session.get(keyName(region));
    const key = stored[keyName(region)];
    if (!key) {status('Save your API key first.');return;}
    if ($('key').value.trim()) {status('Save the new API key before uploading.');return;}
    if (folderId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(folderId)) {status('Enter a folder UUID or leave it empty.');return;}
    // Explicit Upload button is the only trigger. No drop/paste handlers call this method.
    controller = new AbortController();
    results=[];
    renderOutput();
    const failures=[],remaining=[];
    const selected = [...queue];
    for(let i=0;i<selected.length;i++){
      const file=selected[i];
      if(controller.signal.aborted){remaining.push(...selected.slice(i));break;}
      status('Uploading image '+(i+1)+' of '+selected.length+'…');
      try {
        const bytes=await file.arrayBuffer();
        if(controller.signal.aborted){remaining.push(...selected.slice(i));break;}
        const result=await api.upload({region,apiKey:key,name:file.name,bytes,folderId,signal:controller.signal});
        results.push(result);
        renderOutput();
      } catch(err) {
        failures.push('Image '+(i+1)+': '+(err instanceof Error && /^(Image |Unsupported image|API access|Upload limit|Superbed |Invalid |Folder ID|Upload cancelled)/.test(err.message) ? err.message : 'Upload could not be confirmed.'));
      }
    }
    queue=remaining; // Clear attempted files even on failure; explicit selection is required to retry.
    const msg=results.length+' uploaded; '+failures.length+' failed.'+(controller.signal.aborted?' Cancelled.':'');
    status(msg+(failures.length?'\n'+failures.slice(0,3).join('\n'):''));
  } catch {status('Upload setup failed. Check your service settings.');}
  finally {controller=null;setBusy(false);}
}
function wire() {
  $('region').addEventListener('change',()=>updateKeyState().catch(()=>status('Could not read service settings.')));
  $('save').addEventListener('click',()=>saveKey().catch(()=>status('Could not save settings.')));
  $('forget').addEventListener('click',()=>forgetKey().catch(()=>status('Could not forget key.')));
  $('files').addEventListener('change',event=>{addFiles(event.target.files);event.target.value='';});
  $('drop').addEventListener('dragover',event=>{event.preventDefault();$('drop').classList.add('drag');});
  $('drop').addEventListener('dragleave',()=>$('drop').classList.remove('drag'));
  $('drop').addEventListener('drop',event=>{event.preventDefault();$('drop').classList.remove('drag');addFiles(event.dataTransfer.files);});
  $('drop').addEventListener('paste',e=>{const fs=e.clipboardData?.files;if(fs?.length){e.preventDefault();addFiles(fs);}});
  $('clear').addEventListener('click',()=>{if(!busy&&!settingsBusy){queue=[];drawQueue();status('Selection cleared.');}});
  $('format').addEventListener('change',renderOutput);
  $('upload').addEventListener('click',uploadAll);
  $('cancel').addEventListener('click',()=>controller?.abort());
  $('copy').addEventListener('click',async()=>{
    try{await navigator.clipboard.writeText($('output').value);status('Copied links.');}
    catch{ $('output').focus();$('output').select();status('Select and copy the links from the output box.'); }
  });
}
(async()=> {
  wire();syncControls();
  try{
    const stored=await session.get('region');
    if(Object.hasOwn(api.ENDPOINTS,stored.region)) $('region').value=stored.region;
    await updateKeyState();
  }catch{status('Browser session storage unavailable; settings could not be loaded.');}
})();
