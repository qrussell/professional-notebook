<?php
/**
 * Note content: block schemas, type-aware cleaning, the search index and
 * workspace search, and the built-in note templates.
 *
 * Notes are stored as JSON: { schemaVersion, tabs: [ { id, title, blocks: [...] } ] }
 * (very old notes are a bare list of blocks). Each block has an id and a type;
 * pronb_block_schemas() says how each field of each type is cleaned.
 *
 * @package Professional_Notebook
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/** Version of the note content format, stored as schemaVersion. Raise it when the format changes. */
define( 'PRONB_CONTENT_SCHEMA', 1 );

/** Meta key holding the plain text of a note, for search. */
define( 'PRONB_SEARCH_META', '_pronb_search_text' );

/**
 * How each block type's fields are cleaned.
 *
 * Field rules: text (plain text, shown as text by the app), html (wp_kses_post),
 * url (http/https only), email, bool, bools (a list of booleans), number, int,
 * date (YYYY-MM-DD or an ISO time), texts (a list of plain texts), or
 * [ 'list', [ field => rule ] ] for a list of items that each have an id.
 * Fields a type does not list are kept and cleaned as plain text (HTML for the
 * historic "content" and "instructions" names).
 *
 * @return array
 */
function pronb_block_schemas() {
	$schemas = array(
		'rich-text'   => array(
			'content' => 'html',
		),
		'checklist'   => array(
			'items' => array(
				'list',
				array(
					'text'      => 'text',
					'category'  => 'text',
					'completed' => 'bool',
					'assignee'  => 'int',
					'due'       => 'day',
				),
			),
		),
		'chore-chart' => array(
			'rows' => array(
				'list',
				array(
					'text'     => 'text',
					'category' => 'text',
					'days'     => 'bools',
				),
			),
		),
		'recipe-prep' => array(
			'ingredients'     => array(
				'list',
				array(
					'text'      => 'text',
					'qty'       => 'text',
					'category'  => 'text',
					'completed' => 'bool',
				),
			),
			'instructions'    => 'html',
			'baseServings'    => 'number',
			'yieldMultiplier' => 'number',
		),
		'links'       => array(
			'title'         => 'text',
			'categoryHints' => 'texts',
			'items'         => array(
				'list',
				array(
					'url'      => 'url',
					'title'    => 'text',
					'note'     => 'text',
					'category' => 'text',
					'pinned'   => 'bool',
					'addedBy'  => 'int',
					'addedAt'  => 'date',
				),
			),
		),
		'dates'       => array(
			'title' => 'text',
			'items' => array(
				'list',
				array(
					'title'      => 'text',
					'date'       => 'day',
					'time'       => 'time',
					'repeat'     => array( 'choice', array( 'none', 'weekly', 'monthly', 'yearly' ) ),
					'remindDays' => 'int',
					'note'       => 'text',
				),
			),
		),
		'table'       => array(
			'title'   => 'text',
			'columns' => array(
				'list',
				array(
					'name'    => 'text',
					'kind'    => array( 'choice', array( 'text', 'number', 'checkbox', 'date', 'choice' ) ),
					'options' => 'texts',
				),
			),
			// Each row's "cells" maps column ids to values; kept as plain text, numbers and booleans.
			'rows'    => array( 'list', array() ),
		),
		'board'       => array(
			'title'   => 'text',
			'columns' => array(
				'list',
				array(
					'name' => 'text',
				),
			),
			'items'   => array(
				'list',
				array(
					'col'      => 'text',
					'text'     => 'text',
					'note'     => 'text',
					'assignee' => 'int',
					'due'      => 'day',
				),
			),
		),
		'meal-plan'   => array(
			'title' => 'text',
			'meals' => 'texts',
			'items' => array(
				'list',
				array(
					'day'    => 'int',
					'meal'   => array( 'choice', array( 'dinner', 'breakfast', 'lunch', 'snack' ) ),
					'text'   => 'text',
					'noteId' => 'int',
				),
			),
		),
		'photos'      => array(
			'title' => 'text',
			'items' => array(
				'list',
				array(
					'kind'    => array( 'choice', array( 'photo', 'album' ) ),
					'mediaId' => 'int',
					'caption' => 'text',
					'w'       => 'int',
					'h'       => 'int',
					'url'     => 'url',
					'name'    => 'text',
				),
			),
		),
		'files'       => array(
			'title' => 'text',
			'items' => array(
				'list',
				array(
					'mediaId' => 'int',
					'name'    => 'text',
					'size'    => 'int',
					'mime'    => 'text',
					'note'    => 'text',
				),
			),
		),
		// What was sent for each item is not in the note (includes/documents.php).
		'documents'   => array(
			'title' => 'text',
			'items' => array(
				'list',
				array(
					'name' => 'text',
					'note' => 'text',
				),
			),
		),
		'contacts'    => array(
			'title' => 'text',
			'items' => array(
				'list',
				array(
					'name'    => 'text',
					'role'    => 'text',
					'phone'   => 'text',
					'email'   => 'email',
					'address' => 'text',
					'note'    => 'text',
				),
			),
		),
	);

	/**
	 * Filters the block schemas, e.g. to add a block type from an add-on.
	 *
	 * @param array $schemas Block type => field rules.
	 */
	return apply_filters( 'pronb_block_schemas', $schemas );
}

