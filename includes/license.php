<?php
/**
 * License for updates.
 *
 * Shipped only in the zips published as GitHub and GitLab releases, next to
 * the GitHub updater; the WordPress.org build (bin/build-zip.sh --wporg) leaves
 * this file out. The plugin works the same with or without a license: only
 * updates need one.
 *
 * A license belongs to one email address and works on one site at a time. The
 * plugin sends the email, the key and the site address to the license server
 * on cielocloud.org when an administrator activates or deactivates it, and when
 * WordPress checks for updates (about twice a day). Moving to a new domain:
 * deactivate on the old site, then activate on the new one.
 *
 * The server is the Cielo License Server plugin on cielocloud.org (GitLab
 * lab/cielo-license-server): POST JSON to /wp-json/cielo-licenses/v1/activate,
 * /deactivate, /verify and /update with license_key, email, domain, plugin and
 * version. Every answer has a `status`.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

if ( ! defined( 'PRONB_LICENSE_SERVER' ) ) {
	define( 'PRONB_LICENSE_SERVER', 'https://cielocloud.org/wp-json/cielo-licenses/v1/' );
}
/** This plugin's product slug on the license server. */
define( 'PRONB_LICENSE_PRODUCT', 'professional-notebook' );
/** Where people get a key: the License key section of the plugin's site, which links on to cielocloud.org. */
if ( ! defined( 'PRONB_LICENSE_GET_URL' ) ) {
	define( 'PRONB_LICENSE_GET_URL', 'https://professional-notebook.cielocloud.org/#license' );
}
define( 'PRONB_ISSUES_URL', 'https://github.com/qrussell/professional-notebook/issues' );

/** How long a license check is trusted before WordPress asks the server again. */
define( 'PRONB_LICENSE_CHECK_TTL', 12 * HOUR_IN_SECONDS );

/**
 * The saved license: email, key, status, expires ('' / 'lifetime' / 'Y-m-d H:i:s'),
 * site (the address it was activated for), checked (time of the last answer),
 * message (the server's last explanation, if any), notice (an announced end of
 * support and updates from cielocloud.org, given at least a year ahead).
 */
function pronb_license_get() {
	$saved = get_option( 'pronb_license', array() );
	return wp_parse_args(
		is_array( $saved ) ? $saved : array(),
		array(
			'email'   => '',
			'key'     => '',
			'status'  => '',
			'expires' => '',
			'site'    => '',
			'checked' => 0,
			'message' => '',
			'notice'  => '',
		)
	);
}

function pronb_license_save( $license ) {
	update_option( 'pronb_license', $license, false );
}

/**
 * This site's domain as the license server sees it: the home URL's host, lower
 * case, without "www." (and with the port, if any). A copy of the site on
 * another domain, such as a staging copy, is a different site and is not
 * licensed until activated there.
 */
function pronb_license_site() {
	$home = wp_parse_url( home_url() );
	$host = strtolower( isset( $home['host'] ) ? $home['host'] : '' );
	if ( 0 === strpos( $host, 'www.' ) ) {
		$host = substr( $host, 4 );
	}
	if ( ! empty( $home['port'] ) ) {
		$host .= ':' . (int) $home['port'];
	}
	return $host;
}

/**
 * Asks the license server ($action: activate, deactivate, verify or update).
 * Returns the decoded answer (array with `status`) or WP_Error.
 *
 * Sends only: the license key, the license email, this site's domain, the
 * product slug and the installed version.
 */
function pronb_license_request( $action, $license ) {
	$header   = get_file_data( PRONB_PLUGIN_FILE, array( 'Version' => 'Version' ) );
	$response = wp_remote_post(
		trailingslashit( PRONB_LICENSE_SERVER ) . $action,
		array(
			'timeout' => 15,
			'headers' => array(
				'Content-Type' => 'application/json',
				'Accept'       => 'application/json',
			),
			'body'    => wp_json_encode(
				array(
					'license_key' => $license['key'],
					'email'       => $license['email'],
					'domain'      => pronb_license_site(),
					'plugin'      => PRONB_LICENSE_PRODUCT,
					'version'     => $header['Version'],
				)
			),
		)
	);
	if ( is_wp_error( $response ) ) {
		return $response;
	}
	$code = (int) wp_remote_retrieve_response_code( $response );
	$data = json_decode( (string) wp_remote_retrieve_body( $response ), true );
	if ( 200 !== $code || ! is_array( $data ) || empty( $data['status'] ) ) {
		return new WP_Error( 'pronb_license_server', __( 'The license server did not answer. Please try again later.', 'professional-notebook' ) );
	}
	return $data;
}

