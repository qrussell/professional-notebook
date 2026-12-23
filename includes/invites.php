<?php
/**
 * Email invitations: single-use tokens, stored hashed, that expire after 14 days.
 *
 * The raw token only goes in the email link (?pronb_invite=<token> on the app page);
 * the table keeps its sha256. Accepting marks the invite used in one UPDATE, so a
 * token can't be used twice. New people create their account from the link
 * (Notebook Member role), even when the site's own registration is closed: the
 * token shows they received the email.
 *
 * Professional Notebook only.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

define( 'PRONB_INVITE_DAYS', 14 );

/** Roles a workspace invitation can give. Owner is never handed out by email. */
function pronb_invite_roles() {
	return array( 'organizer', 'user', 'contributor', 'viewer' );
}

/**
 * The role an invitation or invite link gives when none is chosen: Contributor in shared
 * workspaces (clients can tick and comment, a reason to come back), Viewer elsewhere.
 */
function pronb_default_invite_role( $workspace_id ) {
	$state = pronb_workspace_state( $workspace_id );
	return ( $state && 'shared' === $state['kind'] ) ? 'contributor' : 'viewer';
}

function pronb_invites_table() {
	global $wpdb;
	return $wpdb->prefix . 'pronb_invites';
}

function pronb_hash_invite_token( $token ) {
	return hash( 'sha256', (string) $token );
}

/** A 32-byte random token as 64 hex characters, or '' if it isn't one. */
function pronb_clean_invite_token( $token ) {
	$token = strtolower( (string) $token );
	return ( 64 === strlen( $token ) && ctype_xdigit( $token ) ) ? $token : '';
}

/**
 * Simple fixed-window rate limit stored in a transient.
 *
 * @return bool True if the action may go ahead (and counts it).
 */
function pronb_rate_limit( $key, $limit, $window ) {
	$name  = 'pronb_rl_' . md5( $key );
	$entry = get_transient( $name );
	if ( ! is_array( $entry ) || empty( $entry['until'] ) || $entry['until'] < time() ) {
		$entry = array(
			'count' => 0,
			'until' => time() + $window,
		);
	}
	if ( $entry['count'] >= $limit ) {
		return false;
	}
	++$entry['count'];
	set_transient( $name, $entry, max( 1, $entry['until'] - time() ) );
	return true;
}

function pronb_too_many( $message = '' ) {
	return new WP_Error( 'rate_limited', $message ?: __( 'Too many requests. Please try again later.', 'professional-notebook' ), array( 'status' => 429 ) );
}

/** Invitations a user may send: 50 an hour. */
function pronb_invite_rate_ok( $count = 1 ) {
	for ( $i = 0; $i < $count; $i++ ) {
		if ( ! pronb_rate_limit( 'invite-send-' . get_current_user_id(), 50, HOUR_IN_SECONDS ) ) {
			return false;
		}
	}
	return true;
}

/** The link in the email: the app page with the token. */
function pronb_invite_url( $token ) {
	return add_query_arg( 'pronb_invite', $token, pronb_app_url() );
}

function pronb_get_workspace_row( $workspace_id ) {
	global $wpdb;
	return $wpdb->get_row( $wpdb->prepare( "SELECT * FROM {$wpdb->prefix}pronb_workspaces WHERE id = %d", $workspace_id ) );
}

function pronb_get_invite( $invite_id ) {
	global $wpdb;
	return $wpdb->get_row( $wpdb->prepare( 'SELECT * FROM %i WHERE id = %d', pronb_invites_table(), $invite_id ) );
}

/** The invitation a link's token belongs to, or null. */
function pronb_find_invite_by_token( $token ) {
	global $wpdb;
	$token = pronb_clean_invite_token( $token );
	if ( '' === $token ) {
		return null;
	}
	return $wpdb->get_row( $wpdb->prepare( 'SELECT * FROM %i WHERE token_hash = %s', pronb_invites_table(), pronb_hash_invite_token( $token ) ) );
}

/** pending, accepted or expired. */
function pronb_invite_status( $invite ) {
	if ( ! empty( $invite->accepted_at ) ) {
		return 'accepted';
	}
	return strtotime( $invite->expires_at . ' UTC' ) < time() ? 'expired' : 'pending';
}

/**
 * Creates an invitation, or renews the open one for the same email and workspace
 * (new token, new expiry, new role). Returns the raw token, or WP_Error.
 */
function pronb_save_invite( $workspace_id, $email, $role, $invited_by ) {
	global $wpdb;
	$table   = pronb_invites_table();
	$token   = bin2hex( random_bytes( 32 ) );
	$now     = gmdate( 'Y-m-d H:i:s' );
	$expires = gmdate( 'Y-m-d H:i:s', time() + PRONB_INVITE_DAYS * DAY_IN_SECONDS );
	$open    = $wpdb->get_var( $wpdb->prepare( 'SELECT id FROM %i WHERE workspace_id = %d AND email = %s AND accepted_at IS NULL', $table, $workspace_id, $email ) );
	$data    = array(
		'token_hash' => pronb_hash_invite_token( $token ),
		'app_role'   => $role,
		'invited_by' => $invited_by,
		'created_at' => $now,
		'expires_at' => $expires,
	);
	if ( $open ) {
		$ok = $wpdb->update( $table, $data, array( 'id' => $open ) );
	} else {
		$ok = $wpdb->insert( $table, $data + array( 'workspace_id' => $workspace_id, 'email' => $email ) );
	}
	if ( false === $ok ) {
		return new WP_Error( 'db_error', __( 'The invitation could not be saved.', 'professional-notebook' ), array( 'status' => 500 ) );
	}
	return $token;
}

