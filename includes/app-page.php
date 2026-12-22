<?php
/**
 * The notebook page: the WordPress page that shows the app through the
 * [professional_notebook_app] shortcode.
 *
 * The settings page shows which page that is, and when there is none a
 * "Create the notebook page" button makes one and fills in App Login URL
 * (option pronb_app_login_url). The Plugins screen reminds administrators
 * until a published page has the shortcode.
 *
 * @package Professional_Notebook
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * The published page that shows the notebook, or null. Prefers the page at the
 * App Login URL when several pages have the shortcode.
 *
 * @return WP_Post|null
 */
function pronb_find_app_page() {
	$saved = (string) get_option( 'pronb_app_login_url', '' );
	if ( '' !== $saved ) {
		$id = url_to_postid( $saved );
		if ( $id ) {
			$post = get_post( $id );
			if ( $post && 'publish' === $post->post_status && has_shortcode( $post->post_content, 'professional_notebook_app' ) ) {
				return $post;
			}
		}
	}
	$pages = get_posts(
		array(
			'post_type'        => 'page',
			'post_status'      => 'publish',
			's'                => 'professional_notebook_app',
			'numberposts'      => 20,
			'orderby'          => 'ID',
			'order'            => 'ASC',
		)
	);
	foreach ( $pages as $page ) {
		if ( has_shortcode( $page->post_content, 'professional_notebook_app' ) ) {
			return $page;
		}
	}
	return null;
}

/** Normalised URL for comparing App Login URL with a page's address. */
function pronb_app_page_url_key( $url ) {
	return untrailingslashit( preg_replace( '#^https?://#', '', strtolower( (string) $url ) ) );
}

/** The "Notebook page" box at the top of the settings page. */
function pronb_render_app_page_box() {
	$page = pronb_find_app_page();
	// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- Only picks which notice to show after a redirect.
	$notice = isset( $_GET['pronb_page'] ) ? sanitize_key( wp_unslash( $_GET['pronb_page'] ) ) : '';
	?>
	<div class="card" id="pronb-app-page-box" style="max-width: 760px; margin: 20px 0;">
		<h2 class="title"><?php esc_html_e( 'Notebook page', 'professional-notebook' ); ?></h2>
		<?php if ( 'created' === $notice && $page ) : ?>
			<div class="notice notice-success inline"><p><?php esc_html_e( 'Notebook page created and App Login URL saved.', 'professional-notebook' ); ?></p></div>
		<?php elseif ( 'layout' === $notice ) : ?>
			<div class="notice notice-success inline"><p><?php esc_html_e( 'Page layout saved.', 'professional-notebook' ); ?></p></div>
		<?php elseif ( 'used' === $notice ) : ?>
			<div class="notice notice-success inline"><p><?php esc_html_e( 'App Login URL saved.', 'professional-notebook' ); ?></p></div>
		<?php endif; ?>
		<?php if ( $page ) : ?>
			<p>
				<?php
				echo wp_kses(
					sprintf(
						/* translators: %s: link to the page that shows the notebook */
						__( 'The notebook is shown on %s. Send people to this page to sign in.', 'professional-notebook' ),
						'<a href="' . esc_url( get_permalink( $page ) ) . '">' . esc_html( get_the_title( $page ) ? get_the_title( $page ) : get_permalink( $page ) ) . '</a>'
					),
					array( 'a' => array( 'href' => array() ) )
				);
				?>
				<a href="<?php echo esc_url( (string) get_edit_post_link( $page->ID ) ); ?>"><?php esc_html_e( 'Edit page', 'professional-notebook' ); ?></a>
			</p>
			<?php if ( pronb_app_page_url_key( get_option( 'pronb_app_login_url', '' ) ) !== pronb_app_page_url_key( get_permalink( $page ) ) ) : ?>
				<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
					<input type="hidden" name="action" value="pronb_app_page" />
					<input type="hidden" name="do" value="use" />
					<?php wp_nonce_field( 'pronb_app_page', 'pronb_page_nonce' ); ?>
					<p><?php esc_html_e( 'App Login URL below points somewhere else, so emails and sign-in links may not reach this page.', 'professional-notebook' ); ?></p>
					<?php submit_button( __( 'Use this page as App Login URL', 'professional-notebook' ), 'secondary', 'submit', false ); ?>
				</form>
			<?php endif; ?>
		<?php else : ?>
			<p><?php esc_html_e( 'The notebook needs a page on your site. Create one here, or add the shortcode below to any page and paste that page\'s address into App Login URL.', 'professional-notebook' ); ?></p>
			<p><code>[professional_notebook_app]</code></p>
			<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
				<input type="hidden" name="action" value="pronb_app_page" />
				<input type="hidden" name="do" value="create" />
				<?php wp_nonce_field( 'pronb_app_page', 'pronb_page_nonce' ); ?>
				<?php submit_button( __( 'Create the notebook page', 'professional-notebook' ), 'primary', 'submit', false ); ?>
			</form>
		<?php endif; ?>
		<hr />
		<?php pronb_render_page_layout_form(); ?>
	</div>
	<?php
}

