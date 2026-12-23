<?php
/**
 * The owner portal's server side (roadmap 1.0.0-c and -d): brand, business profile,
 * setup wizard state, shared workspaces. Routes under /portal/ need
 * pronb_manage_notebook (owner, administrators) or pronb_manage_workspaces (also staff).
 *
 * Professional Notebook only.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/* ---------- Business profile (the contact card on every shared workspace) ---------- */

function pronb_social_networks() {
	return array( 'facebook', 'instagram', 'linkedin', 'x', 'youtube', 'tiktok' );
}

function pronb_business_defaults() {
	return array(
		'business_name' => '',
		'person_name'   => '',
		'title'         => '',
		'photo_id'      => 0,
		'phone'         => '',
		'email'         => '',
		'website'       => '',
		'address'       => '',
		'licence'       => '',
		'social'        => array_fill_keys( pronb_social_networks(), '' ),
	);
}

function pronb_get_business() {
	$saved = get_option( 'pronb_business', array() );
	$b     = array_merge( pronb_business_defaults(), is_array( $saved ) ? array_intersect_key( $saved, pronb_business_defaults() ) : array() );
	$b['social'] = array_merge( array_fill_keys( pronb_social_networks(), '' ), is_array( $b['social'] ) ? array_intersect_key( $b['social'], array_flip( pronb_social_networks() ) ) : array() );
	return $b;
}

/** A web address with http or https only, or ''. */
function pronb_sanitize_web_url( $value ) {
	$value = trim( (string) $value );
	if ( '' === $value ) {
		return '';
	}
	if ( ! preg_match( '#^https?://#i', $value ) ) {
		$value = 'https://' . $value;
	}
	return (string) esc_url_raw( $value, array( 'http', 'https' ) );
}

function pronb_limit( $value, $max ) {
	return function_exists( 'mb_substr' ) ? mb_substr( $value, 0, $max ) : substr( $value, 0, $max );
}

/** Cleans the fields given and keeps the stored values of the others. */
function pronb_sanitize_business( $value, $current = null ) {
	$b = null === $current ? pronb_get_business() : $current;
	if ( ! is_array( $value ) ) {
		return $b;
	}
	foreach ( $value as $key => $v ) {
		switch ( $key ) {
			case 'business_name':
			case 'person_name':
			case 'title':
			case 'licence':
				$b[ $key ] = pronb_limit( sanitize_text_field( (string) $v ), 120 );
				break;
			case 'phone':
				$b[ $key ] = pronb_limit( preg_replace( '/[^0-9+().\-\s x]/i', '', sanitize_text_field( (string) $v ) ), 40 );
				break;
			case 'email':
				$b[ $key ] = sanitize_email( (string) $v );
				break;
			case 'website':
				$b[ $key ] = pronb_sanitize_web_url( $v );
				break;
			case 'address':
				$b[ $key ] = pronb_limit( sanitize_textarea_field( (string) $v ), 300 );
				break;
			case 'photo_id':
				$b[ $key ] = pronb_sanitize_image_id( $v );
				break;
			case 'social':
				foreach ( (array) $v as $net => $url ) {
					if ( in_array( $net, pronb_social_networks(), true ) ) {
						$b['social'][ $net ] = pronb_sanitize_web_url( $url );
					}
				}
				break;
		}
	}
	return $b;
}

/** An image's URL at a size, or ''. */
function pronb_image_url( $id, $size = 'medium' ) {
	$id = absint( $id );
	if ( ! $id ) {
		return '';
	}
	$src = wp_get_attachment_image_src( $id, $size );
	return $src ? $src[0] : '';
}

/** The business profile as members see it (the owner's card). */
function pronb_business_card() {
	$b = pronb_get_business();
	$b['photo'] = pronb_image_url( $b['photo_id'], 'thumbnail' );
	unset( $b['photo_id'] );
	$b['social'] = array_filter( $b['social'] );
	return $b;
}

/* ---------- Setup wizard state ---------- */

function pronb_setup_steps() {
	return array( 'password', 'business', 'contact', 'workspace', 'invite' );
}

/** The wizard's own record: each step done, skipped or not yet, and whether it was finished. */
function pronb_get_saved_setup() {
	$saved = get_option( 'pronb_setup', array() );
	$steps = array();
	foreach ( pronb_setup_steps() as $step ) {
		$v              = is_array( $saved ) && isset( $saved['steps'][ $step ] ) ? $saved['steps'][ $step ] : '';
		$steps[ $step ] = in_array( $v, array( 'done', 'skipped' ), true ) ? $v : '';
	}
	return array(
		'steps'    => $steps,
		'finished' => ! empty( $saved['finished'] ),
	);
}

/**
 * Setup steps that are done because their data exists, whether set in the wizard or elsewhere
 * (portal pages, the REST API): password chosen (no setup link waiting), business name, contact
 * name, a shared workspace, an invitation or a client in a shared workspace.
 */
function pronb_setup_done_from_data() {
	global $wpdb;
	$owner    = pronb_notebook_owner_id();
	$business = pronb_get_business();
	$shared   = (int) $wpdb->get_var( "SELECT COUNT(*) FROM {$wpdb->prefix}pronb_workspaces WHERE kind = 'shared'" );
	$invited  = $shared > 0 && ( (int) $wpdb->get_var( $wpdb->prepare( 'SELECT COUNT(*) FROM %i', pronb_invites_table() ) ) > 0
		|| (int) $wpdb->get_var( "SELECT COUNT(*) FROM {$wpdb->prefix}pronb_workspace_members m JOIN {$wpdb->prefix}pronb_workspaces w ON w.id = m.workspace_id WHERE w.kind = 'shared' AND m.app_role IN ('user','contributor','viewer')" ) > 0 );
	return array(
		'password'  => $owner > 0 && empty( get_user_meta( $owner, 'pronb_setup_token', true ) ),
		'business'  => '' !== trim( (string) ( $business['business_name'] ?? '' ) ),
		'contact'   => '' !== trim( (string) ( $business['person_name'] ?? '' ) ),
		'workspace' => $shared > 0,
		'invite'    => $invited,
	);
}