/** Emails the invitation link. */
function pronb_send_invite_email( $email, $workspace_name, $token, $inviter_id, $personal = false ) {
	$inviter  = get_userdata( $inviter_id );
	$from     = $inviter ? $inviter->display_name : '';
	$app_name = pronb_app_name();
	$url      = pronb_invite_url( $token );
	$expires  = wp_date( get_option( 'date_format' ), time() + PRONB_INVITE_DAYS * DAY_IN_SECONDS );

	$lead = $from
		/* translators: 1: inviter's name, 2: workspace name, 3: app name */
		? sprintf( esc_html__( '%1$s invited you to %2$s in %3$s.', 'professional-notebook' ), esc_html( $from ), '<strong>' . esc_html( $workspace_name ) . '</strong>', esc_html( $app_name ) )
		/* translators: 1: workspace name, 2: app name */
		: sprintf( esc_html__( 'You are invited to %1$s in %2$s.', 'professional-notebook' ), '<strong>' . esc_html( $workspace_name ) . '</strong>', esc_html( $app_name ) );
	$icon = pronb_app_icon_id() ? '<img src="' . esc_url( pronb_app_icon( 192 )[0] ) . '" alt="" width="48" height="48" style="border-radius:10px"><br>' : '';

	// The owner's own wording (portal > Email), plain text with placeholders.
	$custom   = function_exists( 'pronb_get_email_settings' ) ? pronb_get_email_settings() : array( 'invite_subject' => '', 'invite_body' => '' );
	$business = function_exists( 'pronb_get_business' ) ? pronb_get_business()['business_name'] : '';
	$vars     = array( 'name' => '', 'workspace' => $workspace_name, 'inviter' => $from, 'app' => $app_name, 'business' => $business );
	if ( '' !== trim( $custom['invite_body'] ) ) {
		$lead = nl2br( esc_html( pronb_fill_placeholders( $custom['invite_body'], $vars ) ) );
	}

	$message = '<html><body style="font-family: sans-serif; color: #334155;">'
		. $icon
		. '<h2>' . esc_html( $app_name ) . '</h2>'
		. '<p>' . $lead . '</p>'
		. '<p><br><a href="' . esc_url( $url ) . '" style="background:#0f172a; color:#fff; padding:10px 20px; text-decoration:none; border-radius:6px; display:inline-block;">' . esc_html__( 'Accept invitation', 'professional-notebook' ) . '</a><br><br></p>'
		/* translators: %s: date */
		. '<p style="font-size:13px; color:#64748b;">' . sprintf( esc_html__( 'This link works once and expires on %s. If you weren\'t expecting it, you can ignore this email.', 'professional-notebook' ), esc_html( $expires ) ) . '</p>'
		. '</body></html>';

	/* translators: 1: workspace name, 2: app name */
	$subject = '' !== trim( $custom['invite_subject'] ) ? pronb_fill_placeholders( $custom['invite_subject'], $vars ) : sprintf( __( 'Invitation: %1$s (%2$s)', 'professional-notebook' ), $workspace_name, $app_name );
	if ( $personal ) {
		// A client's own workspace: names typed by clients stay out of the subject line, so
		// the site's mail can't be used to send someone else's message in the subject.
		/* translators: %s: app name */
		$subject = sprintf( __( 'You are invited to %s', 'professional-notebook' ), $app_name );
	}
	return pronb_send_mail( $email, $subject, $message );
}

/** Sends one of the plugin's HTML emails with the owner's sender name and reply-to address. */
function pronb_send_mail( $to, $subject, $html ) {
	add_filter( 'wp_mail_content_type', 'pronb_set_html_mail_content_type' );
	$has_from = function_exists( 'pronb_mail_from_name' );
	if ( $has_from ) {
		add_filter( 'wp_mail_from_name', 'pronb_mail_from_name' );
	}
	$sent = wp_mail( $to, $subject, $html, function_exists( 'pronb_mail_headers' ) ? pronb_mail_headers() : array() );
	if ( $has_from ) {
		remove_filter( 'wp_mail_from_name', 'pronb_mail_from_name' );
	}
	remove_filter( 'wp_mail_content_type', 'pronb_set_html_mail_content_type' );
	return $sent;
}

/** Creates (or renews) and emails one invitation. Returns the invite id or WP_Error. */
function pronb_invite_by_email( $workspace_id, $email, $role ) {
	$ws = pronb_get_workspace_row( $workspace_id );
	if ( ! $ws ) {
		return new WP_Error( 'not_found', __( 'Workspace not found.', 'professional-notebook' ), array( 'status' => 404 ) );
	}
	$token = pronb_save_invite( $workspace_id, $email, $role, get_current_user_id() );
	if ( is_wp_error( $token ) ) {
		return $token;
	}
	$sent   = pronb_send_invite_email( $email, $ws->workspace_name, $token, get_current_user_id(), 'shared' !== $ws->kind );
	$invite = pronb_find_invite_by_token( $token );
	$id     = $invite ? (int) $invite->id : 0;
	pronb_mark_invite_sent( $id, (bool) $sent );
	// When the site could not send the email, the inviter gets the link to pass on themselves
	// (this request only; the link is never stored). See pronb_unsent_invite_link().
	$GLOBALS['pronb_unsent_invite_link'] = $sent ? '' : pronb_invite_url( $token );
	return $id;
}

/**
 * Invitations whose email wp_mail() could not send (option pronb_invite_unsent: ids, newest
 * 200). They show as "not sent" until a resend works.
 */
function pronb_mark_invite_sent( $id, $sent ) {
	if ( ! $id ) {
		return;
	}
	$list = array_map( 'intval', (array) get_option( 'pronb_invite_unsent', array() ) );
	$list = array_values( array_diff( $list, array( (int) $id ) ) );
	if ( ! $sent ) {
		$list[] = (int) $id;
		$list   = array_slice( $list, -200 );
	}
	update_option( 'pronb_invite_unsent', $list, false );
}

