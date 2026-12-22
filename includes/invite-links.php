<?php
/**
 * Invite links (from Family Notebook !54): a workspace's join link, with a QR code
 * in the app, and "Join with a code" for everyone.
 *
 * Professional Notebook changes:
 * - A link is off until a Workspace owner or Manager turns it on (option
 *   pronb_join_links: workspace id => role). Turning it on makes a new code, so
 *   codes from 0.1.0 never come back to life; turning it off stops the code.
 * - Opening a link never joins by itself: the app shows a Join card and the person
 *   taps Join (POST /join with the REST nonce), like the email invitations.
 * - Roles for link joiners: Viewer (default), Contributor or Editor.
 * - The notebook owner cannot join members' own workspaces, as with invitations.
 * Email invitations (single-use tokens) stay in includes/invites.php.
 *
 * @package ProfessionalNotebook
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/** Roles a link can give. */
function pronb_join_roles_allowed() {
	return array( 'viewer', 'contributor', 'user' );
}

/** Workspace id => role, for workspaces whose link is on. */
function pronb_join_links() {
	$links = get_option( 'pronb_join_links', array() );
	return is_array( $links ) ? $links : array();
}

/** Role for people who join with the link, or '' when the link is off. */
function pronb_join_role( $ws_id ) {
	$links = pronb_join_links();
	if ( ! isset( $links[ $ws_id ] ) || ! pronb_join_link_allowed( $ws_id ) ) {
		return '';
	}
	return in_array( $links[ $ws_id ], pronb_join_roles_allowed(), true ) ? $links[ $ws_id ] : 'viewer';
}

/**
 * False when the link belongs to a client's own workspace and the notebook owner has turned
 * off inviting people to clients' workspaces (pronb_client_limits 'invite').
 */
function pronb_join_link_allowed( $ws_id ) {
	if ( ! function_exists( 'pronb_client_limits' ) || pronb_client_limits()['invite'] ) {
		return true;
	}
	$state = pronb_workspace_state( $ws_id );
	if ( ! $state || 'shared' === $state['kind'] ) {
		return true;
	}
	global $wpdb;
	// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- the plugin's own table.
	$owners = $wpdb->get_col( $wpdb->prepare( "SELECT user_id FROM {$wpdb->prefix}pronb_workspace_members WHERE workspace_id = %d AND app_role = 'owner'", $ws_id ) );
	foreach ( (array) $owners as $owner ) {
		if ( ! pronb_is_limited_account( (int) $owner ) ) {
			return true;
		}
	}
	return false;
}

/** The workspace's join link. */
function pronb_join_link( $code ) {
	return add_query_arg( 'pronb_join', rawurlencode( $code ), pronb_app_url() );
}

/** A join code typed or pasted: letters and digits, upper case. */
function pronb_clean_join_code( $code ) {
	return strtoupper( preg_replace( '/[^A-Za-z0-9]/', '', (string) $code ) );
}

/**
 * Adds a person to the workspace whose join code this is, when its link is on.
 *
 * @return int|WP_Error Workspace id, 0 for an unknown code or a link that is off.
 */
function pronb_join_workspace_by_code( $user_id, $code ) {
	global $wpdb;
	$code = pronb_clean_join_code( $code );
	if ( strlen( $code ) < 8 || ! $user_id ) {
		return 0;
	}
	// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- the plugin's own table.
	$row = $wpdb->get_row( $wpdb->prepare( "SELECT id, kind, archived FROM {$wpdb->prefix}pronb_workspaces WHERE join_code = %s", $code ) );
	if ( ! $row || ! empty( $row->archived ) ) {
		return 0;
	}
	$ws   = (int) $row->id;
	$role = pronb_join_role( $ws );
	if ( '' === $role ) {
		return 0;
	}
	if ( 'shared' !== $row->kind && pronb_is_notebook_owner( $user_id ) ) {
		return pronb_forbidden( __( 'The notebook owner cannot join members\' own workspaces.', 'professional-notebook' ) );
	}
	$table = $wpdb->prefix . 'pronb_workspace_members';
	// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- the plugin's own table.
	$existing = (int) $wpdb->get_var( $wpdb->prepare( 'SELECT COUNT(*) FROM %i WHERE workspace_id = %d AND user_id = %d', $table, $ws, $user_id ) );
	if ( 0 === $existing ) {
		// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery -- the plugin's own table.
		$wpdb->insert(
			$table,
			array(
				'workspace_id' => $ws,
				'user_id'      => $user_id,
				'app_role'     => $role,
			)
		);
	}
	return $ws;
}

