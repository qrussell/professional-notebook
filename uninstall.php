<?php
/**
 * Fired when the plugin is deleted/uninstalled.
 * This file cleans up all traces of the Professional Notebook plugin.
 */

// SECURITY CHECK: If uninstall is not called directly from WordPress, exit immediately.
if ( ! defined( 'WP_UNINSTALL_PLUGIN' ) ) {
	exit;
}

global $wpdb;

/**
 * 1. CLEAN UP CUSTOM POST TYPES (Notes & Templates)
 * Direct SQL instead of wp_delete_post(): a family notebook can hold thousands
 * of notes, and deleting them one by one could time out. Subqueries rather than
 * DELETE ... JOIN, which the SQLite database integration ignores (meta was left behind).
 */
$pronb_post_types = array( 'pronb_note_page', 'pronb_template', 'pronb_announcement', 'pronb_media' );

foreach ( $pronb_post_types as $pronb_post_type ) {
	// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- One-time cleanup on uninstall.
	$wpdb->query(
		$wpdb->prepare(
			"DELETE FROM {$wpdb->postmeta} WHERE post_id IN ( SELECT ID FROM {$wpdb->posts} WHERE post_type = %s )",
			$pronb_post_type
		)
	);

	// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- One-time cleanup on uninstall.
	$wpdb->query(
		$wpdb->prepare(
			"DELETE FROM {$wpdb->posts} WHERE post_type = %s",
			$pronb_post_type
		)
	);
}

/**
 * 1b. NOTE COMMENTS (comment type pronb_comment, stored on the notes deleted above)
 */
// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- One-time cleanup on uninstall.
$wpdb->query( $wpdb->prepare( "DELETE FROM {$wpdb->commentmeta} WHERE comment_id IN ( SELECT comment_ID FROM {$wpdb->comments} WHERE comment_type = %s )", 'pronb_comment' ) );
// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- One-time cleanup on uninstall.
$wpdb->query( $wpdb->prepare( "DELETE FROM {$wpdb->comments} WHERE comment_type = %s", 'pronb_comment' ) );

/**
 * 2. DROP CUSTOM DATABASE TABLES (Workspaces and Roles)
 */
foreach ( array( 'pronb_workspaces', 'pronb_workspace_members', 'pronb_invites' ) as $pronb_table ) {
	// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching, WordPress.DB.DirectDatabaseQuery.SchemaChange -- Removing the plugin's own tables on uninstall.
	$wpdb->query( $wpdb->prepare( 'DROP TABLE IF EXISTS %i', $wpdb->prefix . $pronb_table ) );
}

/**
 * 3. DELETE PLUGIN OPTIONS
 */
foreach ( array( 'app_login_url', 'starter_workspace_id', 'offline_mode', 'offline_notice', 'toolbar_roles', 'app_name', 'app_icon_id', 'brand', 'business', 'email', 'owner_user_id', 'setup', 'consent_text', 'footer', 'comments', 'email_alerts', 'join_links', 'media_quota_mb', 'media_file_mb', 'media_enabled', 'disabled_blocks', 'invite_existing' ) as $pronb_option ) {
	delete_option( 'pronb_' . $pronb_option );
}
delete_option( 'pronb_data_version' );

// License (GitHub builds): free it on the license server so it can be used on another
// site, then forget it. Fire and forget: uninstalling never waits for the server.
$pronb_license = get_option( 'pronb_license' );
if ( is_array( $pronb_license ) && ! empty( $pronb_license['key'] ) && ! empty( $pronb_license['site'] ) && 'valid' === ( $pronb_license['status'] ?? '' ) && file_exists( __DIR__ . '/includes/license.php' ) ) {
	wp_remote_post(
		'https://cielocloud.org/wp-json/cielo-licenses/v1/deactivate',
		array(
			'timeout'  => 5,
			'blocking' => false,
			'headers'  => array( 'Content-Type' => 'application/json' ),
			'body'     => wp_json_encode(
				array(
					'license_key' => (string) $pronb_license['key'],
					'email'       => (string) ( $pronb_license['email'] ?? '' ),
					'domain'      => (string) $pronb_license['site'],
					'plugin'      => 'professional-notebook',
				)
			),
		)
	);
}
delete_option( 'pronb_license' );
// Workspace cards: one option per workspace.
// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- One-time cleanup on uninstall.
$wpdb->query( $wpdb->prepare( "DELETE FROM {$wpdb->options} WHERE option_name LIKE %s", $wpdb->esc_like( 'pronb_ws_card_' ) . '%' ) );
wp_clear_scheduled_hook( 'pronb_daily_emails' );
wp_clear_scheduled_hook( 'pronb_media_cleanup' );

/**
 * 3b. DELETE THE PLUGIN'S USER META
 * Last seen, announcement dismissals, footer choice, marketing consent (with its history)
 * and email alert choices.
 */
foreach ( array( 'pronb_last_seen', 'pronb_dismissed', 'pronb_hide_footer', 'pronb_marketing_consent', 'pronb_marketing_consent_history', 'pronb_email_prefs', 'pronb_reminders_sent', 'pronb_digest_sent' ) as $pronb_meta_key ) {
	delete_metadata( 'user', 0, $pronb_meta_key, '', true );
}

/**
 * 4. REMOVE THE PLUGIN'S ROLES
 * Users keep their accounts: they lose the Notebook roles, and anyone left with no
 * role becomes a Subscriber.
 */
$pronb_roles = array( 'pronb_owner', 'pronb_staff', 'pronb_member' );
foreach ( get_users( array( 'role__in' => $pronb_roles ) ) as $pronb_user ) {
	foreach ( $pronb_roles as $pronb_role ) {
		$pronb_user->remove_role( $pronb_role );
	}
	if ( empty( $pronb_user->roles ) ) {
		$pronb_user->set_role( 'subscriber' );
	}
}
foreach ( $pronb_roles as $pronb_role ) {
	remove_role( $pronb_role );
}
$pronb_admin = get_role( 'administrator' );
if ( $pronb_admin ) {
	$pronb_admin->remove_cap( 'pronb_manage_notebook' );
	$pronb_admin->remove_cap( 'pronb_manage_workspaces' );
}

// Rate-limit counters for invitations (transients named pronb_rl_*).
// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- One-time cleanup on uninstall.
$wpdb->query( $wpdb->prepare( "DELETE FROM {$wpdb->options} WHERE option_name LIKE %s OR option_name LIKE %s", $wpdb->esc_like( '_transient_pronb_rl_' ) . '%', $wpdb->esc_like( '_transient_timeout_pronb_rl_' ) . '%' ) );

// The notebook owner's setup link and setup state (user meta).
foreach ( array( 'pronb_setup_token', 'pronb_setup_done' ) as $pronb_meta ) {
	delete_metadata( 'user', 0, $pronb_meta, '', true );
}

/**
 * PRIVATE PHOTOS AND FILES (uploads/professional-notebook only; Family Notebook's folder is never touched)
 */
require_once ABSPATH . 'wp-admin/includes/file.php';
if ( WP_Filesystem() ) {
	global $wp_filesystem;
	$pronb_uploads = wp_upload_dir( null, false );
	$wp_filesystem->rmdir( trailingslashit( $pronb_uploads['basedir'] ) . 'professional-notebook', true );
}
