<?php
/**
 * Developer handoff (roadmap 1.0.0-b): the administrator names the notebook owner in
 * WordPress admin, and the owner gets a "Set up your notebook" email. The link opens the
 * app page with a setup token (?pronb_setup=<token>), where they choose a password and
 * land in the app. The token is stored hashed in user meta, works once and expires
 * after 7 days. One notebook owner per site.
 *
 * Professional Notebook only.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

define( 'PRONB_SETUP_LINK_DAYS', 7 );

/**
 * Makes a user the notebook owner (creating the account if the email is new).
 * The previous owner loses the Notebook Owner role (and becomes a member if left with
 * none). The new owner becomes Workspace owner of every shared workspace.
 *
 * @return WP_User|WP_Error
 */
function pronb_set_notebook_owner( $name, $email, $keep_previous = false ) {
	global $wpdb;
	$email = sanitize_email( $email );
	$name  = sanitize_text_field( $name );
	if ( ! is_email( $email ) ) {
		return new WP_Error( 'invalid_email', __( 'Please enter a valid email address.', 'professional-notebook' ) );
	}
	if ( '' === $name ) {
		return new WP_Error( 'invalid_name', __( 'Please enter the owner\'s name.', 'professional-notebook' ) );
	}

	$user = get_user_by( 'email', $email );
	if ( ! $user ) {
		$base  = sanitize_user( strtok( $email, '@' ), true ) ?: 'owner';
		$login = $base;
		for ( $i = 2; username_exists( $login ); $i++ ) {
			$login = $base . $i;
		}
		$id = wp_insert_user(
			array(
				'user_login'   => $login,
				'user_email'   => $email,
				'user_pass'    => wp_generate_password( 32, true, true ),
				'display_name' => $name,
				'first_name'   => $name,
				'role'         => 'pronb_owner',
			)
		);
		if ( is_wp_error( $id ) ) {
			return $id;
		}
		$user = get_userdata( $id );
	} else {
		// The setup link can set this account's password, so only accounts the current
		// administrator could edit anyway, and never another administrator or a network
		// super admin (on multisite a site administrator can't edit those).
		$self = get_current_user_id() === $user->ID;
		if ( ! $self && ( ! current_user_can( 'edit_user', $user->ID ) || is_super_admin( $user->ID ) || user_can( $user, 'manage_options' ) ) ) {
			return new WP_Error( 'not_allowed', __( 'That email belongs to an administrator account. Use a different email for the notebook owner.', 'professional-notebook' ) );
		}
		$user->add_role( 'pronb_owner' );
		$user->remove_role( 'pronb_member' );
		if ( $user->display_name !== $name && ! user_can( $user, 'manage_options' ) ) {
			wp_update_user( array( 'ID' => $user->ID, 'display_name' => $name ) );
		}
	}

	$previous = pronb_notebook_owner_id();
	if ( $previous && $previous !== $user->ID ) {
		$old = get_userdata( $previous );
		if ( $old ) {
			// Staff first, so the role change doesn't take them out of the shared workspaces.
			if ( $keep_previous ) {
				$old->add_role( 'pronb_staff' );
			}
			$old->remove_role( 'pronb_owner' );
			if ( empty( $old->roles ) ) {
				$old->set_role( 'pronb_member' );
			}
		}
		delete_user_meta( $previous, 'pronb_setup_token' );
	}
	update_option( 'pronb_owner_user_id', $user->ID, false );

	// The owner's own workspaces become shared; the owner owns every shared workspace.
	pronb_mark_owner_workspaces_shared( $user->ID );
	$members = $wpdb->prefix . 'pronb_workspace_members';
	$shared  = $wpdb->get_col( "SELECT id FROM {$wpdb->prefix}pronb_workspaces WHERE kind = 'shared'" );
	foreach ( $shared as $ws ) {
		// The previous owner leaves every shared workspace, or stays on as a Manager.
		if ( $previous && $previous !== $user->ID ) {
			if ( $keep_previous ) {
				$wpdb->update( $members, array( 'app_role' => 'organizer' ), array( 'workspace_id' => $ws, 'user_id' => $previous, 'app_role' => 'owner' ) );
			} else {
				$wpdb->delete( $members, array( 'workspace_id' => $ws, 'user_id' => $previous ) );
			}
		}
		$role = pronb_get_stored_workspace_role( $ws, $user->ID );
		if ( ! $role ) {
			$wpdb->insert( $members, array( 'workspace_id' => $ws, 'user_id' => $user->ID, 'app_role' => 'owner' ) );
		} elseif ( 'owner' !== $role ) {
			$wpdb->update( $members, array( 'app_role' => 'owner' ), array( 'workspace_id' => $ws, 'user_id' => $user->ID ) );
		}
	}
	return $user;
}