function pronb_invite_was_sent( $id ) {
	return ! in_array( (int) $id, array_map( 'intval', (array) get_option( 'pronb_invite_unsent', array() ) ), true );
}

/** The link of the invitation just created when its email failed, else ''. */
function pronb_unsent_invite_link() {
	return isset( $GLOBALS['pronb_unsent_invite_link'] ) ? (string) $GLOBALS['pronb_unsent_invite_link'] : '';
}

/**
 * What "Invite by email" in a workspace's Access does when the email already has an account
 * on the site: 'link' (default) emails a single-use accept link, exactly as for a new person,
 * so the person agrees first and the inviter can't tell whether the email has an account;
 * 'add' adds the account at once (Family Notebook's behaviour). The notebook owner chooses it
 * on the portal's Client settings page. Filter: pronb_invite_existing.
 */
function pronb_invite_existing_setting() {
	$mode = apply_filters( 'pronb_invite_existing', get_option( 'pronb_invite_existing', 'link' ) );
	return 'add' === $mode ? 'add' : 'link';
}

/** Adds an existing account to a workspace at once and emails them. True if they were added. */
function pronb_add_existing_member( $workspace_id, $user, $role ) {
	global $wpdb;
	$ws = pronb_get_workspace_row( $workspace_id );
	if ( ! $ws || pronb_get_stored_workspace_role( $workspace_id, $user->ID ) ) {
		return false;
	}
	$wpdb->insert( // phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery
		$wpdb->prefix . 'pronb_workspace_members',
		array(
			'workspace_id' => (int) $workspace_id,
			'user_id'      => (int) $user->ID,
			'app_role'     => $role,
		)
	);
	pronb_make_member( $user->ID );
	/* translators: %s: the person's display name */
	$hi_line = sprintf( esc_html__( 'Hi %s,', 'professional-notebook' ), esc_html( $user->display_name ) );
	/* translators: %s: workspace name */
	$granted_line = sprintf( esc_html__( 'You have been granted access to the workspace %s.', 'professional-notebook' ), '<strong>' . esc_html( $ws->workspace_name ) . '</strong>' );
	$message      = "<html><body style='font-family: sans-serif; color: #334155;'><h2>" . esc_html__( "You've been added to a new workspace!", 'professional-notebook' ) . '</h2><p>' . $hi_line . '</p><p>' . $granted_line . "</p><p><br><a href='" . esc_url( pronb_app_url() ) . "' style='background:#0284c7; color:#fff; padding:10px 20px; text-decoration:none; border-radius:4px; display:inline-block;'>" . esc_html__( 'Access Your Workspace', 'professional-notebook' ) . '</a><br><br></p></body></html>';
	/* translators: %s: workspace name */
	$subject = sprintf( __( 'Update: Access granted to %s', 'professional-notebook' ), $ws->workspace_name );
	if ( 'shared' !== $ws->kind ) {
		/* translators: %s: app name */
		$subject = sprintf( __( 'You were added to a workspace in %s', 'professional-notebook' ), pronb_app_name() );
	}
	pronb_send_mail( $user->user_email, $subject, $message );
	return true;
}

/**
 * Marks an invitation used by a user and adds them to its workspace. One UPDATE
 * with "accepted_at IS NULL" makes the token single-use even when two requests race.
 */
function pronb_accept_invite( $invite, $user_id ) {
	global $wpdb;
	$status = pronb_invite_status( $invite );
	if ( 'pending' !== $status ) {
		return new WP_Error( 'invite_' . $status, 'accepted' === $status ? __( 'This invitation has already been used.', 'professional-notebook' ) : __( 'This invitation has expired. Ask for a new one.', 'professional-notebook' ), array( 'status' => 410 ) );
	}
	$ws = pronb_get_workspace_row( $invite->workspace_id );
	if ( ! $ws ) {
		return new WP_Error( 'not_found', __( 'The workspace for this invitation no longer exists.', 'professional-notebook' ), array( 'status' => 404 ) );
	}
	// The notebook owner never joins members' personal workspaces.
	if ( 'shared' !== $ws->kind && pronb_is_notebook_owner( $user_id ) ) {
		return pronb_forbidden( __( 'The notebook owner cannot join members\' own workspaces.', 'professional-notebook' ) );
	}
	// A forwarded invitation to the business's workspace can't be used by someone else.
	if ( pronb_invite_email_must_match( $ws ) ) {
		$user = get_userdata( $user_id );
		if ( ! $user || strtolower( trim( $user->user_email ) ) !== strtolower( trim( $invite->email ) ) ) {
			/* translators: %s: the email the invitation was sent to */
			return pronb_forbidden( sprintf( __( 'This invitation was sent to %s. Sign in with that email, or ask for an invitation to your own email.', 'professional-notebook' ), $invite->email ) );
		}
	}
	$used = $wpdb->query( $wpdb->prepare( 'UPDATE %i SET accepted_at = %s, accepted_user_id = %d WHERE id = %d AND accepted_at IS NULL', pronb_invites_table(), gmdate( 'Y-m-d H:i:s' ), $user_id, $invite->id ) );
	if ( 1 !== (int) $used ) {
		return new WP_Error( 'invite_accepted', __( 'This invitation has already been used.', 'professional-notebook' ), array( 'status' => 410 ) );
	}
	// Someone who is already a member keeps the access they have.
	if ( ! pronb_get_stored_workspace_role( $ws->id, $user_id ) ) {
		$wpdb->insert(
			$wpdb->prefix . 'pronb_workspace_members',
			array(
				'workspace_id' => $ws->id,
				'user_id'      => $user_id,
				'app_role'     => in_array( $invite->app_role, pronb_invite_roles(), true ) ? $invite->app_role : 'viewer',
			)
		);
	}
	pronb_make_member( $user_id );
	return (int) $ws->id;
}

