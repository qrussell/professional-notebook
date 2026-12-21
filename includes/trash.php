<?php
/**
 * Trash and note history (security and gaps review 2026-12-21, gap 1, #45).
 *
 * Trash
 * - Deleting a note or folder moves it to WordPress's trash (wp_trash_post); a folder's notes go
 *   with it (meta _pronb_trashed_with = the folder) and come back with it. WordPress empties
 *   its trash after EMPTY_TRASH_DAYS (30 by default) with its own daily job.
 * - Deleting a workspace keeps it for the same number of days: its kind becomes 'trash', its
 *   members rows are put aside in option pronb_trashed_workspaces (id => kind, name, members,
 *   at, by) and its open invitations and invite link end. With no members nothing in the
 *   plugin shows it. The daily job pronb_trash_purge deletes it for good.
 * - Editors and up see a workspace's trash and restore from it; only the workspace owner
 *   (the notebook owner for shared workspaces) deletes forever or empties it.
 *
 * History
 * - Notes keep WordPress revisions: at most 20 (filter pronb_note_revisions), at most one
 *   every 10 minutes per person while they keep typing (filter pronb_revision_gap).
 * - Editors and up list them, read one, and restore it; the current text is kept as a version
 *   first, so a restore can be undone.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/** Days items stay in the trash (WordPress's EMPTY_TRASH_DAYS; 0 = deleted at once). */
function pronb_trash_days() {
	return max( 0, (int) apply_filters( 'pronb_trash_days', defined( 'EMPTY_TRASH_DAYS' ) ? (int) EMPTY_TRASH_DAYS : 30 ) );
}

/** Workspace id of a note in the trash, or 0. */
function pronb_trashed_note_workspace_id( $note_id ) {
	$post = get_post( $note_id );
	if ( ! $post || 'pronb_note_page' !== $post->post_type || 'trash' !== $post->post_status ) {
		return 0;
	}
	return (int) get_post_meta( $post->ID, '_pronb_workspace_id', true );
}

/** WordPress restores trashed posts as drafts since 5.6; notes go back to what they were. */
add_filter( 'wp_untrash_post_status', 'pronb_untrash_status', 10, 3 );
function pronb_untrash_status( $status, $post_id, $previous ) {
	return 'pronb_note_page' === get_post_type( $post_id ) && $previous ? $previous : $status;
}

/** Moves a note (and a folder's notes) to the trash. */
function pronb_trash_note( $id ) {
	if ( 0 === pronb_trash_days() ) {
		foreach ( get_posts( array( 'post_type' => 'pronb_note_page', 'post_parent' => $id, 'post_status' => array( 'any', 'trash' ), 'posts_per_page' => -1, 'fields' => 'ids' ) ) as $child ) {
			wp_delete_post( $child, true );
		}
		wp_delete_post( $id, true );
		return;
	}
	foreach ( get_posts( array( 'post_type' => 'pronb_note_page', 'post_parent' => $id, 'post_status' => 'any', 'posts_per_page' => -1, 'fields' => 'ids' ) ) as $child ) {
		update_post_meta( $child, '_pronb_trashed_with', (int) $id );
		wp_trash_post( $child );
	}
	update_post_meta( $id, '_pronb_trashed_by', get_current_user_id() );
	delete_post_meta( $id, '_pronb_trashed_with' );
	wp_trash_post( $id );
}

/* ---------- Routes ---------- */