/** The current code of a workspace. */
function pronb_workspace_join_code( $ws ) {
	global $wpdb;
	// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- the plugin's own table.
	return (string) $wpdb->get_var( $wpdb->prepare( "SELECT join_code FROM {$wpdb->prefix}pronb_workspaces WHERE id = %d", $ws ) );
}

/** A new code for a workspace; the old one stops working. */
function pronb_new_join_code( $ws ) {
	global $wpdb;
	// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- the plugin's own table.
	$wpdb->update( $wpdb->prefix . 'pronb_workspaces', array( 'join_code' => pronb_generate_join_code() ), array( 'id' => $ws ) );
}

/** GET /workspaces/{id}/invite: whether the link is on, and its link, code and role (owners and Managers). */
function pronb_api_get_invite( $request ) {
	$ws = intval( $request['id'] );
	if ( ! pronb_user_can_manage_workspace( $ws ) ) {
		return pronb_forbidden();
	}
	$role = pronb_join_role( $ws );
	if ( '' === $role ) {
		return rest_ensure_response( array( 'enabled' => false, 'code' => '', 'link' => '', 'role' => pronb_default_invite_role( $ws ) ) );
	}
	$code = pronb_workspace_join_code( $ws );
	return rest_ensure_response(
		array(
			'enabled' => true,
			'code'    => $code,
			'link'    => pronb_join_link( $code ),
			'role'    => $role,
		)
	);
}

/** PUT /workspaces/{id}/invite { enabled?, role? } */
function pronb_api_save_invite( $request ) {
	$ws = intval( $request['id'] );
	if ( ! pronb_user_can_manage_workspace( $ws ) ) {
		return pronb_forbidden();
	}
	$params = (array) $request->get_json_params();
	$links  = pronb_join_links();
	$was_on = isset( $links[ $ws ] );
	$on     = array_key_exists( 'enabled', $params ) ? rest_sanitize_boolean( $params['enabled'] ) : $was_on;
	if ( ! $on ) {
		unset( $links[ $ws ] );
	} else {
		$limit = pronb_check_invite_allowed( $ws, 0 );
		if ( $limit ) {
			return $limit;
		}
		$role         = $params['role'] ?? ( $was_on ? $links[ $ws ] : pronb_default_invite_role( $ws ) );
		$links[ $ws ] = in_array( $role, pronb_join_roles_allowed(), true ) ? $role : pronb_default_invite_role( $ws );
		if ( ! $was_on ) {
			pronb_new_join_code( $ws );
		}
	}
	update_option( 'pronb_join_links', $links, false );
	return pronb_api_get_invite( $request );
}

/** POST /workspaces/{id}/invite/reset: a new code; the old link stops working. */
function pronb_api_reset_invite( $request ) {
	$ws = intval( $request['id'] );
	if ( ! pronb_user_can_manage_workspace( $ws ) ) {
		return pronb_forbidden();
	}
	if ( '' === pronb_join_role( $ws ) ) {
		return new WP_Error( 'link_off', __( 'The invite link is off.', 'professional-notebook' ), array( 'status' => 400 ) );
	}
	pronb_new_join_code( $ws );
	return pronb_api_get_invite( $request );
}

/** POST /join { code }: join a workspace by its code (typed, or from an invite link). */
function pronb_api_join( $request ) {
	$uid   = get_current_user_id();
	$key   = 'pronb_rl_joinfail_' . $uid; // pronb_rl_ transients are removed on uninstall.
	$fails = (int) get_transient( $key );
	if ( $fails >= 10 ) {
		return new WP_Error( 'too_many', __( 'Too many wrong codes. Try again in an hour.', 'professional-notebook' ), array( 'status' => 429 ) );
	}
	$params = (array) $request->get_json_params();
	$ws     = pronb_join_workspace_by_code( $uid, $params['code'] ?? '' );
	if ( is_wp_error( $ws ) ) {
		return $ws;
	}
	if ( ! $ws ) {
		set_transient( $key, $fails + 1, HOUR_IN_SECONDS );
		return new WP_Error( 'not_found', __( 'No workspace has that code, or its invite link is off. Check it with the person who shared it.', 'professional-notebook' ), array( 'status' => 404 ) );
	}
	return rest_ensure_response(
		array(
			'workspace_id' => $ws,
			'name'         => pronb_workspace_name( $ws ),
			'role'         => pronb_get_workspace_role( $ws, $uid ),
		)
	);
}

/** Forget a workspace's link when the workspace is deleted. */
function pronb_forget_join_link( $ws ) {
	$links = pronb_join_links();
	if ( isset( $links[ $ws ] ) ) {
		unset( $links[ $ws ] );
		update_option( 'pronb_join_links', $links, false );
	}
}