add_action( 'admin_post_pronb_app_page', 'pronb_handle_app_page' );
/** Creates the notebook page, or points App Login URL at the one there is. */
function pronb_handle_app_page() {
	if ( ! current_user_can( 'manage_options' ) || ! current_user_can( 'publish_pages' ) ) {
		wp_die( esc_html__( 'You do not have permission to do this.', 'professional-notebook' ), 403 );
	}
	check_admin_referer( 'pronb_app_page', 'pronb_page_nonce' );
	$do   = isset( $_POST['do'] ) ? sanitize_key( wp_unslash( $_POST['do'] ) ) : '';
	$page = pronb_find_app_page();
	$back = admin_url( 'admin.php?page=professional-notebook' );

	if ( 'layout' === $do ) {
		$layout = isset( $_POST['pronb_page_layout'] ) ? sanitize_key( wp_unslash( $_POST['pronb_page_layout'] ) ) : '';
		if ( in_array( $layout, array( 'app', 'theme' ), true ) ) {
			update_option( 'pronb_page_layout', $layout );
		}
		wp_safe_redirect( add_query_arg( 'pronb_page', 'layout', $back ) . '#pronb-app-page-box' );
		exit;
	}

	if ( 'create' === $do && ! $page ) {
		$brand = function_exists( 'pronb_get_brand' ) ? pronb_get_brand() : array();
		$title = ! empty( $brand['app_name'] ) ? $brand['app_name'] : __( 'Notebook', 'professional-notebook' );
		$id    = wp_insert_post(
			array(
				'post_type'      => 'page',
				'post_status'    => 'publish',
				'post_title'     => $title,
				'post_content'   => "<!-- wp:shortcode -->\n[professional_notebook_app]\n<!-- /wp:shortcode -->",
				'comment_status' => 'closed',
				'ping_status'    => 'closed',
			),
			true
		);
		if ( is_wp_error( $id ) ) {
			wp_die( esc_html( $id->get_error_message() ) );
		}
		update_option( 'pronb_app_login_url', esc_url_raw( get_permalink( $id ) ) );
		wp_safe_redirect( add_query_arg( 'pronb_page', 'created', $back ) );
		exit;
	}
	if ( $page ) {
		update_option( 'pronb_app_login_url', esc_url_raw( get_permalink( $page ) ) );
		wp_safe_redirect( add_query_arg( 'pronb_page', 'used', $back ) );
		exit;
	}
	wp_safe_redirect( $back );
	exit;
}

