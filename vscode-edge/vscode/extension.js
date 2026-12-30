'use strict';

const vscode = require('vscode');
const api = require('./api.js');
const REGIONS = [
  {label:'International',description:'api.superbed.cc', value:'international'},
  {label:'China mainland',description:'api.superbed.cn', value:'china'}
];
const REGION_KEY = 'superbed.region';
const FOLDER_KEY = 'superbed.folder.';
const KEY = 'superbed.apiKey.';
let activeUpload = false;
let settingsBusy = false;

async function chooseRegion(placeholder) {
  return (await vscode.window.showQuickPick(REGIONS,{placeHolder:placeholder,ignoreFocusOut:true}))?.value;
}

async function configure(context) {
  if (settingsBusy) return;
  settingsBusy = true;
  try {
  const region = await chooseRegion('Choose your Superbed account region');
  if (!region) return;
  const key = await vscode.window.showInputBox({
    title:'Superbed API key', prompt:'Enter the API key for this region (not a password). It is stored in the editor secret store.',
    password:true, ignoreFocusOut:true, validateInput: v => !v.trim() || /[\r\n]/.test(v) ? 'Enter a valid API key.' : undefined
  });
  if (key === undefined) return;
  const folderId = await vscode.window.showInputBox({
    title:'Target Superbed folder (optional)', prompt:'Leave blank to upload to the root folder, or enter a folder UUID.',
    value:context.globalState.get(FOLDER_KEY+region,''),
    validateInput: v => v.trim() && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v.trim()) ? 'Enter a folder UUID or leave empty.' : undefined
  });
  if (folderId === undefined) return;
  await context.secrets.store(KEY + region,key.trim());
  await context.globalState.update(REGION_KEY,region);
  await context.globalState.update(FOLDER_KEY + region,folderId.trim());
  vscode.window.showInformationMessage('Superbed settings saved. Use an upload command to send selected images.');
  } finally { settingsBusy = false; }
}

async function clearKey(context) {
  if (settingsBusy) return;
  settingsBusy = true;
  try {
  const region = await chooseRegion('Forget the locally stored API key for a region');
  if (!region) return;
  await context.secrets.delete(KEY + region);
  vscode.window.showInformationMessage('The selected region API key was removed from the editor secret store.');
  } finally { settingsBusy = false; }
}

function selectedEditor() {
  const editor = vscode.window.activeTextEditor;
  if (!editor || !['markdown','mdx'].includes(editor.document.languageId)) return null;
  return {editor,document:editor.document,version:editor.document.version,selection:editor.selection};
}