/** Setup state for the app: the wizard's record, with every step whose data exists ticked. */
function pronb_get_setup() {
	$setup = pronb_get_saved_setup();
	foreach ( pronb_setup_done_from_data() as $step => $done ) {
		if ( $done ) {
			$setup['steps'][ $step ] = 'done';
		}
	}
	if ( ! in_array( '', $setup['steps'], true ) && ! in_array( 'skipped', $setup['steps'], true ) ) {
		$setup['finished'] = true;
	}
	return $setup;
}

/* ---------- Brand for the app ---------- */

function pronb_brand_for_app() {
	$brand = pronb_get_brand();
	return array(
		'app_name'      => (string) $brand['app_name'],
		'short_name'    => (string) $brand['short_name'],
		'icon_id'       => (int) $brand['icon_id'],
		'icon'          => pronb_app_icon_id() ? pronb_app_icon( 192 )[0] : '',
		'logo_id'       => (int) $brand['logo_id'],
		'logo'          => pronb_image_url( $brand['logo_id'], 'medium' ),
		'accent'        => (string) $brand['accent'],
		'login_welcome' => (string) $brand['login_welcome'],
		'login_bg_id'   => (int) $brand['login_bg_id'],
		'login_bg'      => pronb_image_url( $brand['login_bg_id'], 'large' ),
	);
}

/* ---------- REST ---------- */

add_action( 'rest_api_init', 'pronb_register_portal_routes' );
function pronb_register_portal_routes() {
	$ns         = 'professional-notebook/v1';
	$notebook   = function () {
		return current_user_can( 'pronb_manage_notebook' );
	};
	$workspaces = function () {
		return current_user_can( 'pronb_manage_workspaces' );
	};
	register_rest_route(
		$ns,
		'/portal/brand',
		array(
			array( 'methods' => 'GET', 'callback' => 'pronb_api_portal_get_brand', 'permission_callback' => $notebook ),
			array( 'methods' => 'POST', 'callback' => 'pronb_api_portal_save_brand', 'permission_callback' => $notebook ),
		)
	);
	register_rest_route(
		$ns,
		'/portal/business',
		array(
			array( 'methods' => 'GET', 'callback' => 'pronb_api_portal_get_business', 'permission_callback' => $notebook ),
			array( 'methods' => 'POST', 'callback' => 'pronb_api_portal_save_business', 'permission_callback' => $notebook ),
		)
	);
	register_rest_route( $ns, '/portal/setup', array( 'methods' => 'POST', 'callback' => 'pronb_api_portal_setup', 'permission_callback' => $notebook ) );
	register_rest_route( $ns, '/portal/summary', array( 'methods' => 'GET', 'callback' => 'pronb_api_portal_summary', 'permission_callback' => $workspaces ) );
	register_rest_route(
		$ns,
		'/portal/workspaces',
		array(
			array( 'methods' => 'GET', 'callback' => 'pronb_api_portal_list_workspaces', 'permission_callback' => $workspaces ),
			array( 'methods' => 'POST', 'callback' => 'pronb_api_portal_create_workspace', 'permission_callback' => $workspaces ),
		)
	);
}

function pronb_api_portal_get_brand() {
	return rest_ensure_response( pronb_brand_for_app() );
}

function pronb_api_portal_save_brand( $request ) {
	$p     = (array) $request->get_json_params();
	$value = array_intersect_key( $p, pronb_brand_defaults() );
	// No icon chosen but a logo: the logo, cropped square, becomes the app icon.
	$current = pronb_get_brand();
	$logo    = isset( $value['logo_id'] ) ? pronb_sanitize_image_id( $value['logo_id'] ) : (int) $current['logo_id'];
	$icon    = isset( $value['icon_id'] ) ? absint( $value['icon_id'] ) : (int) $current['icon_id'];
	if ( $logo && ! $icon && ! empty( $p['icon_from_logo'] ) ) {
		$value['icon_id'] = $logo;
	}
	foreach ( array( 'icon_id', 'logo_id', 'login_bg_id' ) as $key ) {
		if ( isset( $value[ $key ] ) && absint( $value[ $key ] ) && ! pronb_user_can_use_image( absint( $value[ $key ] ) ) ) {
			return pronb_forbidden( __( 'You can only use images you uploaded.', 'professional-notebook' ) );
		}
	}
	update_option( 'pronb_brand', pronb_sanitize_brand( $value ) );
	return rest_ensure_response( pronb_brand_for_app() );
}

/**
 * Media ids from the app must be images the user uploaded (or any image for those who
 * can edit everyone's posts), so nobody can put someone else's private upload on show.
 */
function pronb_user_can_use_image( $id ) {
	$post = get_post( $id );
	if ( ! $post || 'attachment' !== $post->post_type || ! wp_attachment_is_image( $id ) ) {
		return false;
	}
	return (int) $post->post_author === get_current_user_id() || current_user_can( 'edit_others_posts' );
}

function pronb_api_portal_get_business() {
	$b          = pronb_get_business();
	$b['photo'] = pronb_image_url( $b['photo_id'], 'thumbnail' );
	return rest_ensure_response( $b );
}

function pronb_api_portal_save_business( $request ) {
	$p = (array) $request->get_json_params();
	if ( ! empty( $p['photo_id'] ) && ! pronb_user_can_use_image( absint( $p['photo_id'] ) ) ) {
		return pronb_forbidden( __( 'You can only use images you uploaded.', 'professional-notebook' ) );
	}
	update_option( 'pronb_business', pronb_sanitize_business( $p ), false );
	return pronb_api_portal_get_business();
}

