<?php
/**
 * Plugin Name:       Professional Notebook
 * Plugin URI:        https://pro-notebook.cielocloud.org/
 * Description:       A branded, private notebook a business hosts on its own website for its clients: shared workspaces, notes, checklists and an installable app.
 * Version:           1.0.0-rc.1
 * Requires at least: 6.2
 * Requires PHP:      7.4
 * Author:            Cielo Cloud Plugins
 * Author URI:        https://cielocloud.org/
 * License:           GPLv2 or later
 * License URI:       https://www.gnu.org/licenses/gpl-2.0.html
 * Text Domain:       professional-notebook
 * Domain Path:       /languages
 * Update URI:        https://pro-notebook.cielocloud.org/
 */

if ( ! defined( 'ABSPATH' ) ) {
    exit; // Exit if accessed directly.
}

define( 'PRONB_PLUGIN_FILE', __FILE__ );
define( 'PRONB_PLUGIN_DIR', plugin_dir_path( __FILE__ ) );
define( 'PRONB_PLUGIN_URL', plugin_dir_url( __FILE__ ) );

require_once PRONB_PLUGIN_DIR . 'includes/roles.php';
require_once PRONB_PLUGIN_DIR . 'includes/invites.php';
require_once PRONB_PLUGIN_DIR . 'includes/limits.php';
require_once PRONB_PLUGIN_DIR . 'includes/hardening.php';
require_once PRONB_PLUGIN_DIR . 'includes/access.php';
require_once PRONB_PLUGIN_DIR . 'includes/template-packs.php';
require_once PRONB_PLUGIN_DIR . 'includes/announcements.php';
require_once PRONB_PLUGIN_DIR . 'includes/consent.php';
require_once PRONB_PLUGIN_DIR . 'includes/usage.php';
require_once PRONB_PLUGIN_DIR . 'includes/owner-handoff.php';
require_once PRONB_PLUGIN_DIR . 'includes/app-page.php';
require_once PRONB_PLUGIN_DIR . 'includes/portal.php';
require_once PRONB_PLUGIN_DIR . 'includes/app-data.php';

/**
 * 1. The WordPress toolbar on the Professional Notebook page.
 *
 * Subscribers and anyone whose roles are all outside WordPress's editing roles
 * never see it there. For Administrators, Editors, Authors and Contributors the
 * site owner picks Show, Show on desktop only (hidden on phones) or Hide under
 * Professional Notebook settings. Everywhere else WordPress decides, as usual.
 */
function pronb_toolbar_roles() {
    return array(
        'administrator' => __( 'Administrators', 'professional-notebook' ),
        'editor'        => __( 'Editors', 'professional-notebook' ),
        'author'        => __( 'Authors', 'professional-notebook' ),
        'contributor'   => __( 'Contributors', 'professional-notebook' ),
    );
}

function pronb_toolbar_choices() {
    return array(
        'show'    => __( 'Show', 'professional-notebook' ),
        'desktop' => __( 'Show on desktop only (hidden on phones)', 'professional-notebook' ),
        'hide'    => __( 'Hide', 'professional-notebook' ),
    );
}

/** Saved choice per editing role, with "desktop" as the default. */
function pronb_toolbar_settings() {
    $saved    = get_option( 'pronb_toolbar_roles', array() );
    $saved    = is_array( $saved ) ? $saved : array();
    $settings = array();
    foreach ( array_keys( pronb_toolbar_roles() ) as $role ) {
        $settings[ $role ] = ( isset( $saved[ $role ] ) && isset( pronb_toolbar_choices()[ $saved[ $role ] ] ) ) ? $saved[ $role ] : 'desktop';
    }
    return $settings;
}

function pronb_sanitize_toolbar_roles( $value ) {
    $value = is_array( $value ) ? $value : array();
    $clean = array();
    foreach ( array_keys( pronb_toolbar_roles() ) as $role ) {
        $choice         = isset( $value[ $role ] ) ? sanitize_key( $value[ $role ] ) : 'desktop';
        $clean[ $role ] = isset( pronb_toolbar_choices()[ $choice ] ) ? $choice : 'desktop';
    }
    return $clean;
}

/**
 * How the toolbar behaves for the current user on the app page: show, desktop or hide.
 * A user with several editing roles gets the most visible of their roles' choices.
 */
function pronb_toolbar_mode() {
    $user     = wp_get_current_user();
    $settings = pronb_toolbar_settings();
    $roles    = (array) $user->roles;
    if ( is_super_admin( $user->ID ) ) {
        $roles[] = 'administrator';
    }
    $rank = array( 'hide' => 0, 'desktop' => 1, 'show' => 2 );
    $mode = 'hide';
    foreach ( $roles as $role ) {
        if ( isset( $settings[ $role ] ) && $rank[ $settings[ $role ] ] > $rank[ $mode ] ) {
            $mode = $settings[ $role ];
        }
    }
    /**
     * Filters how the toolbar behaves for this user on the Professional Notebook page.
     *
     * @param string  $mode 'show', 'desktop' (hidden on phones) or 'hide'.
     * @param WP_User $user The current user.
     */
    $mode = apply_filters( 'pronb_toolbar_mode', $mode, $user );
    return isset( $rank[ $mode ] ) ? $mode : 'hide';
}

add_filter( 'show_admin_bar', 'pronb_hide_admin_bar' );
function pronb_hide_admin_bar( $show ) {
    if ( ! $show || is_admin() || ! is_user_logged_in() || ! pronb_is_app_page() ) {
        return $show;
    }
    return 'hide' === pronb_toolbar_mode() ? false : $show;
}

// "Show on desktop only": hide the toolbar on phone-sized screens with CSS, so
// it also works when the page is served from a cache.
add_action( 'wp_enqueue_scripts', 'pronb_toolbar_phone_css', 20 );
function pronb_toolbar_phone_css() {
    if ( ! is_user_logged_in() || ! pronb_is_app_page() || ! is_admin_bar_showing() || 'desktop' !== pronb_toolbar_mode() ) {
        return;
    }
    wp_add_inline_style( 'pronb-app-shell', '@media screen and (max-width: 600px) { #wpadminbar { display: none !important; } html { margin-top: 0 !important; } body.admin-bar { --wp-admin--admin-bar--height: 0px; } }' );
}

/**
 * Whether the current front-end request shows the Professional Notebook app page.
 */
function pronb_is_app_page() {
    if ( ! is_singular() ) {
        return false;
    }
    $post = get_queried_object();
    return $post instanceof WP_Post && has_shortcode( $post->post_content, 'professional_notebook_app' );
}

/**
 * 2. Register Custom Post Type for Note Pages
 */
add_action( 'init', 'pronb_register_cpts' );
function pronb_register_cpts() {
    register_post_type( 'pronb_note_page', [
        'labels'      => [
            'name'          => __('Note Pages', 'professional-notebook'),
            'singular_name' => __('Note Page', 'professional-notebook'),
        ],
        // Notes are private family data. They are only served through the
        // professional-notebook/v1 endpoints, which check workspace membership.
        'public'              => false,
        'publicly_queryable'  => false,
        'exclude_from_search' => true,
        'show_ui'             => true,
        'show_in_nav_menus'   => false,
        'has_archive'         => false,
        'show_in_rest'        => false,
        'supports'            => [ 'title', 'editor', 'page-attributes' ],
    ]);
    // Register the Global Template Library Post Type
    register_post_type( 'pronb_template', [
        'public'      => false,
        'show_ui'     => true,
        'label'       => __('Templates', 'professional-notebook'),
        'supports'    => [ 'title', 'editor' ]
    ]);
}

/**
 * 3. Security Helper
 */
function pronb_is_user_authorized_for_workspace( $workspace_id ) {
    return null !== pronb_get_workspace_role( $workspace_id );
}

/**
 * Role helpers. Roles: owner > organizer > user > contributor > viewer.
 * The app shows them as Workspace owner, Manager, Editor, Contributor and Viewer.
 */
function pronb_allowed_roles() {
    return [ 'owner', 'organizer', 'user', 'contributor', 'viewer' ];
}

/** The role as stored in the members table, with no adjustments (null if not a member). */
function pronb_get_stored_workspace_role( $workspace_id, $user_id = null ) {
    global $wpdb;
    $user_id = (int) ( $user_id ?: get_current_user_id() );
    $workspace_id = (int) $workspace_id;
    if ( ! $user_id || ! $workspace_id ) return null;
    // Several permission checks run per request: keep each answer until a members row changes.
    $key = $workspace_id . ':' . $user_id;
    if ( ! isset( $GLOBALS['pronb_member_roles'] ) ) $GLOBALS['pronb_member_roles'] = [];
    if ( ! array_key_exists( $key, $GLOBALS['pronb_member_roles'] ) ) {
        $role = $wpdb->get_var( $wpdb->prepare(
            "SELECT app_role FROM {$wpdb->prefix}pronb_workspace_members WHERE workspace_id = %d AND user_id = %d",
            $workspace_id,
            $user_id
        ) );
        $GLOBALS['pronb_member_roles'][ $key ] = $role ? (string) $role : null;
    }
    return $GLOBALS['pronb_member_roles'][ $key ];
}

/** Forget the cached roles (pronb_get_stored_workspace_role) for this request. */
function pronb_forget_member_roles() {
    $GLOBALS['pronb_member_roles'] = [];
}

/**
 * Any write to the members table (insert, update, delete, from any file) clears the
 * cached roles, so a role change is seen at once in the same request.
 */
add_filter( 'query', 'pronb_watch_member_writes' );
function pronb_watch_member_writes( $query ) {
    if ( ! empty( $GLOBALS['pronb_member_roles'] ) && false !== stripos( $query, 'pronb_workspace_members' ) && ! preg_match( '/^\s*SELECT\b/i', $query ) ) {
        $GLOBALS['pronb_member_roles'] = [];
    }
    return $query;
}

/** kind and archived of a workspace (null if it doesn't exist), cached for the request. */
function pronb_workspace_state( $workspace_id ) {
    global $wpdb;
    $workspace_id = (int) $workspace_id;
    if ( ! isset( $GLOBALS['pronb_ws_state'] ) ) $GLOBALS['pronb_ws_state'] = [];
    if ( ! array_key_exists( $workspace_id, $GLOBALS['pronb_ws_state'] ) ) {
        $row = $wpdb->get_row( $wpdb->prepare( "SELECT kind, archived FROM {$wpdb->prefix}pronb_workspaces WHERE id = %d", $workspace_id ) );
        $GLOBALS['pronb_ws_state'][ $workspace_id ] = $row ? [ 'kind' => (string) $row->kind, 'archived' => (bool) $row->archived ] : null;
    }
    return $GLOBALS['pronb_ws_state'][ $workspace_id ];
}

/** Forget the cached state after a workspace changes (kind, archived, deleted). */
function pronb_forget_workspace_state( $workspace_id = null ) {
    if ( null === $workspace_id ) {
        $GLOBALS['pronb_ws_state'] = [];
    } else {
        unset( $GLOBALS['pronb_ws_state'][ (int) $workspace_id ] );
    }
}

/**
 * The role a user really has in a workspace (null = no access). In shared workspaces:
 * - Workspace owner and Manager count only while the account still runs the notebook
 *   (pronb_manage_workspaces), so a former owner or former staff member loses access
 *   even if a members row was left behind.
 * - In an archived workspace everyone else reads only (Viewer).
 */
function pronb_get_workspace_role( $workspace_id, $user_id = null ) {
    $user_id = $user_id ?: get_current_user_id();
    $role    = pronb_get_stored_workspace_role( $workspace_id, $user_id );
    if ( null === $role ) return null;
    $state   = pronb_workspace_state( $workspace_id );
    if ( ! $state || 'shared' !== $state['kind'] ) return $role;
    if ( in_array( $role, [ 'owner', 'organizer' ], true ) ) {
        return user_can( $user_id, 'pronb_manage_workspaces' ) ? $role : null;
    }
    return $state['archived'] ? 'viewer' : $role;
}

/** Owners, organizers and users can change notes. Viewers are read-only. */
function pronb_user_can_edit_workspace( $workspace_id ) {
    return in_array( pronb_get_workspace_role( $workspace_id ), [ 'owner', 'organizer', 'user' ], true );
}

/** Contributors can tick checklists, chore charts and recipe ingredients, and change nothing else. */
function pronb_user_can_tick_workspace( $workspace_id ) {
    return in_array( pronb_get_workspace_role( $workspace_id ), [ 'owner', 'organizer', 'user', 'contributor' ], true );
}

/**
 * Applies a contributor's save to the stored note: only the ticks (checklist and recipe
 * "completed", chore chart "days") are copied from what they sent, matched by page,
 * block and item id. Everything else stays as stored, whatever the request contained.
 */
function pronb_apply_ticks( $stored, $sent ) {
    if ( ! is_array( $stored ) || ! is_array( $sent ) ) return $stored;
    $sent_blocks = [];
    foreach ( (array) ( $sent['tabs'] ?? [] ) as $tab ) {
        if ( ! is_array( $tab ) ) continue;
        foreach ( (array) ( $tab['blocks'] ?? [] ) as $block ) {
            if ( is_array( $block ) && isset( $block['id'] ) && is_scalar( $block['id'] ) ) $sent_blocks[ (string) $block['id'] ] = $block;
        }
    }
    $by_id = function ( $list ) {
        $out = [];
        foreach ( (array) $list as $row ) {
            if ( is_array( $row ) && isset( $row['id'] ) && is_scalar( $row['id'] ) ) $out[ (string) $row['id'] ] = $row;
        }
        return $out;
    };
    if ( empty( $stored['tabs'] ) || ! is_array( $stored['tabs'] ) ) return $stored;
    foreach ( $stored['tabs'] as $t => $tab ) {
        if ( empty( $tab['blocks'] ) || ! is_array( $tab['blocks'] ) ) continue;
        foreach ( $tab['blocks'] as $b => $block ) {
            $id = isset( $block['id'] ) && is_scalar( $block['id'] ) ? (string) $block['id'] : null;
            if ( null === $id || ! isset( $sent_blocks[ $id ] ) || ( $sent_blocks[ $id ]['type'] ?? '' ) !== ( $block['type'] ?? '' ) ) continue;
            $in = $sent_blocks[ $id ];
            $list = [ 'checklist' => 'items', 'recipe-prep' => 'ingredients', 'chore-chart' => 'rows' ][ $block['type'] ?? '' ] ?? null;
            if ( ! $list || empty( $block[ $list ] ) || ! is_array( $block[ $list ] ) ) continue;
            $sent_rows = $by_id( $in[ $list ] ?? [] );
            foreach ( $block[ $list ] as $r => $row ) {
                $rid = isset( $row['id'] ) && is_scalar( $row['id'] ) ? (string) $row['id'] : null;
                if ( null === $rid || ! isset( $sent_rows[ $rid ] ) ) continue;
                $new = $sent_rows[ $rid ];
                if ( 'chore-chart' === $block['type'] ) {
                    if ( ! isset( $new['days'] ) || ! is_array( $new['days'] ) || ! isset( $row['days'] ) || ! is_array( $row['days'] ) ) continue;
                    foreach ( array_keys( $row['days'] ) as $d ) {
                        if ( array_key_exists( $d, $new['days'] ) ) $stored['tabs'][ $t ]['blocks'][ $b ][ $list ][ $r ]['days'][ $d ] = (bool) $new['days'][ $d ];
                    }
                } elseif ( array_key_exists( 'completed', $new ) ) {
                    $stored['tabs'][ $t ]['blocks'][ $b ][ $list ][ $r ]['completed'] = (bool) $new['completed'];
                }
            }
        }
    }
    return $stored;
}

/** Owners and organizers can manage members. */
function pronb_user_can_manage_workspace( $workspace_id ) {
    return in_array( pronb_get_workspace_role( $workspace_id ), [ 'owner', 'organizer' ], true );
}

function pronb_count_workspace_owners( $workspace_id ) {
    global $wpdb;
    return (int) $wpdb->get_var( $wpdb->prepare(
        "SELECT COUNT(*) FROM {$wpdb->prefix}pronb_workspace_members WHERE workspace_id = %d AND app_role = 'owner'",
        $workspace_id
    ) );
}

/** Workspace id of a note, or 0 if the id isn't a Professional Notebook note. */
function pronb_get_note_workspace_id( $note_id ) {
    $post = get_post( $note_id );
    // Notes in the trash belong to no workspace until restored (includes/trash.php).
    if ( ! $post || 'pronb_note_page' !== $post->post_type || 'trash' === $post->post_status ) return 0;
    return intval( get_post_meta( $note_id, '_pronb_workspace_id', true ) );
}

/** A parent must be 0 (top level) or a note in the same workspace. */
function pronb_is_valid_parent( $parent_id, $workspace_id ) {
    $parent_id = intval( $parent_id );
    return 0 === $parent_id || pronb_get_note_workspace_id( $parent_id ) === intval( $workspace_id );
}

/**
 * Stored in the join_code column. Used by invite links (includes/invite-links.php)
 * only while a workspace's link is on; email invitations use single-use tokens.
 */
function pronb_generate_join_code() {
    return strtoupper( wp_generate_password( 10, false, false ) );
}

function pronb_forbidden( $message = '' ) {
    return new WP_Error( 'forbidden', $message ?: __( 'Unauthorized', 'professional-notebook' ), [ 'status' => 403 ] );
}

// Note content cleaning, search and built-in templates.
require_once PRONB_PLUGIN_DIR . 'includes/blocks.php';
require_once PRONB_PLUGIN_DIR . 'includes/note-templates.php';
require_once PRONB_PLUGIN_DIR . 'includes/dates.php';
require_once PRONB_PLUGIN_DIR . 'includes/comments.php';
require_once PRONB_PLUGIN_DIR . 'includes/comment-settings.php';
require_once PRONB_PLUGIN_DIR . 'includes/portal-settings.php';
require_once PRONB_PLUGIN_DIR . 'includes/email-alerts.php';
require_once PRONB_PLUGIN_DIR . 'includes/invite-links.php';
require_once PRONB_PLUGIN_DIR . 'includes/workspace-card.php';
require_once PRONB_PLUGIN_DIR . 'includes/media.php';
require_once PRONB_PLUGIN_DIR . 'includes/trash.php';
require_once PRONB_PLUGIN_DIR . 'includes/backup.php';
require_once PRONB_PLUGIN_DIR . 'includes/site-health.php';
require_once PRONB_PLUGIN_DIR . 'includes/activity.php';
require_once PRONB_PLUGIN_DIR . 'includes/privacy.php';
require_once PRONB_PLUGIN_DIR . 'includes/staff-tools.php';
require_once PRONB_PLUGIN_DIR . 'includes/sign-in.php';

