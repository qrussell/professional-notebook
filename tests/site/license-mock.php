<?php
// Test site only (mu-plugin): a pretend license server at cielocloud.org and a pretend
// GitHub release, used by license_test.py. Does nothing unless wp-content/license-mock.json
// exists. The JSON holds the GitHub version, the licenses and a log of what was sent.
add_filter( 'pre_http_request', function ( $pre, $args, $url ) {
	$file = WP_CONTENT_DIR . '/license-mock.json';
	if ( ! file_exists( $file ) ) {
		return $pre;
	}
	$state = json_decode( (string) file_get_contents( $file ), true );
	$reply = function ( $body, $code = 200 ) {
		return array( 'headers' => array(), 'body' => wp_json_encode( $body ), 'response' => array( 'code' => $code, 'message' => 'OK' ), 'cookies' => array(), 'filename' => null );
	};
	if ( false !== strpos( $url, 'api.github.com/repos/qrussell/professional-notebook/releases/latest' ) ) {
		return $reply( array( 'tag_name' => 'v' . $state['github_version'], 'html_url' => 'https://github.com/qrussell/professional-notebook/releases', 'body' => '## New', 'published_at' => '2027-02-01T00:00:00Z', 'assets' => array( array( 'browser_download_url' => 'https://github.com/qrussell/professional-notebook/releases/download/x/professional-notebook.zip' ) ) ) );
	}
	if ( 0 !== strpos( $url, 'https://cielocloud.org/' ) ) {
		return $pre;
	}
	$body            = (array) $args['body'];
	$state['log'][]  = $body;
	$save            = function () use ( &$state, $file ) { file_put_contents( $file, wp_json_encode( $state ) ); };
	if ( ! empty( $state['down'] ) ) {
		$save();
		return new WP_Error( 'http_request_failed', 'down' );
	}
	$key = (string) $body['license'];
	$lic = isset( $state['licenses'][ $key ] ) ? $state['licenses'][ $key ] : null;
	$out = null;
	if ( ! $lic || 'Professional Notebook' !== $body['item_name'] ) {
		$out = array( 'success' => false, 'license' => 'invalid', 'error' => 'missing' );
	} elseif ( strtolower( $lic['email'] ) !== strtolower( (string) $body['email'] ) ) {
		$out = array( 'success' => false, 'license' => 'invalid', 'error' => 'email_mismatch' );
	} elseif ( ! empty( $lic['disabled'] ) ) {
		$out = array( 'success' => false, 'license' => 'disabled' );
	}
	$expired = $lic && 'lifetime' !== $lic['expires'] && strtotime( $lic['expires'] . ' UTC' ) < time();
	$here    = $lic && $lic['site'] === $body['url'];
	if ( ! $out ) {
		switch ( $body['edd_action'] ) {
			case 'activate_license':
				if ( $expired ) {
					$out = array( 'success' => false, 'license' => 'invalid', 'error' => 'expired', 'expires' => $lic['expires'] );
				} elseif ( '' !== $lic['site'] && ! $here ) {
					$out = array( 'success' => false, 'license' => 'invalid', 'error' => 'no_activations_left', 'site' => $lic['site'] );
				} else {
					$state['licenses'][ $key ]['site'] = $body['url'];
					$out = array( 'success' => true, 'license' => 'valid', 'expires' => $lic['expires'] );
				}
				break;
			case 'deactivate_license':
				if ( $here ) {
					$state['licenses'][ $key ]['site'] = '';
				}
				$out = array( 'success' => $here, 'license' => $here ? 'deactivated' : 'failed' );
				break;
			case 'check_license':
				$out = array( 'success' => true, 'license' => $expired ? 'expired' : ( $here ? 'valid' : 'site_inactive' ), 'expires' => $lic['expires'] );
				break;
			case 'get_version':
				$out = array( 'new_version' => $state['github_version'], 'package' => ( $here && ! $expired ) ? 'https://cielocloud.org/download/test.zip' : '' );
				break;
		}
	} elseif ( 'get_version' === $body['edd_action'] ) {
		$out = array( 'new_version' => $state['github_version'], 'package' => '' );
	}
	$save();
	return $reply( $out );
}, 10, 3 );
