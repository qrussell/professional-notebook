<?php
/**
 * Staff tools and retention (1.1.0, gaps 11 and 13 of the December review, issues #51 and #20).
 *
 * - Staff contact cards (#20): each staff member fills in their own card (user meta
 *   pronb_staff_card: person_name, title, phone, email, photo_id) on the portal page "My
 *   contact card" (GET|POST /portal/my-card). Clients of a shared workspace see the card of the
 *   staff member who manages it (first Manager with a card), on top of the business profile;
 *   a contact set on the workspace itself still wins. Branding stays the owner's.
 * - Staff may upload images (role cap upload_files) for logos, covers and their card photo;
 *   the portal only takes images they uploaded themselves.
 * - Hand over a shared workspace to another staff member: POST /portal/workspaces/<id>/handover
 *   { to } (the notebook owner, or a Manager of the workspace). GET /portal/staff lists who can
 *   take it.
 * - Retention: archived shared workspaces are moved to the trash after the number of months
 *   the notebook owner chose (option pronb_archive_retention, 0 = never, the default; 6, 12, 24
 *   or 36), with an email to the owner 30 days before. Archive dates: option pronb_archived_at
 *   (workspace id => { at, warned }), set when a workspace is archived and kept in step daily.
 *   GET|POST /portal/retention.
 *
 * Professional Notebook only.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

add_action( 'rest_api_init', 'pronb_register_staff_tool_routes' );
function pronb_register_staff_tool_routes() {
	$ns    = 'professional-notebook/v1';
	$staff = function () {
		return current_user_can( 'pronb_manage_workspaces' );
	};
	register_rest_route(
		$ns,
		'/portal/my-card',
		array(
			array( 'methods' => 'GET', 'callback' => 'pronb_api_get_my_card', 'permission_callback' => $staff ),
			array( 'methods' => 'POST', 'callback' => 'pronb_api_save_my_card', 'permission_callback' => $staff ),
		)
	);
	register_rest_route( $ns, '/portal/staff', array( 'methods' => 'GET', 'callback' => 'pronb_api_staff_list', 'permission_callback' => $staff ) );
	register_rest_route( $ns, '/portal/workspaces/(?P<id>\d+)/handover', array( 'methods' => 'POST', 'callback' => 'pronb_api_handover_workspace', 'permission_callback' => $staff ) );
	register_rest_route(
		$ns,
		'/portal/retention',
		array(
			array( 'methods' => 'GET', 'callback' => 'pronb_api_get_retention', 'permission_callback' => $staff ),
			array( 'methods' => 'POST', 'callback' => 'pronb_api_save_retention', 'permission_callback' => 'pronb_can_manage_notebook' ),
		)
	);
}

/* ---------- Staff contact cards ---------- */

function pronb_staff_card_fields() {
	return array( 'person_name', 'title', 'phone', 'email', 'photo_id' );
}

/** A staff member's own card (empty fields when they haven't filled it in). */
function pronb_get_staff_card( $user_id ) {
	$saved = get_user_meta( $user_id, 'pronb_staff_card', true );
	$card  = array_fill_keys( pronb_staff_card_fields(), '' );
	$card['photo_id'] = 0;
	if ( is_array( $saved ) ) {
		$card = array_merge( $card, array_intersect_key( $saved, $card ) );
	}
	return $card;
}

function pronb_api_get_my_card() {
	$card          = pronb_get_staff_card( get_current_user_id() );
	$card['photo'] = pronb_image_url( $card['photo_id'], 'thumbnail' );
	// For the preview: what clients see where the card leaves a field empty.
	$card['business'] = pronb_business_card();
	return rest_ensure_response( $card );
}

function pronb_api_save_my_card( $request ) {
	$p = (array) $request->get_json_params();
	if ( ! empty( $p['photo_id'] ) && ! pronb_user_can_use_image( absint( $p['photo_id'] ) ) ) {
		return new WP_Error( 'invalid', __( 'Choose a photo you uploaded yourself.', 'professional-notebook' ), array( 'status' => 400 ) );
	}
	$clean = pronb_sanitize_business( array_intersect_key( $p, array_flip( pronb_staff_card_fields() ) ), pronb_business_defaults() );
	$card  = array_intersect_key( $clean, array_flip( pronb_staff_card_fields() ) );
	if ( '' === $card['person_name'] && '' === $card['title'] && '' === $card['phone'] && '' === $card['email'] && ! $card['photo_id'] ) {
		delete_user_meta( get_current_user_id(), 'pronb_staff_card' );
	} else {
		update_user_meta( get_current_user_id(), 'pronb_staff_card', $card );
	}
	return pronb_api_get_my_card();
}

