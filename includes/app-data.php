<?php
/**
 * Data the app needs before it can draw (1.0.0 phone first).
 *
 * - The workspace list says who each workspace is from and, for those who run it, how many
 *   clients and waiting invitations it has (pronb_workspace_list_details()).
 * - The app page carries the signed-in person, their workspace list and their home data
 *   (window.pronbPreload), so the first screen needs no REST call. Each part is produced by
 *   the same REST route the app calls later, with the same permission checks.
 * - The split app's extra files (build/*.js chunks) are listed for the offline copy.
 *
 * Professional-only.
 *
 * @package Professional_Notebook
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Extra fields for rows of GET /workspaces (each row has id, kind and role).
 *
 * - changed: when a note or folder in the workspace last changed (ISO 8601, UTC), or ''.
 * - people: members, for those who may see every member (not clients of a shared workspace).
 * - clients: Viewers and Contributors of a shared workspace, for its owner and Managers.
 * - invites: invitations waiting in a workspace, for its owner and Managers.
 * - owner_name: the workspace owner's name, on someone else's personal workspace.
 *
 * @param array $rows    Workspace rows.
 * @param int   $user_id The signed-in person.
 * @return array
 */
function pronb_workspace_list_details( $rows, $user_id ) {
	global $wpdb;
	$ids = array_values( array_unique( array_map( 'intval', wp_list_pluck( $rows, 'id' ) ) ) );
	if ( ! $ids ) {
		return $rows;
	}
	$in = implode( ',', array_fill( 0, count( $ids ), '%d' ) );

	// Members by workspace and role.
	$counts = array();
	$owners = array();
	// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching, WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- the plugin's own table; placeholders built above.
	$members = $wpdb->get_results( $wpdb->prepare( "SELECT workspace_id, user_id, app_role FROM {$wpdb->prefix}pronb_workspace_members WHERE workspace_id IN ($in)", $ids ) ) ?: array();
	foreach ( $members as $m ) {
		$ws = (int) $m->workspace_id;
		if ( ! isset( $counts[ $ws ] ) ) {
			$counts[ $ws ] = array( 'all' => 0, 'clients' => 0 );
		}
		++$counts[ $ws ]['all'];
		if ( in_array( $m->app_role, array( 'viewer', 'contributor' ), true ) ) {
			++$counts[ $ws ]['clients'];
		}
		if ( 'owner' === $m->app_role && ! isset( $owners[ $ws ] ) ) {
			$owners[ $ws ] = (int) $m->user_id;
		}
	}

	// Invitations still waiting (not accepted, not expired).
	$invites = array();
	if ( function_exists( 'pronb_invites_table' ) ) {
		// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching, WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.PreparedSQL.NotPrepared -- the plugin's own table; placeholders built above.
		$waiting = $wpdb->get_results( $wpdb->prepare( 'SELECT workspace_id, COUNT(*) AS n FROM %i WHERE accepted_at IS NULL AND expires_at > %s AND workspace_id IN (' . $in . ') GROUP BY workspace_id', array_merge( array( pronb_invites_table(), gmdate( 'Y-m-d H:i:s' ) ), $ids ) ) ) ?: array();
		foreach ( $waiting as $w ) {
			$invites[ (int) $w->workspace_id ] = (int) $w->n;
		}
	}

	// Last change to a folder or note.
	$changed = array();
	// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching, WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- one grouped query for the whole list; placeholders built above.
	$latest = $wpdb->get_results( $wpdb->prepare( "SELECT pm.meta_value AS ws, MAX(p.post_modified_gmt) AS t FROM {$wpdb->posts} p INNER JOIN {$wpdb->postmeta} pm ON pm.post_id = p.ID AND pm.meta_key = '_pronb_workspace_id' WHERE p.post_type = 'pronb_note_page' AND p.post_status = 'publish' AND pm.meta_value IN ($in) GROUP BY pm.meta_value", $ids ) ) ?: array();
	foreach ( $latest as $l ) {
		if ( $l->t && '0000-00-00 00:00:00' !== $l->t ) {
			$changed[ (int) $l->ws ] = mysql_to_rfc3339( $l->t );
		}
	}

	foreach ( $rows as &$row ) {
		$ws      = (int) $row['id'];
		$runs    = in_array( $row['role'], array( 'owner', 'organizer' ), true );
		$limited = 'shared' === $row['kind'] && ! in_array( $row['role'], array( 'owner', 'organizer', 'user' ), true );

		$row['changed'] = $changed[ $ws ] ?? '';
		if ( ! $limited ) {
			$row['people'] = $counts[ $ws ]['all'] ?? 0;
		}
		if ( $runs ) {
			$row['invites'] = $invites[ $ws ] ?? 0;
			if ( 'shared' === $row['kind'] ) {
				$row['clients'] = $counts[ $ws ]['clients'] ?? 0;
			}
		}
		if ( 'shared' !== $row['kind'] && 'owner' !== $row['role'] && ! empty( $owners[ $ws ] ) ) {
			$owner             = get_userdata( $owners[ $ws ] );
			$row['owner_name'] = $owner ? $owner->display_name : '';
		}
	}
	unset( $row );
	return $rows;
}

