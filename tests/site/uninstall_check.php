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