/**
 * Note content as stored JSON: sanitize, encode, slash for wp_insert_post.
 *
 * The JSON_HEX_* flags store < > & ' " as \u003C-style escapes. Without them,
 * wp_insert_post runs kses over post_content for users without unfiltered_html
 * (every non-admin) and mangles the HTML inside the JSON, corrupting the note.
 */
function pronb_encode_note_content( $content ) {
    if ( is_string( $content ) && '' === trim( $content ) ) {
        $content = [];
    } elseif ( is_string( $content ) ) {
        $decoded = json_decode( $content, true );
        $content = ( JSON_ERROR_NONE === json_last_error() ) ? $decoded : [ [ 'id' => uniqid( 'blk_' ), 'type' => 'rich-text', 'content' => $content ] ];
    }
    $flags = JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT;
    return wp_slash( wp_json_encode( pronb_sanitize_note_content( $content ), $flags ) );
}

function pronb_set_html_mail_content_type() {
    return 'text/html';
}

/**
 * 4. Enqueue React App Scripts
 */
add_action( 'wp_enqueue_scripts', 'pronb_enqueue_react_app' );
function pronb_enqueue_react_app() {
    global $post;
    if ( is_a( $post, 'WP_Post' ) && has_shortcode( $post->post_content, 'professional_notebook_app' ) ) {
        $version = get_file_data( PRONB_PLUGIN_FILE, array( 'Version' => 'Version' ) )['Version'];
        wp_enqueue_style( 'pronb-app-shell', PRONB_PLUGIN_URL . 'assets/css/app-shell.css', array(), $version );
    }
    if ( is_a( $post, 'WP_Post' ) && has_shortcode( $post->post_content, 'professional_notebook_app' ) && is_user_logged_in() ) {
        $script_path = PRONB_PLUGIN_DIR . 'build/index.js';
        $asset_file  = PRONB_PLUGIN_DIR . 'build/index.asset.php';
        if ( file_exists( $script_path ) && file_exists( $asset_file ) ) {
            $asset = require( $asset_file );
            pronb_register_jsx_runtime();
            wp_enqueue_script( 'professional-notebook-app', PRONB_PLUGIN_URL . 'build/index.js', $asset['dependencies'], $asset['version'], true );
            wp_set_script_translations( 'professional-notebook-app', 'professional-notebook', PRONB_PLUGIN_DIR . 'languages' );
            wp_localize_script( 'professional-notebook-app', 'pronbAppConfig', [
                'rootUrl'   => esc_url_raw( rest_url() ),
                'nonce'     => wp_create_nonce( 'wp_rest' ),
                'siteUrl'   => site_url(),
                'pluginUrl' => PRONB_PLUGIN_URL,
                'appName'   => pronb_app_name(),
                'appIcon'   => pronb_app_icon_id() ? pronb_app_icon( 192 )[0] : '',
                'currentUser' => [ 'id' => get_current_user_id(), 'name' => wp_get_current_user()->display_name ],
                'emailAlerts' => pronb_email_alerts_enabled(),
                'mediaUrl'  => home_url( '/' ),
                'mediaEnabled' => pronb_media_enabled() ? '1' : '0',
                'disabledBlocks' => pronb_disabled_blocks(),
                'startOfWeek' => (int) get_option( 'start_of_week', 0 ),
                // Where the split-off parts of the app load from, and their files for the offline copy.
                'buildUrl'  => PRONB_PLUGIN_URL . 'build/',
                'chunks'    => pronb_app_chunk_urls(),
                'offline'   => [
                    'enabled' => pronb_offline_enabled(),
                    'notice'  => pronb_offline_notice(),
                    'scope'   => get_current_blog_id() . '-' . get_current_user_id(),
                ],
            ]);
            // The signed-in person, their workspaces and home data, so the first screen needs no REST call.
            $preload = pronb_app_preload_script();
            if ( '' !== $preload ) {
                wp_add_inline_script( 'professional-notebook-app', $preload, 'before' );
            }
        }
    }
}

/**
 * 5. Register REST API Endpoints
 */
add_action( 'rest_api_init', 'pronb_register_api_endpoints' );
function pronb_register_api_endpoints() {
    register_rest_route( 'professional-notebook/v1', '/workspaces', ['methods' => 'GET', 'callback' => 'pronb_api_get_workspaces', 'permission_callback' => 'is_user_logged_in']);
    register_rest_route( 'professional-notebook/v1', '/workspaces/create', ['methods' => 'POST', 'callback' => 'pronb_api_create_workspace', 'permission_callback' => 'is_user_logged_in']);
    register_rest_route( 'professional-notebook/v1', '/notes', ['methods' => 'GET', 'callback' => 'pronb_api_get_notes', 'permission_callback' => 'is_user_logged_in']);
    register_rest_route( 'professional-notebook/v1', '/notes/create', ['methods' => 'POST', 'callback' => 'pronb_api_create_note', 'permission_callback' => 'is_user_logged_in']);
    register_rest_route( 'professional-notebook/v1', '/notes/(?P<id>\d+)', [
        ['methods' => 'GET', 'callback' => 'pronb_api_get_single_note', 'permission_callback' => 'is_user_logged_in'],
        ['methods' => 'PUT', 'callback' => 'pronb_api_update_note', 'permission_callback' => 'is_user_logged_in'],
        ['methods' => 'DELETE', 'callback' => 'pronb_api_delete_note', 'permission_callback' => 'is_user_logged_in']
    ]);
    register_rest_route( 'professional-notebook/v1', '/export/(?P<id>\d+)', ['methods' => 'GET', 'callback' => 'pronb_api_export_template', 'permission_callback' => 'is_user_logged_in']);
    register_rest_route( 'professional-notebook/v1', '/import', ['methods' => 'POST', 'callback' => 'pronb_api_import_template', 'permission_callback' => 'is_user_logged_in']);
    register_rest_route( 'professional-notebook/v1', '/notes/(?P<id>\d+)/comments', [['methods' => 'GET', 'callback' => 'pronb_api_get_comments', 'permission_callback' => 'is_user_logged_in'], ['methods' => 'POST', 'callback' => 'pronb_api_add_comment', 'permission_callback' => 'is_user_logged_in']]);
    register_rest_route( 'professional-notebook/v1', '/comments/(?P<id>\d+)', [['methods' => 'PUT', 'callback' => 'pronb_api_edit_comment', 'permission_callback' => 'is_user_logged_in'], ['methods' => 'DELETE', 'callback' => 'pronb_api_delete_comment', 'permission_callback' => 'is_user_logged_in']]);
    register_rest_route( 'professional-notebook/v1', '/me/email-prefs', [['methods' => 'GET', 'callback' => 'pronb_api_get_email_prefs', 'permission_callback' => 'is_user_logged_in'], ['methods' => 'PUT', 'callback' => 'pronb_api_save_email_prefs', 'permission_callback' => 'is_user_logged_in']]);
    register_rest_route( 'professional-notebook/v1', '/workspaces/(?P<id>\d+)/invite', [['methods' => 'GET', 'callback' => 'pronb_api_get_invite', 'permission_callback' => 'is_user_logged_in'], ['methods' => 'PUT', 'callback' => 'pronb_api_save_invite', 'permission_callback' => 'is_user_logged_in']]);
    register_rest_route( 'professional-notebook/v1', '/workspaces/(?P<id>\d+)/invite/reset', ['methods' => 'POST', 'callback' => 'pronb_api_reset_invite', 'permission_callback' => 'is_user_logged_in']);
    register_rest_route( 'professional-notebook/v1', '/workspaces/(?P<id>\d+)/card', [['methods' => 'GET', 'callback' => 'pronb_api_get_card', 'permission_callback' => 'is_user_logged_in'], ['methods' => 'PUT', 'callback' => 'pronb_api_save_card', 'permission_callback' => 'is_user_logged_in']]);
    register_rest_route( 'professional-notebook/v1', '/media', ['methods' => 'POST', 'callback' => 'pronb_api_upload_media', 'permission_callback' => 'is_user_logged_in']);
    register_rest_route( 'professional-notebook/v1', '/media/usage', ['methods' => 'GET', 'callback' => 'pronb_api_media_usage', 'permission_callback' => 'is_user_logged_in']);
    register_rest_route( 'professional-notebook/v1', '/join', ['methods' => 'POST', 'callback' => 'pronb_api_join', 'permission_callback' => 'is_user_logged_in']);
    register_rest_route( 'professional-notebook/v1', '/upcoming', ['methods' => 'GET', 'callback' => 'pronb_api_upcoming', 'permission_callback' => 'is_user_logged_in']);
    register_rest_route( 'professional-notebook/v1', '/templates', [['methods' => 'GET', 'callback' => 'pronb_api_get_templates', 'permission_callback' => 'is_user_logged_in'], ['methods' => 'POST', 'callback' => 'pronb_api_save_template', 'permission_callback' => 'is_user_logged_in']]);
    register_rest_route( 'professional-notebook/v1', '/search', ['methods' => 'GET', 'callback' => 'pronb_api_search', 'permission_callback' => 'is_user_logged_in']);
    register_rest_route( 'professional-notebook/v1', '/templates/(?P<id>\d+)', ['methods' => 'DELETE', 'callback' => 'pronb_api_delete_template', 'permission_callback' => 'is_user_logged_in']);
    register_rest_route( 'professional-notebook/v1', '/workspaces/(?P<id>\d+)/users', [['methods' => 'GET', 'callback' => 'pronb_api_get_workspace_users', 'permission_callback' => 'is_user_logged_in'], ['methods' => 'POST', 'callback' => 'pronb_api_add_workspace_user', 'permission_callback' => 'is_user_logged_in']]);
    register_rest_route( 'professional-notebook/v1', '/workspaces/(?P<id>\d+)/users/(?P<user_id>\d+)', [
        ['methods' => 'DELETE', 'callback' => 'pronb_api_remove_workspace_user', 'permission_callback' => 'is_user_logged_in'],
        ['methods' => 'PUT', 'callback' => 'pronb_api_update_workspace_user_role', 'permission_callback' => 'is_user_logged_in'] 
    ]);
	register_rest_route( 'professional-notebook/v1', '/workspaces/(?P<id>\d+)', [
		['methods' => 'PUT', 'callback' => 'pronb_api_update_workspace', 'permission_callback' => 'is_user_logged_in'],
		['methods' => 'DELETE', 'callback' => 'pronb_api_delete_workspace', 'permission_callback' => 'is_user_logged_in']
	]);
    register_rest_route( 'professional-notebook/v1', '/notes/(?P<id>\d+)/copy', [
        'methods' => 'POST', 
        'callback' => 'pronb_api_copy_note', 
        'permission_callback' => 'is_user_logged_in'
    ]);
    register_rest_route( 'professional-notebook/v1', '/scrape-recipe', [
        'methods' => 'POST', 
        'callback' => 'pronb_api_scrape_recipe', 
        'permission_callback' => 'is_user_logged_in'
    ]);
}

// 6. Callback Functions
function pronb_api_get_workspaces() {
    global $wpdb;
    $user_id = get_current_user_id();
    // Shared workspaces (from the business) first, then the user's own.
    $rows = $wpdb->get_results($wpdb->prepare("SELECT w.id, w.workspace_name as name, w.theme_color as color, w.kind, w.archived, m.app_role as role FROM {$wpdb->prefix}pronb_workspaces w INNER JOIN {$wpdb->prefix}pronb_workspace_members m ON w.id = m.workspace_id WHERE m.user_id = %d ORDER BY CASE WHEN w.kind = 'shared' THEN 0 ELSE 1 END, w.id", $user_id), ARRAY_A) ?: [];
    // The role the person really has (archived shared workspaces: read only; former owner or staff: none).
    $rows = array_values( array_filter( array_map( function ( $row ) use ( $user_id ) {
        $row['role'] = pronb_get_workspace_role( (int) $row['id'], $user_id );
        return $row;
    }, $rows ), function ( $row ) { return null !== $row['role']; } ) );
    foreach ( $rows as &$row ) {
        $row['id'] = (int) $row['id'];
        $row['archived'] = (bool) $row['archived'];
        $row['logo'] = pronb_workspace_list_logo( $row['id'] );
    }
    unset( $row );
    return rest_ensure_response( pronb_workspace_list_details( $rows, $user_id ) );
}

function pronb_api_create_workspace($request) {
    global $wpdb;
    $user_id = get_current_user_id();
    $params = $request->get_json_params();
    $name = sanitize_text_field( $params['name'] ?? '' );
    $color = sanitize_hex_color( $params['color'] ?? '' ) ?: '#0284c7';
    if ( '' === $name ) return new WP_Error( 'invalid', __( 'Please enter a workspace name.', 'professional-notebook' ), [ 'status' => 400 ] );

    // Shared workspaces are the business's (owner and staff); everyone else creates their own.
    $kind = ( 'shared' === ( $params['kind'] ?? '' ) ) ? 'shared' : 'personal';
    if ( 'shared' === $kind && ! current_user_can( 'pronb_manage_workspaces' ) ) return pronb_forbidden( __( 'Only the notebook owner and staff can create shared workspaces.', 'professional-notebook' ) );
    if ( 'personal' === $kind ) {
        $limit = pronb_check_workspace_limit();
        if ( $limit ) return $limit;
    }
    $template = sanitize_key( $params['template'] ?? '' );
    if ( '' !== $template && 'blank' !== $template && ! pronb_get_pack_template( $params['pack'] ?? '', $template ) ) {
        return new WP_Error( 'invalid_template', __( 'That template was not found.', 'professional-notebook' ), [ 'status' => 400 ] );
    }

    $wpdb->insert($wpdb->prefix . 'pronb_workspaces', [
        'workspace_name' => $name,
        'theme_color'    => $color,
        'join_code'      => pronb_generate_join_code(), 
        'created_by'     => $user_id,
        'kind'           => $kind,
        'created_at'     => gmdate( 'Y-m-d H:i:s' ),
    ]);
    $workspace_id = $wpdb->insert_id;

    // In a shared workspace the notebook owner is the workspace owner and staff who create one manage it.
    $owner_id = pronb_notebook_owner_id();
    $role = ( 'shared' === $kind && $owner_id && $owner_id !== $user_id && get_userdata( $owner_id ) ) ? 'organizer' : 'owner';
    if ( 'organizer' === $role ) {
        $wpdb->insert($wpdb->prefix . 'pronb_workspace_members', [ 'workspace_id' => $workspace_id, 'user_id' => $owner_id, 'app_role' => 'owner' ]);
    }
    $wpdb->insert($wpdb->prefix . 'pronb_workspace_members', [
        'workspace_id' => $workspace_id, 
        'user_id'      => $user_id, 
        'app_role'     => $role
    ]);

    $starter_id = intval(get_option('pronb_starter_workspace_id', 0));

    // A template from a pack (templates/*.json), "blank", or nothing: shared workspaces then
    // start empty and personal ones get the starter kit.
    if ( '' !== $template && 'blank' !== $template ) {
        pronb_apply_pack_template( $workspace_id, sanitize_key( $params['pack'] ?? '' ), $template );
    }
    if ('personal' === $kind && '' === $template && $starter_id > 0 && $starter_id !== $workspace_id) {
        $folders = get_posts([
            'post_type'      => 'pronb_note_page',
            'post_parent'    => 0,
            'posts_per_page' => -1,
            'meta_query'     => [['key' => '_pronb_workspace_id', 'value' => $starter_id, 'compare' => '=']]
        ]);

        foreach ($folders as $folder) {
            $new_folder_id = wp_insert_post([
                'post_title'   => $folder->post_title,
                'post_content' => pronb_encode_note_content($folder->post_content),
                'post_type'    => 'pronb_note_page',
                'post_status'  => 'publish'
            ]);
            update_post_meta($new_folder_id, '_pronb_workspace_id', $workspace_id);

            $notes = get_posts([
                'post_type'      => 'pronb_note_page',
                'post_parent'    => $folder->ID,
                'posts_per_page' => -1
            ]);

            foreach ($notes as $note) {
                $new_note_id = wp_insert_post([
                    'post_title'   => $note->post_title,
                    'post_content' => pronb_encode_note_content($note->post_content),
                    'post_type'    => 'pronb_note_page',
                    'post_parent'  => $new_folder_id,
                    'post_status'  => 'publish'
                ]);
                update_post_meta($new_note_id, '_pronb_workspace_id', $workspace_id);
            }
        }
    }

    return rest_ensure_response([
        'id' => (int) $workspace_id,
        'name' => $name,
        'color' => $color,
        'kind' => $kind,
        'archived' => false,
        'role' => $role
    ]);
}

function pronb_api_remove_workspace_user($request) {
    global $wpdb;
    $ws = intval($request['id']);
    $target_user_id = intval($request['user_id']);
    $current_user_id = get_current_user_id();
    
    $table_members = $wpdb->prefix . 'pronb_workspace_members';
    $current_user_role = pronb_get_workspace_role($ws);

    if (!in_array($current_user_role, ['owner', 'organizer'], true) && $current_user_id !== $target_user_id) {
        return new WP_Error('forbidden', __('You do not have permission to remove users.', 'professional-notebook'), ['status' => 403]);
    }

    $target_role = pronb_get_stored_workspace_role($ws, $target_user_id);
    if (!$target_role) return new WP_Error('not_found', __('That user is not a member of this workspace.', 'professional-notebook'), ['status' => 404]);
    // Only an owner can remove an owner, and a workspace must keep at least one owner.
    if ('owner' === $target_role && 'owner' !== $current_user_role) {
        return new WP_Error('forbidden', __('Only an owner can remove an owner.', 'professional-notebook'), ['status' => 403]);
    }
    if ('owner' === $target_role && pronb_count_workspace_owners($ws) <= 1) {
        return new WP_Error('last_owner', __('A workspace must keep at least one owner.', 'professional-notebook'), ['status' => 400]);
    }

    $wpdb->delete($table_members, ['workspace_id' => $ws, 'user_id' => $target_user_id]);
    return rest_ensure_response(['success' => true]);
}

