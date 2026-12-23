<?php
/**
 * Full backup (security and gaps review 2026-12-21, gap 3, #46).
 *
 * Backup version 2 adds to Settings > Export Backup what version 1 left out:
 * - each workspace's kind (shared or personal), archived flag, contact and logo/cover pictures;
 * - note comments (author by email, threads kept);
 * - private Photos and Files (optional, "Include photos and files"), with the notes' blocks
 *   pointed at the new copies on import;
 * - the notebook's settings (optional, "Include settings": branding, business profile, email
 *   texts, comment and footer switches, client limits, blocks and storage settings), restored only
 *   when "Restore settings" is ticked on import, through each setting's own cleaning.
 * Files are checked on import like uploads (allowed types only, content must match the type).
 * Version 1 backups still import as before.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

define( 'PRONB_BACKUP_VERSION', '2' );

/** Settings carried by a backup (without the pronb_ prefix). Never keys, license or owner. */
function pronb_backup_setting_keys() {
	return apply_filters( 'pronb_backup_setting_keys', array( 'brand', 'business', 'email', 'comments', 'footer', 'consent_text', 'client_limits', 'invite_existing', 'disabled_blocks', 'email_alerts', 'media_enabled', 'media_quota_mb', 'media_file_mb', 'offline_mode', 'offline_notice', 'page_layout', 'toolbar_roles' ) );
}

/* ---------- Pictures (WordPress media library images: workspace logo/cover, brand, business) ---------- */

/** An image attachment as { name, mime, data } (base64), or null. At most 8 MB. */
function pronb_backup_image_out( $id ) {
	$id   = absint( $id );
	$path = $id && wp_attachment_is_image( $id ) ? get_attached_file( $id ) : '';
	if ( ! $path || ! is_readable( $path ) || filesize( $path ) > 8 * MB_IN_BYTES ) {
		return null;
	}
	return array(
		'name' => wp_basename( $path ),
		'mime' => (string) get_post_mime_type( $id ),
		'data' => base64_encode( (string) file_get_contents( $path ) ), // phpcs:ignore WordPress.PHP.DiscouragedPHPFunctions.obfuscation_base64_encode, WordPress.WP.AlternativeFunctions.file_get_contents_file_get_contents -- Backup of the site's own file.
	);
}

/** Decodes base64 file data; '' when it is not valid. */
function pronb_backup_bytes( $item, $max ) {
	if ( ! is_array( $item ) || ! isset( $item['data'] ) || ! is_string( $item['data'] ) || strlen( $item['data'] ) > ( $max * 4 / 3 ) + 8 ) {
		return '';
	}
	$bytes = base64_decode( $item['data'], true ); // phpcs:ignore WordPress.PHP.DiscouragedPHPFunctions.obfuscation_base64_decode -- Backup file data.
	return false === $bytes ? '' : $bytes;
}

/**
 * Writes bytes to a temp file and lets WordPress check that the content matches an allowed type.
 *
 * @return array|null { tmp, ext, type, name } or null.
 */
function pronb_backup_checked_file( $bytes, $name, $mimes ) {
	if ( '' === $bytes ) {
		return null;
	}
	require_once ABSPATH . 'wp-admin/includes/file.php';
	$name = sanitize_file_name( wp_basename( (string) $name ) );
	$tmp  = wp_tempnam( $name );
	file_put_contents( $tmp, $bytes ); // phpcs:ignore WordPress.WP.AlternativeFunctions.file_put_contents_file_put_contents -- Temp file for the type check.
	$check = wp_check_filetype_and_ext( $tmp, $name, $mimes );
	if ( empty( $check['ext'] ) || empty( $check['type'] ) ) {
		wp_delete_file( $tmp );
		return null;
	}
	return array( 'tmp' => $tmp, 'ext' => $check['ext'], 'type' => $check['type'], 'name' => $name );
}

