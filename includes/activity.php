<?php
/**
 * Activity log for shared workspaces (1.1.0, gap 4 of the December review, issue #49).
 *
 * Table {prefix}pronb_activity records who opened, added, changed, deleted, restored,
 * invited or removed what in the business's shared workspaces. People's own (personal)
 * workspaces are never logged. Entries are written after a successful REST call of this
 * plugin (filters rest_request_before_callbacks / rest_request_after_callbacks), so the
 * features themselves don't change. "Opened" is kept once a day per person and item, and
 * repeated saves of one note by one person within an hour make a single "changed" entry.
 *
 * The notebook owner sees every shared workspace's log on the portal Activity page (filters
 * and a CSV download); staff see the workspaces they manage. Kept for
 * pronb_activity_months() months (option pronb_activity_months, 1 to 36, default 12; 0 =
 * don't record), purged daily with the trash. Included in WordPress's personal data export
 * and erase, removed with the workspace, the account and on uninstall.
 *
 * Professional Notebook only.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/** How many months entries are kept; 0 turns the log off. */
function pronb_activity_months() {
	$months = (int) get_option( 'pronb_activity_months', 12 );
	return max( 0, min( 36, (int) apply_filters( 'pronb_activity_months', $months ) ) );
}

/** Labels for the actions, as the portal and the CSV show them ("Ana <label> <item>"). */
function pronb_activity_labels() {
	return array(
		'opened_workspace'  => __( 'opened the workspace', 'professional-notebook' ),
		'opened'            => __( 'opened', 'professional-notebook' ),
		'created'           => __( 'added', 'professional-notebook' ),
		'changed'           => __( 'changed', 'professional-notebook' ),
		'copied'            => __( 'copied', 'professional-notebook' ),
		'deleted'           => __( 'moved to the trash', 'professional-notebook' ),
		'restored'          => __( 'restored', 'professional-notebook' ),
		'deleted_forever'   => __( 'deleted for good', 'professional-notebook' ),
		'restored_version'  => __( 'restored an older version of', 'professional-notebook' ),
		'commented'         => __( 'commented on', 'professional-notebook' ),
		'uploaded'          => __( 'uploaded', 'professional-notebook' ),
		'invited'           => __( 'invited', 'professional-notebook' ),
		'invite_revoked'    => __( 'cancelled the invitation of', 'professional-notebook' ),
		'added_member'      => __( 'added', 'professional-notebook' ),
		'role_changed'      => __( 'changed the access of', 'professional-notebook' ),
		'removed_member'    => __( 'removed', 'professional-notebook' ),
		'joined'            => __( 'joined the workspace', 'professional-notebook' ),
		'workspace_changed' => __( 'changed the workspace', 'professional-notebook' ),
		'archived'          => __( 'archived the workspace', 'professional-notebook' ),
		'unarchived'        => __( 'took the workspace out of the archive', 'professional-notebook' ),
		'workspace_deleted' => __( 'moved the workspace to the trash', 'professional-notebook' ),
		'workspace_restored' => __( 'restored the workspace', 'professional-notebook' ),
	);
}

/** Groups for the portal's filter. */
function pronb_activity_groups() {
	return array(
		'opened'  => array( 'opened_workspace', 'opened' ),
		'changes' => array( 'created', 'changed', 'copied', 'commented', 'uploaded', 'restored_version' ),
		'deleted' => array( 'deleted', 'restored', 'deleted_forever', 'workspace_deleted', 'workspace_restored' ),
		'people'  => array( 'invited', 'invite_revoked', 'added_member', 'role_changed', 'removed_member', 'joined' ),
		'workspace' => array( 'workspace_changed', 'archived', 'unarchived', 'workspace_deleted', 'workspace_restored' ),
	);
}

function pronb_activity_table() {
	global $wpdb;
	return $wpdb->prefix . 'pronb_activity';
}

/**
 * Records one entry. $ws must be a shared workspace; anything else is ignored.
 * Returns true when a row was written or refreshed.
 */
