<?php
/**
 * Template packs: workspace templates shipped as JSON in templates/ (nothing is
 * downloaded). A pack has templates; a template has folders, each with notes.
 *
 * In a pack file a note is either { title, content } (stored note JSON) or
 * { title, tabs: [ { title, blocks } ] } where a block is a full block or a short form:
 *   { "text": "<p>…</p>" }                       → Text block
 *   { "checklist": [ ["Category", "Item"], … ] }  → Checklist block
 *   { "documents": [ ["Name", "Details"], … ], "title": "…" }  → Requested documents block
 *
 * Used by the owner portal and wizard (1.0.0: POST /portal/workspaces with pack and
 * template) and by the member's create-workspace sheet (POST /workspaces/create).
 *
 * Professional Notebook only.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/** Every pack file, keyed by pack id. Cached per request. */
function pronb_load_template_packs() {
	static $packs = null;
	if ( null !== $packs ) {
		return $packs;
	}
	$packs = array();
	foreach ( (array) glob( PRONB_PLUGIN_DIR . 'templates/*.json' ) as $file ) {
		$data = json_decode( (string) file_get_contents( $file ), true ); // phpcs:ignore WordPress.WP.AlternativeFunctions.file_get_contents_file_get_contents -- a local file in the plugin.
		if ( is_array( $data ) && ! empty( $data['id'] ) && ! empty( $data['templates'] ) ) {
			$packs[ sanitize_key( $data['id'] ) ] = $data;
		}
	}
	/** Lets another plugin add or remove packs. */
	$packs = (array) apply_filters( 'pronb_template_pack_data', $packs );
	return $packs;
}

/**
 * Every template in every pack: [ { pack, template, title, description, pack_title, color } ].
 */
function pronb_template_packs() {
	$out = array();
	foreach ( pronb_load_template_packs() as $pack_id => $pack ) {
		foreach ( (array) $pack['templates'] as $t ) {
			if ( empty( $t['id'] ) ) {
				continue;
			}
			$out[] = array(
				'pack'        => $pack_id,
				'template'    => sanitize_key( $t['id'] ),
				'title'       => (string) ( $t['title'] ?? $t['id'] ),
				'description' => (string) ( $t['description'] ?? '' ),
				'pack_title'  => (string) ( $pack['title'] ?? $pack_id ),
				'color'       => sanitize_hex_color( $t['color'] ?? '' ) ?: '',
			);
		}
	}
	return $out;
}

/** One template's full definition, or null. */
function pronb_get_pack_template( $pack, $template ) {
	$packs = pronb_load_template_packs();
	$pack  = sanitize_key( $pack );
	if ( empty( $packs[ $pack ] ) ) {
		return null;
	}
	foreach ( (array) $packs[ $pack ]['templates'] as $t ) {
		if ( isset( $t['id'] ) && sanitize_key( $t['id'] ) === sanitize_key( $template ) ) {
			return $t;
		}
	}
	return null;
}

/** A pack block in the short form, as a note block. */
function pronb_expand_pack_block( $block, $n ) {
	$id = 'blk_' . substr( md5( uniqid( '', true ) ), 0, 12 ) . $n;
	if ( isset( $block['text'] ) ) {
		return array( 'id' => $id, 'type' => 'rich-text', 'content' => (string) $block['text'] );
	}
	if ( isset( $block['checklist'] ) ) {
		$items = array();
		foreach ( (array) $block['checklist'] as $i => $item ) {
			$item    = is_array( $item ) ? $item : array( '', $item );
			$items[] = array(
				'id'        => $n * 1000 + $i + 1,
				'text'      => (string) ( $item[1] ?? '' ),
				'category'  => (string) ( $item[0] ?? '' ),
				'completed' => false,
			);
		}
		return array( 'id' => $id, 'type' => 'checklist', 'items' => $items );
	}
	if ( isset( $block['documents'] ) ) {
		$items = array();
		foreach ( (array) $block['documents'] as $i => $item ) {
			$item    = (array) $item;
			$items[] = array(
				'id'   => $n * 1000 + $i + 1,
				'name' => (string) ( $item[0] ?? '' ),
				'note' => (string) ( $item[1] ?? '' ),
			);
		}
		return array( 'id' => $id, 'type' => 'documents', 'title' => (string) ( $block['title'] ?? '' ), 'items' => $items );
	}
	$block['id'] = $id;
	return $block;
}

/** A pack note as stored note content: { tabs: [ { id, title, blocks } ] }. */
function pronb_pack_note_content( $note ) {
	if ( isset( $note['content'] ) ) {
		return $note['content'];
	}
	$tabs = array();
	$n    = 0;
	foreach ( (array) ( $note['tabs'] ?? array() ) as $tab ) {
		$blocks = array();
		foreach ( (array) ( $tab['blocks'] ?? array() ) as $block ) {
			$blocks[] = pronb_expand_pack_block( (array) $block, ++$n );
		}
		$tabs[] = array(
			'id'     => 'tab_' . substr( md5( uniqid( '', true ) ), 0, 12 ),
			'title'  => (string) ( $tab['title'] ?? __( 'Page 1', 'professional-notebook' ) ),
			'blocks' => $blocks,
		);
	}
	return array( 'tabs' => $tabs );
}

/**
 * Adds a template's folders and notes to a workspace. The caller checks that the
 * current user may do so. Returns the number of notes created, or WP_Error.
 */
function pronb_apply_pack_template( $workspace_id, $pack, $template ) {
	$workspace_id = absint( $workspace_id );
	$t            = pronb_get_pack_template( $pack, $template );
	if ( ! $t ) {
		return new WP_Error( 'invalid_template', __( 'That template was not found.', 'professional-notebook' ), array( 'status' => 400 ) );
	}
	if ( ! $workspace_id || ! pronb_get_workspace_row( $workspace_id ) ) {
		return new WP_Error( 'not_found', __( 'Workspace not found.', 'professional-notebook' ), array( 'status' => 404 ) );
	}
	$count = 0;
	foreach ( (array) ( $t['folders'] ?? array() ) as $folder ) {
		$folder_id = wp_insert_post(
			array(
				'post_title'   => sanitize_text_field( $folder['title'] ?? '' ),
				'post_content' => pronb_encode_note_content( array() ),
				'post_type'    => 'pronb_note_page',
				'post_status'  => 'publish',
				'post_parent'  => 0,
			)
		);
		if ( ! $folder_id || is_wp_error( $folder_id ) ) {
			continue;
		}
		update_post_meta( $folder_id, '_pronb_workspace_id', $workspace_id );
		foreach ( (array) ( $folder['notes'] ?? array() ) as $note ) {
			$note_id = wp_insert_post(
				array(
					'post_title'   => sanitize_text_field( $note['title'] ?? '' ),
					'post_content' => pronb_encode_note_content( pronb_pack_note_content( (array) $note ) ),
					'post_type'    => 'pronb_note_page',
					'post_status'  => 'publish',
					'post_parent'  => $folder_id,
				)
			);
			if ( $note_id && ! is_wp_error( $note_id ) ) {
				update_post_meta( $note_id, '_pronb_workspace_id', $workspace_id );
				++$count;
			}
		}
	}
	return $count;
}

add_action( 'rest_api_init', 'pronb_register_template_pack_routes' );
function pronb_register_template_pack_routes() {
	register_rest_route(
		'professional-notebook/v1',
		'/template-packs',
		array(
			'methods'             => 'GET',
			'callback'            => function () {
				return rest_ensure_response( pronb_template_packs() );
			},
			'permission_callback' => 'is_user_logged_in',
		)
	);
}
