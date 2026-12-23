<?php
/**
 * The WordPress admin settings page (Professional Notebook in the admin menu), in tabs (UI13, #27):
 * Overview (health check), Page and owner, App, Notes and email, License, Backup, Advanced.
 *
 * Every tab is in the page and only the current one shows: all plain settings are one form (one
 * settings group, so a setting missing from the form would be reset), and switching tabs keeps
 * what was typed. ?tab=<id> picks the tab, also without JavaScript; assets/js/admin-settings.js
 * switches without a reload and opens the tab that holds a link's #anchor.
 *
 * The health check reuses the Site Health tests (includes/site-health.php) and adds the service
 * worker, which the administrator's browser checks itself (assets/js/admin-settings.js).
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/** The tabs, in order: id => label. License only in builds that have it. */
function pronb_settings_tabs() {
	$tabs = array(
		'overview' => __( 'Overview', 'professional-notebook' ),
		'page'     => __( 'Page and owner', 'professional-notebook' ),
		'app'      => __( 'App', 'professional-notebook' ),
		'notes'    => __( 'Notes and email', 'professional-notebook' ),
		'license'  => __( 'License', 'professional-notebook' ),
		'backup'   => __( 'Backup', 'professional-notebook' ),
		'advanced' => __( 'Advanced', 'professional-notebook' ),
	);
	if ( ! function_exists( 'pronb_render_license_box' ) ) {
		unset( $tabs['license'] );
	}
	return $tabs;
}

/** Address of a tab, with an optional #anchor. */
function pronb_settings_url( $tab = 'overview', $anchor = '' ) {
	return admin_url( 'admin.php?page=professional-notebook&tab=' . $tab ) . ( '' !== $anchor ? '#' . $anchor : '' );
}

function pronb_settings_current_tab() {
	// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- Only picks which tab shows.
	$tab = isset( $_GET['tab'] ) ? sanitize_key( wp_unslash( $_GET['tab'] ) ) : '';
	return isset( pronb_settings_tabs()[ $tab ] ) ? $tab : 'overview';
}

/** Attributes of a tab's part of the page; $tabs may name several (space separated). */
function pronb_settings_panel( $tabs, $current ) {
	printf( 'class="pronb-tab-panel" data-tab="%s"%s', esc_attr( $tabs ), in_array( $current, explode( ' ', $tabs ), true ) ? '' : ' hidden' );
}

/* ---------- Health check ---------- */

/** Texts for the service worker check, which runs in the browser. */
function pronb_settings_worker_strings() {
	return array(
		// The app registers it at the root of the site's domain, also when WordPress is in a folder.
		'url'      => preg_replace( '#^(https?://[^/]+).*$#', '$1', home_url( '/' ) ) . '/pronb-sw.js',
		'good'     => __( 'Good', 'professional-notebook' ),
		'critical' => __( 'Needs fixing', 'professional-notebook' ),
		'unknown'  => __( 'Not checked', 'professional-notebook' ),
		/* translators: %s: address of the service worker file */
		'unknownText' => __( 'WordPress admin is on another address than the site, so your browser can\'t check from here. Open %s: it should show JavaScript code, not a page.', 'professional-notebook' ),
		'ok'       => __( 'The app can be installed and used offline', 'professional-notebook' ),
		'okText'   => __( 'Browsers can load the service worker (/pronb-sw.js), which installing and offline use need.', 'professional-notebook' ),
		'bad'      => __( 'The app can\'t be installed or used offline', 'professional-notebook' ),
		'badText'  => __( 'The address /pronb-sw.js does not answer with the app\'s service worker. WordPress makes this file, so the web server, a cache or a security plugin is probably answering first. Ask your host to pass /pronb-sw.js and /pronb-manifest.json to WordPress.', 'professional-notebook' ),
		'insecure' => __( 'Browsers only install apps and keep them offline on a secure (https) site. Add an SSL certificate and change the site address to https.', 'professional-notebook' ),
	);
}

/** The checks the server can answer, each with where to fix it: [ result, url, link text ]. */
function pronb_settings_health() {
	return array(
		array( pronb_site_health_page(), pronb_settings_url( 'page', 'pronb-app-page-box' ), __( 'Notebook page', 'professional-notebook' ) ),
		array( pronb_site_health_owner(), pronb_settings_url( 'page', 'pronb-owner-box' ), __( 'Notebook owner', 'professional-notebook' ) ),
		array( pronb_site_health_mail(), '', '' ),
		array( pronb_site_health_cron(), '', '' ),
		array( pronb_site_health_two_factor(), admin_url( 'plugin-install.php?s=two-factor&tab=search&type=term' ), __( 'Find a two-factor plugin', 'professional-notebook' ) ),
	);
}