function pronb_log_activity( $ws, $action, $type = '', $object_id = 0, $title = '', $target = 0, $user_id = null ) {
	global $wpdb;
	$ws      = absint( $ws );
	$user_id = null === $user_id ? get_current_user_id() : absint( $user_id );
	if ( ! $ws || ! $user_id || ! pronb_activity_months() || ! isset( pronb_activity_labels()[ $action ] ) || 'shared' !== pronb_workspace_kind( $ws ) ) {
		return false;
	}
	// Who opened what is about clients: the business's own people opening their workspaces is noise.
	if ( in_array( $action, array( 'opened', 'opened_workspace' ), true ) && user_can( $user_id, 'pronb_manage_workspaces' ) ) {
		return false;
	}
	$table = pronb_activity_table();
	$now   = current_time( 'mysql', true );
	$title = wp_strip_all_tags( (string) $title );
	$title = function_exists( 'mb_substr' ) ? mb_substr( $title, 0, 190 ) : substr( $title, 0, 190 );

	// phpcs:disable WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- the plugin's own log table.
	if ( in_array( $action, array( 'opened', 'opened_workspace', 'changed' ), true ) ) {
		$since = 'changed' === $action ? gmdate( 'Y-m-d H:i:s', time() - HOUR_IN_SECONDS ) : gmdate( 'Y-m-d 00:00:00' );
		$id    = $wpdb->get_var( $wpdb->prepare( "SELECT id FROM {$table} WHERE user_id = %d AND workspace_id = %d AND action = %s AND object_id = %d AND created_at >= %s ORDER BY id DESC LIMIT 1", $user_id, $ws, $action, absint( $object_id ), $since ) );
		if ( $id ) {
			if ( 'changed' !== $action ) {
				return false; // Opened once a day is enough.
			}
			return (bool) $wpdb->update( $table, array( 'created_at' => $now, 'title' => $title ), array( 'id' => (int) $id ) );
		}
	}
	$ok = $wpdb->insert(
		$table,
		array(
			'workspace_id' => $ws,
			'user_id'      => $user_id,
			'action'       => $action,
			'object_type'  => sanitize_key( $type ),
			'object_id'    => absint( $object_id ),
			'title'        => $title,
			'target_id'    => absint( $target ),
			'created_at'   => $now,
		)
	);
	// phpcs:enable
	return (bool) $ok;
}

/** The note's workspace, kind (note or folder) and title, read before the call changes it. */
function pronb_activity_note( $id ) {
	$post = get_post( absint( $id ) );
	if ( ! $post || 'pronb_note_page' !== $post->post_type ) {
		return null;
	}
	return array(
		'ws'    => (int) get_post_meta( $post->ID, '_pronb_workspace_id', true ),
		'type'  => $post->post_parent ? 'note' : 'folder',
		'id'    => $post->ID,
		'title' => $post->post_title,
	);
}

function pronb_activity_person( $user_id ) {
	$u = get_userdata( absint( $user_id ) );
	return $u ? $u->display_name : '';
}

/**
 * What a request will log: a list of entries, with values the callback may still fill in
 * from its answer ('from_response'). Worked out before the callback runs, so titles of items
 * that get deleted are still known.
 */
