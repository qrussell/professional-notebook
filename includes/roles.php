<?php
/**
 * Site-level roles (Notebook Owner, Notebook Staff, Notebook Member), the
 * notebook owner, and keeping notebook-only users out of WordPress admin.
 *
 * Professional Notebook only: Family Notebook has no site-level roles.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * The plugin's WordPress roles and their capabilities.
 *
 * pronb_manage_notebook: the owner portal (branding, business profile, email texts).
 * pronb_manage_workspaces: shared workspaces and inviting clients to them.
 */
function pronb_role_definitions() {
	return array(
		'pronb_owner'  => array(
			'name' => 'Notebook Owner',
			'caps' => array(
				'read'                    => true,
				'pronb_manage_notebook'   => true,
				'pronb_manage_workspaces' => true,
				'upload_files'            => true,
			),
		),
		'pronb_staff'  => array(
			'name' => 'Notebook Staff',
			'caps' => array(
				'read'                    => true,
				'pronb_manage_workspaces' => true,
				// Logos, covers and their own contact card photo (1.1.0, #51); the portal
				// only accepts images they uploaded themselves (pronb_user_can_use_image).
				'upload_files'            => true,
			),
		),
		'pronb_member' => array(
			'name' => 'Notebook Member',
			'caps' => array( 'read' => true ),
		),
	);
}

/** Creates the roles (or brings their capabilities up to date) and lets administrators open the portal. */
function pronb_add_roles() {
	foreach ( pronb_role_definitions() as $slug => $def ) {
		$role = get_role( $slug );
		if ( ! $role ) {
			add_role( $slug, $def['name'], $def['caps'] );
			continue;
		}
		foreach ( $def['caps'] as $cap => $grant ) {
			if ( empty( $role->capabilities[ $cap ] ) ) {
				$role->add_cap( $cap, $grant );
			}
		}
	}
	$admin = get_role( 'administrator' );
	if ( $admin ) {
		$admin->add_cap( 'pronb_manage_notebook' );
		$admin->add_cap( 'pronb_manage_workspaces' );
	}
}

/** Shown on the Users screen in the site's language (the stored names are English). */
add_filter( 'editable_roles', 'pronb_translate_role_names' );
function pronb_translate_role_names( $roles ) {
	$names = array(
		'pronb_owner'  => __( 'Notebook Owner', 'professional-notebook' ),
		'pronb_staff'  => __( 'Notebook Staff', 'professional-notebook' ),
		'pronb_member' => __( 'Notebook Member', 'professional-notebook' ),
	);
	foreach ( $names as $slug => $name ) {
		if ( isset( $roles[ $slug ] ) ) {
			$roles[ $slug ]['name'] = $name;
		}
	}
	return $roles;
}

/** The notebook owner's user id (one per site), or 0 before the developer hands the notebook over. */
function pronb_notebook_owner_id() {
	return absint( get_option( 'pronb_owner_user_id', 0 ) );
}

/** True for the site's notebook owner: the stored owner, or anyone holding the Notebook Owner role. */
function pronb_is_notebook_owner( $user_id ) {
	$user_id = absint( $user_id );
	if ( ! $user_id ) {
		return false;
	}
	if ( pronb_notebook_owner_id() === $user_id ) {
		return true;
	}
	$user = get_userdata( $user_id );
	return $user && in_array( 'pronb_owner', (array) $user->roles, true );
}

/** True when every role a user has is one of the plugin's (or plain Subscriber), and at least one is ours. */
function pronb_user_is_notebook_only( $user ) {
	if ( ! $user || ! $user->ID || user_can( $user, 'manage_options' ) ) {
		return false;
	}
	$ours = false;
	foreach ( (array) $user->roles as $role ) {
		if ( 0 === strpos( $role, 'pronb_' ) ) {
			$ours = true;
		} elseif ( 'subscriber' !== $role ) {
			return false;
		}
	}
	return $ours;
}

