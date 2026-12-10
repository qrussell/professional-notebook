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
 * of notes, and deleting them one by one could time out.
 */
$pronb_post_types = array( 'pronb_note_page', 'pronb_template' );

foreach ( $pronb_post_types as $pronb_post_type ) {
	// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- One-time cleanup on uninstall.
	$wpdb->query(
		$wpdb->prepare(
			"DELETE pm FROM {$wpdb->postmeta} pm
			 INNER JOIN {$wpdb->posts} p ON pm.post_id = p.ID
			 WHERE p.post_type = %s",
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
 * 2. DROP CUSTOM DATABASE TABLES (Workspaces and Roles)
 */
foreach ( array( 'pronb_workspaces', 'pronb_workspace_members' ) as $pronb_table ) {
	// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching, WordPress.DB.DirectDatabaseQuery.SchemaChange -- Removing the plugin's own tables on uninstall.
	$wpdb->query( $wpdb->prepare( 'DROP TABLE IF EXISTS %i', $wpdb->prefix . $pronb_table ) );
}

/**
 * 3. DELETE PLUGIN OPTIONS
 */
foreach ( array( 'app_login_url', 'starter_workspace_id', 'offline_mode', 'offline_notice', 'toolbar_roles', 'app_name', 'app_icon_id' ) as $pronb_option ) {
	delete_option( 'pronb_' . $pronb_option );
}
delete_option( 'pronb_data_version' );