function pronb_activity_plan( $request ) {
	$m      = $request->get_method();
	$route  = (string) $request->get_route();
	$prefix = '/professional-notebook/v1';
	if ( 0 !== strpos( $route, $prefix . '/' ) ) {
		return array();
	}
	$path = substr( $route, strlen( $prefix ) );
	$p    = (array) $request->get_json_params();

	if ( 'GET' === $m && '/notes' === $path ) {
		return array( array( 'ws' => absint( $request->get_param( 'workspace_id' ) ), 'action' => 'opened_workspace', 'type' => 'workspace' ) );
	}
	if ( preg_match( '#^/notes/(\d+)(/.*)?$#', $path, $x ) ) {
		$note = pronb_activity_note( $x[1] );
		if ( ! $note ) {
			return array();
		}
		$rest = isset( $x[2] ) ? $x[2] : '';
		if ( 'POST' === $m && '/documents' === $rest ) {
			return array( array( 'ws' => $note['ws'], 'action' => 'uploaded', 'type' => 'file', 'from_response' => 'media' ) );
		}
		$map  = array(
			'GET'    => array( '' => 'opened' ),
			'PUT'    => array( '' => 'changed' ),
			'DELETE' => array( '' => 'deleted', '/forever' => 'deleted_forever' ),
			'POST'   => array( '/restore' => 'restored', '/copy' => 'copied', '/comments' => 'commented' ),
		);
		$action = isset( $map[ $m ][ $rest ] ) ? $map[ $m ][ $rest ] : '';
		if ( 'POST' === $m && preg_match( '#^/history/\d+/restore$#', $rest ) ) {
			$action = 'restored_version';
		}
		if ( ! $action ) {
			return array();
		}
		return array( array( 'ws' => $note['ws'], 'action' => $action, 'type' => $note['type'], 'object' => $note['id'], 'title' => $note['title'] ) );
	}
	if ( 'POST' === $m && '/notes/create' === $path ) {
		return array(
			array(
				'ws'            => absint( $p['workspace_id'] ?? 0 ),
				'action'        => 'created',
				'type'          => empty( $p['parent_id'] ) ? 'folder' : 'note',
				'title'         => sanitize_text_field( (string) ( $p['title'] ?? '' ) ),
				'from_response' => 'id',
			),
		);
	}
	if ( 'POST' === $m && '/media' === $path ) {
		return array( array( 'ws' => absint( $request->get_param( 'workspace_id' ) ), 'action' => 'uploaded', 'type' => 'file', 'from_response' => 'media' ) );
	}
	if ( 'DELETE' === $m && preg_match( '#^/documents/(\d+)$#', $path, $x ) && 'pronb_media' === get_post_type( (int) $x[1] ) ) {
		return array( array( 'ws' => (int) get_post_meta( (int) $x[1], '_pronb_workspace_id', true ), 'action' => 'deleted_forever', 'type' => 'file', 'object' => (int) $x[1], 'title' => get_the_title( (int) $x[1] ) ) );
	}
	if ( preg_match( '#^/workspaces/(\d+)/users(?:/(\d+))?$#', $path, $x ) ) {
		$ws = (int) $x[1];
		if ( 'POST' === $m && empty( $x[2] ) ) {
			return array( array( 'ws' => $ws, 'action' => 'added_member', 'type' => 'person', 'title' => sanitize_email( (string) ( $p['email'] ?? '' ) ), 'from_response' => 'member' ) );
		}
		if ( ! empty( $x[2] ) && in_array( $m, array( 'PUT', 'DELETE' ), true ) ) {
			$uid = (int) $x[2];
			return array( array( 'ws' => $ws, 'action' => 'DELETE' === $m ? 'removed_member' : 'role_changed', 'type' => 'person', 'title' => pronb_activity_person( $uid ), 'target' => $uid ) );
		}
		return array();
	}
	if ( 'DELETE' === $m && preg_match( '#^/workspaces/(\d+)/invites/(\d+)$#', $path, $x ) ) {
		$invite = pronb_get_invite( (int) $x[2] );
		return $invite ? array( array( 'ws' => (int) $invite->workspace_id, 'action' => 'invite_revoked', 'type' => 'invite', 'title' => $invite->email ) ) : array();
	}
	if ( 'DELETE' === $m && preg_match( '#^/portal/invites/(\d+)$#', $path, $x ) ) {
		$invite = pronb_get_invite( (int) $x[1] );
		return $invite ? array( array( 'ws' => (int) $invite->workspace_id, 'action' => 'invite_revoked', 'type' => 'invite', 'title' => $invite->email ) ) : array();
	}
	if ( 'POST' === $m && '/portal/invites' === $path ) {
		return array( array( 'action' => 'invited', 'from_response' => 'invites' ) );
	}
	if ( 'PATCH' === $m && preg_match( '#^/portal/members/(\d+)$#', $path, $x ) ) {
		$uid  = (int) $x[1];
		$list = array();
		foreach ( (array) ( $p['workspaces'] ?? array() ) as $c ) {
			$c      = (array) $c;
			$list[] = array(
				'ws'     => absint( $c['id'] ?? 0 ),
				'action' => empty( $c['role'] ) ? 'removed_member' : 'role_changed',
				'type'   => 'person',
				'title'  => pronb_activity_person( $uid ),
				'target' => $uid,
			);
		}
		return $list;
	}
	if ( 'POST' === $m && ( '/join' === $path || preg_match( '#^/invites/[A-Fa-f0-9]{64}/accept$#', $path ) ) ) {
		return array( array( 'action' => 'joined', 'type' => 'workspace', 'from_response' => 'workspace' ) );
	}
	if ( preg_match( '#^/(?:portal/)?workspaces/(\d+)$#', $path, $x ) && in_array( $m, array( 'PUT', 'PATCH', 'DELETE' ), true ) ) {
		$ws  = (int) $x[1];
		$row = pronb_get_workspace_row( $ws );
		if ( ! $row ) {
			return array();
		}
		$action = 'DELETE' === $m ? 'workspace_deleted' : 'workspace_changed';
		if ( 'PATCH' === $m && isset( $p['archived'] ) && (bool) $p['archived'] !== (bool) $row->archived ) {
			$action = $p['archived'] ? 'archived' : 'unarchived';
		}
		return array( array( 'ws' => $ws, 'action' => $action, 'type' => 'workspace', 'title' => $row->workspace_name ) );
	}
	if ( 'POST' === $m && preg_match( '#^/trash/workspaces/(\d+)$#', $path, $x ) ) {
		$row = pronb_get_workspace_row( (int) $x[1] );
		return $row ? array( array( 'ws' => (int) $x[1], 'action' => 'workspace_restored', 'type' => 'workspace', 'title' => $row->workspace_name ) ) : array();
	}
	return array();
}

