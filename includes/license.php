<?php
/**
 * License for updates.
 *
 * Shipped only in the zips published as GitHub and GitLab releases; the
 * WordPress.org build (bin/build-zip.sh --wporg) leaves this file and the
 * client class out. The plugin works the same with or without a license: only
 * updates need one.
 *
 * A license belongs to one email address and works on one site at a time.
 * Moving to a new domain: deactivate on the old site, then activate on the new
 * one (or free the old site under My licenses on cielocloud.org).
 *
 * The work is done by PRONB_License_Client (class-pronb-license-client.php), a
 * renamed copy of the Cielo License Server's drop-in client (GitLab
 * lab/cielo-license-server, examples/license-client/). The license server
 * decides where updates come from (a link, or a GitHub repo or other host it
 * names) and what sites without a license may have; the client follows its
 * signed answer, checks the zip's SHA-256 before installing and asks at most
 * every 12 hours (without a license, with no key or email). The plugin never
 * picks an update source itself. This file gives it Professional Notebook's
 * settings and adds the terms, the GitHub issues link and the Plugins row link.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

require_once __DIR__ . '/class-pronb-license-client.php';

/** The license server's License API address (Quentin, 2026-12-18). Fallback addresses can be added to the list in pronb_license_client(). */
if ( ! defined( 'PRONB_LICENSE_SERVER' ) ) {
	define( 'PRONB_LICENSE_SERVER', 'https://cielocloud.org/wp-json/cielo-licenses/v1/' );
}
/** This plugin's product slug on the license server. */
define( 'PRONB_LICENSE_PRODUCT', 'professional-notebook' );
/** Where people get a key: the License key section of the plugin's site, which links on to cielocloud.org. */
if ( ! defined( 'PRONB_LICENSE_GET_URL' ) ) {
	define( 'PRONB_LICENSE_GET_URL', 'https://pro-notebook.cielocloud.org/#license' );
}
define( 'PRONB_ISSUES_URL', 'https://github.com/qrussell/professional-notebook/issues' );

/**
 * The store's public signing keys (key id => base64 Ed25519 public key), from
 * Licenses > Setup on cielocloud.org. Built in, never fetched at run time.
 * When the store replaces its key, keep the old one here for one release.
 *
 * @return array
 */
function pronb_license_public_keys() {
	$keys = array(
		// cielocloud.org > Licenses > Setup (Quentin, 2026-12-18). Key id = first 16 hex of sha256(key).
		'ad7c779d16052891' => 'kv+yfLcH4J87JrApT/Ste+F0Pm9VWXchmKSSoe7lWWM=',
	);
	/** Filter for tests only: the test site's pretend server signs with its own key. */
	return (array) apply_filters( 'pronb_license_public_keys', $keys );
}

/**
 * The drop-in client, plus one thing: an update still installs when the license
 * server gives no answer. The usual case is a site
 * that runs the license server itself: WordPress is in maintenance mode while it
 * updates an active plugin, so the server on that same site answers 503.
 *
 * The last signed update answer that named a GitHub repo or another host is kept
 * (option pronb_license_last). When a new answer can't be had, it is used again:
 * only for the same site and license, only while that license is still valid here,
 * and only with a zip whose SHA-256 the host publishes. Any signed answer
 * replaces it, so a refusal by the store (ended, revoked, not active here) still
 * stops the download. Kept here, not in the client file, so that file can be
 * replaced by a newer copy.
 */
class PRONB_License_Updates extends PRONB_License_Client {

	const LAST = 'pronb_license_last';

	/** Remembers what each signed update answer allowed. */
	public function request( $action, array $license, array $extra = array() ) {
		$data = parent::request( $action, $license, $extra );
		if ( 'update' !== $action || is_wp_error( $data ) ) {
			return $data;
		}
		$package = isset( $data['package'] ) ? (string) $data['package'] : '';
		if ( preg_match( '#^(github:|url:https://)#', $package ) ) {
			$last = array(
				'site'        => $this->site(),
				'license'     => '' === $license['key'] ? '' : md5( $license['key'] ),
				'status'      => (string) $data['status'],
				'package'     => $package,
				'new_version' => isset( $data['new_version'] ) ? (string) $data['new_version'] : '',
				'updates_end' => isset( $data['updates_end'] ) ? (string) $data['updates_end'] : '',
			);
			if ( get_option( self::LAST ) !== $last ) {
				update_option( self::LAST, $last, false );
			}
		} else {
			delete_option( self::LAST ); // The store refused, or gives a short-lived link of its own.
		}
		return $data;
	}

