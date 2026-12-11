<?php
/**
 * Stay in touch, the member's side: last-seen dates (counts only, never content),
 * the "Provided by" footer, the home data the app loads (announcements and footer),
 * portal Home counts, and the personal-data exporter and eraser for this data.
 *
 * Professional Notebook only.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/* ---- Last seen ---- */

/** Stores today's date (UTC) in user meta pronb_last_seen, at most one write a day. */
function pronb_touch_last_seen( $user_id = 0 ) {
	$user_id = $user_id ? $user_id : get_current_user_id();
	if ( ! $user_id ) {
		return;
	}
	$today = gmdate( 'Y-m-d' );
	if ( get_user_meta( $user_id, 'pronb_last_seen', true ) !== $today ) {
		update_user_meta( $user_id, 'pronb_last_seen', $today );
	}
}

add_action( 'template_redirect', 'pronb_last_seen_on_app_page' );
function pronb_last_seen_on_app_page() {
	if ( is_user_logged_in() && function_exists( 'pronb_is_app_page' ) && pronb_is_app_page() ) {
		pronb_touch_last_seen();
	}
}

/** Notebook members (clients) seen in the last $days days. */
function pronb_count_active_members( $days = 30 ) {
	$query = new WP_User_Query(
		array(
			'role'        => 'pronb_member',
			'fields'      => 'ID',
			'count_total' => true,
			'number'      => 1,
			'meta_query'  => array( // phpcs:ignore WordPress.DB.SlowDBQuery.slow_db_query_meta_query -- one count for the portal.
				array(
					'key'     => 'pronb_last_seen',
					'value'   => gmdate( 'Y-m-d', time() - $days * DAY_IN_SECONDS ),
					'compare' => '>=', // Y-m-d strings sort as dates.
				),
			),
		)
	);
	return (int) $query->get_total();
}

/** Portal Home (1.0.0's GET /portal/summary applies this filter). */
add_filter( 'pronb_portal_summary', 'pronb_stay_in_touch_summary' );
function pronb_stay_in_touch_summary( $items ) {
	$items   = is_array( $items ) ? $items : array();
	$items[] = array(
		'id'    => 'active_30',
		'label' => __( 'Active in the last 30 days', 'professional-notebook' ),
		'value' => pronb_count_active_members( 30 ),
	);
	if ( current_user_can( 'pronb_manage_notebook' ) && function_exists( 'pronb_opted_in_people' ) ) {
		$items[] = array(
			'id'    => 'opted_in',
			'label' => __( 'Opted in to news', 'professional-notebook' ),
			'value' => count( pronb_opted_in_people() ),
		);
	}
	return $items;
}

/* ---- "Provided by" footer ---- */

/** Footer settings: hideable (the owner lets members hide it; off by default). */
function pronb_footer_settings() {
	$s = get_option( 'pronb_footer', array() );
	return array( 'hideable' => is_array( $s ) && ! empty( $s['hideable'] ) );
}

function pronb_provided_by( $user_id ) {
	// The business's own people (owner, staff) don't need to be told who provides it.
	if ( user_can( $user_id, 'pronb_manage_workspaces' ) ) {
		return null;
	}
	$hideable = pronb_footer_settings()['hideable'];
	return array(
		'name'     => function_exists( 'pronb_business_name' ) ? pronb_business_name() : get_bloginfo( 'name' ),
		'url'      => home_url( '/' ),
		'hideable' => $hideable,
		'hidden'   => $hideable && (bool) get_user_meta( $user_id, 'pronb_hide_footer', true ),
	);
}

/* ---- REST ---- */

add_action( 'rest_api_init', 'pronb_register_usage_routes' );
function pronb_register_usage_routes() {
	$ns = 'professional-notebook/v1';
	register_rest_route( $ns, '/home', array( 'methods' => 'GET', 'callback' => 'pronb_api_home', 'permission_callback' => 'is_user_logged_in' ) );
	register_rest_route( $ns, '/me/footer', array( 'methods' => 'POST', 'callback' => 'pronb_api_set_my_footer', 'permission_callback' => 'is_user_logged_in' ) );
	register_rest_route(
		$ns,
		'/portal/footer',
		array(
			array( 'methods' => 'GET', 'callback' => 'pronb_api_portal_footer', 'permission_callback' => 'pronb_can_manage_notebook' ),
			array( 'methods' => 'POST', 'callback' => 'pronb_api_portal_save_footer', 'permission_callback' => 'pronb_can_manage_notebook' ),
		)
	);
}

function pronb_can_manage_notebook() {
	return current_user_can( 'pronb_manage_notebook' );
}

/** What the workspace list needs besides the workspaces: announcements and the footer. */
function pronb_api_home() {
	$user_id = get_current_user_id();
	pronb_touch_last_seen( $user_id );
	return rest_ensure_response(
		array(
			'announcements' => function_exists( 'pronb_announcements_for_user' ) ? pronb_announcements_for_user( $user_id ) : array(),
			'provided_by'   => pronb_provided_by( $user_id ),
		)
	);
}

