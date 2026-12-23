<?php
/**
 * Client privacy self-service (1.1.0, gap 5 of the December review, issue #50).
 *
 * - Account sheet "Download my data": GET /me/export answers a zip (data.json plus the photos
 *   and files the person uploaded to their own workspaces), or data.json alone where PHP has
 *   no ZipArchive. The JSON holds their profile, memberships, every Professional Notebook
 *   personal data exporter's answer, the notes of the workspaces they own and the comments
 *   they wrote. 5 downloads an hour.
 * - "Delete my account": POST /me/delete emails a confirmation link (?pronb_delete=<token> on
 *   the app page; sha256 in user meta pronb_delete_token, 24 hours, single use). The card on
 *   the app page explains what happens and deletes on a button press. Their own workspaces
 *   with other members go to the next member (includes/access.php), the others are deleted;
 *   memberships, invitations, consent and activity go through this plugin's erasers; their
 *   comments stay without their name. The notebook owner, staff and administrators can't
 *   delete themselves here (GET /me/privacy says why).
 * - Notes and files they made in workspaces that live on are handed to the workspace's owner
 *   when any account is deleted, so WordPress doesn't delete them with the account.
 * - Suggested privacy policy text (Settings > Privacy > Policy Guide).
 *
 * Professional Notebook only.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

define( 'PRONB_DELETE_LINK_HOURS', 24 );

add_action( 'rest_api_init', 'pronb_register_privacy_routes' );
function pronb_register_privacy_routes() {
	$ns = 'professional-notebook/v1';
	register_rest_route( $ns, '/me/privacy', array( 'methods' => 'GET', 'callback' => 'pronb_api_my_privacy', 'permission_callback' => 'is_user_logged_in' ) );
	register_rest_route( $ns, '/me/export', array( 'methods' => 'GET', 'callback' => 'pronb_api_my_export', 'permission_callback' => 'is_user_logged_in' ) );
	register_rest_route( $ns, '/me/delete', array( 'methods' => 'POST', 'callback' => 'pronb_api_my_delete_request', 'permission_callback' => 'is_user_logged_in' ) );
}

/** '' when the person may delete their own account here, else why not. */
function pronb_self_delete_refusal( $user_id ) {
	if ( pronb_is_notebook_owner( $user_id ) ) {
		return __( 'You run this notebook, so your account can\'t be deleted here. Ask the person who looks after the website.', 'professional-notebook' );
	}
	if ( user_can( $user_id, 'manage_options' ) || is_super_admin( $user_id ) || user_can( $user_id, 'pronb_manage_workspaces' ) ) {
		return __( 'Accounts of the business\'s team are deleted by the notebook owner or the website administrator.', 'professional-notebook' );
	}
	return (string) apply_filters( 'pronb_self_delete_refusal', '', $user_id );
}

/** What deleting would do: the person's own workspaces, with or without other members. */
function pronb_my_workspaces_summary( $user_id ) {
	global $wpdb;
	// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- the plugin's own tables.
	$rows = $wpdb->get_results( $wpdb->prepare( "SELECT w.id, w.workspace_name, (SELECT COUNT(*) FROM {$wpdb->prefix}pronb_workspace_members o WHERE o.workspace_id = w.id AND o.user_id <> %d) AS others FROM {$wpdb->prefix}pronb_workspaces w INNER JOIN {$wpdb->prefix}pronb_workspace_members m ON m.workspace_id = w.id WHERE m.user_id = %d AND m.app_role = 'owner' AND w.kind = 'personal'", $user_id, $user_id ) ) ?: array();
	$out = array( 'deleted' => array(), 'handed_over' => array() );
	foreach ( $rows as $r ) {
		$out[ (int) $r->others ? 'handed_over' : 'deleted' ][] = $r->workspace_name;
	}
	return $out;
}

