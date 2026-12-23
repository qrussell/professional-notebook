<?php
/**
 * Requested documents (1.1.0, #21): a block that lists what the business needs from a client
 * (ID, pre-approval letter). Contributors send files for the items on that list and can add
 * nothing else to the note.
 *
 * The files are not part of the note: they are private media (includes/media.php) that name the
 * note and the item they answer, so a client never sees that another client of the same
 * workspace sent something. Each file opens only for the person who sent it and for people who
 * can edit the workspace. The workspace's owner and Managers get an email.
 *
 * Meta of these files: _pronb_doc_item (item id in the block), _pronb_doc_by (who sent it),
 * _pronb_doc_told (the email about it went out).
 *
 * @package ProfessionalNotebook
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

const PRONB_DOCS_PER_ITEM = 10; // Files one person can send for one item.

add_action( 'rest_api_init', 'pronb_register_document_routes' );
function pronb_register_document_routes() {
	register_rest_route(
		'professional-notebook/v1',
		'/notes/(?P<id>\d+)/documents',
		array(
			array( 'methods' => 'GET', 'callback' => 'pronb_api_get_documents', 'permission_callback' => 'is_user_logged_in' ),
			array( 'methods' => 'POST', 'callback' => 'pronb_api_send_document', 'permission_callback' => 'is_user_logged_in' ),
		)
	);
	register_rest_route( 'professional-notebook/v1', '/documents/(?P<id>\d+)', array( 'methods' => 'DELETE', 'callback' => 'pronb_api_delete_document', 'permission_callback' => 'is_user_logged_in' ) );
}

/** Items of a note's Requested documents blocks: [ item id => name ]. */
function pronb_document_items( $content ) {
	$items = array();
	$tabs  = isset( $content['tabs'] ) && is_array( $content['tabs'] ) ? $content['tabs'] : array( array( 'blocks' => is_array( $content ) ? $content : array() ) );
	foreach ( $tabs as $tab ) {
		foreach ( (array) ( $tab['blocks'] ?? array() ) as $block ) {
			if ( ! is_array( $block ) || 'documents' !== ( $block['type'] ?? '' ) ) {
				continue;
			}
			foreach ( (array) ( $block['items'] ?? array() ) as $item ) {
				if ( is_array( $item ) && isset( $item['id'] ) && is_scalar( $item['id'] ) ) {
					$items[ (string) $item['id'] ] = (string) ( $item['name'] ?? '' );
				}
			}
		}
	}
	return $items;
}

function pronb_note_document_items( $note_id ) {
	$post = get_post( $note_id );
	return $post ? pronb_document_items( json_decode( $post->post_content, true ) ) : array();
}

/** Files sent for a note's requested documents, oldest first. */
function pronb_note_document_posts( $note_id ) {
	return get_posts(
		array(
			'post_type'      => 'pronb_media',
			'post_status'    => 'publish',
			'post_parent'    => (int) $note_id,
			'posts_per_page' => 1000,
			'orderby'        => 'ID',
			'order'          => 'ASC',
			'no_found_rows'  => true,
			'meta_key'       => '_pronb_doc_item', // phpcs:ignore WordPress.DB.SlowDBQuery.slow_db_query_meta_key -- one note's files, narrowed by post_parent.
		)
	);
}

/** Whether a stored file answers a requested document (and so isn't open to every member). */
function pronb_is_document( $media_id ) {
	return '' !== (string) get_post_meta( $media_id, '_pronb_doc_item', true );
}

/** A requested document opens only for the person who sent it and for people who edit the workspace. */
function pronb_user_can_open_document( $media_id, $ws, $user_id = 0 ) {
	$user_id = $user_id ? $user_id : get_current_user_id();
	return (int) get_post_meta( $media_id, '_pronb_doc_by', true ) === $user_id
		|| in_array( pronb_get_workspace_role( $ws, $user_id ), array( 'owner', 'organizer', 'user' ), true );
}