function pronb_api_portal_setup( $request ) {
	$p     = (array) $request->get_json_params();
	$setup = pronb_get_saved_setup();
	$step  = sanitize_key( $p['step'] ?? '' );
	$state = sanitize_key( $p['state'] ?? '' );
	if ( '' !== $step ) {
		if ( ! in_array( $step, pronb_setup_steps(), true ) || ! in_array( $state, array( 'done', 'skipped', '' ), true ) ) {
			return new WP_Error( 'invalid', __( 'Unknown setup step.', 'professional-notebook' ), array( 'status' => 400 ) );
		}
		$setup['steps'][ $step ] = $state;
	}
	if ( isset( $p['finished'] ) ) {
		$setup['finished'] = (bool) $p['finished'];
	}
	update_option( 'pronb_setup', $setup, false );
	return rest_ensure_response( pronb_get_setup() );
}

/** Shared workspaces the current user may manage in the portal. */
function pronb_portal_workspace_rows() {
	global $wpdb;
	$rows = $wpdb->get_results( "SELECT id, workspace_name, theme_color, archived, created_at, logo_id, cover_id FROM {$wpdb->prefix}pronb_workspaces WHERE kind = 'shared' ORDER BY archived, workspace_name" ) ?: array();
	if ( current_user_can( 'pronb_manage_notebook' ) && current_user_can( 'pronb_manage_workspaces' ) ) {
		return $rows;
	}
	return array_values(
		array_filter(
			$rows,
			function ( $row ) {
				return pronb_user_can_manage_shared_workspace( $row->id );
			}
		)
	);
}

function pronb_api_portal_list_workspaces() {
	$list = array();
	foreach ( pronb_portal_workspace_rows() as $row ) {
		$list[] = array(
			'id'         => (int) $row->id,
			'kind'       => 'shared',
			'name'       => $row->workspace_name,
			'color'      => $row->theme_color,
			'archived'   => (bool) $row->archived,
			'created_at' => $row->created_at ? mysql_to_rfc3339( $row->created_at ) : null,
			'logo'       => pronb_image_url( $row->logo_id, 'thumbnail' ),
			'cover'      => pronb_image_url( $row->cover_id, 'medium' ),
			'role'       => pronb_get_workspace_role( $row->id ),
		);
	}
	// People and invitation counts in one query for the whole list. Everyone here runs the workspace.
	$counted = pronb_workspace_list_details( array_map( function ( $w ) {
		return array( 'id' => $w['id'], 'kind' => 'shared', 'role' => 'owner' );
	}, $list ), get_current_user_id() );
	foreach ( $list as $i => $w ) {
		unset( $list[ $i ]['kind'] );
		$list[ $i ]['members']         = $counted[ $i ]['people'] ?? 0;
		$list[ $i ]['clients']         = $counted[ $i ]['clients'] ?? 0;
		$list[ $i ]['pending_invites'] = $counted[ $i ]['invites'] ?? 0;
	}
	return rest_ensure_response( $list );
}

/** One shared workspace for its portal page: profile, people with roles, open invitations. */
function pronb_api_portal_get_workspace( $request ) {
	global $wpdb;
	$id = absint( $request['id'] );
	if ( ! pronb_user_can_manage_shared_workspace( $id ) ) {
		return new WP_Error( 'not_found', __( 'Workspace not found.', 'professional-notebook' ), array( 'status' => 404 ) );
	}
	$row     = pronb_get_workspace_row( $id );
	$members = $wpdb->get_results( $wpdb->prepare( 'SELECT user_id, app_role FROM %i WHERE workspace_id = %d', $wpdb->prefix . 'pronb_workspace_members', $id ) ) ?: array();
	cache_users( wp_list_pluck( $members, 'user_id' ) );
	$people = array();
	foreach ( $members as $m ) {
		$person = pronb_portal_person( get_userdata( $m->user_id ) );
		if ( $person ) {
			$people[] = $person + array( 'role' => $m->app_role );
		}
	}
	usort( $people, 'pronb_sort_by_name' );
	$invites = $wpdb->get_results( $wpdb->prepare( 'SELECT * FROM %i WHERE workspace_id = %d AND accepted_at IS NULL ORDER BY created_at DESC', pronb_invites_table(), $id ) ) ?: array();
	$contact = $row->contact ? json_decode( $row->contact, true ) : null;
	if ( is_array( $contact ) ) {
		$contact          = array_merge( pronb_business_defaults(), $contact );
		$contact['photo'] = pronb_image_url( $contact['photo_id'], 'thumbnail' );
	}
	return rest_ensure_response(
		array(
			'id'       => $id,
			'name'     => $row->workspace_name,
			'color'    => $row->theme_color,
			'archived' => (bool) $row->archived,
			'logo'     => array( 'id' => (int) $row->logo_id, 'url' => pronb_image_url( $row->logo_id, 'thumbnail' ) ),
			'cover'    => array( 'id' => (int) $row->cover_id, 'url' => pronb_image_url( $row->cover_id, 'medium' ) ),
			'contact'  => is_array( $contact ) ? $contact : null,
			'role'     => pronb_get_workspace_role( $id ),
			'people'   => $people,
			'invites'  => array_map( function ( $invite ) use ( $row ) {
				return pronb_format_invite( $invite, $row->workspace_name );
			}, $invites ),
		)
	);
}

/** Creates a shared workspace, blank or from a template pack (when the pack feature is installed). */
function pronb_api_portal_create_workspace( $request ) {
	$p   = (array) $request->get_json_params();
	$sub = new WP_REST_Request( 'POST', '/professional-notebook/v1/workspaces/create' );
	$sub->set_header( 'content-type', 'application/json' );
	$sub->set_body( wp_json_encode( array( 'name' => $p['name'] ?? '', 'color' => $p['color'] ?? '', 'kind' => 'shared' ) ) );
	$res = pronb_api_create_workspace( $sub );
	if ( is_wp_error( $res ) ) {
		return $res;
	}
	$data = $res->get_data();
	$pack = sanitize_key( $p['pack'] ?? '' );
	$tpl  = sanitize_key( $p['template'] ?? '' );
	if ( '' !== $pack && '' !== $tpl && function_exists( 'pronb_apply_pack_template' ) ) {
		$applied = pronb_apply_pack_template( (int) $data['id'], $pack, $tpl );
		if ( is_wp_error( $applied ) ) {
			$data['template_error'] = $applied->get_error_message();
		}
	}
	return rest_ensure_response( $data );
}

