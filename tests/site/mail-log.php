<?php
// Test site only (mu-plugin): writes every email to wp-content/mail.log, one JSON per line,
// and stops WordPress trying to send it. Tests read invitation links from here.
add_filter( 'pre_wp_mail', function ( $null, $atts ) {
	file_put_contents( WP_CONTENT_DIR . '/mail.log', wp_json_encode( array( 'to' => $atts['to'], 'subject' => $atts['subject'], 'message' => $atts['message'] ) ) . "\n", FILE_APPEND );
	return true;
}, 10, 2 );