/** A new setup link for the owner (any older link stops working). */
function pronb_new_setup_link( $user_id ) {
	$token = bin2hex( random_bytes( 32 ) );
	update_user_meta(
		$user_id,
		'pronb_setup_token',
		array(
			'hash'    => hash( 'sha256', $token ),
			'expires' => time() + PRONB_SETUP_LINK_DAYS * DAY_IN_SECONDS,
			'created' => time(),
		)
	);
	return add_query_arg( 'pronb_setup', $token, pronb_app_url() );
}

/** The notebook owner whose setup link this is, or null (wrong, used or expired token). */
function pronb_user_for_setup_token( $token ) {
	$token = pronb_clean_invite_token( $token );
	$owner = pronb_notebook_owner_id();
	if ( '' === $token || ! $owner ) {
		return null;
	}
	$meta = get_user_meta( $owner, 'pronb_setup_token', true );
	if ( ! is_array( $meta ) || empty( $meta['hash'] ) || (int) $meta['expires'] < time() ) {
		return null;
	}
	return hash_equals( $meta['hash'], hash( 'sha256', $token ) ) ? get_userdata( $owner ) : null;
}

/** State of the owner's setup link for the admin box: none, sent (with date), expired, done. */
function pronb_setup_link_state( $user_id ) {
	$meta = get_user_meta( $user_id, 'pronb_setup_token', true );
	if ( get_user_meta( $user_id, 'pronb_setup_done', true ) ) {
		return array( 'state' => 'done' );
	}
	if ( ! is_array( $meta ) || empty( $meta['hash'] ) ) {
		return array( 'state' => 'none' );
	}
	return array(
		'state'   => (int) $meta['expires'] < time() ? 'expired' : 'sent',
		'created' => (int) $meta['created'],
		'expires' => (int) $meta['expires'],
	);
}

function pronb_send_owner_setup_email( $user, $link ) {
	$app   = pronb_app_name();
	$admin = wp_get_current_user();
	/* translators: 1: name of the person who set up the site, 2: site name */
	$lead = sprintf( esc_html__( '%1$s has set up a private client notebook for you on %2$s. Choose a password to open it, then add your business name, logo and contact card, and invite your first clients.', 'professional-notebook' ), esc_html( $admin->display_name ), esc_html( wp_specialchars_decode( get_bloginfo( 'name' ), ENT_QUOTES ) ) );
	$message = '<html><body style="font-family: sans-serif; color: #334155;">'
		. '<h2>' . esc_html__( 'Set up your notebook', 'professional-notebook' ) . '</h2>'
		/* translators: %s: person's name */
		. '<p>' . sprintf( esc_html__( 'Hi %s,', 'professional-notebook' ), esc_html( $user->display_name ) ) . '</p>'
		. '<p>' . $lead . '</p>'
		. '<p><br><a href="' . esc_url( $link ) . '" style="background:#0f172a; color:#fff; padding:10px 20px; text-decoration:none; border-radius:6px; display:inline-block;">' . esc_html__( 'Set up your notebook', 'professional-notebook' ) . '</a><br><br></p>'
		/* translators: %d: number of days */
		. '<p style="font-size:13px; color:#64748b;">' . sprintf( esc_html__( 'This link works once and expires in %d days.', 'professional-notebook' ), PRONB_SETUP_LINK_DAYS ) . '</p>'
		. '</body></html>';
	add_filter( 'wp_mail_content_type', 'pronb_set_html_mail_content_type' );
	/* translators: %s: app name */
	$sent = wp_mail( $user->user_email, sprintf( __( 'Set up your notebook: %s', 'professional-notebook' ), $app ), $message );
	remove_filter( 'wp_mail_content_type', 'pronb_set_html_mail_content_type' );
	return $sent;
}