$GLOBALS['pronb_activity_pending'] = array();

add_filter( 'rest_request_before_callbacks', 'pronb_activity_before', 10, 3 );
function pronb_activity_before( $response, $handler, $request ) {
	if ( is_wp_error( $response ) || ! is_user_logged_in() || ! pronb_activity_months() ) {
		return $response;
	}
	$plan = pronb_activity_plan( $request );
	if ( $plan ) {
		$GLOBALS['pronb_activity_pending'][ spl_object_id( $request ) ] = $plan;
	}
	return $response;
}

add_filter( 'rest_request_after_callbacks', 'pronb_activity_after', 10, 3 );
function pronb_activity_after( $response, $handler, $request ) {
	$key = spl_object_id( $request );
	if ( empty( $GLOBALS['pronb_activity_pending'][ $key ] ) ) {
		return $response;
	}
	$plan = $GLOBALS['pronb_activity_pending'][ $key ];
	unset( $GLOBALS['pronb_activity_pending'][ $key ] );
	if ( is_wp_error( $response ) ) {
		return $response;
	}
	$res = rest_ensure_response( $response );
	if ( $res->get_status() >= 300 ) {
		return $response;
	}
	$data = (array) $res->get_data();
	foreach ( $plan as $e ) {
		$e = array_merge( array( 'ws' => 0, 'type' => '', 'object' => 0, 'title' => '', 'target' => 0 ), $e );
		switch ( isset( $e['from_response'] ) ? $e['from_response'] : '' ) {
			case 'id':
				$e['object'] = absint( $data['id'] ?? 0 );
				break;
			case 'media':
				$e['object'] = absint( $data['id'] ?? 0 );
				$e['title']  = (string) ( $data['name'] ?? '' );
				break;
			case 'member':
				if ( 'already_member' === ( $data['status'] ?? '' ) ) {
					continue 2;
				}
				$u = get_user_by( 'email', $e['title'] );
				if ( $u && pronb_get_stored_workspace_role( $e['ws'], $u->ID ) ) {
					$e['target'] = $u->ID;
					$e['title']  = $u->display_name;
				} else {
					$e['action'] = 'invited';
					$e['type']   = 'invite';
				}
				break;
			case 'workspace':
				$e['ws']    = absint( $data['workspace_id'] ?? 0 );
				$row        = pronb_get_workspace_row( $e['ws'] );
				$e['title'] = $row ? $row->workspace_name : '';
				break;
			case 'invites':
				foreach ( (array) ( $data['results'] ?? array() ) as $r ) {
					$r = (array) $r;
					if ( in_array( $r['status'] ?? '', array( 'invited', 'added' ), true ) ) {
						$u = 'added' === $r['status'] ? get_user_by( 'email', (string) $r['email'] ) : null;
						pronb_log_activity( absint( $r['workspace_id'] ?? 0 ), $u ? 'added_member' : 'invited', $u ? 'person' : 'invite', 0, $u ? $u->display_name : (string) $r['email'], $u ? $u->ID : 0 );
					}
				}
				continue 2;
		}
		pronb_log_activity( $e['ws'], $e['action'], $e['type'], $e['object'], $e['title'], $e['target'] );
	}
	return $response;
}

