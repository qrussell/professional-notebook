<?php
/**
 * GitHub updater for Professional Notebook.
 *
 * Shipped only in the zips published as GitHub and GitLab releases, so sites
 * that installed Professional Notebook from there keep getting updates. New
 * versions are found on GitHub; downloading one needs a license (license.php). The
 * WordPress.org build (bin/build-zip.sh --wporg) leaves this file out.
 */

if ( ! defined( 'ABSPATH' ) ) {
    exit;
}

/**
 * ==============================================================================
 * GITHUB AUTOMATIC UPDATER
 * ==============================================================================
 */

// Define your GitHub repository (Format: username/repository-name)
define( 'PRONB_GITHUB_REPO', 'qrussell/professional-notebook' );

// Fills Plugins → View details (tabs, screenshots, banner, icon) from readme.txt and .wordpress-org/.
require_once __DIR__ . '/class-pronb-update-details.php';
PRONB_Update_Details::init();

// New versions are announced from GitHub; the download needs a license (includes/license.php).
require_once __DIR__ . '/license.php';

/**
 * 1. Check GitHub for new releases
 */
add_filter( 'pre_set_site_transient_update_plugins', 'pronb_check_for_github_updates' );
function pronb_check_for_github_updates( $transient ) {
    if ( ! is_object( $transient ) ) {
        return $transient;
    }

    $plugin_slug = plugin_basename( PRONB_PLUGIN_FILE );
    // WordPress only fills "checked" after wordpress.org answers. If that
    // request fails (firewall, outage), still check GitHub using our own header.
    if ( ! empty( $transient->checked[ $plugin_slug ] ) ) {
        $current_version = $transient->checked[ $plugin_slug ];
    } else {
        $header = get_file_data( PRONB_PLUGIN_FILE, array( 'Version' => 'Version' ) );
        $current_version = $header['Version'];
    }

    // Query the GitHub API for the latest release
    $github_api_url = 'https://api.github.com/repos/' . PRONB_GITHUB_REPO . '/releases/latest';
    $response = wp_remote_get( $github_api_url, array(
        'headers' => array(
            'Accept' => 'application/vnd.github.v3+json',
            'User-Agent' => 'WordPress/' . get_bloginfo( 'version' ) . '; ' . home_url()
        )
    ) );

    if ( is_wp_error( $response ) || wp_remote_retrieve_response_code( $response ) !== 200 ) {
        $GLOBALS['pronb_github_update_check_failed'] = true;
        // Keep the "View details" link even when GitHub can't be reached
        // (rate limits on shared hosting are common).
        return pronb_add_no_update_entry( $transient );
    }

    $release_data = json_decode( wp_remote_retrieve_body( $response ) );

    if ( empty( $release_data ) || empty( $release_data->tag_name ) ) {
        return pronb_add_no_update_entry( $transient );
    }

    if ( ! empty( $release_data ) && ! empty( $release_data->tag_name ) ) {
        // Remove the 'v' from the tag name if present (e.g., 'v1.1.2' becomes '1.1.2')
        $latest_version = ltrim( $release_data->tag_name, 'v' );

        // If the GitHub version is higher than our current installed version...
        if ( version_compare( $current_version, $latest_version, '<' ) ) {
            $plugin_info = new stdClass();
            $plugin_info->slug = current( explode( '/', $plugin_slug ) );
            $plugin_info->plugin = $plugin_slug;
            $plugin_info->new_version = $latest_version;
            $plugin_info->url = $release_data->html_url;
            $plugin_info->icons = PRONB_Update_Details::icons();

            // The download link comes from the license server, and only for a site
            // with an active license. Without one WordPress lists the update with
            // no "update now" link, and pronb_license_update_message() says why.
            $plugin_info->package = pronb_license_package( $latest_version );

            $transient->response[$plugin_slug] = $plugin_info;
            unset( $transient->no_update[ $plugin_slug ] );
        } else {
            // Up to date: listing the plugin under no_update gives its Plugins
            // row a "View details" link, as WordPress.org plugins have.
            unset( $transient->response[ $plugin_slug ] );
            $transient = pronb_add_no_update_entry( $transient, $latest_version );
        }
    }

    return $transient;
}