function pronb_api_portal_summary() {
	global $wpdb;
	$ws_ids = wp_list_pluck( pronb_portal_workspace_rows(), 'id' );
	$people = 0;
	$open   = 0;
	if ( $ws_ids ) {
		$in     = implode( ',', array_map( 'absint', $ws_ids ) );
		$people = (int) $wpdb->get_var( "SELECT COUNT(DISTINCT user_id) FROM {$wpdb->prefix}pronb_workspace_members WHERE workspace_id IN ($in) AND app_role IN ('contributor','viewer')" ); // phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- $in is a list of integers.
		$open   = (int) $wpdb->get_var( $wpdb->prepare( "SELECT COUNT(*) FROM %i WHERE workspace_id IN ($in) AND accepted_at IS NULL AND expires_at > %s", pronb_invites_table(), gmdate( 'Y-m-d H:i:s' ) ) ); // phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- $in is a list of integers.
	}
	$counts = array(
		array( 'key' => 'workspaces', 'label' => __( 'Shared workspaces', 'professional-notebook' ), 'value' => count( $ws_ids ) ),
		array( 'key' => 'clients', 'label' => __( 'Clients', 'professional-notebook' ), 'value' => $people ),
		array( 'key' => 'invites', 'label' => __( 'Pending invitations', 'professional-notebook' ), 'value' => $open ),
	);
	/** Extra counts for portal Home: arrays of key, label, value. Counts only, never content. */
	$counts = apply_filters( 'pronb_portal_summary', $counts );
	return rest_ensure_response(
		array(
			'counts' => array_values( (array) $counts ),
			'setup'  => current_user_can( 'pronb_manage_notebook' ) ? pronb_get_setup() : null,
		)
	);
}

/* ---------- Step d: workspaces, members, email, privacy ---------- */

add_action( 'rest_api_init', 'pronb_register_portal_routes_d' );
function pronb_register_portal_routes_d() {
	$ns         = 'professional-notebook/v1';
	$notebook   = function () {
		return current_user_can( 'pronb_manage_notebook' );
	};
	$workspaces = function () {
		return current_user_can( 'pronb_manage_workspaces' );
	};
	register_rest_route(
		$ns,
		'/portal/workspaces/(?P<id>\d+)',
		array(
			array( 'methods' => 'GET', 'callback' => 'pronb_api_portal_get_workspace', 'permission_callback' => $workspaces ),
			array( 'methods' => 'PATCH', 'callback' => 'pronb_api_portal_update_workspace', 'permission_callback' => $workspaces ),
		)
	);
	register_rest_route( $ns, '/portal/members', array( 'methods' => 'GET', 'callback' => 'pronb_api_portal_members', 'permission_callback' => $workspaces ) );
	register_rest_route(
		$ns,
		'/portal/members/(?P<user_id>\d+)',
		array(
			array( 'methods' => 'GET', 'callback' => 'pronb_api_portal_get_member', 'permission_callback' => $workspaces ),
			array( 'methods' => 'PATCH', 'callback' => 'pronb_api_portal_update_member', 'permission_callback' => $workspaces ),
			array( 'methods' => 'DELETE', 'callback' => 'pronb_api_portal_remove_member', 'permission_callback' => $notebook ),
		)
	);
	register_rest_route(
		$ns,
		'/portal/email',
		array(
			array( 'methods' => 'GET', 'callback' => 'pronb_api_portal_get_email', 'permission_callback' => $notebook ),
			array( 'methods' => 'POST', 'callback' => 'pronb_api_portal_save_email', 'permission_callback' => $notebook ),
		)
	);
	register_rest_route( $ns, '/portal/email/test', array( 'methods' => 'POST', 'callback' => 'pronb_api_portal_test_email', 'permission_callback' => $notebook ) );
}

/** Rename, colour, logo, cover, contact card and archive for a shared workspace. */
function pronb_api_portal_update_workspace( $request ) {
	global $wpdb;
	$id = absint( $request['id'] );
	if ( ! pronb_user_can_manage_shared_workspace( $id ) ) {
		return new WP_Error( 'not_found', __( 'Workspace not found.', 'professional-notebook' ), array( 'status' => 404 ) );
	}
	$p      = (array) $request->get_json_params();
	$update = array();
	if ( isset( $p['name'] ) ) {
		$name = pronb_limit( sanitize_text_field( (string) $p['name'] ), 120 );
		if ( '' === $name ) {
			return new WP_Error( 'invalid', __( 'Please enter a workspace name.', 'professional-notebook' ), array( 'status' => 400 ) );
		}
		$update['workspace_name'] = $name;
	}
	if ( isset( $p['color'] ) && sanitize_hex_color( (string) $p['color'] ) ) {
		$update['theme_color'] = sanitize_hex_color( (string) $p['color'] );
	}
	foreach ( array( 'logo_id', 'cover_id' ) as $key ) {
		if ( isset( $p[ $key ] ) ) {
			$img = absint( $p[ $key ] );
			if ( $img && ! pronb_user_can_use_image( $img ) ) {
				return pronb_forbidden( __( 'You can only use images you uploaded.', 'professional-notebook' ) );
			}
			$update[ $key ] = $img;
		}
	}
	if ( isset( $p['archived'] ) ) {
		$update['archived'] = $p['archived'] ? 1 : 0;
	}
	if ( array_key_exists( 'contact', $p ) ) {
		// null: use the business profile; otherwise this workspace's own card.
		if ( is_array( $p['contact'] ) && ! empty( $p['contact']['photo_id'] ) && ! pronb_user_can_use_image( absint( $p['contact']['photo_id'] ) ) ) {
			return pronb_forbidden( __( 'You can only use images you uploaded.', 'professional-notebook' ) );
		}
		$update['contact'] = is_array( $p['contact'] ) ? wp_json_encode( pronb_sanitize_business( $p['contact'], pronb_business_defaults() ) ) : null;
	}
	if ( $update ) {
		$wpdb->update( $wpdb->prefix . 'pronb_workspaces', $update, array( 'id' => $id ) );
		pronb_forget_workspace_state( $id );
	}
	return rest_ensure_response( array( 'success' => true ) );
}

