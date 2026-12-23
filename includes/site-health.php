<?php
/**
 * Site Health checks (security and gaps review 2026-12-21, gap 8, #48), under Tools > Site Health:
 * - Email: invitations, alerts and setup links need working email. A failed wp_mail() is
 *   remembered (option pronb_mail_failed: time and error) and shown as critical for 7 days.
 * - Scheduled jobs: the daily emails, trash and file cleanup run on WP-Cron. A job more than
 *   2 hours late means WP-Cron isn't running (DISABLE_WP_CRON without a real cron, or no visitors).
 * - Notebook page and notebook owner (#27): both are needed before anyone can use the notebook.
 * - Two-factor sign-in: the notebook owner, staff and administrators can read every client's
 *   notes, so a two-factor plugin is recommended (filter pronb_two_factor_active).
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/** Remember the last email WordPress could not send. */
add_action( 'wp_mail_failed', 'pronb_remember_mail_failure' );
function pronb_remember_mail_failure( $error ) {
	$message = is_wp_error( $error ) ? $error->get_error_message() : '';
	update_option( 'pronb_mail_failed', array( 'at' => time(), 'error' => mb_substr( sanitize_text_field( $message ), 0, 300 ) ), false );
}

/** Whether a known two-factor plugin is active. */
function pronb_two_factor_active() {
	$known = class_exists( 'Two_Factor_Core' ) // Two Factor (WordPress.org "two-factor").
		|| defined( 'WP_2FA_VERSION' ) // WP 2FA.
		|| defined( 'WORDFENCE_LS_VERSION' ) // Wordfence Login Security / Wordfence.
		|| class_exists( 'ITSEC_Core' ) // Solid Security (iThemes).
		|| defined( 'AIOS_VERSION' ) // All-In-One Security.
		|| class_exists( 'MoWpnsConstants' ); // miniOrange.
	return (bool) apply_filters( 'pronb_two_factor_active', $known );
}

add_filter( 'site_status_tests', 'pronb_site_health_tests' );
function pronb_site_health_tests( $tests ) {
	$tests['direct']['pronb_page']       = array( 'label' => __( 'A page shows the notebook', 'professional-notebook' ), 'test' => 'pronb_site_health_page' );
	$tests['direct']['pronb_owner']      = array( 'label' => __( 'The notebook has an owner', 'professional-notebook' ), 'test' => 'pronb_site_health_owner' );
	$tests['direct']['pronb_mail']       = array( 'label' => __( 'Professional Notebook can send email', 'professional-notebook' ), 'test' => 'pronb_site_health_mail' );
	$tests['direct']['pronb_cron']       = array( 'label' => __( 'Professional Notebook scheduled jobs run', 'professional-notebook' ), 'test' => 'pronb_site_health_cron' );
	$tests['direct']['pronb_two_factor'] = array( 'label' => __( 'Two-factor sign-in for the notebook\'s business accounts', 'professional-notebook' ), 'test' => 'pronb_site_health_two_factor' );
	return $tests;
}

function pronb_site_health_badge( $label ) {
	return array( 'label' => $label, 'color' => 'blue' );
}

function pronb_site_health_page() {
	$page   = pronb_find_app_page();
	$result = array(
		'label'       => __( 'A page shows the notebook', 'professional-notebook' ),
		'status'      => 'good',
		'badge'       => pronb_site_health_badge( __( 'Professional Notebook', 'professional-notebook' ) ),
		'description' => '',
		'test'        => 'pronb_page',
	);
	if ( ! $page ) {
		$result['status']      = 'critical';
		$result['label']       = __( 'No page shows the notebook yet', 'professional-notebook' );
		$result['description'] = '<p>' . esc_html__( 'People open the notebook on a page of this site. Create that page in the Professional Notebook settings.', 'professional-notebook' ) . '</p>';
		return $result;
	}
	$link  = '<a href="' . esc_url( get_permalink( $page ) ) . '">' . esc_html( get_permalink( $page ) ) . '</a>';
	$login = (string) get_option( 'pronb_app_login_url', '' );
	if ( '' !== $login && pronb_app_page_url_key( $login ) !== pronb_app_page_url_key( get_permalink( $page ) ) ) {
		$result['status'] = 'recommended';
		$result['label']  = __( 'Emails link to a different page than the notebook\'s', 'professional-notebook' );
		/* translators: 1: address of the notebook page, 2: the App Login URL setting */
		$result['description'] = '<p>' . sprintf( esc_html__( 'The notebook is on %1$s, but App Login URL is %2$s. Sign-in links and invitations may not reach the notebook.', 'professional-notebook' ), $link, esc_html( $login ) ) . '</p>';
		return $result;
	}
	/* translators: %s: address of the notebook page */
	$result['description'] = '<p>' . sprintf( esc_html__( 'People open the notebook at %s.', 'professional-notebook' ), $link ) . '</p>';
	return $result;
}

function pronb_site_health_owner() {
	$owner  = get_userdata( pronb_notebook_owner_id() );
	$result = array(
		'label'       => __( 'The notebook has an owner', 'professional-notebook' ),
		'status'      => 'good',
		'badge'       => pronb_site_health_badge( __( 'Professional Notebook', 'professional-notebook' ) ),
		'description' => '',
		'test'        => 'pronb_owner',
	);
	if ( ! $owner ) {
		$result['status']      = 'critical';
		$result['label']       = __( 'The notebook has no owner yet', 'professional-notebook' );
		$result['description'] = '<p>' . esc_html__( 'The owner is the business that runs the notebook: they set up its branding and invite clients. Name them in the Professional Notebook settings.', 'professional-notebook' ) . '</p>';
		return $result;
	}
	$state = pronb_setup_link_state( $owner->ID )['state'];
	if ( in_array( $state, array( 'sent', 'expired' ), true ) ) {
		$result['status'] = 'recommended';
		$result['label']  = __( 'The notebook owner has not signed in yet', 'professional-notebook' );
		$text             = 'expired' === $state
			/* translators: %s: the owner's name */
			? __( '%s has not used the setup link and it has expired. Send a new one.', 'professional-notebook' )
			/* translators: %s: the owner's name */
			: __( '%s has not used the setup link yet.', 'professional-notebook' );
	} else {
		/* translators: %s: the owner's name */
		$text = __( '%s runs the notebook.', 'professional-notebook' );
	}
	$result['description'] = '<p>' . esc_html( sprintf( $text, $owner->display_name ) ) . '</p>';
	return $result;
}

