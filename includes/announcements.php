<?php
/**
 * Announcements: short notes the notebook owner posts for members. They show as
 * cards on members' home screen (newest first) until dismissed, between an optional
 * start and end date, for everyone or for the members of chosen shared workspaces.
 *
 * Stored as private posts of type pronb_announcement; dismissals in user meta
 * pronb_dismissed. Professional Notebook only.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

add_action( 'init', 'pronb_register_announcement_type' );
function pronb_register_announcement_type() {
	register_post_type(
		'pronb_announcement',
		array(
			'label'           => __( 'Announcements', 'professional-notebook' ),
			'public'          => false,
			'show_ui'         => false,
			'show_in_rest'    => false,
			'rewrite'         => false,
			'query_var'       => false,
			'supports'        => array( 'title', 'editor', 'author' ),
		)
	);
}

/** 'Y-m-d H:i:s' in UTC from any date string the client sends, or '' for none/invalid. */
function pronb_announcement_date( $value ) {
	$value = trim( (string) $value );
	if ( '' === $value ) {
		return '';
	}
	$ts = strtotime( $value );
	return false === $ts ? '' : gmdate( 'Y-m-d H:i:s', $ts );
}

/** An http(s) link, or ''. */
function pronb_announcement_link( $value ) {
	$url = esc_url_raw( trim( (string) $value ), array( 'http', 'https' ) );
	return $url ? $url : '';
}

/**
 * 'all', or the ids of shared workspaces (others are dropped). A list with no shared
 * workspace in it is an error, never widened to everyone.
 */
function pronb_announcement_audience( $value ) {
	global $wpdb;
	if ( 'all' === $value ) {
		return 'all';
	}
	$ids = is_array( $value ) ? array_values( array_unique( array_filter( array_map( 'absint', $value ) ) ) ) : array();
	if ( ! $ids ) {
		return new WP_Error( 'invalid_audience', __( 'Choose everyone or at least one shared workspace.', 'professional-notebook' ), array( 'status' => 400 ) );
	}
	$in     = implode( ',', array_fill( 0, count( $ids ), '%d' ) );
	$shared = $wpdb->get_col( $wpdb->prepare( "SELECT id FROM {$wpdb->prefix}pronb_workspaces WHERE kind = 'shared' AND id IN ($in)", $ids ) ); // phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- placeholders built above.
	$shared = array_map( 'intval', $shared ?: array() );
	return $shared ? $shared : new WP_Error( 'invalid_audience', __( 'Those workspaces no longer exist or are not shared workspaces.', 'professional-notebook' ), array( 'status' => 400 ) );
}

function pronb_get_announcement_audience( $post_id ) {
	$stored = get_post_meta( $post_id, '_pronb_audience', true );
	if ( 'all' === $stored || '' === $stored ) {
		return 'all';
	}
	return array_map( 'intval', array_filter( explode( ',', (string) $stored ) ) );
}

/** scheduled, live, expired or draft. */
function pronb_announcement_state( $post ) {
	if ( 'publish' !== $post->post_status ) {
		return 'draft';
	}
	$now    = gmdate( 'Y-m-d H:i:s' );
	$starts = (string) get_post_meta( $post->ID, '_pronb_starts_at', true );
	$ends   = (string) get_post_meta( $post->ID, '_pronb_ends_at', true );
	if ( '' !== $starts && $starts > $now ) {
		return 'scheduled';
	}
	if ( '' !== $ends && $ends <= $now ) {
		return 'expired';
	}
	return 'live';
}

function pronb_utc_to_iso( $value ) {
	return '' === (string) $value ? '' : gmdate( 'c', strtotime( $value . ' UTC' ) );
}

/** The fields everyone sees; $full adds the owner's view (audience, state, dates). */
function pronb_format_announcement( $post, $full = false ) {
	$out = array(
		'id'    => (int) $post->ID,
		'title' => get_the_title( $post ),
		'body'  => wp_kses_post( $post->post_content ),
		'link'  => (string) get_post_meta( $post->ID, '_pronb_link', true ),
		'date'  => pronb_utc_to_iso( $post->post_date_gmt ),
	);
	if ( $full ) {
		$out['audience']  = pronb_get_announcement_audience( $post->ID );
		$out['starts_at'] = pronb_utc_to_iso( get_post_meta( $post->ID, '_pronb_starts_at', true ) );
		$out['ends_at']   = pronb_utc_to_iso( get_post_meta( $post->ID, '_pronb_ends_at', true ) );
		$out['status']    = 'publish' === $post->post_status ? 'publish' : 'draft';
		$out['state']     = pronb_announcement_state( $post );
	}
	return $out;
}