/**
 * The business card with the managing staff member's own details on top, or $card unchanged.
 * The notebook owner's workspaces keep the business card.
 */
function pronb_staff_card_for_workspace( $ws, $card ) {
	global $wpdb;
	// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- the plugin's own table.
	$ids = $wpdb->get_col( $wpdb->prepare( "SELECT user_id FROM {$wpdb->prefix}pronb_workspace_members WHERE workspace_id = %d AND app_role = 'organizer' ORDER BY id", $ws ) );
	foreach ( $ids as $uid ) {
		$uid = (int) $uid;
		if ( ! user_can( $uid, 'pronb_manage_workspaces' ) || pronb_is_notebook_owner( $uid ) ) {
			continue;
		}
		$staff = pronb_get_staff_card( $uid );
		if ( '' === $staff['person_name'] ) {
			continue;
		}
		$card['person_name'] = $staff['person_name'];
		$card['title']       = $staff['title'];
		$card['phone']       = '' !== $staff['phone'] ? $staff['phone'] : $card['phone'];
		$card['email']       = '' !== $staff['email'] ? $staff['email'] : $card['email'];
		$card['photo']       = $staff['photo_id'] ? pronb_image_url( $staff['photo_id'], 'thumbnail' ) : '';
		$card['staff_id']    = $uid;
		return $card;
	}
	return $card;
}

/* Privacy export and erase of the card. */
add_filter( 'wp_privacy_personal_data_exporters', 'pronb_register_staff_card_exporter' );
function pronb_register_staff_card_exporter( $exporters ) {
	$exporters['professional-notebook-staff-card'] = array(
		'exporter_friendly_name' => __( 'Professional Notebook: staff contact card', 'professional-notebook' ),
		'callback'               => 'pronb_export_staff_card',
	);
	return $exporters;
}

function pronb_export_staff_card( $email, $page = 1 ) {
	$user = get_user_by( 'email', $email );
	$saved = $user ? get_user_meta( $user->ID, 'pronb_staff_card', true ) : '';
	if ( ! is_array( $saved ) ) {
		return array( 'data' => array(), 'done' => true );
	}
	$data = array();
	foreach ( pronb_get_staff_card( $user->ID ) as $k => $v ) {
		if ( '' !== (string) $v && 0 !== $v ) {
			$data[] = array( 'name' => $k, 'value' => 'photo_id' === $k ? (string) wp_get_attachment_url( (int) $v ) : (string) $v );
		}
	}
	return array( 'data' => array( array( 'group_id' => 'pronb-staff-card', 'group_label' => __( 'Notebook contact card', 'professional-notebook' ), 'item_id' => 'pronb-staff-card', 'data' => $data ) ), 'done' => true );
}

add_filter( 'wp_privacy_personal_data_erasers', 'pronb_register_staff_card_eraser' );
function pronb_register_staff_card_eraser( $erasers ) {
	$erasers['professional-notebook-staff-card'] = array(
		'eraser_friendly_name' => __( 'Professional Notebook: staff contact card', 'professional-notebook' ),
		'callback'             => 'pronb_erase_staff_card',
	);
	return $erasers;
}

function pronb_erase_staff_card( $email, $page = 1 ) {
	$user    = get_user_by( 'email', $email );
	$removed = $user && delete_user_meta( $user->ID, 'pronb_staff_card' );
	return array( 'items_removed' => (bool) $removed, 'items_retained' => false, 'messages' => array(), 'done' => true );
}

/* ---------- Hand over a shared workspace ---------- */

/** Staff members (not the notebook owner), for the hand-over list. */
function pronb_api_staff_list() {
	$out = array();
	foreach ( get_users( array( 'role' => 'pronb_staff', 'orderby' => 'display_name', 'number' => 500 ) ) as $u ) {
		if ( ! pronb_is_notebook_owner( $u->ID ) ) {
			$out[] = array( 'id' => (int) $u->ID, 'name' => $u->display_name );
		}
	}
	return rest_ensure_response( $out );
}