function pronb_api_my_privacy() {
	$uid = get_current_user_id();
	return rest_ensure_response(
		array(
			'can_delete'  => '' === pronb_self_delete_refusal( $uid ),
			'refusal'     => pronb_self_delete_refusal( $uid ),
			'workspaces'  => pronb_my_workspaces_summary( $uid ),
			'link_hours'  => PRONB_DELETE_LINK_HOURS,
			'zip'         => class_exists( 'ZipArchive' ),
		)
	);
}

/* ---------- Download my data ---------- */

/** Everything this plugin keeps about the person, as one array. */
function pronb_my_data( $user ) {
	global $wpdb;
	$data = array(
		'about'      => sprintf( 'Professional Notebook data of %s, made %s UTC.', $user->user_email, gmdate( 'Y-m-d H:i' ) ),
		'profile'    => array(
			'name'       => $user->display_name,
			'email'      => $user->user_email,
			'username'   => $user->user_login,
			'registered' => $user->user_registered,
		),
		'memberships' => array(),
		'details'     => array(),
		'workspaces'  => array(),
		'comments'    => array(),
	);
	// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- the plugin's own tables.
	$rows = $wpdb->get_results( $wpdb->prepare( "SELECT w.id, w.workspace_name, w.kind, m.app_role FROM {$wpdb->prefix}pronb_workspace_members m INNER JOIN {$wpdb->prefix}pronb_workspaces w ON w.id = m.workspace_id WHERE m.user_id = %d ORDER BY w.workspace_name", $user->ID ) ) ?: array();
	foreach ( $rows as $r ) {
		$data['memberships'][] = array( 'workspace' => $r->workspace_name, 'kind' => $r->kind, 'role' => $r->app_role );
	}
	// Every Professional Notebook exporter (profile, memberships, news consent, activity...).
	foreach ( apply_filters( 'wp_privacy_personal_data_exporters', array() ) as $key => $exporter ) {
		if ( 0 !== strpos( (string) $key, 'professional-notebook' ) || ! is_callable( $exporter['callback'] ) ) {
			continue;
		}
		for ( $page = 1; $page <= 50; $page++ ) {
			$res = call_user_func( $exporter['callback'], $user->user_email, $page );
			foreach ( (array) ( $res['data'] ?? array() ) as $item ) {
				$fields = array();
				foreach ( (array) ( $item['data'] ?? array() ) as $f ) {
					$fields[ (string) $f['name'] ] = is_scalar( $f['value'] ) ? (string) $f['value'] : wp_json_encode( $f['value'] );
				}
				$data['details'][ (string) ( $item['group_label'] ?? $key ) ][] = $fields;
			}
			if ( ! empty( $res['done'] ) ) {
				break;
			}
		}
	}
	// The notes of the workspaces they own.
	foreach ( $rows as $r ) {
		if ( 'owner' !== $r->app_role || 'personal' !== $r->kind ) {
			continue;
		}
		$posts = get_posts( array( 'post_type' => 'pronb_note_page', 'post_status' => 'publish', 'meta_key' => '_pronb_workspace_id', 'meta_value' => (int) $r->id, 'posts_per_page' => -1, 'orderby' => 'ID', 'order' => 'ASC' ) ); // phpcs:ignore WordPress.DB.SlowDBQuery
		$notes = array();
		foreach ( $posts as $p ) {
			$content = json_decode( $p->post_content, true );
			$notes[] = array( 'id' => $p->ID, 'folder' => (int) $p->post_parent, 'title' => $p->post_title, 'modified' => $p->post_modified_gmt, 'content' => is_array( $content ) ? $content : $p->post_content );
		}
		$data['workspaces'][] = array( 'name' => $r->workspace_name, 'notes' => $notes );
	}
	$comments = get_comments( array( 'user_id' => $user->ID, 'type' => PRONB_COMMENT_TYPE, 'pronb_comments' => true, 'status' => 'all' ) );
	foreach ( $comments as $c ) {
		$data['comments'][] = array( 'note' => get_the_title( (int) $c->comment_post_ID ), 'date' => $c->comment_date_gmt, 'text' => $c->comment_content );
	}
	return $data;
}