/* ---------- Portal: list, CSV, setting ---------- */

add_action( 'rest_api_init', 'pronb_register_activity_routes' );
function pronb_register_activity_routes() {
	$ns     = 'professional-notebook/v1';
	$staff  = function () {
		return current_user_can( 'pronb_manage_workspaces' );
	};
	register_rest_route( $ns, '/portal/activity', array( 'methods' => 'GET', 'callback' => 'pronb_api_portal_activity', 'permission_callback' => $staff ) );
	register_rest_route( $ns, '/portal/activity.csv', array( 'methods' => 'GET', 'callback' => 'pronb_api_portal_activity_csv', 'permission_callback' => $staff ) );
	register_rest_route( $ns, '/portal/activity/settings', array( 'methods' => 'POST', 'callback' => 'pronb_api_portal_activity_settings', 'permission_callback' => 'pronb_can_manage_notebook' ) );
}

/** Shared workspaces whose log the current user may read: all for the owner, managed ones for staff. */
function pronb_activity_workspaces() {
	global $wpdb;
	// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- the plugin's own table.
	$rows = $wpdb->get_results( "SELECT id, workspace_name FROM {$wpdb->prefix}pronb_workspaces WHERE kind = 'shared' ORDER BY workspace_name" ) ?: array();
	$out  = array();
	foreach ( $rows as $r ) {
		if ( pronb_user_can_manage_shared_workspace( (int) $r->id ) ) {
			$out[ (int) $r->id ] = $r->workspace_name;
		}
	}
	return $out;
}

/** Rows for the filters in $request, newest first. */
function pronb_activity_query( $request, $limit, $offset = 0 ) {
	global $wpdb;
	$table   = pronb_activity_table();
	$allowed = array_keys( pronb_activity_workspaces() );
	$ws      = absint( $request->get_param( 'workspace_id' ) );
	if ( $ws ) {
		$allowed = in_array( $ws, $allowed, true ) ? array( $ws ) : array();
	}
	if ( ! $allowed ) {
		return array( array(), 0 );
	}
	$where = 'workspace_id IN (' . implode( ',', array_fill( 0, count( $allowed ), '%d' ) ) . ')';
	$args  = $allowed;
	$user  = absint( $request->get_param( 'user_id' ) );
	if ( $user ) {
		$where .= ' AND (user_id = %d OR target_id = %d)';
		$args[] = $user;
		$args[] = $user;
	}
	$group  = sanitize_key( (string) $request->get_param( 'group' ) );
	$groups = pronb_activity_groups();
	if ( isset( $groups[ $group ] ) ) {
		$where .= ' AND action IN (' . implode( ',', array_fill( 0, count( $groups[ $group ] ), '%s' ) ) . ')';
		$args   = array_merge( $args, $groups[ $group ] );
	}
	$days = absint( $request->get_param( 'days' ) );
	if ( $days ) {
		$where .= ' AND created_at >= %s';
		$args[] = gmdate( 'Y-m-d H:i:s', time() - $days * DAY_IN_SECONDS );
	}
	// phpcs:disable WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching, WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- the plugin's own table; $where holds only placeholders.
	$total = (int) $wpdb->get_var( $wpdb->prepare( "SELECT COUNT(*) FROM {$table} WHERE {$where}", $args ) );
	$rows  = $wpdb->get_results( $wpdb->prepare( "SELECT * FROM {$table} WHERE {$where} ORDER BY created_at DESC, id DESC LIMIT %d OFFSET %d", array_merge( $args, array( $limit, $offset ) ) ) ) ?: array();
	// phpcs:enable
	return array( $rows, $total );
}