/** People on one page of the Clients page. */
const PRONB_PORTAL_PEOPLE_PAGE = 25;

/** Shared-workspace access of everyone in the workspaces this user manages: user id => rows. */
function pronb_portal_access_map( $only_user = 0 ) {
	global $wpdb;
	$names = array();
	foreach ( pronb_portal_workspace_rows() as $row ) {
		$names[ (int) $row->id ] = $row->workspace_name;
	}
	$people = array();
	if ( $names ) {
		$in      = implode( ',', array_keys( $names ) );
		$where   = $only_user ? $wpdb->prepare( ' AND user_id = %d', $only_user ) : '';
		$members = $wpdb->get_results( "SELECT workspace_id, user_id, app_role FROM {$wpdb->prefix}pronb_workspace_members WHERE workspace_id IN ($in)" . $where ) ?: array(); // phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.PreparedSQL.NotPrepared -- $in is a list of integers; $where is prepared.
		foreach ( $members as $m ) {
			$people[ (int) $m->user_id ][] = array( 'id' => (int) $m->workspace_id, 'name' => $names[ (int) $m->workspace_id ], 'role' => $m->app_role );
		}
	}
	return $people;
}

/** A person's row in the portal, or null for a deleted account. */
function pronb_portal_person( $u ) {
	if ( ! $u ) {
		return null;
	}
	$kind = in_array( 'pronb_owner', (array) $u->roles, true ) || pronb_is_notebook_owner( $u->ID ) ? 'owner'
		: ( in_array( 'pronb_staff', (array) $u->roles, true ) ? 'staff' : ( user_can( $u, 'manage_options' ) ? 'admin' : 'client' ) );
	$seen = get_user_meta( $u->ID, 'pronb_last_seen', true );
	return array(
		'id'         => (int) $u->ID,
		'name'       => $u->display_name,
		'email'      => $u->user_email,
		'kind'       => $kind,
		'registered' => mysql_to_rfc3339( $u->user_registered ),
		'last_seen'  => $seen ? (string) $seen : null,
	);
}

function pronb_sort_by_name( $a, $b ) {
	return strcasecmp( $a['name'], $b['name'] );
}

/**
 * People in the shared workspaces this user manages (the owner: every client and staff
 * member), with their access, plus everyone holding the Notebook Member role for the
 * owner. Counts and names only: never what is in anyone's own workspaces.
 *
 * With ?page= the answer is one page: { items, total, pages }, narrowed by search (name or
 * email), workspace_id and filter (active: seen in the last 30 days; away: not seen in
 * 30 days or never; staff). Without it, everyone at once.
 */
function pronb_api_portal_members( $request ) {
	$access = pronb_portal_access_map();
	$page   = absint( $request->get_param( 'page' ) );
	$ws     = absint( $request->get_param( 'workspace_id' ) );
	$ids    = array_keys( $access );
	if ( $ws ) {
		$ids = array_values( array_filter( $ids, function ( $id ) use ( $access, $ws ) {
			return in_array( $ws, wp_list_pluck( $access[ $id ], 'id' ), true );
		} ) );
	} elseif ( current_user_can( 'pronb_manage_notebook' ) ) {
		$ids = array_values( array_unique( array_merge( $ids, array_map( 'intval', get_users( array( 'role__in' => array( 'pronb_member', 'pronb_staff' ), 'fields' => 'ID' ) ) ) ) ) );
	}
	$row = function ( $u ) use ( $access ) {
		return pronb_portal_person( $u ) + array( 'workspaces' => $access[ (int) $u->ID ] ?? array() );
	};
	if ( ! $page ) {
		cache_users( $ids );
		$out = array_map( $row, array_filter( array_map( 'get_userdata', $ids ) ) );
		usort( $out, 'pronb_sort_by_name' );
		return rest_ensure_response( $out );
	}
	if ( ! $ids ) {
		return rest_ensure_response( array( 'items' => array(), 'total' => 0, 'pages' => 0 ) );
	}
	$args = array(
		'include'     => $ids,
		'orderby'     => array( 'display_name' => 'ASC', 'ID' => 'ASC' ),
		'number'      => PRONB_PORTAL_PEOPLE_PAGE,
		'paged'       => $page,
		'count_total' => true,
	);
	$search = trim( sanitize_text_field( (string) $request->get_param( 'search' ) ), " \t*" );
	if ( '' !== $search ) {
		$args['search']         = '*' . $search . '*';
		$args['search_columns'] = array( 'display_name', 'user_email' );
	}
	$filter = sanitize_key( (string) $request->get_param( 'filter' ) );
	$since  = gmdate( 'Y-m-d', time() - 30 * DAY_IN_SECONDS );
	if ( 'active' === $filter ) {
		$args['meta_query'] = array( array( 'key' => 'pronb_last_seen', 'value' => $since, 'compare' => '>=' ) ); // phpcs:ignore WordPress.DB.SlowDBQuery.slow_db_query_meta_query -- limited to the people above.
	} elseif ( 'away' === $filter ) {
		$args['meta_query'] = array( // phpcs:ignore WordPress.DB.SlowDBQuery.slow_db_query_meta_query -- limited to the people above.
			'relation' => 'OR',
			array( 'key' => 'pronb_last_seen', 'compare' => 'NOT EXISTS' ),
			array( 'key' => 'pronb_last_seen', 'value' => $since, 'compare' => '<' ),
		);
	} elseif ( 'staff' === $filter ) {
		$args['role__in'] = array( 'pronb_staff' );
	}
	$query = new WP_User_Query( $args );
	$total = (int) $query->get_total();
	return rest_ensure_response(
		array(
			'items' => array_map( $row, $query->get_results() ),
			'total' => $total,
			'pages' => (int) ceil( $total / PRONB_PORTAL_PEOPLE_PAGE ),
		)
	);
}

