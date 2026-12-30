<?php
if ( ! defined( 'WP_UNINSTALL_PLUGIN' ) ) { exit; }

foreach ( array( 'superbed_ih_region', 'superbed_ih_folder', 'superbed_ih_consent', 'superbed_ih_key_cn', 'superbed_ih_key_cc' ) as $superbed_ih_option ) {
	delete_option( $superbed_ih_option );
}
foreach ( array( '_superbed_ih_asset_cn', '_superbed_ih_asset_cc', '_superbed_ih_display_url' ) as $superbed_ih_meta ) {
	delete_post_meta_by_key( $superbed_ih_meta );
}
