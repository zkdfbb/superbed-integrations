# Superbed integrations

Free, open-source client-side integrations for [Superbed](https://www.superbed.cn/) image hosting. Superbed's API requires an eligible paid service plan; no plugin subscription or separate developer fee is charged here. Source code is separate from Superbed's private backend.

**Development preview.** Installation packages and marketplace submissions are prepared independently. A repository or package appearing here is not proof that its official marketplace review has completed. Check each README for supported versions, setup, and limits.

- [WordPress / WooCommerce](wordpress/) — selected media upload and reversible remote image delivery.
- [Strapi](strapi/) — upload provider.
- [VS Code and Edge](vscode-edge/) — selected local image upload (fixed international API).
- [Firefox](firefox/extension/) — unsigned development preview of the selected-image uploader; AMO review/signing pending.
- [Raycast](raycast/) — source preview for explicit local image upload; publisher author placeholder and native-host validation pending.
- [Medusa, Nuxt, Astro, Payload](commerce-frameworks/packages/) — file storage and image CDN adapters. Medusa uses the fixed international API; Payload allows explicit international (default) or China selection.
- [Obsidian](https://github.com/zkdfbb/superbed-obsidian) — native Markdown image upload.

Each package has its own LICENSE file (MIT or GPL as applicable). The client integrations do not bundle the Superbed service. Do not commit API keys, local configuration, customer images or private vault content. See the service [terms](https://www.superbed.cn/terms) and [privacy policy](https://www.superbed.cn/privacy).


## Browser test setup

API and mocked editor tests run with Node 22+. For optional DOM tests, install
`jsdom@27.4.0` in a temporary test directory and point `NODE_PATH` to that
directory's node_modules before running `node vscode-edge/tests/edge-dom.cjs`
or `node firefox/tests/firefox-dom.cjs`. The optional Firefox runtime test
requires Selenium, a disposable Firefox/Geckodriver environment, and the
unsigned test ZIP via `FIREFOX_BIN`, `GECKODRIVER_BIN` and `FIREFOX_TEST_ZIP`.
Use synthetic inputs only. Marketplace acceptance and native host testing are
separate from source previews.