add_action( 'rest_api_init', 'pronb_register_trash_routes' );
function pronb_register_trash_routes() {
	$ns  = 'professional-notebook/v1';
	$int = array( 'validate_callback' => function ( $v ) { return is_numeric( $v ); } );
	register_rest_route( $ns, '/workspaces/(?P<id>\d+)/trash', array(
		array( 'methods' => 'GET', 'callback' => 'pronb_api_list_trash', 'permission_callback' => 'is_user_logged_in', 'args' => array( 'id' => $int ) ),
		array( 'methods' => 'DELETE', 'callback' => 'pronb_api_empty_trash', 'permission_callback' => 'is_user_logged_in', 'args' => array( 'id' => $int ) ),
	) );
	register_rest_route( $ns, '/notes/(?P<id>\d+)/restore', array( 'methods' => 'POST', 'callback' => 'pronb_api_restore_note', 'permission_callback' => 'is_user_logged_in' ) );
	register_rest_route( $ns, '/notes/(?P<id>\d+)/forever', array( 'methods' => 'DELETE', 'callback' => 'pronb_api_delete_note_forever', 'permission_callback' => 'is_user_logged_in' ) );
	register_rest_route( $ns, '/trash/workspaces', array( 'methods' => 'GET', 'callback' => 'pronb_api_trashed_workspaces', 'permission_callback' => 'is_user_logged_in' ) );
	register_rest_route( $ns, '/trash/workspaces/(?P<id>\d+)', array(
		array( 'methods' => 'POST', 'callback' => 'pronb_api_restore_workspace', 'permission_callback' => 'is_user_logged_in' ),
		array( 'methods' => 'DELETE', 'callback' => 'pronb_api_delete_workspace_forever', 'permission_callback' => 'is_user_logged_in' ),
	) );
	register_rest_route( $ns, '/notes/(?P<id>\d+)/history', array( 'methods' => 'GET', 'callback' => 'pronb_api_note_history', 'permission_callback' => 'is_user_logged_in' ) );
	register_rest_route( $ns, '/notes/(?P<id>\d+)/history/(?P<rev>\d+)', array( 'methods' => 'GET', 'callback' => 'pronb_api_note_version', 'permission_callback' => 'is_user_logged_in' ) );
	register_rest_route( $ns, '/notes/(?P<id>\d+)/history/(?P<rev>\d+)/restore', array( 'methods' => 'POST', 'callback' => 'pronb_api_restore_note_version', 'permission_callback' => 'is_user_logged_in' ) );
}

function pronb_trash_item( $post ) {
	$by    = get_userdata( (int) get_post_meta( $post->ID, '_pronb_trashed_by', true ) );
	$at    = (int) get_post_meta( $post->ID, '_wp_trash_meta_time', true );
	$count = 0;
	if ( 0 === (int) $post->post_parent ) {
		$count = count( get_posts( array( 'post_type' => 'pronb_note_page', 'post_status' => 'trash', 'posts_per_page' => -1, 'fields' => 'ids', 'meta_key' => '_pronb_trashed_with', 'meta_value' => $post->ID ) ) ); // phpcs:ignore WordPress.DB.SlowDBQuery
	}
	return array(
		'id'         => (int) $post->ID,
		'title'      => $post->post_title,
		'folder'     => 0 === (int) $post->post_parent,
		'notes'      => $count,
		'deleted_at' => $at ? gmdate( 'c', $at ) : '',
		'deleted_by' => $by ? $by->display_name : '',
		'purge_at'   => $at ? gmdate( 'c', $at + pronb_trash_days() * DAY_IN_SECONDS ) : '',
	);
}

/** GET /workspaces/{id}/trash: what was deleted in this workspace (Editors and up). */
function pronb_api_list_trash( $request ) {
	$ws = (int) $request['id'];
	if ( ! pronb_user_can_edit_workspace( $ws ) ) {
		return pronb_forbidden();
	}
	$posts = get_posts( array(
		'post_type'      => 'pronb_note_page',
		'post_status'    => 'trash',
		'posts_per_page' => 200,
		'meta_key'       => '_pronb_workspace_id', // phpcs:ignore WordPress.DB.SlowDBQuery
		'meta_value'     => $ws, // phpcs:ignore WordPress.DB.SlowDBQuery
		'orderby'        => 'modified',
	) );
	$items = array();
	foreach ( $posts as $p ) {
		if ( ! get_post_meta( $p->ID, '_pronb_trashed_with', true ) ) {
			$items[] = pronb_trash_item( $p );
		}
	}
	usort( $items, function ( $a, $b ) { return strcmp( $b['deleted_at'], $a['deleted_at'] ); } );
	return rest_ensure_response( array( 'items' => $items, 'days' => pronb_trash_days(), 'can_empty' => 'owner' === pronb_get_workspace_role( $ws ) ) );
}

