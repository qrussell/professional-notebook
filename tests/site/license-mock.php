<?php
// Test site only (mu-plugin): a pretend Cielo License Server, used by license_test.py. Does
// nothing unless wp-content/license-mock.json exists. The JSON holds the latest version, the
// licenses, a log of what was sent and switches:
//   down          every address fails (network error)
//   fallback      the plugin is given a first address, licenses.cielocloud.org, before cielocloud.org
//   down_primary  that first address answers 503, so cielocloud.org is asked next
//   same_site     the license server runs on this very site: 503 while WordPress is in maintenance mode
//   bad_sig       answers are signed with a key the plugin does not know
//   tamper        the answer is changed after signing
//   sha           package_sha256 to announce (default: the real hash of the pretend zip)
//   notice        an announced end of support
//   free_closed   Get license is refused (the free window is closed)
//   confirm       every waiting Get license request has been confirmed by email
//   anon          what sites without a license get from the keyless update call: nothing
//                 (default), version (the version number only) or download
//   pointer       answer package as a pointer instead of a link: github:qrussell/professional-notebook
//                 or url:https://updates.example.com/latest.json, optionally ending in #betas
//   gh_digest     the digest GitHub gives for the release zip (default: its real SHA-256)
// Get license answers (claim, claim/status) are not signed, like the real server's.
// The pretend GitHub has v99.0.0, a newer prerelease v99.1.0-beta.1 and a draft v100.0.0.
// Answers are signed like the real server's (ed25519, cls-sig-v1) with a key pair kept in the
// JSON; the plugin is given its public key as an extra setting when it registers with the
// license SDK (cielo-license/), before the SDK starts it.
const PRONB_MOCK_ZIP = 'pretend zip bytes';

function pronb_mock_state() {
	$file = WP_CONTENT_DIR . '/license-mock.json';
	if ( ! file_exists( $file ) ) {
		return null;
	}
	$state = json_decode( (string) file_get_contents( $file ), true );
	if ( empty( $state['sk'] ) ) {
		$pair         = sodium_crypto_sign_keypair();
		$state['sk']  = base64_encode( sodium_crypto_sign_secretkey( $pair ) );
		$state['pk']  = base64_encode( sodium_crypto_sign_publickey( $pair ) );
		$state['kid'] = 'testkey000000001';
		file_put_contents( $file, wp_json_encode( $state ) );
	}
	return $state;
}

add_action( 'plugins_loaded', function () {
	$state = pronb_mock_state();
	if ( ! $state || empty( $GLOBALS['cielo_license_sdk']['queue'] ) ) {
		return;
	}
	foreach ( $GLOBALS['cielo_license_sdk']['queue'] as $i => $plugin ) {
		$spec = json_decode( (string) file_get_contents( dirname( $plugin[0] ) . '/cielo-license.json' ), true );
		if ( 'professional-notebook' === $spec['slug'] ) {
			$GLOBALS['cielo_license_sdk']['queue'][ $i ][1]['public_keys'] = array( $state['kid'] => $state['pk'] ) + $spec['client']['public_keys'];
		}
	}
}, 0 );

add_filter( 'pronb_license_servers', function ( $servers ) {
	$state = pronb_mock_state();
	if ( $state && ! empty( $state['fallback'] ) ) {
		array_unshift( $servers, 'https://licenses.cielocloud.org/wp-json/cielo-licenses/v1/' );
	}
	return $servers;
} );

function pronb_mock_sign( $state, $action, $domain, $out ) {
	$sk = base64_decode( $state['sk'] );
	if ( ! empty( $state['bad_sig'] ) ) {
		$sk = sodium_crypto_sign_secretkey( sodium_crypto_sign_keypair() );
	}
	$ts    = time();
	$lines = array( 'cls-sig-v1', $action, $domain, 'professional-notebook' );
	foreach ( array( 'status', 'expires', 'updates_end', 'new_version', 'package', 'package_sha256', 'includes' ) as $field ) {
		$lines[] = isset( $out[ $field ] ) ? (string) $out[ $field ] : '';
	}
	$lines[]          = (string) $ts;
	$out['signature'] = array( 'v' => 1, 'alg' => 'ed25519', 'kid' => $state['kid'], 'site' => $domain, 'ts' => $ts, 'sig' => base64_encode( sodium_crypto_sign_detached( implode( "\n", $lines ), $sk ) ) );
	if ( ! empty( $state['tamper'] ) && isset( $out['expires'] ) ) {
		$out['expires'] = 'lifetime';
	}
	return $out;
}

