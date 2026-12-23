<?php
/**
 * Who may comment, Professional Notebook rules (on top of includes/comments.php,
 * which is shared with Family Notebook):
 * - Contributors can always comment.
 * - In shared workspaces (the owner's and staff's client workspaces), Viewers comment
 *   only when the notebook owner allows it: option pronb_comments = 'contributors'
 *   (default) or 'everyone'. Set on the portal's Client settings page.
 * - In people's own (personal) workspaces, Family Notebook's rule applies: every member.
 *
 * Professional Notebook only.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/** 'contributors' (default) or 'everyone'. */
function pronb_comment_setting() {
	return 'everyone' === get_option( 'pronb_comments', 'contributors' ) ? 'everyone' : 'contributors';
}

/** A workspace's kind: 'shared' or 'personal'. */
function pronb_workspace_kind( $workspace_id ) {
	global $wpdb;
	// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- one small row, read per request.
	$kind = $wpdb->get_var( $wpdb->prepare( "SELECT kind FROM {$wpdb->prefix}pronb_workspaces WHERE id = %d", $workspace_id ) );
	return 'shared' === $kind ? 'shared' : 'personal';
}

add_filter( 'pronb_user_can_comment', 'pronb_comment_rules', 10, 3 );
/** Applies the rules above to the shared default. */
function pronb_comment_rules( $allowed, $role, $workspace_id ) {
	// Archived shared workspaces are read-only for everyone but the business.
	$state = pronb_workspace_state( $workspace_id );
	if ( $state && 'shared' === $state['kind'] && $state['archived'] && ! in_array( $role, array( 'owner', 'organizer' ), true ) ) {
		return false;
	}
	if ( 'contributor' === $role ) {
		return true;
	}
	if ( 'viewer' === $role && 'shared' === pronb_workspace_kind( $workspace_id ) ) {
		return 'everyone' === pronb_comment_setting();
	}
	return $allowed;
}

add_action( 'rest_api_init', 'pronb_register_comment_setting_routes' );
function pronb_register_comment_setting_routes() {
	register_rest_route(
		'professional-notebook/v1',
		'/portal/comments',
		array(
			array(
				'methods'             => 'GET',
				'callback'            => function () {
					return rest_ensure_response( array( 'who' => pronb_comment_setting() ) );
				},
				'permission_callback' => 'pronb_can_manage_notebook',
			),
			array(
				'methods'             => 'POST',
				'callback'            => function ( $request ) {
					$who = 'everyone' === $request->get_param( 'who' ) ? 'everyone' : 'contributors';
					update_option( 'pronb_comments', $who, false );
					return rest_ensure_response( array( 'who' => $who ) );
				},
				'permission_callback' => 'pronb_can_manage_notebook',
			),
		)
	);
}