/**
 * POST /portal/workspaces/<id>/handover { to }: the staff member `to` becomes the workspace's
 * Manager and the other staff Managers leave it (the notebook owner always stays its owner).
 * Clients keep their access; they now see the new Manager's card.
 */
function pronb_api_handover_workspace( $request ) {
	global $wpdb;
	$ws = absint( $request['id'] );
	if ( ! pronb_user_can_manage_shared_workspace( $ws ) ) {
		return new WP_Error( 'not_found', __( 'Workspace not found.', 'professional-notebook' ), array( 'status' => 404 ) );
	}
	$to     = absint( $request->get_param( 'to' ) );
	$target = $to ? get_userdata( $to ) : null;
	if ( ! $target || ! in_array( 'pronb_staff', (array) $target->roles, true ) || pronb_is_notebook_owner( $to ) ) {
		return new WP_Error( 'invalid', __( 'Choose a staff member to take over.', 'professional-notebook' ), array( 'status' => 400 ) );
	}
	$table = $wpdb->prefix . 'pronb_workspace_members';
	$has   = pronb_get_stored_workspace_role( $ws, $to );
	// phpcs:disable WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- the plugin's own table.
	if ( ! $has ) {
		$wpdb->insert( $table, array( 'workspace_id' => $ws, 'user_id' => $to, 'app_role' => 'organizer' ) );
	} elseif ( 'owner' !== $has ) {
		$wpdb->update( $table, array( 'app_role' => 'organizer' ), array( 'workspace_id' => $ws, 'user_id' => $to ) );
	}
	$wpdb->query( $wpdb->prepare( "DELETE FROM {$table} WHERE workspace_id = %d AND app_role = 'organizer' AND user_id <> %d", $ws, $to ) );
	// phpcs:enable
	pronb_forget_member_roles();
	if ( function_exists( 'pronb_log_activity' ) ) {
		pronb_log_activity( $ws, 'role_changed', 'person', 0, $target->display_name, $to );
	}
	return rest_ensure_response( array( 'handed_over' => true, 'to' => array( 'id' => $to, 'name' => $target->display_name ) ) );
}

/* ---------- Retention of archived shared workspaces ---------- */

function pronb_archive_retention() {
	$m = (int) apply_filters( 'pronb_archive_retention', (int) get_option( 'pronb_archive_retention', 0 ) );
	return in_array( $m, array( 0, 6, 12, 24, 36 ), true ) ? $m : 0;
}

function pronb_archived_at() {
	$list = get_option( 'pronb_archived_at', array() );
	return is_array( $list ) ? $list : array();
}

/** The day an archived workspace will be moved to the trash (timestamp), or 0. */
function pronb_retention_due( $ws ) {
	$months = pronb_archive_retention();
	$list   = pronb_archived_at();
	if ( ! $months || empty( $list[ $ws ]['at'] ) ) {
		return 0;
	}
	return (int) strtotime( '+' . $months . ' months', (int) $list[ $ws ]['at'] );
}

/** Keeps pronb_archived_at in step with the workspaces table. */
function pronb_sync_archived_at() {
	global $wpdb;
	// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- the plugin's own table.
	$archived = array_map( 'intval', $wpdb->get_col( "SELECT id FROM {$wpdb->prefix}pronb_workspaces WHERE kind = 'shared' AND archived = 1" ) );
	$list     = pronb_archived_at();
	$next     = array();
	foreach ( $archived as $ws ) {
		$next[ $ws ] = isset( $list[ $ws ] ) ? $list[ $ws ] : array( 'at' => time(), 'warned' => 0 );
	}
	if ( $next !== $list ) {
		update_option( 'pronb_archived_at', $next, false );
	}
	return $next;
}

/** Archiving through the portal starts the clock at once (the daily job would within a day). */
add_filter( 'rest_request_after_callbacks', 'pronb_archive_clock', 20, 3 );
function pronb_archive_clock( $response, $handler, $request ) {
	if ( 'PATCH' === $request->get_method() && preg_match( '#^/professional-notebook/v1/portal/workspaces/\d+$#', (string) $request->get_route() ) && ! is_wp_error( $response ) && null !== $request->get_param( 'archived' ) ) {
		pronb_sync_archived_at();
	}
	return $response;
}

