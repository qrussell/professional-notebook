<?php
/**
 * Fired when the plugin is deleted/uninstalled.
 * This file cleans up all traces of the Professional Notebook plugin.
 */

// SECURITY CHECK: If uninstall is not called directly from WordPress, exit immediately.
if ( ! defined( 'WP_UNINSTALL_PLUGIN' ) ) {
	exit;
}

/**
 * Multisite: each site has its own notebook (tables with the site's prefix, options, roles), so
 * the steps below run for every site of the network.
 */
function pronb_uninstall_site() {
	global $wpdb;

	/**
	 * 0. KEEP THE DATA UNLESS THE ADMINISTRATOR ASKED FOR IT TO BE DELETED
	 * Deleting the plugin by mistake (or to reinstall it from a zip) must not wipe every
	 * client's notebook. Settings > "When the plugin is deleted" (option pronb_delete_data)
	 * turns the full cleanup below on. Without it only the scheduled jobs go.
	 */
	if ( '1' !== (string) get_option( 'pronb_delete_data', '0' ) ) {
		foreach ( array( 'pronb_daily_emails', 'pronb_media_cleanup', 'pronb_send_comment_alerts', 'pronb_send_document_alerts', 'pronb_trash_purge' ) as $pronb_hook ) {
			wp_unschedule_hook( $pronb_hook );
		}
		return;
	}

	/**
	 * 1. CLEAN UP CUSTOM POST TYPES (Notes & Templates)
	 * Direct SQL instead of wp_delete_post(): a family notebook can hold thousands
	 * of notes, and deleting them one by one could time out. Subqueries rather than
	 * DELETE ... JOIN, which the SQLite database integration ignores (meta was left behind).
	 */
	$pronb_post_types = array( 'pronb_note_page', 'pronb_template', 'pronb_announcement', 'pronb_media' );

	// Note history: WordPress revisions of the notes (post_type 'revision'), before the notes go.
	// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- One-time cleanup on uninstall.
	$wpdb->query( $wpdb->prepare( "DELETE FROM {$wpdb->postmeta} WHERE post_id IN ( SELECT ID FROM {$wpdb->posts} WHERE post_type = 'revision' AND post_parent IN ( SELECT ID FROM {$wpdb->posts} WHERE post_type = %s ) )", 'pronb_note_page' ) );
	// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- One-time cleanup on uninstall.
	$pronb_revisions = $wpdb->get_col( $wpdb->prepare( "SELECT ID FROM {$wpdb->posts} WHERE post_type = 'revision' AND post_parent IN ( SELECT ID FROM {$wpdb->posts} WHERE post_type = %s )", 'pronb_note_page' ) );
	foreach ( array_chunk( array_map( 'intval', (array) $pronb_revisions ), 500 ) as $pronb_chunk ) {
		$pronb_in = implode( ',', array_fill( 0, count( $pronb_chunk ), '%d' ) );
		// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching, WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.PreparedSQLPlaceholders.UnfinishedPrepare -- One-time cleanup on uninstall; one %d per id.
		$wpdb->query( $wpdb->prepare( "DELETE FROM {$wpdb->posts} WHERE ID IN ( $pronb_in )", $pronb_chunk ) );
	}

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
	foreach ( array( 'pronb_workspaces', 'pronb_workspace_members', 'pronb_invites', 'pronb_activity' ) as $pronb_table ) {
		// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching, WordPress.DB.DirectDatabaseQuery.SchemaChange -- Removing the plugin's own tables on uninstall.
		$wpdb->query( $wpdb->prepare( 'DROP TABLE IF EXISTS %i', $wpdb->prefix . $pronb_table ) );
	}

	/**
	 * 3. DELETE PLUGIN OPTIONS
	 */
	foreach ( array( 'app_login_url', 'starter_workspace_id', 'offline_mode', 'offline_notice', 'toolbar_roles', 'app_name', 'app_icon_id', 'brand', 'business', 'email', 'owner_user_id', 'setup', 'consent_text', 'footer', 'comments', 'email_alerts', 'join_links', 'media_quota_mb', 'media_file_mb', 'media_enabled', 'disabled_blocks', 'invite_existing', 'page_layout', 'client_limits', 'proxy_header', 'delete_data', 'invite_unsent', 'trashed_workspaces', 'mail_failed', 'activity_months', 'archive_retention', 'archived_at' ) as $pronb_option ) {
		delete_option( 'pronb_' . $pronb_option );
	}
	delete_option( 'pronb_data_version' );

	// License (GitHub builds): free it on the license server so it can be used on another
	// site, then forget it (the client deletes the option, and so does the line below).
	if ( file_exists( __DIR__ . '/includes/license.php' ) ) {
		if ( ! defined( 'PRONB_PLUGIN_FILE' ) ) {
			define( 'PRONB_PLUGIN_FILE', __DIR__ . '/professional-notebook.php' );
		}
		require_once __DIR__ . '/includes/license.php';
		pronb_license_client()->deactivate();
	}
	delete_option( 'pronb_license' );
	delete_option( 'pronb_license_last' );
	// Workspace cards: one option per workspace.
	// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- One-time cleanup on uninstall.
	$wpdb->query( $wpdb->prepare( "DELETE FROM {$wpdb->options} WHERE option_name LIKE %s", $wpdb->esc_like( 'pronb_ws_card_' ) . '%' ) );
	wp_clear_scheduled_hook( 'pronb_daily_emails' );
	wp_clear_scheduled_hook( 'pronb_media_cleanup' );
	wp_unschedule_hook( 'pronb_send_comment_alerts' );
	wp_unschedule_hook( 'pronb_send_document_alerts' );
	wp_clear_scheduled_hook( 'pronb_trash_purge' );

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
	foreach ( array( 'pronb_setup_token', 'pronb_setup_done', 'pronb_delete_token', 'pronb_staff_card' ) as $pronb_meta ) {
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
}

if ( is_multisite() ) {
	foreach ( get_sites( array( 'fields' => 'ids', 'number' => 0 ) ) as $pronb_site_id ) {
		switch_to_blog( $pronb_site_id );
		pronb_uninstall_site();
		restore_current_blog();
	}
} else {
	pronb_uninstall_site();
}
