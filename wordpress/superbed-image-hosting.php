<?php
/**
 * Plugin Name: Superbed Image Hosting
 * Plugin URI: https://github.com/zkdfbb/superbed-integrations/tree/main/wordpress
 * Description: Upload selected Media Library images to Superbed and optionally serve those attachments using their hosted URLs.
 * Version: 2.0.0
 * Requires at least: 6.5
 * Requires PHP: 7.4
 * Author: Superbed
 * Author URI: https://www.superbed.cn/
 * License: GPL-2.0-or-later
 * License URI: https://www.gnu.org/licenses/gpl-2.0.html
 * Text Domain: superbed-image-hosting
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

final class Superbed_Image_Hosting {
	const VERSION = '2.0.0';
	const MAX_SIZE = 10 * 1024 * 1024;
	const OPTION_REGION = 'superbed_ih_region';
	const OPTION_FOLDER = 'superbed_ih_folder';
	const OPTION_KEY_PREFIX = 'superbed_ih_key_';
	const ASSET_META_PREFIX = '_superbed_ih_asset_';
	const DISPLAY_META = '_superbed_ih_display_url';
	const NONCE = 'superbed_ih_action';

	public static function init() {
		add_action( 'admin_menu', array( __CLASS__, 'menu' ) );
		add_action( 'admin_enqueue_scripts', array( __CLASS__, 'assets' ) );
		add_action( 'admin_post_superbed_ih_settings', array( __CLASS__, 'save_settings' ) );
		add_action( 'wp_ajax_superbed_ih_media', array( __CLASS__, 'ajax' ) );
		add_filter( 'wp_get_attachment_url', array( __CLASS__, 'attachment_url' ), 10, 2 );
		add_filter( 'image_downsize', array( __CLASS__, 'downsize' ), 10, 3 );
		add_filter( 'wp_calculate_image_srcset', array( __CLASS__, 'srcset' ), 10, 5 );
		add_filter( 'plugin_action_links_' . plugin_basename( __FILE__ ), array( __CLASS__, 'action_links' ) );
	}

	public static function can_manage() {
		return current_user_can( 'manage_options' ) && current_user_can( 'upload_files' );
	}

	public static function region() {
		$region = get_option( self::OPTION_REGION, 'cc' );
		return 'cn' === $region ? 'cn' : 'cc';
	}

	public static function endpoint( $region ) {
		return 'cn' === $region ? 'https://api.superbed.cn/api/v1/upload/' : 'https://api.superbed.cc/api/v1/upload/';
	}

	public static function is_uuid( $value ) {
		return is_string( $value ) && 1 === preg_match( '/\A[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\z/i', $value );
	}

	public static function valid_key( $value ) {
		return is_string( $value ) && '' !== $value && strlen( $value ) <= 512 && 0 === preg_match( '/[^\x21-\x7e]/', $value );
	}

	public static function valid_public_url( $url ) {
		if ( ! is_string( $url ) || strlen( $url ) > 4096 || preg_match( '/[\x00-\x20\x7f<>"\'\\\\]/', $url ) ) {
			return false;
		}
		$parts = wp_parse_url( $url );
		if ( ! is_array( $parts ) || ! isset( $parts['scheme'], $parts['host'] ) || 'https' !== $parts['scheme'] || isset( $parts['user'] ) || isset( $parts['pass'] ) || isset( $parts['fragment'] ) || ( isset( $parts['port'] ) && 443 !== $parts['port'] ) || false === filter_var( $url, FILTER_VALIDATE_URL ) ) {
			return false;
		}
		$host = strtolower( rtrim( $parts['host'], '.' ) );
		// A returned image must use a public-looking hostname, not an IP literal or local name. No DNS fetch is performed here.
		return false !== strpos( $host, '.' ) && false === filter_var( $host, FILTER_VALIDATE_IP ) && false !== filter_var( $host, FILTER_VALIDATE_DOMAIN, FILTER_FLAG_HOSTNAME ) && 0 === preg_match( '/\.(?:local|localhost|internal|test|invalid|example)\z/i', $host );
	}

	public static function menu() {
		add_media_page( __( 'Superbed Image Hosting', 'superbed-image-hosting' ), __( 'Superbed', 'superbed-image-hosting' ), 'manage_options', 'superbed-image-hosting', array( __CLASS__, 'page' ) );
	}

	public static function action_links( $links ) {
		if ( self::can_manage() ) {
			array_unshift( $links, '<a href="' . esc_url( admin_url( 'upload.php?page=superbed-image-hosting' ) ) . '">' . esc_html__( 'Settings and upload', 'superbed-image-hosting' ) . '</a>' );
		}
		return $links;
	}

	public static function assets( $hook ) {
		if ( 'media_page_superbed-image-hosting' !== $hook || ! self::can_manage() ) {
			return;
		}
		wp_enqueue_media();
		wp_enqueue_script( 'superbed-ih-admin', plugins_url( 'assets/admin.js', __FILE__ ), array( 'jquery', 'media-editor' ), self::VERSION, true );
		wp_enqueue_style( 'superbed-ih-admin', plugins_url( 'assets/admin.css', __FILE__ ), array(), self::VERSION );
		wp_localize_script( 'superbed-ih-admin', 'SuperbedIH', array(
			'ajaxUrl' => admin_url( 'admin-ajax.php' ),
			'nonce'   => wp_create_nonce( self::NONCE ),
			'text'    => array(
				'choose' => __( 'Choose Media Library images', 'superbed-image-hosting' ),
				'use' => __( 'Select images', 'superbed-image-hosting' ),
				'empty' => __( 'Select at least one image.', 'superbed-image-hosting' ),
				'working' => __( 'Working…', 'superbed-image-hosting' ),
				'failed' => __( 'The operation failed. Check the image and your settings.', 'superbed-image-hosting' ),
				'unknown' => __( 'The response was interrupted. Check your Superbed library before retrying an upload.', 'superbed-image-hosting' ),
				'copy' => __( 'Copy URL', 'superbed-image-hosting' ),
				'copied' => __( 'Copied', 'superbed-image-hosting' ),
				'confirmUpload' => __( 'Upload only the selected local images to your Superbed account? The generated links may be public.', 'superbed-image-hosting' ),
				'confirmEnable' => __( 'Serve these selected attachments from their uploaded Superbed URLs wherever WordPress renders them? Local files will be kept.', 'superbed-image-hosting' ),
				'confirmDisable' => __( 'Return these selected attachments to local WordPress delivery? Their uploaded copies will remain in Superbed.', 'superbed-image-hosting' ),
			),
		) );
	}

	public static function page() {
		if ( ! self::can_manage() ) {
			wp_die( esc_html__( 'You do not have permission to manage this plugin.', 'superbed-image-hosting' ) );
		}
		$region = self::region();
		$folder = get_option( self::OPTION_FOLDER, '' );
		$key_cn = self::valid_key( get_option( self::OPTION_KEY_PREFIX . 'cn', '' ) );
		$key_cc = self::valid_key( get_option( self::OPTION_KEY_PREFIX . 'cc', '' ) );
		$status = isset( $_GET['superbed_status'] ) && is_string( $_GET['superbed_status'] ) ? sanitize_key( wp_unslash( $_GET['superbed_status'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification.Recommended -- Display-only status; no state change.
		?>
		<div class="wrap superbed-ih">
			<h1><?php esc_html_e( 'Superbed Image Hosting', 'superbed-image-hosting' ); ?></h1>
			<?php if ( 'saved' === $status ) : ?><div class="notice notice-success is-dismissible"><p><?php esc_html_e( 'Settings saved.', 'superbed-image-hosting' ); ?></p></div><?php endif; ?>
			<?php if ( 'invalid' === $status ) : ?><div class="notice notice-error"><p><?php esc_html_e( 'Invalid region, API key, or folder ID. Settings were not changed.', 'superbed-image-hosting' ); ?></p></div><?php endif; ?>
			<p><?php esc_html_e( 'Upload only images that you explicitly select. Anyone with an uploaded image URL may be able to view it. Do not upload confidential files. An active Superbed API plan is required; this plugin does not charge any separate fee.', 'superbed-image-hosting' ); ?></p>
			<p><a href="https://superbed.cc/?from=wordpress-plugin"><?php esc_html_e( 'International account and API key', 'superbed-image-hosting' ); ?></a> · <a href="https://www.superbed.cn/?from=wordpress-plugin"><?php esc_html_e( 'China mainland account and API key', 'superbed-image-hosting' ); ?></a></p>
			<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
				<input type="hidden" name="action" value="superbed_ih_settings" />
				<?php wp_nonce_field( self::NONCE ); ?>
				<table class="form-table" role="presentation">
					<tr><th><label for="superbed-region"><?php esc_html_e( 'API region', 'superbed-image-hosting' ); ?></label></th><td>
						<select name="region" id="superbed-region"><option value="cc" <?php selected( $region, 'cc' ); ?>><?php esc_html_e( 'International', 'superbed-image-hosting' ); ?></option><option value="cn" <?php selected( $region, 'cn' ); ?>><?php esc_html_e( 'China mainland', 'superbed-image-hosting' ); ?></option></select>
					</td></tr>
					<tr><th><label for="superbed-key"><?php esc_html_e( 'API key for selected region', 'superbed-image-hosting' ); ?></label></th><td>
						<input type="password" name="api_key" id="superbed-key" maxlength="512" autocomplete="new-password" class="regular-text" value="" />
						<p class="description"><?php esc_html_e( 'Enter a new key or leave blank to keep the saved key. Keys are stored in WordPress options, not returned to the browser.', 'superbed-image-hosting' ); ?></p>
						<p><?php echo esc_html( sprintf( /* translators: 1: international key status; 2: China key status. */ __( 'Saved keys: International: %1$s; China mainland: %2$s.', 'superbed-image-hosting' ), $key_cc ? __( 'yes', 'superbed-image-hosting' ) : __( 'no', 'superbed-image-hosting' ), $key_cn ? __( 'yes', 'superbed-image-hosting' ) : __( 'no', 'superbed-image-hosting' ) ) ); ?></p>
						<label><input type="checkbox" name="clear_key" value="1" /> <?php esc_html_e( 'Forget the key for the selected region', 'superbed-image-hosting' ); ?></label>
					</td></tr>
					<tr><th><label for="superbed-folder"><?php esc_html_e( 'Folder ID (optional)', 'superbed-image-hosting' ); ?></label></th><td><input type="text" name="folder_id" id="superbed-folder" class="regular-text" maxlength="36" value="<?php echo esc_attr( $folder ); ?>" /><p class="description"><?php esc_html_e( 'Use a Superbed folder UUID belonging to the selected account, or leave blank for the root.', 'superbed-image-hosting' ); ?></p></td></tr>
					<tr><th scope="row"><?php esc_html_e( 'External image hosting', 'superbed-image-hosting' ); ?></th><td><label><input type="checkbox" name="consent" value="1" <?php checked( get_option( 'superbed_ih_consent', false ) ); ?> /> <?php esc_html_e( 'I understand that selected images, filenames, and the API key are sent securely to my selected Superbed API and hosted images may be public.', 'superbed-image-hosting' ); ?></label></td></tr>
				</table>
				<?php submit_button(); ?>
			</form>
			<hr />
			<h2><?php esc_html_e( 'Choose images from Media Library', 'superbed-image-hosting' ); ?></h2>
			<p><?php esc_html_e( 'First upload images to WordPress normally, then select them here. Uploading copies them to Superbed and returns direct links. The optional “Use Superbed URLs” action changes URL delivery only for selected attachments; you can undo it. Original files remain in WordPress. Older URLs already embedded in post HTML are not rewritten.', 'superbed-image-hosting' ); ?></p>
			<p><button type="button" class="button" id="superbed-ih-choose"><?php esc_html_e( 'Select images', 'superbed-image-hosting' ); ?></button></p>
			<ol id="superbed-ih-selection"></ol>
			<p><button type="button" class="button button-primary" data-superbed-op="upload" disabled><?php esc_html_e( 'Upload selected images', 'superbed-image-hosting' ); ?></button> <button type="button" class="button" data-superbed-op="enable" disabled><?php esc_html_e( 'Use Superbed URLs', 'superbed-image-hosting' ); ?></button> <button type="button" class="button" data-superbed-op="disable" disabled><?php esc_html_e( 'Restore local URLs', 'superbed-image-hosting' ); ?></button> <button type="button" class="button" data-superbed-op="status" disabled><?php esc_html_e( 'Show hosted URLs', 'superbed-image-hosting' ); ?></button></p>
			<div id="superbed-ih-results" aria-live="polite"></div>
		</div>
		<?php
	}

	public static function save_settings() {
		if ( ! self::can_manage() ) {
			wp_die( esc_html__( 'Permission denied.', 'superbed-image-hosting' ) );
		}
		check_admin_referer( self::NONCE );
		$region = isset( $_POST['region'] ) && is_string( $_POST['region'] ) ? sanitize_key( wp_unslash( $_POST['region'] ) ) : '';
		// Preserve the opaque credential exactly; valid_key() rejects control bytes, non-ASCII, and excess length before saving it.
		$key = isset( $_POST['api_key'] ) && is_string( $_POST['api_key'] ) ? trim( wp_unslash( $_POST['api_key'] ) ) : ''; // phpcs:ignore WordPress.Security.ValidatedSanitizedInput.InputNotSanitized -- Explicit credential validation without mutating its bytes.
		$folder = isset( $_POST['folder_id'] ) && is_string( $_POST['folder_id'] ) ? trim( sanitize_text_field( wp_unslash( $_POST['folder_id'] ) ) ) : '';
		$clear = isset( $_POST['clear_key'] ) && '1' === $_POST['clear_key'];
		$consent = isset( $_POST['consent'] ) && '1' === $_POST['consent'];
		if ( ! in_array( $region, array( 'cn', 'cc' ), true ) || ( '' !== $key && ! self::valid_key( $key ) ) || ( '' !== $folder && ! self::is_uuid( $folder ) ) || ( $clear && '' !== $key ) ) {
			wp_safe_redirect( add_query_arg( 'superbed_status', 'invalid', admin_url( 'upload.php?page=superbed-image-hosting' ) ) );
			exit;
		}
		update_option( self::OPTION_REGION, $region, false );
		update_option( self::OPTION_FOLDER, strtolower( $folder ), false );
		update_option( 'superbed_ih_consent', $consent, false );
		if ( $clear ) {
			delete_option( self::OPTION_KEY_PREFIX . $region );
		} elseif ( '' !== $key ) {
			update_option( self::OPTION_KEY_PREFIX . $region, $key, false );
		}
		wp_safe_redirect( add_query_arg( 'superbed_status', 'saved', admin_url( 'upload.php?page=superbed-image-hosting' ) ) );
		exit;
	}

	public static function ajax() {
		if ( ! self::can_manage() ) {
			wp_send_json_error( array( 'message' => __( 'Permission denied.', 'superbed-image-hosting' ) ), 403 );
		}
		if ( false === check_ajax_referer( self::NONCE, 'nonce', false ) ) {
			wp_send_json_error( array( 'message' => __( 'Security check failed. Reload this page.', 'superbed-image-hosting' ) ), 403 );
		}
		$id_input = isset( $_POST['attachment_id'] ) && is_string( $_POST['attachment_id'] ) ? wp_unslash( $_POST['attachment_id'] ) : ''; // phpcs:ignore WordPress.Security.ValidatedSanitizedInput.InputNotSanitized -- Validated as digits and converted to an integer immediately below.
		$id = ctype_digit( $id_input ) ? absint( $id_input ) : 0;
		$op = isset( $_POST['operation'] ) && is_string( $_POST['operation'] ) ? sanitize_key( wp_unslash( $_POST['operation'] ) ) : '';
		if ( ! $id || 'attachment' !== get_post_type( $id ) || ! wp_attachment_is_image( $id ) || ! current_user_can( 'edit_post', $id ) ) {
			wp_send_json_error( array( 'message' => __( 'Invalid or inaccessible image attachment.', 'superbed-image-hosting' ) ), 403 );
		}
		if ( ! in_array( $op, array( 'upload', 'enable', 'disable', 'status' ), true ) ) {
			wp_send_json_error( array( 'message' => __( 'Invalid operation.', 'superbed-image-hosting' ) ), 400 );
		}
		$result = self::media_action( $id, $op );
		if ( is_wp_error( $result ) ) {
			wp_send_json_error( array( 'message' => $result->get_error_message() ), 400 );
		}
		wp_send_json_success( $result );
	}

	public static function get_asset( $id, $region ) {
		$asset = get_post_meta( $id, self::ASSET_META_PREFIX . $region, true );
		if ( is_array( $asset ) && isset( $asset['id'], $asset['url'], $asset['sha256'] ) && self::is_uuid( $asset['id'] ) && self::valid_public_url( $asset['url'] ) && is_string( $asset['sha256'] ) && 1 === preg_match( '/\A[a-f0-9]{64}\z/', $asset['sha256'] ) ) {
			return $asset;
		}
		return null;
	}

	/** Perform an action only after the admin AJAX capability, attachment, and nonce checks. */
	public static function media_action( $id, $op ) {
		$region = self::region();
		$asset = self::get_asset( $id, $region );
		switch ( $op ) {
			case 'upload':
				if ( ! get_option( 'superbed_ih_consent', false ) ) {
					return new WP_Error( 'consent', __( 'Enable external image hosting in settings first.', 'superbed-image-hosting' ) );
				}
				return self::upload_attachment( $id, $region, $asset );
			case 'enable':
				if ( ! get_option( 'superbed_ih_consent', false ) ) {
					return new WP_Error( 'consent', __( 'Enable external image hosting in settings first.', 'superbed-image-hosting' ) );
				}
				if ( ! $asset || ! self::asset_matches_config( $asset, $region ) ) {
					return new WP_Error( 'not_uploaded', __( 'Upload this image with the current API key and folder settings first.', 'superbed-image-hosting' ) );
				}
				update_post_meta( $id, self::DISPLAY_META, $asset['url'] );
				return array( 'url' => $asset['url'], 'message' => __( 'Superbed delivery enabled. Local original kept.', 'superbed-image-hosting' ) );
			case 'disable':
				delete_post_meta( $id, self::DISPLAY_META );
				return array( 'url' => $asset ? $asset['url'] : '', 'message' => __( 'Local delivery restored. Hosted copy kept.', 'superbed-image-hosting' ) );
			case 'status':
				return array( 'url' => $asset ? $asset['url'] : '', 'message' => self::display_url( $id ) ? __( 'Superbed delivery enabled.', 'superbed-image-hosting' ) : __( 'Local delivery. Hosted URL is shown if available in the selected region.', 'superbed-image-hosting' ) );
		}
		return new WP_Error( 'invalid_operation', __( 'Invalid operation.', 'superbed-image-hosting' ) );
	}

	private static function asset_matches_config( $asset, $region ) {
		$key = get_option( self::OPTION_KEY_PREFIX . $region, '' );
		$folder = get_option( self::OPTION_FOLDER, '' );
		return self::valid_key( $key ) && isset( $asset['credential_hash'], $asset['folder_id'] ) && is_string( $asset['credential_hash'] ) && $asset['folder_id'] === $folder && hash_equals( $asset['credential_hash'], hash_hmac( 'sha256', $key, wp_salt( 'auth' ) ) );
	}

	private static function upload_attachment( $id, $region, $asset ) {
		$key = get_option( self::OPTION_KEY_PREFIX . $region, '' );
		if ( ! self::valid_key( $key ) ) {
			return new WP_Error( 'key', __( 'Save a valid API key for the selected region first.', 'superbed-image-hosting' ) );
		}
		$folder = get_option( self::OPTION_FOLDER, '' );
		if ( '' !== $folder && ! self::is_uuid( $folder ) ) {
			return new WP_Error( 'folder', __( 'Invalid folder ID. Check the settings.', 'superbed-image-hosting' ) );
		}
		$local = get_attached_file( $id, true );
		$uploads = wp_get_upload_dir();
		$base = ! empty( $uploads['basedir'] ) ? realpath( $uploads['basedir'] ) : false;
		$path = is_string( $local ) ? realpath( $local ) : false;
		if ( ! $base || ! $path || 0 !== strpos( $path, trailingslashit( $base ) ) || ! is_file( $path ) || ! is_readable( $path ) ) {
			return new WP_Error( 'local', __( 'No readable local image exists inside the WordPress uploads directory.', 'superbed-image-hosting' ) );
		}
		$size = filesize( $path );
		if ( false === $size || $size < 1 || $size > self::MAX_SIZE ) {
			return new WP_Error( 'size', __( 'This plugin accepts images up to 10 MiB.', 'superbed-image-hosting' ) );
		}
		$mime = wp_get_image_mime( $path );
		$allowed = array( 'image/jpeg' => 'jpg', 'image/png' => 'png', 'image/gif' => 'gif', 'image/webp' => 'webp', 'image/avif' => 'avif' );
		if ( ! isset( $allowed[ $mime ] ) ) {
			return new WP_Error( 'mime', __( 'Only genuine JPEG, PNG, GIF, WebP, and AVIF images are supported.', 'superbed-image-hosting' ) );
		}
		// Local, checked path. Read at most one byte beyond the limit in case the file changed.
		$content = file_get_contents( $path, false, null, 0, self::MAX_SIZE + 1 ); // phpcs:ignore WordPress.WP.AlternativeFunctions.file_get_contents_file_get_contents -- Read a local validated upload, not a URL.
		if ( false === $content || '' === $content || strlen( $content ) > self::MAX_SIZE ) {
			return new WP_Error( 'read', __( 'Could not read the selected local image.', 'superbed-image-hosting' ) );
		}
		$sha = hash( 'sha256', $content );
		if ( $asset && self::asset_matches_config( $asset, $region ) && hash_equals( $asset['sha256'], $sha ) ) {
			return array( 'url' => $asset['url'], 'message' => __( 'Existing uploaded link reused. No duplicate upload.', 'superbed-image-hosting' ) );
		}
		$base_name = sanitize_file_name( pathinfo( wp_basename( $path ), PATHINFO_FILENAME ) );
		$filename = ( '' !== $base_name ? $base_name : 'image' ) . '.' . $allowed[ $mime ];
		// Strip any header delimiter even if a site filter changed sanitize_file_name().
		$filename = preg_replace( '/[^\p{L}\p{N}._-]/u', '_', $filename );
		if ( ! is_string( $filename ) || '' === $filename ) {
			$filename = 'image.' . $allowed[ $mime ];
		}
		$boundary = 'superbed-' . wp_generate_password( 40, false, false );
		$body = '';
		if ( '' !== $folder ) {
			$body .= "--{$boundary}\r\nContent-Disposition: form-data; name=\"folder_id\"\r\n\r\n{$folder}\r\n";
		}
		$body .= "--{$boundary}\r\nContent-Disposition: form-data; name=\"files\"; filename=\"{$filename}\"\r\nContent-Type: {$mime}\r\n\r\n" . $content . "\r\n--{$boundary}--\r\n";
		$response = wp_safe_remote_post( self::endpoint( $region ), array(
			'headers' => array( 'X-API-Key' => $key, 'Content-Type' => 'multipart/form-data; boundary=' . $boundary, 'Accept' => 'application/json' ),
			'body' => $body,
			'timeout' => 60,
			'redirection' => 0,
			'sslverify' => true,
			'limit_response_size' => 1024 * 1024,
			'user-agent' => 'SuperbedWordPress/' . self::VERSION,
		) );
		if ( is_wp_error( $response ) ) {
			return new WP_Error( 'transport', __( 'Upload response interrupted. Check your Superbed library before retrying; the remote upload may have succeeded.', 'superbed-image-hosting' ) );
		}
		$code = (int) wp_remote_retrieve_response_code( $response );
		if ( $code < 200 || $code >= 300 ) {
			return new WP_Error( 'api', sprintf( /* translators: %d is an HTTP status code. */ __( 'Superbed returned HTTP %d. Check your key, quota, and plan; no retry was attempted.', 'superbed-image-hosting' ), $code ) );
		}
		$data = json_decode( wp_remote_retrieve_body( $response ), true );
		if ( ! is_array( $data ) || true !== ( $data['success'] ?? null ) || 1 !== ( $data['succeed'] ?? null ) || 0 !== ( $data['failed'] ?? null ) || ! isset( $data['files'] ) || ! is_array( $data['files'] ) || 1 !== count( $data['files'] ) ) {
			return new WP_Error( 'api_shape', __( 'Superbed did not confirm a single successful upload. Check your account before retrying.', 'superbed-image-hosting' ) );
		}
		$file = reset( $data['files'] );
		if ( ! is_array( $file ) || ! self::is_uuid( $file['id'] ?? null ) || ! self::valid_public_url( $file['url'] ?? null ) ) {
			return new WP_Error( 'api_url', __( 'The response did not contain a valid file ID and HTTPS URL. Check your Superbed library.', 'superbed-image-hosting' ) );
		}
		$record = array( 'id' => $file['id'], 'url' => $file['url'], 'sha256' => $sha, 'credential_hash' => hash_hmac( 'sha256', $key, wp_salt( 'auth' ) ), 'folder_id' => $folder );
		if ( ! update_post_meta( $id, self::ASSET_META_PREFIX . $region, $record ) && self::get_asset( $id, $region ) !== $record ) {
			return new WP_Error( 'metadata', __( 'File uploaded, but WordPress could not save the mapping. Inspect your Superbed library before retrying.', 'superbed-image-hosting' ) );
		}
		return array( 'url' => $file['url'], 'message' => __( 'Uploaded. Local file and existing delivery setting were not changed.', 'superbed-image-hosting' ) );
	}

	public static function display_url( $id ) {
		$url = get_post_meta( $id, self::DISPLAY_META, true );
		return self::valid_public_url( $url ) ? $url : false;
	}

	public static function attachment_url( $url, $id ) {
		$remote = self::display_url( $id );
		return $remote ? $remote : $url;
	}

	public static function downsize( $result, $id, $size ) {
		$remote = self::display_url( $id );
		if ( ! $remote ) {
			return $result;
		}
		$meta = wp_get_attachment_metadata( $id );
		$width = ! empty( $meta['width'] ) ? absint( $meta['width'] ) : 0;
		$height = ! empty( $meta['height'] ) ? absint( $meta['height'] ) : 0;
		// Use the original hosted image for all display sizes. Do not guess remote variant paths.
		if ( $width && $height ) {
			list( $width, $height ) = image_constrain_size_for_editor( $width, $height, $size );
		}
		return array( $remote, $width, $height, false );
	}

	public static function srcset( $sources, $size_array, $image_src, $image_meta, $attachment_id ) {
		return self::display_url( $attachment_id ) ? array() : $sources;
	}
}

Superbed_Image_Hosting::init();