function pronb_document_for_app( $post ) {
	$by   = (int) get_post_meta( $post->ID, '_pronb_doc_by', true );
	$user = $by ? get_userdata( $by ) : false;
	return array(
		'id'   => $post->ID,
		'item' => (string) get_post_meta( $post->ID, '_pronb_doc_item', true ),
		'name' => $post->post_title,
		'size' => (int) get_post_meta( $post->ID, '_pronb_size', true ),
		'mime' => (string) get_post_meta( $post->ID, '_pronb_mime', true ),
		'by'   => $user ? $user->display_name : __( 'Former member', 'professional-notebook' ),
		'mine' => $by && get_current_user_id() === $by,
		'at'   => mysql_to_rfc3339( $post->post_date_gmt ) . 'Z',
	);
}

/** GET /notes/<id>/documents: every file for people who edit the workspace, their own for others. */
function pronb_api_get_documents( $request ) {
	$note = absint( $request['id'] );
	$ws   = pronb_get_note_workspace_id( $note );
	if ( ! $ws || ! pronb_is_user_authorized_for_workspace( $ws ) ) {
		return pronb_forbidden();
	}
	$out = array();
	foreach ( pronb_note_document_posts( $note ) as $post ) {
		if ( pronb_user_can_open_document( $post->ID, $ws ) ) {
			$out[] = pronb_document_for_app( $post );
		}
	}
	return rest_ensure_response( $out );
}

/** POST /notes/<id>/documents (multipart): item, file. Contributors and up, for an item on the list. */
function pronb_api_send_document( $request ) {
	$note = absint( $request['id'] );
	$ws   = pronb_get_note_workspace_id( $note );
	if ( ! $ws || ! pronb_user_can_tick_workspace( $ws ) ) {
		return pronb_forbidden();
	}
	$item  = $request->get_param( 'item' );
	$item  = is_scalar( $item ) ? (string) $item : '';
	$items = pronb_note_document_items( $note );
	if ( '' === $item || ! isset( $items[ $item ] ) ) {
		return new WP_Error( 'pronb_no_item', __( 'This document is no longer on the list. Reload the page.', 'professional-notebook' ), array( 'status' => 404 ) );
	}
	$uid  = get_current_user_id();
	$mine = 0;
	foreach ( pronb_note_document_posts( $note ) as $post ) {
		if ( (string) get_post_meta( $post->ID, '_pronb_doc_item', true ) === $item && (int) get_post_meta( $post->ID, '_pronb_doc_by', true ) === $uid ) {
			++$mine;
		}
	}
	if ( $mine >= PRONB_DOCS_PER_ITEM ) {
		/* translators: %d: number of files */
		return new WP_Error( 'pronb_too_many_files', sprintf( __( 'You can send up to %d files for one document. Remove one first.', 'professional-notebook' ), PRONB_DOCS_PER_ITEM ), array( 'status' => 400 ) );
	}
	if ( ! pronb_rate_limit( 'documents-' . $uid, 60, HOUR_IN_SECONDS ) ) {
		return pronb_too_many();
	}
	$files = $request->get_file_params();
	$id    = pronb_media_create( $ws, $note, isset( $files['file'] ) ? $files['file'] : null, null, 'file' );
	if ( is_wp_error( $id ) ) {
		return $id;
	}
	update_post_meta( $id, '_pronb_doc_item', wp_slash( $item ) );
	update_post_meta( $id, '_pronb_doc_by', $uid );
	add_post_meta( $note, '_pronb_media_ref', $id );
	pronb_queue_document_alert( $note, $uid );
	return rest_ensure_response( pronb_document_for_app( get_post( $id ) ) );
}