/**
 * Lists Professional Notebook under no_update in the update_plugins transient, unless
 * the transient already has an entry for it. WordPress shows the Plugins row's
 * "View details" link only for plugins that have such an entry.
 *
 * @param object      $transient Value of the update_plugins transient.
 * @param string|null $version   Latest known version; defaults to the installed one.
 * @return object
 */
function pronb_add_no_update_entry( $transient, $version = null ) {
    if ( ! is_object( $transient ) ) {
        return $transient;
    }
    $plugin_file = plugin_basename( PRONB_PLUGIN_FILE );
    if ( isset( $transient->response[ $plugin_file ] ) ) {
        return $transient;
    }
    if ( isset( $transient->no_update[ $plugin_file ] ) && null === $version ) {
        return $transient;
    }
    if ( null === $version ) {
        $header  = get_file_data( PRONB_PLUGIN_FILE, array( 'Version' => 'Version' ) );
        $version = $header['Version'];
    }
    if ( ! isset( $transient->no_update ) || ! is_array( $transient->no_update ) ) {
        $transient->no_update = array();
    }
    $transient->no_update[ $plugin_file ] = (object) array(
        'id'          => 'github.com/' . PRONB_GITHUB_REPO,
        'slug'        => dirname( $plugin_file ),
        'plugin'      => $plugin_file,
        'new_version' => $version,
        'url'         => 'https://professional-notebook.cielocloud.org/',
        'package'     => '',
        'icons'       => PRONB_Update_Details::icons(),
    );
    return $transient;
}

// Also when the transient is read: a saved transient from before this version,
// or one another updater rewrote, may lack the entry. No network request here.
add_filter( 'site_transient_update_plugins', 'pronb_add_no_update_entry' );

/**
 * 2. Populate the "View version details" modal with GitHub Release Notes
 */
// Late priority: other GitHub updaters (such as hub2wp) may also answer for this slug
// from their own cache; this plugin's own, current answer should be the one shown.
add_filter( 'plugins_api', 'pronb_github_plugin_info', 999, 3 );
function pronb_github_plugin_info( $res, $action, $args ) {
    // Leave every other plugins_api request (and other plugins' answers) untouched.
    if ( 'plugin_information' !== $action ) {
        return $res;
    }

    $plugin_slug = current( explode( '/', plugin_basename( PRONB_PLUGIN_FILE ) ) );

    if ( $plugin_slug !== $args->slug ) {
        return $res;
    }

    $github_api_url = 'https://api.github.com/repos/' . PRONB_GITHUB_REPO . '/releases/latest';
    $response = wp_remote_get( $github_api_url, array(
        'headers' => array(
            'Accept' => 'application/vnd.github.v3+json',
            'User-Agent' => 'WordPress/' . get_bloginfo( 'version' ) . '; ' . home_url()
        )
    ) );

    if ( is_wp_error( $response ) || wp_remote_retrieve_response_code( $response ) !== 200 ) {
        return $res;
    }

    $release_data = json_decode( wp_remote_retrieve_body( $response ) );

    $header  = get_file_data( PRONB_PLUGIN_FILE, array( 'requires' => 'Requires at least', 'requires_php' => 'Requires PHP' ) );
    $readme  = get_file_data( PRONB_PLUGIN_DIR . 'readme.txt', array( 'tested' => 'Tested up to' ) );
    $version = ltrim( $release_data->tag_name, 'v' );

    $res = new stdClass();
    // Fallback tabs. PRONB_Update_Details (priority 1000) replaces them with the
    // released readme.txt's Description, Installation, FAQ, Screenshots and Changelog.
    $res->name           = 'Professional Notebook';
    $res->slug           = $plugin_slug;
    $res->version        = $version;
    $res->author         = '<a href="https://cielocloud.org/">Cielo Cloud Plugins</a>';
    $res->author_profile = 'https://cielocloud.org/';
    $res->homepage       = 'https://professional-notebook.cielocloud.org/';
    $res->requires       = $header['requires'];
    $res->requires_php   = $header['requires_php'];
    // Like WordPress.org, "Tested up to: 7.1" covers every 7.1.x release.
    $res->tested         = ( 0 === strpos( get_bloginfo( 'version' ), $readme['tested'] . '.' ) ) ? get_bloginfo( 'version' ) : $readme['tested'];
    // WordPress shows "Last Updated: ... ago" from this. Give it the format WordPress.org
    // uses, and leave it out rather than show a wrong date if GitHub's is missing.
    $released = 0;
    foreach ( array( 'published_at', 'created_at' ) as $field ) {
        if ( ! $released && ! empty( $release_data->$field ) ) {
            $released = (int) strtotime( (string) $release_data->$field );
        }
    }
    if ( $released > 0 ) {
        $res->last_updated = gmdate( 'Y-m-d g:ia \\G\\M\\T', $released );
    }
    // Only the update check asks the license server; reuse its answer here.
    $updates             = get_site_transient( 'update_plugins' );
    $basename            = plugin_basename( PRONB_PLUGIN_FILE );
    $res->download_link  = ( is_object( $updates ) && isset( $updates->response[ $basename ]->package ) ) ? (string) $updates->response[ $basename ]->package : '';
    $res->icons          = array( '1x' => PRONB_PLUGIN_URL . 'assets/icon-192.png', '2x' => PRONB_PLUGIN_URL . 'assets/icon-512.png' );
    $res->sections       = array(
        'description' => '<p>' . esc_html__( 'A branded, private notebook a business hosts on its own website for its clients: workspaces, folders, notes, checklists, chore charts and recipes in an app your family can install on their phones.', 'professional-notebook' ) . '</p>'
            . '<p><a href="https://professional-notebook.cielocloud.org/">professional-notebook.cielocloud.org</a> &middot; <a href="https://professional-notebook.cielocloud.org/guide/">' . esc_html__( 'User Guide', 'professional-notebook' ) . '</a> &middot; <a href="https://cielocloud.org/">cielocloud.org</a></p>',
        /* translators: %s: version number */
        'changelog'   => '<h4>' . esc_html( sprintf( __( 'Version %s', 'professional-notebook' ), $version ) ) . '</h4>' . pronb_release_notes_html( (string) $release_data->body ),
    );

    return $res;
}

