<?php
/**
 * Limits for clients' own workspaces (security review 2026-12-21, #42).
 *
 * Any member can run workspaces of their own and invite people to them. These limits keep
 * that from being used to send mail in the business's name or fill the server:
 * - the owner can stop clients from inviting people to their own workspaces;
 * - at most N own workspaces per client;
 * - at most N invitation emails a day per client, across all workspaces;
 * - storage per client (all their own workspaces together) and for the whole site.
 * "Clients" here are accounts that don't run the notebook (no pronb_manage_workspaces).
 * Option pronb_client_limits, filter pronb_client_limits; set on the portal's Client settings page.
 *
 * Also the visitor address used by the rate limits behind a proxy (option pronb_proxy_header).
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

function pronb_client_limit_defaults() {
	return array(
		'invite'          => true,
		'workspaces'      => 10,
		'invites_day'     => 50,
		'storage_mb'      => 1000,
		'site_storage_mb' => 0,
	);
}

function pronb_sanitize_client_limits( $value ) {
	$value = is_array( $value ) ? $value : array();
	$d     = pronb_client_limit_defaults();
	return array(
		'invite'          => array_key_exists( 'invite', $value ) ? (bool) rest_sanitize_boolean( $value['invite'] ) : $d['invite'],
		'workspaces'      => isset( $value['workspaces'] ) ? min( 1000, absint( $value['workspaces'] ) ) : $d['workspaces'],
		'invites_day'     => isset( $value['invites_day'] ) ? min( 10000, absint( $value['invites_day'] ) ) : $d['invites_day'],
		'storage_mb'      => isset( $value['storage_mb'] ) ? min( 10000000, absint( $value['storage_mb'] ) ) : $d['storage_mb'],
		'site_storage_mb' => isset( $value['site_storage_mb'] ) ? min( 100000000, absint( $value['site_storage_mb'] ) ) : $d['site_storage_mb'],
	);
}

/** The limits in force. 0 means no limit for the numbers. */
function pronb_client_limits() {
	return (array) apply_filters( 'pronb_client_limits', pronb_sanitize_client_limits( get_option( 'pronb_client_limits', array() ) ) );
}

/** Accounts the limits apply to: everyone who doesn't run the notebook. */
function pronb_is_limited_account( $user_id = null ) {
	$user_id = $user_id ?: get_current_user_id();
	return $user_id && ! user_can( $user_id, 'pronb_manage_workspaces' );
}

/** Personal workspaces a user owns. */
function pronb_owned_personal_workspaces( $user_id ) {
	global $wpdb;
	// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- the plugin's own tables.
	return array_map( 'intval', $wpdb->get_col( $wpdb->prepare( "SELECT m.workspace_id FROM {$wpdb->prefix}pronb_workspace_members m INNER JOIN {$wpdb->prefix}pronb_workspaces w ON w.id = m.workspace_id WHERE w.kind <> 'shared' AND m.user_id = %d AND m.app_role = 'owner'", $user_id ) ) ?: array() );
}

/** WP_Error when the current user may not create another own workspace, else null. */
function pronb_check_workspace_limit() {
	$max = (int) pronb_client_limits()['workspaces'];
	if ( ! pronb_is_limited_account() || ! $max || count( pronb_owned_personal_workspaces( get_current_user_id() ) ) < $max ) {
		return null;
	}
	/* translators: %d: most workspaces a person may have */
	return new WP_Error( 'pronb_limit_workspaces', sprintf( _n( 'You can have at most %d workspace of your own here.', 'You can have at most %d workspaces of your own here.', $max, 'professional-notebook' ), $max ), array( 'status' => 403 ) );
}

/**
 * WP_Error when the current user may not invite people to this workspace, else null.
 * Only clients in personal workspaces are limited; shared workspaces are the business's.
 */
function pronb_check_invite_allowed( $ws, $count = 1 ) {
	if ( ! pronb_is_limited_account() ) {
		return null;
	}
	$state = pronb_workspace_state( $ws );
	if ( ! $state || 'shared' === $state['kind'] ) {
		return null;
	}
	$limits = pronb_client_limits();
	if ( ! $limits['invite'] ) {
		return new WP_Error( 'pronb_invites_off', __( 'Inviting people to your own workspaces is turned off on this site.', 'professional-notebook' ), array( 'status' => 403 ) );
	}
	$max = (int) $limits['invites_day'];
	for ( $i = 0; $max && $i < $count; $i++ ) {
		if ( ! pronb_rate_limit( 'invite-day-' . get_current_user_id(), $max, DAY_IN_SECONDS ) ) {
			/* translators: %d: invitations a day */
			return new WP_Error( 'rate_limited', sprintf( __( 'You can send at most %d invitations a day. Please try again tomorrow.', 'professional-notebook' ), $max ), array( 'status' => 429 ) );
		}
	}
	return null;
}

/** Bytes stored in all media of the site. */
function pronb_media_used_site() {
	global $wpdb;
	// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- a sum over the plugin's own meta.
	return (int) $wpdb->get_var( $wpdb->prepare( "SELECT COALESCE(SUM(CAST(meta_value AS UNSIGNED)),0) FROM {$wpdb->postmeta} WHERE meta_key = %s", '_pronb_size' ) );
}