/**
 * HTML allowed in text blocks: what wp_kses_post allows, plus the <time> date chips the
 * insert menu writes (wp_kses_post drops <time>, which lost dates saved by members).
 */
function pronb_kses_note_html( $html ) {
	$allowed         = wp_kses_allowed_html( 'post' );
	$allowed['time'] = array(
		'class'    => true,
		'datetime' => true,
	);
	return wp_kses( $html, $allowed );
}

/** Case-insensitive position of $needle in $haystack, multibyte-aware when mbstring is there. */
function pronb_stripos( $haystack, $needle ) {
	return function_exists( 'mb_stripos' ) ? mb_stripos( $haystack, $needle ) : stripos( $haystack, $needle );
}

/** Plain text: valid UTF-8, no control characters except tab and newlines, at most $max characters. */
function pronb_clean_text( $value, $max = 2000 ) {
	if ( is_bool( $value ) || is_array( $value ) || is_object( $value ) || null === $value ) {
		return '';
	}
	$value = wp_check_invalid_utf8( (string) $value, true );
	$value = preg_replace( '/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/u', '', $value );
	if ( function_exists( 'mb_substr' ) && mb_strlen( $value ) > $max ) {
		$value = mb_substr( $value, 0, $max );
	}
	return (string) $value;
}

/** An item, tab or block id: an integer, or a short string of safe characters. */
function pronb_clean_id( $value ) {
	if ( is_int( $value ) ) {
		return $value;
	}
	if ( is_float( $value ) ) {
		return (int) $value;
	}
	$value = preg_replace( '/[^A-Za-z0-9_.:-]/', '', (string) ( is_scalar( $value ) ? $value : '' ) );
	return '' === $value ? uniqid( 'id_' ) : substr( $value, 0, 64 );
}

/** Clean one value by its rule. Returns null to drop the field. */
function pronb_clean_field( $value, $rule ) {
	if ( is_array( $rule ) && 'choice' === $rule[0] ) {
		return in_array( $value, $rule[1], true ) ? $value : $rule[1][0];
	}
	if ( is_array( $rule ) ) {
		if ( 'list' !== $rule[0] || ! is_array( $value ) ) {
			return array();
		}
		$items = array();
		foreach ( array_slice( array_values( $value ), 0, 2000 ) as $item ) {
			if ( is_array( $item ) ) {
				$items[] = pronb_clean_object( $item, $rule[1], false );
			}
		}
		return $items;
	}
	switch ( $rule ) {
		case 'html':
			return is_string( $value ) ? pronb_kses_note_html( $value ) : '';
		case 'url':
			$url = is_string( $value ) ? esc_url_raw( trim( $value ), array( 'http', 'https' ) ) : '';
			return $url ? $url : '';
		case 'email':
			return is_string( $value ) ? sanitize_email( $value ) : '';
		case 'bool':
			return rest_sanitize_boolean( $value );
		case 'bools':
			return is_array( $value ) ? array_map( 'rest_sanitize_boolean', array_slice( array_values( $value ), 0, 31 ) ) : array();
		case 'number':
			return ( is_numeric( $value ) && is_finite( $value + 0 ) ) ? $value + 0 : null; // INF would make the whole note fail to encode
		case 'int':
			return absint( $value );
		case 'date':
			return ( is_string( $value ) && preg_match( '/^\d{4}-\d{2}-\d{2}(T[0-9:.]+(Z|[+-]\d{2}:?\d{2})?)?$/', $value ) ) ? $value : '';
		case 'day':
			return ( is_string( $value ) && preg_match( '/^(\d{4})-(\d{2})-(\d{2})$/', $value, $m ) && checkdate( (int) $m[2], (int) $m[3], (int) $m[1] ) ) ? $value : '';
		case 'time':
			return ( is_string( $value ) && preg_match( '/^([01]\d|2[0-3]):[0-5]\d$/', $value ) ) ? $value : '';
		case 'texts':
			return is_array( $value ) ? array_values( array_filter( array_map( 'pronb_clean_text', array_slice( array_values( $value ), 0, 50 ) ), 'strlen' ) ) : array();
		case 'text':
		default:
			return pronb_clean_text( $value );
	}
}