/** Puts a backed-up picture in the media library; returns the new attachment id or 0. */
function pronb_backup_image_in( $item ) {
	$mimes = array( 'jpg|jpeg|jpe' => 'image/jpeg', 'png' => 'image/png', 'webp' => 'image/webp', 'gif' => 'image/gif' );
	$file  = pronb_backup_checked_file( pronb_backup_bytes( $item, 8 * MB_IN_BYTES ), is_array( $item ) ? ( $item['name'] ?? 'image' ) : 'image', $mimes );
	if ( ! $file ) {
		return 0;
	}
	$upload = wp_upload_bits( pathinfo( $file['name'], PATHINFO_FILENAME ) . '.' . $file['ext'], null, (string) file_get_contents( $file['tmp'] ) ); // phpcs:ignore WordPress.WP.AlternativeFunctions.file_get_contents_file_get_contents -- Checked temp file.
	wp_delete_file( $file['tmp'] );
	if ( ! empty( $upload['error'] ) ) {
		return 0;
	}
	$id = wp_insert_attachment( array( 'post_mime_type' => $file['type'], 'post_title' => sanitize_text_field( pathinfo( $file['name'], PATHINFO_FILENAME ) ), 'post_status' => 'inherit' ), $upload['file'] );
	if ( ! $id || is_wp_error( $id ) ) {
		return 0;
	}
	require_once ABSPATH . 'wp-admin/includes/image.php';
	wp_update_attachment_metadata( $id, wp_generate_attachment_metadata( $id, $upload['file'] ) );
	return (int) $id;
}

/* ---------- Export ---------- */

/**
 * Adds the version 2 parts to an export.
 *
 * @param array $data     Version 1 export (workspaces, members, cards, notes, templates).
 * @param int[] $ws_ids   Workspaces chosen.
 * @param bool  $files    Include private photos and files.
 * @param bool  $settings Include the notebook's settings.
 */