function pronb_api_get_notes($request) {
    $ws = intval($request->get_param('workspace_id'));
    if ( ! pronb_is_user_authorized_for_workspace( $ws ) ) return pronb_forbidden( __('Unauthorized', 'professional-notebook') );
    $query = new WP_Query(['post_type' => 'pronb_note_page', 'posts_per_page' => -1, 'post_status' => 'publish', 'meta_query' => [['key' => '_pronb_workspace_id', 'value' => $ws]]]);
    $items = [];
    foreach($query->posts as $p) $items[] = ['id' => $p->ID, 'title' => $p->post_title, 'parent_id' => $p->post_parent, 'comments' => (int) $p->comment_count, 'modified' => mysql_to_rfc3339( $p->post_modified_gmt )];
    return rest_ensure_response($items);
}

function pronb_api_create_note($request) {
    $params = $request->get_json_params();
    $ws = intval($params['workspace_id'] ?? 0);
    if ( ! pronb_user_can_edit_workspace( $ws ) ) return pronb_forbidden();
    $parent_id = intval($params['parent_id'] ?? 0);
    if ( ! pronb_is_valid_parent( $parent_id, $ws ) ) return new WP_Error( 'invalid_parent', __('Invalid folder.', 'professional-notebook'), ['status' => 400] );
    $content = [];
    $builtin = pronb_builtin_template_content( $params['template_id'] ?? '' );
    if ( null !== $builtin ) {
        $content = $builtin;
    } elseif (!empty($params['template_id'])) {
        $tpl = get_post(intval($params['template_id']));
        // Only templates that are global or belong to this workspace.
        if ($tpl && 'pronb_template' === $tpl->post_type && 'note' === pronb_template_kind( $tpl->ID ) && in_array(intval(get_post_meta($tpl->ID, '_pronb_workspace_id', true)), [0, $ws], true)) {
            $content = json_decode($tpl->post_content, true) ?: [];
        }
    }
    
    $id = wp_insert_post([
        'post_title' => sanitize_text_field($params['title']), 
        'post_type' => 'pronb_note_page', 
        'post_status' => 'publish', 
        'post_parent' => $parent_id, 
        'post_content' => pronb_encode_note_content($content)
    ]);
    
    update_post_meta($id, '_pronb_workspace_id', $ws);
    $new_post = get_post($id); // Get fresh object to grab modified date

    return rest_ensure_response([
        'id' => $id, 
        'title' => $params['title'], 
        'parent_id' => $parent_id, 
        'content' => pronb_sanitize_note_content($content),
        'last_modified' => $new_post->post_modified
    ]);
}

/**
 * Version token a client sends back to detect concurrent edits. post_modified alone only
 * has one-second resolution, which text that saves as you type can easily hit, so every
 * save also bumps a counter. Notes not saved since this was added keep the old token.
 */
function pronb_note_version( $post ) {
    $rev = (int) get_post_meta( $post->ID, '_pronb_rev', true );
    return $rev ? $post->post_modified . '#' . $rev : $post->post_modified;
}

function pronb_api_update_note($request) {
    $id = intval($request['id']);
    $ws = pronb_get_note_workspace_id($id);
    $can_edit = pronb_user_can_edit_workspace( $ws );
    if ( ! $can_edit && ! pronb_user_can_tick_workspace( $ws ) ) return pronb_forbidden();
    $p = $request->get_json_params();

    $current_post = get_post($id);

    // DEEP MERGE CONFLICT DETECTION
    if (isset($p['last_modified']) && !empty($p['last_modified'])) {
        if (pronb_note_version($current_post) !== $p['last_modified']) {
            return new WP_Error('conflict', __('Another user has updated this note since you opened it.', 'professional-notebook'), [
                'status' => 409,
                'db_modified' => pronb_note_version($current_post),
                'server_blocks' => json_decode($current_post->post_content, true)
            ]);
        }
    }

    $update_data = ['ID' => $id];

    if ( ! $can_edit ) {
        // Contributor: only ticks are saved; title, folder and everything else are ignored.
        if ( ! isset( $p['content'] ) ) return pronb_forbidden();
        $stored = json_decode( $current_post->post_content, true );
        $sent = is_string( $p['content'] ) ? json_decode( $p['content'], true ) : $p['content'];
        $p = [ 'content' => pronb_apply_ticks( is_array( $stored ) ? $stored : [], is_array( $sent ) ? $sent : [] ) ];
    }

    if ( isset($p['title']) ) $update_data['post_title'] = sanitize_text_field($p['title']);
    if ( isset($p['content']) ) $update_data['post_content'] = pronb_encode_note_content($p['content']);
    if ( isset($p['parent_id']) ) {
        if ( ! pronb_is_valid_parent( $p['parent_id'], $ws ) || intval($p['parent_id']) === $id ) return new WP_Error( 'invalid_parent', __('Invalid folder.', 'professional-notebook'), ['status' => 400] );
        $update_data['post_parent'] = intval($p['parent_id']);
    }

    wp_update_post($update_data);
    update_post_meta( $id, '_pronb_rev', (int) get_post_meta( $id, '_pronb_rev', true ) + 1 );
    clean_post_cache( $id );
    $updated_post = get_post($id);

    $response = [
        'message' => __('Success', 'professional-notebook'),
        'last_modified' => pronb_note_version($updated_post)
    ];
    // The content as stored (after HTML cleaning), so the app merges against what the
    // server really holds rather than what it sent.
    if ( isset($p['content']) ) $response['content'] = json_decode($updated_post->post_content, true);
    return rest_ensure_response($response);
}

function pronb_api_copy_note($request) {
    $original_id = intval($request['id']);
    $ws = pronb_get_note_workspace_id($original_id);
    if ( ! pronb_user_can_edit_workspace( $ws ) ) return pronb_forbidden();
    
    $p = $request->get_json_params();
    $new_parent_id = isset($p['parent_id']) ? intval($p['parent_id']) : 0;
    if ( ! pronb_is_valid_parent( $new_parent_id, $ws ) ) return new WP_Error( 'invalid_parent', __('Invalid folder.', 'professional-notebook'), ['status' => 400] );
    
    $original_post = get_post($original_id);
    if (!$original_post) return new WP_Error('404', __('Note not found', 'professional-notebook'));
    
    $new_post_id = wp_insert_post([
        'post_title'   => $original_post->post_title . ' ' . __('(Copy)', 'professional-notebook'),
        'post_content' => pronb_encode_note_content($original_post->post_content),
        'post_status'  => 'publish',
        'post_type'    => 'pronb_note_page',
        'post_parent'  => $new_parent_id,
    ]);
    
    update_post_meta($new_post_id, '_pronb_workspace_id', $ws);
    $new_post = get_post($new_post_id);
    $content = json_decode($original_post->post_content, true) ?: [];
    
    return rest_ensure_response([
        'id' => $new_post_id, 
        'title' => $original_post->post_title . ' ' . __('(Copy)', 'professional-notebook'), 
        'parent_id' => $new_parent_id, 
        'content' => $content,
        'last_modified' => $new_post->post_modified
    ]);
}

function pronb_api_get_single_note($request) {
    $id = intval($request['id']);
    $ws = pronb_get_note_workspace_id($id);
    if ( ! $ws || ! pronb_is_user_authorized_for_workspace( $ws ) ) return pronb_forbidden();
    $p = get_post($id);
    $content = json_decode($p->post_content, true);
    if (json_last_error() !== JSON_ERROR_NONE) $content = [[ 'id' => uniqid('blk_'), 'type' => 'rich-text', 'content' => $p->post_content ]];
    
    return rest_ensure_response([
        'id' => $p->ID, 
        'title' => $p->post_title, 
        'content' => $content ?: [],
        'last_modified' => pronb_note_version($p) // Tracked for conflict resolution
    ]);
}

function pronb_api_delete_note($request) {
    $id = intval($request['id']);
    $ws = pronb_get_note_workspace_id($id);
    if ( ! pronb_user_can_edit_workspace( $ws ) ) return pronb_forbidden();
    // To the trash, with a folder's notes (includes/trash.php); restorable for pronb_trash_days().
    pronb_trash_note( $id );
    return rest_ensure_response(['deleted' => true, 'trash_days' => pronb_trash_days()]);
}

function pronb_api_get_templates($request) {
    $ws_id = intval($request->get_param('workspace_id'));
    if ( $ws_id > 0 && ! pronb_is_user_authorized_for_workspace( $ws_id ) ) return pronb_forbidden();
    
    $args = [
        'post_type'      => 'pronb_template',
        'posts_per_page' => -1,
        'meta_query'     => [
            'relation' => 'OR',
            [ 'key' => '_pronb_workspace_id', 'value' => [0, ''], 'compare' => 'IN' ],
            [ 'key' => '_pronb_workspace_id', 'compare' => 'NOT EXISTS' ]
        ]
    ];

    if ($ws_id > 0) {
        $args['meta_query'][] = [
            'key'     => '_pronb_workspace_id',
            'value'   => $ws_id,
            'compare' => '='
        ];
    }

    // Note templates by default; ?kind=page lists page templates, ?kind=snippet text templates.
    $kind  = pronb_request_template_kind( $request->get_param('kind') );
    $posts = array_filter( get_posts($args), fn($p) => pronb_template_kind( $p->ID ) === $kind );
    $list  = array_values( array_map(fn($p) => array_merge( ['id' => $p->ID, 'title' => $p->post_title, 'kind' => $kind, 'workspace_id' => intval( get_post_meta( $p->ID, '_pronb_workspace_id', true ) ), 'content' => json_decode($p->post_content, true)], pronb_template_info( $p->ID ) ), $posts) );
    $builtins = 'snippet' === $kind ? pronb_builtin_snippets() : pronb_builtin_templates( $kind );
    foreach ( $builtins as $slug => $tpl ) {
        $list[] = [ 'id' => 'builtin-' . $slug, 'title' => $tpl['title'], 'kind' => $kind, 'builtin' => true, 'category' => $tpl['category'] ?? '', 'description' => $tpl['description'] ?? '', 'icon' => $tpl['icon'] ?? '', 'pack' => $tpl['pack'] ?? '', 'content' => $tpl['content'] ];
    }
    // Templates that would add a block type the site admin turned off are left out.
    if ( 'snippet' !== $kind ) {
        $off  = pronb_disabled_blocks();
        $list = array_values( array_filter( $list, fn( $t ) => ! pronb_template_uses_disabled_block( $t['content'], $off ) ) );
    }
    return rest_ensure_response($list);
}

function pronb_api_save_template( $request ) {
    $params = $request->get_json_params();
    $clean_content = $params['content'];
    $ws_id = isset($params['workspace_id']) ? intval($params['workspace_id']) : 0; 
    // Workspace templates need edit rights there; global templates are for site admins.
    if ( $ws_id > 0 ? ! pronb_user_can_edit_workspace( $ws_id ) : ! current_user_can( 'manage_options' ) ) return pronb_forbidden();
    if ( 'snippet' === ( $params['kind'] ?? '' ) ) {
        // A text template: a piece of formatted text, inserted from the text block's insert menu.
        $html  = is_array( $clean_content ) && isset( $clean_content['html'] ) ? (string) $clean_content['html'] : '';
        $title = sanitize_text_field( $params['title'] ?? '' );
        if ( '' === trim( wp_strip_all_tags( $html ) ) || '' === $title ) return new WP_Error( 'invalid', __( 'A text template needs a name and some text.', 'professional-notebook' ), [ 'status' => 400 ] );
        $id = wp_insert_post([
            'post_title'   => $title,
            'post_content' => pronb_encode_snippet( $html ),
            'post_type'    => 'pronb_template',
            'post_status'  => 'publish'
        ]);
        update_post_meta( $id, '_pronb_workspace_id', $ws_id );
        update_post_meta( $id, '_pronb_template_kind', 'snippet' );
        return rest_ensure_response([ 'id' => $id, 'kind' => 'snippet', 'title' => $title, 'workspace_id' => $ws_id, 'content' => json_decode( get_post_field( 'post_content', $id ), true ), 'message' => __('Template saved.', 'professional-notebook') ]);
    }
    if ( ! is_array( $clean_content ) ) $clean_content = [];
    if ( '' === trim( sanitize_text_field( $params['title'] ?? '' ) ) ) return new WP_Error( 'invalid', __( 'A template needs a name.', 'professional-notebook' ), [ 'status' => 400 ] );
    // A page template keeps only its first page.
    if ( 'page' === ( $params['kind'] ?? '' ) ) {
        $tabs = isset( $clean_content['tabs'] ) && is_array( $clean_content['tabs'] ) ? array_values( $clean_content['tabs'] ) : [];
        if ( empty( $tabs ) || ! is_array( $tabs[0] ) ) return new WP_Error( 'invalid', __( 'A page template needs a page.', 'professional-notebook' ), [ 'status' => 400 ] );
        $clean_content = [ 'tabs' => [ $tabs[0] ] ];
    }

    $clean_blocks = function(&$blocks) {
        foreach ($blocks as &$block) {
            if (isset($block['items']) && is_array($block['items']) && 'checklist' === ($block['type'] ?? '')) {
                foreach ($block['items'] as &$item) $item['completed'] = false;
            }
            if (isset($block['rows'])) {
                foreach ($block['rows'] as &$row) $row['days'] = array_fill(0, 7, false);
            }
        }
    };

    if ( isset($clean_content['tabs']) && is_array($clean_content['tabs']) ) {
        foreach ( $clean_content['tabs'] as &$tab ) {
            if ( isset($tab['blocks']) && is_array($tab['blocks']) ) $clean_blocks($tab['blocks']);
        }
    } else if ( is_array($clean_content) ) {
        $clean_blocks($clean_content); 
    }

    $id = wp_insert_post([
        'post_title'   => sanitize_text_field( $params['title'] ),
        'post_content' => pronb_encode_note_content( $clean_content ),
        'post_type'    => 'pronb_template',
        'post_status'  => 'publish'
    ]);
    
    update_post_meta($id, '_pronb_workspace_id', $ws_id);
    // A page template holds one page; note templates are the default kind.
    $kind = 'page' === ( $params['kind'] ?? '' ) ? 'page' : 'note';
    if ( 'page' === $kind ) update_post_meta( $id, '_pronb_template_kind', 'page' );
    $info = pronb_clean_template_info( $params );
    update_post_meta( $id, '_pronb_template_info', $info );
    return rest_ensure_response( array_merge( [ 'id' => $id, 'kind' => $kind, 'title' => get_the_title( $id ), 'workspace_id' => $ws_id, 'content' => json_decode( get_post_field( 'post_content', $id ), true ), 'message' => __('Template saved.', 'professional-notebook') ], $info ) );
}

function pronb_api_delete_template($request) {
    $id   = intval($request['id']);
    $post = get_post($id);
    // Only Professional Notebook templates, and only by someone who can edit their workspace.
    if ( ! $post || 'pronb_template' !== $post->post_type ) return new WP_Error('not_found', __('Template not found.', 'professional-notebook'), ['status' => 404]);
    $ws_id = intval(get_post_meta($id, '_pronb_workspace_id', true));
    if ( $ws_id > 0 ? ! pronb_user_can_edit_workspace( $ws_id ) : ! current_user_can( 'manage_options' ) ) return pronb_forbidden();
    wp_delete_post($id, true);
    return rest_ensure_response(['deleted' => true]);
}

function pronb_api_export_template($request) {
    $f_id = intval($request['id']);
    
    $ws = pronb_get_note_workspace_id($f_id);
    if ( ! $ws || ! pronb_is_user_authorized_for_workspace( $ws ) ) return pronb_forbidden();

    $notes = get_posts(['post_type' => 'pronb_note_page', 'post_parent' => $f_id, 'posts_per_page' => -1]);
    $data = ['template_name' => get_the_title($f_id), 'type' => 'pronb_folder_template', 'notes' => []];
    foreach($notes as $n) $data['notes'][] = ['title' => $n->post_title, 'content' => json_decode($n->post_content, true)];
    return rest_ensure_response($data);
}

function pronb_api_import_template($request) {
    $p = $request->get_json_params();
    $ws = intval($p['workspace_id'] ?? 0);
    
    if ( ! pronb_user_can_edit_workspace( $ws ) ) return pronb_forbidden();
    
    $tpl = $p['template_data'] ?? null;
    if ( ! is_array( $tpl ) || empty( $tpl['template_name'] ) ) return new WP_Error('invalid', __('Invalid template file.', 'professional-notebook'), ['status' => 400]);
    $tpl['notes'] = is_array( $tpl['notes'] ?? null ) ? $tpl['notes'] : [];
    $f_id = wp_insert_post(['post_title' => sanitize_text_field($tpl['template_name']).' ' . __('(Imported)', 'professional-notebook'), 'post_type' => 'pronb_note_page', 'post_status' => 'publish']);
    update_post_meta($f_id, '_pronb_workspace_id', $ws);
    $items = [['id' => $f_id, 'title' => sanitize_text_field($tpl['template_name']).' ' . __('(Imported)', 'professional-notebook'), 'parent_id' => 0]];
    foreach($tpl['notes'] as $n) {
        $nid = wp_insert_post(['post_title' => sanitize_text_field($n['title']), 'post_type' => 'pronb_note_page', 'post_status' => 'publish', 'post_parent' => $f_id, 'post_content' => pronb_encode_note_content($n['content'] ?? [])]); 
        update_post_meta($nid, '_pronb_workspace_id', $ws);
        $items[] = ['id' => $nid, 'title' => sanitize_text_field($n['title']), 'parent_id' => $f_id];
    }
    return rest_ensure_response(['new_items' => $items]);
}

