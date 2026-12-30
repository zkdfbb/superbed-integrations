// Open a dedicated extension tab; no permission to inspect existing tabs is needed.
chrome.action.onClicked.addListener(() => {
  chrome.tabs.create({url:chrome.runtime.getURL('uploader.html')});
});
