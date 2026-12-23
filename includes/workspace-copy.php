<?php
/**
 * Duplicate a shared workspace for the next client (1.1.0, #23).
 *
 * POST /portal/workspaces/<id>/duplicate { name, members, fresh } copies the workspace's
 * colour, pictures, contact, card, folders, notes, templates and private photos and files.
 *
 * - members: also copy the people and their roles. Off: only the owner and whoever copies it.
 * - fresh (default on): boxes and chores are unticked, and due dates of to-dos and Board
 *   cards are cleared, so the next client starts from the beginning.
 *
 * Never copied: comments, note history, the trash, invitations, the invite link, the activity
 * log and the documents clients sent. Links between the workspace's own notes point at the
 * copies. Professional-only.
 *
 * @package ProfessionalNotebook
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

add_action( 'rest_api_init', 'pronb_register_workspace_copy_route' );
function pronb_register_workspace_copy_route() {
	register_rest_route(
		'professional-notebook/v1',
		'/portal/workspaces/(?P<id>\d+)/duplicate',
		array(
			'methods'             => 'POST',
			'callback'            => 'pronb_api_duplicate_workspace',
			'permission_callback' => function () {
				return current_user_can( 'pronb_manage_workspaces' );
			},
		)
	);
}

function pronb_api_duplicate_workspace( $request ) {
	global $wpdb;
	$from = absint( $request['id'] );
	if ( ! pronb_user_can_manage_shared_workspace( $from ) ) {
		return new WP_Error( 'not_found', __( 'Workspace not found.', 'professional-notebook' ), array( 'status' => 404 ) );
	}
	$source  = pronb_get_workspace_row( $from );
	$p       = (array) $request->get_json_params();
	$name    = pronb_limit( sanitize_text_field( (string) ( $p['name'] ?? '' ) ), 120 );
	$people  = rest_sanitize_boolean( $p['members'] ?? false );
	$fresh   = rest_sanitize_boolean( $p['fresh'] ?? true );
	if ( '' === $name ) {
		return new WP_Error( 'invalid', __( 'Please enter a workspace name.', 'professional-notebook' ), array( 'status' => 400 ) );
	}
	$notes = pronb_copy_source_notes( $from );
	$media = pronb_copy_source_media( $notes );
	$size  = 0;
	foreach ( $media as $id ) {
		$size += (int) get_post_meta( $id, '_pronb_size', true );
	}
	$limit = $size ? pronb_check_storage_limit( $from, $size ) : null;
	if ( $limit ) {
		return $limit;
	}

	$sub = new WP_REST_Request( 'POST', '/professional-notebook/v1/workspaces/create' );
	$sub->set_header( 'content-type', 'application/json' );
	$sub->set_body( wp_json_encode( array( 'name' => $name, 'color' => $source->theme_color, 'kind' => 'shared' ) ) );
	$res = pronb_api_create_workspace( $sub );
	if ( is_wp_error( $res ) ) {
		return $res;
	}
	$data = $res->get_data();
	$to   = (int) $data['id'];

	// phpcs:disable WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- the plugin's own tables.
	$wpdb->update(
		$wpdb->prefix . 'pronb_workspaces',
		array(
			'logo_id'  => (int) $source->logo_id,
			'cover_id' => (int) $source->cover_id,
			'contact'  => $source->contact,
		),
		array( 'id' => $to )
	);
	if ( $people ) {
		foreach ( $wpdb->get_results( $wpdb->prepare( 'SELECT user_id, app_role FROM %i WHERE workspace_id = %d', $wpdb->prefix . 'pronb_workspace_members', $from ) ) ?: array() as $m ) {
			// The notebook owner and the person copying it are already in.
			if ( 'owner' === $m->app_role || pronb_get_stored_workspace_role( $to, $m->user_id ) || ! get_userdata( $m->user_id ) ) {
				continue;
			}
			$wpdb->insert( $wpdb->prefix . 'pronb_workspace_members', array( 'workspace_id' => $to, 'user_id' => (int) $m->user_id, 'app_role' => $m->app_role ) );
			pronb_log_activity( $to, 'added_member', 'person', 0, pronb_activity_person( $m->user_id ), (int) $m->user_id );
		}
	}
	// phpcs:enable
	pronb_forget_member_roles();
	pronb_forget_workspace_state( $to );

	$files = array();
	foreach ( $media as $id ) {
		$files[ $id ] = pronb_copy_media_file( $id, $to );
	}
	$map = pronb_copy_notes( $notes, $from, $to, array_filter( $files ), $fresh );
	pronb_copy_templates( $from, $to, $fresh );

	$card           = pronb_workspace_card( $from );
	$card['pinned'] = array_values( array_filter( array_map( function ( $id ) use ( $map ) {
		return $map[ $id ] ?? 0;
	}, $card['pinned'] ) ) );
	pronb_save_workspace_card( $to, $card );

	$data['notes'] = count( $map );
	return rest_ensure_response( $data );
}

/** Folders first, then notes, oldest first (the app lists the newest first). */
function pronb_copy_source_notes( $ws ) {
	$posts = get_posts(
		array(
			'post_type'      => 'pronb_note_page',
			'post_status'    => 'publish',
			'posts_per_page' => -1,
			'orderby'        => array( 'date' => 'ASC', 'ID' => 'ASC' ),
			'meta_query'     => array( array( 'key' => '_pronb_workspace_id', 'value' => $ws ) ), // phpcs:ignore WordPress.DB.SlowDBQuery.slow_db_query_meta_query -- one workspace's notes.
		)
	);
	$folders = array();
	$notes   = array();
	foreach ( $posts as $post ) {
		if ( $post->post_parent ) {
			$notes[] = $post;
		} else {
			$folders[] = $post;
		}
	}
	return array_merge( $folders, $notes );
}

