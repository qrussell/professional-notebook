<?php
/**
 * Who keeps access when their situation changes.
 *
 * - Staff who lose the Notebook Staff role (or any account that stops running the
 *   notebook) leave the shared workspaces they owned or managed.
 * - The notebook owner can remove a staff member in the portal and hand their shared
 *   workspaces to another staff member.
 * - A deleted WordPress account leaves no members rows or open invitations behind, and a
 *   personal workspace it was the only owner of goes to another member or is deleted.
 *
 * pronb_get_workspace_role() also checks the first rule on every request, so a row
 * left behind by an older version gives no access (see the data version 3 step).
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Takes a user out of shared workspaces. With $managers_only, only the rows where they are
 * Workspace owner or Manager. A Manager role can be handed to $handover_to (a staff member).
 *
 * @return int Workspaces left.
 */
function pronb_leave_shared_workspaces( $user_id, $managers_only = true, $handover_to = 0 ) {
	global $wpdb;
	$members = $wpdb->prefix . 'pronb_workspace_members';
	// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- the plugin's own tables.
	$rows = $wpdb->get_results( $wpdb->prepare( "SELECT m.workspace_id, m.app_role FROM {$members} m INNER JOIN {$wpdb->prefix}pronb_workspaces w ON w.id = m.workspace_id WHERE w.kind = 'shared' AND m.user_id = %d", $user_id ) ) ?: array();
	$left = 0;
	foreach ( $rows as $row ) {
		$managed = in_array( $row->app_role, array( 'owner', 'organizer' ), true );
		if ( $managers_only && ! $managed ) {
			continue;
		}
		$ws = (int) $row->workspace_id;
		if ( $managed && $handover_to && $handover_to !== (int) $user_id ) {
			$has = pronb_get_stored_workspace_role( $ws, $handover_to );
			if ( ! $has ) {
				$wpdb->insert( $members, array( 'workspace_id' => $ws, 'user_id' => $handover_to, 'app_role' => 'organizer' ) ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery
			} elseif ( ! in_array( $has, array( 'owner', 'organizer' ), true ) ) {
				$wpdb->update( $members, array( 'app_role' => 'organizer' ), array( 'workspace_id' => $ws, 'user_id' => $handover_to ) ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery
			}
		}
		$wpdb->delete( $members, array( 'workspace_id' => $ws, 'user_id' => (int) $user_id ) ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery
		++$left;
	}
	return $left;
}

/** After a role change: someone who no longer runs the notebook leaves the shared workspaces they managed. */
add_action( 'set_user_role', 'pronb_after_role_change', 20 );
add_action( 'remove_user_role', 'pronb_after_role_change', 20 );
function pronb_after_role_change( $user_id ) {
	$user = get_userdata( $user_id );
	if ( $user && ! $user->has_cap( 'pronb_manage_workspaces' ) ) {
		pronb_leave_shared_workspaces( (int) $user_id, true );
	}
}

/** A deleted account: memberships, open invitations and workspaces nobody else owns. */
add_action( 'delete_user', 'pronb_on_delete_user' );
add_action( 'wpmu_delete_user', 'pronb_on_delete_user' );
function pronb_on_delete_user( $user_id ) {
	global $wpdb;
	$user_id = (int) $user_id;
	$members = $wpdb->prefix . 'pronb_workspace_members';
	// phpcs:disable WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- the plugin's own tables.
	$owned = $wpdb->get_col( $wpdb->prepare( "SELECT m.workspace_id FROM {$members} m INNER JOIN {$wpdb->prefix}pronb_workspaces w ON w.id = m.workspace_id WHERE w.kind <> 'shared' AND m.user_id = %d AND m.app_role = 'owner'", $user_id ) ) ?: array();
	$wpdb->delete( $members, array( 'user_id' => $user_id ) );
	$wpdb->query( $wpdb->prepare( "DELETE FROM {$wpdb->prefix}pronb_invites WHERE invited_by = %d AND accepted_at IS NULL", $user_id ) );
	foreach ( $owned as $ws ) {
		pronb_rehome_or_delete_workspace( (int) $ws );
	}
	// phpcs:enable
	if ( pronb_notebook_owner_id() === $user_id ) {
		delete_option( 'pronb_owner_user_id' );
	}
}

/**
 * A personal workspace with no owner left: the longest-standing Manager, else Editor,
 * else any member becomes its owner; with no members left it is deleted.
 */
function pronb_rehome_or_delete_workspace( $ws ) {
	global $wpdb;
	$members = $wpdb->prefix . 'pronb_workspace_members';
	// phpcs:disable WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- the plugin's own tables.
	if ( (int) $wpdb->get_var( $wpdb->prepare( "SELECT COUNT(*) FROM {$members} WHERE workspace_id = %d AND app_role = 'owner'", $ws ) ) > 0 ) {
		return 'kept';
	}
	$next = $wpdb->get_var( $wpdb->prepare( "SELECT user_id FROM {$members} WHERE workspace_id = %d ORDER BY CASE app_role WHEN 'organizer' THEN 1 WHEN 'user' THEN 2 WHEN 'contributor' THEN 3 ELSE 4 END, id LIMIT 1", $ws ) );
	if ( $next ) {
		$wpdb->update( $members, array( 'app_role' => 'owner' ), array( 'workspace_id' => $ws, 'user_id' => (int) $next ) );
		return 'rehomed';
	}
	// phpcs:enable
	pronb_delete_workspace_everything( $ws );
	return 'deleted';
}

/** Deletes a workspace and everything in it (as Delete workspace in the app does). */
function pronb_delete_workspace_everything( $ws ) {
	global $wpdb;
	// phpcs:disable WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- the plugin's own tables.
	$wpdb->delete( $wpdb->prefix . 'pronb_workspaces', array( 'id' => $ws ) );
	$wpdb->delete( $wpdb->prefix . 'pronb_workspace_members', array( 'workspace_id' => $ws ) );
	$wpdb->delete( $wpdb->prefix . 'pronb_invites', array( 'workspace_id' => $ws ) );
	// phpcs:enable
	pronb_forget_workspace_state( $ws );
	pronb_forget_join_link( $ws );
	pronb_delete_workspace_card( $ws );
	pronb_delete_workspace_media( $ws );
	if ( function_exists( 'pronb_delete_workspace_activity' ) ) {
		pronb_delete_workspace_activity( $ws );
	}
	$posts = get_posts( array( 'post_type' => array( 'pronb_note_page', 'pronb_template' ), 'post_status' => array( 'any', 'trash' ), 'meta_key' => '_pronb_workspace_id', 'meta_value' => $ws, 'posts_per_page' => -1, 'fields' => 'ids' ) ); // phpcs:ignore WordPress.DB.SlowDBQuery
	foreach ( $posts as $id ) {
		wp_delete_post( $id, true );
	}
}

/**
 * Data version 3: rows left behind by older versions. Owner and Manager rows of shared
 * workspaces held by accounts that no longer run the notebook (a previous owner, former
 * staff), rows of deleted accounts, and personal workspaces with no owner.
 */
function pronb_cleanup_access_rows() {
	global $wpdb;
	$members = $wpdb->prefix . 'pronb_workspace_members';
	// phpcs:disable WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- one-time upgrade step on the plugin's own tables.
	$wpdb->query( "DELETE FROM {$members} WHERE user_id NOT IN (SELECT ID FROM {$wpdb->users})" );
	$rows = $wpdb->get_results( "SELECT m.workspace_id, m.user_id FROM {$members} m INNER JOIN {$wpdb->prefix}pronb_workspaces w ON w.id = m.workspace_id WHERE w.kind = 'shared' AND m.app_role IN ('owner','organizer')" ) ?: array();
	foreach ( $rows as $row ) {
		if ( ! user_can( (int) $row->user_id, 'pronb_manage_workspaces' ) ) {
			$wpdb->delete( $members, array( 'workspace_id' => (int) $row->workspace_id, 'user_id' => (int) $row->user_id ) );
		}
	}
	$orphans = $wpdb->get_col( "SELECT w.id FROM {$wpdb->prefix}pronb_workspaces w WHERE w.kind = 'personal' AND NOT EXISTS (SELECT 1 FROM {$members} m WHERE m.workspace_id = w.id AND m.app_role = 'owner')" ) ?: array();
	// phpcs:enable
	foreach ( $orphans as $ws ) {
		// Never delete on upgrade: a workspace with no members at all is kept for the admin.
		if ( (int) $wpdb->get_var( $wpdb->prepare( "SELECT COUNT(*) FROM {$members} WHERE workspace_id = %d", $ws ) ) > 0 ) { // phpcs:ignore WordPress.DB.DirectDatabaseQuery
			pronb_rehome_or_delete_workspace( (int) $ws );
		}
	}
}

/* ---------- Portal: remove a staff member ---------- */

add_action( 'rest_api_init', 'pronb_register_access_routes' );
function pronb_register_access_routes() {
	register_rest_route(
		'professional-notebook/v1',
		'/portal/staff/(?P<user_id>\d+)',
		array(
			'methods'             => 'DELETE',
			'callback'            => 'pronb_api_remove_staff',
			'permission_callback' => 'pronb_can_manage_notebook',
		)
	);
}

/**
 * DELETE /portal/staff/<id> { handover_to? }: takes the Notebook Staff role away, takes them
 * out of every shared workspace and hands the ones they managed to another staff member
 * (the notebook owner owns them all anyway). Their account and own workspaces stay theirs.
 */
function pronb_api_remove_staff( $request ) {
	$uid  = absint( $request['user_id'] );
	$user = get_userdata( $uid );
	if ( ! $user || ! in_array( 'pronb_staff', (array) $user->roles, true ) || pronb_is_notebook_owner( $uid ) || user_can( $user, 'manage_options' ) ) {
		return new WP_Error( 'not_found', __( 'Only staff members can be removed here.', 'professional-notebook' ), array( 'status' => 404 ) );
	}
	$to = absint( $request->get_param( 'handover_to' ) );
	if ( $to ) {
		$target = get_userdata( $to );
		if ( ! $target || $to === $uid || ! in_array( 'pronb_staff', (array) $target->roles, true ) ) {
			return new WP_Error( 'invalid', __( 'Choose another staff member to take over.', 'professional-notebook' ), array( 'status' => 400 ) );
		}
	}
	$left = pronb_leave_shared_workspaces( $uid, false, $to );
	$user->remove_role( 'pronb_staff' );
	if ( empty( $user->roles ) ) {
		$user->set_role( 'subscriber' );
	}
	return rest_ensure_response( array( 'removed' => true, 'workspaces' => $left ) );
}
