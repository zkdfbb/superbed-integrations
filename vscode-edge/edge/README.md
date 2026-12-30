# Superbed Image Uploader (Microsoft Edge)
Free extension with direct upload to your own Superbed account. API access requires an eligible Superbed subscription.

Open the extension from the Edge toolbar. Choose International or China mainland, enter your API key, select Save for session, and optionally enter a folder UUID. The key is kept in browser session storage, cleared on browser restart. Keys are separate per region. No sync or permanent credential storage is used. Forget key removes the selected region key.

Choose, drop, or paste image files into the dedicated uploader page. Only clicking Upload selected images sends the files to the selected service. A file can be up to 32 MiB; up to 30 per command. Supports PNG, JPEG, GIF, WebP, AVIF, BMP, TIFF. Server plan limits still apply. Copy direct URLs, Markdown, HTML or BBCode. No automated retry and no background upload.

The extension does not inspect browsing history or web pages, read clipboard contents outside user-initiated paste, scan folders, remove local files, or delete remote assets. The only requested browser permission is storage, with host access restricted to the two Superbed HTTPS API hosts. Image bytes, basenames, optional folder UUID and the region-specific API key go directly to the selected Superbed API; image links may be public. No telemetry or third-party runtime scripts.

[API help](https://www.superbed.cn/help) · [Terms](https://www.superbed.cn/terms) · [Privacy](https://www.superbed.cn/privacy). Support: support@superbed.cn.