/** The notebook app page (admin setting App Login URL), or the home page. */
function pronb_app_url() {
	$url = (string) get_option( 'pronb_app_login_url', '' );
	// Not set, or the site's front page (what the settings form used to fill in): use the page
	// that really shows the notebook when there is one.
	if ( '' === $url || in_array( pronb_app_page_url_key( $url ), array( pronb_app_page_url_key( home_url() ), pronb_app_page_url_key( site_url() ) ), true ) ) {
		$page = pronb_find_app_page();
		if ( $page ) {
			return (string) get_permalink( $page );
		}
	}
	return '' !== $url ? $url : home_url( '/' );
}

/**
 * Notebook owners, staff and members run everything from the app, so WordPress admin
 * sends them there. admin-ajax.php and admin-post.php keep working.
 */
add_action( 'admin_init', 'pronb_redirect_notebook_users_from_admin', 1 );
function pronb_redirect_notebook_users_from_admin() {
	if ( wp_doing_ajax() || wp_doing_cron() || ( defined( 'REST_REQUEST' ) && REST_REQUEST ) ) {
		return;
	}
	global $pagenow;
	if ( in_array( $pagenow, array( 'admin-ajax.php', 'admin-post.php', 'async-upload.php' ), true ) ) {
		return;
	}
	if ( ! pronb_user_is_notebook_only( wp_get_current_user() ) ) {
		return;
	}
	wp_safe_redirect( pronb_app_url() );
	exit;
}

/** After signing in, notebook-only users land in the app instead of their WordPress profile. */
add_filter( 'login_redirect', 'pronb_login_redirect', 10, 3 );
function pronb_login_redirect( $redirect_to, $requested, $user ) {
	if ( ! ( $user instanceof WP_User ) || ! pronb_user_is_notebook_only( $user ) ) {
		return $redirect_to;
	}
	// Keep a redirect to the front end (for example the app page with an invitation); replace one into admin.
	if ( '' === $requested || 0 === strpos( $requested, admin_url() ) ) {
		return pronb_app_url();
	}
	return $redirect_to;
}

/** Gives a user the Notebook Member role unless they already manage the notebook or its workspaces. */
function pronb_make_member( $user_id ) {
	$user = get_userdata( $user_id );
	if ( ! $user || user_can( $user, 'pronb_manage_workspaces' ) || in_array( 'pronb_member', (array) $user->roles, true ) ) {
		return;
	}
	$user->add_role( 'pronb_member' );
}

/** The current user's roles, rights and the app's brand, for the app (GET /me). */
function pronb_api_get_me() {
	$user = wp_get_current_user();
	$brand = pronb_get_brand();
	return rest_ensure_response(
		array(
			'id'                => $user->ID,
			'name'              => $user->display_name,
			'email'             => $user->user_email,
			'roles'             => array_values( array_filter( (array) $user->roles, function ( $r ) {
				return 0 === strpos( $r, 'pronb_' );
			} ) ),
			'can'               => array(
				'manage_notebook'   => current_user_can( 'pronb_manage_notebook' ),
				'manage_workspaces' => current_user_can( 'pronb_manage_workspaces' ),
			),
			'is_notebook_owner' => pronb_is_notebook_owner( $user->ID ),
			'brand'             => array(
				'app_name'   => pronb_app_name(),
				'short_name' => pronb_app_short_name(),
				'icon'       => pronb_app_icon_id() ? pronb_app_icon( 192 )[0] : '',
				'logo'       => pronb_image_url( $brand['logo_id'], 'medium' ),
				'accent'     => (string) $brand['accent'],
			),
			// The business's contact card, shown to everyone in shared workspaces.
			'owner_card'        => pronb_business_card(),
			// Setup wizard progress, for those who run the notebook.
			'setup'             => current_user_can( 'pronb_manage_notebook' ) ? pronb_get_setup() : null,
			'setup_password'    => (bool) get_user_meta( $user->ID, 'pronb_setup_done', true ),
		)
	);
}
