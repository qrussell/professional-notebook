<?php
// Uninstalls Professional Notebook twice: with the default setting nothing but the scheduled
// jobs goes; with "Delete all notebook data too" on, checks that only its own data is gone: Family Notebook's
// data (when it is installed), user accounts and the rest of the site stay.
// SITE=/tmp/pronb-site/site php tests/site/uninstall_check.php   (destructive: rebuild the site after)
// Run it after the other suites, so there is data of every kind to remove.
$_SERVER['HTTP_HOST']='localhost:8099'; $_SERVER['REQUEST_URI']='/';
require getenv('SITE').'/wp-load.php';
require_once ABSPATH.'wp-admin/includes/plugin.php';
global $wpdb;
$results = array();
function pronb_uc_check( $name, $ok, $info = '' ) {
	global $results;
	$results[] = (bool) $ok;
	echo ( $ok ? 'PASS ' : 'FAIL ' ), $name, ( $ok ? '' : ' ' . $info ), "\n";
}
$count = function ( $sql ) use ( $wpdb ) { return (int) $wpdb->get_var( $sql ); };
$fn = file_exists( WP_PLUGIN_DIR . '/family-notebook/family-notebook.php' );
$pn_types = "'pronb_note_page','pronb_template','pronb_announcement','pronb_media'";
$before_posts = $count( "SELECT COUNT(*) FROM {$wpdb->posts} WHERE post_type IN ($pn_types)" );
$before_famnb = $count( "SELECT COUNT(*) FROM {$wpdb->posts} WHERE post_type LIKE 'famnb\\_%'" );
$before_famnb_meta = $count( "SELECT COUNT(*) FROM {$wpdb->postmeta} WHERE meta_key LIKE '\\_famnb\\_%'" );
$before_famnb_opts = $count( "SELECT COUNT(*) FROM {$wpdb->options} WHERE option_name LIKE 'famnb\\_%'" );
$other_post = wp_insert_post( array( 'post_title' => 'Keep me', 'post_status' => 'publish', 'post_type' => 'post' ) );
update_post_meta( $other_post, 'keep_me', '1' );
// Note history: a revision of a note (and one of the other post, which must stay).
$pn_note = (int) $wpdb->get_var( "SELECT ID FROM {$wpdb->posts} WHERE post_type = 'pronb_note_page' LIMIT 1" );
$note_rev  = _wp_put_post_revision( get_post( $pn_note ) );
$other_rev = _wp_put_post_revision( get_post( $other_post ) );
$uploads = wp_upload_dir( null, false );
pronb_uc_check( 'there is Professional Notebook data to remove', $before_posts > 0, $before_posts );

// Default: deleting the plugin keeps the data (setting "Delete all notebook data too" off).
delete_option( 'pronb_delete_data' );
$before_tables = $wpdb->get_col( "SELECT name FROM sqlite_master WHERE type='table' AND name LIKE '%pronb%'" );
$before_opts   = $count( "SELECT COUNT(*) FROM {$wpdb->options} WHERE option_name LIKE 'pronb\\_%'" );
$before_owner  = get_user_by( 'login', 'owner' )->roles;
$before_files  = file_exists( $uploads['basedir'] . '/professional-notebook' );
// In its own PHP process: uninstall_plugin() includes uninstall.php with include_once, so a
// second uninstall in this process would do nothing.
$sub = tempnam( sys_get_temp_dir(), 'pronb-uc' );
file_put_contents( $sub, "<?php \$_SERVER['HTTP_HOST']='localhost:8099'; \$_SERVER['REQUEST_URI']='/'; require '" . ABSPATH . "wp-load.php'; require_once ABSPATH.'wp-admin/includes/plugin.php'; deactivate_plugins( 'professional-notebook/professional-notebook.php' ); uninstall_plugin( 'professional-notebook/professional-notebook.php' ); echo 'done';" );
$out = shell_exec( escapeshellarg( PHP_BINARY ) . ' ' . escapeshellarg( $sub ) );
unlink( $sub );
wp_cache_flush();
wp_roles()->for_site();
pronb_uc_check( 'setting off: the plugin was uninstalled', 'done' === trim( (string) $out ) && ! is_plugin_active( 'professional-notebook/professional-notebook.php' ), $out );
pronb_uc_check( 'setting off: tables kept', $before_tables === $wpdb->get_col( "SELECT name FROM sqlite_master WHERE type='table' AND name LIKE '%pronb%'" ) );
pronb_uc_check( 'setting off: notes, templates and files kept', $before_posts === $count( "SELECT COUNT(*) FROM {$wpdb->posts} WHERE post_type IN ($pn_types)" ) && $before_files === file_exists( $uploads['basedir'] . '/professional-notebook' ) );
pronb_uc_check( 'setting off: settings kept', $before_opts === $count( "SELECT COUNT(*) FROM {$wpdb->options} WHERE option_name LIKE 'pronb\\_%'" ) );
pronb_uc_check( 'setting off: roles kept (the owner is still Notebook Owner)', $before_owner === get_user_by( 'login', 'owner' )->roles && get_role( 'pronb_member' ) );
pronb_uc_check( 'setting off: scheduled jobs stopped', ! wp_next_scheduled( 'pronb_daily_emails' ) && ! wp_next_scheduled( 'pronb_media_cleanup' ) );
// Installing it again brings everything back; then delete with the setting on.
$act = activate_plugin( 'professional-notebook/professional-notebook.php' );
pronb_uc_check( 'reactivated with the data still there', null === $act && $before_posts === $count( "SELECT COUNT(*) FROM {$wpdb->posts} WHERE post_type IN ($pn_types)" ), is_wp_error( $act ) ? $act->get_error_message() : '' );
update_option( 'pronb_delete_data', '1' );
deactivate_plugins( 'professional-notebook/professional-notebook.php' );
uninstall_plugin( 'professional-notebook/professional-notebook.php' );
wp_cache_flush();

