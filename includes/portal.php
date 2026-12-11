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

function pronb_get_setup() {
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
	$setup = pronb_get_setup();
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
	return rest_ensure_response( $setup );
}

/** Shared workspaces the current user may manage in the portal. */
function pronb_portal_workspace_rows() {
	global $wpdb;
	$rows = $wpdb->get_results( "SELECT id, workspace_name, theme_color, archived, created_at, logo_id, cover_id FROM {$wpdb->prefix}pronb_workspaces WHERE kind = 'shared' ORDER BY archived, workspace_name" ) ?: array();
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
	global $wpdb;
	$out = array();
	foreach ( pronb_portal_workspace_rows() as $row ) {
		$out[] = array(
			'id'              => (int) $row->id,
			'name'            => $row->workspace_name,
			'color'           => $row->theme_color,
			'archived'        => (bool) $row->archived,
			'created_at'      => $row->created_at ? mysql_to_rfc3339( $row->created_at ) : null,
			'logo'            => pronb_image_url( $row->logo_id, 'thumbnail' ),
			'cover'           => pronb_image_url( $row->cover_id, 'medium' ),
			'role'            => pronb_get_workspace_role( $row->id ),
			'members'         => (int) $wpdb->get_var( $wpdb->prepare( "SELECT COUNT(*) FROM {$wpdb->prefix}pronb_workspace_members WHERE workspace_id = %d", $row->id ) ),
			'pending_invites' => (int) $wpdb->get_var( $wpdb->prepare( 'SELECT COUNT(*) FROM %i WHERE workspace_id = %d AND accepted_at IS NULL AND expires_at > %s', pronb_invites_table(), $row->id, gmdate( 'Y-m-d H:i:s' ) ) ),
		);
	}
	return rest_ensure_response( $out );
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