/** POST /notes/{id}/restore: back where it was; a folder brings its notes, a note its folder. */
function pronb_api_restore_note( $request ) {
	$id = (int) $request['id'];
	$ws = pronb_trashed_note_workspace_id( $id );
	if ( ! $ws || ! pronb_user_can_edit_workspace( $ws ) ) {
		return new WP_Error( 'not_found', __( 'That item is not in the trash.', 'professional-notebook' ), array( 'status' => 404 ) );
	}
	$post = get_post( $id );
	if ( $post->post_parent && 'trash' === get_post_status( $post->post_parent ) ) {
		wp_untrash_post( $post->post_parent );
		delete_post_meta( $post->post_parent, '_pronb_trashed_by' );
	}
	wp_untrash_post( $id );
	delete_post_meta( $id, '_pronb_trashed_by' );
	delete_post_meta( $id, '_pronb_trashed_with' );
	foreach ( get_posts( array( 'post_type' => 'pronb_note_page', 'post_status' => 'trash', 'posts_per_page' => -1, 'fields' => 'ids', 'meta_key' => '_pronb_trashed_with', 'meta_value' => $id ) ) as $child ) { // phpcs:ignore WordPress.DB.SlowDBQuery
		wp_untrash_post( $child );
		delete_post_meta( $child, '_pronb_trashed_with' );
	}
	return rest_ensure_response( array( 'restored' => true, 'id' => $id, 'parent_id' => (int) $post->post_parent ) );
}

function pronb_delete_trashed_note( $id ) {
	foreach ( get_posts( array( 'post_type' => 'pronb_note_page', 'post_status' => 'trash', 'posts_per_page' => -1, 'fields' => 'ids', 'meta_key' => '_pronb_trashed_with', 'meta_value' => $id ) ) as $child ) { // phpcs:ignore WordPress.DB.SlowDBQuery
		wp_delete_post( $child, true );
	}
	wp_delete_post( $id, true );
}

/** DELETE /notes/{id}/forever: only the workspace owner. */
function pronb_api_delete_note_forever( $request ) {
	$id = (int) $request['id'];
	$ws = pronb_trashed_note_workspace_id( $id );
	if ( ! $ws ) {
		return new WP_Error( 'not_found', __( 'That item is not in the trash.', 'professional-notebook' ), array( 'status' => 404 ) );
	}
	if ( 'owner' !== pronb_get_workspace_role( $ws ) ) {
		return pronb_forbidden( __( 'Only the workspace owner can delete things for good.', 'professional-notebook' ) );
	}
	pronb_delete_trashed_note( $id );
	return rest_ensure_response( array( 'deleted' => true ) );
}

/** DELETE /workspaces/{id}/trash: empty it (workspace owner). */
function pronb_api_empty_trash( $request ) {
	$ws = (int) $request['id'];
	if ( 'owner' !== pronb_get_workspace_role( $ws ) ) {
		return pronb_forbidden( __( 'Only the workspace owner can empty the trash.', 'professional-notebook' ) );
	}
	$ids = get_posts( array( 'post_type' => 'pronb_note_page', 'post_status' => 'trash', 'posts_per_page' => -1, 'fields' => 'ids', 'meta_key' => '_pronb_workspace_id', 'meta_value' => $ws ) ); // phpcs:ignore WordPress.DB.SlowDBQuery
	foreach ( $ids as $id ) {
		wp_delete_post( $id, true );
	}
	return rest_ensure_response( array( 'deleted' => count( $ids ) ) );
}

/* ---------- Workspaces in the trash ---------- */

function pronb_trashed_workspaces() {
	$list = get_option( 'pronb_trashed_workspaces', array() );
	return is_array( $list ) ? $list : array();
}