function pronb_activity_row_for_app( $r, $names, $workspaces ) {
	$labels = pronb_activity_labels();
	$uid    = (int) $r->user_id;
	if ( ! isset( $names[ $uid ] ) ) {
		$names[ $uid ] = pronb_activity_person( $uid );
	}
	return array(
		'id'             => (int) $r->id,
		'at'             => mysql_to_rfc3339( $r->created_at ),
		'user_id'        => $uid,
		'user_name'      => '' !== $names[ $uid ] ? $names[ $uid ] : __( 'Deleted account', 'professional-notebook' ),
		'action'         => $r->action,
		'label'          => isset( $labels[ $r->action ] ) ? $labels[ $r->action ] : $r->action,
		'workspace_id'   => (int) $r->workspace_id,
		'workspace_name' => isset( $workspaces[ (int) $r->workspace_id ] ) ? $workspaces[ (int) $r->workspace_id ] : '',
		'object_type'    => $r->object_type,
		'object_id'      => (int) $r->object_id,
		'title'          => $r->title,
		'target_id'      => (int) $r->target_id,
	);
}

function pronb_api_portal_activity( $request ) {
	$per        = 50;
	$page       = max( 1, absint( $request->get_param( 'page' ) ) );
	$workspaces = pronb_activity_workspaces();
	list( $rows, $total ) = pronb_activity_query( $request, $per, ( $page - 1 ) * $per );
	$names = array();
	$items = array();
	foreach ( $rows as $r ) {
		$items[] = pronb_activity_row_for_app( $r, $names, $workspaces );
	}
	// People who appear in these workspaces' log, for the filter.
	$people = array();
	if ( $workspaces ) {
		global $wpdb;
		$ids = array_keys( $workspaces );
		// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching, WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- the plugin's own table; placeholders only.
		$uids = $wpdb->get_col( $wpdb->prepare( 'SELECT DISTINCT user_id FROM %i WHERE workspace_id IN (' . implode( ',', array_fill( 0, count( $ids ), '%d' ) ) . ')', array_merge( array( pronb_activity_table() ), $ids ) ) );
		foreach ( $uids as $uid ) {
			$name = pronb_activity_person( $uid );
			if ( '' !== $name ) {
				$people[] = array( 'id' => (int) $uid, 'name' => $name );
			}
		}
		usort(
			$people,
			function ( $a, $b ) {
				return strcasecmp( $a['name'], $b['name'] );
			}
		);
	}
	$ws_list = array();
	foreach ( $workspaces as $id => $name ) {
		$ws_list[] = array( 'id' => $id, 'name' => $name );
	}
	return rest_ensure_response(
		array(
			'items'      => $items,
			'total'      => $total,
			'page'       => $page,
			'pages'      => max( 1, (int) ceil( $total / $per ) ),
			'workspaces' => $ws_list,
			'people'     => $people,
			'months'     => pronb_activity_months(),
			'can_change' => current_user_can( 'pronb_manage_notebook' ),
		)
	);
}