/**
 * Whether only the invited email may accept an invitation to this workspace: on for shared
 * workspaces (the business decides who sees them), off for people's own workspaces, where a
 * forwarded invitation is how families share. Filter: pronb_invite_email_must_match.
 */
function pronb_invite_email_must_match( $ws ) {
	return (bool) apply_filters( 'pronb_invite_email_must_match', 'shared' === $ws->kind, $ws );
}

/** An invitation as the app sees it (never the token or its hash). */
function pronb_format_invite( $invite, $workspace_name = null ) {
	if ( null === $workspace_name ) {
		$ws             = pronb_get_workspace_row( $invite->workspace_id );
		$workspace_name = $ws ? $ws->workspace_name : '';
	}
	$by = get_userdata( $invite->invited_by );
	return array(
		'id'             => (int) $invite->id,
		'workspace_id'   => (int) $invite->workspace_id,
		'workspace_name' => $workspace_name,
		'email'          => $invite->email,
		'role'           => $invite->app_role,
		'status'         => pronb_invite_status( $invite ),
		'sent'           => pronb_invite_was_sent( $invite->id ),
		'invited_by'     => $by ? $by->display_name : '',
		'created_at'     => mysql_to_rfc3339( $invite->created_at ),
		'expires_at'     => mysql_to_rfc3339( $invite->expires_at ),
	);
}

/**
 * Shared workspaces a user can invite clients to and see invitations for: all of them
 * for those who manage the notebook, otherwise the ones they own or manage.
 */
function pronb_user_can_manage_shared_workspace( $workspace_id ) {
	$ws = pronb_get_workspace_row( $workspace_id );
	if ( ! $ws || 'shared' !== $ws->kind || ! current_user_can( 'pronb_manage_workspaces' ) ) {
		return false;
	}
	return current_user_can( 'pronb_manage_notebook' ) || pronb_user_can_manage_workspace( $workspace_id );
}

/** Emails from a list or a block of text (one per line, or separated by commas). */
function pronb_parse_emails( $value ) {
	if ( is_string( $value ) ) {
		$value = preg_split( '/[\s,;]+/', $value );
	}
	$out = array();
	foreach ( (array) $value as $email ) {
		// "Jo Jones <jo@example.com>" pasted from an address book.
		$email = trim( is_scalar( $email ) ? (string) $email : '', "<>\"'() \t" );
		if ( is_email( $email ) ) {
			$out[ strtolower( $email ) ] = $email;
		}
	}
	return array_values( $out );
}

/** Things in a pasted list that were meant as an email ("@" in them) but are not valid ones. */
function pronb_parse_bad_emails( $value ) {
	if ( ! is_string( $value ) ) {
		$value = implode( "\n", array_map( 'strval', array_filter( (array) $value, 'is_scalar' ) ) );
	}
	$bad = array();
	foreach ( preg_split( '/[\s,;]+/', $value ) as $part ) {
		$part = trim( $part, "<>\"'()" );
		if ( false !== strpos( $part, '@' ) && ! is_email( $part ) ) {
			$bad[] = pronb_limit( sanitize_text_field( $part ), 100 );
		}
	}
	return array_values( array_unique( array_filter( $bad ) ) );
}

/* ---------- REST routes ---------- */

add_action( 'rest_api_init', 'pronb_register_invite_routes' );
function pronb_register_invite_routes() {
	register_rest_route(
		'professional-notebook/v1',
		'/portal/invite-existing',
		array(
			array(
				'methods'             => 'GET',
				'callback'            => function () {
					return rest_ensure_response( array( 'mode' => pronb_invite_existing_setting() ) );
				},
				'permission_callback' => 'pronb_can_manage_notebook',
			),
			array(
				'methods'             => 'POST',
				'callback'            => function ( $request ) {
					$mode = 'add' === $request->get_param( 'mode' ) ? 'add' : 'link';
					update_option( 'pronb_invite_existing', $mode, false );
					return rest_ensure_response( array( 'mode' => pronb_invite_existing_setting() ) );
				},
				'permission_callback' => 'pronb_can_manage_notebook',
			),
		)
	);
	$ns         = 'professional-notebook/v1';
	$can_shared = function () {
		return current_user_can( 'pronb_manage_workspaces' );
	};
	register_rest_route( $ns, '/me', array( 'methods' => 'GET', 'callback' => 'pronb_api_get_me', 'permission_callback' => 'is_user_logged_in' ) );
	register_rest_route(
		$ns,
		'/portal/invites',
		array(
			array( 'methods' => 'GET', 'callback' => 'pronb_api_portal_list_invites', 'permission_callback' => $can_shared ),
			array( 'methods' => 'POST', 'callback' => 'pronb_api_portal_create_invites', 'permission_callback' => $can_shared ),
		)
	);
	register_rest_route( $ns, '/portal/invites/(?P<id>\d+)', array( 'methods' => 'DELETE', 'callback' => 'pronb_api_portal_revoke_invite', 'permission_callback' => $can_shared ) );
	register_rest_route( $ns, '/portal/invites/(?P<id>\d+)/resend', array( 'methods' => 'POST', 'callback' => 'pronb_api_portal_resend_invite', 'permission_callback' => $can_shared ) );
	register_rest_route( $ns, '/workspaces/(?P<id>\d+)/invites', array( 'methods' => 'GET', 'callback' => 'pronb_api_workspace_invites', 'permission_callback' => 'is_user_logged_in' ) );
	register_rest_route( $ns, '/workspaces/(?P<id>\d+)/invites/(?P<invite_id>\d+)', array( 'methods' => 'DELETE', 'callback' => 'pronb_api_workspace_revoke_invite', 'permission_callback' => 'is_user_logged_in' ) );
	// Anyone with the link may look at it: the token is the permission. Rate-limited per address.
	register_rest_route( $ns, '/invites/(?P<token>[A-Fa-f0-9]{64})', array( 'methods' => 'GET', 'callback' => 'pronb_api_invite_preview', 'permission_callback' => '__return_true' ) );
	register_rest_route( $ns, '/invites/(?P<token>[A-Fa-f0-9]{64})/accept', array( 'methods' => 'POST', 'callback' => 'pronb_api_invite_accept', 'permission_callback' => 'is_user_logged_in' ) );
}