/** One person, for the side sheet on the Clients page. */
function pronb_api_portal_get_member( $request ) {
	$uid = absint( $request['user_id'] );
	if ( ! pronb_portal_knows_person( $uid ) ) {
		$staff = get_userdata( $uid );
		if ( ! $staff || ! current_user_can( 'pronb_manage_notebook' ) || ! in_array( 'pronb_staff', (array) $staff->roles, true ) ) {
			return new WP_Error( 'not_found', __( 'Person not found.', 'professional-notebook' ), array( 'status' => 404 ) );
		}
	}
	return rest_ensure_response( pronb_portal_person( get_userdata( $uid ) ) + array( 'workspaces' => pronb_portal_access_map( $uid )[ $uid ] ?? array() ) );
}

/**
 * Whether the current user may see and change this person on the Clients page: someone in
 * a shared workspace they manage or, for the notebook owner, anyone with the Notebook Member role.
 */
function pronb_portal_knows_person( $uid ) {
	$uid  = absint( $uid );
	$user = get_userdata( $uid );
	if ( ! $user ) {
		return false;
	}
	if ( current_user_can( 'pronb_manage_notebook' ) && in_array( 'pronb_member', (array) $user->roles, true ) ) {
		return true;
	}
	foreach ( pronb_portal_workspace_rows() as $row ) {
		if ( pronb_get_stored_workspace_role( (int) $row->id, $uid ) ) {
			return true;
		}
	}
	return false;
}

/**
 * Sets a client's access to shared workspaces: { workspaces: [ { id, role } ] } where
 * role is viewer, contributor or null (remove). Only for workspaces the user manages,
 * and never for the workspace's owner or managers.
 */
function pronb_api_portal_update_member( $request ) {
	global $wpdb;
	$uid  = absint( $request['user_id'] );
	$user = get_userdata( $uid );
	if ( ! $user ) {
		return new WP_Error( 'not_found', __( 'Person not found.', 'professional-notebook' ), array( 'status' => 404 ) );
	}
	$p       = (array) $request->get_json_params();
	$changes = array();
	foreach ( (array) ( $p['workspaces'] ?? array() ) as $c ) {
		$ws   = absint( $c['id'] ?? 0 );
		$role = isset( $c['role'] ) ? sanitize_key( (string) $c['role'] ) : null;
		if ( ! pronb_user_can_manage_shared_workspace( $ws ) ) {
			return pronb_forbidden( __( 'You can only change access to shared workspaces you manage.', 'professional-notebook' ) );
		}
		if ( null !== $role && ! in_array( $role, array( 'viewer', 'contributor' ), true ) ) {
			return new WP_Error( 'invalid', __( 'Invalid role', 'professional-notebook' ), array( 'status' => 400 ) );
		}
		$current = pronb_get_workspace_role( $ws, $uid );
		if ( in_array( $current, array( 'owner', 'organizer' ), true ) ) {
			return pronb_forbidden( __( 'Workspace owners and managers are changed in the workspace\'s Manage Access.', 'professional-notebook' ) );
		}
		$changes[] = array( $ws, $role, $current );
	}
	// Only people this user already sees on the Clients page: anyone else is invited by email,
	// so nobody is added without agreeing, and no other account's email shows up here.
	if ( ! pronb_portal_knows_person( $uid ) ) {
		return new WP_Error( 'not_found', __( 'Person not found.', 'professional-notebook' ), array( 'status' => 404 ) );
	}
	$table = $wpdb->prefix . 'pronb_workspace_members';
	foreach ( $changes as list( $ws, $role, $current ) ) {
		if ( null === $role ) {
			$wpdb->delete( $table, array( 'workspace_id' => $ws, 'user_id' => $uid ) );
		} elseif ( $current ) {
			$wpdb->update( $table, array( 'app_role' => $role ), array( 'workspace_id' => $ws, 'user_id' => $uid ) );
		} else {
			$wpdb->insert( $table, array( 'workspace_id' => $ws, 'user_id' => $uid, 'app_role' => $role ) );
			pronb_make_member( $uid );
		}
	}
	return rest_ensure_response( array( 'success' => true ) );
}

/**
 * Removes a client from the notebook: out of every shared workspace, and the Notebook
 * Member role taken away (their account and their own workspaces stay theirs).
 */
function pronb_api_portal_remove_member( $request ) {
	global $wpdb;
	$uid  = absint( $request['user_id'] );
	$user = get_userdata( $uid );
	if ( ! $user || ! in_array( 'pronb_member', (array) $user->roles, true ) || user_can( $user, 'pronb_manage_workspaces' ) ) {
		return new WP_Error( 'not_found', __( 'Only clients (Notebook Members) can be removed here.', 'professional-notebook' ), array( 'status' => 404 ) );
	}
	$shared = $wpdb->get_col( "SELECT id FROM {$wpdb->prefix}pronb_workspaces WHERE kind = 'shared'" );
	foreach ( $shared as $ws ) {
		$wpdb->delete( $wpdb->prefix . 'pronb_workspace_members', array( 'workspace_id' => $ws, 'user_id' => $uid ) );
	}
	$user->remove_role( 'pronb_member' );
	if ( empty( $user->roles ) ) {
		$user->set_role( 'subscriber' );
	}
	return rest_ensure_response( array( 'removed' => true ) );
}

