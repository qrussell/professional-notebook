<?php
/**
 * Marketing consent: an unticked box at sign-up and in the app's account settings,
 * with wording the notebook owner sets. The current choice is user meta
 * pronb_marketing_consent ({granted, at, text}); every change is appended to
 * pronb_marketing_consent_history, so a withdrawal keeps the record of what was agreed.
 *
 * The owner's portal lists opted-in people and exports them as CSV. Newsletter
 * plugins can follow changes with do_action( 'pronb_marketing_consent', $user_id, $granted ).
 *
 * Professional Notebook only.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

function pronb_default_consent_text() {
	/* translators: %s: business or site name */
	return sprintf( __( 'Send me occasional news and offers from %s by email. I can change this at any time.', 'professional-notebook' ), pronb_business_name() );
}

/** The wording shown next to the box. */
function pronb_consent_text() {
	$text = trim( (string) get_option( 'pronb_consent_text', '' ) );
	return '' !== $text ? $text : pronb_default_consent_text();
}

/** The business name: the owner's business profile (1.0.0 portal), else the app name, else the site title. */
function pronb_business_name() {
	$business = get_option( 'pronb_business', array() );
	$name     = is_array( $business ) && ! empty( $business['business_name'] ) ? trim( (string) $business['business_name'] ) : '';
	if ( '' === $name ) {
		$brand = function_exists( 'pronb_get_brand' ) ? pronb_get_brand() : array();
		$name  = trim( (string) ( $brand['app_name'] ?? '' ) );
	}
	return '' !== $name ? $name : wp_specialchars_decode( get_bloginfo( 'name' ), ENT_QUOTES );
}

/** A user's current choice: array( granted => bool, at => ISO date or '', text => wording agreed to ). */
function pronb_get_consent( $user_id ) {
	$c = get_user_meta( $user_id, 'pronb_marketing_consent', true );
	if ( ! is_array( $c ) ) {
		return array( 'granted' => false, 'at' => '', 'text' => '' );
	}
	return array(
		'granted' => ! empty( $c['granted'] ),
		'at'      => (string) ( $c['at'] ?? '' ),
		'text'    => (string) ( $c['text'] ?? '' ),
	);
}

/** Records a choice (only when it changes), with the date and the wording shown. */
function pronb_set_consent( $user_id, $granted ) {
	$granted = (bool) $granted;
	$current = pronb_get_consent( $user_id );
	$had     = '' !== $current['at'];
	if ( $had && $current['granted'] === $granted ) {
		return $current;
	}
	if ( ! $had && ! $granted ) {
		return $current; // Never asked before and still no: nothing to record.
	}
	$entry = array(
		'granted' => $granted,
		'at'      => gmdate( 'c' ),
		'text'    => pronb_consent_text(),
	);
	update_user_meta( $user_id, 'pronb_marketing_consent', $entry );
	$history   = get_user_meta( $user_id, 'pronb_marketing_consent_history', true );
	$history   = is_array( $history ) ? $history : array();
	$history[] = $entry;
	update_user_meta( $user_id, 'pronb_marketing_consent_history', array_slice( $history, -100 ) );
	do_action( 'pronb_marketing_consent', $user_id, $granted );
	return $entry;
}

/* ---- Sign-up form (includes/invites.php) ---- */

add_action( 'pronb_invite_signup_fields', 'pronb_consent_signup_field' );
function pronb_consent_signup_field() {
	echo '<p><label style="display: flex; gap: 8px; align-items: flex-start; font-size: 14px; color: #475569; cursor: pointer;">'
		. '<input type="checkbox" name="pronb_marketing_consent" value="1" style="margin-top: 3px;">'
		. '<span>' . esc_html( pronb_consent_text() ) . '</span></label></p>';
}

add_action( 'pronb_invite_signup_created', 'pronb_consent_save_signup' );
function pronb_consent_save_signup( $user_id ) {
	// phpcs:ignore WordPress.Security.NonceVerification.Missing -- Called from pronb_handle_invite_signup() after its nonce check.
	if ( ! empty( $_POST['pronb_marketing_consent'] ) ) {
		pronb_set_consent( $user_id, true );
	}
}

/* ---- REST ---- */

add_action( 'rest_api_init', 'pronb_register_consent_routes' );
function pronb_register_consent_routes() {
	$ns    = 'professional-notebook/v1';
	$owner = function () {
		return current_user_can( 'pronb_manage_notebook' );
	};
	register_rest_route(
		$ns,
		'/me/consent',
		array(
			array( 'methods' => 'GET', 'callback' => 'pronb_api_my_consent', 'permission_callback' => 'is_user_logged_in' ),
			array( 'methods' => 'POST', 'callback' => 'pronb_api_set_my_consent', 'permission_callback' => 'is_user_logged_in' ),
		)
	);
	register_rest_route(
		$ns,
		'/portal/consent',
		array(
			array( 'methods' => 'GET', 'callback' => 'pronb_api_portal_consent', 'permission_callback' => $owner ),
			array( 'methods' => 'POST', 'callback' => 'pronb_api_portal_save_consent_text', 'permission_callback' => $owner ),
		)
	);
	register_rest_route( $ns, '/portal/consent.csv', array( 'methods' => 'GET', 'callback' => 'pronb_api_portal_consent_csv', 'permission_callback' => $owner ) );
}

