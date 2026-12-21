<?php
// Activates the plugins, creates test users with application passwords and the app pages.
$_SERVER['HTTP_HOST']='localhost:8099'; $_SERVER['REQUEST_URI']='/';
require getenv('SITE').'/wp-load.php';
require_once ABSPATH.'wp-admin/includes/plugin.php';
$fn = file_exists(WP_PLUGIN_DIR.'/family-notebook/family-notebook.php');
if ($fn) activate_plugin('family-notebook/family-notebook.php');
activate_plugin('professional-notebook/professional-notebook.php');
$creds = ['admin'=>['id'=>1]];
foreach (['organizer','member','viewer','outsider'] as $u) {
    $id = username_exists($u) ?: wp_insert_user(['user_login'=>$u,'user_pass'=>"$u-pass-123",'user_email'=>"$u@example.test",'display_name'=>ucfirst($u),'role'=>'subscriber']);
    $creds[$u] = ['id'=>$id];
}
// 1.0.0 site roles: the notebook owner, a staff member and two clients.
foreach (['owner'=>'pronb_owner','staff'=>'pronb_staff','client'=>'pronb_member','client2'=>'pronb_member'] as $u=>$role) {
    $id = username_exists($u) ?: wp_insert_user(['user_login'=>$u,'user_pass'=>"$u-pass-123",'user_email'=>"$u@example.test",'display_name'=>ucfirst($u),'role'=>$role]);
    $creds[$u] = ['id'=>$id];
}
update_option('pronb_owner_user_id', $creds['owner']['id']);
// The suites add test accounts to workspaces directly; roles_test.py and invite_ui.js check the default (accept link).
update_option('pronb_invite_existing', 'add');
// The suites create many workspaces and invitations as the same test clients; limits_test.py checks the defaults.
update_option('pronb_client_limits', ['invite'=>true,'workspaces'=>0,'invites_day'=>0,'storage_mb'=>0,'site_storage_mb'=>0]);
foreach ($creds as $u=>$c) { $pw = WP_Application_Passwords::create_new_application_password($c['id'], ['name'=>'test']); $creds[$u]['app'] = $pw[0]; }
wp_insert_post(['post_title'=>'Pro','post_name'=>'pro','post_content'=>'[professional_notebook_app]','post_status'=>'publish','post_type'=>'page']);
update_option('pronb_app_login_url', home_url('/pro/'));
update_option('pronb_page_layout', 'app'); // Divi runs switch to 'theme' (run-all.sh divi).
if ($fn) {
    wp_insert_post(['post_title'=>'Family','post_name'=>'family','post_content'=>'[family_notebook_app]','post_status'=>'publish','post_type'=>'page']);
    update_option('famnb_app_login_url', home_url('/family/'));
}
update_option('permalink_structure','/%postname%/');
file_put_contents(getenv('CREDS'), json_encode($creds));
global $wpdb;
foreach (['pronb','famnb'] as $p) echo "$p: workspaces ", (int) $wpdb->get_var("SELECT COUNT(*) FROM {$wpdb->prefix}{$p}_workspaces"), ", notes ", (int) $wpdb->get_var("SELECT COUNT(*) FROM {$wpdb->posts} WHERE post_type='{$p}_note_page'"), "\n";