/** Turns a server status into words for the License box. */
function pronb_license_status_text( $status, $data = array() ) {
	switch ( $status ) {
		case 'valid':
			return __( 'Active on this site.', 'professional-notebook' );
		case 'expired':
			return __( 'This license has expired. The plugin keeps working, but updates need a new license.', 'professional-notebook' );
		case 'invalid':
		case 'wrong_plugin':
			return __( 'This key was not found. Check the key in your license email.', 'professional-notebook' );
		case 'email_mismatch':
			return __( 'This key belongs to a different email address. Use the email the key was sent to.', 'professional-notebook' );
		case 'revoked':
			return __( 'This license has been turned off. Please contact Cielo Cloud.', 'professional-notebook' );
		case 'domain_limit':
			$site = isset( $data['domain'] ) ? sanitize_text_field( (string) $data['domain'] ) : '';
			return $site
				/* translators: %s: the site the license is active on, such as example.com */
				? sprintf( __( 'This license is already active on %s. Deactivate it there first, or free it under My licenses on cielocloud.org if that site is gone.', 'professional-notebook' ), $site )
				: __( 'This license is already active on another site. Deactivate it there first, or free it under My licenses on cielocloud.org if that site is gone.', 'professional-notebook' );
		case 'site_inactive':
		case 'inactive':
			return __( 'Not active on this site. Click Activate.', 'professional-notebook' );
		default:
			return __( 'No license yet. The plugin works without one; a license brings updates.', 'professional-notebook' );
	}
}

/** True while expires is "lifetime", empty, or not yet past (a date alone counts through that day, UTC). */
function pronb_license_not_expired( $expires ) {
	if ( '' === (string) $expires || 'lifetime' === $expires ) {
		return true;
	}
	$time = strtotime( (string) $expires . ' UTC' );
	if ( false !== $time && preg_match( '/^\d{4}-\d{2}-\d{2}$/', (string) $expires ) ) {
		$time += DAY_IN_SECONDS; // A date alone means "through that day".
	}
	return false === $time || $time > time();
}

/**
 * Whether this site holds an active license, from the saved answer. No request.
 * A copied database on another domain does not count as licensed.
 */
function pronb_license_is_active() {
	$license = pronb_license_get();
	return '' !== $license['key']
		&& 'valid' === $license['status']
		&& pronb_license_site() === $license['site']
		&& pronb_license_not_expired( $license['expires'] );
}

/**
 * Asks the server whether the license is still good, at most every 12 hours
 * unless $force. Keeps the last answer when the server can't be reached.
 *
 * @return bool Whether the license is active afterwards.
 */
function pronb_license_refresh( $force = false ) {
	$license = pronb_license_get();
	if ( '' === $license['key'] ) {
		return false;
	}
	if ( pronb_license_site() !== $license['site'] ) {
		// Moved or copied to another address: needs activating here. Nothing is
		// sent, and the saved answer is kept for the address it belongs to.
		return false;
	}
	if ( ! $force && time() - (int) $license['checked'] < PRONB_LICENSE_CHECK_TTL ) {
		return pronb_license_is_active();
	}
	$data = pronb_license_request( 'verify', $license );
	if ( is_wp_error( $data ) ) {
		$GLOBALS['pronb_license_check_failed'] = true;
		return pronb_license_is_active();
	}
	$license['status']  = sanitize_key( (string) $data['status'] );
	$license['expires'] = isset( $data['expires'] ) ? sanitize_text_field( (string) $data['expires'] ) : $license['expires'];
	$license['checked'] = time();
	$license['message'] = '';
	$license['notice']  = isset( $data['notice'] ) ? sanitize_text_field( (string) $data['notice'] ) : '';
	pronb_license_save( $license );
	return pronb_license_is_active();
}

/**
 * Activates a license on this site.
 *
 * @return true|WP_Error
 */