async function uploadCommand(context, insert) {
  if (activeUpload || settingsBusy) { vscode.window.showWarningMessage('Another Superbed upload is active. Wait for it to finish.'); return; }
  activeUpload = true;
  try {
    const destination = insert ? selectedEditor() : null;
    if (insert && !destination) {
      vscode.window.showWarningMessage('Open a Markdown or MDX editor, or use Superbed: Upload Images and Copy Markdown.');
      return;
    }
    const region = context.globalState.get(REGION_KEY);
    const folderId = context.globalState.get(FOLDER_KEY+region,'');
    const key = region && await context.secrets.get(KEY + region);
    if (!key) {
      const choice = await vscode.window.showInformationMessage('Configure a Superbed API key first. API access requires an eligible subscription.','Configure', 'API setup guide');
      if (choice === 'Configure') await configure(context);
      if (choice === 'API setup guide') await setupGuide();
      return;
    }
    const uris = await vscode.window.showOpenDialog({title:'Choose images to upload to Superbed',canSelectMany:true,canSelectFiles:true,canSelectFolders:false,filters:{'Images':Object.keys(api.TYPES)}});
    if (!uris?.length) return;
    if (uris.length > api.MAX_FILES) {
      vscode.window.showWarningMessage('Select at most '+api.MAX_FILES+' images per command.');
      return;
    }
    const approval = await vscode.window.showWarningMessage(
      'Send '+uris.length+' selected image(s) to Superbed ('+REGIONS.find(r=>r.value===region)?.label+')? The resulting URLs can be publicly accessible.',
      {modal:true}, 'Upload selected images');
    if (approval !== 'Upload selected images') return;
    const outcome = await vscode.window.withProgress({location:vscode.ProgressLocation.Notification,title:'Superbed upload',cancellable:true},async(progress,token)=>{
      const controller = new AbortController();
      const cancel = token.onCancellationRequested(()=>controller.abort());
      const results = [], errors = [];
      try {
        for (const [index,uri] of uris.entries()) {
          if (token.isCancellationRequested) break;
          progress.report({message:'Image '+(index+1)+' of '+uris.length,increment:100/uris.length});
          try {
            // Read only the individual file selected in the picker, and bound it before reading.
            const stat = await vscode.workspace.fs.stat(uri);
            if (!(stat.type & vscode.FileType.File) || !stat.size || stat.size > api.MAX_BYTES) throw new Error('Image must be between 1 byte and 32 MiB.');
            const filename = api.safeName(uri.path);
            const bytes = await vscode.workspace.fs.readFile(uri);
            if (token.isCancellationRequested) break;
            results.push(await api.upload({region,apiKey:key,name:filename,bytes,folderId,signal:controller.signal}));
          } catch (err) {
            if (token.isCancellationRequested) break;
            // Don't propagate SDK errors, file paths, secret values, or server response bodies.
            errors.push('Image '+(index+1)+': '+(err instanceof Error && /^(Image |Unsupported image|API access|Upload limit|Superbed |Invalid |Folder ID)/.test(err.message) ? err.message : 'Could not read or upload the selected image.'));
          }
        }
      } finally { cancel.dispose(); }
      return {results,errors,cancelled:token.isCancellationRequested};
    });
    const lines = outcome.results.map(r=>api.md(r.name,r.url)).join('\n');
    if (lines) {
      if (!insert) {
        await vscode.env.clipboard.writeText(lines);
        vscode.window.showInformationMessage('Copied '+outcome.results.length+' image link(s).');
      } else {
        const editor = destination.editor;
        let inserted = false;
        if (vscode.window.activeTextEditor === editor && editor.document === destination.document &&
            editor.document.version === destination.version && editor.selection.isEqual(destination.selection) && !editor.document.isClosed) {
          // Insert at the selected cursor; never replace existing text or act on a different editor.
          inserted = await editor.edit(builder=>builder.insert(destination.selection.active,lines));
        }
        if (!inserted) {
          const choice = await vscode.window.showInformationMessage('The editor changed while uploading. No content was modified.','Copy uploaded links');
          if (choice === 'Copy uploaded links') await vscode.env.clipboard.writeText(lines);
        }
      }
    }
    if (outcome.errors.length || outcome.cancelled) {
      const brief = outcome.errors.slice(0,3).join('\n');
      vscode.window.showWarningMessage('Superbed: '+outcome.results.length+' succeeded; '+outcome.errors.length+' failed'+(outcome.cancelled?' (cancelled)':'')+'. '+brief);
    }
  } finally { activeUpload = false; }
}
async function setupGuide() {
  await vscode.env.openExternal(vscode.Uri.parse('https://www.superbed.cn/help?utm_source=vscode&utm_medium=extension&utm_campaign=api_setup'));
}
function activate(context) {
  for (const [id, fn] of [
    ['superbed.configure',()=>{if (!activeUpload) return configure(context); vscode.window.showWarningMessage('Wait for the upload to finish before changing settings.');}],
    ['superbed.openSetupGuide',setupGuide],
    ['superbed.clearApiKey',()=>{if (!activeUpload) return clearKey(context); vscode.window.showWarningMessage('Wait for the upload to finish before forgetting an API key.');}],
    ['superbed.uploadAndInsert',()=>uploadCommand(context,true)],
    ['superbed.uploadAndCopy',()=>uploadCommand(context,false)]
  ]) context.subscriptions.push(vscode.commands.registerCommand(id,async()=>{
    try { await fn(); } catch { vscode.window.showErrorMessage('Superbed could not complete the action. Check settings and try again.'); }
  }));
}
function deactivate() {}
module.exports = {activate,deactivate};