/** Photos and files the person uploaded to their own workspaces, and documents they sent anywhere: [ zip name => path ]. */
function pronb_my_files( $user ) {
	global $wpdb;
	// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- the plugin's own tables.
	$own   = array_map( 'intval', $wpdb->get_col( $wpdb->prepare( "SELECT m.workspace_id FROM {$wpdb->prefix}pronb_workspace_members m INNER JOIN {$wpdb->prefix}pronb_workspaces w ON w.id = m.workspace_id WHERE m.user_id = %d AND m.app_role = 'owner' AND w.kind = 'personal'", $user->ID ) ) );
	$files = array();
	$up    = wp_upload_dir( null, false );
	$total = 0;
	$sent  = pronb_documents_sent_by( $user->ID );
	$ids   = wp_list_pluck( $sent, 'ID' );
	$posts = array_merge( $sent, get_posts( array( 'post_type' => 'pronb_media', 'post_status' => 'any', 'author' => $user->ID, 'posts_per_page' => -1, 'exclude' => $ids ) ) );
	foreach ( $posts as $p ) {
		$rel = (string) get_post_meta( $p->ID, '_pronb_file', true );
		if ( ( ! in_array( $p->ID, $ids, true ) && ! in_array( (int) get_post_meta( $p->ID, '_pronb_workspace_id', true ), $own, true ) ) || '' === $rel || false !== strpos( $rel, '..' ) ) {
			continue;
		}
		$path = trailingslashit( $up['basedir'] ) . $rel;
		if ( ! is_file( $path ) ) {
			continue;
		}
		$total += filesize( $path );
		if ( $total > (int) apply_filters( 'pronb_my_export_max_bytes', 500 * MB_IN_BYTES ) ) {
			break;
		}
		$name                                             = sanitize_file_name( $p->post_title ? $p->post_title : basename( $path ) );
		$files[ 'files/' . $p->ID . '-' . $name ] = $path;
	}
	return $files;
}

function pronb_api_my_export() {
	$user = wp_get_current_user();
	if ( ! pronb_rate_limit( 'my-export-' . $user->ID, 5, HOUR_IN_SECONDS ) ) {
		return pronb_too_many( __( 'You have downloaded your data a few times already. Please try again in an hour.', 'professional-notebook' ) );
	}
	$json = wp_json_encode( pronb_my_data( $user ), JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE );
	$day  = gmdate( 'Y-m-d' );
	if ( ! class_exists( 'ZipArchive' ) ) {
		$response = new WP_REST_Response( $json );
		$response->header( 'Content-Type', 'application/json; charset=utf-8' );
		$response->header( 'Content-Disposition', 'attachment; filename="my-notebook-data-' . $day . '.json"' );
		return $response;
	}
	require_once ABSPATH . 'wp-admin/includes/file.php';
	$tmp = wp_tempnam( 'pronb-export' );
	$zip = new ZipArchive();
	if ( true !== $zip->open( $tmp, ZipArchive::OVERWRITE ) ) {
		return new WP_Error( 'export_failed', __( 'Could not make the download. Please try again.', 'professional-notebook' ), array( 'status' => 500 ) );
	}
	$zip->addFromString( 'data.json', $json );
	foreach ( pronb_my_files( $user ) as $name => $path ) {
		$zip->addFile( $path, $name );
	}
	$zip->close();
	$bytes = (string) file_get_contents( $tmp ); // phpcs:ignore WordPress.WP.AlternativeFunctions.file_get_contents_file_get_contents -- a local temporary file.
	wp_delete_file( $tmp );
	$response = new WP_REST_Response( $bytes );
	$response->header( 'Content-Type', 'application/zip' );
	$response->header( 'Content-Disposition', 'attachment; filename="my-notebook-data-' . $day . '.zip"' );
	return $response;
}