function pronb_api_portal_list_invites( $request ) {
	global $wpdb;
	$rows = $wpdb->get_results(
		$wpdb->prepare(
			'SELECT i.*, w.workspace_name FROM %i i INNER JOIN %i w ON w.id = i.workspace_id WHERE w.kind = %s ORDER BY i.created_at DESC',
			pronb_invites_table(),
			$wpdb->prefix . 'pronb_workspaces',
			'shared'
		)
	) ?: array();
	$out = array();
	foreach ( $rows as $row ) {
		if ( pronb_user_can_manage_shared_workspace( $row->workspace_id ) ) {
			$out[] = pronb_format_invite( $row, $row->workspace_name );
		}
	}
	return rest_ensure_response( $out );
}

function pronb_api_portal_create_invites( $request ) {
	$p      = $request->get_json_params();
	$emails = pronb_parse_emails( $p['emails'] ?? array() );
	$bad    = pronb_parse_bad_emails( $p['emails'] ?? array() );
	$ws_ids = array_values( array_unique( array_filter( array_map( 'absint', (array) ( $p['workspace_ids'] ?? array() ) ) ) ) );
	$role   = sanitize_key( $p['role'] ?? 'contributor' ); // Clients join shared workspaces as Contributors unless the owner picks Viewer.

	if ( ! $emails && ! $bad ) {
		return new WP_Error( 'invalid', __( 'Please enter at least one valid email address.', 'professional-notebook' ), array( 'status' => 400 ) );
	}
	if ( count( $emails ) > 50 ) { // The portal sends longer lists in parts.
		return new WP_Error( 'invalid', __( 'Invite at most 50 people at a time.', 'professional-notebook' ), array( 'status' => 400 ) );
	}
	if ( ! $ws_ids ) {
		return new WP_Error( 'invalid', __( 'Choose a shared workspace.', 'professional-notebook' ), array( 'status' => 400 ) );
	}
	// Clients join shared workspaces as Viewers or Contributors.
	if ( ! in_array( $role, array( 'viewer', 'contributor' ), true ) ) {
		return new WP_Error( 'invalid', __( 'Invalid role', 'professional-notebook' ), array( 'status' => 400 ) );
	}
	foreach ( $ws_ids as $ws ) {
		if ( ! pronb_user_can_manage_shared_workspace( $ws ) ) {
			return pronb_forbidden( __( 'You can only invite people to shared workspaces you manage.', 'professional-notebook' ) );
		}
	}
	$results = array();
	foreach ( $bad as $email ) {
		$results[] = array( 'email' => $email, 'status' => 'invalid', 'message' => __( 'Not a valid email address.', 'professional-notebook' ) );
	}
	// Each email that goes out counts towards the hourly limit; the ones past it are reported, not dropped.
	$limited = 0;
	$done    = 0;
	foreach ( $ws_ids as $ws ) {
		foreach ( $emails as $email ) {
			$user = get_user_by( 'email', $email );
			if ( $user && pronb_get_stored_workspace_role( $ws, $user->ID ) ) {
				$results[] = array( 'email' => $email, 'workspace_id' => $ws, 'status' => 'already_member' );
				continue;
			}
			if ( $limited || ! pronb_invite_rate_ok() ) {
				++$limited;
				$results[] = array( 'email' => $email, 'workspace_id' => $ws, 'status' => 'rate_limited', 'message' => __( 'Not sent: you have sent a lot of invitations. Please try again in an hour.', 'professional-notebook' ) );
				continue;
			}
			++$done;
			if ( $user && 'add' === pronb_invite_existing_setting() ) {
				pronb_add_existing_member( $ws, $user, $role );
				$results[] = array( 'email' => $email, 'workspace_id' => $ws, 'status' => 'added' );
				continue;
			}
			$id        = pronb_invite_by_email( $ws, $email, $role );
			if ( is_wp_error( $id ) ) {
				$results[] = array( 'email' => $email, 'workspace_id' => $ws, 'status' => 'error', 'message' => $id->get_error_message() );
				continue;
			}
			$row = array( 'email' => $email, 'workspace_id' => $ws, 'status' => 'invited', 'id' => $id, 'sent' => '' === pronb_unsent_invite_link() );
			if ( ! $row['sent'] ) {
				$row['link'] = pronb_unsent_invite_link();
			}
			$results[] = $row;
		}
	}
	if ( $limited && ! $done ) {
		return pronb_too_many( __( 'You have sent a lot of invitations. Please try again in an hour.', 'professional-notebook' ) );
	}
	return rest_ensure_response( array( 'results' => $results ) );
}

/** The invitation behind a portal route, if the current user may manage it. */
function pronb_portal_invite_or_error( $request ) {
	$invite = pronb_get_invite( absint( $request['id'] ) );
	if ( ! $invite || ! pronb_user_can_manage_shared_workspace( $invite->workspace_id ) ) {
		return new WP_Error( 'not_found', __( 'Invitation not found.', 'professional-notebook' ), array( 'status' => 404 ) );
	}
	return $invite;
}