/* ---------- WordPress admin: the Notebook owner box ---------- */

/** Shown at the top of the settings page. */
function pronb_render_owner_box() {
	$owner = pronb_notebook_owner_id() ? get_userdata( pronb_notebook_owner_id() ) : null;
	// phpcs:disable WordPress.Security.NonceVerification.Recommended -- Only picks which notice to show after a redirect.
	$notice = isset( $_GET['pronb_owner'] ) ? sanitize_key( wp_unslash( $_GET['pronb_owner'] ) ) : '';
	$error  = isset( $_GET['pronb_owner_error'] ) ? sanitize_text_field( wp_unslash( $_GET['pronb_owner_error'] ) ) : '';
	// phpcs:enable
	$copied = get_transient( 'pronb_setup_link_' . get_current_user_id() );
	if ( $copied ) {
		delete_transient( 'pronb_setup_link_' . get_current_user_id() );
	}
	?>
	<div class="card" style="max-width: 760px; margin: 20px 0;">
		<h2 class="title"><?php esc_html_e( 'Notebook owner', 'professional-notebook' ); ?></h2>
		<p><?php esc_html_e( 'The business or professional who runs this notebook. They set up branding, their contact card and shared workspaces in the app, and never need WordPress admin. One owner per site.', 'professional-notebook' ); ?></p>
		<?php if ( 'saved' === $notice ) : ?>
			<div class="notice notice-success inline"><p><?php esc_html_e( 'Owner saved and setup link sent.', 'professional-notebook' ); ?></p></div>
		<?php elseif ( 'resent' === $notice ) : ?>
			<div class="notice notice-success inline"><p><?php esc_html_e( 'A new setup link was sent. Earlier links no longer work.', 'professional-notebook' ); ?></p></div>
		<?php elseif ( '' !== $error ) : ?>
			<div class="notice notice-error inline"><p><?php echo esc_html( $error ); ?></p></div>
		<?php endif; ?>
		<?php if ( $copied ) : ?>
			<div class="notice notice-info inline"><p><?php esc_html_e( 'New setup link (earlier links no longer work). Copy it now; it is not shown again:', 'professional-notebook' ); ?></p>
				<p><input type="text" readonly class="large-text code" id="pronb-setup-link" value="<?php echo esc_attr( $copied ); ?>" onfocus="this.select()"></p></div>
		<?php endif; ?>

		<?php if ( $owner ) : ?>
			<?php $state = pronb_setup_link_state( $owner->ID ); ?>
			<p><strong><?php echo esc_html( $owner->display_name ); ?></strong> &lt;<?php echo esc_html( $owner->user_email ); ?>&gt;<br>
			<?php
			if ( 'done' === $state['state'] ) {
				esc_html_e( 'Setup link used: the owner has set a password.', 'professional-notebook' );
			} elseif ( 'sent' === $state['state'] ) {
				/* translators: 1: date sent, 2: expiry date */
				echo esc_html( sprintf( __( 'Setup link sent %1$s, not used yet. It expires %2$s.', 'professional-notebook' ), wp_date( get_option( 'date_format' ), $state['created'] ), wp_date( get_option( 'date_format' ), $state['expires'] ) ) );
			} elseif ( 'expired' === $state['state'] ) {
				esc_html_e( 'The setup link has expired. Send a new one.', 'professional-notebook' );
			}
			?>
			</p>
			<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="display: flex; gap: 8px; flex-wrap: wrap;">
				<input type="hidden" name="action" value="pronb_owner_link">
				<?php wp_nonce_field( 'pronb_owner_link', 'pronb_owner_nonce' ); ?>
				<button class="button" name="do" value="resend"><?php esc_html_e( 'Resend link', 'professional-notebook' ); ?></button>
				<button class="button" name="do" value="copy"><?php esc_html_e( 'Copy link', 'professional-notebook' ); ?></button>
			</form>
			<h3 style="margin-top: 20px;"><?php esc_html_e( 'Change the owner', 'professional-notebook' ); ?></h3>
		<?php endif; ?>

		<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
			<input type="hidden" name="action" value="pronb_save_owner">
			<?php wp_nonce_field( 'pronb_save_owner', 'pronb_owner_nonce' ); ?>
			<table class="form-table" role="presentation">
				<tr><th scope="row"><label for="pronb-owner-name"><?php esc_html_e( 'Name', 'professional-notebook' ); ?></label></th>
					<td><input type="text" id="pronb-owner-name" name="owner_name" class="regular-text" required></td></tr>
				<tr><th scope="row"><label for="pronb-owner-email"><?php esc_html_e( 'Email', 'professional-notebook' ); ?></label></th>
					<td><input type="email" id="pronb-owner-email" name="owner_email" class="regular-text" required>
					<p class="description"><?php esc_html_e( 'An existing account with this email keeps its other roles. Otherwise a new account is created. Saving emails a "Set up your notebook" link that works once and expires in 7 days.', 'professional-notebook' ); ?></p></td></tr>
				<?php if ( $owner ) : ?>
				<tr><th scope="row"><?php esc_html_e( 'Previous owner', 'professional-notebook' ); ?></th>
					<td><label><input type="checkbox" name="keep_previous" value="1"> <?php esc_html_e( 'Keep the previous owner as staff (Manager of the shared workspaces)', 'professional-notebook' ); ?></label>
					<p class="description"><?php esc_html_e( 'Left unticked, the previous owner loses access to every shared workspace. Their own workspaces stay theirs.', 'professional-notebook' ); ?></p></td></tr>
				<?php endif; ?>
			</table>
			<?php submit_button( $owner ? __( 'Make this person the owner and send the link', 'professional-notebook' ) : __( 'Save owner and send setup link', 'professional-notebook' ), 'primary', 'submit', false ); ?>
		</form>
	</div>
	<?php
}