function pronb_license_activate( $email, $key ) {
	$email = sanitize_email( $email );
	$key   = preg_replace( '/[^A-Za-z0-9\-]/', '', (string) $key );
	if ( ! is_email( $email ) ) {
		return new WP_Error( 'pronb_license_email', __( 'Enter the email address your license was sent to.', 'professional-notebook' ) );
	}
	if ( '' === $key || strlen( $key ) > 64 ) {
		return new WP_Error( 'pronb_license_key', __( 'Enter the license key from your license email.', 'professional-notebook' ) );
	}
	$old = pronb_license_get();
	if ( '' !== $old['key'] && ( $old['key'] !== $key || strtolower( $old['email'] ) !== strtolower( $email ) ) && 'valid' === $old['status'] && pronb_license_site() === $old['site'] ) {
		// Switching to a different license: free the old one first.
		pronb_license_request( 'deactivate', $old );
	}
	$license = array(
		'email'   => $email,
		'key'     => $key,
		'status'  => '',
		'expires' => '',
		'site'    => pronb_license_site(),
		'checked' => 0,
		'message' => '',
	);
	$data = pronb_license_request( 'activate', $license );
	if ( is_wp_error( $data ) ) {
		return $data;
	}
	$status = sanitize_key( (string) $data['status'] );
	if ( 'valid' !== $status ) {
		$license['status']  = $status;
		$license['message'] = pronb_license_status_text( $status, $data );
		pronb_license_save( $license );
		return new WP_Error( 'pronb_license_' . $status, $license['message'] );
	}
	$license['status']  = 'valid';
	$license['expires'] = isset( $data['expires'] ) ? sanitize_text_field( (string) $data['expires'] ) : '';
	$license['notice']  = isset( $data['notice'] ) ? sanitize_text_field( (string) $data['notice'] ) : '';
	$license['checked'] = time();
	pronb_license_save( $license );
	pronb_license_clear_update_cache();
	return true;
}

/**
 * Frees the license from this site so it can be activated on another one.
 * Forgets the key here even when the server can't be reached; the owner can
 * then free it from the link in their license email.
 *
 * @return true|WP_Error
 */
function pronb_license_deactivate() {
	$license = pronb_license_get();
	if ( '' === $license['key'] ) {
		return true;
	}
	$data = null;
	if ( pronb_license_site() === $license['site'] ) {
		$data = pronb_license_request( 'deactivate', $license );
	}
	delete_option( 'pronb_license' );
	pronb_license_clear_update_cache();
	if ( is_wp_error( $data ) ) {
		return new WP_Error( 'pronb_license_server', __( 'The key was removed from this site, but the license server could not be reached to free it. Free it under My licenses on cielocloud.org before activating on another site.', 'professional-notebook' ) );
	}
	return true;
}

function pronb_license_clear_update_cache() {
	delete_site_transient( 'update_plugins' );
}

/* ---------- WordPress admin: the License box ---------- */