/** DELETE /documents/<id>: the person who sent it (while they may still send), or an Editor and up. */
function pronb_api_delete_document( $request ) {
	$id   = absint( $request['id'] );
	$post = get_post( $id );
	$ws   = $post && 'pronb_media' === $post->post_type && pronb_is_document( $id ) ? (int) get_post_meta( $id, '_pronb_workspace_id', true ) : 0;
	if ( ! $ws || ! pronb_user_can_tick_workspace( $ws ) || ! pronb_user_can_open_document( $id, $ws ) ) {
		return pronb_forbidden();
	}
	delete_post_meta( $post->post_parent, '_pronb_media_ref', (string) $id );
	pronb_media_delete( $id );
	return rest_ensure_response( array( 'message' => __( 'Deleted', 'professional-notebook' ) ) );
}

/**
 * Files of items still on the list count as used by the note. Runs after
 * pronb_media_track_refs() (priority 20), which rebuilds the note's list. When an item is taken
 * off the list its files follow the usual rule: deleted after 30 days unused.
 */
add_action( 'save_post_pronb_note_page', 'pronb_document_track_refs', 21 );
function pronb_document_track_refs( $post_id ) {
	$posts = pronb_note_document_posts( $post_id );
	if ( ! $posts ) {
		return;
	}
	$items = pronb_note_document_items( $post_id );
	foreach ( $posts as $post ) {
		if ( isset( $items[ (string) get_post_meta( $post->ID, '_pronb_doc_item', true ) ] ) ) {
			add_post_meta( $post_id, '_pronb_media_ref', $post->ID );
			delete_post_meta( $post->ID, '_pronb_orphan_since' );
		}
	}
}

/* ---------- Email to the owner and Managers ---------- */

/** Waits two minutes, so several files sent one after the other make one email. */
function pronb_queue_document_alert( $note_id, $user_id ) {
	$args = array( (int) $note_id, (int) $user_id );
	if ( pronb_email_alerts_enabled() && ! wp_next_scheduled( 'pronb_send_document_alerts', $args ) ) {
		wp_schedule_single_event( time() + 2 * MINUTE_IN_SECONDS, 'pronb_send_document_alerts', $args );
	}
}

/** The workspace's owner and Managers who want these emails, without the sender. */
function pronb_document_alert_recipients( $ws, $sender ) {
	$out = array();
	foreach ( array_keys( pronb_workspace_member_names( $ws ) ) as $uid ) {
		if ( $uid !== (int) $sender && in_array( pronb_get_workspace_role( $ws, $uid ), array( 'owner', 'organizer' ), true ) && pronb_wants_email( $uid, 'documents' ) ) {
			$out[] = $uid;
		}
	}
	return $out;
}

add_action( 'pronb_send_document_alerts', 'pronb_send_document_alerts', 10, 2 );
function pronb_send_document_alerts( $note_id, $sender_id ) {
	$ws   = pronb_get_note_workspace_id( $note_id );
	$note = $ws ? get_post( $note_id ) : null;
	if ( ! $note ) {
		return;
	}
	$items = pronb_note_document_items( $note_id );
	$lines = array();
	foreach ( pronb_note_document_posts( $note_id ) as $post ) {
		$item = (string) get_post_meta( $post->ID, '_pronb_doc_item', true );
		if ( (int) get_post_meta( $post->ID, '_pronb_doc_by', true ) !== (int) $sender_id || get_post_meta( $post->ID, '_pronb_doc_told', true ) ) {
			continue;
		}
		update_post_meta( $post->ID, '_pronb_doc_told', 1 );
		$lines[] = '<li><strong>' . esc_html( $items[ $item ] ?? __( 'Document', 'professional-notebook' ) ) . '</strong>: ' . esc_html( $post->post_title ) . '</li>';
	}
	if ( ! $lines ) {
		return;
	}
	$sender = get_userdata( $sender_id );
	$name   = $sender ? $sender->display_name : __( 'Someone', 'professional-notebook' );
	/* translators: 1: person's name, 2: number of documents, 3: workspace name */
	$subject = sprintf( _n( '%1$s sent %2$d document in "%3$s"', '%1$s sent %2$d documents in "%3$s"', count( $lines ), 'professional-notebook' ), $name, count( $lines ), pronb_workspace_name( $ws ) );
	foreach ( pronb_document_alert_recipients( $ws, $sender_id ) as $uid ) {
		pronb_send_alert_email( get_userdata( $uid ), $subject, '<p>' . esc_html( $subject ) . '</p><ul style="padding-left:18px">' . implode( '', $lines ) . '</ul>', __( 'Open the note', 'professional-notebook' ), pronb_note_app_url( $note_id ) );
	}
}