/** Ids of the private photos and files the notes show. */
function pronb_copy_source_media( $notes ) {
	$ids = array();
	foreach ( $notes as $post ) {
		$content = json_decode( $post->post_content, true );
		$ids     = array_merge( $ids, pronb_media_ids_in_content( is_array( $content ) ? $content : array() ) );
	}
	return array_values( array_unique( $ids ) );
}

/** A private file copied into another workspace's folder. Returns the new id, or 0. */
function pronb_copy_media_file( $id, $to ) {
	$post = get_post( $id );
	if ( ! $post || 'pronb_media' !== $post->post_type ) {
		return 0;
	}
	$base = trailingslashit( wp_upload_dir( null, false )['basedir'] );
	$dir  = pronb_media_base() . '/' . $to;
	wp_mkdir_p( $dir );
	pronb_media_protect( $dir );
	$copied = array();
	foreach ( array( '_pronb_file', '_pronb_thumb' ) as $key ) {
		$relative = (string) get_post_meta( $id, $key, true );
		if ( '' === $relative || false !== strpos( $relative, '..' ) || ! is_file( $base . $relative ) ) {
			$copied[ $key ] = '';
			continue;
		}
		$target         = $dir . '/' . wp_generate_password( 32, false, false ) . '.' . pathinfo( $relative, PATHINFO_EXTENSION );
		$copied[ $key ] = copy( $base . $relative, $target ) ? substr( $target, strlen( $base ) ) : '';
	}
	if ( '' === $copied['_pronb_file'] ) {
		pronb_media_unlink( $copied['_pronb_thumb'] );
		return 0;
	}
	$new = wp_insert_post(
		array(
			'post_type'   => 'pronb_media',
			'post_status' => 'publish',
			'post_title'  => wp_slash( $post->post_title ),
			'post_author' => get_current_user_id(),
		)
	);
	if ( ! $new || is_wp_error( $new ) ) {
		array_map( 'pronb_media_unlink', $copied );
		return 0;
	}
	update_post_meta( $new, '_pronb_workspace_id', $to );
	foreach ( $copied as $key => $relative ) {
		update_post_meta( $new, $key, $relative );
	}
	foreach ( array( '_pronb_mime', '_pronb_size', '_pronb_width', '_pronb_height' ) as $key ) {
		update_post_meta( $new, $key, get_post_meta( $id, $key, true ) );
	}
	return (int) $new;
}

/** Copies the notes. Returns old id => new id. */
function pronb_copy_notes( $notes, $from, $to, $files, $fresh ) {
	$map  = array();
	$left = count( $notes );
	foreach ( $notes as $post ) {
		if ( $post->post_parent && empty( $map[ $post->post_parent ] ) ) {
			continue; // Its folder is in the trash.
		}
		$content = json_decode( $post->post_content, true );
		$content = pronb_backup_remap_media( is_array( $content ) ? $content : array(), $files );
		$new     = wp_insert_post(
			array(
				'post_type'    => 'pronb_note_page',
				'post_status'  => 'publish',
				'post_title'   => wp_slash( $post->post_title ),
				'post_content' => pronb_encode_note_content( pronb_copy_reset_content( $content, $to, $fresh ) ),
				'post_parent'  => $post->post_parent ? $map[ $post->post_parent ] : 0,
				// One second apart, so the copies keep the order of the originals.
				'post_date'    => wp_date( 'Y-m-d H:i:s', time() - $left-- ),
			)
		);
		if ( $new && ! is_wp_error( $new ) ) {
			update_post_meta( $new, '_pronb_workspace_id', $to );
			$map[ $post->ID ] = (int) $new;
		}
	}
	// Links between these notes, now that every copy has its id.
	foreach ( $map as $new ) {
		$content = json_decode( get_post( $new )->post_content, true );
		$linked  = pronb_copy_relink( $content, $map, $from, $to );
		if ( $linked !== $content ) {
			wp_update_post( array( 'ID' => $new, 'post_content' => pronb_encode_note_content( $linked ) ) );
		}
	}
	return $map;
}

/** Runs $fn on every block of a note, tabs or the old plain list. */
function pronb_copy_map_blocks( $content, $fn ) {
	if ( ! is_array( $content ) ) {
		return array();
	}
	if ( ! isset( $content['tabs'] ) ) {
		return array_map( $fn, $content );
	}
	foreach ( (array) $content['tabs'] as $i => $tab ) {
		if ( isset( $tab['blocks'] ) && is_array( $tab['blocks'] ) ) {
			$content['tabs'][ $i ]['blocks'] = array_map( $fn, $tab['blocks'] );
		}
	}
	return $content;
}