	/** The update the server allows now, or without an answer, what it last allowed. */
	public function latest( $fresh = false ) {
		$release = parent::latest( $fresh );
		return $release ? $release : $this->last_allowed( $fresh );
	}

	/** @return array|null { version, package, sha256 } */
	protected function last_allowed( $fresh ) {
		$last = get_option( self::LAST );
		if ( ! is_array( $last ) || empty( $last['package'] ) || $this->site() !== $last['site'] ) {
			return null;
		}
		$license = $this->get();
		$key     = '' !== $license['key'] && $this->site() === $license['site'] ? md5( $license['key'] ) : '';
		if ( $key !== $last['license'] || ( 'valid' === $last['status'] && ! $this->is_active() ) ) {
			return null;
		}
		if ( '' !== $last['updates_end'] && strtotime( $last['updates_end'] . ' 23:59:59 UTC' ) < time() ) {
			return null;
		}
		$release = $this->source_release( $last['package'], $fresh );
		if ( ! $release || '' === $release['sha256'] || ( '' !== $last['new_version'] && version_compare( $release['version'], $last['new_version'], '<' ) ) ) {
			return null;
		}
		return $release;
	}

	public function deactivate() {
		$result = parent::deactivate();
		delete_option( self::LAST );
		return $result;
	}
}

/**
 * The license client, made once.
 *
 * @return PRONB_License_Client
 */
function pronb_license_client() {
	static $client = null;
	if ( null === $client ) {
		$client = new PRONB_License_Updates(
			array(
				'servers'     => array( PRONB_LICENSE_SERVER ),
				'public_keys' => pronb_license_public_keys(),
				'product'     => PRONB_LICENSE_PRODUCT,
				'file'        => PRONB_PLUGIN_FILE,
				'name'        => 'Professional Notebook',
				'get_url'     => PRONB_LICENSE_GET_URL,
				'option'      => 'pronb_license',
				// Get license: free licenses by email confirm link (server 1.3.0+). No
				// Buy a license yet: paid licenses start in 2028 with a WooCommerce product.
				'free_button' => true,
				'buy_button'  => false,
			)
		);
	}
	return $client;
}
pronb_license_client();

/** Whether this site holds a valid license, from the last signed answer (no request). */
function pronb_license_is_active() {
	return pronb_license_client()->is_active();
}

/**
 * Whether this site's license includes something: "updates" or "templates".
 * Licensed templates are not delivered yet; the built-in template packs stay
 * free for everyone and never need a license.
 */
function pronb_license_includes( $type ) {
	return pronb_license_client()->includes( $type );
}

/* ---------- WordPress admin: the License box ---------- */

/** Shown on the settings page, under the Notebook owner box. */
function pronb_render_license_box() {
	if ( ! current_user_can( 'manage_options' ) ) {
		return;
	}
	$links = array(
		'a' => array(
			'href'   => array(),
			'target' => array(),
			'rel'    => array(),
		),
	);
	?>
	<div id="pronb-license" style="margin: 20px 0;">
		<?php pronb_license_client()->render_box(); ?>
		<div style="max-width: 760px;">
			<p class="description"><?php esc_html_e( 'A license brings new versions of Professional Notebook to this site. The plugin keeps working without one. One license works on one site at a time: moving to a new domain, deactivate here first, then activate on the new site.', 'professional-notebook' ); ?></p>
			<p class="description"><?php esc_html_e( '"Lifetime updates" means updates for as long as Cielo Cloud offers them. Cielo Cloud may stop support or updates for Professional Notebook at its sole discretion, after giving license holders at least one year\'s notice. The plugin keeps working on your site either way.', 'professional-notebook' ); ?></p>
			<p>
				<?php
				/* translators: %s: link to the GitHub issues page */
				echo wp_kses( sprintf( __( 'Found a problem or have an idea? <a href="%s" target="_blank" rel="noopener">Report it on GitHub</a>. Anyone can, with or without a license.', 'professional-notebook' ), esc_url( PRONB_ISSUES_URL ) ), $links );
				?>
			</p>
		</div>
	</div>
	<?php
}

/* ---------- Plugins screen ---------- */

/** "Add license for updates" on the Plugins row while the site has no active license. */
add_filter( 'plugin_action_links_' . plugin_basename( PRONB_PLUGIN_FILE ), 'pronb_license_action_link' );
function pronb_license_action_link( $links ) {
	if ( current_user_can( 'manage_options' ) && ! pronb_license_is_active() ) {
		$links[] = '<a href="' . esc_url( admin_url( 'admin.php?page=professional-notebook#pronb-license' ) ) . '">' . esc_html__( 'Add license for updates', 'professional-notebook' ) . '</a>';
	}
	return $links;
}