/**
 * GitHub release notes (Markdown) as simple HTML for the details popup:
 * headings, bullet lists, bold and links.
 */
function pronb_release_notes_html( $markdown ) {
    $html    = '';
    $in_list = false;
    foreach ( preg_split( '/\r?\n/', $markdown ) as $line ) {
        $line = trim( $line );
        $text = esc_html( preg_replace( '/^(#+|[-*])\s+/', '', $line ) );
        $text = preg_replace( '/\*\*(.+?)\*\*/', '<strong>$1</strong>', $text );
        $text = preg_replace_callback( '/\[([^\]]+)\]\((https?:[^)\s]+)\)/', function ( $m ) {
            return '<a href="' . esc_url( html_entity_decode( $m[2] ) ) . '">' . $m[1] . '</a>';
        }, $text );
        $is_item = (bool) preg_match( '/^[-*]\s+/', $line );
        if ( $in_list && ! $is_item ) {
            $html   .= '</ul>';
            $in_list = false;
        }
        if ( '' === $line ) {
            continue;
        } elseif ( preg_match( '/^#+\s+/', $line ) ) {
            $html .= '<h4>' . $text . '</h4>';
        } elseif ( $is_item ) {
            if ( ! $in_list ) {
                $html   .= '<ul>';
                $in_list = true;
            }
            $html .= '<li>' . $text . '</li>';
        } else {
            $html .= '<p>' . $text . '</p>';
        }
    }
    return $in_list ? $html . '</ul>' : $html;
}

/**
 * 3. "Check for updates" link on the Plugins page row.
 *
 * WordPress only asks GitHub every 12 hours, so this link lets an admin ask
 * right away. It clears WordPress's cached update data, runs the check, and
 * comes back to the Plugins page with a notice saying what it found.
 */
