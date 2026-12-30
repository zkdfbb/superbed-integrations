# Superbed Image Uploader (Firefox)
Free extension with direct upload to your own Superbed account. Firefox 142 or later (desktop). API access requires an eligible Superbed subscription.

Open the extension from the Firefox toolbar. Enter your API key for api.superbed.cc, select Save for session, and optionally enter a folder UUID. The key is kept in browser session storage, cleared on browser restart. A fresh key is required; old region-specific keys are not reused. No sync or permanent credential storage is used. Forget key removes the CC key and unused legacy keys.

Choose, drop, or paste image files into the dedicated uploader page. Only clicking Upload selected images sends the files to the fixed Superbed HTTPS service at api.superbed.cc. A file can be up to 32 MiB; up to 30 per command. Supports PNG, JPEG, GIF, WebP, AVIF, BMP, TIFF. Server plan limits still apply. Copy direct URLs, Markdown, HTML or BBCode. No automated retry and no background upload.

The extension does not inspect browsing history or web pages, read clipboard contents outside user-initiated paste, scan folders, remove local files, or delete remote assets. The only requested browser permission is storage, with host access restricted to the single Superbed HTTPS API host api.superbed.cc. Image bytes (including embedded metadata), basenames, optional folder UUID and the CC API key go directly to https://api.superbed.cc/api/v1/upload/; image links may be public. Returned URLs are kept exactly as supplied by the API, with only syntax escaping for formatted outputs. No telemetry or third-party runtime scripts. The data-use declaration covers authentication and selected user images (which may include personally identifying or website content).

[API help](https://www.superbed.cn/help) · [Terms](https://www.superbed.cn/terms) · [Privacy](https://www.superbed.cn/privacy). Support: support@superbed.cn.