add_filter( 'rest_pre_serve_request', 'pronb_serve_my_export', 10, 4 );
function pronb_serve_my_export( $served, $result, $request, $server ) {
	if ( $served || '/professional-notebook/v1/me/export' !== $request->get_route() || 200 !== $result->get_status() || ! is_string( $result->get_data() ) ) {
		return $served;
	}
	foreach ( $result->get_headers() as $name => $value ) {
		$server->send_header( $name, $value );
	}
	pronb_rest_download_nocache( $server );
	$server->send_header( 'Cache-Control', 'no-store' );
	echo $result->get_data(); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- a file download (zip or JSON), not HTML.
	return true;
}

/* ---------- Delete my account ---------- */

function pronb_api_my_delete_request() {
	$user    = wp_get_current_user();
	$refusal = pronb_self_delete_refusal( $user->ID );
	if ( '' !== $refusal ) {
		return pronb_forbidden( $refusal );
	}
	if ( ! pronb_rate_limit( 'my-delete-' . $user->ID, 3, HOUR_IN_SECONDS ) ) {
		return pronb_too_many( __( 'We already sent you a few links. Please check your email, or try again in an hour.', 'professional-notebook' ) );
	}
	$token = bin2hex( random_bytes( 32 ) );
	update_user_meta( $user->ID, 'pronb_delete_token', array( 'hash' => hash( 'sha256', $token ), 'expires' => time() + PRONB_DELETE_LINK_HOURS * HOUR_IN_SECONDS ) );
	$link = add_query_arg( 'pronb_delete', $token, pronb_app_url() );
	$app  = pronb_app_name();
	$html = '<html><body style="font-family: sans-serif; color: #334155;">'
		. '<h2>' . esc_html__( 'Delete your account', 'professional-notebook' ) . '</h2>'
		/* translators: %s: person's name */
		. '<p>' . sprintf( esc_html__( 'Hi %s,', 'professional-notebook' ), esc_html( $user->display_name ) ) . '</p>'
		/* translators: %s: app name */
		. '<p>' . sprintf( esc_html__( 'You asked to delete your %s account. Open this link to see what will be deleted and confirm. Nothing happens until you press the button there.', 'professional-notebook' ), esc_html( $app ) ) . '</p>'
		. '<p><br><a href="' . esc_url( $link ) . '" style="background:#b91c1c; color:#fff; padding:10px 20px; text-decoration:none; border-radius:6px; display:inline-block;">' . esc_html__( 'Review and delete my account', 'professional-notebook' ) . '</a><br><br></p>'
		/* translators: %d: number of hours */
		. '<p style="font-size:13px; color:#64748b;">' . sprintf( esc_html__( 'This link works once and expires in %d hours. If you didn\'t ask for this, ignore this email: your account stays as it is.', 'professional-notebook' ), PRONB_DELETE_LINK_HOURS ) . '</p>'
		. '</body></html>';
	/* translators: %s: app name */
	$sent = pronb_send_mail( $user->user_email, sprintf( __( 'Confirm deleting your %s account', 'professional-notebook' ), $app ), $html );
	if ( ! $sent ) {
		delete_user_meta( $user->ID, 'pronb_delete_token' );
		return new WP_Error( 'mail_failed', __( 'The email could not be sent. Please try again later, or ask the notebook owner.', 'professional-notebook' ), array( 'status' => 500 ) );
	}
	return rest_ensure_response( array( 'sent' => true, 'email' => $user->user_email ) );
}

function pronb_delete_token_from_request() {
	// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- The token itself is the credential; it is checked against its stored hash.
	return isset( $_GET['pronb_delete'] ) ? pronb_clean_invite_token( sanitize_text_field( wp_unslash( $_GET['pronb_delete'] ) ) ) : '';
}