add_action( 'rest_api_init', 'pronb_register_announcement_routes' );
function pronb_register_announcement_routes() {
	$ns    = 'professional-notebook/v1';
	$owner = function () {
		return current_user_can( 'pronb_manage_notebook' );
	};
	register_rest_route(
		$ns,
		'/portal/announcements',
		array(
			array( 'methods' => 'GET', 'callback' => 'pronb_api_portal_announcements', 'permission_callback' => $owner ),
			array( 'methods' => 'POST', 'callback' => 'pronb_api_portal_save_announcement', 'permission_callback' => $owner ),
		)
	);
	register_rest_route(
		$ns,
		'/portal/announcements/(?P<id>\d+)',
		array(
			array( 'methods' => 'POST, PUT, PATCH', 'callback' => 'pronb_api_portal_save_announcement', 'permission_callback' => $owner ),
			array( 'methods' => 'DELETE', 'callback' => 'pronb_api_portal_delete_announcement', 'permission_callback' => $owner ),
		)
	);
	register_rest_route( $ns, '/announcements', array( 'methods' => 'GET', 'callback' => 'pronb_api_member_announcements', 'permission_callback' => 'is_user_logged_in' ) );
	register_rest_route( $ns, '/announcements/(?P<id>\d+)/dismiss', array( 'methods' => 'POST', 'callback' => 'pronb_api_dismiss_announcement', 'permission_callback' => 'is_user_logged_in' ) );
}

function pronb_api_portal_announcements() {
	$posts = get_posts(
		array(
			'post_type'      => 'pronb_announcement',
			'post_status'    => array( 'publish', 'draft' ),
			'posts_per_page' => 200,
			'orderby'        => 'date',
			'order'          => 'DESC',
		)
	);
	return rest_ensure_response(
		array_map(
			function ( $p ) {
				return pronb_format_announcement( $p, true );
			},
			$posts
		)
	);
}

function pronb_api_portal_save_announcement( $request ) {
	$id     = absint( $request['id'] ?? 0 );
	$params = $request->get_json_params() ?: $request->get_params();
	if ( $id ) {
		$post = get_post( $id );
		if ( ! $post || 'pronb_announcement' !== $post->post_type ) {
			return new WP_Error( 'not_found', __( 'Announcement not found.', 'professional-notebook' ), array( 'status' => 404 ) );
		}
	}
	$title = sanitize_text_field( $params['title'] ?? ( $id ? $post->post_title : '' ) );
	if ( '' === $title ) {
		return new WP_Error( 'invalid', __( 'Please enter a title.', 'professional-notebook' ), array( 'status' => 400 ) );
	}
	$audience = null;
	if ( array_key_exists( 'audience', $params ) || ! $id ) {
		$audience = pronb_announcement_audience( $params['audience'] ?? 'all' );
		if ( is_wp_error( $audience ) ) {
			return $audience;
		}
	}
	$data = array(
		'post_type'    => 'pronb_announcement',
		'post_title'   => $title,
		'post_content' => wp_kses_post( $params['body'] ?? ( $id ? $post->post_content : '' ) ),
		'post_status'  => ( 'draft' === ( $params['status'] ?? ( $id ? $post->post_status : 'publish' ) ) ) ? 'draft' : 'publish',
	);
	if ( $id ) {
		$data['ID'] = $id;
		$saved      = wp_update_post( wp_slash( $data ), true );
	} else {
		$data['post_author'] = get_current_user_id();
		$saved               = wp_insert_post( wp_slash( $data ), true );
	}
	if ( is_wp_error( $saved ) ) {
		return $saved;
	}
	$fields = array(
		'link'      => array( '_pronb_link', 'pronb_announcement_link' ),
		'starts_at' => array( '_pronb_starts_at', 'pronb_announcement_date' ),
		'ends_at'   => array( '_pronb_ends_at', 'pronb_announcement_date' ),
	);
	foreach ( $fields as $key => $field ) {
		if ( array_key_exists( $key, $params ) || ! $id ) {
			update_post_meta( $saved, $field[0], call_user_func( $field[1], $params[ $key ] ?? '' ) );
		}
	}
	if ( null !== $audience ) {
		update_post_meta( $saved, '_pronb_audience', is_array( $audience ) ? implode( ',', $audience ) : 'all' );
	}
	$starts = get_post_meta( $saved, '_pronb_starts_at', true );
	$ends   = get_post_meta( $saved, '_pronb_ends_at', true );
	if ( '' !== $starts && '' !== $ends && $ends <= $starts ) {
		update_post_meta( $saved, '_pronb_ends_at', '' );
	}
	return rest_ensure_response( pronb_format_announcement( get_post( $saved ), true ) );
}