function pronb_settings_status_labels() {
	return array(
		'good'        => __( 'Good', 'professional-notebook' ),
		'recommended' => __( 'Recommended', 'professional-notebook' ),
		'critical'    => __( 'Needs fixing', 'professional-notebook' ),
	);
}

function pronb_render_settings_overview() {
	$labels = pronb_settings_status_labels();
	// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- Only picks which notice to show after a redirect.
	$mail = isset( $_GET['pronb_mail'] ) ? sanitize_key( wp_unslash( $_GET['pronb_mail'] ) ) : '';
	$me   = wp_get_current_user()->user_email;
	?>
	<h2><?php esc_html_e( 'Health check', 'professional-notebook' ); ?></h2>
	<p><?php esc_html_e( 'What the notebook needs to work for the business and its clients.', 'professional-notebook' ); ?></p>
	<?php if ( 'sent' === $mail ) : ?>
		<?php /* translators: %s: email address */ ?>
		<div class="notice notice-success inline"><p><?php echo esc_html( sprintf( __( 'Test email sent to %s. If it doesn\'t arrive within a few minutes, look in the spam folder.', 'professional-notebook' ), $me ) ); ?></p></div>
	<?php elseif ( 'failed' === $mail ) : ?>
		<div class="notice notice-error inline"><p><?php esc_html_e( 'The test email could not be sent. The reason is shown below.', 'professional-notebook' ); ?></p></div>
	<?php endif; ?>
	<ul class="pronb-health">
		<?php foreach ( pronb_settings_health() as $row ) : ?>
			<?php list( $check, $url, $link ) = $row; ?>
			<li data-check="<?php echo esc_attr( $check['test'] ); ?>" data-status="<?php echo esc_attr( $check['status'] ); ?>">
				<span class="pronb-health-status"><?php echo esc_html( $labels[ $check['status'] ] ); ?></span>
				<div>
					<strong><?php echo esc_html( $check['label'] ); ?></strong>
					<?php echo wp_kses_post( $check['description'] ); ?>
					<?php if ( 'good' !== $check['status'] && '' !== $url ) : ?>
						<p><a class="button" href="<?php echo esc_url( $url ); ?>"><?php echo esc_html( $link ); ?></a></p>
					<?php endif; ?>
					<?php if ( 'pronb_mail' === $check['test'] ) : ?>
						<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
							<input type="hidden" name="action" value="pronb_test_email" />
							<?php wp_nonce_field( 'pronb_test_email', 'pronb_test_email_nonce' ); ?>
							<?php /* translators: %s: email address */ ?>
							<button class="button"><?php echo esc_html( sprintf( __( 'Send a test email to %s', 'professional-notebook' ), $me ) ); ?></button>
						</form>
					<?php endif; ?>
				</div>
			</li>
		<?php endforeach; ?>
		<li data-check="pronb_worker" data-status="checking" id="pronb-worker-check">
			<span class="pronb-health-status"><?php esc_html_e( 'Checking', 'professional-notebook' ); ?></span>
			<div>
				<strong><?php esc_html_e( 'Installing and offline use', 'professional-notebook' ); ?></strong>
				<p><?php esc_html_e( 'Your browser checks whether it can load the app\'s service worker (/pronb-sw.js). This needs JavaScript.', 'professional-notebook' ); ?></p>
			</div>
		</li>
	</ul>
	<?php
}

add_action( 'admin_post_pronb_test_email', 'pronb_handle_test_email' );
/** Sends a test email to the administrator who asked. */
function pronb_handle_test_email() {
	if ( ! current_user_can( 'manage_options' ) ) {
		wp_die( esc_html__( 'You do not have permission to do this.', 'professional-notebook' ), 403 );
	}
	check_admin_referer( 'pronb_test_email', 'pronb_test_email_nonce' );
	$sent = pronb_send_mail(
		wp_get_current_user()->user_email,
		/* translators: %s: app name */
		sprintf( __( 'Test email from %s', 'professional-notebook' ), pronb_app_name() ),
		'<html><body style="font-family: sans-serif; color: #334155;"><p>' . esc_html__( 'Email works: invitations, alerts and setup links from the notebook can be sent from this site.', 'professional-notebook' ) . '</p></body></html>'
	);
	if ( $sent ) {
		// An older failure is out of date once an email goes out again.
		delete_option( 'pronb_mail_failed' );
	}
	wp_safe_redirect( add_query_arg( 'pronb_mail', $sent ? 'sent' : 'failed', pronb_settings_url() ) );
	exit;
}

/* ---------- The page ---------- */