function pronb_site_health_mail() {
	$fail   = get_option( 'pronb_mail_failed', array() );
	$recent = is_array( $fail ) && ! empty( $fail['at'] ) && (int) $fail['at'] > time() - 7 * DAY_IN_SECONDS;
	$result = array(
		'label'       => __( 'Professional Notebook can send email', 'professional-notebook' ),
		'status'      => 'good',
		'badge'       => pronb_site_health_badge( __( 'Professional Notebook', 'professional-notebook' ) ),
		'description' => '<p>' . esc_html__( 'Invitations, email alerts and the owner\'s setup link are sent by email. No email has failed in the last 7 days.', 'professional-notebook' ) . '</p>',
		'test'        => 'pronb_mail',
	);
	if ( $recent ) {
		$result['status']      = 'critical';
		$result['label']       = __( 'Professional Notebook emails are not being sent', 'professional-notebook' );
		$result['description'] = '<p>' . esc_html(
			sprintf(
				/* translators: 1: date and time, 2: error message from WordPress */
				__( 'An email could not be sent on %1$s (%2$s). Invitations still show their link so you can send it yourself, but clients get no alerts. Set up an SMTP plugin or your host\'s mail settings, then send a test email from Professional Notebook > Overview.', 'professional-notebook' ),
				wp_date( get_option( 'date_format' ) . ' ' . get_option( 'time_format' ), (int) $fail['at'] ),
				'' !== (string) ( $fail['error'] ?? '' ) ? $fail['error'] : __( 'no reason given', 'professional-notebook' )
			)
		) . '</p>';
	}
	return $result;
}

/** Notebook jobs more than 2 hours late, as [ hook => seconds late ]. */
function pronb_late_jobs( $now = null ) {
	$now  = $now ? (int) $now : time();
	$late = array();
	foreach ( array( 'pronb_daily_emails', 'pronb_media_cleanup', 'pronb_trash_purge' ) as $hook ) {
		$next = wp_next_scheduled( $hook );
		if ( $next && $next < $now - 2 * HOUR_IN_SECONDS ) {
			$late[ $hook ] = $now - $next;
		}
	}
	return $late;
}

function pronb_site_health_cron() {
	$late   = pronb_late_jobs();
	$result = array(
		'label'       => __( 'Professional Notebook scheduled jobs run', 'professional-notebook' ),
		'status'      => 'good',
		'badge'       => pronb_site_health_badge( __( 'Professional Notebook', 'professional-notebook' ) ),
		'description' => '<p>' . esc_html__( 'Daily reminders and summaries, the trash and the cleanup of unused files run on time through WP-Cron.', 'professional-notebook' ) . '</p>',
		'test'        => 'pronb_cron',
	);
	if ( $late ) {
		$hours                 = (int) floor( max( $late ) / HOUR_IN_SECONDS );
		$result['status']      = 'recommended';
		$result['label']       = __( 'Professional Notebook scheduled jobs are late', 'professional-notebook' );
		$result['description'] = '<p>' . esc_html(
			sprintf(
				/* translators: %d: number of hours */
				_n( 'A notebook job is %d hour late, so reminders, summaries and the trash may not run.', 'A notebook job is %d hours late, so reminders, summaries and the trash may not run.', $hours, 'professional-notebook' ),
				$hours
			)
		) . ' ' . esc_html( defined( 'DISABLE_WP_CRON' ) && DISABLE_WP_CRON
			? __( 'WP-Cron is turned off (DISABLE_WP_CRON) and no server cron seems to call wp-cron.php. Ask your host to add one every 5 to 15 minutes.', 'professional-notebook' )
			: __( 'WP-Cron only runs when someone visits the site. On quiet sites, ask your host for a server cron that calls wp-cron.php every 5 to 15 minutes.', 'professional-notebook' ) ) . '</p>';
	}
	return $result;
}

function pronb_site_health_two_factor() {
	$result = array(
		'label'       => __( 'Two-factor sign-in is available for the notebook\'s business accounts', 'professional-notebook' ),
		'status'      => 'good',
		'badge'       => pronb_site_health_badge( __( 'Security', 'professional-notebook' ) ),
		'description' => '<p>' . esc_html__( 'A two-factor plugin is active. Make sure the notebook owner, staff and administrators turn it on for their accounts.', 'professional-notebook' ) . '</p>',
		'test'        => 'pronb_two_factor',
	);
	if ( ! pronb_two_factor_active() ) {
		$result['status']      = 'recommended';
		$result['label']       = __( 'Add two-factor sign-in for the notebook\'s business accounts', 'professional-notebook' );
		$result['description'] = '<p>' . esc_html__( 'The notebook owner, staff and administrators can read every client\'s shared notes. A stolen password would expose them all. Install a two-factor plugin (for example Two Factor or WP 2FA) and turn it on for these accounts. The app\'s sign-in card works with them.', 'professional-notebook' ) . '</p>';
	}
	return $result;
}