/* ---------- WordPress privacy tools ---------- */

/** Documents a person sent, in any workspace. */
function pronb_documents_sent_by( $user_id ) {
	return get_posts(
		array(
			'post_type'      => 'pronb_media',
			'post_status'    => 'any',
			'posts_per_page' => -1,
			'meta_key'       => '_pronb_doc_by', // phpcs:ignore WordPress.DB.SlowDBQuery.slow_db_query_meta_key -- a privacy request, rare.
			'meta_value'     => (int) $user_id, // phpcs:ignore WordPress.DB.SlowDBQuery.slow_db_query_meta_value -- see above.
		)
	);
}

add_filter( 'wp_privacy_personal_data_exporters', 'pronb_register_documents_exporter' );
function pronb_register_documents_exporter( $exporters ) {
	$exporters['professional-notebook-documents'] = array(
		'exporter_friendly_name' => __( 'Professional Notebook: documents sent', 'professional-notebook' ),
		'callback'               => 'pronb_export_documents',
	);
	return $exporters;
}

function pronb_export_documents( $email, $page = 1 ) {
	$user = get_user_by( 'email', $email );
	$out  = array();
	foreach ( $user ? pronb_documents_sent_by( $user->ID ) : array() as $post ) {
		$items = pronb_note_document_items( $post->post_parent );
		$out[] = array(
			'group_id'    => 'pronb-documents',
			'group_label' => __( 'Documents sent', 'professional-notebook' ),
			'item_id'     => 'pronb-document-' . $post->ID,
			'data'        => array(
				array( 'name' => __( 'Document', 'professional-notebook' ), 'value' => $items[ (string) get_post_meta( $post->ID, '_pronb_doc_item', true ) ] ?? '' ),
				array( 'name' => __( 'File', 'professional-notebook' ), 'value' => $post->post_title ),
				array( 'name' => __( 'Workspace', 'professional-notebook' ), 'value' => pronb_workspace_name( (int) get_post_meta( $post->ID, '_pronb_workspace_id', true ) ) ),
				array( 'name' => __( 'Sent', 'professional-notebook' ), 'value' => $post->post_date_gmt . ' UTC' ),
			),
		);
	}
	return array( 'data' => $out, 'done' => true );
}

/**
 * Erase Personal Data (run by the site's administrator) deletes the documents a person sent.
 * Deleting one's own account skips this eraser (includes/privacy.php): the business keeps what
 * it was sent, without the name.
 */
add_filter( 'wp_privacy_personal_data_erasers', 'pronb_register_documents_eraser' );
function pronb_register_documents_eraser( $erasers ) {
	$erasers['professional-notebook-documents'] = array(
		'eraser_friendly_name' => __( 'Professional Notebook: documents sent', 'professional-notebook' ),
		'callback'             => 'pronb_erase_documents',
	);
	return $erasers;
}

function pronb_erase_documents( $email, $page = 1 ) {
	$user  = get_user_by( 'email', $email );
	$posts = $user ? pronb_documents_sent_by( $user->ID ) : array();
	foreach ( $posts as $post ) {
		delete_post_meta( $post->post_parent, '_pronb_media_ref', (string) $post->ID );
		pronb_media_delete( $post->ID );
	}
	return array( 'items_removed' => (bool) $posts, 'items_retained' => false, 'messages' => array(), 'done' => true );
}