function pronb_delete_open_invite( $invite ) {
	global $wpdb;
	if ( 'accepted' === pronb_invite_status( $invite ) ) {
		return new WP_Error( 'invite_accepted', __( 'This invitation has already been used.', 'professional-notebook' ), array( 'status' => 400 ) );
	}
	$wpdb->delete( pronb_invites_table(), array( 'id' => $invite->id ) );
	return rest_ensure_response( array( 'deleted' => true ) );
}

function pronb_api_portal_revoke_invite( $request ) {
	$invite = pronb_portal_invite_or_error( $request );
	return is_wp_error( $invite ) ? $invite : pronb_delete_open_invite( $invite );
}

function pronb_api_portal_resend_invite( $request ) {
	$invite = pronb_portal_invite_or_error( $request );
	if ( is_wp_error( $invite ) ) {
		return $invite;
	}
	if ( 'accepted' === pronb_invite_status( $invite ) ) {
		return new WP_Error( 'invite_accepted', __( 'This invitation has already been used.', 'professional-notebook' ), array( 'status' => 400 ) );
	}
	if ( ! pronb_invite_rate_ok() ) {
		return pronb_too_many();
	}
	// A new token and expiry: the old link stops working.
	$id = pronb_invite_by_email( (int) $invite->workspace_id, $invite->email, $invite->app_role );
	if ( is_wp_error( $id ) ) {
		return $id;
	}
	$out = pronb_format_invite( pronb_get_invite( $id ) );
	if ( pronb_unsent_invite_link() ) {
		$out['link'] = pronb_unsent_invite_link();
	}
	return rest_ensure_response( $out );
}

function pronb_api_workspace_invites( $request ) {
	global $wpdb;
	$ws = absint( $request['id'] );
	if ( ! pronb_user_can_manage_workspace( $ws ) ) {
		return pronb_forbidden();
	}
	$rows = $wpdb->get_results( $wpdb->prepare( 'SELECT * FROM %i WHERE workspace_id = %d AND accepted_at IS NULL ORDER BY created_at DESC', pronb_invites_table(), $ws ) ) ?: array();
	return rest_ensure_response( array_map( 'pronb_format_invite', $rows ) );
}

function pronb_api_workspace_revoke_invite( $request ) {
	$ws     = absint( $request['id'] );
	$invite = pronb_get_invite( absint( $request['invite_id'] ) );
	if ( ! pronb_user_can_manage_workspace( $ws ) ) {
		return pronb_forbidden();
	}
	if ( ! $invite || (int) $invite->workspace_id !== $ws ) {
		return new WP_Error( 'not_found', __( 'Invitation not found.', 'professional-notebook' ), array( 'status' => 404 ) );
	}
	return pronb_delete_open_invite( $invite );
}

/** What an invitation link shows before signing in: the app's and workspace's names, nothing else. */
function pronb_invite_public_info( $invite ) {
	$ws       = pronb_get_workspace_row( $invite->workspace_id );
	$business = get_option( 'pronb_business', array() );
	return array(
		'status'         => pronb_invite_status( $invite ),
		'app_name'       => pronb_app_name(),
		'app_icon'       => pronb_app_icon_id() ? pronb_app_icon( 192 )[0] : '',
		'business_name'  => is_array( $business ) && ! empty( $business['business_name'] ) ? (string) $business['business_name'] : '',
		'workspace_name' => $ws ? $ws->workspace_name : '',
	);
}

function pronb_api_invite_preview( $request ) {
	if ( ! pronb_rate_limit( 'invite-preview-' . pronb_client_ip(), 30, 10 * MINUTE_IN_SECONDS ) ) {
		return pronb_too_many();
	}
	$invite = pronb_find_invite_by_token( $request['token'] );
	if ( ! $invite ) {
		return new WP_Error( 'not_found', __( 'This invitation link is not valid.', 'professional-notebook' ), array( 'status' => 404 ) );
	}
	return rest_ensure_response( pronb_invite_public_info( $invite ) );
}

function pronb_api_invite_accept( $request ) {
	if ( ! pronb_rate_limit( 'invite-accept-' . get_current_user_id(), 20, HOUR_IN_SECONDS ) ) {
		return pronb_too_many();
	}
	$invite = pronb_find_invite_by_token( $request['token'] );
	if ( ! $invite ) {
		return new WP_Error( 'not_found', __( 'This invitation link is not valid.', 'professional-notebook' ), array( 'status' => 404 ) );
	}
	$ws = pronb_accept_invite( $invite, get_current_user_id() );
	if ( is_wp_error( $ws ) ) {
		return $ws;
	}
	return rest_ensure_response( array( 'workspace_id' => $ws ) );
}

/* ---------- Signing up from an invitation (signed-out visitors) ---------- */

/** The token in the current page's address, if any. */
function pronb_invite_token_from_request() {
	// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- The token itself is the credential; it is checked against its stored hash.
	return isset( $_GET['pronb_invite'] ) ? pronb_clean_invite_token( sanitize_text_field( wp_unslash( $_GET['pronb_invite'] ) ) ) : '';
}

/**
 * The invitation card shown on the app page to signed-out visitors who follow a link:
 * create an account (new email) or sign in (email already has an account).
 * Returns '' when the page has no invitation.
 */