function pronb_api_set_my_footer( $request ) {
	$params = $request->get_json_params() ?: $request->get_params();
	if ( ! pronb_footer_settings()['hideable'] || user_can( get_current_user_id(), 'pronb_manage_workspaces' ) ) {
		return pronb_forbidden( __( 'The footer cannot be hidden on this site.', 'professional-notebook' ) );
	}
	if ( rest_sanitize_boolean( $params['hidden'] ?? false ) ) {
		update_user_meta( get_current_user_id(), 'pronb_hide_footer', 1 );
	} else {
		delete_user_meta( get_current_user_id(), 'pronb_hide_footer' );
	}
	return rest_ensure_response( pronb_provided_by( get_current_user_id() ) );
}

function pronb_api_portal_footer() {
	return rest_ensure_response( pronb_footer_settings() + array( 'name' => function_exists( 'pronb_business_name' ) ? pronb_business_name() : '' ) );
}

function pronb_api_portal_save_footer( $request ) {
	$params = $request->get_json_params() ?: $request->get_params();
	update_option( 'pronb_footer', array( 'hideable' => rest_sanitize_boolean( $params['hideable'] ?? false ) ), false );
	return pronb_api_portal_footer();
}

/* ---- Personal data (Tools > Export / Erase Personal Data) ---- */

add_filter( 'wp_privacy_personal_data_exporters', 'pronb_register_stay_in_touch_exporter' );
function pronb_register_stay_in_touch_exporter( $exporters ) {
	$exporters['professional-notebook-stay-in-touch'] = array(
		'exporter_friendly_name' => __( 'Professional Notebook: news consent and activity', 'professional-notebook' ),
		'callback'               => 'pronb_export_stay_in_touch_data',
	);
	return $exporters;
}

function pronb_export_stay_in_touch_data( $email ) {
	$user = get_user_by( 'email', $email );
	if ( ! $user ) {
		return array( 'data' => array(), 'done' => true );
	}
	$items   = array();
	$current = function_exists( 'pronb_get_consent' ) ? pronb_get_consent( $user->ID ) : null;
	$data    = array(
		array(
			'name'  => __( 'Last seen', 'professional-notebook' ),
			'value' => (string) get_user_meta( $user->ID, 'pronb_last_seen', true ),
		),
		array(
			'name'  => __( 'Receives news by email', 'professional-notebook' ),
			'value' => $current && $current['granted'] ? __( 'Yes', 'professional-notebook' ) : __( 'No', 'professional-notebook' ),
		),
		array(
			'name'  => __( 'Dismissed announcements', 'professional-notebook' ),
			'value' => implode( ', ', function_exists( 'pronb_dismissed_announcements' ) ? pronb_dismissed_announcements( $user->ID ) : array() ),
		),
	);
	$items[] = array(
		'group_id'    => 'professional-notebook-stay-in-touch',
		'group_label' => __( 'Professional Notebook activity', 'professional-notebook' ),
		'item_id'     => 'pronb-activity-' . $user->ID,
		'data'        => $data,
	);
	$history = get_user_meta( $user->ID, 'pronb_marketing_consent_history', true );
	foreach ( is_array( $history ) ? $history : array() as $i => $entry ) {
		$items[] = array(
			'group_id'    => 'professional-notebook-consent',
			'group_label' => __( 'Professional Notebook news consent history', 'professional-notebook' ),
			'item_id'     => 'pronb-consent-' . $user->ID . '-' . $i,
			'data'        => array(
				array( 'name' => __( 'Choice', 'professional-notebook' ), 'value' => ! empty( $entry['granted'] ) ? __( 'Agreed', 'professional-notebook' ) : __( 'Withdrew', 'professional-notebook' ) ),
				array( 'name' => __( 'Date', 'professional-notebook' ), 'value' => (string) ( $entry['at'] ?? '' ) ),
				array( 'name' => __( 'Wording shown', 'professional-notebook' ), 'value' => (string) ( $entry['text'] ?? '' ) ),
			),
		);
	}
	return array( 'data' => $items, 'done' => true );
}

add_filter( 'wp_privacy_personal_data_erasers', 'pronb_register_stay_in_touch_eraser' );
function pronb_register_stay_in_touch_eraser( $erasers ) {
	$erasers['professional-notebook-stay-in-touch'] = array(
		'eraser_friendly_name' => __( 'Professional Notebook: news consent and activity', 'professional-notebook' ),
		'callback'             => 'pronb_erase_stay_in_touch_data',
	);
	return $erasers;
}

function pronb_erase_stay_in_touch_data( $email ) {
	$user    = get_user_by( 'email', $email );
	$removed = false;
	if ( $user ) {
		$was_granted = function_exists( 'pronb_get_consent' ) && pronb_get_consent( $user->ID )['granted'];
		foreach ( array( 'pronb_last_seen', 'pronb_dismissed', 'pronb_hide_footer', 'pronb_marketing_consent', 'pronb_marketing_consent_history' ) as $key ) {
			$removed = delete_user_meta( $user->ID, $key ) || $removed;
		}
		if ( $was_granted ) {
			do_action( 'pronb_marketing_consent', $user->ID, false );
		}
	}
	return array(
		'items_removed'  => $removed,
		'items_retained' => false,
		'messages'       => array(),
		'done'           => true,
	);
}