function pronb_owner_box_redirect( $args ) {
	wp_safe_redirect( add_query_arg( $args, admin_url( 'admin.php?page=professional-notebook' ) ) );
	exit;
}

add_action( 'admin_post_pronb_save_owner', 'pronb_handle_save_owner' );
function pronb_handle_save_owner() {
	if ( ! current_user_can( 'manage_options' ) ) {
		wp_die( esc_html__( 'You do not have permission to do this.', 'professional-notebook' ), 403 );
	}
	check_admin_referer( 'pronb_save_owner', 'pronb_owner_nonce' );
	$name  = isset( $_POST['owner_name'] ) ? sanitize_text_field( wp_unslash( $_POST['owner_name'] ) ) : '';
	$email = isset( $_POST['owner_email'] ) ? sanitize_email( wp_unslash( $_POST['owner_email'] ) ) : '';
	$keep  = ! empty( $_POST['keep_previous'] );
	$user  = pronb_set_notebook_owner( $name, $email, $keep );
	if ( is_wp_error( $user ) ) {
		pronb_owner_box_redirect( array( 'pronb_owner_error' => rawurlencode( $user->get_error_message() ) ) );
	}
	pronb_send_owner_setup_email( $user, pronb_new_setup_link( $user->ID ) );
	pronb_owner_box_redirect( array( 'pronb_owner' => 'saved' ) );
}