/**
 * Clean an object (block or list item) by its field rules. Fields without a rule
 * are kept and cleaned generically; $strict cleans them as for an unknown type.
 */
function pronb_clean_object( $obj, $rules, $strict, $depth = 0 ) {
	$out = array();
	foreach ( $obj as $key => $value ) {
		if ( ! is_string( $key ) && ! is_int( $key ) ) {
			continue;
		}
		if ( 'id' === $key ) {
			$out['id'] = pronb_clean_id( $value );
		} elseif ( isset( $rules[ $key ] ) ) {
			$clean = pronb_clean_field( $value, $rules[ $key ] );
			if ( null !== $clean ) {
				$out[ $key ] = $clean;
			}
		} else {
			$out[ $key ] = pronb_clean_unknown( $key, $value, $strict, $depth + 1 );
		}
	}
	return $out;
}

/**
 * A field no schema describes. HTML is allowed only in the historic "content" and
 * "instructions" fields; any other text is kept as plain text, and for block types
 * this site does not know ($strict) tags are removed too.
 */
function pronb_clean_unknown( $key, $value, $strict, $depth = 0 ) {
	if ( is_array( $value ) ) {
		if ( $depth > 10 ) {
			return array();
		}
		$out = array();
		foreach ( $value as $k => $v ) {
			$out[ $k ] = pronb_clean_unknown( $k, $v, $strict, $depth + 1 );
		}
		return $out;
	}
	if ( is_bool( $value ) || is_int( $value ) || is_float( $value ) || null === $value ) {
		return $value;
	}
	if ( in_array( $key, array( 'content', 'instructions' ), true ) ) {
		return pronb_kses_note_html( (string) $value );
	}
	return pronb_clean_text( $strict ? wp_strip_all_tags( (string) $value ) : $value, 20000 );
}

/** Clean one block by its type's schema. */
function pronb_sanitize_block( $block ) {
	$type    = isset( $block['type'] ) && is_string( $block['type'] ) ? substr( preg_replace( '/[^a-z0-9_-]/', '', strtolower( $block['type'] ) ), 0, 40 ) : '';
	$schemas = pronb_block_schemas();
	$known   = isset( $schemas[ $type ] );
	$out     = pronb_clean_object( $block, $known ? $schemas[ $type ] : array(), ! $known );
	$out['type'] = $type;
	if ( ! isset( $out['id'] ) ) {
		$out['id'] = uniqid( 'blk_' );
	}
	return $out;
}

/** Clean one page (tab) and its blocks. */
function pronb_sanitize_tab( $tab ) {
	$blocks = isset( $tab['blocks'] ) && is_array( $tab['blocks'] ) ? $tab['blocks'] : array();
	unset( $tab['blocks'] );
	$out           = pronb_clean_object( $tab, array( 'title' => 'text' ), false );
	$out['blocks'] = pronb_sanitize_blocks( $blocks );
	if ( ! isset( $out['id'] ) ) {
		$out['id'] = uniqid( 'tab_' );
	}
	return $out;
}

/** Clean a list of blocks. */
function pronb_sanitize_blocks( $blocks ) {
	$out = array();
	foreach ( array_values( $blocks ) as $block ) {
		if ( is_array( $block ) ) {
			$out[] = pronb_sanitize_block( $block );
		}
	}
	return $out;
}

/**
 * Clean note content so a member can't store script that runs for other members,
 * and every field has the type the app expects.
 *
 * @param mixed $content { tabs: [...] } or a legacy list of blocks.
 * @return array
 */
function pronb_sanitize_note_content( $content ) {
	if ( ! is_array( $content ) ) {
		return array();
	}
	if ( array() === $content ) {
		return $content;
	}
	// A legacy note: a plain list of blocks.
	if ( ! isset( $content['tabs'] ) && array_keys( $content ) === range( 0, count( $content ) - 1 ) ) {
		return pronb_sanitize_blocks( $content );
	}
	$tabs = isset( $content['tabs'] ) && is_array( $content['tabs'] ) ? $content['tabs'] : array();
	$out  = array( 'tabs' => array() );
	foreach ( array_values( $tabs ) as $tab ) {
		if ( is_array( $tab ) ) {
			$out['tabs'][] = pronb_sanitize_tab( $tab );
		}
	}
	$out['schemaVersion'] = PRONB_CONTENT_SCHEMA;
	return $out;
}