/** People who are not in the copy are taken off to-dos and cards; $fresh also clears ticks and due dates. */
function pronb_copy_reset_content( $content, $to, $fresh ) {
	return pronb_copy_map_blocks(
		$content,
		function ( $block ) use ( $to, $fresh ) {
			$type = is_array( $block ) ? ( $block['type'] ?? '' ) : '';
			if ( in_array( $type, array( 'checklist', 'board' ), true ) ) {
				foreach ( (array) ( $block['items'] ?? array() ) as $i => $item ) {
					if ( ! empty( $item['assignee'] ) && ! pronb_get_stored_workspace_role( $to, (int) $item['assignee'] ) ) {
						$block['items'][ $i ]['assignee'] = 0;
					}
					if ( $fresh && ! empty( $item['due'] ) ) {
						$block['items'][ $i ]['due'] = '';
					}
					if ( $fresh && 'checklist' === $type ) {
						$block['items'][ $i ]['completed'] = false;
					}
				}
			} elseif ( $fresh && 'recipe-prep' === $type ) {
				foreach ( (array) ( $block['ingredients'] ?? array() ) as $i => $item ) {
					$block['ingredients'][ $i ]['completed'] = false;
				}
			} elseif ( $fresh && 'chore-chart' === $type ) {
				foreach ( (array) ( $block['rows'] ?? array() ) as $i => $row ) {
					$block['rows'][ $i ]['days'] = array_fill( 0, count( (array) ( $row['days'] ?? array() ) ), false );
				}
			}
			return $block;
		}
	);
}

/** Note links in text and recipe links of meal plans point at the copies. */
function pronb_copy_relink( $content, $map, $from, $to ) {
	$link = function ( $m ) use ( $map, $from, $to ) {
		$tag = $m[0];
		if ( false === strpos( $tag, 'pn-note-link' ) || ! preg_match( '/data-note="(\d+)"/', $tag, $n ) || empty( $map[ (int) $n[1] ] ) ) {
			return $tag;
		}
		$note   = $map[ (int) $n[1] ];
		$folder = (int) wp_get_post_parent_id( $note );
		$tag    = preg_replace( array( '/data-note="\d+"/', '/data-folder="\d+"/', '/data-ws="[^"]*"/' ), array( 'data-note="' . $note . '"', 'data-folder="' . $folder . '"', 'data-ws="' . $to . '"' ), $tag );
		return preg_replace( '~#/w/' . $from . '/f/\d+/n/\d+~', '#/w/' . $to . '/f/' . $folder . '/n/' . $note, $tag );
	};
	return pronb_copy_map_blocks(
		$content,
		function ( $block ) use ( $link, $map ) {
			if ( ! is_array( $block ) ) {
				return $block;
			}
			foreach ( array( 'content', 'instructions' ) as $key ) {
				if ( isset( $block[ $key ] ) && is_string( $block[ $key ] ) ) {
					$block[ $key ] = preg_replace_callback( '/<a\b[^>]*>/i', $link, $block[ $key ] );
				}
			}
			if ( 'meal-plan' === ( $block['type'] ?? '' ) ) {
				foreach ( (array) ( $block['items'] ?? array() ) as $i => $item ) {
					if ( ! empty( $item['noteId'] ) ) {
						$block['items'][ $i ]['noteId'] = $map[ (int) $item['noteId'] ] ?? 0;
					}
				}
			}
			return $block;
		}
	);
}

/** The workspace's own note, page and text templates. */
function pronb_copy_templates( $from, $to, $fresh ) {
	$templates = get_posts(
		array(
			'post_type'      => 'pronb_template',
			'post_status'    => 'publish',
			'posts_per_page' => -1,
			'orderby'        => array( 'date' => 'ASC', 'ID' => 'ASC' ),
			'meta_query'     => array( array( 'key' => '_pronb_workspace_id', 'value' => $from ) ), // phpcs:ignore WordPress.DB.SlowDBQuery.slow_db_query_meta_query -- one workspace's templates.
		)
	);
	foreach ( $templates as $post ) {
		$content = json_decode( $post->post_content, true );
		$new     = wp_insert_post(
			array(
				'post_type'    => 'pronb_template',
				'post_status'  => 'publish',
				'post_title'   => wp_slash( $post->post_title ),
				// Files stay with the original workspace, so a template's own copies are dropped.
				'post_content' => pronb_encode_note_content( pronb_copy_reset_content( pronb_backup_remap_media( is_array( $content ) ? $content : array(), array() ), $to, $fresh ) ),
			)
		);
		if ( ! $new || is_wp_error( $new ) ) {
			continue;
		}
		update_post_meta( $new, '_pronb_workspace_id', $to );
		foreach ( array( '_pronb_template_kind', '_pronb_template_info' ) as $key ) {
			$value = get_post_meta( $post->ID, $key, true );
			if ( $value ) {
				update_post_meta( $new, $key, wp_slash( $value ) );
			}
		}
	}
}
