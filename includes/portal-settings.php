<?php
/**
 * Owner portal: Blocks and storage page (GET|POST /portal/settings). The notebook owner
 * chooses which block types people can add (option pronb_disabled_blocks) and whether
 * photos and files can be uploaded (option pronb_media_enabled), without asking the
 * developer. The developer's limits stay in wp-admin (pronb_media_quota_mb,
 * pronb_media_file_mb); a pronb_disabled_blocks or pronb_media_enabled filter still wins.
 *
 * Professional Notebook only.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

add_action( 'rest_api_init', 'pronb_register_portal_settings_routes' );
function pronb_register_portal_settings_routes() {
	register_rest_route(
		'professional-notebook/v1',
		'/portal/settings',
		array(
			array(
				'methods'             => 'GET',
				'callback'            => 'pronb_api_portal_settings',
				'permission_callback' => 'pronb_can_manage_notebook',
			),
			array(
				'methods'             => 'POST',
				'callback'            => 'pronb_api_portal_settings_save',
				'permission_callback' => 'pronb_can_manage_notebook',
			),
		)
	);
}

/** The page's data: every block type with its on/off state, and the storage switch. */
function pronb_portal_settings_data() {
	$stored = pronb_sanitize_disabled_blocks( get_option( 'pronb_disabled_blocks', array() ) );
	$off    = pronb_disabled_blocks();
	$blocks = array();
	foreach ( pronb_block_types() as $type => $info ) {
		$blocks[] = array(
			'type'  => $type,
			'label' => $info['label'],
			'group' => $info['group'],
			'on'    => ! in_array( $type, $off, true ),
			// Turned off by the developer's code (filter), not by the stored setting.
			'fixed' => in_array( $type, $off, true ) !== in_array( $type, $stored, true ),
		);
	}
	$stored_media = '0' !== (string) get_option( 'pronb_media_enabled', '1' );
	$media        = pronb_media_enabled();
	return array(
		'blocks'      => $blocks,
		'media'       => $media,
		'media_fixed' => $media !== $stored_media,
		'quota_mb'    => (int) get_option( 'pronb_media_quota_mb', 1000 ),
		'file_mb'     => (int) get_option( 'pronb_media_file_mb', 15 ),
	);
}

function pronb_api_portal_settings() {
	return rest_ensure_response( pronb_portal_settings_data() );
}

/** Saves { on: [types that may be added], media: bool }; either key may be left out. */
function pronb_api_portal_settings_save( $request ) {
	$p = (array) $request->get_json_params();
	if ( array_key_exists( 'on', $p ) ) {
		$on = is_array( $p['on'] ) ? array_map( 'strval', array_filter( $p['on'], 'is_scalar' ) ) : array();
		update_option( 'pronb_disabled_blocks', array_values( array_diff( array_keys( pronb_block_types() ), $on ) ) );
	}
	if ( array_key_exists( 'media', $p ) ) {
		update_option( 'pronb_media_enabled', rest_sanitize_boolean( $p['media'] ) ? '1' : '0' );
	}
	return rest_ensure_response( pronb_portal_settings_data() );
}