/* -------------------------------------------------------------------------
 * Search index
 * ---------------------------------------------------------------------- */

/** Plain text of one block: every text field, with HTML fields stripped. */
function pronb_block_search_text( $block ) {
	$parts = array();
	$walk  = function ( $value, $key ) use ( &$walk, &$parts ) {
		if ( in_array( $key, array( 'id', 'type', 'addedAt', 'addedBy', 'completed', 'pinned', 'days', 'time', 'repeat', 'remindDays', 'mediaId', 'w', 'h', 'size', 'mime', 'kind', 'col', 'assignee', 'due', 'day', 'meal', 'meals', 'noteId' ), true ) ) {
			return;
		}
		if ( is_array( $value ) ) {
			foreach ( $value as $k => $v ) {
				$walk( $v, $k );
			}
			return;
		}
		if ( ! is_string( $value ) || '' === trim( $value ) ) {
			return;
		}
		if ( in_array( $key, array( 'content', 'instructions' ), true ) ) {
			$value = html_entity_decode( wp_strip_all_tags( str_replace( array( '</p>', '<br>', '</li>', '</h1>', '</h2>', '</h3>' ), "\n", $value ) ), ENT_QUOTES, 'UTF-8' );
		}
		$parts[] = trim( preg_replace( '/[ \t]+/', ' ', $value ) );
	};
	$walk( $block, '' );
	return implode( "\n", array_filter( $parts, 'strlen' ) );
}

/** Note content as a list of pages: [ [ id, title, text ] ]. */
function pronb_note_pages_text( $content ) {
	if ( ! is_array( $content ) ) {
		return array();
	}
	$tabs = isset( $content['tabs'] ) && is_array( $content['tabs'] ) ? $content['tabs'] : array(
		array(
			'id'     => '',
			'title'  => '',
			'blocks' => $content,
		),
	);
	$pages = array();
	foreach ( $tabs as $tab ) {
		if ( ! is_array( $tab ) ) {
			continue;
		}
		$texts = array();
		foreach ( ( isset( $tab['blocks'] ) && is_array( $tab['blocks'] ) ) ? $tab['blocks'] : array() as $block ) {
			if ( is_array( $block ) ) {
				$texts[] = pronb_block_search_text( $block );
			}
		}
		$pages[] = array(
			'id'    => isset( $tab['id'] ) && is_scalar( $tab['id'] ) ? (string) $tab['id'] : '',
			'title' => isset( $tab['title'] ) && is_string( $tab['title'] ) ? $tab['title'] : '',
			'text'  => implode( "\n", array_filter( $texts, 'strlen' ) ),
		);
	}
	return $pages;
}

/** Write a note's search text from its stored content. */
function pronb_index_note( $post_id ) {
	$post = get_post( $post_id );
	if ( ! $post || 'pronb_note_page' !== $post->post_type ) {
		return;
	}
	$text = array();
	foreach ( pronb_note_pages_text( json_decode( $post->post_content, true ) ) as $page ) {
		$text[] = $page['title'] . "\n" . $page['text'];
	}
	$text = trim( implode( "\n", $text ) );
	if ( function_exists( 'mb_substr' ) ) {
		$text = mb_substr( $text, 0, 100000 );
	}
	update_post_meta( $post_id, PRONB_SEARCH_META, wp_slash( $text ) );
}

add_action( 'save_post_pronb_note_page', 'pronb_index_note_on_save' );
/** Keep the search text current whenever a note is created, saved, copied or imported. */
function pronb_index_note_on_save( $post_id ) {
	if ( wp_is_post_revision( $post_id ) ) {
		return;
	}
	pronb_index_note( $post_id );
}

/** Index notes in a workspace saved before search existed (at most $limit per call). */
function pronb_index_missing_notes( $workspace_id, $limit = 300 ) {
	$ids = get_posts(
		array(
			'post_type'      => 'pronb_note_page',
			'post_status'    => 'publish',
			'posts_per_page' => $limit,
			'fields'         => 'ids',
			'no_found_rows'  => true,
			// phpcs:ignore WordPress.DB.SlowDBQuery.slow_db_query_meta_query -- runs once per old note.
			'meta_query'     => array(
				'relation' => 'AND',
				array(
					'key'   => '_pronb_workspace_id',
					'value' => (int) $workspace_id,
				),
				array(
					'key'     => PRONB_SEARCH_META,
					'compare' => 'NOT EXISTS',
				),
			),
		)
	);
	foreach ( $ids as $id ) {
		pronb_index_note( $id );
	}
}