$tables = $wpdb->get_col( "SELECT name FROM sqlite_master WHERE type='table' AND name LIKE '%pronb%'" );
pronb_uc_check( 'no pronb tables left', empty( $tables ), implode( ', ', $tables ) );
pronb_uc_check( 'no note versions (revisions) left', $note_rev && ! get_post( $note_rev ) && 0 === $count( "SELECT COUNT(*) FROM {$wpdb->posts} WHERE post_type = 'revision' AND post_parent NOT IN ( SELECT ID FROM {$wpdb->posts} )" ) );
pronb_uc_check( 'other posts keep their revisions', $other_rev && get_post( $other_rev ) );
pronb_uc_check( 'no pronb posts left', 0 === $count( "SELECT COUNT(*) FROM {$wpdb->posts} WHERE post_type IN ($pn_types)" ) );
$orphans = $count( "SELECT COUNT(*) FROM {$wpdb->postmeta} WHERE post_id NOT IN (SELECT ID FROM {$wpdb->posts})" );
pronb_uc_check( 'no post meta left behind for the deleted posts', 0 === $orphans, $orphans );
$meta = $count( "SELECT COUNT(*) FROM {$wpdb->postmeta} WHERE meta_key LIKE '\\_pronb\\_%'" );
pronb_uc_check( 'no _pronb_ post meta left', 0 === $meta, $meta );
pronb_uc_check( 'no note comments left', 0 === $count( "SELECT COUNT(*) FROM {$wpdb->comments} WHERE comment_type = 'pronb_comment'" ) );
$opts = $wpdb->get_col( "SELECT option_name FROM {$wpdb->options} WHERE option_name LIKE '%pronb%'" );
pronb_uc_check( 'no pronb options or transients left', empty( $opts ), implode( ', ', $opts ) );
$umeta = $wpdb->get_col( "SELECT DISTINCT meta_key FROM {$wpdb->usermeta} WHERE meta_key LIKE 'pronb\\_%'" );
pronb_uc_check( 'no pronb user meta left', empty( $umeta ), implode( ', ', $umeta ) );
wp_roles()->for_site();
$roles = array_filter( array_keys( wp_roles()->roles ), function ( $r ) { return 0 === strpos( $r, 'pronb_' ); } );
pronb_uc_check( 'pronb roles removed', empty( $roles ), implode( ', ', $roles ) );
pronb_uc_check( 'administrators lose the pronb capabilities', ! get_role( 'administrator' )->has_cap( 'pronb_manage_notebook' ) && ! get_role( 'administrator' )->has_cap( 'pronb_manage_workspaces' ) );
$users = array();
foreach ( array( 'owner', 'staff', 'client', 'admin' ) as $u ) {
	$o = get_user_by( 'login', $u );
	$users[ $u ] = $o ? implode( '+', $o->roles ) : 'GONE';
}
pronb_uc_check( 'notebook users keep their accounts as Subscribers', 'subscriber' === $users['owner'] && 'subscriber' === $users['staff'] && 'subscriber' === $users['client'], json_encode( $users ) );
pronb_uc_check( 'the site admin stays an administrator', 'administrator' === $users['admin'], $users['admin'] );
pronb_uc_check( 'no scheduled jobs left', ! wp_next_scheduled( 'pronb_daily_emails' ) && ! wp_next_scheduled( 'pronb_media_cleanup' ) && ! wp_next_scheduled( 'pronb_send_comment_alerts' ) && ! wp_next_scheduled( 'pronb_trash_purge' ) );
pronb_uc_check( 'private files folder removed', ! file_exists( $uploads['basedir'] . '/professional-notebook' ) );
pronb_uc_check( 'other posts and their meta are untouched', 'Keep me' === get_the_title( $other_post ) && '1' === get_post_meta( $other_post, 'keep_me', true ) );
if ( $fn ) {
	$ft = $wpdb->get_col( "SELECT name FROM sqlite_master WHERE type='table' AND name LIKE '%famnb%'" );
	pronb_uc_check( 'Family Notebook tables kept', count( $ft ) >= 2, implode( ', ', $ft ) );
	pronb_uc_check( 'Family Notebook posts kept', $before_famnb > 0 && $before_famnb === $count( "SELECT COUNT(*) FROM {$wpdb->posts} WHERE post_type LIKE 'famnb\\_%'" ) );
	pronb_uc_check( 'Family Notebook post meta kept', $before_famnb_meta === $count( "SELECT COUNT(*) FROM {$wpdb->postmeta} WHERE meta_key LIKE '\\_famnb\\_%'" ) );
	pronb_uc_check( 'Family Notebook options kept', $before_famnb_opts > 0 && $before_famnb_opts === $count( "SELECT COUNT(*) FROM {$wpdb->options} WHERE option_name LIKE 'famnb\\_%'" ) );
	pronb_uc_check( 'Family Notebook still active', is_plugin_active( 'family-notebook/family-notebook.php' ) );
}
wp_delete_post( $other_post, true );
$passed = count( array_filter( $results ) );
echo "\n$passed/" . count( $results ) . " passed\n";
exit( $passed === count( $results ) ? 0 : 1 );