function pronb_render_invite_card() {
	$token = pronb_invite_token_from_request();
	if ( '' === $token ) {
		return '';
	}
	$invite = pronb_find_invite_by_token( $token );
	$box    = 'max-width: 420px; margin: 40px auto; padding: 30px; background: #fff; border: 1px solid #e2e8f0; border-radius: 8px; box-shadow: 0 4px 6px -1px rgb(0 0 0 / 0.1); font-family: sans-serif; color: #334155;';
	$input  = 'width: 100%; padding: 10px; border: 1px solid #cbd5e1; border-radius: 4px; box-sizing: border-box; font-size: 16px;';
	$label  = 'display: block; font-size: 14px; color: #475569; margin-bottom: 5px; font-weight: bold;';
	$button = 'width: 100%; background-color: #0f172a; color: white; border: none; padding: 12px; border-radius: 4px; font-weight: bold; cursor: pointer; font-size: 16px;';
	$status = $invite ? pronb_invite_status( $invite ) : 'invalid';

	ob_start();
	echo '<div style="' . esc_attr( $box ) . '">';
	echo '<h2 style="text-align: center; color: #1e293b; margin-top: 0;">' . esc_html( pronb_app_name() ) . '</h2>';
	if ( 'pending' !== $status ) {
		$msg = array(
			'accepted' => __( 'This invitation has already been used. Sign in to open your notebook.', 'professional-notebook' ),
			'expired'  => __( 'This invitation has expired. Ask the person who invited you for a new one.', 'professional-notebook' ),
			'invalid'  => __( 'This invitation link is not valid.', 'professional-notebook' ),
		);
		echo '<p>' . esc_html( $msg[ $status ] ) . '</p>';
		echo '<p><a href="' . esc_url( remove_query_arg( 'pronb_invite' ) ) . '">' . esc_html__( 'Go to sign in', 'professional-notebook' ) . '</a></p></div>';
		return ob_get_clean();
	}

	$info = pronb_invite_public_info( $invite );
	/* translators: %s: workspace name */
	echo '<p style="text-align: center;">' . sprintf( esc_html__( 'You are invited to %s.', 'professional-notebook' ), '<strong>' . esc_html( $info['workspace_name'] ) . '</strong>' ) . '</p>';

	// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- Only picks which message to show.
	$error = isset( $_GET['pronb_invite_error'] ) ? sanitize_key( wp_unslash( $_GET['pronb_invite_error'] ) ) : '';
	$errors = array(
		'name'     => __( 'Please enter your name.', 'professional-notebook' ),
		'password' => __( 'Please choose a password of at least 8 characters.', 'professional-notebook' ),
		'limit'    => __( 'Too many attempts. Please try again later.', 'professional-notebook' ),
		'failed'   => __( 'Your account could not be created. Please try again.', 'professional-notebook' ),
	);
	if ( isset( $errors[ $error ] ) ) {
		echo '<p role="alert" style="padding: 10px; background: #fef2f2; border: 1px solid #fecaca; color: #991b1b; border-radius: 4px;">' . esc_html( $errors[ $error ] ) . '</p>';
	}

	$here = pronb_invite_url( $token );
	if ( email_exists( $invite->email ) ) {
		echo '<p>' . esc_html__( 'You already have an account. Sign in to accept.', 'professional-notebook' ) . '</p>';
		echo '<form action="' . esc_url( site_url( 'wp-login.php', 'login_post' ) ) . '" method="post">';
		echo '<p><label for="user_login" style="' . esc_attr( $label ) . '">' . esc_html__( 'Email or Username', 'professional-notebook' ) . '</label><input type="text" name="log" id="user_login" value="' . esc_attr( $invite->email ) . '" style="' . esc_attr( $input ) . '" required></p>';
		echo '<p><label for="user_pass" style="' . esc_attr( $label ) . '">' . esc_html__( 'Password', 'professional-notebook' ) . '</label><input type="password" name="pwd" id="user_pass" style="' . esc_attr( $input ) . '" required></p>';
		/** Fields other plugins add to the sign-in form (CAPTCHA, login limits, two-factor). */
		do_action( 'login_form' );
		echo '<input type="hidden" name="redirect_to" value="' . esc_url( $here ) . '">';
		echo '<p><input type="submit" value="' . esc_attr__( 'Sign in and accept', 'professional-notebook' ) . '" style="' . esc_attr( $button ) . '"></p>';
		echo '<p style="text-align: center;"><a href="' . esc_url( pronb_lost_password_url() ) . '" style="font-size: 14px;">' . esc_html__( 'Forgot Password?', 'professional-notebook' ) . '</a></p>';
		echo '</form></div>';
		return ob_get_clean();
	}

	echo '<form action="' . esc_url( admin_url( 'admin-post.php' ) ) . '" method="post">';
	echo '<input type="hidden" name="action" value="pronb_invite_signup">';
	echo '<input type="hidden" name="pronb_invite" value="' . esc_attr( $token ) . '">';
	wp_nonce_field( 'pronb_invite_signup', 'pronb_invite_nonce' );
	echo '<p><label style="' . esc_attr( $label ) . '">' . esc_html__( 'Email', 'professional-notebook' ) . '</label><input type="email" value="' . esc_attr( $invite->email ) . '" style="' . esc_attr( $input ) . ' background: #f8fafc;" readonly></p>';
	echo '<p><label for="pronb-invite-name" style="' . esc_attr( $label ) . '">' . esc_html__( 'Your name', 'professional-notebook' ) . '</label><input type="text" name="name" id="pronb-invite-name" autocomplete="name" maxlength="100" style="' . esc_attr( $input ) . '" required></p>';
	echo '<p><label for="pronb-invite-pass" style="' . esc_attr( $label ) . '">' . esc_html__( 'Choose a password', 'professional-notebook' ) . '</label><input type="password" name="password" id="pronb-invite-pass" autocomplete="new-password" minlength="8" style="' . esc_attr( $input ) . '" required></p>';
	/** Extra sign-up fields (the marketing consent box, includes/consent.php). */
	do_action( 'pronb_invite_signup_fields' );
	echo '<p><input type="submit" value="' . esc_attr__( 'Create account and join', 'professional-notebook' ) . '" style="' . esc_attr( $button ) . '"></p>';
	echo '</form>';
	echo '<p style="text-align: center; font-size: 14px;"><a href="' . esc_url( wp_login_url( $here ) ) . '">' . esc_html__( 'I already have an account', 'professional-notebook' ) . '</a></p>';
	echo '</div>';
	return ob_get_clean();
}