function pronb_api_portal_activity_csv( $request ) {
	$workspaces = pronb_activity_workspaces();
	list( $rows ) = pronb_activity_query( $request, 10000 );
	$names = array();
	$lines = array( implode( ',', array_map( 'pronb_csv_cell', array( 'Time (UTC)', 'Person', 'Did', 'Item', 'Kind', 'Workspace' ) ) ) );
	foreach ( $rows as $r ) {
		$a       = pronb_activity_row_for_app( $r, $names, $workspaces );
		$lines[] = implode( ',', array_map( 'pronb_csv_cell', array( $r->created_at, $a['user_name'], $a['label'], $a['title'], $a['object_type'], $a['workspace_name'] ) ) );
	}
	$response = new WP_REST_Response( implode( "\r\n", $lines ) . "\r\n" );
	$response->header( 'Content-Type', 'text/csv; charset=utf-8' );
	$response->header( 'Content-Disposition', 'attachment; filename="activity-' . gmdate( 'Y-m-d' ) . '.csv"' );
	return $response;
}

/**
 * Sends the no-cache headers before a REST download is echoed, and stops WordPress
 * sending them again afterwards (before 6.3 it sent them after rest_pre_serve_request,
 * which warned "headers already sent").
 */
function pronb_rest_download_nocache( $server ) {
	foreach ( wp_get_nocache_headers() as $header => $header_value ) {
		if ( $header_value ) {
			$server->send_header( $header, $header_value );
		}
	}
	add_filter( 'rest_send_nocache_headers', '__return_false', 99 );
}

add_filter( 'rest_pre_serve_request', 'pronb_serve_activity_csv', 10, 4 );
function pronb_serve_activity_csv( $served, $result, $request, $server ) {
	if ( $served || '/professional-notebook/v1/portal/activity.csv' !== $request->get_route() || 200 !== $result->get_status() || ! is_string( $result->get_data() ) ) {
		return $served;
	}
	foreach ( $result->get_headers() as $name => $value ) {
		$server->send_header( $name, $value );
	}
	pronb_rest_download_nocache( $server );
	echo $result->get_data(); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- CSV, cells quoted by pronb_csv_cell().
	return true;
}

function pronb_api_portal_activity_settings( $request ) {
	$months = absint( $request->get_param( 'months' ) );
	if ( ! in_array( $months, array( 0, 1, 3, 6, 12, 24, 36 ), true ) ) {
		return new WP_Error( 'invalid', __( 'Choose how long to keep the activity log.', 'professional-notebook' ), array( 'status' => 400 ) );
	}
	update_option( 'pronb_activity_months', $months, false );
	if ( ! $months ) {
		pronb_purge_activity( 0 );
	}
	return rest_ensure_response( array( 'months' => pronb_activity_months() ) );
}

/* ---------- Cleanup ---------- */

/** Deletes entries older than $months months (0 = all). */
function pronb_purge_activity( $months ) {
	global $wpdb;
	$table = pronb_activity_table();
	// phpcs:disable WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- the plugin's own table.
	if ( ! $months ) {
		$wpdb->query( "DELETE FROM {$table}" );
	} else {
		$wpdb->query( $wpdb->prepare( "DELETE FROM {$table} WHERE created_at < %s", gmdate( 'Y-m-d H:i:s', strtotime( '-' . (int) $months . ' months' ) ) ) );
	}
	// phpcs:enable
}

add_action( 'pronb_trash_purge', 'pronb_run_activity_purge' );
function pronb_run_activity_purge() {
	pronb_purge_activity( pronb_activity_months() );
}

/** A workspace deleted for good takes its log with it. */
function pronb_delete_workspace_activity( $ws ) {
	global $wpdb;
	// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- the plugin's own table.
	$wpdb->delete( pronb_activity_table(), array( 'workspace_id' => absint( $ws ) ) );
}