function pronb_api_portal_delete_announcement( $request ) {
	$post = get_post( absint( $request['id'] ) );
	if ( ! $post || 'pronb_announcement' !== $post->post_type ) {
		return new WP_Error( 'not_found', __( 'Announcement not found.', 'professional-notebook' ), array( 'status' => 404 ) );
	}
	wp_delete_post( $post->ID, true );
	return rest_ensure_response( array( 'deleted' => true ) );
}

/** Ids of the workspaces a user belongs to. */
function pronb_user_workspace_ids( $user_id ) {
	global $wpdb;
	return array_map( 'intval', $wpdb->get_col( $wpdb->prepare( "SELECT workspace_id FROM {$wpdb->prefix}pronb_workspace_members WHERE user_id = %d", $user_id ) ) ?: array() );
}

function pronb_dismissed_announcements( $user_id ) {
	$ids = get_user_meta( $user_id, 'pronb_dismissed', true );
	return is_array( $ids ) ? array_map( 'intval', $ids ) : array();
}

/** Live announcements meant for a user and not dismissed by them, newest first. */
function pronb_announcements_for_user( $user_id ) {
	// The notebook owner writes them; the portal shows them there, not on their own home screen.
	if ( user_can( $user_id, 'pronb_manage_notebook' ) ) {
		return array();
	}
	$mine = pronb_user_workspace_ids( $user_id );
	// Only people in the notebook: other site users (shop customers, Family Notebook users) get nothing.
	if ( ! $mine ) {
		return array();
	}
	$dismissed = pronb_dismissed_announcements( $user_id );
	$posts     = get_posts(
		array(
			'post_type'      => 'pronb_announcement',
			'post_status'    => 'publish',
			'posts_per_page' => -1, // A business has a handful; dates and audience are filtered below.
			'orderby'        => 'date',
			'order'          => 'DESC',
			'post__not_in'   => $dismissed, // phpcs:ignore WordPressVIPMinimum.Performance.WPQueryParams.PostNotIn_post__not_in -- a short per-user list.
		)
	);
	$out = array();
	foreach ( $posts as $post ) {
		if ( 'live' !== pronb_announcement_state( $post ) ) {
			continue;
		}
		$audience = pronb_get_announcement_audience( $post->ID );
		if ( 'all' !== $audience && ! array_intersect( $audience, $mine ) ) {
			continue;
		}
		$out[] = pronb_format_announcement( $post );
	}
	return $out;
}

function pronb_api_member_announcements() {
	return rest_ensure_response( pronb_announcements_for_user( get_current_user_id() ) );
}

function pronb_api_dismiss_announcement( $request ) {
	$id   = absint( $request['id'] );
	$user = get_current_user_id();
	$post = get_post( $id );
	if ( ! $post || 'pronb_announcement' !== $post->post_type ) {
		return new WP_Error( 'not_found', __( 'Announcement not found.', 'professional-notebook' ), array( 'status' => 404 ) );
	}
	$ids = pronb_dismissed_announcements( $user );
	if ( ! in_array( $id, $ids, true ) ) {
		$ids[] = $id;
		// Keep the list short: only announcements that still exist matter.
		if ( count( $ids ) > 200 ) {
			$ids = array_slice( $ids, -200 );
		}
		update_user_meta( $user, 'pronb_dismissed', $ids );
	}
	return rest_ensure_response( array( 'dismissed' => true ) );
}
