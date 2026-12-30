# Superbed Image Uploader

Send selected local images directly to [Superbed](https://www.superbed.cn/) from the editor's Command Palette, then insert or copy Markdown image references. No PicGo installation, clipboard-reading, or workspace indexing is required.

## Setup
1. Create or use your Superbed account. API access requires an eligible subscription; the editor extension is free.
2. Open the Command Palette and select **Superbed: Configure Service**.
3. Enter the API key for the fixed API endpoint `https://api.superbed.cc/api/v1/upload/`, and optionally enter your destination folder UUID.
4. Your API key is saved using VS Code SecretStorage. Old region-specific credentials are ignored, requiring a fresh key. Use **Superbed: Forget API Key** to remove the active and legacy credentials.

## Use
- In a Markdown or MDX editor, run **Superbed: Upload Images and Insert Markdown** and select one or more files. Confirm their transfer. Links are inserted at the original cursor if the original editor did not change. Existing text is not replaced.
- To use the links elsewhere, run **Superbed: Upload Images and Copy Markdown**. This writes Markdown links to your clipboard.
- The extension accepts PNG, JPEG, GIF, WebP, AVIF, BMP and TIFF images; up to 30 individually selected files per command and 32 MiB per image in the extension. Your plan or API may impose additional limits.
- A failed upload is not retried silently. Cancelled or unconfirmed requests may have reached the server; check your account before retrying.

## Privacy and service
Only files explicitly selected and confirmed for upload are sent over HTTPS to the fixed Superbed API at `https://api.superbed.cc/api/v1/upload/`. Image contents, file basenames and the optional folder UUID are transmitted with the account API key. Returned URLs are kept exactly as supplied by the API, with Markdown syntax escaping only. Result links can be public. Do not upload private content. The extension has no telemetry, automatically reads no clipboard content, and never scans or deletes local images. No third-party runtime dependencies. The API key is not added to links or logs.
- [API documentation](https://www.superbed.cn/help)
- [Privacy policy](https://www.superbed.cn/privacy)
- [Terms](https://www.superbed.cn/terms)
- Support: support@superbed.cn

Desktop VS Code 1.96+ or a compatible desktop editor required. Visual Studio Code Web and virtual workspaces are not supported.