/**
 * The answer of one of the plugin's GET routes for the signed-in person, as the app would get it.
 *
 * @param string $route Route under professional-notebook/v1, e.g. '/me'.
 * @return mixed|null Data, or null when the route refused or failed.
 */
function pronb_preload_route( $route ) {
	$request  = new WP_REST_Request( 'GET', '/professional-notebook/v1' . $route );
	$response = rest_do_request( $request );
	if ( $response->is_error() || 200 !== $response->get_status() ) {
		return null;
	}
	return rest_get_server()->response_to_data( $response, false );
}

/**
 * window.pronbPreload for the app page: /me, /workspaces and /home, so the first screen
 * draws without waiting for them. Filter pronb_preload to change or turn it off (return null).
 */
function pronb_app_preload_script() {
	if ( ! is_user_logged_in() ) {
		return '';
	}
	$data = array(
		'me'         => pronb_preload_route( '/me' ),
		'workspaces' => pronb_preload_route( '/workspaces' ),
		'home'       => pronb_preload_route( '/home' ),
	);
	$data = apply_filters( 'pronb_preload', $data );
	if ( ! is_array( $data ) ) {
		return '';
	}
	// HEX flags: no "</script>" or "<!--" can end the inline script early.
	return 'window.pronbPreload = ' . wp_json_encode( $data, JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT ) . ';';
}

/**
 * The app's extra script files (code split off build/index.js, loaded when needed), for the
 * offline copy. Their names carry a content hash, so a changed file has a new name.
 *
 * @return string[] URLs.
 */
function pronb_app_chunk_urls() {
	$urls = array();
	foreach ( (array) glob( PRONB_PLUGIN_DIR . 'build/*.js' ) as $file ) {
		$name = basename( $file );
		if ( 'index.js' !== $name ) {
			$urls[] = PRONB_PLUGIN_URL . 'build/' . $name;
		}
	}
	sort( $urls );
	return $urls;
}

/**
 * WordPress 6.2 to 6.5 have no 'react-jsx-runtime' script, which the built app needs, so the
 * app never loaded there. Register the same small runtime on top of React when it is missing.
 */
function pronb_register_jsx_runtime() {
	if ( wp_script_is( 'react-jsx-runtime', 'registered' ) ) {
		return;
	}
	wp_register_script( 'react-jsx-runtime', false, array( 'react' ), '1', true );
	wp_add_inline_script(
		'react-jsx-runtime',
		'window.ReactJSXRuntime=window.ReactJSXRuntime||(function(R){function j(t,p,k){var a={};for(var n in p){if(Object.prototype.hasOwnProperty.call(p,n)&&n!=="children"){a[n]=p[n];}}if(k!==undefined){a.key=k;}var c=p&&p.children;return Array.isArray(c)?R.createElement.apply(null,[t,a].concat(c)):(c!==undefined?R.createElement(t,a,c):R.createElement(t,a));}return{jsx:j,jsxs:j,Fragment:R.Fragment};})(window.React);'
	);
}

