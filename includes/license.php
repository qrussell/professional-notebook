<?php
/**
 * License for updates: Professional Notebook's side of it.
 *
 * Shipped only in the zips published as GitHub and GitLab releases; the
 * WordPress.org build (bin/build-zip.sh --wporg) leaves this file, cielo-license/
 * and cielo-license.json out. The plugin works the same with or without a
 * license: only updates need one.
 *
 * The work is done by the Cielo License SDK (cielo-license/, a copy of the one in
 * the Cielo License Server's repository, never edited here). The main plugin file
 * registers with it; the store's address, public key and product settings are in
 * cielo-license.json. The SDK follows the store's signed answers, checks each
 * zip's SHA-256, adds "Check for updates" to the Plugins row, and still finishes
 * an update the store allowed when the license server gives no answer.
 *
 * This file puts the License box on the plugin's own settings page, with the
 * terms and the GitHub issues link, and adds the Plugins row link to it.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

define( 'PRONB_ISSUES_URL', 'https://github.com/qrussell/professional-notebook/issues' );

/**
 * The SDK's client for this plugin, or null before plugins_loaded.
 *
 * @return Cielo_License_Client|null
 */
function pronb_license_client() {
	return cielo_license( 'professional-notebook' );
}

/** Whether this site holds a valid license, from the last signed answer (no request). */
function pronb_license_is_active() {
	$client = pronb_license_client();
	return $client && $client->is_active();
}

/* ---------- WordPress admin: the License box ---------- */

/** Shown on the settings page, under the Notebook owner box. */
function pronb_render_license_box() {
	$client = pronb_license_client();
	if ( ! $client || ! current_user_can( 'manage_options' ) ) {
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
		<?php $client->render_box(); ?>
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
		$links[] = '<a href="' . esc_url( pronb_settings_url( 'license', 'pronb-license' ) ) . '">' . esc_html__( 'Add license for updates', 'professional-notebook' ) . '</a>';
	}
	return $links;
}