/** The page of a note that best matches the search words, and a short snippet around the first match. */
function pronb_search_best_page( $content, $words ) {
	$best = null;
	$best_score = -1;
	foreach ( pronb_note_pages_text( $content ) as $page ) {
		$hay   = $page['title'] . "\n" . $page['text'];
		$score = 0;
		foreach ( $words as $w ) {
			if ( false !== pronb_stripos( $hay, $w ) ) {
				++$score;
			}
		}
		if ( $score > $best_score ) {
			$best_score = $score;
			$best       = $page;
		}
	}
	if ( ! $best ) {
		return array( '', '', '' );
	}
	$snippet = '';
	$text    = preg_replace( '/\s+/u', ' ', $best['text'] );
	foreach ( $words as $w ) {
		$pos = pronb_stripos( $text, $w );
		if ( false !== $pos ) {
			$start   = max( 0, $pos - 50 );
			$snippet = ( $start > 0 ? '…' : '' ) . mb_substr( $text, $start, 150 ) . ( mb_strlen( $text ) > $start + 150 ? '…' : '' );
			break;
		}
	}
	return array( $best['id'], $best['title'], $snippet );
}

/**
 * GET /search?workspace_id=&q= : notes in the workspace whose title or text
 * contains every word of q (up to 30, newest first).
 */
function pronb_api_search( $request ) {
	global $wpdb;
	$ws = intval( $request->get_param( 'workspace_id' ) );
	if ( ! $ws || ! pronb_is_user_authorized_for_workspace( $ws ) ) {
		return pronb_forbidden();
	}
	$q     = trim( pronb_clean_text( (string) $request->get_param( 'q' ), 200 ) );
	$words = array_slice( array_values( array_filter( preg_split( '/\s+/u', $q ), 'strlen' ) ), 0, 6 );
	if ( mb_strlen( $q ) < 2 || ! $words ) {
		return rest_ensure_response( array() );
	}

	pronb_index_missing_notes( $ws );

	$where = '';
	$args  = array( (string) $ws, PRONB_SEARCH_META );
	foreach ( $words as $w ) {
		$like   = '%' . $wpdb->esc_like( $w ) . '%';
		$where .= ' AND ( p.post_title LIKE %s OR s.meta_value LIKE %s )';
		$args[] = $like;
		$args[] = $like;
	}
	// phpcs:disable WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.DirectDatabaseQuery -- $where holds only placeholders; search results change on every save.
	$rows = $wpdb->get_results(
		$wpdb->prepare(
			"SELECT p.ID, p.post_title, p.post_parent, p.post_content FROM {$wpdb->posts} p
			INNER JOIN {$wpdb->postmeta} w ON w.post_id = p.ID AND w.meta_key = '_pronb_workspace_id' AND w.meta_value = %s
			LEFT JOIN {$wpdb->postmeta} s ON s.post_id = p.ID AND s.meta_key = %s
			WHERE p.post_type = 'pronb_note_page' AND p.post_status = 'publish' AND p.post_parent > 0 {$where}
			ORDER BY p.post_modified DESC LIMIT 30",
			$args
		)
	);
	// phpcs:enable

	$out = array();
	foreach ( (array) $rows as $row ) {
		list( $page_id, $page_title, $snippet ) = pronb_search_best_page( json_decode( $row->post_content, true ), $words );
		$out[] = array(
			'id'         => (int) $row->ID,
			'title'      => $row->post_title,
			'parent_id'  => (int) $row->post_parent,
			'page_id'    => $page_id,
			'page_title' => $page_title,
			'snippet'    => $snippet,
		);
	}
	return rest_ensure_response( $out );
}

/* -------------------------------------------------------------------------
 * Built-in templates
 * ---------------------------------------------------------------------- */

/**
 * Built-in note or page templates from the template packs (includes/template-packs.php).
 *
 * @param string $kind note or page.
 * @return array slug => [ title, content, kind, icon, description, category, pack ].
 */
