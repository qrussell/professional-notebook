<?php
/**
 * Hardening from the security review of 2026-12-21 (#44).
 *
 * - The app page can't be shown inside another site's frame (clickjacking of the sign-in
 *   card and the app): Content-Security-Policy frame-ancestors, plus X-Frame-Options for old
 *   browsers. Filter pronb_frame_ancestors: the allowed sources ("'self'" by default, so the
 *   block editor, the Customizer and page builders on this site still work); '' sends nothing.
 *
 * Elsewhere for the same issue: media files are no longer cached for 7 days (includes/media.php),
 * failed invitation emails show as not sent with the link to pass on (includes/invites.php),
 * and invitations to shared workspaces can only be accepted by the invited email.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

add_action( 'template_redirect', 'pronb_send_frame_headers' );
function pronb_send_frame_headers() {
	if ( headers_sent() || ! pronb_is_app_page() ) {
		return;
	}
	$ancestors = trim( preg_replace( '/[\r\n;,]+/', ' ', (string) apply_filters( 'pronb_frame_ancestors', "'self'" ) ) );
	if ( '' === $ancestors ) {
		return;
	}
	header( 'Content-Security-Policy: frame-ancestors ' . $ancestors );
	if ( "'self'" === $ancestors ) {
		header( 'X-Frame-Options: SAMEORIGIN' );
	}
}