/** The account a delete link belongs to, or null (unknown, used or expired). */
function pronb_user_for_delete_token( $token ) {
	if ( '' === $token ) {
		return null;
	}
	$users = get_users(
		array(
			'meta_key'   => 'pronb_delete_token', // phpcs:ignore WordPress.DB.SlowDBQuery
			'meta_compare' => 'EXISTS',
			'number'     => 50,
		)
	);
	$hash = hash( 'sha256', $token );
	foreach ( $users as $u ) {
		$t = get_user_meta( $u->ID, 'pronb_delete_token', true );
		if ( is_array( $t ) && isset( $t['hash'], $t['expires'] ) && hash_equals( (string) $t['hash'], $hash ) ) {
			return (int) $t['expires'] >= time() ? $u : null;
		}
	}
	return null;
}

add_action( 'template_redirect', 'pronb_delete_page_headers' );
function pronb_delete_page_headers() {
	if ( '' === pronb_delete_token_from_request() ) {
		return;
	}
	nocache_headers();
	header( 'Referrer-Policy: no-referrer' );
}

/** Card on the app page for a delete link, or after a deletion ('' otherwise). */
function pronb_render_delete_card() {
	$token = pronb_delete_token_from_request();
	// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- Only picks which message to show.
	$done = isset( $_GET['pronb_deleted'] ) && ! is_user_logged_in();
	if ( '' === $token && ! $done ) {
		return '';
	}
	$box    = 'max-width: 460px; margin: 40px auto; padding: 30px; background: #fff; border: 1px solid #e2e8f0; border-radius: 8px; box-shadow: 0 4px 6px -1px rgb(0 0 0 / 0.1); font-family: sans-serif; color: #334155;';
	$button = 'width: 100%; background-color: #b91c1c; color: white; border: none; padding: 12px; border-radius: 4px; font-weight: bold; cursor: pointer; font-size: 16px;';
	ob_start();
	echo '<div class="pn-delete-card" style="' . esc_attr( $box ) . '">';
	if ( $done ) {
		echo '<h2 style="margin-top: 0;">' . esc_html__( 'Your account was deleted', 'professional-notebook' ) . '</h2>';
		echo '<p>' . esc_html__( 'Your account and your notebook data are gone. Thank you for using the notebook.', 'professional-notebook' ) . '</p></div>';
		return ob_get_clean();
	}
	echo '<h2 style="margin-top: 0;">' . esc_html__( 'Delete your account', 'professional-notebook' ) . '</h2>';
	$user = pronb_user_for_delete_token( $token );
	if ( ! $user || '' !== pronb_self_delete_refusal( $user->ID ) ) {
		echo '<p>' . esc_html__( 'This link has expired or was already used. Ask for a new one from Account in the notebook.', 'professional-notebook' ) . '</p>';
		echo '<p><a href="' . esc_url( remove_query_arg( 'pronb_delete' ) ) . '">' . esc_html__( 'Go to the notebook', 'professional-notebook' ) . '</a></p></div>';
		return ob_get_clean();
	}
	$sum = pronb_my_workspaces_summary( $user->ID );
	/* translators: %s: email address */
	echo '<p>' . sprintf( esc_html__( 'This deletes the account %s for good. It can\'t be undone.', 'professional-notebook' ), '<strong>' . esc_html( $user->user_email ) . '</strong>' ) . '</p><ul>';
	if ( $sum['deleted'] ) {
		/* translators: %s: list of workspace names */
		echo '<li>' . sprintf( esc_html__( 'Your workspaces deleted with their notes and files: %s', 'professional-notebook' ), esc_html( implode( ', ', $sum['deleted'] ) ) ) . '</li>';
	}
	if ( $sum['handed_over'] ) {
		/* translators: %s: list of workspace names */
		echo '<li>' . sprintf( esc_html__( 'Your workspaces that others use go to the next member: %s', 'professional-notebook' ), esc_html( implode( ', ', $sum['handed_over'] ) ) ) . '</li>';
	}
	echo '<li>' . esc_html__( 'You leave every workspace you were invited to. Notes you added and documents you sent there stay; your comments and documents stay without your name.', 'professional-notebook' ) . '</li>';
	echo '<li>' . esc_html__( 'Your news-by-email choice and your activity in the notebook are deleted.', 'professional-notebook' ) . '</li></ul>';
	echo '<p>' . esc_html__( 'Want a copy first? Use Download my data under Account in the notebook.', 'professional-notebook' ) . '</p>';
	echo '<form action="' . esc_url( admin_url( 'admin-post.php' ) ) . '" method="post">';
	echo '<input type="hidden" name="action" value="pronb_delete_account">';
	echo '<input type="hidden" name="pronb_delete" value="' . esc_attr( $token ) . '">';
	wp_nonce_field( 'pronb_delete_account', 'pronb_delete_nonce' );
	echo '<p><input type="submit" value="' . esc_attr__( 'Delete my account', 'professional-notebook' ) . '" style="' . esc_attr( $button ) . '"></p>';
	echo '</form>';
	echo '<p style="text-align: center;"><a href="' . esc_url( remove_query_arg( 'pronb_delete' ) ) . '">' . esc_html__( 'Keep my account', 'professional-notebook' ) . '</a></p></div>';
	return ob_get_clean();
}