function pronb_builtin_templates( $kind = 'note' ) {
	$templates = array();
	foreach ( pronb_note_template_packs() as $pack_slug => $pack ) {
		foreach ( (array) ( $pack['templates'] ?? array() ) as $slug => $tpl ) {
			if ( ( $tpl['kind'] ?? 'note' ) !== $kind ) {
				continue;
			}
			$templates[ $slug ] = array(
				'title'       => $tpl['title'],
				'content'     => $tpl['content'],
				'kind'        => $kind,
				'icon'        => $tpl['icon'] ?? '',
				'description' => $tpl['description'] ?? '',
				'category'    => $pack['title'] ?? '',
				'pack'        => $pack_slug,
			);
		}
	}

	/**
	 * Filters the built-in templates of one kind.
	 *
	 * @param array  $templates slug => [ title, content, kind, icon, description, category ].
	 * @param string $kind      note or page.
	 */
	return apply_filters( 'pronb_builtin_templates', $templates, $kind );
}

/** A built-in template's content by its id ("builtin-bookmarks"), or null. */
function pronb_builtin_template_content( $template_id, $kind = 'note' ) {
	if ( ! is_string( $template_id ) || 0 !== strpos( $template_id, 'builtin-' ) ) {
		return null;
	}
	$all  = pronb_builtin_templates( $kind );
	$slug = substr( $template_id, 8 );
	return isset( $all[ $slug ]['content'] ) ? $all[ $slug ]['content'] : null;
}

/* -------------------------------------------------------------------------
 * Template kinds and gallery details
 * ---------------------------------------------------------------------- */

/** Kinds of template: a whole note, one page (tab), or a piece of text. */
function pronb_template_kinds() {
	return array( 'note', 'page', 'snippet' );
}

/** The kind asked for in a request, note when missing or unknown. */
function pronb_request_template_kind( $value ) {
	return in_array( $value, pronb_template_kinds(), true ) ? $value : 'note';
}

/**
 * Gallery details of a saved template: category, description, icon.
 *
 * @param int $template_id Template post id.
 * @return array
 */
function pronb_template_info( $template_id ) {
	$info = get_post_meta( $template_id, '_pronb_template_info', true );
	$info = is_array( $info ) ? $info : array();
	return array(
		'category'    => (string) ( $info['category'] ?? '' ),
		'description' => (string) ( $info['description'] ?? '' ),
		'icon'        => (string) ( $info['icon'] ?? '' ),
	);
}

/**
 * Clean gallery details sent by the app.
 *
 * @param array $params Request params.
 * @return array
 */
function pronb_clean_template_info( $params ) {
	$icon = isset( $params['icon'] ) ? wp_strip_all_tags( (string) $params['icon'] ) : '';
	$icon = preg_replace( '/[\x00-\x20<>"\'&]/', '', $icon );
	return array(
		'category'    => mb_substr( sanitize_text_field( $params['category'] ?? '' ), 0, 40 ),
		'description' => mb_substr( sanitize_text_field( $params['description'] ?? '' ), 0, 200 ),
		'icon'        => mb_substr( $icon, 0, 4 ),
	);
}

/* -------------------------------------------------------------------------
 * Text templates (snippets)
 * ---------------------------------------------------------------------- */

/** note, page or snippet. Templates saved before kinds existed are note templates. */
function pronb_template_kind( $template_id ) {
	$kind = get_post_meta( $template_id, '_pronb_template_kind', true );
	return in_array( $kind, array( 'page', 'snippet' ), true ) ? $kind : 'note';
}

/** A text template as stored JSON (see pronb_encode_note_content for the flags). */
function pronb_encode_snippet( $html ) {
	$flags = JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT;
	return wp_slash(
		wp_json_encode(
			array(
				'kind' => 'snippet',
				'html' => pronb_kses_note_html( $html ),
			),
			$flags
		)
	);
}

/**
 * Text templates that ship with the plugin. Placeholders are filled in when one is
 * inserted: {{date}}, {{time}}, {{me}}, {{note}}, {{workspace}}.
 *
 * @return array slug => [ title, content => [ kind, html ] ]
 */