/** Shown on the settings page, under the Notebook owner box. */
function pronb_render_license_box() {
	if ( ! current_user_can( 'manage_options' ) ) {
		return;
	}
	$license = pronb_license_get();
	$active  = pronb_license_is_active();
	// phpcs:disable WordPress.Security.NonceVerification.Recommended -- Only picks which notice to show after a redirect.
	$notice = isset( $_GET['pronb_license'] ) ? sanitize_key( wp_unslash( $_GET['pronb_license'] ) ) : '';
	$error  = isset( $_GET['pronb_license_error'] ) ? sanitize_text_field( wp_unslash( $_GET['pronb_license_error'] ) ) : '';
	// phpcs:enable
	$status = ( '' !== $license['key'] && pronb_license_site() !== $license['site'] ) ? 'site_inactive' : $license['status'];
	?>
	<div class="card" id="pronb-license" style="max-width: 760px; margin: 20px 0;">
		<h2 class="title"><?php esc_html_e( 'License', 'professional-notebook' ); ?></h2>
		<p><?php esc_html_e( 'A license brings new versions of Professional Notebook to this site. The plugin keeps working without one. One license works on one site at a time.', 'professional-notebook' ); ?></p>
		<p class="description"><?php esc_html_e( '"Lifetime updates" means updates for as long as Cielo Cloud offers them. Cielo Cloud may stop support or updates for Professional Notebook at its sole discretion, after giving license holders at least one year\'s notice. The plugin keeps working on your site either way.', 'professional-notebook' ); ?></p>
		<?php if ( 'activated' === $notice ) : ?>
			<div class="notice notice-success inline"><p><?php esc_html_e( 'License activated. This site now gets updates.', 'professional-notebook' ); ?></p></div>
		<?php elseif ( 'deactivated' === $notice ) : ?>
			<div class="notice notice-success inline"><p><?php esc_html_e( 'License deactivated on this site. You can now activate it on another site.', 'professional-notebook' ); ?></p></div>
		<?php elseif ( 'checked' === $notice ) : ?>
			<div class="notice notice-info inline"><p><?php esc_html_e( 'License checked.', 'professional-notebook' ); ?></p></div>
		<?php elseif ( '' !== $error ) : ?>
			<div class="notice notice-error inline"><p><?php echo esc_html( $error ); ?></p></div>
		<?php endif; ?>
		<?php if ( '' !== $license['notice'] ) : ?>
			<div class="notice notice-warning inline"><p><?php echo esc_html( $license['notice'] ); ?></p></div>
		<?php endif; ?>

		<?php if ( '' !== $license['key'] ) : ?>
			<p>
				<strong><?php esc_html_e( 'Status:', 'professional-notebook' ); ?></strong>
				<span class="pronb-license-status"><?php echo esc_html( $active ? pronb_license_status_text( 'valid' ) : pronb_license_status_text( $status ) ); ?></span><br>
				<?php echo esc_html( $license['email'] ); ?> &middot; <code><?php echo esc_html( substr( $license['key'], 0, 4 ) . str_repeat( '•', 8 ) . substr( $license['key'], -4 ) ); ?></code>
				<?php if ( $active ) : ?>
					&middot;
					<?php
					if ( 'lifetime' === $license['expires'] || '' === $license['expires'] ) {
						esc_html_e( 'Updates for life', 'professional-notebook' );
					} else {
						/* translators: %s: date */
						echo esc_html( sprintf( __( 'Updates until %s', 'professional-notebook' ), wp_date( get_option( 'date_format' ), strtotime( $license['expires'] . ' UTC' ) ) ) );
					}
					?>
				<?php endif; ?>
			</p>
			<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="display: flex; gap: 8px; flex-wrap: wrap;">
				<input type="hidden" name="action" value="pronb_license">
				<?php wp_nonce_field( 'pronb_license', 'pronb_license_nonce' ); ?>
				<button class="button" name="do" value="check"><?php esc_html_e( 'Check now', 'professional-notebook' ); ?></button>
				<button class="button" name="do" value="deactivate"><?php esc_html_e( 'Deactivate on this site', 'professional-notebook' ); ?></button>
			</form>
			<p class="description"><?php esc_html_e( 'Moving to a new domain? Deactivate here first, then activate on the new site.', 'professional-notebook' ); ?></p>
		<?php endif; ?>

		<?php if ( ! $active ) : ?>
			<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
				<input type="hidden" name="action" value="pronb_license">
				<input type="hidden" name="do" value="activate">
				<?php wp_nonce_field( 'pronb_license', 'pronb_license_nonce' ); ?>
				<table class="form-table" role="presentation">
					<tr><th scope="row"><label for="pronb-license-email"><?php esc_html_e( 'License email', 'professional-notebook' ); ?></label></th>
						<td><input type="email" id="pronb-license-email" name="license_email" class="regular-text" value="<?php echo esc_attr( $license['email'] ); ?>" required></td></tr>
					<tr><th scope="row"><label for="pronb-license-key"><?php esc_html_e( 'License key', 'professional-notebook' ); ?></label></th>
						<td><input type="text" id="pronb-license-key" name="license_key" class="regular-text code" autocomplete="off" required>
						<p class="description">
						<?php
						/* translators: %s: link to the page where people get a license key */
						echo wp_kses( sprintf( __( 'No key yet? <a href="%s" target="_blank" rel="noopener">Get one at cielocloud.org</a>.', 'professional-notebook' ), esc_url( PRONB_LICENSE_GET_URL ) ), array( 'a' => array( 'href' => array(), 'target' => array(), 'rel' => array() ) ) );
						?>
						<?php
						/* translators: %s: this site's address, such as example.com */
						echo esc_html( sprintf( __( 'Activating sends the email, the key and this site\'s address (%s) to cielocloud.org.', 'professional-notebook' ), pronb_license_site() ) );
						?>
						</p></td></tr>
				</table>
				<?php submit_button( __( 'Activate', 'professional-notebook' ), 'primary', 'submit', false ); ?>
			</form>
		<?php endif; ?>
		<p style="margin-top: 16px;">
			<?php
			/* translators: %s: link to the GitHub issues page */
			echo wp_kses( sprintf( __( 'Found a problem or have an idea? <a href="%s" target="_blank" rel="noopener">Report it on GitHub</a>. Anyone can, with or without a license.', 'professional-notebook' ), esc_url( PRONB_ISSUES_URL ) ), array( 'a' => array( 'href' => array(), 'target' => array(), 'rel' => array() ) ) );
			?>
		</p>
	</div>
	<?php
}

