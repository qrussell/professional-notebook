<?php
/**
 * The notebook page in "App screen" layout: only the notebook, full width, with a small
 * link back to the site. Used by pronb_app_screen_template() instead of the theme's page
 * template. wp_head() and wp_footer() still run, so the app's scripts, the toolbar and
 * plugins that hook the page keep working.
 *
 * @package Professional_Notebook
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}
$pronb_brand  = function_exists( 'pronb_get_brand' ) ? pronb_get_brand() : array();
$pronb_accent = ! empty( $pronb_brand['accent'] ) ? sanitize_hex_color( $pronb_brand['accent'] ) : '';
?><!DOCTYPE html>
<html <?php language_attributes(); ?>>
<head>
<meta charset="<?php bloginfo( 'charset' ); ?>">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<?php wp_head(); ?>
<style id="pronb-app-screen-css">
	html, body.pronb-app-screen { margin: 0; padding: 0; background: #f1f5f9; }
	body.pronb-app-screen { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; color: #0f172a; min-height: 100vh; }
	.pronb-screen-back { display: block; max-width: 1080px; margin: 0 auto; padding: 8px 20px; padding-left: max(20px, env(safe-area-inset-left)); font-size: 13px; line-height: 1.4; }
	.pronb-screen-back a { color: #475569; text-decoration: none; }
	.pronb-screen-back a:hover, .pronb-screen-back a:focus { color: <?php echo esc_html( $pronb_accent ? $pronb_accent : '#0f766e' ); ?>; text-decoration: underline; }
	.pronb-screen-main { max-width: 1080px; margin: 0 auto; padding: 0 0 max(24px, env(safe-area-inset-bottom)); }
	body.pn-is-standalone .pronb-screen-back { display: none; }
	@media (display-mode: standalone) { .pronb-screen-back { display: none; } }
	@media print { .pronb-screen-back { display: none; } }
</style>
</head>
<body <?php body_class(); ?>>
<?php wp_body_open(); ?>
<nav class="pronb-screen-back" aria-label="<?php esc_attr_e( 'Website', 'professional-notebook' ); ?>">
	<a href="<?php echo esc_url( home_url( '/' ) ); ?>">&larr; <?php echo esc_html( get_bloginfo( 'name' ) ? get_bloginfo( 'name' ) : __( 'Website', 'professional-notebook' ) ); ?></a>
</nav>
<main class="pronb-screen-main" id="pronb-screen">
	<?php echo do_shortcode( '[professional_notebook_app]' ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- the shortcode escapes its own output. ?>
</main>
<?php wp_footer(); ?>
</body>
</html>