function pronb_backup_export_extras( $data, $ws_ids, $files, $settings ) {
	global $wpdb;
	$data['version'] = PRONB_BACKUP_VERSION;
	$data['images']  = array();
	$image           = function ( $id ) use ( &$data ) {
		$id = absint( $id );
		if ( $id && ! isset( $data['images'][ $id ] ) ) {
			$out = pronb_backup_image_out( $id );
			if ( $out ) {
				$data['images'][ $id ] = $out;
			}
		}
		return isset( $data['images'][ $id ] ) ? $id : 0;
	};

	foreach ( $data['workspaces'] as $i => $ws ) {
		$row = pronb_get_workspace_row( (int) $ws['id'] );
		if ( $row ) {
			$data['workspaces'][ $i ]['kind']     = 'shared' === $row->kind ? 'shared' : 'personal';
			$data['workspaces'][ $i ]['archived'] = (int) $row->archived;
			$contact = json_decode( (string) $row->contact, true );
			if ( is_array( $contact ) && ! empty( $contact['photo_id'] ) ) {
				$contact['photo_id'] = $image( $contact['photo_id'] );
			}
			$data['workspaces'][ $i ]['contact'] = is_array( $contact ) ? $contact : null;
			$data['workspaces'][ $i ]['logo_id']  = $image( $row->logo_id );
			$data['workspaces'][ $i ]['cover_id'] = $image( $row->cover_id );
		}
		unset( $data['workspaces'][ $i ]['join_code'] );
	}

	// Comments on the exported notes.
	$data['comments'] = array();
	$note_ids         = wp_list_pluck( $data['notes'], 'old_id' );
	if ( $note_ids ) {
		$comments = get_comments( array( 'pronb_comments' => true, 'type' => 'pronb_comment', 'post__in' => array_map( 'intval', $note_ids ), 'status' => 'all', 'orderby' => 'comment_ID', 'order' => 'ASC' ) );
		foreach ( $comments as $c ) {
			$data['comments'][] = array(
				'old_id'     => (int) $c->comment_ID,
				'note_id'    => (int) $c->comment_post_ID,
				'parent'     => (int) $c->comment_parent,
				'email'      => $c->user_id && get_userdata( $c->user_id ) ? get_userdata( $c->user_id )->user_email : (string) $c->comment_author_email,
				'name'       => (string) $c->comment_author,
				'content'    => (string) $c->comment_content,
				'date_gmt'   => (string) $c->comment_date_gmt,
			);
		}
	}

	// Private photos and files.
	$data['media'] = array();
	if ( $files && $ws_ids ) {
		$posts = get_posts( array( 'post_type' => 'pronb_media', 'post_status' => 'any', 'posts_per_page' => -1, 'meta_query' => array( array( 'key' => '_pronb_workspace_id', 'value' => array_map( 'intval', $ws_ids ), 'compare' => 'IN' ) ) ) ); // phpcs:ignore WordPress.DB.SlowDBQuery
		$up    = wp_upload_dir( null, false );
		foreach ( $posts as $m ) {
			$entry = array( 'old_id' => (int) $m->ID, 'workspace_id' => (int) get_post_meta( $m->ID, '_pronb_workspace_id', true ), 'note_id' => (int) $m->post_parent, 'name' => $m->post_title );
			foreach ( array( 'file' => '_pronb_file', 'thumb' => '_pronb_thumb' ) as $key => $meta ) {
				$rel  = (string) get_post_meta( $m->ID, $meta, true );
				$path = '' !== $rel && false === strpos( $rel, '..' ) ? trailingslashit( $up['basedir'] ) . $rel : '';
				$entry[ $key ] = $path && is_readable( $path ) ? array( 'name' => wp_basename( $path ), 'data' => base64_encode( (string) file_get_contents( $path ) ) ) : null; // phpcs:ignore WordPress.PHP.DiscouragedPHPFunctions.obfuscation_base64_encode, WordPress.WP.AlternativeFunctions.file_get_contents_file_get_contents -- Backup of the plugin's own files.
			}
			if ( pronb_is_document( $m->ID ) ) {
				$sender       = get_userdata( (int) get_post_meta( $m->ID, '_pronb_doc_by', true ) );
				$entry['doc'] = array( 'item' => (string) get_post_meta( $m->ID, '_pronb_doc_item', true ), 'email' => $sender ? $sender->user_email : '', 'date_gmt' => $m->post_date_gmt );
			}
			if ( $entry['file'] ) {
				$data['media'][] = $entry;
			}
		}
	}

	// Settings.
	if ( $settings ) {
		$data['settings'] = array();
		foreach ( pronb_backup_setting_keys() as $key ) {
			$v = get_option( 'pronb_' . $key, null );
			if ( null !== $v ) {
				$data['settings'][ $key ] = $v;
			}
		}
		foreach ( array( 'brand' => array( 'icon_id', 'logo_id', 'login_bg_id' ), 'business' => array( 'photo_id' ) ) as $opt => $keys ) {
			foreach ( $keys as $k ) {
				if ( isset( $data['settings'][ $opt ][ $k ] ) ) {
					$data['settings'][ $opt ][ $k ] = $image( $data['settings'][ $opt ][ $k ] );
				}
			}
		}
	}
	return $data;
}

/* ---------- Import ---------- */

/** Workspace columns from a version 2 backup row. */
function pronb_backup_workspace_columns( $ws ) {
	return array(
		'kind'     => ( isset( $ws['kind'] ) && 'shared' === $ws['kind'] ) ? 'shared' : 'personal',
		'archived' => ! empty( $ws['archived'] ) ? 1 : 0,
	);
}

/**
 * Restores the version 2 parts after workspaces and notes were imported.
 *
 * @param array $data          Backup.
 * @param array $workspace_map Old workspace id => new id.
 * @param array $note_map      Old note id => new id.
 * @param bool  $settings      Restore the notebook's settings.
 */