/** Creates the invited person's account, signs them in and accepts the invitation. */
add_action( 'admin_post_nopriv_pronb_invite_signup', 'pronb_handle_invite_signup' );
add_action( 'admin_post_pronb_invite_signup', 'pronb_handle_invite_signup' );
function pronb_handle_invite_signup() {
	$token = isset( $_POST['pronb_invite'] ) ? pronb_clean_invite_token( sanitize_text_field( wp_unslash( $_POST['pronb_invite'] ) ) ) : '';
	$back  = function ( $code ) use ( $token ) {
		wp_safe_redirect( add_query_arg( 'pronb_invite_error', $code, pronb_invite_url( $token ) ) );
		exit;
	};
	if ( is_user_logged_in() ) {
		// Already signed in: the app shows the Accept card.
		wp_safe_redirect( pronb_invite_url( $token ) );
		exit;
	}
	if ( ! isset( $_POST['pronb_invite_nonce'] ) || ! wp_verify_nonce( sanitize_text_field( wp_unslash( $_POST['pronb_invite_nonce'] ) ), 'pronb_invite_signup' ) ) {
		$back( 'failed' );
	}
	if ( ! pronb_rate_limit( 'invite-signup-' . pronb_client_ip(), 10, HOUR_IN_SECONDS ) ) {
		$back( 'limit' );
	}
	$invite = pronb_find_invite_by_token( $token );
	if ( ! $invite || 'pending' !== pronb_invite_status( $invite ) ) {
		wp_safe_redirect( pronb_invite_url( $token ) );
		exit;
	}
	if ( email_exists( $invite->email ) ) {
		// The card offers sign-in for this email instead.
		wp_safe_redirect( pronb_invite_url( $token ) );
		exit;
	}
	$name = isset( $_POST['name'] ) ? sanitize_text_field( wp_unslash( $_POST['name'] ) ) : '';
	// Passwords are used as typed (WordPress hashes them); don't sanitize them.
	$pass = isset( $_POST['password'] ) ? (string) wp_unslash( $_POST['password'] ) : ''; // phpcs:ignore WordPress.Security.ValidatedSanitizedInput.InputNotSanitized
	if ( '' === $name ) {
		$back( 'name' );
	}
	if ( strlen( $pass ) < 8 ) {
		$back( 'password' );
	}

	$base  = sanitize_user( strtok( $invite->email, '@' ), true ) ?: 'member';
	$login = $base;
	for ( $i = 2; username_exists( $login ); $i++ ) {
		$login = $base . $i;
	}
	$user_id = wp_insert_user(
		array(
			'user_login'   => $login,
			'user_email'   => $invite->email,
			'user_pass'    => $pass,
			'display_name' => $name,
			'first_name'   => $name,
			'role'         => 'pronb_member',
		)
	);
	if ( is_wp_error( $user_id ) ) {
		$back( 'failed' );
	}
	/** The account exists: save extra sign-up fields (marketing consent). The form's nonce was checked above. */
	do_action( 'pronb_invite_signup_created', $user_id );
	$ws = pronb_accept_invite( $invite, $user_id );
	pronb_send_welcome_email( $user_id );
	wp_set_current_user( $user_id );
	wp_set_auth_cookie( $user_id, true );
	$to = remove_query_arg( array( 'pronb_invite', 'pronb_invite_error' ), pronb_app_url() );
	if ( ! is_wp_error( $ws ) ) {
		$to .= '#/w/' . $ws;
	}
	wp_safe_redirect( $to );
	exit;
}

/**
 * Pages opened from an invitation link carry the token in their address: don't let
 * page caches keep them, and don't send the address to other sites as a referrer.
 */
add_action( 'template_redirect', 'pronb_invite_page_headers' );
function pronb_invite_page_headers() {
	if ( '' === pronb_invite_token_from_request() ) {
		return;
	}
	nocache_headers();
	header( 'Referrer-Policy: no-referrer' );
}

/** The owner's welcome email for someone who just created their account (only when the owner wrote one). */
function pronb_send_welcome_email( $user_id ) {
	if ( ! function_exists( 'pronb_get_email_settings' ) ) {
		return;
	}
	$body = trim( pronb_get_email_settings()['welcome_body'] );
	$user = get_userdata( $user_id );
	if ( '' === $body || ! $user ) {
		return;
	}
	$vars = array( 'name' => $user->display_name, 'workspace' => '', 'inviter' => '', 'app' => pronb_app_name(), 'business' => pronb_get_business()['business_name'] );
	$html = '<html><body style="font-family: sans-serif; color: #334155;"><h2>' . esc_html( pronb_app_name() ) . '</h2><p>' . nl2br( esc_html( pronb_fill_placeholders( $body, $vars ) ) ) . '</p>'
		. '<p><a href="' . esc_url( pronb_app_url() ) . '">' . esc_html__( 'Open your notebook', 'professional-notebook' ) . '</a></p></body></html>';
	/* translators: %s: app name */
	pronb_send_mail( $user->user_email, sprintf( __( 'Welcome to %s', 'professional-notebook' ), pronb_app_name() ), $html );
}
