'use strict';
// Open a dedicated extension tab without inspecting open tabs or their content.
browser.action.onClicked.addListener(() => browser.tabs.create({url:browser.runtime.getURL('uploader.html')}));