add_action( 'admin_post_pronb_owner_link', 'pronb_handle_owner_link' );
function pronb_handle_owner_link() {
	if ( ! current_user_can( 'manage_options' ) ) {
		wp_die( esc_html__( 'You do not have permission to do this.', 'professional-notebook' ), 403 );
	}
	check_admin_referer( 'pronb_owner_link', 'pronb_owner_nonce' );
	$owner = pronb_notebook_owner_id() ? get_userdata( pronb_notebook_owner_id() ) : null;
	if ( ! $owner ) {
		pronb_owner_box_redirect( array( 'pronb_owner_error' => rawurlencode( __( 'Set a notebook owner first.', 'professional-notebook' ) ) ) );
	}
	if ( get_current_user_id() !== $owner->ID && ( ! current_user_can( 'edit_user', $owner->ID ) || is_super_admin( $owner->ID ) || user_can( $owner, 'manage_options' ) ) ) {
		pronb_owner_box_redirect( array( 'pronb_owner_error' => rawurlencode( __( 'The owner is an administrator account: they sign in as usual, no setup link is needed.', 'professional-notebook' ) ) ) );
	}
	$link = pronb_new_setup_link( $owner->ID );
	if ( isset( $_POST['do'] ) && 'copy' === $_POST['do'] ) {
		// Shown once on the next page load, to this administrator only.
		set_transient( 'pronb_setup_link_' . get_current_user_id(), $link, 5 * MINUTE_IN_SECONDS );
		pronb_owner_box_redirect( array() );
	}
	pronb_send_owner_setup_email( $owner, $link );
	pronb_owner_box_redirect( array( 'pronb_owner' => 'resent' ) );
}

/* ---------- The setup link on the app page ---------- */

function pronb_setup_token_from_request() {
	// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- The token itself is the credential; it is checked against its stored hash.
	return isset( $_GET['pronb_setup'] ) ? pronb_clean_invite_token( sanitize_text_field( wp_unslash( $_GET['pronb_setup'] ) ) ) : '';
}

add_action( 'template_redirect', 'pronb_setup_page_headers' );
function pronb_setup_page_headers() {
	if ( '' === pronb_setup_token_from_request() ) {
		return;
	}
	nocache_headers();
	header( 'Referrer-Policy: no-referrer' );
}

