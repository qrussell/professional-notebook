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
			'suppress_filters' => true,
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