/** Moves a workspace to the trash (the caller checked the user may delete it). */
function pronb_trash_workspace( $ws ) {
	global $wpdb;
	$row = pronb_get_workspace_row( $ws );
	if ( ! $row || 'trash' === $row->kind ) {
		return;
	}
	if ( 0 === pronb_trash_days() ) {
		pronb_delete_workspace_everything( $ws );
		return;
	}
	$members = $wpdb->get_results( $wpdb->prepare( "SELECT user_id, app_role FROM {$wpdb->prefix}pronb_workspace_members WHERE workspace_id = %d", $ws ), ARRAY_A ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery
	$list        = pronb_trashed_workspaces();
	$list[ $ws ] = array(
		'kind'    => $row->kind,
		'name'    => $row->workspace_name,
		'members' => array_map( function ( $m ) { return array( (int) $m['user_id'], $m['app_role'] ); }, (array) $members ),
		'at'      => time(),
		'by'      => get_current_user_id(),
	);
	update_option( 'pronb_trashed_workspaces', $list, false );
	$wpdb->update( $wpdb->prefix . 'pronb_workspaces', array( 'kind' => 'trash' ), array( 'id' => $ws ) ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery
	$wpdb->delete( $wpdb->prefix . 'pronb_workspace_members', array( 'workspace_id' => $ws ) ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery
	$wpdb->delete( $wpdb->prefix . 'pronb_invites', array( 'workspace_id' => $ws ) ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery
	pronb_forget_join_link( $ws );
	pronb_forget_workspace_state( $ws );
}

/** Whether the current user may restore or delete this trashed workspace. */
function pronb_can_manage_trashed_workspace( $entry ) {
	if ( 'shared' === $entry['kind'] ) {
		return pronb_can_manage_notebook();
	}
	foreach ( $entry['members'] as $m ) {
		if ( (int) $m[0] === get_current_user_id() && 'owner' === $m[1] ) {
			return true;
		}
	}
	return false;
}

/** GET /trash/workspaces: deleted workspaces the user can bring back. */
function pronb_api_trashed_workspaces() {
	$out = array();
	foreach ( pronb_trashed_workspaces() as $id => $e ) {
		if ( pronb_can_manage_trashed_workspace( $e ) ) {
			$out[] = array(
				'id'         => (int) $id,
				'name'       => $e['name'],
				'kind'       => $e['kind'],
				'deleted_at' => gmdate( 'c', (int) $e['at'] ),
				'purge_at'   => gmdate( 'c', (int) $e['at'] + pronb_trash_days() * DAY_IN_SECONDS ),
			);
		}
	}
	return rest_ensure_response( array( 'items' => $out, 'days' => pronb_trash_days() ) );
}

/** POST /trash/workspaces/{id}: restore, with the members it had (accounts that still exist). */
function pronb_api_restore_workspace( $request ) {
	global $wpdb;
	$id   = (int) $request['id'];
	$list = pronb_trashed_workspaces();
	if ( ! isset( $list[ $id ] ) || ! pronb_can_manage_trashed_workspace( $list[ $id ] ) ) {
		return new WP_Error( 'not_found', __( 'That workspace is not in the trash.', 'professional-notebook' ), array( 'status' => 404 ) );
	}
	$e = $list[ $id ];
	$wpdb->update( $wpdb->prefix . 'pronb_workspaces', array( 'kind' => 'shared' === $e['kind'] ? 'shared' : 'personal' ), array( 'id' => $id ) ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery
	foreach ( $e['members'] as $m ) {
		if ( get_userdata( (int) $m[0] ) && ! pronb_get_stored_workspace_role( $id, (int) $m[0] ) ) {
			$wpdb->insert( $wpdb->prefix . 'pronb_workspace_members', array( 'workspace_id' => $id, 'user_id' => (int) $m[0], 'app_role' => sanitize_key( $m[1] ) ) ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery
		}
	}
	unset( $list[ $id ] );
	update_option( 'pronb_trashed_workspaces', $list, false );
	pronb_forget_workspace_state( $id );
	return rest_ensure_response( array( 'restored' => true, 'id' => $id ) );
}

/** DELETE /trash/workspaces/{id}: delete for good. */
function pronb_api_delete_workspace_forever( $request ) {
	$id   = (int) $request['id'];
	$list = pronb_trashed_workspaces();
	if ( ! isset( $list[ $id ] ) || ! pronb_can_manage_trashed_workspace( $list[ $id ] ) ) {
		return new WP_Error( 'not_found', __( 'That workspace is not in the trash.', 'professional-notebook' ), array( 'status' => 404 ) );
	}
	pronb_purge_trashed_workspace( $id );
	return rest_ensure_response( array( 'deleted' => true ) );
}

function pronb_purge_trashed_workspace( $id ) {
	$posts = get_posts( array( 'post_type' => 'pronb_note_page', 'post_status' => 'trash', 'meta_key' => '_pronb_workspace_id', 'meta_value' => $id, 'posts_per_page' => -1, 'fields' => 'ids' ) ); // phpcs:ignore WordPress.DB.SlowDBQuery
	foreach ( $posts as $p ) {
		wp_delete_post( $p, true );
	}
	pronb_delete_workspace_everything( $id );
	$list = pronb_trashed_workspaces();
	unset( $list[ $id ] );
	update_option( 'pronb_trashed_workspaces', $list, false );
}

/** Daily: workspaces in the trash longer than pronb_trash_days() go for good. */
add_action( 'pronb_trash_purge', 'pronb_run_trash_purge' );
function pronb_run_trash_purge( $now = null ) {
	$now   = $now ? (int) $now : time();
	$limit = pronb_trash_days() * DAY_IN_SECONDS;
	foreach ( pronb_trashed_workspaces() as $id => $e ) {
		if ( (int) $e['at'] + $limit <= $now ) {
			pronb_purge_trashed_workspace( (int) $id );
		}
	}
}
add_action( 'init', 'pronb_schedule_trash_purge' );
function pronb_schedule_trash_purge() {
	if ( ! wp_next_scheduled( 'pronb_trash_purge' ) ) {
		wp_schedule_event( time() + HOUR_IN_SECONDS, 'daily', 'pronb_trash_purge' );
	}
}

/* ---------- Note history (WordPress revisions) ---------- */

add_action( 'init', 'pronb_note_revisions_support', 20 );
function pronb_note_revisions_support() {
	add_post_type_support( 'pronb_note_page', 'revisions' );
}

add_filter( 'wp_revisions_to_keep', 'pronb_note_revisions_to_keep', 10, 2 );
function pronb_note_revisions_to_keep( $num, $post ) {
	return 'pronb_note_page' === $post->post_type ? (int) apply_filters( 'pronb_note_revisions', 20 ) : $num;
}

/**
 * While someone keeps editing, a version at most every 10 minutes (autosave saves every few
 * seconds). A save by someone else, or after the gap, always makes one.
 */
add_filter( 'wp_save_post_revision_post_has_changed', 'pronb_revision_gap', 10, 3 );
function pronb_revision_gap( $changed, $latest, $post ) {
	if ( ! $changed || 'pronb_note_page' !== $post->post_type || ! $latest || ! empty( $GLOBALS['pronb_force_revision'] ) ) {
		return $changed;
	}
	$gap = (int) apply_filters( 'pronb_revision_gap', 10 * MINUTE_IN_SECONDS );
	$age = time() - (int) strtotime( $latest->post_modified_gmt . ' UTC' );
	return ! ( (int) $latest->post_author === get_current_user_id() && $age < $gap );
}

function pronb_history_guard( $id ) {
	$ws = pronb_get_note_workspace_id( $id );
	if ( ! $ws || ! pronb_user_can_edit_workspace( $ws ) ) {
		return pronb_forbidden();
	}
	return null;
}

function pronb_note_revision( $id, $rev ) {
	$r = wp_get_post_revision( $rev );
	return ( $r && (int) $r->post_parent === (int) $id && false === strpos( $r->post_name, 'autosave' ) ) ? $r : null;
}

/** GET /notes/{id}/history: newest first. */
function pronb_api_note_history( $request ) {
	$id = (int) $request['id'];
	if ( $e = pronb_history_guard( $id ) ) { // phpcs:ignore Generic.CodeAnalysis.AssignmentInCondition
		return $e;
	}
	$out = array();
	foreach ( wp_get_post_revisions( $id, array( 'order' => 'DESC', 'orderby' => 'ID' ) ) as $r ) {
		if ( false !== strpos( $r->post_name, 'autosave' ) ) {
			continue;
		}
		$by    = get_userdata( (int) $r->post_author );
		$out[] = array(
			'id'    => (int) $r->ID,
			'date'  => mysql_to_rfc3339( $r->post_modified_gmt ),
			'by'    => $by ? $by->display_name : '',
			'title' => $r->post_title,
		);
	}
	return rest_ensure_response( $out );
}

/** GET /notes/{id}/history/{rev}: one version, with its text for a preview. */
function pronb_api_note_version( $request ) {
	$id = (int) $request['id'];
	if ( $e = pronb_history_guard( $id ) ) { // phpcs:ignore Generic.CodeAnalysis.AssignmentInCondition
		return $e;
	}
	$r = pronb_note_revision( $id, (int) $request['rev'] );
	if ( ! $r ) {
		return new WP_Error( 'not_found', __( 'That version was not found.', 'professional-notebook' ), array( 'status' => 404 ) );
	}
	$content = json_decode( $r->post_content, true );
	$pages   = array();
	foreach ( pronb_note_pages_text( is_array( $content ) ? $content : array() ) as $page ) {
		$pages[] = $page;
	}
	$by = get_userdata( (int) $r->post_author );
	return rest_ensure_response( array(
		'id'      => (int) $r->ID,
		'title'   => $r->post_title,
		'date'    => mysql_to_rfc3339( $r->post_modified_gmt ),
		'by'      => $by ? $by->display_name : '',
		'pages'   => $pages,
		'content' => $content,
	) );
}

/** POST /notes/{id}/history/{rev}/restore: the current text is kept as a version first. */
function pronb_api_restore_note_version( $request ) {
	$id = (int) $request['id'];
	if ( $e = pronb_history_guard( $id ) ) { // phpcs:ignore Generic.CodeAnalysis.AssignmentInCondition
		return $e;
	}
	$r = pronb_note_revision( $id, (int) $request['rev'] );
	if ( ! $r ) {
		return new WP_Error( 'not_found', __( 'That version was not found.', 'professional-notebook' ), array( 'status' => 404 ) );
	}
	$GLOBALS['pronb_force_revision'] = true;
	wp_save_post_revision( $id );
	$content = json_decode( $r->post_content, true );
	wp_update_post( array(
		'ID'           => $id,
		'post_title'   => wp_slash( $r->post_title ),
		'post_content' => pronb_encode_note_content( is_array( $content ) ? $content : array() ),
	) );
	$GLOBALS['pronb_force_revision'] = false;
	update_post_meta( $id, '_pronb_rev', (int) get_post_meta( $id, '_pronb_rev', true ) + 1 );
	clean_post_cache( $id );
	$post = get_post( $id );
	return rest_ensure_response( array(
		'restored'      => true,
		'title'         => $post->post_title,
		'content'       => json_decode( $post->post_content, true ),
		'last_modified' => pronb_note_version( $post ),
	) );
}

/** The workspace list's "Recently deleted" draws from the page, with no REST call. */
add_filter( 'pronb_preload', 'pronb_preload_trashed_workspaces' );
function pronb_preload_trashed_workspaces( $data ) {
	if ( is_array( $data ) ) {
		$data['trashedWorkspaces'] = pronb_preload_route( '/trash/workspaces' );
	}
	return $data;
}