function pronb_backup_import_extras( $data, $workspace_map, $note_map, $settings ) {
	global $wpdb;
	$images = array();
	$image  = function ( $old ) use ( &$images, $data ) {
		$old = absint( $old );
		if ( ! $old || empty( $data['images'][ $old ] ) ) {
			return 0;
		}
		if ( ! isset( $images[ $old ] ) ) {
			$images[ $old ] = pronb_backup_image_in( $data['images'][ $old ] );
		}
		return $images[ $old ];
	};

	foreach ( (array) ( $data['workspaces'] ?? array() ) as $ws ) {
		if ( ! is_array( $ws ) || ! isset( $workspace_map[ $ws['id'] ?? '' ] ) ) {
			continue;
		}
		$new = (int) $workspace_map[ $ws['id'] ];
		$set = array();
		if ( ! empty( $ws['contact'] ) && is_array( $ws['contact'] ) ) {
			$contact = $ws['contact'];
			if ( ! empty( $contact['photo_id'] ) ) {
				$contact['photo_id'] = $image( $contact['photo_id'] );
			}
			$set['contact'] = wp_json_encode( pronb_sanitize_business( $contact, pronb_business_defaults() ) );
		}
		foreach ( array( 'logo_id', 'cover_id' ) as $k ) {
			if ( ! empty( $ws[ $k ] ) ) {
				$set[ $k ] = $image( $ws[ $k ] );
			}
		}
		if ( $set ) {
			$wpdb->update( $wpdb->prefix . 'pronb_workspaces', $set, array( 'id' => $new ) ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery
		}
		pronb_forget_workspace_state( $new );
	}

	// Photos and files, then the notes' blocks point at the new copies.
	$media_map = array();
	foreach ( (array) ( $data['media'] ?? array() ) as $m ) {
		if ( ! is_array( $m ) || ! isset( $workspace_map[ $m['workspace_id'] ?? '' ] ) ) {
			continue;
		}
		$new = pronb_backup_media_in( $m, (int) $workspace_map[ $m['workspace_id'] ], (int) ( $note_map[ $m['note_id'] ?? 0 ] ?? 0 ) );
		if ( $new ) {
			$media_map[ (int) $m['old_id'] ] = $new;
		}
	}
	foreach ( $note_map as $new_note ) {
		$post    = get_post( $new_note );
		$content = $post ? json_decode( $post->post_content, true ) : null;
		if ( ! is_array( $content ) || ! pronb_media_ids_in_content( $content ) ) {
			continue;
		}
		$content = pronb_backup_remap_media( $content, $media_map );
		wp_update_post( array( 'ID' => $new_note, 'post_content' => pronb_encode_note_content( $content ) ) );
	}

	// Comments: authors found by email on this site; others keep their name only.
	$comment_map = array();
	foreach ( (array) ( $data['comments'] ?? array() ) as $c ) {
		if ( ! is_array( $c ) || ! isset( $note_map[ $c['note_id'] ?? '' ] ) ) {
			continue;
		}
		$user = ! empty( $c['email'] ) ? get_user_by( 'email', sanitize_email( $c['email'] ) ) : false;
		$id   = wp_insert_comment( array(
			'comment_post_ID'      => (int) $note_map[ $c['note_id'] ],
			'comment_parent'       => (int) ( $comment_map[ $c['parent'] ?? 0 ] ?? 0 ),
			'comment_type'         => 'pronb_comment',
			'comment_approved'     => 1,
			'user_id'              => $user ? $user->ID : 0,
			'comment_author'       => $user ? $user->display_name : sanitize_text_field( (string) ( $c['name'] ?? '' ) ),
			'comment_author_email' => $user ? $user->user_email : '',
			'comment_content'      => sanitize_textarea_field( (string) ( $c['content'] ?? '' ) ),
			'comment_date_gmt'     => preg_match( '/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/', (string) ( $c['date_gmt'] ?? '' ) ) ? $c['date_gmt'] : current_time( 'mysql', true ),
			'comment_date'         => preg_match( '/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/', (string) ( $c['date_gmt'] ?? '' ) ) ? get_date_from_gmt( $c['date_gmt'] ) : current_time( 'mysql' ),
		) );
		if ( $id ) {
			$comment_map[ (int) $c['old_id'] ] = (int) $id;
		}
	}

	// Settings, each through its own cleaning.
	if ( $settings && ! empty( $data['settings'] ) && is_array( $data['settings'] ) ) {
		$s = $data['settings'];
		foreach ( array( 'brand' => array( 'icon_id', 'logo_id', 'login_bg_id' ), 'business' => array( 'photo_id' ) ) as $opt => $keys ) {
			foreach ( $keys as $k ) {
				if ( isset( $s[ $opt ][ $k ] ) && is_array( $s[ $opt ] ) ) {
					$s[ $opt ][ $k ] = $image( $s[ $opt ][ $k ] );
				}
			}
		}
		pronb_backup_restore_settings( $s );
	}
	return array( 'media' => count( $media_map ), 'comments' => count( $comment_map ) );
}

/** Photos and Files blocks: old media ids to new ones (a file that didn't come back is dropped). */
function pronb_backup_remap_media( $content, $map ) {
	$fix = function ( $blocks ) use ( $map ) {
		foreach ( $blocks as $bi => $block ) {
			if ( ! is_array( $block ) || ! in_array( $block['type'] ?? '', array( 'photos', 'files' ), true ) ) {
				continue;
			}
			$items = array();
			foreach ( (array) ( $block['items'] ?? array() ) as $item ) {
				if ( is_array( $item ) && ! empty( $item['mediaId'] ) ) {
					if ( empty( $map[ (int) $item['mediaId'] ] ) ) {
						continue;
					}
					$item['mediaId'] = $map[ (int) $item['mediaId'] ];
					unset( $item['url'] );
				}
				$items[] = $item;
			}
			$blocks[ $bi ]['items'] = $items;
		}
		return $blocks;
	};
	if ( isset( $content['tabs'] ) && is_array( $content['tabs'] ) ) {
		foreach ( $content['tabs'] as $ti => $tab ) {
			if ( is_array( $tab ) && isset( $tab['blocks'] ) && is_array( $tab['blocks'] ) ) {
				$content['tabs'][ $ti ]['blocks'] = $fix( $tab['blocks'] );
			}
		}
		return $content;
	}
	return $fix( $content );
}

/** One private file back into a workspace's folder, checked like an upload. Returns the new id or 0. */
function pronb_backup_media_in( $m, $ws, $note ) {
	$base = $m['file']['name'] ?? '';
	$ext  = strtolower( pathinfo( (string) $base, PATHINFO_EXTENSION ) );
	$name = sanitize_file_name( pathinfo( (string) ( $m['name'] ?? 'file' ), PATHINFO_FILENAME ) ) . ( $ext ? '.' . $ext : '' );
	$file = pronb_backup_checked_file( pronb_backup_bytes( $m['file'] ?? null, 200 * MB_IN_BYTES ), $name, pronb_media_mimes( 'file' ) );
	if ( ! $file ) {
		return 0;
	}
	$store = function ( $tmp, $ext ) use ( $ws ) {
		$dir = pronb_media_base() . '/' . $ws;
		wp_mkdir_p( $dir );
		pronb_media_protect( $dir );
		$fname = wp_generate_password( 32, false, false ) . '.' . $ext;
		if ( ! @rename( $tmp, $dir . '/' . $fname ) ) { // phpcs:ignore WordPress.PHP.NoSilencedErrors, WordPress.WP.AlternativeFunctions.rename_rename -- Moving a checked temp file into the private folder.
			wp_delete_file( $tmp );
			return '';
		}
		return PRONB_MEDIA_DIR . '/' . $ws . '/' . $fname;
	};
	$rel = $store( $file['tmp'], $file['ext'] );
	if ( '' === $rel ) {
		return 0;
	}
	$thumb_rel = '';
	if ( 0 === strpos( $file['type'], 'image/' ) && ! empty( $m['thumb'] ) ) {
		$thumb = pronb_backup_checked_file( pronb_backup_bytes( $m['thumb'], 8 * MB_IN_BYTES ), 'thumb.' . strtolower( pathinfo( (string) ( $m['thumb']['name'] ?? '' ), PATHINFO_EXTENSION ) ), pronb_media_mimes( 'photo' ) );
		$thumb_rel = $thumb ? $store( $thumb['tmp'], $thumb['ext'] ) : '';
	}
	$up   = wp_upload_dir( null, false );
	$path = trailingslashit( $up['basedir'] ) . $rel;
	$size = 0 === strpos( $file['type'], 'image/' ) ? @getimagesize( $path ) : false; // phpcs:ignore WordPress.PHP.NoSilencedErrors
	$id   = wp_insert_post( array( 'post_type' => 'pronb_media', 'post_status' => 'publish', 'post_title' => mb_substr( sanitize_text_field( (string) ( $m['name'] ?? '' ) ), 0, 200 ) ?: __( 'File', 'professional-notebook' ), 'post_parent' => $note, 'post_author' => get_current_user_id() ), true );
	if ( is_wp_error( $id ) ) {
		pronb_media_unlink( $rel );
		pronb_media_unlink( $thumb_rel );
		return 0;
	}
	update_post_meta( $id, '_pronb_workspace_id', $ws );
	update_post_meta( $id, '_pronb_file', $rel );
	update_post_meta( $id, '_pronb_thumb', $thumb_rel );
	update_post_meta( $id, '_pronb_mime', $file['type'] );
	update_post_meta( $id, '_pronb_size', (int) filesize( $path ) );
	update_post_meta( $id, '_pronb_width', $size ? (int) $size[0] : 0 );
	update_post_meta( $id, '_pronb_height', $size ? (int) $size[1] : 0 );
	// A requested document stays private to its sender (found by email) and the business.
	if ( ! empty( $m['doc'] ) && is_array( $m['doc'] ) && $note ) {
		$sender = ! empty( $m['doc']['email'] ) ? get_user_by( 'email', sanitize_email( (string) $m['doc']['email'] ) ) : false;
		update_post_meta( $id, '_pronb_doc_item', wp_slash( sanitize_text_field( (string) ( $m['doc']['item'] ?? '' ) ) ) );
		update_post_meta( $id, '_pronb_doc_by', $sender ? $sender->ID : 0 );
		update_post_meta( $id, '_pronb_doc_told', 1 );
		add_post_meta( $note, '_pronb_media_ref', $id );
		if ( preg_match( '/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/', (string) ( $m['doc']['date_gmt'] ?? '' ) ) ) {
			wp_update_post( array( 'ID' => $id, 'post_date_gmt' => $m['doc']['date_gmt'], 'post_date' => get_date_from_gmt( $m['doc']['date_gmt'] ), 'edit_date' => true ) );
		}
	}
	return (int) $id;
}

/** Saves backed-up settings, each cleaned the way its own screen cleans it. */
function pronb_backup_restore_settings( $s ) {
	$allowed = pronb_backup_setting_keys();
	foreach ( $s as $key => $v ) {
		if ( ! in_array( $key, $allowed, true ) ) {
			continue;
		}
		switch ( $key ) {
			case 'business':
				if ( is_array( $v ) && function_exists( 'pronb_sanitize_business' ) ) {
					update_option( 'pronb_business', pronb_sanitize_business( $v ), false );
				}
				break;
			case 'email':
				if ( is_array( $v ) ) {
					$req = new WP_REST_Request( 'POST' );
					$req->set_body( wp_json_encode( array_intersect_key( $v, pronb_email_defaults() ) ) );
					$req->set_header( 'Content-Type', 'application/json' );
					pronb_api_portal_save_email( $req );
				}
				break;
			case 'client_limits':
				if ( is_array( $v ) && function_exists( 'pronb_sanitize_client_limits' ) ) {
					update_option( 'pronb_client_limits', pronb_sanitize_client_limits( $v ), false );
				}
				break;
			case 'comments':
				update_option( 'pronb_comments', 'everyone' === $v ? 'everyone' : 'contributors' );
				break;
			case 'footer':
				update_option( 'pronb_footer', array( 'hideable' => is_array( $v ) && ! empty( $v['hideable'] ) ) );
				break;
			case 'invite_existing':
				update_option( 'pronb_invite_existing', 'add' === $v ? 'add' : 'link' );
				break;
			case 'page_layout':
				update_option( 'pronb_page_layout', 'theme' === $v ? 'theme' : 'app' );
				break;
			case 'consent_text':
				update_option( 'pronb_consent_text', sanitize_textarea_field( (string) $v ) );
				break;
			default:
				// Registered settings (Settings > Professional Notebook) run their own sanitize callback.
				update_option( 'pronb_' . $key, $v );
		}
	}
}