add_filter( 'plugin_row_meta', 'pronb_plugin_row_check_link', 10, 2 );
function pronb_plugin_row_check_link( $links, $file ) {
    if ( plugin_basename( PRONB_PLUGIN_FILE ) !== $file || ! current_user_can( 'update_plugins' ) ) {
        return $links;
    }
    $url = wp_nonce_url( self_admin_url( 'plugins.php?pronb_check_for_updates=1' ), 'pronb_check_for_updates' );
    $links[] = '<a href="' . esc_url( $url ) . '">' . esc_html__( 'Check for updates', 'professional-notebook' ) . '</a>';
    return $links;
}

add_action( 'admin_init', 'pronb_handle_check_for_updates' );
function pronb_handle_check_for_updates() {
    if ( empty( $_GET['pronb_check_for_updates'] ) ) {
        return;
    }
    if ( ! current_user_can( 'update_plugins' ) ) {
        wp_die( esc_html__( 'Sorry, you are not allowed to update plugins.', 'professional-notebook' ), 403 );
    }
    check_admin_referer( 'pronb_check_for_updates' );

    $GLOBALS['pronb_github_update_check_failed'] = false;
    $GLOBALS['pronb_license_check_failed']       = false;
    delete_site_transient( 'update_plugins' );
    wp_update_plugins();

    $basename = plugin_basename( PRONB_PLUGIN_FILE );
    $updates  = get_site_transient( 'update_plugins' );
    if ( ! empty( $GLOBALS['pronb_github_update_check_failed'] ) ) {
        $result = 'error';
    } elseif ( is_object( $updates ) && isset( $updates->response[ $basename ] ) ) {
        $result = empty( $updates->response[ $basename ]->package ) ? ( empty( $GLOBALS['pronb_license_check_failed'] ) ? 'nolicense' : 'licenseerror' ) : 'update';
    } else {
        $result = 'none';
    }

    wp_safe_redirect( add_query_arg( 'pronb_update_check', $result, self_admin_url( 'plugins.php' ) ) );
    exit;
}

add_action( 'admin_notices', 'pronb_check_for_updates_notice' );
add_action( 'network_admin_notices', 'pronb_check_for_updates_notice' );
function pronb_check_for_updates_notice() {
    if ( empty( $_GET['pronb_update_check'] ) || ! current_user_can( 'update_plugins' ) ) {
        return;
    }
    $result = sanitize_key( wp_unslash( $_GET['pronb_update_check'] ) );
    if ( 'update' === $result ) {
        $updates = get_site_transient( 'update_plugins' );
        $basename = plugin_basename( PRONB_PLUGIN_FILE );
        $version = isset( $updates->response[ $basename ]->new_version ) ? $updates->response[ $basename ]->new_version : '';
        /* translators: %s: new version number */
        $message = sprintf( __( 'Professional Notebook %s is available. Use "update now" below.', 'professional-notebook' ), $version );
        $class = 'notice-warning';
    } elseif ( 'nolicense' === $result ) {
        $updates = get_site_transient( 'update_plugins' );
        $basename = plugin_basename( PRONB_PLUGIN_FILE );
        $version = isset( $updates->response[ $basename ]->new_version ) ? $updates->response[ $basename ]->new_version : '';
        /* translators: %s: new version number */
        $message = sprintf( __( 'Professional Notebook %s is available. Add your license on the Professional Notebook settings page to get it.', 'professional-notebook' ), $version );
        $class = 'notice-warning';
    } elseif ( 'licenseerror' === $result ) {
        $message = __( 'A new version of Professional Notebook is available, but the license server could not be reached. Please try again later.', 'professional-notebook' );
        $class = 'notice-error';
    } elseif ( 'none' === $result ) {
        $data = get_file_data( PRONB_PLUGIN_FILE, array( 'Version' => 'Version' ) );
        /* translators: %s: installed version number */
        $message = sprintf( __( 'Professional Notebook is up to date (version %s).', 'professional-notebook' ), $data['Version'] );
        $class = 'notice-success';
    } elseif ( 'error' === $result ) {
        $message = __( 'Professional Notebook could not reach GitHub to check for updates. Please try again later.', 'professional-notebook' );
        $class = 'notice-error';
    } else {
        return;
    }
    echo '<div class="notice ' . esc_attr( $class ) . ' is-dismissible"><p>' . esc_html( $message ) . '</p></div>';
}