/** A deleted account: its own entries go; entries about it keep no name. */
add_action( 'delete_user', 'pronb_delete_user_activity' );
add_action( 'wpmu_delete_user', 'pronb_delete_user_activity' );
function pronb_delete_user_activity( $user_id ) {
	global $wpdb;
	$user  = get_userdata( $user_id );
	$table = pronb_activity_table();
	// phpcs:disable WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- the plugin's own table.
	$wpdb->delete( $table, array( 'user_id' => absint( $user_id ) ) );
	$wpdb->update( $table, array( 'title' => '', 'target_id' => 0 ), array( 'target_id' => absint( $user_id ) ) );
	if ( $user && $user->user_email ) {
		$wpdb->update( $table, array( 'title' => '' ), array( 'object_type' => 'invite', 'title' => $user->user_email ) );
	}
	// phpcs:enable
}

/* ---------- Personal data export and erase ---------- */

add_filter( 'wp_privacy_personal_data_exporters', 'pronb_register_activity_exporter' );
function pronb_register_activity_exporter( $exporters ) {
	$exporters['professional-notebook-activity'] = array(
		'exporter_friendly_name' => __( 'Professional Notebook: activity log', 'professional-notebook' ),
		'callback'               => 'pronb_export_activity',
	);
	return $exporters;
}

function pronb_export_activity( $email, $page = 1 ) {
	global $wpdb;
	$user = get_user_by( 'email', $email );
	if ( ! $user ) {
		return array( 'data' => array(), 'done' => true );
	}
	$per    = 500;
	$labels = pronb_activity_labels();
	$table  = pronb_activity_table();
	// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- the plugin's own table.
	$rows = $wpdb->get_results( $wpdb->prepare( "SELECT * FROM {$table} WHERE user_id = %d ORDER BY id LIMIT %d OFFSET %d", $user->ID, $per, ( max( 1, (int) $page ) - 1 ) * $per ) ) ?: array();
	$data = array();
	foreach ( $rows as $r ) {
		$ws     = pronb_get_workspace_row( (int) $r->workspace_id );
		$data[] = array(
			'group_id'    => 'professional-notebook-activity',
			'group_label' => __( 'Notebook activity', 'professional-notebook' ),
			'item_id'     => 'pronb-activity-' . $r->id,
			'data'        => array(
				array( 'name' => __( 'Time (UTC)', 'professional-notebook' ), 'value' => $r->created_at ),
				array( 'name' => __( 'Did', 'professional-notebook' ), 'value' => isset( $labels[ $r->action ] ) ? $labels[ $r->action ] : $r->action ),
				array( 'name' => __( 'Item', 'professional-notebook' ), 'value' => $r->title ),
				array( 'name' => __( 'Workspace', 'professional-notebook' ), 'value' => $ws ? $ws->workspace_name : '' ),
			),
		);
	}
	return array( 'data' => $data, 'done' => count( $rows ) < $per );
}

add_filter( 'wp_privacy_personal_data_erasers', 'pronb_register_activity_eraser' );
function pronb_register_activity_eraser( $erasers ) {
	$erasers['professional-notebook-activity'] = array(
		'eraser_friendly_name' => __( 'Professional Notebook: activity log', 'professional-notebook' ),
		'callback'             => 'pronb_erase_activity',
	);
	return $erasers;
}

function pronb_erase_activity( $email, $page = 1 ) {
	global $wpdb;
	$user  = get_user_by( 'email', $email );
	$table = pronb_activity_table();
	$count = 0;
	// phpcs:disable WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- the plugin's own table.
	if ( $user ) {
		$count += (int) $wpdb->delete( $table, array( 'user_id' => $user->ID ) );
		$count += (int) $wpdb->update( $table, array( 'title' => '', 'target_id' => 0 ), array( 'target_id' => $user->ID ) );
	}
	$count += (int) $wpdb->update( $table, array( 'title' => '' ), array( 'object_type' => 'invite', 'title' => $email ) );
	// phpcs:enable
	return array( 'items_removed' => $count > 0, 'items_retained' => false, 'messages' => array(), 'done' => true );
}