function pronb_my_consent_response( $user_id ) {
	$c = pronb_get_consent( $user_id );
	return array(
		'granted'  => $c['granted'],
		'at'       => $c['at'],
		'text'     => pronb_consent_text(),
		'business' => pronb_business_name(),
	);
}

function pronb_api_my_consent() {
	return rest_ensure_response( pronb_my_consent_response( get_current_user_id() ) );
}

function pronb_api_set_my_consent( $request ) {
	$params = $request->get_json_params() ?: $request->get_params();
	if ( ! isset( $params['granted'] ) ) {
		return new WP_Error( 'invalid', __( 'Missing choice.', 'professional-notebook' ), array( 'status' => 400 ) );
	}
	pronb_set_consent( get_current_user_id(), rest_sanitize_boolean( $params['granted'] ) );
	return rest_ensure_response( pronb_my_consent_response( get_current_user_id() ) );
}

/** Everyone who has opted in now, newest first. */
function pronb_opted_in_people() {
	$users = get_users(
		array(
			'meta_key' => 'pronb_marketing_consent', // phpcs:ignore WordPress.DB.SlowDBQuery.slow_db_query_meta_key -- the portal's own list.
			'fields'   => array( 'ID', 'display_name', 'user_email' ),
			'number'   => 5000,
		)
	);
	$out = array();
	foreach ( $users as $u ) {
		$c = pronb_get_consent( $u->ID );
		if ( ! $c['granted'] ) {
			continue;
		}
		$out[] = array(
			'id'    => (int) $u->ID,
			'name'  => $u->display_name,
			'email' => $u->user_email,
			'at'    => $c['at'],
			'text'  => $c['text'],
		);
	}
	usort(
		$out,
		function ( $a, $b ) {
			return strcmp( $b['at'], $a['at'] );
		}
	);
	return $out;
}

function pronb_api_portal_consent() {
	return rest_ensure_response(
		array(
			'text'         => pronb_consent_text(),
			'custom'       => '' !== trim( (string) get_option( 'pronb_consent_text', '' ) ),
			'default_text' => pronb_default_consent_text(),
			'people'       => pronb_opted_in_people(),
		)
	);
}

function pronb_api_portal_save_consent_text( $request ) {
	$params = $request->get_json_params() ?: $request->get_params();
	$text   = sanitize_textarea_field( $params['text'] ?? '' );
	if ( mb_strlen( $text ) > 500 ) {
		return new WP_Error( 'invalid', __( 'Please keep the wording under 500 characters.', 'professional-notebook' ), array( 'status' => 400 ) );
	}
	update_option( 'pronb_consent_text', $text, false );
	return pronb_api_portal_consent();
}

/** A CSV cell that spreadsheets won't run as a formula. */
function pronb_csv_cell( $value ) {
	$value = (string) $value;
	if ( '' !== $value && in_array( $value[0], array( '=', '+', '-', '@', "\t", "\r" ), true ) ) {
		$value = "'" . $value;
	}
	return '"' . str_replace( '"', '""', $value ) . '"';
}

function pronb_api_portal_consent_csv() {
	$lines = array( implode( ',', array_map( 'pronb_csv_cell', array( 'Name', 'Email', 'Consented at (UTC)', 'Wording agreed to' ) ) ) );
	foreach ( pronb_opted_in_people() as $p ) {
		$lines[] = implode( ',', array_map( 'pronb_csv_cell', array( $p['name'], $p['email'], $p['at'], $p['text'] ) ) );
	}
	$response = new WP_REST_Response( "\xEF\xBB\xBF" . implode( "\r\n", $lines ) . "\r\n" );
	$response->header( 'Content-Type', 'text/csv; charset=utf-8' );
	$response->header( 'Content-Disposition', 'attachment; filename="marketing-consent-' . gmdate( 'Y-m-d' ) . '.csv"' );
	$response->header( 'Cache-Control', 'no-store' );
	return $response;
}

/** Sends the CSV as is instead of as a JSON string. */
add_filter( 'rest_pre_serve_request', 'pronb_serve_consent_csv', 10, 4 );
function pronb_serve_consent_csv( $served, $result, $request, $server ) {
	if ( $served || '/professional-notebook/v1/portal/consent.csv' !== $request->get_route() || 200 !== $result->get_status() || ! is_string( $result->get_data() ) ) {
		return $served;
	}
	// Some WordPress versions (6.2 security releases) still send headers after this filter,
	// so the CSV is buffered: PHP sends it at the end of the request, after those headers.
	ob_start();
	echo $result->get_data(); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- CSV, cells quoted by pronb_csv_cell().
	return true;
}