add_action( 'admin_post_nopriv_pronb_delete_account', 'pronb_handle_delete_account' );
add_action( 'admin_post_pronb_delete_account', 'pronb_handle_delete_account' );
function pronb_handle_delete_account() {
	$token = isset( $_POST['pronb_delete'] ) ? pronb_clean_invite_token( sanitize_text_field( wp_unslash( $_POST['pronb_delete'] ) ) ) : '';
	$back  = add_query_arg( 'pronb_delete', $token, pronb_app_url() );
	if ( ! isset( $_POST['pronb_delete_nonce'] ) || ! wp_verify_nonce( sanitize_text_field( wp_unslash( $_POST['pronb_delete_nonce'] ) ), 'pronb_delete_account' ) || ! pronb_rate_limit( 'delete-account-' . pronb_client_ip(), 10, HOUR_IN_SECONDS ) ) {
		wp_safe_redirect( $back );
		exit;
	}
	$user = pronb_user_for_delete_token( $token );
	if ( ! $user || '' !== pronb_self_delete_refusal( $user->ID ) ) {
		wp_safe_redirect( $back );
		exit;
	}
	delete_user_meta( $user->ID, 'pronb_delete_token' );
	pronb_delete_own_account( $user );
	wp_safe_redirect( add_query_arg( 'pronb_deleted', '1', pronb_app_url() ) );
	exit;
}

/** Erases the person's notebook data with this plugin's erasers, then deletes the account. */
function pronb_delete_own_account( $user ) {
	foreach ( apply_filters( 'wp_privacy_personal_data_erasers', array() ) as $key => $eraser ) {
		// Memberships go with the account (includes/access.php), which also hands over or
		// deletes the person's own workspaces: erasing them first would leave those ownerless.
		// Documents they sent stay with the business, without their name.
		if ( 0 === strpos( (string) $key, 'professional-notebook' ) && ! in_array( $key, array( 'professional-notebook-memberships', 'professional-notebook-documents' ), true ) && is_callable( $eraser['callback'] ) ) {
			call_user_func( $eraser['callback'], $user->user_email, 1 );
		}
	}
	if ( get_current_user_id() === $user->ID ) {
		wp_logout();
	}
	require_once ABSPATH . 'wp-admin/includes/user.php';
	/** Fires just before a person deletes their own account from the notebook. */
	do_action( 'pronb_before_self_delete', $user->ID );
	return wp_delete_user( $user->ID );
}

/**
 * When any account is deleted: notes and files it made in workspaces that live on go to the
 * workspace's owner (or the notebook owner), so WordPress doesn't delete them with the account;
 * its comments stay without its name. Runs after includes/access.php has rehomed or deleted
 * the person's own workspaces (priority 20).
 */
