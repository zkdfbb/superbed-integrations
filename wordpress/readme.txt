=== Superbed Image Hosting ===
Contributors: superbed
Tags: image hosting, media, cdn, product images, image upload
Requires at least: 6.5
Tested up to: 7.2
Requires PHP: 7.4
Stable tag: 2.0.0
License: GPLv2 or later
License URI: https://www.gnu.org/licenses/gpl-2.0.html

Upload selected Media Library images to Superbed, copy their direct links, and optionally serve selected attachments from the hosted originals.

== Description ==

Superbed Image Hosting integrates the Superbed image-hosting service with the WordPress Media Library. Select specific existing images, upload them to your Superbed account, and copy their returned HTTPS URLs. Optionally switch URL delivery for those selected attachments. Local files remain on your WordPress server, and you can revert delivery at any time.

* Choose the international or China mainland service endpoint.
* Upload selected JPEG, PNG, GIF, WebP, or AVIF images, one at a time, up to 10 MiB each.
* Use a Superbed folder UUID to keep images organized.
* Copy hosted links to use in the block editor, product catalog spreadsheets, or other sites.
* Optionally serve selected WordPress attachments from the hosted original URL. No bulk rewriting of post HTML, automatic remote deletion, or local file deletion.
* API keys are saved separately for each region as non-autoloaded WordPress options and used only server-side. Protect your WordPress database and restrict administrators.

The plugin works with standard image attachments. For WooCommerce, select product images in the normal Media Library and enable hosted URLs for the selected attachments if appropriate. Existing hard-coded content URLs are not replaced. This version delivers the original hosted image rather than reconstructing remote responsive thumbnails. Check your theme's product gallery after enabling delivery. No claim is made of compatibility with every theme or media-offload plugin.

= External service =

This is a free plugin for the Superbed external image-hosting service, which requires a Superbed account and an API-enabled paid plan (see the current service pricing). You provide your own API key. This service stores and serves the images you choose; it is not a remote license checker for local plugin functionality.

After you opt in to external hosting and explicitly click Upload selected images, your WordPress server transmits only the chosen images, filenames, MIME types, optional folder ID, and API key to one chosen fixed HTTPS endpoint:

* International: https://api.superbed.cc/api/v1/upload/
* China mainland: https://api.superbed.cn/api/v1/upload/

The service responds with file IDs and direct HTTPS URLs. Links may be public; do not upload confidential images. If you explicitly enable Superbed delivery, visitors' browsers may fetch that image directly from its returned URL, exposing standard network information to the selected image host. No user data, telemetry, or assets are transmitted in the background; enabling Superbed delivery is reversible. Media files and remote copies are not deleted when the plugin is deactivated or uninstalled. Uninstall removes the local plugin settings and URL mappings for the current site.

Service home and pricing: https://www.superbed.cn/ or https://superbed.cc/

Terms of service: https://www.superbed.cn/terms

Privacy policy: https://www.superbed.cn/privacy

API reference: https://www.superbed.cn/help

== Installation ==

1. Install and activate Superbed Image Hosting.
2. Open Media > Superbed. Choose the appropriate API region and enter your own API key. Optionally provide a Superbed folder UUID.
3. Read the external-hosting disclosure, check the consent box if you agree, and save settings.
4. Upload images into WordPress normally, then select the images in Media > Superbed and click Upload selected images. Copy the returned URLs. If you want to serve those attachments from Superbed, click Use Superbed URLs and confirm. Restore local URLs any time.

If migrating from the older manually installed Superbed uploader, deactivate it first. This plugin intentionally does not read its generic token settings. Enter the API key again. Your existing WordPress content is not rewritten.

== Frequently Asked Questions ==

= Does the plugin upload automatically? =

No. Only the image files explicitly selected by a site administrator are uploaded, after confirmation. The plugin reuses the saved hosted URL for unchanged file bytes when the API key and folder settings have not changed. There is no automatic retry; after a timeout check the Superbed library before uploading again.

= Are WordPress files removed? =

No. They are retained, including local image thumbnails. Restoring local delivery or deactivating the plugin preserves existing local originals. Manually pasted remote links remain remote and must be edited separately. Remote copies are not automatically deleted.

= What happens to responsive image sizes? =

The selected attachment is served as its hosted original. The plugin does not guess the location of thumbnails or generate remote variants. It omits WordPress srcset for opted-in attachments rather than supplying incorrect URLs. This may consume more bandwidth than responsive variants; use local delivery when those variants matter.

= Is WooCommerce supported? =

WooCommerce uses standard image attachment IDs in its product editor. You can select those existing images in Media > Superbed; product references remain unchanged. The optional URL filters use WordPress's standard attachment API; some themes may use their own output path. Test any product gallery before enabling hosted delivery broadly.

= Will old articles be rewritten? =

No; existing HTML content and local URLs are not searched or replaced. Only an explicitly selected attachment's dynamic WordPress URL getter changes, and you can restore the local URL.

= What if my key is lost or compromised? =

Revoke it in your Superbed account and enter the replacement under Media > Superbed. The clear-key control forgets the key for the selected region. It does not revoke an API key on the server. Existing externally hosted URLs will continue to be served until you restore local delivery.

== Changelog ==

= 2.0.0 =
* Rebuilt the legacy manually installed uploader for explicit Media Library actions, v1 API, fixed regional endpoints, server-side keys, and reversible delivery.

== Source and build ==

The plugin contains readable original PHP, JavaScript and CSS. No build step or third-party runtime dependency is required. Create a ZIP containing the entire superbed-image-hosting directory and install it via Plugins > Add New > Upload Plugin.