/**
 * Who a member may see in a workspace's member list, as user id => true, or null for everyone.
 * In shared workspaces clients (Viewers, Contributors) see only the business side (Workspace
 * owner, Managers, Editors) and themselves, as on the workspace card.
 */
function pronb_visible_member_ids( $ws, $user_id = null ) {
    $user_id = $user_id ?: get_current_user_id();
    $state   = pronb_workspace_state( $ws );
    if ( ! $state || 'shared' !== $state['kind'] || in_array( pronb_get_workspace_role( $ws, $user_id ), [ 'owner', 'organizer', 'user' ], true ) ) return null;
    $ids = [ (int) $user_id => true ];
    foreach ( pronb_card_member_roles( $ws ) as $uid => $role ) {
        if ( in_array( $role, [ 'owner', 'organizer', 'user' ], true ) ) $ids[ (int) $uid ] = true;
    }
    return $ids;
}

/**
 * Members of a workspace. Emails only for those who manage it (and each person's own);
 * clients of shared workspaces see only the business side (pronb_visible_member_ids()).
 */
function pronb_api_get_workspace_users($request) {
    global $wpdb;
    $ws = intval($request['id']);
    
    if ( ! pronb_is_user_authorized_for_workspace( $ws ) ) return pronb_forbidden( __('Unauthorized', 'professional-notebook') );

    $me      = get_current_user_id();
    $manages = pronb_user_can_manage_workspace( $ws );
    $visible = pronb_visible_member_ids( $ws );
    $results = $wpdb->get_results( $wpdb->prepare("
        SELECT u.ID as id, u.display_name as name, u.user_email as email, m.app_role
        FROM {$wpdb->prefix}pronb_workspace_members m
        INNER JOIN {$wpdb->users} u ON m.user_id = u.ID
        WHERE m.workspace_id = %d
    ", $ws), ARRAY_A );
    $data = [];

    foreach ( (array) $results as $row ) {
        $id = (int) $row['id'];
        if ( null !== $visible && ! isset( $visible[ $id ] ) ) continue;
        $data[] = [
            'id' => $id,
            'name' => $row['name'],
            'email' => ( $manages || $id === $me ) ? $row['email'] : '',
            'is_owner' => ($row['app_role'] === 'owner'),
            'role' => $row['app_role'] 
        ];
    }
    
    return rest_ensure_response($data);
}

function pronb_api_add_workspace_user($request) {
    global $wpdb;
    $ws = intval($request['id']);
    
    if ( ! pronb_user_can_manage_workspace( $ws ) ) return pronb_forbidden( __('Only owners and organizers can invite people.', 'professional-notebook') );

    $params = $request->get_json_params();
    $requested_role = isset($params['role']) ? sanitize_text_field($params['role']) : pronb_default_invite_role( $ws );
    if ( ! in_array( $requested_role, pronb_allowed_roles(), true ) ) return new WP_Error('invalid', __('Invalid role', 'professional-notebook'), ['status' => 400]);
    if ( 'owner' === $requested_role && 'owner' !== pronb_get_workspace_role( $ws ) ) return pronb_forbidden( __('Only an owner can add another owner.', 'professional-notebook') );
    
    $email = sanitize_email($params['email'] ?? '');
    if ( ! is_email( $email ) ) return new WP_Error('invalid', __('Please enter a valid email address.', 'professional-notebook'), ['status' => 400]);
    $u = get_user_by('email', $email);
    
    $workspace = $wpdb->get_row($wpdb->prepare("SELECT workspace_name, kind FROM {$wpdb->prefix}pronb_workspaces WHERE id = %d", $ws));
    if (!$workspace) return new WP_Error('404', __('Workspace not found.', 'professional-notebook'));
    
    // The notebook owner never joins members' personal workspaces.
    if ( $u && 'shared' !== $workspace->kind && pronb_is_notebook_owner( $u->ID ) ) return pronb_forbidden( __('The notebook owner cannot be added to members\' own workspaces.', 'professional-notebook') );

    if ( $u && pronb_get_stored_workspace_role( $ws, $u->ID ) ) return rest_ensure_response(['success' => true, 'status' => 'already_member']);

    // Clients' own workspaces: the owner's limits (on or off, invitations a day).
    $limit = pronb_check_invite_allowed( $ws );
    if ( $limit ) return $limit;

    if ( ! $u || 'link' === pronb_invite_existing_setting() ) {
        // A single-use accept link, the same answer whether or not the email has an account
        // (owner access is never sent by email). See pronb_invite_existing_setting().
        if ( 'owner' === $requested_role ) $requested_role = 'organizer';
        if ( ! pronb_invite_rate_ok() ) return pronb_too_many( __( 'You have sent a lot of invitations. Please try again in an hour.', 'professional-notebook' ) );
        $invite_id = pronb_invite_by_email( $ws, $email, $requested_role );
        if ( is_wp_error( $invite_id ) ) return $invite_id;
        // The site could not send the email: say so, and give the inviter the link to pass on.
        if ( pronb_unsent_invite_link() ) return rest_ensure_response(['success' => true, 'status' => 'invite_not_sent', 'invite_id' => $invite_id, 'link' => pronb_unsent_invite_link()]);
        return rest_ensure_response(['success' => true, 'status' => 'invite_sent_to_new_user', 'invite_id' => $invite_id]);
    }

    pronb_add_existing_member( $ws, $u, $requested_role );
    return rest_ensure_response(['success' => true, 'status' => 'added_existing_user']);
}

function pronb_api_update_workspace_user_role($request) {
    global $wpdb;
    $ws = intval($request['id']);
    $target_user_id = intval($request['user_id']);
    $current_user_id = get_current_user_id();
    
    $params = $request->get_json_params();
    $new_role = sanitize_text_field($params['role']);

    if (!in_array($new_role, pronb_allowed_roles(), true)) return new WP_Error('invalid', __('Invalid role', 'professional-notebook'), ['status' => 400]);

    $table_members = $wpdb->prefix . 'pronb_workspace_members';
    $current_user_role = pronb_get_workspace_role($ws);

    if (!in_array($current_user_role, ['owner', 'organizer'], true)) {
        return new WP_Error('forbidden', __('You do not have permission to change roles.', 'professional-notebook'), ['status' => 403]);
    }

    $target_role = pronb_get_stored_workspace_role($ws, $target_user_id);
    if (!$target_role) return new WP_Error('not_found', __('That user is not a member of this workspace.', 'professional-notebook'), ['status' => 404]);
    // Only owners can grant or take away the owner role.
    if (('owner' === $new_role || 'owner' === $target_role) && 'owner' !== $current_user_role) {
        return new WP_Error('forbidden', __('Only an owner can change owner access.', 'professional-notebook'), ['status' => 403]);
    }
    if ('owner' === $target_role && 'owner' !== $new_role && pronb_count_workspace_owners($ws) <= 1) {
        return new WP_Error('last_owner', __('A workspace must keep at least one owner.', 'professional-notebook'), ['status' => 400]);
    }

    $wpdb->update(
        $table_members,
        ['app_role' => $new_role],
        ['workspace_id' => $ws, 'user_id' => $target_user_id]
    );

    return rest_ensure_response(['success' => true]);
}

function pronb_api_update_workspace($request) {
    global $wpdb;
    $ws = intval($request['id']);
    $params = $request->get_json_params();
    
    $role = pronb_get_workspace_role($ws);
    if ($role !== 'owner') return pronb_forbidden( __('Only owners can edit workspaces.', 'professional-notebook') );

    $update = [];
    if(isset($params['name'])) $update['workspace_name'] = sanitize_text_field($params['name']);
    if(isset($params['color'])) $update['theme_color'] = sanitize_hex_color($params['color']);

    if(!empty($update)) {
        $wpdb->update($wpdb->prefix . 'pronb_workspaces', $update, ['id' => $ws]);
    }
    return rest_ensure_response(['success' => true]);
}

function pronb_api_delete_workspace($request) {
    global $wpdb;
    $ws = intval($request['id']);
    
    $role = pronb_get_workspace_role($ws);
    if ($role !== 'owner') return pronb_forbidden( __('Only owners can delete workspaces.', 'professional-notebook') );

    // To the trash (includes/trash.php): restorable for pronb_trash_days(), then deleted for good.
    pronb_trash_workspace( $ws );
    return rest_ensure_response(['deleted' => true, 'trash_days' => pronb_trash_days()]);
}

// 7. Admin Panel
add_action( 'admin_menu', 'pronb_register_admin_menu' );
function pronb_register_admin_menu() {
    add_menu_page(__('Professional Notebook Settings', 'professional-notebook'), __('Professional Notebook', 'professional-notebook'), 'manage_options', 'professional-notebook', 'pronb_render_admin_settings', 'dashicons-book', 30);
}

add_action( 'admin_enqueue_scripts', 'pronb_enqueue_admin_assets' );
function pronb_enqueue_admin_assets( $hook ) {
    if ( 'toplevel_page_professional-notebook' !== $hook ) {
        return;
    }
    $version = get_file_data( PRONB_PLUGIN_FILE, array( 'Version' => 'Version' ) )['Version'];
    wp_enqueue_media();
    wp_enqueue_script( 'pronb-admin-settings', PRONB_PLUGIN_URL . 'assets/js/admin-settings.js', array( 'jquery' ), $version, true );
    wp_localize_script( 'pronb-admin-settings', 'pronbAdminSettings', array(
        'chooseIcon' => __( 'Choose app icon', 'professional-notebook' ),
        'useIcon'    => __( 'Use this icon', 'professional-notebook' ),
        'defaultIcon' => PRONB_PLUGIN_URL . 'assets/icon-192.png',
    ) );
}

add_action( 'admin_init', 'pronb_register_plugin_settings' );
function pronb_register_plugin_settings() {
    register_setting( 'pronb_settings_group', 'pronb_app_login_url', [ 'type' => 'string', 'sanitize_callback' => 'esc_url_raw' ] );
    register_setting( 'pronb_settings_group', 'pronb_starter_workspace_id', [ 'type' => 'integer', 'sanitize_callback' => 'absint' ] );
    register_setting( 'pronb_settings_group', 'pronb_offline_mode', [ 'type' => 'string', 'sanitize_callback' => function ( $v ) { return $v ? '1' : '0'; }, 'default' => '0' ] );
    register_setting( 'pronb_settings_group', 'pronb_email_alerts', [ 'type' => 'string', 'sanitize_callback' => function ( $v ) { return $v ? '1' : '0'; }, 'default' => '1' ] );
    register_setting( 'pronb_settings_group', 'pronb_disabled_blocks', [ 'type' => 'array', 'sanitize_callback' => 'pronb_sanitize_disabled_blocks', 'default' => [] ] );
    register_setting( 'pronb_settings_group', 'pronb_media_enabled', [ 'type' => 'string', 'sanitize_callback' => function ( $v ) { return $v ? '1' : '0'; }, 'default' => '1' ] );
    register_setting( 'pronb_settings_group', 'pronb_media_quota_mb', [ 'type' => 'integer', 'sanitize_callback' => 'absint', 'default' => PRONB_MEDIA_QUOTA_MB ] );
    register_setting( 'pronb_settings_group', 'pronb_media_file_mb', [ 'type' => 'integer', 'sanitize_callback' => function ( $v ) { return max( 1, min( 200, absint( $v ) ) ); }, 'default' => 15 ] );
    register_setting( 'pronb_settings_group', 'pronb_delete_data', [ 'type' => 'string', 'sanitize_callback' => function ( $v ) { return $v ? '1' : '0'; }, 'default' => '0' ] );
    register_setting( 'pronb_settings_group', 'pronb_proxy_header', [ 'type' => 'string', 'sanitize_callback' => 'pronb_sanitize_proxy_header', 'default' => '' ] );
    register_setting( 'pronb_settings_group', 'pronb_offline_notice', [ 'type' => 'string', 'sanitize_callback' => 'sanitize_textarea_field', 'default' => '' ] );
    register_setting( 'pronb_settings_group', 'pronb_brand', [ 'type' => 'array', 'sanitize_callback' => 'pronb_sanitize_brand', 'default' => [] ] );
    register_setting( 'pronb_settings_group', 'pronb_toolbar_roles', [ 'type' => 'array', 'sanitize_callback' => 'pronb_sanitize_toolbar_roles', 'default' => [] ] );
}

function pronb_render_admin_settings() {
    if ( ! current_user_can( 'manage_options' ) ) return;
    
    global $wpdb;
    $workspaces = $wpdb->get_results("SELECT id, workspace_name FROM {$wpdb->prefix}pronb_workspaces WHERE kind <> 'trash' ORDER BY workspace_name ASC");
    $starter_ws = get_option('pronb_starter_workspace_id', 0);
    ?>
    <div class="wrap">
        <h1><?php esc_html_e('Professional Notebook Administration', 'professional-notebook'); ?></h1>
        <p><?php esc_html_e('Global settings management for the Professional Notebook application.', 'professional-notebook'); ?></p>

        <?php pronb_render_app_page_box(); ?>
        <?php pronb_render_owner_box(); ?>
        <?php if ( function_exists( 'pronb_render_license_box' ) ) { pronb_render_license_box(); } ?>
        
        <form method="post" action="options.php">
            <?php 
                settings_fields( 'pronb_settings_group' ); 
                do_settings_sections( 'pronb_settings_group' ); 
            ?>
            <table class="form-table">
                <tr valign="top">
                    <th scope="row"><label for="pronb-app-name"><?php esc_html_e('App Name', 'professional-notebook'); ?></label></th>
                    <td>
                        <input type="text" id="pronb-app-name" name="pronb_brand[app_name]" maxlength="60" value="<?php echo esc_attr( pronb_get_brand()['app_name'] ); ?>" placeholder="<?php esc_attr_e('Professional Notebook', 'professional-notebook'); ?>" style="width: 100%; max-width: 400px;" />
                        <p class="description"><?php esc_html_e('Shown at the top of the notebook, in the browser tab and under the icon when someone installs the app. Leave empty for "Professional Notebook". A short name fits best on a phone home screen.', 'professional-notebook'); ?><?php if ( pronb_notebook_owner_id() ) { echo ' ' . esc_html__('Set by the notebook owner in the portal; change it here only to help them.', 'professional-notebook'); } ?></p>
                    </td>
                </tr>
                <tr valign="top">
                    <th scope="row"><?php esc_html_e('App Icon', 'professional-notebook'); ?></th>
                    <td>
                        <?php $pronb_icon_id = pronb_app_icon_id(); ?>
                        <div style="display: flex; align-items: center; gap: 12px; flex-wrap: wrap;">
                            <img id="pronb-app-icon-preview" src="<?php echo esc_url( pronb_app_icon( 192 )[0] ); ?>" alt="" width="64" height="64" style="width: 64px; height: 64px; object-fit: cover; border-radius: 14px; border: 1px solid #dcdcde; background: #fff;" />
                            <input type="hidden" id="pronb-app-icon-id" name="pronb_brand[icon_id]" value="<?php echo esc_attr( $pronb_icon_id ); ?>" />
                            <button type="button" class="button" id="pronb-app-icon-choose"><?php esc_html_e('Choose from Media Library', 'professional-notebook'); ?></button>
                            <button type="button" class="button-link" id="pronb-app-icon-reset"<?php echo $pronb_icon_id ? '' : ' hidden'; ?>><?php esc_html_e('Use the default icon', 'professional-notebook'); ?></button>
                        </div>
                        <p class="description"><?php esc_html_e('Shown next to the app name, in the browser tab and on the home screen when someone installs the app. Use a square PNG or JPG, at least 512 by 512 pixels. People who already installed the app may need to reinstall it to see a new icon.', 'professional-notebook'); ?></p>
                    </td>
                </tr>
                <tr valign="top">
                    <th scope="row"><?php esc_html_e('App Login URL', 'professional-notebook'); ?></th>
                    <td>
                        <input type="url" name="pronb_app_login_url" value="<?php echo esc_attr( get_option('pronb_app_login_url', site_url()) ); ?>" style="width: 100%; max-width: 400px;" />
                        <p class="description"><?php
                        /* translators: %s: the [professional_notebook_app] shortcode */
                        echo sprintf(esc_html__('The address of the page with the %s shortcode. Sign-in links, invitations and emails point here. The Notebook page box above fills it in for you.', 'professional-notebook'), '<code>[professional_notebook_app]</code>'); ?></p>
                    </td>
                </tr>
                <tr valign="top">
                    <th scope="row"><?php esc_html_e('Starter Kit Workspace', 'professional-notebook'); ?></th>
                    <td>
                        <select name="pronb_starter_workspace_id" style="width: 100%; max-width: 400px;">
                            <option value="0"><?php esc_html_e('-- None (Start Empty) --', 'professional-notebook'); ?></option>
                            <?php foreach($workspaces as $ws): ?>
                                <option value="<?php echo esc_attr($ws->id); ?>" <?php selected($starter_ws, $ws->id); ?>>
                                    <?php echo esc_html($ws->workspace_name); ?>
                                </option>
                            <?php endforeach; ?>
                        </select>
                        <p class="description"><?php esc_html_e('Select a master workspace. Whenever a new workspace is created, it will automatically clone all folders and notes from this workspace as a starter kit.', 'professional-notebook'); ?></p>
                    </td>
                </tr>
                <tr valign="top">
                    <th scope="row"><?php esc_html_e('Offline Use', 'professional-notebook'); ?></th>
                    <td>
                        <label>
                            <input type="checkbox" name="pronb_offline_mode" value="1" <?php checked( pronb_offline_enabled() ); ?> />
                            <?php esc_html_e('Let people use the app without a connection', 'professional-notebook'); ?>
                        </label>
                        <p class="description"><?php esc_html_e('Each person can then turn on offline use per device. The app and their notebooks are stored on that device, so it opens quickly on a weak signal and keeps working with none. Edits made offline sync when the connection returns, combined with any changes made meanwhile. The local copy is deleted when they log out or turn it off. Turning this setting off removes the local copy from each device the next time the app opens.', 'professional-notebook'); ?></p>
                    </td>
                </tr>
                <tr valign="top">
                    <th scope="row"><?php esc_html_e('Email Alerts', 'professional-notebook'); ?></th>
                    <td>
                        <input type="hidden" name="pronb_email_alerts" value="0" />
                        <label>
                            <input type="checkbox" name="pronb_email_alerts" value="1" <?php checked( pronb_email_alerts_enabled() ); ?> />
                            <?php esc_html_e('Send email alerts to members', 'professional-notebook'); ?>
                        </label>
                        <p class="description"><?php esc_html_e('Mentions, comments on notes they take part in, date reminders and an optional weekly summary. Each person chooses which ones they get in the app (workspace menu, Email Alerts). The notebook owner can also turn this off in the owner portal (Email). Emails are sent by this site with wp_mail(); if your site cannot send email, install an SMTP plugin.', 'professional-notebook'); ?></p>
                    </td>
                </tr>
                <tr valign="top">
                    <th scope="row"><?php esc_html_e('Blocks', 'professional-notebook'); ?></th>
                    <td>
                        <fieldset>
                            <legend class="screen-reader-text"><?php esc_html_e('Blocks people can add to notes', 'professional-notebook'); ?></legend>
                            <input type="hidden" name="pronb_disabled_blocks[form]" value="1" />
                            <p style="margin-top:0"><label><input type="checkbox" checked disabled /> <?php esc_html_e('Text', 'professional-notebook'); ?></label> <span class="description"><?php esc_html_e('(always on)', 'professional-notebook'); ?></span></p>
                            <?php
                            $pronb_off   = pronb_disabled_blocks();
                            $pronb_group = '';
                            foreach ( pronb_block_types() as $pronb_type => $pronb_info ) :
                                if ( $pronb_info['group'] !== $pronb_group ) :
                                    if ( '' !== $pronb_group ) echo '</p>';
                                    $pronb_group = $pronb_info['group'];
                                    echo '<p><strong>' . esc_html( $pronb_group ) . ':</strong> ';
                                endif;
                                ?>
                                <label style="display:inline-block;margin:0 22px 4px 0;white-space:nowrap"><input type="checkbox" name="pronb_disabled_blocks[on][]" value="<?php echo esc_attr( $pronb_type ); ?>" <?php checked( ! in_array( $pronb_type, $pronb_off, true ) ); ?> /> <?php echo esc_html( $pronb_info['label'] ); ?></label>
                            <?php endforeach; ?>
                            </p>
                        </fieldset>
                        <p class="description"><?php esc_html_e('Untick a block to take it out of the Add Block menu and the template gallery. Blocks of that type already in notes are kept and still work.', 'professional-notebook'); ?></p>
                    </td>
                </tr>
                <tr valign="top">
                    <th scope="row"><?php esc_html_e('Photos and Files', 'professional-notebook'); ?></th>
                    <td>
                        <input type="hidden" name="pronb_media_enabled" value="0" />
                        <p><label><input type="checkbox" name="pronb_media_enabled" value="1" <?php checked( pronb_media_enabled() ); ?> />
                            <?php esc_html_e('Let people add photos and files (stored on this server)', 'professional-notebook'); ?></label></p>
                        <p class="description" style="margin-bottom:8px"><?php esc_html_e('Turn this off if the server has no room for uploads. Photos and Files leave the Add Block menu and new uploads are refused; files already added stay viewable until their notes stop using them. Album links in Photos blocks still work.', 'professional-notebook'); ?></p>
                        <label><?php esc_html_e('Storage per workspace (MB):', 'professional-notebook'); ?>
                            <input type="number" min="0" step="1" name="pronb_media_quota_mb" value="<?php echo esc_attr( (int) get_option( 'pronb_media_quota_mb', PRONB_MEDIA_QUOTA_MB ) ); ?>" class="small-text" /></label>
                        &nbsp; <label><?php esc_html_e('Largest file (MB):', 'professional-notebook'); ?>
                            <input type="number" min="1" max="200" step="1" name="pronb_media_file_mb" value="<?php echo esc_attr( (int) get_option( 'pronb_media_file_mb', 15 ) ); ?>" class="small-text" /></label>
                        <p class="description"><?php esc_html_e('Photos are shrunk on the person\'s device before upload. Files are stored in a private folder in uploads, never in the Media Library, and are shown only to members of their workspace. Use 0 for no storage limit. Files that no note uses any more are deleted after 30 days.', 'professional-notebook'); ?></p>
                    </td>
                </tr>
                <tr valign="top">
                    <th scope="row"><?php esc_html_e('When the plugin is deleted', 'professional-notebook'); ?></th>
                    <td>
                        <input type="hidden" name="pronb_delete_data" value="0" />
                        <label><input type="checkbox" name="pronb_delete_data" value="1" <?php checked( '1', get_option( 'pronb_delete_data', '0' ) ); ?> />
                            <?php esc_html_e('Delete all notebook data too', 'professional-notebook'); ?></label>
                        <p class="description"><?php esc_html_e('Off (recommended): deleting the plugin keeps every workspace, note, photo, file, setting, role and the license, so installing it again brings everything back. On: deleting the plugin removes all of it for good, and frees the license for another site. People keep their WordPress accounts either way. Export what you need first.', 'professional-notebook'); ?></p>
                    </td>
                </tr>
                <tr valign="top">
                    <th scope="row"><label for="pronb-proxy-header"><?php esc_html_e('Visitor address', 'professional-notebook'); ?></label></th>
                    <td>
                        <select id="pronb-proxy-header" name="pronb_proxy_header">
                            <option value="" <?php selected( pronb_proxy_header(), '' ); ?>><?php esc_html_e('As the web server sees it (default)', 'professional-notebook'); ?></option>
                            <option value="cloudflare" <?php selected( pronb_proxy_header(), 'cloudflare' ); ?>><?php esc_html_e('The site is behind Cloudflare (CF-Connecting-IP)', 'professional-notebook'); ?></option>
                            <option value="forwarded" <?php selected( pronb_proxy_header(), 'forwarded' ); ?>><?php esc_html_e('The site is behind another proxy (last X-Forwarded-For entry)', 'professional-notebook'); ?></option>
                        </select>
                        <p class="description"><?php esc_html_e('Used for the limits on sign-ups and wrong links. Behind a proxy every visitor seems to come from the proxy\'s address, so one busy visitor could lock everyone out. Pick a proxy only if the site really sits behind it: otherwise visitors could fake their address.', 'professional-notebook'); ?></p>
                    </td>
                </tr>
                <tr valign="top">
                    <th scope="row"><?php esc_html_e('Offline Notice', 'professional-notebook'); ?></th>
                    <td>
                        <textarea name="pronb_offline_notice" rows="3" style="width: 100%; max-width: 400px;" placeholder="<?php echo esc_attr( pronb_offline_default_notice() ); ?>"><?php echo esc_textarea( get_option( 'pronb_offline_notice', '' ) ); ?></textarea>
                        <p class="description"><?php esc_html_e('Shown before someone turns on offline use, telling them their data will be stored locally on the device. Leave empty for the default text shown above.', 'professional-notebook'); ?></p>
                    </td>
                </tr>
                <tr valign="top">
                    <th scope="row"><?php esc_html_e('WordPress Toolbar', 'professional-notebook'); ?></th>
                    <td>
                        <fieldset>
                            <legend class="screen-reader-text"><?php esc_html_e('WordPress toolbar on the notebook page', 'professional-notebook'); ?></legend>
                            <?php $pronb_toolbar = pronb_toolbar_settings(); ?>
                            <?php foreach ( pronb_toolbar_roles() as $pronb_role => $pronb_label ) : ?>
                                <p>
                                    <label for="pronb-toolbar-<?php echo esc_attr( $pronb_role ); ?>" style="display: inline-block; min-width: 110px;"><?php echo esc_html( $pronb_label ); ?></label>
                                    <select id="pronb-toolbar-<?php echo esc_attr( $pronb_role ); ?>" name="pronb_toolbar_roles[<?php echo esc_attr( $pronb_role ); ?>]">
                                        <?php foreach ( pronb_toolbar_choices() as $pronb_value => $pronb_text ) : ?>
                                            <option value="<?php echo esc_attr( $pronb_value ); ?>" <?php selected( $pronb_toolbar[ $pronb_role ], $pronb_value ); ?>><?php echo esc_html( $pronb_text ); ?></option>
                                        <?php endforeach; ?>
                                    </select>
                                </p>
                            <?php endforeach; ?>
                        </fieldset>
                        <p class="description"><?php esc_html_e('How the WordPress toolbar behaves on the notebook page for each role. Subscribers and other roles never see it there. The rest of your site is not affected.', 'professional-notebook'); ?></p>
                    </td>
                </tr>
            </table>
            
            <?php submit_button(); ?>
        </form>
        <hr style="margin: 40px 0;">

        <h2><?php esc_html_e('Data Management & Backups', 'professional-notebook'); ?></h2>
        <p><?php
        /* translators: %s: a note about other migration plugins */
        echo sprintf(esc_html__('Use these tools to backup your Professional Notebook data or migrate it to a completely different WordPress website. %s', 'professional-notebook'), '<em>' . esc_html__('Note: Standard WordPress migration plugins (like UpdraftPlus) will already include this data automatically.', 'professional-notebook') . '</em>'); ?></p>
        
        <?php if (isset($_GET['import']) && $_GET['import'] === 'success'): // phpcs:ignore WordPress.Security.NonceVerification.Recommended -- Only picks which notice to show. ?>
            <div class="notice notice-success is-dismissible"><p><strong><?php esc_html_e('Success!', 'professional-notebook'); ?></strong> <?php esc_html_e('App data imported. People whose email has an account on this site keep their places; shared workspaces belong to the notebook owner, the others to their owner from the backup or to you.', 'professional-notebook'); ?></p></div>
        <?php endif; ?>

        <table class="form-table">
            <tr valign="top">
                <th scope="row"><?php esc_html_e('Export Backup', 'professional-notebook'); ?></th>
                <td>
                    <form action="<?php echo esc_url(admin_url('admin-post.php')); ?>" method="post">
                        <input type="hidden" name="action" value="pronb_export_app_data">
                        <?php wp_nonce_field('pronb_export_nonce'); ?>
                        
                        <p style="margin-bottom: 10px;"><strong><?php esc_html_e('Select Workspaces to Export:', 'professional-notebook'); ?></strong></p>
                        
                        <label style="display:block; margin-bottom:5px;">
                            <input type="checkbox" id="pronb_export_all" checked> 
                            <em><?php esc_html_e('Select All', 'professional-notebook'); ?></em>
                        </label>
                        
                        <div id="pronb_export_checklist" style="margin-left: 20px; margin-bottom: 15px; max-height: 150px; overflow-y: auto; border: 1px solid #e2e8f0; padding: 10px; border-radius: 4px; background: #fff; max-width: 400px;">
                            <?php foreach($workspaces as $ws): ?>
                                <label style="display:block; margin-bottom: 4px;">
                                    <input type="checkbox" name="pronb_export_workspaces[]" value="<?php echo esc_attr($ws->id); ?>" class="pn-ws-checkbox" checked>
                                    <?php echo esc_html($ws->workspace_name); ?>
                                </label>
                            <?php endforeach; ?>
                        </div>


                        <label style="display:block; margin-bottom:5px;"><input type="checkbox" name="pronb_export_files" value="1" checked> <?php esc_html_e('Include photos and files', 'professional-notebook'); ?></label>
                        <label style="display:block; margin-bottom:15px;"><input type="checkbox" name="pronb_export_settings" value="1" checked> <?php esc_html_e('Include settings (branding, business profile, email texts, limits)', 'professional-notebook'); ?></label>

                        <button type="submit" class="button button-primary" style="background: #10b981; border-color: #059669;">
                            <?php esc_html_e('Download Backup (.json)', 'professional-notebook'); ?>
                        </button>
                        <p class="description"><?php esc_html_e('Downloads a backup of the selected workspaces: folders, notes, templates, comments, workspace cards and pictures, and (if ticked) private photos and files and the notebook settings. With photos and files the backup can be large. It holds your clients\' data: keep it somewhere safe.', 'professional-notebook'); ?></p>
                    </form>
                    </td>
            </tr>
            <tr valign="top">
                <th scope="row"><?php esc_html_e('Import Data', 'professional-notebook'); ?></th>
                <td>
                    <form action="<?php echo esc_url(admin_url('admin-post.php')); ?>" method="post" enctype="multipart/form-data" onsubmit="return confirm('<?php echo esc_js(__('WARNING: Are you sure you want to import this data? It will add new workspaces to your database.', 'professional-notebook')); ?>');">
                        <input type="hidden" name="action" value="pronb_import_app_data">
                        <?php wp_nonce_field('pronb_import_nonce'); ?>
                        
                        <input type="file" name="pronb_import_file" accept=".json" required />
                        <label style="display:block; margin:8px 0;"><input type="checkbox" name="pronb_import_settings" value="1"> <?php esc_html_e('Also restore the settings in the backup (replaces this site\'s branding, business profile, email texts and limits)', 'professional-notebook'); ?></label>
                        <button type="submit" class="button button-secondary"><?php esc_html_e('Upload & Import', 'professional-notebook'); ?></button>
                        <p class="description"><?php
                        /* translators: %s: the word "Important:" in bold */
                        echo sprintf(esc_html__('Select a .json file previously generated by the Export tool. %s Because user accounts cannot be safely migrated between different websites, you (the current Administrator) will be assigned as the Owner of all imported workspaces. You will need to re-invite your members.', 'professional-notebook'), '<strong>' . esc_html__('Important:', 'professional-notebook') . '</strong>'); ?></p>
                    </form>
                    </td>
            </tr>
        </table>
        <hr style="margin: 40px 0;">
        <h2><?php esc_html_e('Emergency Workspace Reassignment', 'professional-notebook'); ?></h2>
        <p><?php esc_html_e('If an owner is deleted from your WordPress site, use this tool to assign a workspace to a new user account.', 'professional-notebook'); ?></p>
        
        <form action="<?php echo esc_url(admin_url('admin-post.php')); ?>" method="post">
            <input type="hidden" name="action" value="pronb_reassign_workspace">
            <?php wp_nonce_field('pronb_reassign_nonce'); ?>
            <table class="form-table">
                <tr valign="top">
                    <th scope="row"><?php esc_html_e('Select Workspace', 'professional-notebook'); ?></th>
                    <td>
                        <select name="pronb_workspace_id" style="width: 100%; max-width: 400px;" required>
                            <?php foreach($workspaces as $ws): ?>
                                <option value="<?php echo esc_attr($ws->id); ?>"><?php echo esc_html($ws->workspace_name); ?></option>
                            <?php endforeach; ?>
                        </select>
                    </td>
                </tr>
                <tr valign="top">
                    <th scope="row"><?php esc_html_e('New Owner Email', 'professional-notebook'); ?></th>
                    <td>
                        <input type="email" name="pronb_new_owner_email" required style="width: 100%; max-width: 400px;" placeholder="user@domain.com" />
                    </td>
                </tr>
            </table>
            <?php submit_button(__('Assign New Owner', 'professional-notebook'), 'secondary'); ?>
        </form>
        </div>
    <?php
}

add_action('parse_request', 'pronb_serve_pwa_assets');
function pronb_serve_pwa_assets() {
    $request_uri = isset( $_SERVER['REQUEST_URI'] ) ? sanitize_text_field( wp_unslash( $_SERVER['REQUEST_URI'] ) ) : '';

    if (strpos($request_uri, 'pronb-manifest.json') !== false) {
        header('Content-Type: application/json');
        $app_url = get_option('pronb_app_login_url', site_url());
        $app_path = wp_parse_url($app_url, PHP_URL_PATH);
        if (!$app_path) $app_path = '/';

        echo wp_json_encode([
            "id" => "professional-notebook-app-v1", 
            "name" => pronb_app_name(),
            "short_name" => pronb_app_short_name(),
            "start_url" => $app_url,         
            "scope" => $app_path,            
            "display" => "standalone",
            "background_color" => "#f1f5f9",
            "theme_color" => "#0f172a",
            "icons" => array_map( function ( $size ) {
                $icon = pronb_app_icon( $size );
                return [ "src" => $icon[0], "sizes" => $icon[1] . "x" . $icon[2], "type" => $icon[3] ];
            }, [ 192, 512 ] )
        ]);
        exit;
    }

    if (strpos($request_uri, 'pronb-sw.js') !== false) {
        header('Content-Type: application/javascript');
        header('Service-Worker-Allowed: /'); 
        header('Cache-Control: no-cache');
        echo pronb_service_worker_js(); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- JavaScript file served as application/javascript.
        exit;
    }
}

/**
 * The app's brand, one option set by the notebook owner (the portal, from 1.0.0) or the
 * administrator (settings page): app_name, short_name, icon_id, logo_id, accent,
 * login_welcome, login_bg_id. 0.1.0's pronb_app_name and pronb_app_icon_id move into it.
 */
function pronb_brand_defaults() {
    return [ 'app_name' => '', 'short_name' => '', 'icon_id' => 0, 'logo_id' => 0, 'accent' => '', 'login_welcome' => '', 'login_bg_id' => 0 ];
}

function pronb_get_brand() {
    $brand = get_option( 'pronb_brand', [] );
    return array_merge( pronb_brand_defaults(), is_array( $brand ) ? array_intersect_key( $brand, pronb_brand_defaults() ) : [] );
}

/** Black or white text, whichever reads better on a hex colour (same rule as textOn() in the app). */
function pronb_text_on( $hex ) {
    $h = ltrim( (string) $hex, '#' );
    if ( 6 !== strlen( $h ) || ! ctype_xdigit( $h ) ) {
        return '#ffffff';
    }
    $l = ( 0.299 * hexdec( substr( $h, 0, 2 ) ) + 0.587 * hexdec( substr( $h, 2, 2 ) ) + 0.114 * hexdec( substr( $h, 4, 2 ) ) ) / 255;
    return $l > 0.6 ? '#0f172a' : '#ffffff';
}

/** An attachment id if it is an image, else 0. */
function pronb_sanitize_image_id( $value ) {
    $id = absint( $value );
    return ( $id && wp_attachment_is_image( $id ) ) ? $id : 0;
}

/** Cleans the fields given and keeps the stored values of the others, so a form can save just its own fields. */
function pronb_sanitize_brand( $value ) {
    $brand = pronb_get_brand();
    if ( ! is_array( $value ) ) return $brand;
    foreach ( $value as $key => $v ) {
        switch ( $key ) {
            case 'app_name':
            case 'short_name':
                $brand[ $key ] = pronb_sanitize_app_name( $v );
                break;
            case 'icon_id':
                $brand[ $key ] = pronb_sanitize_app_icon( $v );
                break;
            case 'logo_id':
            case 'login_bg_id':
                $brand[ $key ] = pronb_sanitize_image_id( $v );
                break;
            case 'accent':
                $brand[ $key ] = (string) sanitize_hex_color( (string) $v );
                break;
            case 'login_welcome':
                $brand[ $key ] = sanitize_textarea_field( (string) $v );
                break;
        }
    }
    return $brand;
}

/**
 * App name and icon (brand app_name and icon_id).
 * Used in the notebook header, the browser tab and the installed app.
 * Empty settings keep "Professional Notebook" and the bundled icon.
 */
function pronb_app_name() {
    $name = trim( (string) pronb_get_brand()['app_name'] );
    return '' !== $name ? $name : __( 'Professional Notebook', 'professional-notebook' );
}

/** Name under the icon on a home screen: the short name, the app name, or "Notebook". */
function pronb_app_short_name() {
    $brand = pronb_get_brand();
    $name = trim( (string) ( '' !== trim( (string) $brand['short_name'] ) ? $brand['short_name'] : $brand['app_name'] ) );
    return '' !== $name ? $name : __( 'Notebook', 'professional-notebook' );
}

function pronb_sanitize_app_name( $value ) {
    $value = sanitize_text_field( (string) $value );
    return function_exists( 'mb_substr' ) ? mb_substr( $value, 0, 60 ) : substr( $value, 0, 60 );
}

/** Keeps the attachment id only if it is an image, and makes its square app icon sizes. */
function pronb_sanitize_app_icon( $value ) {
    $id = absint( $value );
    if ( ! $id || ! wp_attachment_is_image( $id ) ) {
        return 0;
    }
    pronb_make_app_icon_sizes( $id );
    return $id;
}

/** Sizes the installed app needs: 192 and 512 (manifest), 180 (iPhone home screen). */
function pronb_app_icon_sizes() {
    return array( 180, 192, 512 );
}

/**
 * Creates square, cropped copies of the chosen image for the app icon and records them
 * in the attachment's metadata, so WordPress deletes them with the image.
 */
function pronb_make_app_icon_sizes( $id ) {
    $file = get_attached_file( $id );
    $meta = wp_get_attachment_metadata( $id );
    if ( ! $file || ! file_exists( $file ) || ! is_array( $meta ) ) {
        return;
    }
    if ( ! function_exists( 'image_make_intermediate_size' ) ) {
        require_once ABSPATH . 'wp-admin/includes/image.php';
    }
    $changed = false;
    foreach ( pronb_app_icon_sizes() as $size ) {
        $key = 'pronb-app-icon-' . $size;
        if ( ! empty( $meta['sizes'][ $key ]['file'] ) && file_exists( path_join( dirname( $file ), $meta['sizes'][ $key ]['file'] ) ) ) {
            continue;
        }
        $made = image_make_intermediate_size( $file, $size, $size, true );
        if ( $made ) {
            $meta['sizes'][ $key ] = $made;
            $changed = true;
        }
    }
    if ( $changed ) {
        wp_update_attachment_metadata( $id, $meta );
    }
}

/** The chosen icon's attachment id, or 0 for the bundled icon. */
function pronb_app_icon_id() {
    $id = absint( pronb_get_brand()['icon_id'] );
    return ( $id && wp_attachment_is_image( $id ) ) ? $id : 0;
}

/**
 * The app icon at a size (180, 192 or 512): array( url, width, height, mime type ).
 * Falls back to the closest copy WordPress has when the image was too small to crop.
 */
function pronb_app_icon( $size ) {
    $id = pronb_app_icon_id();
    if ( $id ) {
        $src = wp_get_attachment_image_src( $id, 'pronb-app-icon-' . $size );
        if ( ! $src || empty( $src[1] ) ) {
            $src = wp_get_attachment_image_src( $id, array( $size, $size ) );
        }
        if ( $src && ! empty( $src[0] ) ) {
            $type = wp_check_filetype( wp_parse_url( $src[0], PHP_URL_PATH ) );
            return array( $src[0], (int) $src[1], (int) $src[2], $type['type'] ? $type['type'] : 'image/png' );
        }
    }
    $bundled = $size > 192 ? 512 : 192;
    return array( PRONB_PLUGIN_URL . 'assets/icon-' . $bundled . '.png', $bundled, $bundled, 'image/png' );
}

// With a custom name, the notebook page's browser tab shows it instead of the page title.
add_filter( 'document_title_parts', 'pronb_app_document_title' );
function pronb_app_document_title( $parts ) {
    if ( '' !== trim( (string) pronb_get_brand()['app_name'] ) && pronb_is_app_page() ) {
        $parts['title'] = pronb_app_name();
    }
    return $parts;
}

// With a custom icon, the notebook page's browser tab shows it instead of the site icon.
add_action( 'wp_head', 'pronb_app_tab_icon', 1 );
function pronb_app_tab_icon() {
    if ( ! pronb_app_icon_id() || ! pronb_is_app_page() ) {
        return;
    }
    remove_action( 'wp_head', 'wp_site_icon', 99 );
    $icon = pronb_app_icon( 192 );
    echo '<link rel="icon" href="' . esc_url( $icon[0] ) . '" sizes="' . esc_attr( $icon[1] . 'x' . $icon[2] ) . '">' . "\n";
}

/**
 * Offline use (admin setting pronb_offline_mode; each person opts in per device).
 */
function pronb_offline_enabled() {
    return '1' === get_option( 'pronb_offline_mode', '0' );
}

function pronb_offline_default_notice() {
    return __( 'Your notebooks will be stored locally on this device so they open quickly and keep working without a connection. Changes you make offline sync when you are back online. Only turn this on for a device you trust.', 'professional-notebook' );
}

function pronb_offline_notice() {
    $notice = trim( (string) get_option( 'pronb_offline_notice', '' ) );
    return '' !== $notice ? $notice : pronb_offline_default_notice();
}

/**
 * The service worker. With offline use on, it answers the app page and its
 * scripts/styles from the copy the app stored on the device (pronb-shell-* cache)
 * when the network is down or slow. With it off, it deletes any stored copy.
 */
function pronb_service_worker_js() {
    $offline = pronb_offline_enabled() ? 'true' : 'false';
    $js = file_get_contents( PRONB_PLUGIN_DIR . 'assets/js/sw.js' ); // phpcs:ignore WordPress.WP.AlternativeFunctions.file_get_contents_file_get_contents -- Reading the plugin's own file.
    return str_replace( '__PRONB_OFFLINE__', $offline, (string) $js );
}

// The app page tells the service worker to drop the stored copy when nobody is signed in.
add_action( 'template_redirect', 'pronb_offline_page_header' );
function pronb_offline_page_header() {
    global $post;
    if ( is_singular() && is_a( $post, 'WP_Post' ) && has_shortcode( $post->post_content, 'professional_notebook_app' ) ) {
        header( 'X-PRONB-Offline: ' . ( is_user_logged_in() ? 'ok' : 'wipe' ) );
    }
}

// Logging out wipes this browser's offline copy on the next page it shows.
add_action( 'wp_logout', 'pronb_offline_flag_logout' );
function pronb_offline_flag_logout() {
    if ( ! headers_sent() ) {
        setcookie( 'pronb_offline_wipe', '1', time() + DAY_IN_SECONDS, COOKIEPATH ? COOKIEPATH : '/', COOKIE_DOMAIN, is_ssl(), false );
    }
}

add_action( 'wp_footer', 'pronb_offline_wipe_script', 1 );
add_action( 'login_footer', 'pronb_offline_wipe_script', 1 );
add_action( 'admin_footer', 'pronb_offline_wipe_script', 1 );
function pronb_offline_wipe_script() {
    if ( empty( $_COOKIE['pronb_offline_wipe'] ) || is_user_logged_in() ) return;
    $path = wp_json_encode( COOKIEPATH ? COOKIEPATH : '/' );
    $js = "
    (function () {
        function wipe() { try {
            if (window.caches) caches.keys().then(function (names) { names.forEach(function (n) { if (n.indexOf('pronb-shell-') === 0) caches.delete(n); }); });
            if (window.indexedDB && indexedDB.databases) indexedDB.databases().then(function (dbs) { dbs.forEach(function (d) { if (d.name && d.name.indexOf('pronb-offline-') === 0) indexedDB.deleteDatabase(d.name); }); });
            Object.keys(localStorage).forEach(function (k) { if (k.indexOf('pronb-offline-prefetched-') === 0) localStorage.removeItem(k); });
        } catch (e) {} }
        wipe();
        setTimeout(wipe, 3000); // again, after any background refresh still in flight
        document.cookie = 'pronb_offline_wipe=; Max-Age=0; path=' + " . $path . ";
    })();
    ";
    wp_print_inline_script_tag( $js );
}
add_action('admin_post_pronb_reassign_workspace', 'pronb_reassign_workspace');
function pronb_reassign_workspace() {
    if (!current_user_can('manage_options')) wp_die(esc_html__('Unauthorized', 'professional-notebook'));
    check_admin_referer('pronb_reassign_nonce');

    global $wpdb;
    $ws_id = isset( $_POST['pronb_workspace_id'] ) ? intval( $_POST['pronb_workspace_id'] ) : 0;
    $email = isset( $_POST['pronb_new_owner_email'] ) ? sanitize_email( wp_unslash( $_POST['pronb_new_owner_email'] ) ) : '';
    $user = get_user_by('email', $email);

    if (!$user) wp_die(esc_html__('User not found with that email.', 'professional-notebook'));

    $table = $wpdb->prefix . 'pronb_workspace_members';
    $existing = $wpdb->get_var($wpdb->prepare("SELECT id FROM %i WHERE workspace_id = %d AND user_id = %d", $table, $ws_id, $user->ID));

    if ($existing) {
        $wpdb->update($table, ['app_role' => 'owner'], ['id' => $existing]);
    } else {
        $wpdb->insert($table, ['workspace_id' => $ws_id, 'user_id' => $user->ID, 'app_role' => 'owner']);
    }

    wp_safe_redirect(admin_url('admin.php?page=professional-notebook&message=reassigned')); exit;
}

add_action('wp_head', 'pronb_inject_pwa_meta_tags');
function pronb_inject_pwa_meta_tags() {
    global $post;
    if ( is_a( $post, 'WP_Post' ) && has_shortcode( $post->post_content, 'professional_notebook_app' ) ) {
        $icon_url = pronb_app_icon( pronb_app_icon_id() ? 180 : 192 )[0];
        echo "\n";
        echo '<link rel="apple-touch-icon" href="' . esc_url($icon_url) . '">' . "\n";
        echo '<meta name="apple-mobile-web-app-capable" content="yes">' . "\n";
        echo '<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">' . "\n";
        echo '<meta name="apple-mobile-web-app-title" content="' . esc_attr( pronb_app_short_name() ) . '">' . "\n";
    }
}

/**
 * License for updates (Cielo License Server). Only in the builds published on
 * GitHub and GitLab; the WordPress.org build leaves it out.
 */
if ( file_exists( PRONB_PLUGIN_DIR . 'includes/license.php' ) ) {
    require_once PRONB_PLUGIN_DIR . 'includes/license.php';
}

/**
 * GitHub updater. Only in the builds published on GitHub and GitLab; the
 * WordPress.org build leaves this file out and is updated by WordPress.org.
 */
if ( file_exists( PRONB_PLUGIN_DIR . 'includes/github-updater.php' ) ) {
    require_once PRONB_PLUGIN_DIR . 'includes/github-updater.php';
}

add_shortcode( 'professional_notebook_app', 'pronb_render_app_shortcode' );
function pronb_render_app_shortcode() {
    // A "Delete my account" confirmation link, or the note after a deletion.
    $delete_card = pronb_render_delete_card();
    if ( '' !== $delete_card ) return $delete_card;

    if ( ! is_user_logged_in() ) {
        // A visitor following an invitation link: create an account or sign in to accept.
        $invite_card = pronb_render_invite_card();
        if ( '' !== $invite_card ) return $invite_card;
        // The notebook owner following the "Set up your notebook" link: choose a password.
        $setup_card = pronb_render_setup_card();
        if ( '' !== $setup_card ) return $setup_card;
        $brand    = pronb_get_brand();
        $accent   = ! empty( $brand['accent'] ) ? sanitize_hex_color( $brand['accent'] ) : '';
        $accent   = $accent ? $accent : '#0f766e';
        $logo     = ! empty( $brand['logo_id'] ) ? wp_get_attachment_image_url( (int) $brand['logo_id'], 'medium' ) : '';
        $logo     = $logo ? $logo : ( pronb_app_icon_id() ? pronb_app_icon( 192 )[0] : '' );
        $bg       = ! empty( $brand['login_bg_id'] ) ? wp_get_attachment_image_url( (int) $brand['login_bg_id'], 'large' ) : '';
        $welcome  = trim( (string) $brand['login_welcome'] );
        $business = function_exists( 'pronb_get_business' ) ? pronb_get_business() : array();
        $biz_name = trim( (string) ( $business['business_name'] ?? '' ) );
        $biz_bits = array_filter( array( trim( (string) ( $business['phone'] ?? '' ) ), trim( (string) ( $business['email'] ?? '' ) ) ) );
        $on_text  = pronb_text_on( $accent );
        ob_start();
        ?>
        <div class="pn-login<?php echo $bg ? ' has-bg' : ''; ?>" style="--pn-login-accent: <?php echo esc_attr( $accent ); ?>; --pn-login-on: <?php echo esc_attr( $on_text ); ?>;<?php echo $bg ? ' --pn-login-bg: url(' . esc_url( $bg ) . ');' : ''; ?>">
            <style>
                .pn-login { box-sizing: border-box; padding: 40px 16px; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; background: linear-gradient(var(--pn-login-accent) 0 170px, transparent 170px); border-radius: 12px; }
                .pn-login.has-bg { background: linear-gradient(rgba(15, 23, 42, .35), rgba(15, 23, 42, .35)), var(--pn-login-bg) center / cover no-repeat; }
                .pn-login *, .pn-login *::before, .pn-login *::after { box-sizing: border-box; }
                .pn-login-head { text-align: center; color: var(--pn-login-on); margin: 0 auto 18px; max-width: 400px; }
                .pn-login.has-bg .pn-login-head { color: #fff; }
                .pn-login-logo { display: block; max-width: 72px; max-height: 72px; margin: 0 auto 10px; border-radius: 14px; background: #fff; object-fit: contain; box-shadow: 0 2px 8px rgba(0,0,0,.15); }
                .pn-login-head h2 { margin: 0; font-size: 24px; line-height: 1.2; color: inherit; font-family: inherit; }
                .pn-login-head p { margin: 6px 0 0; font-size: 15px; line-height: 1.4; opacity: .95; }
                .pn-login-box { max-width: 400px; margin: 0 auto; padding: 26px; background: #fff; border-radius: 12px; box-shadow: 0 8px 24px rgba(15, 23, 42, .12); }
                .pn-login-box label { display: block; font-size: 14px; color: #334155; margin-bottom: 5px; font-weight: 600; }
                .pn-login-box input[type=text], .pn-login-box input[type=password] { width: 100%; padding: 11px 12px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 16px; color: #0f172a; background: #fff; }
                .pn-login-box input[type=text]:focus, .pn-login-box input[type=password]:focus { outline: 2px solid var(--pn-login-accent); outline-offset: 1px; border-color: transparent; }
                .pn-login-box p { margin: 0 0 16px; }
                .pn-login-row { display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; font-size: 14px; }
                .pn-login-row label { display: inline; font-weight: 400; margin: 0; color: #475569; cursor: pointer; }
                .pn-login-row a { color: var(--pn-login-accent); text-decoration: none; font-weight: 600; }
                .pn-login-box #wp-submit { width: 100%; background: var(--pn-login-accent); color: var(--pn-login-on); border: none; padding: 12px; border-radius: 8px; font-weight: 700; cursor: pointer; font-size: 16px; }
                .pn-login-box #wp-submit:focus-visible { outline: 3px solid #0f172a; outline-offset: 2px; }
                .pn-login-by { text-align: center; font-size: 13px; color: #64748b; margin: 16px auto 0; max-width: 400px; }
                .pn-login.has-bg .pn-login-by { color: #fff; }
            </style>
            <div class="pn-login-head">
                <?php if ( $logo ) : ?><img class="pn-login-logo" src="<?php echo esc_url( $logo ); ?>" alt="" /><?php endif; ?>
                <h2><?php echo esc_html( pronb_app_name() ); ?></h2>
                <?php if ( '' !== $welcome ) : ?><p class="pn-login-welcome"><?php echo esc_html( $welcome ); ?></p><?php endif; ?>
            </div>
            <div class="pn-login-box">
            <?php
            // "Forgot password?" and the reset link open in this card (includes/sign-in.php).
            $pronb_pw_body = function_exists( 'pronb_password_card_body' ) ? pronb_password_card_body() : '';
            if ( '' !== $pronb_pw_body ) :
                echo $pronb_pw_body; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- escaped where it is built.
            else :
            if ( shortcode_exists( 'nextend_social_login' ) ) {
                echo '<div style="display: flex; justify-content: center; margin-bottom: 25px;">' . do_shortcode( '[nextend_social_login provider="google"]' ) . '</div>';
                echo '<div style="display: flex; align-items: center; text-align: center; color: #94a3b8; font-size: 14px; margin-bottom: 20px;">
                        <div style="flex: 1; border-bottom: 1px solid #e2e8f0;"></div>
                        <span style="padding: 0 10px;">' . esc_html__('or login with email', 'professional-notebook') . '</span>
                        <div style="flex: 1; border-bottom: 1px solid #e2e8f0;"></div>
                      </div>';
            }
            ?>

            <?php
            // phpcs:ignore WordPress.Security.NonceVerification.Recommended -- only picks the message to show.
            if ( ! empty( $_GET['pronb_login_error'] ) ) :
                ?>
                <p class="pn-login-error" role="alert" style="padding: 10px 12px; background: #fef2f2; border: 1px solid #fecaca; color: #991b1b; border-radius: 8px; font-size: 14px;"><?php esc_html_e( 'That email or password is not right. Please try again, or use Forgot password.', 'professional-notebook' ); ?></p>
            <?php endif; ?>
            <form name="loginform" id="loginform" action="<?php echo esc_url( site_url( 'wp-login.php', 'login_post' ) ); ?>" method="post">
                <input type="hidden" name="pronb_login" value="1" />
                <p>
                    <label for="user_login"><?php esc_html_e( 'Email', 'professional-notebook' ); ?></label>
                    <input type="text" name="log" id="user_login" value="" autocomplete="username" autocapitalize="none" required />
                </p>
                <p>
                    <label for="user_pass"><?php esc_html_e( 'Password', 'professional-notebook' ); ?></label>
                    <input type="password" name="pwd" id="user_pass" value="" autocomplete="current-password" required />
                </p>
                <?php
                /** Fields other plugins add to the sign-in form (CAPTCHA, login limits, two-factor), as on wp-login.php. */
                do_action( 'login_form' );
                ?>
                <p class="pn-login-row">
                    <label><input name="rememberme" type="checkbox" id="rememberme" value="forever" /> <?php esc_html_e( 'Remember me', 'professional-notebook' ); ?></label>
                    <a href="<?php echo esc_url( function_exists( 'pronb_lost_password_url' ) ? add_query_arg( 'pronb_lost', '1', get_permalink() ) : wp_lostpassword_url() ); ?>"><?php esc_html_e( 'Forgot password?', 'professional-notebook' ); ?></a>
                </p>
                <p style="margin: 0;">
                    <input type="submit" name="wp-submit" id="wp-submit" value="<?php esc_attr_e( 'Sign in', 'professional-notebook' ); ?>" />
                    <?php // phpcs:ignore WordPress.Security.NonceVerification.Recommended -- a join code from an invite link, kept so the Join card shows after signing in. ?>
                    <input type="hidden" name="redirect_to" value="<?php echo esc_url( empty( $_GET['pronb_join'] ) ? get_permalink() : add_query_arg( 'pronb_join', pronb_clean_join_code( sanitize_text_field( wp_unslash( $_GET['pronb_join'] ) ) ), get_permalink() ) ); ?>" />
                </p>
            </form>
            <?php endif; ?>
            </div>
            <?php if ( '' !== $biz_name ) : ?>
                <p class="pn-login-by">
                    <?php
                    echo esc_html(
                        sprintf(
                            /* translators: %s: the business that runs this notebook */
                            __( 'Provided by %s', 'professional-notebook' ),
                            $biz_name
                        )
                    );
                    if ( $biz_bits ) {
                        echo ' &middot; ' . esc_html( implode( ' · ', $biz_bits ) );
                    }
                    ?>
                </p>
            <?php endif; ?>
        </div>
        <?php
        return ob_get_clean();
    }
    
    return '
        <div class="pn-native-app-header">
            ' . ( pronb_app_icon_id() ? '<img class="pn-native-app-icon" src="' . esc_url( pronb_app_icon( 192 )[0] ) . '" alt="" width="28" height="28">' : '' ) . '
            <h1>' . esc_html( pronb_app_name() ) . '</h1>
        </div>
        <div id="professional-notebook-root">' . esc_html__('Loading...', 'professional-notebook') . '</div>
    ';
}

/**
 * Signed-out visitors on the app page see a sign-in card that fires login_form like
 * wp-login.php. Some CAPTCHA plugins (reCAPTCHA ones especially) print their box from
 * login_form but load the service's script only from login_enqueue_scripts, so the box
 * stayed empty and nobody could sign in. Fire that hook here too, once, so those scripts
 * come along. Filter pronb_login_enqueue_scripts: false to skip.
 */
add_action( 'wp_enqueue_scripts', 'pronb_login_card_scripts', 30 );
function pronb_login_card_scripts() {
	if ( is_user_logged_in() || ! pronb_is_app_page() || did_action( 'login_enqueue_scripts' ) || ! apply_filters( 'pronb_login_enqueue_scripts', true ) ) {
		return;
	}
	do_action( 'login_enqueue_scripts' ); // phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound -- WordPress core's own hook.
}

/**
 * A wrong email or password typed on the app's sign-in card goes back to the card with a
 * message, instead of WordPress's own login page. Other errors (a CAPTCHA, a lockout from a
 * login limit plugin) stay on wp-login.php, which shows that plugin's own message.
 */
add_action( 'wp_login_failed', 'pronb_login_failed_back_to_app', 10, 2 );
function pronb_login_failed_back_to_app( $username, $error = null ) {
    // phpcs:disable WordPress.Security.NonceVerification.Missing -- wp-login.php has no nonce; this only picks where a failed sign-in lands.
    if ( empty( $_POST['pronb_login'] ) || empty( $_POST['redirect_to'] ) ) return;
    $codes = is_wp_error( $error ) ? $error->get_error_codes() : [ 'incorrect_password' ];
    if ( array_diff( $codes, [ 'invalid_username', 'invalid_email', 'incorrect_password' ] ) ) return;
    $back = wp_validate_redirect( esc_url_raw( wp_unslash( $_POST['redirect_to'] ) ), '' );
    // phpcs:enable
    if ( '' === $back ) return;
    wp_safe_redirect( add_query_arg( 'pronb_login_error', '1', $back ) );
    exit;
}

register_activation_hook( __FILE__, 'pronb_plugin_activation' );

/** Translations shipped in languages/ (a translation from translate.wordpress.org, if any, comes first). */
add_action( 'init', 'pronb_load_textdomain', 1 );
function pronb_load_textdomain() {
    load_plugin_textdomain( 'professional-notebook', false, dirname( plugin_basename( __FILE__ ) ) . '/languages' ); // phpcs:ignore PluginCheck.CodeAnalysis.DiscouragedFunctions.load_plugin_textdomainFound -- Not hosted on WordPress.org yet; the GitHub build ships its own .pot.
}
register_deactivation_hook( __FILE__, 'pronb_plugin_deactivation' );
/** Stop the daily email job; it is scheduled again on the next page load after reactivation. */
function pronb_plugin_deactivation() {
    wp_clear_scheduled_hook( 'pronb_daily_emails' );
    wp_clear_scheduled_hook( 'pronb_media_cleanup' );
    wp_clear_scheduled_hook( 'pronb_trash_purge' );
}
function pronb_plugin_activation( $network_wide = false ) {
    // Multisite: one notebook (one owner, one brand) per site, so the plugin is activated on
    // each site that needs it, never for the whole network at once.
    if ( is_multisite() && $network_wide ) {
        wp_die(
            esc_html__( 'Professional Notebook runs one notebook per site, with its own owner and brand. Activate it on each site that needs it (Sites > the site > Plugins), not for the whole network.', 'professional-notebook' ),
            esc_html__( 'Activate per site', 'professional-notebook' ),
            array( 'back_link' => true )
        );
    }
    pronb_upgrade_data();
    pronb_install_bundled_starter_kit();
}

function pronb_install_bundled_starter_kit() {
    global $wpdb;
    $existing_starter = get_option('pronb_starter_workspace_id', 0);
    if ($existing_starter > 0) return;

    $json_path = PRONB_PLUGIN_DIR . 'starter-kit.json';
    if (!file_exists($json_path)) $json_path = PRONB_PLUGIN_DIR . 'assets/starter-kit.json';
    if (!file_exists($json_path)) return;

    $json_data = file_get_contents($json_path);
    $data = json_decode($json_data, true);

    if (!$data || empty($data['workspaces'])) return;

    $admin_users = get_users(['role' => 'administrator', 'number' => 1]);
    $owner_id = !empty($admin_users) ? $admin_users[0]->ID : 1;

    $workspace_map = []; 
    $note_map = []; 
    $notes_to_relink = [];

    $ws = $data['workspaces'][0];
    
    $wpdb->insert($wpdb->prefix . 'pronb_workspaces', [
        'workspace_name' => sanitize_text_field($ws['workspace_name']),
        'theme_color'    => sanitize_text_field($ws['theme_color']),
        'join_code'      => pronb_generate_join_code(),
        'created_by'     => $owner_id
    ]);
    
    $new_ws_id = $wpdb->insert_id;
    $workspace_map[$ws['id']] = $new_ws_id;

    $wpdb->insert($wpdb->prefix . 'pronb_workspace_members', [
        'workspace_id' => $new_ws_id, 
        'user_id'      => $owner_id, 
        'app_role'     => 'owner'
    ]);

    update_option('pronb_starter_workspace_id', $new_ws_id);

    if (!empty($data['templates'])) {
        foreach ($data['templates'] as $t) {
            if ($t['workspace_id'] == $ws['id'] || $t['workspace_id'] == 0) {
                $new_template_id = pronb_import_template( $t, $new_ws_id );
            }
        }
    }

    if (!empty($data['notes'])) {
        foreach ($data['notes'] as $n) {
            if ($n['workspace_id'] == $ws['id']) {
                $new_note_id = wp_insert_post([
                    'post_title'   => sanitize_text_field($n['title']), 
                    'post_content' => pronb_encode_note_content($n['content']), 
                    'post_type'    => 'pronb_note_page', 
                    'post_status'  => 'publish', 
                    'post_parent'  => 0 
                ]);
                $note_map[$n['old_id']] = $new_note_id;
                update_post_meta($new_note_id, '_pronb_workspace_id', $new_ws_id);
                
                if ($n['parent_id'] > 0) {
                    $notes_to_relink[$new_note_id] = $n['parent_id'];
                }
            }
        }
    }

    foreach ($notes_to_relink as $new_child_id => $old_parent_id) {
        if (isset($note_map[$old_parent_id])) {
            wp_update_post(['ID' => $new_child_id, 'post_parent' => $note_map[$old_parent_id]]);
        }
    }
}
function pronb_create_custom_tables() {
    global $wpdb;
    require_once ABSPATH . 'wp-admin/includes/upgrade.php';
    
    $charset_collate = $wpdb->get_charset_collate();

    // One column per line: dbDelta compares tables line by line, and adds the
    // columns an older version lacks (data version 2 added kind to created_at).
    dbDelta("CREATE TABLE {$wpdb->prefix}pronb_workspaces (
  id bigint(20) NOT NULL AUTO_INCREMENT,
  workspace_name varchar(255) NOT NULL,
  theme_color varchar(7) NOT NULL,
  join_code varchar(12) NOT NULL,
  created_by bigint(20) NOT NULL,
  kind varchar(20) NOT NULL DEFAULT 'personal',
  logo_id bigint(20) NOT NULL DEFAULT 0,
  cover_id bigint(20) NOT NULL DEFAULT 0,
  contact longtext NULL,
  archived tinyint(1) NOT NULL DEFAULT 0,
  created_at datetime NULL,
  PRIMARY KEY  (id)
) $charset_collate;");
    dbDelta("CREATE TABLE {$wpdb->prefix}pronb_workspace_members (
  id bigint(20) NOT NULL AUTO_INCREMENT,
  workspace_id bigint(20) NOT NULL,
  user_id bigint(20) NOT NULL,
  app_role varchar(50) NOT NULL,
  PRIMARY KEY  (id),
  UNIQUE KEY workspace_user (workspace_id,user_id),
  KEY user_id (user_id)
) $charset_collate;");
    dbDelta("CREATE TABLE {$wpdb->prefix}pronb_invites (
  id bigint(20) NOT NULL AUTO_INCREMENT,
  workspace_id bigint(20) NOT NULL,
  email varchar(190) NOT NULL,
  token_hash char(64) NOT NULL,
  app_role varchar(50) NOT NULL,
  invited_by bigint(20) NOT NULL,
  created_at datetime NOT NULL,
  expires_at datetime NOT NULL,
  accepted_at datetime NULL,
  accepted_user_id bigint(20) NULL,
  PRIMARY KEY  (id),
  UNIQUE KEY token_hash (token_hash),
  KEY workspace_id (workspace_id),
  KEY email (email)
) $charset_collate;");
    // Data version 5: activity log of shared workspaces (includes/activity.php).
    dbDelta("CREATE TABLE {$wpdb->prefix}pronb_activity (
  id bigint(20) NOT NULL AUTO_INCREMENT,
  workspace_id bigint(20) NOT NULL,
  user_id bigint(20) NOT NULL,
  action varchar(32) NOT NULL,
  object_type varchar(20) NOT NULL DEFAULT '',
  object_id bigint(20) NOT NULL DEFAULT 0,
  title varchar(190) NOT NULL DEFAULT '',
  target_id bigint(20) NOT NULL DEFAULT 0,
  created_at datetime NOT NULL,
  PRIMARY KEY  (id),
  KEY workspace_created (workspace_id,created_at),
  KEY user_id (user_id),
  KEY created_at (created_at)
) $charset_collate;");
}

/**
 * Brings stored data up to PRONB_DATA_VERSION. Runs on activation and, because updates
 * don't re-run activation, on the first request after an update.
 */
function pronb_upgrade_data() {
    $from = (int) get_option( 'pronb_data_version', 0 );
    if ( $from >= 1 && $from < 4 ) {
        // Data version 4 adds a unique (workspace, user) key: remove duplicate rows first.
        pronb_remove_duplicate_members();
    }
    pronb_create_custom_tables();
    pronb_add_roles();
    if ( $from < 2 ) {
        // 0.1.0 kept the app name and icon in their own options.
        $old_name = get_option( 'pronb_app_name', null );
        $old_icon = get_option( 'pronb_app_icon_id', null );
        if ( null !== $old_name || null !== $old_icon ) {
            $brand = pronb_get_brand();
            if ( null !== $old_name && '' === $brand['app_name'] ) $brand['app_name'] = pronb_sanitize_app_name( $old_name );
            if ( null !== $old_icon && ! $brand['icon_id'] ) $brand['icon_id'] = absint( $old_icon );
            update_option( 'pronb_brand', $brand );
            delete_option( 'pronb_app_name' );
            delete_option( 'pronb_app_icon_id' );
        }
        // Existing workspaces become personal (the column default), except the notebook owner's.
        pronb_mark_owner_workspaces_shared( pronb_notebook_owner_id() );
    }
    if ( $from < 3 ) {
        // Owner and Manager rows of people who no longer run the notebook, deleted accounts.
        pronb_cleanup_access_rows();
    }
    update_option( 'pronb_data_version', PRONB_DATA_VERSION );
}

add_action( 'plugins_loaded', 'pronb_maybe_upgrade_data' );
function pronb_maybe_upgrade_data() {
    if ( (int) get_option( 'pronb_data_version', 0 ) < PRONB_DATA_VERSION ) {
        pronb_upgrade_data();
    }
}

/**
 * Keeps one members row per workspace and person: the one with the strongest role
 * (then the oldest row). Older versions could add the same person twice.
 */
function pronb_remove_duplicate_members() {
    global $wpdb;
    $table = $wpdb->prefix . 'pronb_workspace_members';
    // No SHOW TABLES check: older SQLite integrations don't answer it. A missing table
    // just gives no rows here (the error is not shown).
    $quiet = $wpdb->suppress_errors( true );
    // phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- One-time upgrade step.
    // Counted in PHP: older SQLite integrations turn HAVING into an invalid query.
    $groups = $wpdb->get_results( "SELECT workspace_id, user_id, COUNT(*) AS n FROM {$table} GROUP BY workspace_id, user_id" );
    $wpdb->suppress_errors( $quiet );
    $pairs = array_filter( (array) $groups, function ( $g ) { return (int) $g->n > 1; } );
    $rank  = [ 'owner' => 5, 'organizer' => 4, 'user' => 3, 'contributor' => 2, 'viewer' => 1 ];
    foreach ( (array) $pairs as $pair ) {
        $rows = $wpdb->get_results( $wpdb->prepare( "SELECT id, app_role FROM {$table} WHERE workspace_id = %d AND user_id = %d ORDER BY id ASC", $pair->workspace_id, $pair->user_id ) );
        $keep = null;
        foreach ( $rows as $row ) {
            if ( null === $keep || ( $rank[ $row->app_role ] ?? 0 ) > ( $rank[ $keep->app_role ] ?? 0 ) ) $keep = $row;
        }
        foreach ( $rows as $row ) {
            if ( (int) $row->id !== (int) $keep->id ) $wpdb->delete( $table, [ 'id' => (int) $row->id ], [ '%d' ] );
        }
    }
    pronb_forget_member_roles();
}

/** Workspaces the notebook owner created (and still owns) become shared workspaces. */
function pronb_mark_owner_workspaces_shared( $owner_id ) {
    global $wpdb;
    $owner_id = absint( $owner_id );
    if ( ! $owner_id ) return;
    $wpdb->query( $wpdb->prepare(
        "UPDATE {$wpdb->prefix}pronb_workspaces SET kind = 'shared' WHERE created_by = %d AND id IN (SELECT workspace_id FROM {$wpdb->prefix}pronb_workspace_members WHERE user_id = %d AND app_role = 'owner')",
        $owner_id,
        $owner_id
    ) );
    pronb_forget_workspace_state();
}

/**
 * Version of the stored data layout. Professional Notebook starts at 1; raise it
 * and add a migration when tables, post types or option names change.
 */
define( 'PRONB_DATA_VERSION', 5 );

add_action('admin_post_pronb_export_app_data', 'pronb_export_app_data');
function pronb_export_app_data() {
    if (!current_user_can('manage_options')) wp_die(esc_html__('Unauthorized', 'professional-notebook'));
    check_admin_referer('pronb_export_nonce'); 

    global $wpdb;

    $selected_ws = isset($_POST['pronb_export_workspaces']) ? array_map('intval', $_POST['pronb_export_workspaces']) : [];
    
    if (empty($selected_ws)) wp_die(esc_html__('Please select at least one workspace to export.', 'professional-notebook'));

    $ws_placeholders = implode(',', array_fill(0, count($selected_ws), '%d'));

    $data = [
        'version' => '1.0.0',
        'export_date' => current_time('mysql'),
        // phpcs:disable WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.PreparedSQLPlaceholders.UnfinishedPrepare -- $ws_placeholders is a list of %d placeholders.
        'workspaces' => $wpdb->get_results($wpdb->prepare("SELECT id, workspace_name, theme_color FROM {$wpdb->prefix}pronb_workspaces WHERE kind <> 'trash' AND id IN ($ws_placeholders)", ...$selected_ws), ARRAY_A),
        'members' => $wpdb->get_results($wpdb->prepare("SELECT m.workspace_id, m.app_role, u.user_email FROM {$wpdb->prefix}pronb_workspace_members m INNER JOIN {$wpdb->users} u ON m.user_id = u.ID WHERE m.workspace_id IN ($ws_placeholders)", ...$selected_ws), ARRAY_A),
        // phpcs:enable
        'cards' => [],
        'notes' => [],
        'templates' => []
    ];

    $notes = get_posts([
        'post_type' => 'pronb_note_page', 
        'posts_per_page' => -1, 
        'post_status' => 'any',
        'meta_query' => [['key' => '_pronb_workspace_id', 'value' => $selected_ws, 'compare' => 'IN']]
    ]);
    
    foreach ($selected_ws as $sel_ws) {
        $data['cards'][(string) $sel_ws] = pronb_workspace_card($sel_ws);
    }

    foreach($notes as $n) {
        $data['notes'][] = ['old_id' => $n->ID, 'title' => $n->post_title, 'content' => $n->post_content, 'parent_id' => $n->post_parent, 'workspace_id' => get_post_meta($n->ID, '_pronb_workspace_id', true)];
    }

    $templates = get_posts([
        'post_type' => 'pronb_template', 
        'posts_per_page' => -1, 
        'post_status' => 'any',
        'meta_query' => [
            'relation' => 'OR',
            [ 'key' => '_pronb_workspace_id', 'value' => [0, ''], 'compare' => 'IN' ], 
            [ 'key' => '_pronb_workspace_id', 'compare' => 'NOT EXISTS' ],              
            [ 'key' => '_pronb_workspace_id', 'value' => $selected_ws, 'compare' => 'IN' ] 
        ]
    ]);
    
    foreach($templates as $t) {
        $data['templates'][] = ['title' => $t->post_title, 'kind' => pronb_template_kind( $t->ID ), 'info' => pronb_template_info( $t->ID ), 'content' => $t->post_content, 'workspace_id' => get_post_meta($t->ID, '_pronb_workspace_id', true)];
    }

    // Version 2 (includes/backup.php): kind, archived, pictures, comments, files, settings.
    $data = pronb_backup_export_extras( $data, $selected_ws, ! empty( $_POST['pronb_export_files'] ), ! empty( $_POST['pronb_export_settings'] ) );

    nocache_headers();
    header('Content-Type: application/json');
    header('Content-Disposition: attachment; filename="professional-notebook-backup-' . gmdate('Y-m-d') . '.json"');
    echo wp_json_encode($data);
    exit;
}

add_action('admin_post_pronb_import_app_data', 'pronb_import_app_data');
function pronb_import_app_data() {
    if (!current_user_can('manage_options')) wp_die(esc_html__('Unauthorized', 'professional-notebook'));
    check_admin_referer('pronb_import_nonce');

    // phpcs:ignore WordPress.Security.ValidatedSanitizedInput.InputNotSanitized -- tmp_name is a path PHP chose; is_uploaded_file() checks it.
    $tmp_name = isset( $_FILES['pronb_import_file']['tmp_name'] ) ? (string) $_FILES['pronb_import_file']['tmp_name'] : '';
    if ( '' === $tmp_name || ! is_uploaded_file( $tmp_name ) ) wp_die(esc_html__('No file uploaded.', 'professional-notebook'));
    $json_data = file_get_contents( $tmp_name ); // phpcs:ignore WordPress.WP.AlternativeFunctions.file_get_contents_file_get_contents -- Reading the uploaded backup file.
    $data = json_decode($json_data, true);

    if (!$data || !isset($data['version']) || !isset($data['workspaces'])) wp_die(esc_html__('Invalid Backup File.', 'professional-notebook'));

    global $wpdb;
    $current_user_id = get_current_user_id();
    $workspace_map = []; $note_map = []; $notes_to_relink = [];

    if (!empty($data['workspaces'])) {
        foreach ($data['workspaces'] as $ws) {
            $wpdb->insert($wpdb->prefix . 'pronb_workspaces', [
                'workspace_name' => sanitize_text_field($ws['workspace_name']),
                'theme_color'    => sanitize_text_field($ws['theme_color']),
                'join_code'      => pronb_generate_join_code(),
                'created_by'     => $current_user_id
            ] + pronb_backup_workspace_columns( $ws ));
            $workspace_map[$ws['id']] = $wpdb->insert_id;
        }
    }

    if (!empty($data['members'])) {
        foreach ($data['members'] as $mem) {
            if(!isset($workspace_map[$mem['workspace_id']])) continue;
            
            $user = get_user_by('email', sanitize_email($mem['user_email']));
            if($user) {
                $wpdb->insert($wpdb->prefix . 'pronb_workspace_members', [
                    'workspace_id' => $workspace_map[$mem['workspace_id']],
                    'user_id'      => $user->ID,
                    'app_role'     => in_array($mem['app_role'] ?? '', pronb_allowed_roles(), true) ? $mem['app_role'] : 'viewer'
                ]);
            }
        }
    }

    foreach($workspace_map as $old_id => $new_id) {
        $has_owner = $wpdb->get_var($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->prefix}pronb_workspace_members WHERE workspace_id = %d AND app_role = 'owner'", $new_id));
        if ($has_owner == 0) {
            // Shared workspaces belong to the notebook owner (when there is one); others to whoever imports.
            $row = pronb_get_workspace_row( $new_id );
            $owner_id = ( $row && 'shared' === $row->kind && pronb_notebook_owner_id() ) ? pronb_notebook_owner_id() : $current_user_id;
            $wpdb->insert($wpdb->prefix . 'pronb_workspace_members', ['workspace_id' => $new_id, 'user_id' => $owner_id, 'app_role' => 'owner']);
        }
    }

    if (!empty($data['templates'])) {
        foreach ($data['templates'] as $t) {
            $new_ws_id = isset($workspace_map[$t['workspace_id']]) ? $workspace_map[$t['workspace_id']] : 0;
            pronb_import_template( $t, $new_ws_id );
        }
    }

    if (!empty($data['notes'])) {
        foreach ($data['notes'] as $n) {
            $new_note_id = wp_insert_post(['post_title' => sanitize_text_field($n['title']), 'post_content' => pronb_encode_note_content($n['content']), 'post_type' => 'pronb_note_page', 'post_status' => 'publish', 'post_parent' => 0]);
            $note_map[$n['old_id']] = $new_note_id;
            $new_ws_id = isset($workspace_map[$n['workspace_id']]) ? $workspace_map[$n['workspace_id']] : 0;
            update_post_meta($new_note_id, '_pronb_workspace_id', $new_ws_id);
            if ($n['parent_id'] > 0) $notes_to_relink[$new_note_id] = $n['parent_id'];
        }
    }
    foreach ($notes_to_relink as $new_child_id => $old_parent_id) {
        if (isset($note_map[$old_parent_id])) wp_update_post(['ID' => $new_child_id, 'post_parent' => $note_map[$old_parent_id]]);
    }

    // Workspace cards: pinned notes point at the new note ids.
    if (!empty($data['cards']) && is_array($data['cards'])) {
        foreach ($data['cards'] as $old_ws => $card) {
            if (!isset($workspace_map[$old_ws]) || !is_array($card)) continue;
            $pinned = [];
            foreach ((array) ($card['pinned'] ?? []) as $old_note) {
                if (isset($note_map[$old_note])) $pinned[] = $note_map[$old_note];
            }
            pronb_save_workspace_card($workspace_map[$old_ws], ['logo' => $card['logo'] ?? '', 'about' => $card['about'] ?? '', 'pinned' => $pinned]);
        }
    }

    $extras = pronb_backup_import_extras( $data, $workspace_map, $note_map, ! empty( $_POST['pronb_import_settings'] ) );

    wp_safe_redirect(admin_url('admin.php?page=professional-notebook&import=success&files=' . (int) $extras['media'] . '&comments=' . (int) $extras['comments'])); exit;
}


add_action('add_meta_boxes', 'pronb_template_meta_box');
function pronb_template_meta_box() {
    add_meta_box('pronb_template_workspace', __('Template Scope', 'professional-notebook'), 'pronb_template_meta_box_html', 'pronb_template', 'side', 'default');
}

function pronb_template_meta_box_html($post) {
    global $wpdb;
    $current_ws = get_post_meta($post->ID, '_pronb_workspace_id', true);
    if ($current_ws === '') $current_ws = 0; 
    
    $workspaces = $wpdb->get_results("SELECT id, workspace_name FROM {$wpdb->prefix}pronb_workspaces WHERE kind <> 'trash' ORDER BY workspace_name ASC");

    echo '<label for="pronb_workspace_id" style="font-weight:bold;">' . esc_html__('Assign to Workspace:', 'professional-notebook') . '</label>';
    echo '<select name="pronb_workspace_id" id="pronb_workspace_id" style="width:100%; margin-top:10px;">';
    echo '<option value="0" ' . selected($current_ws, 0, false) . '>🌎 ' . esc_html__('Global (All Workspaces)', 'professional-notebook') . '</option>';
    
    foreach($workspaces as $ws) {
        echo '<option value="' . esc_attr($ws->id) . '" ' . selected($current_ws, $ws->id, false) . '>📁 ' . esc_html($ws->workspace_name) . '</option>';
    }
    echo '</select>';
    echo '<p class="description">' . esc_html__('Global templates are available to everyone. Workspace templates are only visible inside the selected family/group.', 'professional-notebook') . '</p>';
    wp_nonce_field('pronb_save_template_scope', 'pronb_template_scope_nonce');
}

add_action('save_post_pronb_template', 'pronb_save_template_meta');
function pronb_save_template_meta($post_id) {
    if (!isset($_POST['pronb_template_scope_nonce']) || !wp_verify_nonce( sanitize_text_field( wp_unslash( $_POST['pronb_template_scope_nonce'] ) ), 'pronb_save_template_scope')) return;
    if (defined('DOING_AUTOSAVE') && DOING_AUTOSAVE) return;
    if (!current_user_can('edit_post', $post_id)) return;

    if (isset($_POST['pronb_workspace_id'])) {
        update_post_meta($post_id, '_pronb_workspace_id', intval($_POST['pronb_workspace_id']));
    }
}

add_filter('manage_pronb_template_posts_columns', 'pronb_template_columns');
function pronb_template_columns($columns) {
    $columns['workspace_scope'] = __('Workspace Scope', 'professional-notebook');
    return $columns;
}

add_action('manage_pronb_template_posts_custom_column', 'pronb_template_column_content', 10, 2);
function pronb_template_column_content($column, $post_id) {
    if ($column === 'workspace_scope') {
        $ws_id = get_post_meta($post_id, '_pronb_workspace_id', true);
        if (!$ws_id || $ws_id == 0) {
            echo '<span style="color:#0284c7; font-weight:bold;">🌎 ' . esc_html__('Global', 'professional-notebook') . '</span>';
        } else {
            global $wpdb;
            $name = $wpdb->get_var($wpdb->prepare("SELECT workspace_name FROM {$wpdb->prefix}pronb_workspaces WHERE id = %d", $ws_id));
            echo esc_html($name ? "📁 " . $name : __('Unknown Workspace', 'professional-notebook'));
        }
    }
}
/**
 * Recipe importer: fetch a public recipe page and pull out its schema.org Recipe data (JSON-LD).
 */
function pronb_api_scrape_recipe( $request ) {
    $params = $request->get_json_params();
    $ws     = intval( $params['workspace_id'] ?? 0 );

    // Only workspace members may use the importer, so the endpoint can't be used as an open URL fetcher.
    if ( ! pronb_user_can_edit_workspace( $ws ) ) {
        return pronb_forbidden();
    }

    $url = esc_url_raw( trim( (string) ( $params['url'] ?? '' ) ), [ 'http', 'https' ] );
    if ( empty( $url ) || ! wp_http_validate_url( $url ) ) {
        return new WP_Error( 'invalid_url', __( 'Please enter a valid http or https URL.', 'professional-notebook' ), [ 'status' => 400 ] );
    }

    // wp_safe_remote_get refuses private/loopback hosts and unsafe ports (SSRF protection).
    $response = wp_safe_remote_get( $url, [
        'timeout'             => 15,
        'redirection'         => 3,
        'limit_response_size' => 3 * MB_IN_BYTES,
        'user-agent'          => 'Mozilla/5.0 (compatible; ProfessionalNotebook recipe importer)',
    ] );
    if ( is_wp_error( $response ) ) {
        return new WP_Error( 'fetch_failed', __( 'Could not reach that page.', 'professional-notebook' ), [ 'status' => 502 ] );
    }
    $code = (int) wp_remote_retrieve_response_code( $response );
    if ( $code < 200 || $code >= 300 ) {
        /* translators: %d: HTTP status code */
        return new WP_Error( 'fetch_failed', sprintf( __( 'The page returned an error (HTTP %d).', 'professional-notebook' ), $code ), [ 'status' => 502 ] );
    }

    $html = wp_remote_retrieve_body( $response );
    preg_match_all( '#<script[^>]+type\s*=\s*["\']?application/ld\+json["\']?[^>]*>(.*?)</script>#is', $html, $matches );

    $recipes = [];
    foreach ( $matches[1] as $json_string ) {
        $data = json_decode( trim( html_entity_decode( $json_string, ENT_QUOTES | ENT_HTML5, 'UTF-8' ) ), true );
        if ( ! is_array( $data ) ) {
            $data = json_decode( trim( $json_string ), true );
        }
        if ( ! is_array( $data ) ) continue;

        foreach ( pronb_find_recipe_nodes( $data ) as $item ) {
            $ingredients = array_values( array_filter( array_map( 'pronb_recipe_clean_text', (array) ( $item['recipeIngredient'] ?? $item['ingredients'] ?? [] ) ) ) );
            $recipes[] = [
                'name'         => pronb_recipe_clean_text( $item['name'] ?? '' ) ?: __( 'Imported Recipe', 'professional-notebook' ),
                'servings'     => pronb_recipe_parse_servings( $item['recipeYield'] ?? null ),
                'ingredients'  => $ingredients,
                'instructions' => pronb_recipe_flatten_instructions( $item['recipeInstructions'] ?? [] ),
            ];
        }
    }

    return rest_ensure_response( $recipes );
}

/** Walk a JSON-LD document (arrays, @graph, nested nodes) and return every Recipe node. */
function pronb_find_recipe_nodes( $node, $depth = 0 ) {
    if ( ! is_array( $node ) || $depth > 6 ) return [];
    $found = [];
    $type  = $node['@type'] ?? '';
    if ( ( is_array( $type ) && in_array( 'Recipe', $type, true ) ) || 'Recipe' === $type ) {
        $found[] = $node;
        return $found;
    }
    foreach ( $node as $child ) {
        if ( is_array( $child ) ) {
            $found = array_merge( $found, pronb_find_recipe_nodes( $child, $depth + 1 ) );
        }
    }
    return $found;
}

/** Strip tags and entities from imported text so only plain text reaches the app. */
function pronb_recipe_clean_text( $value ) {
    if ( ! is_scalar( $value ) ) return '';
    $text = html_entity_decode( (string) $value, ENT_QUOTES | ENT_HTML5, 'UTF-8' );
    return trim( preg_replace( '/\s+/u', ' ', wp_strip_all_tags( $text ) ) );
}

/** Turn recipeInstructions (string, HowToStep list or HowToSection list) into a flat list of strings. */
function pronb_recipe_flatten_instructions( $instructions, $depth = 0 ) {
    if ( $depth > 4 ) return [];
    if ( is_string( $instructions ) ) {
        $parts = preg_split( '#(?:</p>|<br\s*/?>|\r?\n)+#i', $instructions );
        return array_values( array_filter( array_map( 'pronb_recipe_clean_text', $parts ) ) );
    }
    if ( ! is_array( $instructions ) ) return [];

    // A single HowToStep / HowToSection object rather than a list.
    if ( isset( $instructions['@type'] ) || isset( $instructions['text'] ) || isset( $instructions['itemListElement'] ) ) {
        $instructions = [ $instructions ];
    }

    $steps = [];
    foreach ( $instructions as $step ) {
        if ( is_string( $step ) ) {
            $steps = array_merge( $steps, pronb_recipe_flatten_instructions( $step, $depth + 1 ) );
        } elseif ( is_array( $step ) ) {
            if ( isset( $step['itemListElement'] ) ) {
                $section = pronb_recipe_clean_text( $step['name'] ?? '' );
                if ( $section ) $steps[] = $section . ':';
                $steps = array_merge( $steps, pronb_recipe_flatten_instructions( $step['itemListElement'], $depth + 1 ) );
            } else {
                $text = pronb_recipe_clean_text( $step['text'] ?? $step['name'] ?? '' );
                if ( $text ) $steps[] = $text;
            }
        }
    }
    return $steps;
}

/** recipeYield can be "4", "4 servings", ["4", "4 servings"] or a number. Return an int or null. */
function pronb_recipe_parse_servings( $yield ) {
    foreach ( (array) $yield as $value ) {
        if ( is_scalar( $value ) && preg_match( '/\d+/', (string) $value, $m ) ) {
            return max( 1, (int) $m[0] );
        }
    }
    return null;
}