/** "Choose a password" card on the app page for the owner's setup link ('' when there is no link). */
function pronb_render_setup_card() {
	$token = pronb_setup_token_from_request();
	if ( '' === $token ) {
		return '';
	}
	$user   = pronb_user_for_setup_token( $token );
	$box    = 'max-width: 420px; margin: 40px auto; padding: 30px; background: #fff; border: 1px solid #e2e8f0; border-radius: 8px; box-shadow: 0 4px 6px -1px rgb(0 0 0 / 0.1); font-family: sans-serif; color: #334155;';
	$input  = 'width: 100%; padding: 10px; border: 1px solid #cbd5e1; border-radius: 4px; box-sizing: border-box; font-size: 16px;';
	$label  = 'display: block; font-size: 14px; color: #475569; margin-bottom: 5px; font-weight: bold;';
	$button = 'width: 100%; background-color: #0f172a; color: white; border: none; padding: 12px; border-radius: 4px; font-weight: bold; cursor: pointer; font-size: 16px;';
	ob_start();
	echo '<div style="' . esc_attr( $box ) . '">';
	echo '<h2 style="text-align: center; color: #1e293b; margin-top: 0;">' . esc_html__( 'Set up your notebook', 'professional-notebook' ) . '</h2>';
	if ( ! $user ) {
		echo '<p>' . esc_html__( 'This setup link has expired or was already used. Ask the person who set up your site for a new one, or sign in.', 'professional-notebook' ) . '</p>';
		echo '<p><a href="' . esc_url( remove_query_arg( 'pronb_setup' ) ) . '">' . esc_html__( 'Go to sign in', 'professional-notebook' ) . '</a></p></div>';
		return ob_get_clean();
	}
	// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- Only picks which message to show.
	$error = isset( $_GET['pronb_setup_error'] ) ? sanitize_key( wp_unslash( $_GET['pronb_setup_error'] ) ) : '';
	if ( 'password' === $error ) {
		echo '<p role="alert" style="padding: 10px; background: #fef2f2; border: 1px solid #fecaca; color: #991b1b; border-radius: 4px;">' . esc_html__( 'Please choose a password of at least 8 characters.', 'professional-notebook' ) . '</p>';
	}
	/* translators: %s: person's name */
	echo '<p style="text-align: center;">' . sprintf( esc_html__( 'Welcome, %s. Choose a password to open your notebook.', 'professional-notebook' ), esc_html( $user->display_name ) ) . '</p>';
	echo '<form action="' . esc_url( admin_url( 'admin-post.php' ) ) . '" method="post">';
	echo '<input type="hidden" name="action" value="pronb_owner_setup">';
	echo '<input type="hidden" name="pronb_setup" value="' . esc_attr( $token ) . '">';
	wp_nonce_field( 'pronb_owner_setup', 'pronb_setup_nonce' );
	echo '<p><label style="' . esc_attr( $label ) . '">' . esc_html__( 'Email', 'professional-notebook' ) . '</label><input type="email" value="' . esc_attr( $user->user_email ) . '" style="' . esc_attr( $input ) . ' background: #f8fafc;" readonly></p>';
	echo '<p><label for="pronb-setup-pass" style="' . esc_attr( $label ) . '">' . esc_html__( 'Choose a password', 'professional-notebook' ) . '</label><input type="password" name="password" id="pronb-setup-pass" autocomplete="new-password" minlength="8" style="' . esc_attr( $input ) . '" required></p>';
	echo '<p><input type="submit" value="' . esc_attr__( 'Save password and continue', 'professional-notebook' ) . '" style="' . esc_attr( $button ) . '"></p>';
	echo '</form></div>';
	return ob_get_clean();
}

add_action( 'admin_post_nopriv_pronb_owner_setup', 'pronb_handle_owner_setup' );
add_action( 'admin_post_pronb_owner_setup', 'pronb_handle_owner_setup' );
function pronb_handle_owner_setup() {
	$token = isset( $_POST['pronb_setup'] ) ? pronb_clean_invite_token( sanitize_text_field( wp_unslash( $_POST['pronb_setup'] ) ) ) : '';
	$back  = add_query_arg( 'pronb_setup', $token, pronb_app_url() );
	if ( ! isset( $_POST['pronb_setup_nonce'] ) || ! wp_verify_nonce( sanitize_text_field( wp_unslash( $_POST['pronb_setup_nonce'] ) ), 'pronb_owner_setup' ) ) {
		wp_safe_redirect( $back );
		exit;
	}
	if ( ! pronb_rate_limit( 'owner-setup-' . pronb_client_ip(), 10, HOUR_IN_SECONDS ) ) {
		wp_safe_redirect( $back );
		exit;
	}
	$user = pronb_user_for_setup_token( $token );
	if ( ! $user ) {
		wp_safe_redirect( $back );
		exit;
	}
	// Passwords are used as typed (WordPress hashes them); don't sanitize them.
	$pass = isset( $_POST['password'] ) ? (string) wp_unslash( $_POST['password'] ) : ''; // phpcs:ignore WordPress.Security.ValidatedSanitizedInput.InputNotSanitized
	if ( strlen( $pass ) < 8 ) {
		wp_safe_redirect( add_query_arg( 'pronb_setup_error', 'password', $back ) );
		exit;
	}
	// One use: the token goes before anything else happens.
	delete_user_meta( $user->ID, 'pronb_setup_token' );
	wp_set_password( $pass, $user->ID );
	update_user_meta( $user->ID, 'pronb_setup_done', time() );
	wp_set_current_user( $user->ID );
	wp_set_auth_cookie( $user->ID, true );
	wp_safe_redirect( remove_query_arg( array( 'pronb_setup', 'pronb_setup_error' ), pronb_app_url() ) );
	exit;
}
