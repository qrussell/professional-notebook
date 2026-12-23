<?php
/**
 * The installed app (Add to Home Screen, Install app): it opens the notebook page on the
 * plugin's own screen, never the website around it, whatever Page layout the site uses in
 * a browser.
 *
 * - The manifest's start address is the notebook page with ?pronb_app=1. That parameter
 *   makes the server use includes/app-screen.php and leave out the WordPress toolbar.
 * - A small script at the top of the page marks the installed app (html.pn-standalone) and,
 *   when an installed app opens the page inside the theme (an install from before this
 *   existed, a link without the parameter), moves it to the app screen.
 *
 * @package Professional_Notebook
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/** Whether this request asks for the installed app's screen. */
function pronb_is_installed_view() {
	// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- Only picks the page's layout.
	return ! empty( $_GET['pronb_app'] );
}

/** The page the installed app opens: the published page with the notebook, else App Login URL. */
function pronb_installed_app_page_url() {
	$page = pronb_find_app_page();
	return $page ? (string) get_permalink( $page ) : pronb_app_url();
}

/** Colour of the phone's status bar and the installed app's top bar: the brand accent. */
function pronb_app_bar_color() {
	$accent = (string) sanitize_hex_color( (string) pronb_get_brand()['accent'] );
	return '' !== $accent ? $accent : '#0f172a';
}

/** What /pronb-manifest.json answers. */
function pronb_manifest() {
	$url   = pronb_installed_app_page_url();
	$scope = (string) wp_parse_url( $url, PHP_URL_PATH );
	// The app itself, so the page can ask Chrome whether the install has finished (getInstalledRelatedApps).
	$origin = wp_parse_url( $url, PHP_URL_SCHEME ) . '://' . wp_parse_url( $url, PHP_URL_HOST );
	$port   = wp_parse_url( $url, PHP_URL_PORT );
	$origin = $port ? $origin . ':' . $port : $origin;
	return array(
		'id'               => 'professional-notebook-app-v1',
		'name'             => pronb_app_name(),
		'short_name'       => pronb_app_short_name(),
		'start_url'        => add_query_arg( 'pronb_app', '1', $url ),
		'scope'            => '' !== $scope ? $scope : '/',
		'display'          => 'standalone',
		'background_color' => '#f1f5f9',
		'theme_color'      => pronb_app_bar_color(),
		'related_applications' => array(
			array(
				'platform' => 'webapp',
				'url'      => home_url( '/pronb-manifest.json' ),
				'id'       => $origin . '/professional-notebook-app-v1',
			),
		),
		'icons'            => array_map(
			function ( $size ) {
				$icon = pronb_app_icon( $size );
				return array(
					'src'   => $icon[0],
					'sizes' => $icon[1] . 'x' . $icon[2],
					'type'  => $icon[3],
				);
			},
			array( 192, 512 )
		),
	);
}

add_action( 'wp_head', 'pronb_installed_app_head', 0 );
/** The manifest, the status bar colour and the script that recognises the installed app. */
function pronb_installed_app_head() {
	if ( ! pronb_is_app_page() ) {
		return;
	}
	$move = 'theme' === pronb_page_layout() && ! pronb_is_installed_view();
	wp_print_inline_script_tag(
		"(function () {
	if (!(navigator.standalone || (window.matchMedia && matchMedia('(display-mode: standalone)').matches))) return;
	document.documentElement.classList.add('pn-standalone');
	if (" . ( $move ? 'true' : 'false' ) . " && !/[?&]pronb_app=/.test(location.search)) {
		location.replace(location.pathname + location.search + (location.search ? '&' : '?') + 'pronb_app=1' + location.hash);
	}
})();"
	);
	echo '<link rel="manifest" href="' . esc_url( home_url( '/pronb-manifest.json' ) ) . '">' . "\n";
	echo '<meta name="theme-color" content="' . esc_attr( pronb_app_bar_color() ) . '">' . "\n";
}