add_action( 'delete_user', 'pronb_keep_work_of_deleted_user', 20 );
add_action( 'wpmu_delete_user', 'pronb_keep_work_of_deleted_user', 20 );
function pronb_keep_work_of_deleted_user( $user_id ) {
	global $wpdb;
	$posts = get_posts( array( 'post_type' => array( 'pronb_note_page', 'pronb_media' ), 'post_status' => array( 'any', 'trash' ), 'author' => $user_id, 'posts_per_page' => -1, 'fields' => 'ids' ) );
	foreach ( $posts as $id ) {
		$ws  = (int) get_post_meta( $id, '_pronb_workspace_id', true );
		$row = $ws ? pronb_get_workspace_row( $ws ) : null;
		if ( ! $row ) {
			continue;
		}
		// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- the plugin's own table.
		$owner = (int) $wpdb->get_var( $wpdb->prepare( "SELECT user_id FROM {$wpdb->prefix}pronb_workspace_members WHERE workspace_id = %d AND app_role = 'owner' AND user_id <> %d ORDER BY id LIMIT 1", $ws, $user_id ) );
		if ( ! $owner && 'shared' === $row->kind ) {
			$owner = (int) pronb_notebook_owner_id();
		}
		if ( $owner && $owner !== (int) $user_id ) {
			// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- one column of the plugin's own posts; wp_update_post would make a revision and run kses on note JSON.
			$wpdb->update( $wpdb->posts, array( 'post_author' => $owner ), array( 'ID' => $id ) );
			clean_post_cache( $id );
		}
	}
	$comments = get_comments( array( 'user_id' => $user_id, 'type' => PRONB_COMMENT_TYPE, 'pronb_comments' => true, 'status' => 'all', 'fields' => 'ids' ) );
	foreach ( $comments as $cid ) {
		wp_update_comment(
			array(
				'comment_ID'           => $cid,
				'user_id'              => 0,
				'comment_author'       => __( 'Former member', 'professional-notebook' ),
				'comment_author_email' => '',
				'comment_author_IP'    => '',
			)
		);
	}
}

/* ---------- Privacy policy text ---------- */

add_action( 'admin_init', 'pronb_privacy_policy_content' );
function pronb_privacy_policy_content() {
	if ( ! function_exists( 'wp_add_privacy_policy_content' ) ) {
		return;
	}
	$p = function ( $text ) {
		return '<p>' . esc_html( $text ) . '</p>';
	};
	$html = '<h2>' . esc_html__( 'Client notebook', 'professional-notebook' ) . '</h2>'
		. $p( __( 'When you use our client notebook, we store your name, email address and password (as a hash) in your account on this website, and the workspaces you belong to with your role in each.', 'professional-notebook' ) )
		. $p( __( 'We store what you write and upload in the notebook: notes, checklists, comments, photos and files. Photos and files are kept in a private folder and shown only to the members of their workspace. Documents you send when asked for them are shown only to you and to the people who run that workspace. Earlier versions of notes are kept for a while so changes can be undone, and deleted items stay in a trash for 30 days.', 'professional-notebook' ) )
		. $p( __( 'In the workspaces we share with you, we keep an activity log of who opened, changed, deleted or invited what, and when you last opened the notebook. We use it to support you and to keep the notebook safe. Entries are deleted after the period set by the notebook owner (12 months unless changed).', 'professional-notebook' ) )
		. $p( __( 'If you choose to get news by email, we keep that choice with the date and the wording you agreed to. You can change it at any time under Account in the notebook.', 'professional-notebook' ) )
		. $p( __( 'Invitation, comment, reminder and summary emails are sent through this website\'s email service. The notebook sends nothing to other companies: it uses no analytics or tracking, and update checks by the website contact our license server without any of your data.', 'professional-notebook' ) )
		. $p( __( 'You can download your data or delete your account at any time under Account in the notebook. You can also ask us for a copy or for deletion through this website\'s privacy tools.', 'professional-notebook' ) );
	wp_add_privacy_policy_content( 'Professional Notebook', wp_kses_post( $html ) );
}