function pronb_builtin_snippets() {
	$h = function ( $text ) {
		return esc_html( $text );
	};
	$snippets = array(
		'client-meeting' => array(
			'title' => __( 'Client meeting', 'professional-notebook' ),
			'html'  => '<h3>' . $h( __( 'Client meeting', 'professional-notebook' ) ) . ' · {{date}}</h3>'
				. '<p><strong>' . $h( __( 'Notes by:', 'professional-notebook' ) ) . '</strong> {{me}}</p>'
				. '<p><strong>' . $h( __( 'Who was there:', 'professional-notebook' ) ) . '</strong> </p>'
				. '<p><strong>' . $h( __( 'What we discussed:', 'professional-notebook' ) ) . '</strong> </p>'
				. '<p><strong>' . $h( __( 'Decisions:', 'professional-notebook' ) ) . '</strong> </p>'
				. '<ul class="pn-todo"><li data-checked="false">' . $h( __( 'Next steps', 'professional-notebook' ) ) . '</li></ul>',
		),
		'phone-call' => array(
			'title' => __( 'Phone call', 'professional-notebook' ),
			'html'  => '<h3>' . $h( __( 'Phone call', 'professional-notebook' ) ) . ' · {{date}}</h3>'
				. '<p><strong>' . $h( __( 'Time:', 'professional-notebook' ) ) . '</strong> {{time}}</p>'
				. '<p><strong>' . $h( __( 'With:', 'professional-notebook' ) ) . '</strong> </p>'
				. '<p><strong>' . $h( __( 'About:', 'professional-notebook' ) ) . '</strong> </p>'
				. '<ul class="pn-todo"><li data-checked="false">' . $h( __( 'Follow up', 'professional-notebook' ) ) . '</li></ul>',
		),
		'visit-notes' => array(
			'title' => __( 'Visit notes', 'professional-notebook' ),
			'html'  => '<h3>' . $h( __( 'Visit notes', 'professional-notebook' ) ) . ' · {{date}}</h3>'
				. '<p><strong>' . $h( __( 'Where:', 'professional-notebook' ) ) . '</strong> </p>'
				. '<p><strong>' . $h( __( 'What we liked:', 'professional-notebook' ) ) . '</strong> </p>'
				. '<p><strong>' . $h( __( 'Concerns:', 'professional-notebook' ) ) . '</strong> </p>'
				. '<div class="pn-callout" data-tone="info"><p><strong>' . $h( __( 'Questions to ask:', 'professional-notebook' ) ) . '</strong> </p></div>',
		),
		'next-steps' => array(
			'title' => __( 'Next steps', 'professional-notebook' ),
			'html'  => '<h3>' . $h( __( 'Next steps', 'professional-notebook' ) ) . ' · {{date}}</h3>'
				. '<p>' . $h( __( 'For', 'professional-notebook' ) ) . ' {{workspace}}</p>'
				. '<ul class="pn-todo"><li data-checked="false">' . $h( __( 'Step one', 'professional-notebook' ) ) . '</li>' . '<li data-checked="false">' . $h( __( 'Step two', 'professional-notebook' ) ) . '</li></ul>'
				. '<div class="pn-callout" data-tone="warn"><p><strong>' . $h( __( 'Deadline:', 'professional-notebook' ) ) . '</strong> </p></div>',
		),
	);
	$out = array();
	foreach ( $snippets as $slug => $s ) {
		$out[ $slug ] = array(
			'title'   => $s['title'],
			'content' => array(
				'kind' => 'snippet',
				'html' => $s['html'],
			),
		);
	}

	/**
	 * Filters the built-in text templates.
	 *
	 * @param array $out slug => [ title, content => [ kind, html ] ].
	 */
	return apply_filters( 'pronb_builtin_snippets', $out );
}

/**
 * Create a template from a backup or starter kit entry (note templates and text templates).
 *
 * @param array $t     Entry with title, content and optional kind.
 * @param int   $ws_id Workspace it belongs to (0 = global).
 * @return int|WP_Error New template id.
 */
function pronb_import_template( $t, $ws_id ) {
	$is_snippet = 'snippet' === ( $t['kind'] ?? '' );
	if ( $is_snippet ) {
		$content = is_string( $t['content'] ) ? json_decode( $t['content'], true ) : $t['content'];
		$encoded = pronb_encode_snippet( is_array( $content ) && isset( $content['html'] ) ? (string) $content['html'] : '' );
	} else {
		$encoded = pronb_encode_note_content( $t['content'] );
	}
	$id = wp_insert_post(
		array(
			'post_title'   => sanitize_text_field( $t['title'] ?? '' ),
			'post_content' => $encoded,
			'post_type'    => 'pronb_template',
			'post_status'  => 'publish',
		)
	);
	if ( $id && ! is_wp_error( $id ) ) {
		update_post_meta( $id, '_pronb_workspace_id', intval( $ws_id ) );
		$kind = pronb_request_template_kind( $t['kind'] ?? '' );
		if ( 'note' !== $kind ) {
			update_post_meta( $id, '_pronb_template_kind', $kind );
		}
		if ( ! empty( $t['info'] ) && is_array( $t['info'] ) ) {
			update_post_meta( $id, '_pronb_template_info', pronb_clean_template_info( $t['info'] ) );
		}
	}
	return $id;
}