add_filter( 'pre_http_request', function ( $pre, $args, $url ) {
	$state = pronb_mock_state();
	if ( ! $state ) {
		return $pre;
	}
	$file  = WP_CONTENT_DIR . '/license-mock.json';
	$reply = function ( $body, $code = 200 ) {
		return array( 'headers' => array(), 'body' => is_string( $body ) ? $body : wp_json_encode( $body ), 'response' => array( 'code' => $code, 'message' => 'OK' ), 'cookies' => array(), 'filename' => null );
	};
	if ( false !== strpos( $url, 'api.github.com/repos/qrussell/professional-notebook/releases/latest' ) ) {
		if ( ! empty( $state['no_full_release'] ) ) {
			return $reply( array( 'message' => 'Not Found' ), 404 );
		}
		return $reply( array( 'tag_name' => 'v' . $state['github_version'], 'html_url' => 'https://github.com/qrussell/professional-notebook/releases', 'body' => '## New', 'published_at' => '2027-02-01T00:00:00Z' ) );
	}
	if ( preg_match( '#api\.github\.com/repos/qrussell/professional-notebook/releases/tags/v([0-9A-Za-z.\-]+)$#', $url, $m ) ) {
		return '99.1.0-beta.1' === $m[1]
			? $reply( array( 'tag_name' => 'v99.1.0-beta.1', 'prerelease' => true, 'body' => '## Beta notes', 'published_at' => '2027-02-02T00:00:00Z' ) )
			: $reply( array( 'message' => 'Not Found' ), 404 );
	}
	$zip_sha = hash( 'sha256', PRONB_MOCK_ZIP );
	if ( 0 === strpos( $url, 'https://api.github.com/repos/qrussell/professional-notebook/releases?' ) ) {
		$digest = 'sha256:' . ( $state['gh_digest'] ?? $zip_sha );
		$asset  = function ( $tag ) use ( $digest ) {
			return array( array( 'name' => 'professional-notebook.zip', 'browser_download_url' => 'https://github.com/qrussell/professional-notebook/releases/download/' . $tag . '/professional-notebook.zip', 'digest' => $digest ) );
		};
		return $reply(
			array(
				array( 'tag_name' => 'v100.0.0', 'draft' => true, 'prerelease' => false, 'assets' => $asset( 'v100.0.0' ) ),
				array( 'tag_name' => 'v99.1.0-beta.1', 'draft' => false, 'prerelease' => true, 'assets' => $asset( 'v99.1.0-beta.1' ) ),
				array( 'tag_name' => 'v99.0.0', 'draft' => false, 'prerelease' => false, 'assets' => $asset( 'v99.0.0' ) ),
			)
		);
	}
	if ( 'https://updates.example.com/latest.json' === $url ) {
		return $reply( array( 'version' => '99.0.0', 'package' => 'https://updates.example.com/pn.zip', 'sha256' => $state['gh_digest'] ?? $zip_sha, 'beta' => array( 'version' => '99.1.0-beta.1', 'package' => 'https://updates.example.com/pn-beta.zip', 'sha256' => $zip_sha ) ) );
	}
	if ( 0 === strpos( $url, 'https://licenses.cielocloud.org/download/' ) || 0 === strpos( $url, 'https://github.com/qrussell/professional-notebook/releases/download/' ) || 0 === strpos( $url, 'https://updates.example.com/' ) ) {
		$state['downloads'][] = $url;
		file_put_contents( $file, wp_json_encode( $state ) );
		if ( ! empty( $args['filename'] ) ) {
			file_put_contents( $args['filename'], PRONB_MOCK_ZIP );
		}
		return array( 'headers' => array(), 'body' => '', 'response' => array( 'code' => 200, 'message' => 'OK' ), 'cookies' => array(), 'filename' => $args['filename'] ?? null );
	}
	$bases = array( 'https://licenses.cielocloud.org/wp-json/cielo-licenses/v1/', 'https://cielocloud.org/wp-json/cielo-licenses/v1/' );
	$base  = null;
	foreach ( $bases as $b ) {
		if ( 0 === strpos( $url, $b ) ) {
			$base = $b;
		}
	}
	if ( null === $base ) {
		return $pre;
	}
	$action          = substr( $url, strlen( $base ) );
	$body            = json_decode( (string) $args['body'], true );
	$body['_action'] = $action;
	$body['_host']   = wp_parse_url( $base, PHP_URL_HOST );
	$body['_type']   = isset( $args['headers']['Content-Type'] ) ? $args['headers']['Content-Type'] : '';
	$state['log'][]  = $body;
	$save            = function () use ( &$state, $file ) { file_put_contents( $file, wp_json_encode( $state ) ); };
	if ( ! empty( $state['down'] ) ) {
		$save();
		return new WP_Error( 'http_request_failed', 'down' );
	}
	if ( ! empty( $state['same_site'] ) && file_exists( ABSPATH . '.maintenance' ) ) {
		$save();
		return $reply( 'Briefly unavailable for scheduled maintenance.', 503 );
	}
	if ( ! empty( $state['down_primary'] ) && $base === $bases[0] ) {
		$save();
		return $reply( 'Service Unavailable', 503 );
	}
	if ( 'event' === $action ) { // A note that the plugin was turned off or deleted; nothing is signed.
		$save();
		return $reply( array( 'status' => 'ok' ) );
	}
	if ( 'claim' === $action ) {
		if ( ! empty( $state['free_closed'] ) ) {
			$out = array( 'status' => 'free_closed', 'error' => 'Free licenses are not offered right now.', 'buy_url' => 'https://cielocloud.org/shop/' );
		} else {
			$id                       = 'c' . count( $state['claims'] ?? array() );
			$state['claims'][ $id ]   = array( 'token' => str_repeat( 'a', 32 ), 'email' => $body['email'], 'domain' => $body['domain'] );
			$out = array( 'status' => 'pending', 'claim' => $id, 'token' => str_repeat( 'a', 32 ), 'email' => $body['email'] );
		}
		$save();
		return $reply( $out );
	}
	if ( 'claim/status' === $action ) {
		$c = $state['claims'][ $body['claim'] ] ?? null;
		if ( ! $c || $c['token'] !== $body['token'] ) {
			$out = array( 'status' => 'expired' );
		} elseif ( empty( $state['confirm'] ) ) {
			$out = array( 'status' => 'pending' );
		} else {
			$state['licenses']['PN-CLAIM-' . $body['claim']] = array( 'email' => $c['email'], 'site' => '', 'expires' => 'lifetime', 'plan' => 'free', 'includes' => 'updates,templates' );
			$out = array( 'status' => 'ready', 'license_key' => 'PN-CLAIM-' . $body['claim'], 'email' => $c['email'] );
		}
		$save();
		return $reply( $out );
	}
	$key = (string) $body['license_key'];
	if ( '' === $key && 'update' === $action ) {
		// A site without a license: the store decides what it gets.
		$anon = $state['anon'] ?? 'nothing';
		$out  = array( 'status' => 'no_license' );
		if ( 'nothing' !== $anon ) {
			$out['new_version'] = $state['github_version'];
		}
		if ( 'download' === $anon ) {
			if ( ! empty( $state['pointer'] ) ) {
				$out['package'] = $state['pointer'];
			} else {
				$out['package']        = 'https://licenses.cielocloud.org/download/test.zip';
				$out['package_sha256'] = $state['sha'] ?? hash( 'sha256', PRONB_MOCK_ZIP );
			}
		}
		$save();
		return $reply( pronb_mock_sign( $state, $action, (string) $body['domain'], $out ) );
	}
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
	$plan    = $lic ? array( 'plan' => $lic['plan'] ?? 'free', 'includes' => $lic['includes'] ?? 'updates,templates' ) : array();
	$extra   = ! empty( $state['notice'] ) ? array( 'updates_end' => '2029-01-31', 'notice' => $state['notice'] ) : array();
	if ( ! $out ) {
		switch ( $action ) {
			case 'activate':
				if ( $expired ) {
					$out = array( 'status' => 'expired', 'expires' => $lic['expires'] );
				} elseif ( '' !== $lic['site'] && ! $here ) {
					$out = array( 'status' => 'domain_limit', 'domain' => $lic['site'] );
				} else {
					$state['licenses'][ $key ]['site'] = $body['domain'];
					$out = array( 'status' => 'valid', 'expires' => $lic['expires'] ) + $plan + $extra;
				}
				break;
			case 'deactivate':
				if ( $here ) {
					$state['licenses'][ $key ]['site'] = '';
				}
				$out = array( 'status' => $here ? 'deactivated' : 'not_active' );
				break;
			case 'verify':
			case 'update':
				$status = $expired ? 'expired' : ( $here ? 'valid' : 'site_inactive' );
				$out    = array( 'status' => $status, 'expires' => $lic['expires'] ) + ( 'valid' === $status ? $plan + $extra : array() );
				if ( 'update' === $action ) {
					$out['new_version'] = $state['github_version'];
					if ( 'valid' === $status && false !== strpos( $plan['includes'], 'updates' ) && ! empty( $state['pointer'] ) ) {
						$out['package'] = $state['pointer'];
					} elseif ( 'valid' === $status && false !== strpos( $plan['includes'], 'updates' ) ) {
						$out['package']        = 'https://licenses.cielocloud.org/download/test.zip';
						$out['package_sha256'] = $state['sha'] ?? hash( 'sha256', PRONB_MOCK_ZIP );
					}
				}
				break;
		}
	}
	$save();
	return $reply( pronb_mock_sign( $state, $action, (string) $body['domain'], $out ) );
}, 10, 3 );