/* ---------- Email texts ---------- */

function pronb_email_defaults() {
	return array(
		'sender_name'    => '',
		'reply_to'       => '',
		'invite_subject' => '',
		'invite_body'    => '',
		'welcome_body'   => '',
	);
}

function pronb_get_email_settings() {
	$saved = get_option( 'pronb_email', array() );
	return array_merge( pronb_email_defaults(), is_array( $saved ) ? array_intersect_key( $saved, pronb_email_defaults() ) : array() );
}

function pronb_api_portal_get_email() {
	$alerts = function_exists( 'pronb_email_alerts_enabled' ) ? pronb_email_alerts_enabled() : false;
	return rest_ensure_response( pronb_get_email_settings() + array( 'alerts' => $alerts, 'placeholders' => array( '{name}', '{workspace}', '{inviter}', '{app}', '{business}' ) ) );
}

function pronb_api_portal_save_email( $request ) {
	$p = (array) $request->get_json_params();
	$e = pronb_get_email_settings();
	foreach ( $p as $key => $v ) {
		switch ( $key ) {
			case 'sender_name':
			case 'invite_subject':
				$e[ $key ] = pronb_limit( sanitize_text_field( (string) $v ), 150 );
				break;
			case 'reply_to':
				$e[ $key ] = sanitize_email( (string) $v );
				break;
			case 'invite_body':
			case 'welcome_body':
				$e[ $key ] = pronb_limit( sanitize_textarea_field( (string) $v ), 2000 );
				break;
			case 'alerts': // Email alerts on or off for everyone (also in Settings > Professional Notebook).
				update_option( 'pronb_email_alerts', rest_sanitize_boolean( $v ) ? '1' : '0' );
				break;
		}
	}
	update_option( 'pronb_email', $e, false );
	return pronb_api_portal_get_email();
}

/** Fills {workspace}-style placeholders with plain text. */
function pronb_fill_placeholders( $text, $vars ) {
	foreach ( $vars as $k => $v ) {
		$text = str_replace( '{' . $k . '}', (string) $v, $text );
	}
	return $text;
}

/** Sender name and reply-to for the plugin's emails, from the owner's email settings. */
function pronb_mail_headers() {
	$e       = pronb_get_email_settings();
	$headers = array();
	if ( $e['reply_to'] && is_email( $e['reply_to'] ) ) {
		$headers[] = 'Reply-To: ' . $e['reply_to'];
	}
	return $headers;
}

function pronb_mail_from_name( $name ) {
	$e = pronb_get_email_settings();
	return '' !== $e['sender_name'] ? $e['sender_name'] : $name;
}

function pronb_api_portal_test_email() {
	if ( ! pronb_rate_limit( 'email-test-' . get_current_user_id(), 10, HOUR_IN_SECONDS ) ) {
		return pronb_too_many();
	}
	$me = wp_get_current_user();
	$ok = pronb_send_invite_email( $me->user_email, __( 'Example workspace', 'professional-notebook' ), str_repeat( '0', 64 ), $me->ID );
	return rest_ensure_response( array( 'sent' => (bool) $ok, 'to' => $me->user_email ) );
}

/* ---------- Privacy: export and erase (Tools > Export / Erase Personal Data) ---------- */

add_filter( 'wp_privacy_personal_data_exporters', 'pronb_register_privacy_exporters' );
function pronb_register_privacy_exporters( $exporters ) {
	$exporters['professional-notebook-profile']     = array(
		'exporter_friendly_name' => __( 'Professional Notebook profile', 'professional-notebook' ),
		'callback'               => 'pronb_privacy_export_profile',
	);
	$exporters['professional-notebook-memberships'] = array(
		'exporter_friendly_name' => __( 'Professional Notebook workspaces', 'professional-notebook' ),
		'callback'               => 'pronb_privacy_export_memberships',
	);
	return $exporters;
}

add_filter( 'wp_privacy_personal_data_erasers', 'pronb_register_privacy_erasers' );
function pronb_register_privacy_erasers( $erasers ) {
	$erasers['professional-notebook-profile']     = array(
		'eraser_friendly_name' => __( 'Professional Notebook profile', 'professional-notebook' ),
		'callback'             => 'pronb_privacy_erase_profile',
	);
	$erasers['professional-notebook-memberships'] = array(
		'eraser_friendly_name' => __( 'Professional Notebook workspaces', 'professional-notebook' ),
		'callback'             => 'pronb_privacy_erase_memberships',
	);
	return $erasers;
}

function pronb_privacy_export_profile( $email, $page = 1 ) {
	global $wpdb;
	$items = array();
	$user  = get_user_by( 'email', $email );
	if ( $user && pronb_is_notebook_owner( $user->ID ) ) {
		$data = array();
		foreach ( pronb_get_business() as $k => $v ) {
			if ( 'social' === $k ) {
				$v = implode( ', ', array_filter( $v ) );
			}
			if ( '' !== (string) $v && 0 !== $v ) {
				$data[] = array( 'name' => $k, 'value' => (string) $v );
			}
		}
		if ( $data ) {
			$items[] = array( 'group_id' => 'pronb-business', 'group_label' => __( 'Notebook business profile', 'professional-notebook' ), 'item_id' => 'pronb-business', 'data' => $data );
		}
	}
	$invites = $wpdb->get_results( $wpdb->prepare( 'SELECT * FROM %i WHERE email = %s', pronb_invites_table(), $email ) ) ?: array();
	foreach ( $invites as $inv ) {
		$f       = pronb_format_invite( $inv );
		$items[] = array(
			'group_id'    => 'pronb-invites',
			'group_label' => __( 'Notebook invitations', 'professional-notebook' ),
			'item_id'     => 'pronb-invite-' . $inv->id,
			'data'        => array(
				array( 'name' => __( 'Workspace', 'professional-notebook' ), 'value' => $f['workspace_name'] ),
				array( 'name' => __( 'Role', 'professional-notebook' ), 'value' => $f['role'] ),
				array( 'name' => __( 'Status', 'professional-notebook' ), 'value' => $f['status'] ),
				array( 'name' => __( 'Sent', 'professional-notebook' ), 'value' => $inv->created_at ),
			),
		);
	}
	return array( 'data' => $items, 'done' => true );
}

