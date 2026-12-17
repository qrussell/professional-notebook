<?php
// Test site only (mu-plugin): a pretend Cielo License Server at cielocloud.org and a pretend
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
	$base = 'https://cielocloud.org/wp-json/cielo-licenses/v1/';
	if ( 0 !== strpos( $url, $base ) ) {
		return $pre;
	}
	$action          = substr( $url, strlen( $base ) );
	$body            = json_decode( (string) $args['body'], true );
	$body['_action'] = $action;
	$body['_type']   = isset( $args['headers']['Content-Type'] ) ? $args['headers']['Content-Type'] : '';
	$state['log'][]  = $body;
	$save            = function () use ( &$state, $file ) { file_put_contents( $file, wp_json_encode( $state ) ); };
	if ( ! empty( $state['down'] ) ) {
		$save();
		return new WP_Error( 'http_request_failed', 'down' );
	}
	$key = (string) $body['license_key'];
	$lic = isset( $state['licenses'][ $key ] ) ? $state['licenses'][ $key ] : null;
	$out = null;
	if ( ! $lic ) {
		$out = array( 'status' => 'invalid' );
	} elseif ( 'professional-notebook' !== $body['plugin'] ) {
		$out = array( 'status' => 'wrong_plugin' );
	} elseif ( strtolower( $lic['email'] ) !== strtolower( (string) $body['email'] ) ) {
		$out = array( 'status' => 'email_mismatch' );
	} elseif ( ! empty( $lic['revoked'] ) ) {
		$out = array( 'status' => 'revoked' );
	}
	$expired = $lic && 'lifetime' !== $lic['expires'] && strtotime( $lic['expires'] . ' UTC' ) + DAY_IN_SECONDS < time();
	$here    = $lic && $lic['site'] === $body['domain'];
	if ( ! $out ) {
		switch ( $action ) {
			case 'activate':
				if ( $expired ) {
					$out = array( 'status' => 'expired', 'expires' => $lic['expires'] );
				} elseif ( '' !== $lic['site'] && ! $here ) {
					$out = array( 'status' => 'domain_limit', 'domain' => $lic['site'] );
				} else {
					$state['licenses'][ $key ]['site'] = $body['domain'];
					$out = array( 'status' => 'valid', 'expires' => $lic['expires'] );
				}
				break;
			case 'deactivate':
				if ( $here ) {
					$state['licenses'][ $key ]['site'] = '';
				}
				$out = array( 'status' => $here ? 'deactivated' : 'not_active' );
				break;
			case 'verify':
				$out = array( 'status' => $expired ? 'expired' : ( $here ? 'valid' : 'site_inactive' ), 'expires' => $lic['expires'] );
				if ( ! empty( $state['notice'] ) && $here && ! $expired ) {
					$out['updates_end'] = '2029-01-31';
					$out['notice']      = $state['notice'];
				}
				break;
			case 'update':
				$ok  = $here && ! $expired;
				$out = array( 'status' => $ok ? 'valid' : ( $expired ? 'expired' : 'site_inactive' ), 'new_version' => $state['github_version'], 'package' => $ok ? 'https://cielocloud.org/wp-json/cielo-licenses/v1/download?t=test' : '' );
				break;
		}
	}
	$save();
	return $reply( $out );
}, 10, 3 );