add_action( 'admin_notices', 'pronb_app_page_notice' );
/** Reminds administrators on the Plugins screen until a page shows the notebook. */
function pronb_app_page_notice() {
	$screen = function_exists( 'get_current_screen' ) ? get_current_screen() : null;
	if ( ! $screen || 'plugins' !== $screen->id || ! current_user_can( 'manage_options' ) || pronb_find_app_page() ) {
		return;
	}
	printf(
		'<div class="notice notice-info"><p>%s <a href="%s">%s</a></p></div>',
		esc_html__( 'Professional Notebook is active. Add it to a page so people can open it.', 'professional-notebook' ),
		esc_url( admin_url( 'admin.php?page=professional-notebook#pronb-app-page-box' ) ),
		esc_html__( 'Create the notebook page', 'professional-notebook' )
	);
}

/**
 * How the notebook page is laid out: 'app' shows only the notebook, full width, with a small
 * link back to the site (no theme header, page title or footer); 'theme' keeps the theme's
 * page around it. New sites start with 'app'; sites that already had a notebook page when
 * this setting arrived keep 'theme' until someone switches.
 *
 * @return string 'app' or 'theme'.
 */
function pronb_page_layout() {
	$layout = get_option( 'pronb_page_layout', '' );
	if ( 'app' !== $layout && 'theme' !== $layout ) {
		$layout = '' !== (string) get_option( 'pronb_app_login_url', '' ) && pronb_find_app_page() ? 'theme' : 'app';
		update_option( 'pronb_page_layout', $layout );
	}
	/**
	 * Filters the notebook page layout.
	 *
	 * @param string $layout 'app' or 'theme'.
	 */
	$layout = apply_filters( 'pronb_page_layout', $layout );
	return 'theme' === $layout ? 'theme' : 'app';
}

add_filter( 'template_include', 'pronb_app_screen_template', 99 );
/** Serves the notebook page with the plugin's own screen when the layout is 'app'. */
function pronb_app_screen_template( $template ) {
	if ( function_exists( 'pronb_is_app_page' ) && pronb_is_app_page() && ( 'app' === pronb_page_layout() || pronb_is_installed_view() ) ) {
		return PRONB_PLUGIN_DIR . 'includes/app-screen.php';
	}
	return $template;
}

add_filter( 'body_class', 'pronb_app_screen_body_class' );
function pronb_app_screen_body_class( $classes ) {
	if ( function_exists( 'pronb_is_app_page' ) && pronb_is_app_page() && ( 'app' === pronb_page_layout() || pronb_is_installed_view() ) ) {
		$classes[] = 'pronb-app-screen';
	}
	return $classes;
}

/** The layout choice in the Notebook page box. */
function pronb_render_page_layout_form() {
	$layout = pronb_page_layout();
	?>
	<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" id="pronb-page-layout">
		<input type="hidden" name="action" value="pronb_app_page" />
		<input type="hidden" name="do" value="layout" />
		<?php wp_nonce_field( 'pronb_app_page', 'pronb_page_nonce' ); ?>
		<fieldset>
			<legend style="font-weight: 600; margin-bottom: 6px;"><?php esc_html_e( 'Page layout', 'professional-notebook' ); ?></legend>
			<label style="display: block; margin-bottom: 6px;">
				<input type="radio" name="pronb_page_layout" value="app" <?php checked( 'app', $layout ); ?> />
				<?php esc_html_e( 'App screen (recommended): only the notebook, full width, with a small link back to your site', 'professional-notebook' ); ?>
			</label>
			<label style="display: block; margin-bottom: 6px;">
				<input type="radio" name="pronb_page_layout" value="theme" <?php checked( 'theme', $layout ); ?> />
				<?php esc_html_e( 'Inside my theme: your site\'s menu, page title and footer around the notebook (the installed app still shows only the notebook)', 'professional-notebook' ); ?>
			</label>
		</fieldset>
		<?php submit_button( __( 'Save layout', 'professional-notebook' ), 'secondary', 'submit', false ); ?>
	</form>
	<?php
}
