<?php
// Uninstalls Professional Notebook and shows that only pronb_ data is gone.
// SITE=/tmp/pronb-site/site php tests/site/uninstall_check.php   (destructive: rebuild the site after)
$_SERVER['HTTP_HOST']='localhost:8099'; $_SERVER['REQUEST_URI']='/';
require getenv('SITE').'/wp-load.php';
require_once ABSPATH.'wp-admin/includes/plugin.php';
deactivate_plugins('professional-notebook/professional-notebook.php');
uninstall_plugin('professional-notebook/professional-notebook.php');
global $wpdb;
echo "tables: ", implode(', ', $wpdb->get_col("SELECT name FROM sqlite_master WHERE type='table' AND (name LIKE '%famnb%' OR name LIKE '%pronb%')")), "\n";
foreach (['famnb','pronb'] as $p) echo "$p: posts ", $wpdb->get_var("SELECT COUNT(*) FROM {$wpdb->posts} WHERE post_type IN ('{$p}_note_page','{$p}_template')"), ", options ", $wpdb->get_var("SELECT COUNT(*) FROM {$wpdb->options} WHERE option_name LIKE '{$p}%'"), "\n";
$users = array();
foreach (['owner','staff','client','admin'] as $u) { $o = get_user_by('login', $u); $users[] = "$u=" . ($o ? implode('+', $o->roles) : 'GONE'); }
echo "users: ", implode(', ', $users), "\n";
wp_roles()->for_site();
echo "pronb roles left: ", implode(', ', array_filter(array_keys(wp_roles()->roles), function ($r) { return 0 === strpos($r, 'pronb_'); })) ?: 'none', "\n";
echo "admin keeps pronb caps: ", get_role('administrator')->has_cap('pronb_manage_notebook') ? 'yes' : 'no', "\n";
echo "rate-limit transients: ", $wpdb->get_var("SELECT COUNT(*) FROM {$wpdb->options} WHERE option_name LIKE '%pronb_rl_%'"), "\n";
echo "announcements left: ", $wpdb->get_var("SELECT COUNT(*) FROM {$wpdb->posts} WHERE post_type = 'pronb_announcement'"), "\n";
echo "stay-in-touch user meta left: ", $wpdb->get_var("SELECT COUNT(*) FROM {$wpdb->usermeta} WHERE meta_key IN ('pronb_last_seen','pronb_dismissed','pronb_hide_footer','pronb_marketing_consent','pronb_marketing_consent_history')"), "\n";