function pronb_render_admin_settings() {
    if ( ! current_user_can( 'manage_options' ) ) return;

    global $wpdb;
    $workspaces = $wpdb->get_results("SELECT id, workspace_name FROM {$wpdb->prefix}pronb_workspaces WHERE kind <> 'trash' ORDER BY workspace_name ASC");
    $starter_ws = get_option('pronb_starter_workspace_id', 0);
    $current    = pronb_settings_current_tab();
    ?>
    <style>
        .pronb-tab-panel[hidden] { display: none; }
        .pronb-health { max-width: 760px; margin: 16px 0; background: #fff; border: 1px solid #c3c4c7; }
        .pronb-health li { display: flex; gap: 16px; margin: 0; padding: 14px 16px; border-top: 1px solid #f0f0f1; }
        .pronb-health li:first-child { border-top: 0; }
        .pronb-health li > div { flex: 1; min-width: 0; }
        .pronb-health p { margin: 4px 0 8px; }
        .pronb-health-status { flex: 0 0 104px; align-self: flex-start; text-align: center; font-size: 12px; font-weight: 600; line-height: 1; padding: 6px 4px; border-radius: 12px; background: #f0f0f1; color: #3c434a; }
        .pronb-health [data-status="good"] .pronb-health-status { background: #d5f0dc; color: #00450c; }
        .pronb-health [data-status="recommended"] .pronb-health-status { background: #fcf0c3; color: #614200; }
        .pronb-health [data-status="critical"] .pronb-health-status { background: #facfd2; color: #691c1c; }
        @media (max-width: 600px) { .pronb-health li { flex-direction: column; gap: 8px; } .pronb-health-status { flex-basis: auto; padding: 6px 12px; } }
    </style>
    <div class="wrap" id="pronb-settings">
        <h1><?php esc_html_e('Professional Notebook', 'professional-notebook'); ?></h1>
        <?php settings_errors(); ?>
        <nav class="nav-tab-wrapper" aria-label="<?php esc_attr_e('Settings sections', 'professional-notebook'); ?>">
            <?php foreach ( pronb_settings_tabs() as $id => $label ) : ?>
                <a class="nav-tab<?php echo $id === $current ? ' nav-tab-active' : ''; ?>" href="<?php echo esc_url( pronb_settings_url( $id ) ); ?>" data-tab="<?php echo esc_attr( $id ); ?>"<?php echo $id === $current ? ' aria-current="page"' : ''; ?>><?php echo esc_html( $label ); ?></a>
            <?php endforeach; ?>
        </nav>

        <div <?php pronb_settings_panel( 'overview', $current ); ?>>
            <?php pronb_render_settings_overview(); ?>
        </div>
        <div <?php pronb_settings_panel( 'page', $current ); ?>>
            <?php pronb_render_app_page_box(); ?>
            <?php pronb_render_owner_box(); ?>
        </div>
        <?php if ( function_exists( 'pronb_render_license_box' ) ) : ?>
            <div <?php pronb_settings_panel( 'license', $current ); ?>>
                <?php pronb_render_license_box(); ?>
            </div>
        <?php endif; ?>

        <form method="post" action="options.php" id="pronb-settings-form">
            <?php settings_fields( 'pronb_settings_group' ); ?>
            <div <?php pronb_settings_panel( 'app', $current ); ?>>
                <table class="form-table" role="presentation">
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
                            <input type="url" name="pronb_app_login_url" value="<?php echo esc_attr( pronb_app_url() ); ?>" style="width: 100%; max-width: 400px;" />
                            <p class="description"><?php
                            /* translators: %s: the [professional_notebook_app] shortcode */
                            echo sprintf(esc_html__('The address of the page with the %s shortcode. Sign-in links, invitations and emails point here. The Notebook page box (Page and owner tab) fills it in for you.', 'professional-notebook'), '<code>[professional_notebook_app]</code>'); ?></p>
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
            </div>
            <div <?php pronb_settings_panel( 'notes', $current ); ?>>
                <table class="form-table" role="presentation">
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
                </table>
            </div>
            <div <?php pronb_settings_panel( 'advanced', $current ); ?>>
                <table class="form-table" role="presentation">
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
                </table>
            </div>
            <div <?php pronb_settings_panel( 'app notes advanced', $current ); ?>>
                <?php submit_button(); ?>
            </div>
        </form>

        <div <?php pronb_settings_panel( 'backup', $current ); ?>>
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
        </div>
        <div <?php pronb_settings_panel( 'advanced', $current ); ?>>
            <?php if ( isset( $_GET['message'] ) && 'reassigned' === $_GET['message'] ) : // phpcs:ignore WordPress.Security.NonceVerification.Recommended -- Only picks which notice to show. ?>
                <div class="notice notice-success inline"><p><?php esc_html_e( 'The workspace has a new owner.', 'professional-notebook' ); ?></p></div>
            <?php endif; ?>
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
    </div>
    <?php
}
