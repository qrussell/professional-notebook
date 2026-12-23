<?php
/**
 * Offline copy of a workspace in one request (PF3, #24).
 *
 * GET /workspaces/<id>/bundle: { notes: what GET /notes?workspace_id= answers, contents: every
 * note as GET /notes/<id> answers, templates: what GET /templates?workspace_id= answers }.
 * src/offline/index.js stores the three as if they had been asked for one by one. Members only.
 * Not an "opened" in the activity log: nobody looked at the notes yet.
 *
 * The owner and staff are in every client's workspace, so their devices keep only the
 * workspaces opened last (pronb_offline_recent_limit(), app config offline.recent).
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/** How many workspaces this person's devices keep offline; 0 = all of them (clients). */
function pronb_offline_recent_limit() {
	$limit = current_user_can( 'pronb_manage_workspaces' ) ? 10 : 0;
	return max( 0, (int) apply_filters( 'pronb_offline_recent_workspaces', $limit, get_current_user_id() ) );
}

add_action( 'rest_api_init', 'pronb_register_bundle_route' );
function pronb_register_bundle_route() {
	register_rest_route(
		'professional-notebook/v1',
		'/workspaces/(?P<id>\d+)/bundle',
		array(
			'methods'             => 'GET',
			'callback'            => 'pronb_api_workspace_bundle',
			'permission_callback' => 'is_user_logged_in',
		)
	);
}

function pronb_api_workspace_bundle( $request ) {
	$ws = absint( $request['id'] );
	if ( ! pronb_is_user_authorized_for_workspace( $ws ) ) {
		return pronb_forbidden();
	}
	$posts = get_posts(
		array(
			'post_type'      => 'pronb_note_page',
			'post_status'    => 'publish',
			'posts_per_page' => -1,
			'meta_query'     => array( array( 'key' => '_pronb_workspace_id', 'value' => $ws ) ), // phpcs:ignore WordPress.DB.SlowDBQuery.slow_db_query_meta_query -- Same query as GET /notes.
		)
	);
	$ask = new WP_REST_Request( 'GET' );
	$ask->set_param( 'workspace_id', $ws );
	$templates = pronb_api_get_templates( $ask );
	return rest_ensure_response(
		array(
			'notes'     => array_map( 'pronb_note_list_row', $posts ),
			'contents'  => array_map( 'pronb_note_payload', $posts ),
			'templates' => is_wp_error( $templates ) ? array() : $templates->get_data(),
		)
	);
}