/** WP_Error when $size more bytes in workspace $ws would pass the client or site limit, else null. */
function pronb_check_storage_limit( $ws, $size ) {
	$limits = pronb_client_limits();
	if ( $limits['site_storage_mb'] && pronb_media_used_site() + $size > $limits['site_storage_mb'] * MB_IN_BYTES ) {
		return new WP_Error( 'pronb_quota', __( 'This site has no room left for photos and files. Please tell the business that runs it.', 'professional-notebook' ), array( 'status' => 413 ) );
	}
	$state = pronb_workspace_state( $ws );
	if ( ! $limits['storage_mb'] || ! $state || 'shared' === $state['kind'] ) {
		return null;
	}
	// The client is the workspace's owner: all their own workspaces count together.
	global $wpdb;
	// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- the plugin's own table.
	$owner = (int) $wpdb->get_var( $wpdb->prepare( "SELECT user_id FROM {$wpdb->prefix}pronb_workspace_members WHERE workspace_id = %d AND app_role = 'owner' ORDER BY id LIMIT 1", $ws ) );
	if ( ! $owner || ! pronb_is_limited_account( $owner ) ) {
		return null;
	}
	$used = 0;
	foreach ( pronb_owned_personal_workspaces( $owner ) as $id ) {
		$used += pronb_media_used( $id );
	}
	if ( $used + $size > $limits['storage_mb'] * MB_IN_BYTES ) {
		/* translators: %s: size such as "1 GB" */
		return new WP_Error( 'pronb_quota', sprintf( __( 'The workspaces of this account have used their %s of storage. Remove some photos or files first.', 'professional-notebook' ), size_format( $limits['storage_mb'] * MB_IN_BYTES ) ), array( 'status' => 413 ) );
	}
	return null;
}

/* ---------- Visitor address behind a proxy (S8) ---------- */

/** '' (the server's own REMOTE_ADDR, default), 'cloudflare' or 'forwarded'. */
function pronb_proxy_header() {
	$v = get_option( 'pronb_proxy_header', '' );
	return in_array( $v, array( 'cloudflare', 'forwarded' ), true ) ? $v : '';
}

function pronb_sanitize_proxy_header( $v ) {
	return in_array( $v, array( 'cloudflare', 'forwarded' ), true ) ? $v : '';
}

/**
 * The visitor's address for rate limits. REMOTE_ADDR unless the administrator said the site
 * sits behind Cloudflare (CF-Connecting-IP) or another proxy (the last X-Forwarded-For entry,
 * the one the proxy itself added). Filter: pronb_client_ip.
 */
function pronb_client_ip() {
	// phpcs:disable WordPress.Security.ValidatedSanitizedInput.InputNotValidated -- checked with filter_var below.
	$ip  = isset( $_SERVER['REMOTE_ADDR'] ) ? sanitize_text_field( wp_unslash( $_SERVER['REMOTE_ADDR'] ) ) : '';
	$via = pronb_proxy_header();
	if ( 'cloudflare' === $via && ! empty( $_SERVER['HTTP_CF_CONNECTING_IP'] ) ) {
		$ip = sanitize_text_field( wp_unslash( $_SERVER['HTTP_CF_CONNECTING_IP'] ) );
	} elseif ( 'forwarded' === $via && ! empty( $_SERVER['HTTP_X_FORWARDED_FOR'] ) ) {
		$list = array_map( 'trim', explode( ',', sanitize_text_field( wp_unslash( $_SERVER['HTTP_X_FORWARDED_FOR'] ) ) ) );
		$ip   = (string) end( $list );
	}
	// phpcs:enable
	$ip = filter_var( $ip, FILTER_VALIDATE_IP ) ? $ip : ( isset( $_SERVER['REMOTE_ADDR'] ) ? sanitize_text_field( wp_unslash( $_SERVER['REMOTE_ADDR'] ) ) : '' );
	return (string) apply_filters( 'pronb_client_ip', $ip );
}

/* ---------- Portal setting ---------- */

add_action( 'rest_api_init', 'pronb_register_limit_routes' );
function pronb_register_limit_routes() {
	register_rest_route(
		'professional-notebook/v1',
		'/portal/client-limits',
		array(
			array(
				'methods'             => 'GET',
				'callback'            => function () {
					return rest_ensure_response( pronb_client_limits() );
				},
				'permission_callback' => 'pronb_can_manage_notebook',
			),
			array(
				'methods'             => 'POST',
				'callback'            => function ( $request ) {
					$merged = array_merge( pronb_sanitize_client_limits( get_option( 'pronb_client_limits', array() ) ), (array) $request->get_json_params() );
					update_option( 'pronb_client_limits', pronb_sanitize_client_limits( $merged ), false );
					return rest_ensure_response( pronb_client_limits() );
				},
				'permission_callback' => 'pronb_can_manage_notebook',
			),
		)
	);
}