/* -------------------------------------------------------------------------
 * Which block types people can add (Settings, Blocks)
 * ---------------------------------------------------------------------- */

/**
 * Block types a site admin can turn off, in the order of the Add Block sheet.
 * Keep in step with the registry in src/blocks/index.js. Text is always on.
 *
 * @return array type => [ label, group ].
 */
function pronb_block_types() {
	$types = array(
		'checklist'   => array( __( 'Checklist', 'professional-notebook' ), __( 'Lists', 'professional-notebook' ) ),
		'chore-chart' => array( __( 'Chore Chart', 'professional-notebook' ), __( 'Lists', 'professional-notebook' ) ),
		'recipe-prep' => array( __( 'Recipe', 'professional-notebook' ), __( 'Lists', 'professional-notebook' ) ),
		'table'       => array( __( 'Table', 'professional-notebook' ), __( 'Lists', 'professional-notebook' ) ),
		'board'       => array( __( 'Board', 'professional-notebook' ), __( 'Lists', 'professional-notebook' ) ),
		'meal-plan'   => array( __( 'Meal Plan', 'professional-notebook' ), __( 'Lists', 'professional-notebook' ) ),
		'links'       => array( __( 'Links', 'professional-notebook' ), __( 'Organize', 'professional-notebook' ) ),
		'contacts'    => array( __( 'Contacts', 'professional-notebook' ), __( 'Organize', 'professional-notebook' ) ),
		'dates'       => array( __( 'Dates', 'professional-notebook' ), __( 'Organize', 'professional-notebook' ) ),
		'photos'      => array( __( 'Photos', 'professional-notebook' ), __( 'Photos and Files', 'professional-notebook' ) ),
		'files'       => array( __( 'Files', 'professional-notebook' ), __( 'Photos and Files', 'professional-notebook' ) ),
		'documents'   => array( __( 'Requested Documents', 'professional-notebook' ), __( 'Photos and Files', 'professional-notebook' ) ),
	);
	$out = array();
	foreach ( $types as $type => $info ) {
		$out[ $type ] = array(
			'label' => $info[0],
			'group' => $info[1],
		);
	}
	return $out;
}

/**
 * Settings value: the list of turned-off block types, known types only. The
 * settings form sends the ticked (on) types instead, with a "form" marker.
 */
function pronb_sanitize_disabled_blocks( $value ) {
	$value = is_array( $value ) ? $value : array();
	if ( isset( $value['form'] ) ) {
		$on = isset( $value['on'] ) && is_array( $value['on'] ) ? array_map( 'strval', $value['on'] ) : array();
		return array_values( array_diff( array_keys( pronb_block_types() ), $on ) );
	}
	$value = array_map( 'strval', array_filter( $value, 'is_scalar' ) );
	return array_values( array_intersect( array_keys( pronb_block_types() ), $value ) );
}

/**
 * Block types people cannot add. Blocks of these types already in notes stay
 * as they are and can still be used; they are only left out of the Add Block
 * sheet and of template galleries.
 *
 * @return string[]
 */
function pronb_disabled_blocks() {
	$off = pronb_sanitize_disabled_blocks( get_option( 'pronb_disabled_blocks', array() ) );
	/**
	 * Filters the block types people cannot add.
	 *
	 * @param string[] $off Block types, e.g. array( 'meal-plan', 'board' ).
	 */
	return array_values( array_filter( array_map( 'strval', (array) apply_filters( 'pronb_disabled_blocks', $off ) ) ) );
}

/** Whether note or page template content uses a block type that is turned off. */
function pronb_template_uses_disabled_block( $content, $off = null ) {
	$off = null === $off ? pronb_disabled_blocks() : $off;
	if ( empty( $off ) || ! is_array( $content ) ) {
		return false;
	}
	$tabs = isset( $content['tabs'] ) && is_array( $content['tabs'] ) ? $content['tabs'] : array( array( 'blocks' => $content ) );
	foreach ( $tabs as $tab ) {
		foreach ( (array) ( $tab['blocks'] ?? array() ) as $block ) {
			if ( is_array( $block ) && in_array( (string) ( $block['type'] ?? '' ), $off, true ) ) {
				return true;
			}
		}
	}
	return false;
}