add_action( 'pronb_trash_purge', 'pronb_run_archive_retention' );
function pronb_run_archive_retention( $now = null ) {
	$now    = $now ? (int) $now : time();
	$list   = pronb_sync_archived_at();
	$months = pronb_archive_retention();
	if ( ! $months ) {
		return;
	}
	$warn = array();
	foreach ( $list as $ws => $e ) {
		$due = (int) strtotime( '+' . $months . ' months', (int) $e['at'] );
		if ( $now >= $due ) {
			pronb_trash_workspace( (int) $ws );
			unset( $list[ $ws ] );
		} elseif ( $now >= $due - 30 * DAY_IN_SECONDS && empty( $e['warned'] ) ) {
			$row = pronb_get_workspace_row( (int) $ws );
			if ( $row ) {
				$warn[ $ws ] = array( $row->workspace_name, $due );
			}
			$list[ $ws ]['warned'] = $now;
		}
	}
	update_option( 'pronb_archived_at', $list, false );
	if ( $warn ) {
		pronb_send_retention_warning( $warn );
	}
}

/** One email to the notebook owner listing the archived workspaces that go to the trash soon. */
function pronb_send_retention_warning( $warn ) {
	$owner = get_userdata( pronb_notebook_owner_id() );
	if ( ! $owner ) {
		return false;
	}
	$items = '';
	foreach ( $warn as $w ) {
		/* translators: 1: workspace name, 2: date */
		$items .= '<li>' . sprintf( esc_html__( '%1$s, on %2$s', 'professional-notebook' ), '<strong>' . esc_html( $w[0] ) . '</strong>', esc_html( wp_date( get_option( 'date_format' ), $w[1] ) ) ) . '</li>';
	}
	$html = '<html><body style="font-family: sans-serif; color: #334155;">'
		. '<h2>' . esc_html__( 'Archived workspaces will be deleted soon', 'professional-notebook' ) . '</h2>'
		. '<p>' . esc_html__( 'These archived shared workspaces reach the end of the period you chose to keep them. They will move to the trash, where they stay for 30 days before they are deleted for good:', 'professional-notebook' ) . '</p>'
		. '<ul>' . $items . '</ul>'
		. '<p>' . esc_html__( 'To keep one, unarchive it under Shared workspaces in the portal, or change how long archived workspaces are kept.', 'professional-notebook' ) . '</p>'
		. '<p><a href="' . esc_url( pronb_app_url() . '#/portal/workspaces' ) . '">' . esc_html__( 'Open Shared workspaces', 'professional-notebook' ) . '</a></p>'
		. '</body></html>';
	/* translators: %s: app name */
	return pronb_send_mail( $owner->user_email, sprintf( __( 'Archived workspaces will be deleted soon: %s', 'professional-notebook' ), pronb_app_name() ), $html );
}

function pronb_api_get_retention() {
	$list = pronb_sync_archived_at();
	$due  = array();
	foreach ( $list as $ws => $e ) {
		$t = pronb_retention_due( (int) $ws );
		if ( $t && pronb_user_can_manage_shared_workspace( (int) $ws ) ) {
			$due[ (string) $ws ] = gmdate( 'c', $t );
		}
	}
	return rest_ensure_response( array( 'months' => pronb_archive_retention(), 'due' => (object) $due, 'can_change' => current_user_can( 'pronb_manage_notebook' ) ) );
}

function pronb_api_save_retention( $request ) {
	$months = absint( $request->get_param( 'months' ) );
	if ( ! in_array( $months, array( 0, 6, 12, 24, 36 ), true ) ) {
		return new WP_Error( 'invalid', __( 'Choose how long to keep archived workspaces.', 'professional-notebook' ), array( 'status' => 400 ) );
	}
	update_option( 'pronb_archive_retention', $months, false );
	// A new period means a new warning.
	$list = pronb_sync_archived_at();
	foreach ( $list as $ws => $e ) {
		$list[ $ws ]['warned'] = 0;
	}
	update_option( 'pronb_archived_at', $list, false );
	return pronb_api_get_retention();
}