add_action( 'admin_post_pronb_license', 'pronb_handle_license' );
function pronb_handle_license() {
	if ( ! current_user_can( 'manage_options' ) ) {
		wp_die( esc_html__( 'Sorry, you are not allowed to do that.', 'professional-notebook' ), 403 );
	}
	check_admin_referer( 'pronb_license', 'pronb_license_nonce' );
	$do   = isset( $_POST['do'] ) ? sanitize_key( wp_unslash( $_POST['do'] ) ) : '';
	$args = array();
	if ( 'activate' === $do ) {
		$email  = isset( $_POST['license_email'] ) ? sanitize_email( wp_unslash( $_POST['license_email'] ) ) : '';
		$key    = isset( $_POST['license_key'] ) ? sanitize_text_field( wp_unslash( $_POST['license_key'] ) ) : '';
		$result = pronb_license_activate( $email, $key );
		$args   = is_wp_error( $result ) ? array( 'pronb_license_error' => rawurlencode( $result->get_error_message() ) ) : array( 'pronb_license' => 'activated' );
	} elseif ( 'deactivate' === $do ) {
		$result = pronb_license_deactivate();
		$args   = is_wp_error( $result ) ? array( 'pronb_license_error' => rawurlencode( $result->get_error_message() ) ) : array( 'pronb_license' => 'deactivated' );
	} elseif ( 'check' === $do ) {
		$GLOBALS['pronb_license_check_failed'] = false;
		pronb_license_refresh( true );
		pronb_license_clear_update_cache();
		$args = empty( $GLOBALS['pronb_license_check_failed'] ) ? array( 'pronb_license' => 'checked' ) : array( 'pronb_license_error' => rawurlencode( __( 'The license server did not answer. Please try again later.', 'professional-notebook' ) ) );
	}
	wp_safe_redirect( add_query_arg( $args, admin_url( 'admin.php?page=professional-notebook' ) ) . '#pronb-license' );
	exit;
}

/* ---------- Plugins screen ---------- */

/** "License" link on the Plugins row while the site has no active license. */
add_filter( 'plugin_action_links_' . plugin_basename( PRONB_PLUGIN_FILE ), 'pronb_license_action_link' );
function pronb_license_action_link( $links ) {
	if ( current_user_can( 'manage_options' ) && ! pronb_license_is_active() ) {
		$links[] = '<a href="' . esc_url( admin_url( 'admin.php?page=professional-notebook#pronb-license' ) ) . '">' . esc_html__( 'Add license for updates', 'professional-notebook' ) . '</a>';
	}
	return $links;
}

/** Under "There is a new version…": why there is no "update now" link. */
add_action( 'in_plugin_update_message-' . plugin_basename( PRONB_PLUGIN_FILE ), 'pronb_license_update_message', 10, 2 );
function pronb_license_update_message( $plugin_data, $response ) {
	if ( ! empty( $response->package ) ) {
		return;
	}
	echo ' <strong>' . wp_kses(
		sprintf(
			/* translators: 1: link to the License box, 2: link to the page where people get a key */
			__( '<a href="%1$s">Add your license</a> to get this update. <a href="%2$s" target="_blank" rel="noopener">Get a key at cielocloud.org</a>.', 'professional-notebook' ),
			esc_url( admin_url( 'admin.php?page=professional-notebook#pronb-license' ) ),
			esc_url( PRONB_LICENSE_GET_URL )
		),
		array( 'a' => array( 'href' => array(), 'target' => array(), 'rel' => array() ) )
	) . '</strong>';
}

/**
 * The download link for a new version, from the license server, or '' when
 * this site has no active license (WordPress then shows the update without an
 * "update now" link).
 *
 * @param string $version The new version.
 * @return string
 */
function pronb_license_package( $version ) {
	if ( ! pronb_license_refresh() ) {
		return '';
	}
	$data = pronb_license_request( 'update', pronb_license_get() );
	if ( is_wp_error( $data ) ) {
		$GLOBALS['pronb_license_check_failed'] = true;
		return '';
	}
	$package = ( 'valid' === $data['status'] && ! empty( $data['package'] ) ) ? esc_url_raw( (string) $data['package'], array( 'https' ) ) : '';
	return 0 === strpos( $package, 'https://' ) ? $package : '';
}