function pronb_privacy_export_memberships( $email, $page = 1 ) {
	global $wpdb;
	$user = get_user_by( 'email', $email );
	if ( ! $user ) {
		return array( 'data' => array(), 'done' => true );
	}
	$rows  = $wpdb->get_results( $wpdb->prepare( "SELECT w.id, w.workspace_name, w.kind, m.app_role FROM {$wpdb->prefix}pronb_workspace_members m INNER JOIN {$wpdb->prefix}pronb_workspaces w ON w.id = m.workspace_id WHERE m.user_id = %d", $user->ID ) ) ?: array();
	$items = array();
	foreach ( $rows as $r ) {
		$items[] = array(
			'group_id'    => 'pronb-workspaces',
			'group_label' => __( 'Notebook workspaces', 'professional-notebook' ),
			'item_id'     => 'pronb-ws-' . $r->id,
			'data'        => array(
				array( 'name' => __( 'Workspace', 'professional-notebook' ), 'value' => $r->workspace_name ),
				array( 'name' => __( 'Kind', 'professional-notebook' ), 'value' => $r->kind ),
				array( 'name' => __( 'Role', 'professional-notebook' ), 'value' => $r->app_role ),
			),
		);
	}
	return array( 'data' => $items, 'done' => true );
}

function pronb_privacy_erase_profile( $email, $page = 1 ) {
	global $wpdb;
	$removed = (int) $wpdb->query( $wpdb->prepare( 'DELETE FROM %i WHERE email = %s', pronb_invites_table(), $email ) ) > 0;
	$user    = get_user_by( 'email', $email );
	$kept    = false;
	$msgs    = array();
	if ( $user ) {
		foreach ( array( 'pronb_setup_token', 'pronb_setup_done', 'pronb_delete_token' ) as $meta ) {
			$removed = delete_user_meta( $user->ID, $meta ) || $removed;
		}
		if ( pronb_is_notebook_owner( $user->ID ) ) {
			$kept   = true;
			$msgs[] = __( 'The notebook business profile was kept: it belongs to the business. Change it in the owner portal.', 'professional-notebook' );
		}
	}
	return array( 'items_removed' => $removed, 'items_retained' => $kept, 'messages' => $msgs, 'done' => true );
}

/**
 * Takes the person out of every workspace. Their own workspaces that nobody else is in
 * are deleted with their notes; shared workspaces and workspaces others still use are
 * kept (they hold other people's content).
 */
function pronb_privacy_erase_memberships( $email, $page = 1 ) {
	global $wpdb;
	$user = get_user_by( 'email', $email );
	if ( ! $user ) {
		return array( 'items_removed' => false, 'items_retained' => false, 'messages' => array(), 'done' => true );
	}
	$table   = $wpdb->prefix . 'pronb_workspace_members';
	$rows    = $wpdb->get_results( $wpdb->prepare( "SELECT w.id, w.workspace_name, w.kind, m.app_role FROM {$table} m INNER JOIN {$wpdb->prefix}pronb_workspaces w ON w.id = m.workspace_id WHERE m.user_id = %d", $user->ID ) ) ?: array(); // phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- table name from $wpdb->prefix.
	$removed = false;
	$kept    = false;
	$msgs    = array();
	foreach ( $rows as $r ) {
		$others = (int) $wpdb->get_var( $wpdb->prepare( "SELECT COUNT(*) FROM {$table} WHERE workspace_id = %d AND user_id <> %d", $r->id, $user->ID ) ); // phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- table name from $wpdb->prefix.
		if ( 'personal' === $r->kind && 'owner' === $r->app_role && 0 === $others ) {
			$notes = get_posts( array( 'post_type' => array( 'pronb_note_page', 'pronb_template' ), 'post_status' => array( 'any', 'trash' ), 'meta_key' => '_pronb_workspace_id', 'meta_value' => $r->id, 'posts_per_page' => -1, 'fields' => 'ids' ) ); // phpcs:ignore WordPress.DB.SlowDBQuery
			foreach ( $notes as $n ) {
				wp_delete_post( $n, true );
			}
			$wpdb->delete( $wpdb->prefix . 'pronb_workspaces', array( 'id' => $r->id ) );
			$wpdb->delete( pronb_invites_table(), array( 'workspace_id' => $r->id ) );
			if ( function_exists( 'pronb_delete_workspace_card' ) ) {
				pronb_delete_workspace_card( $r->id );
			}
			if ( function_exists( 'pronb_delete_workspace_media' ) ) {
				pronb_delete_workspace_media( $r->id );
			}
			if ( function_exists( 'pronb_forget_join_link' ) ) {
				pronb_forget_join_link( $r->id );
			}
			$removed = true;
		} elseif ( 'owner' === $r->app_role && pronb_count_workspace_owners( $r->id ) <= 1 && $others ) {
			$kept = true;
			/* translators: %s: workspace name */
			$msgs[] = sprintf( __( 'Kept membership of "%s": they are its only owner and others use it. Make someone else its owner first.', 'professional-notebook' ), $r->workspace_name );
			continue;
		}
		$wpdb->delete( $table, array( 'workspace_id' => $r->id, 'user_id' => $user->ID ) );
		$removed = true;
	}
	return array( 'items_removed' => $removed, 'items_retained' => $kept, 'messages' => $msgs, 'done' => true );
}
