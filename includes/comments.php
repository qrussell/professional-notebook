<?php
/**
 * Comments on notes, with @mentions of workspace members.
 *
 * Stored as WordPress comments of type "pronb_comment" on the note post, so
 * they are deleted with their note. They never appear on the site, in feeds
 * or in the admin Comments screen, and are never moderated or emailed by
 * WordPress itself.
 *
 * @package ProfessionalNotebook
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

define( 'PRONB_COMMENT_TYPE', 'pronb_comment' );
define( 'PRONB_COMMENT_MAX', 2000 );

/**
 * Who can post comments: every member, Viewers included (they still cannot
 * change notes). Filter to limit it to editors.
 */
function pronb_user_can_comment( $workspace_id ) {
	$role    = pronb_get_workspace_role( $workspace_id );
	$allowed = in_array( $role, array( 'owner', 'organizer', 'user', 'viewer' ), true );
	/**
	 * Filters whether the current user may comment in a workspace.
	 *
	 * @param bool   $allowed      Default: any member.
	 * @param string $role         The user's workspace role.
	 * @param int    $workspace_id Workspace id.
	 */
	return (bool) apply_filters( 'pronb_user_can_comment', $allowed, $role, $workspace_id );
}

/** Keep notebook comments out of every other comment query (admin screen, widgets, feeds). */
add_action( 'pre_get_comments', 'pronb_hide_notebook_comments' );
function pronb_hide_notebook_comments( $query ) {
	if ( ! empty( $query->query_vars['pronb_comments'] ) ) {
		return;
	}
	$not = (array) ( $query->query_vars['type__not_in'] ?? array() );
	if ( ! in_array( PRONB_COMMENT_TYPE, $not, true ) && PRONB_COMMENT_TYPE !== ( $query->query_vars['type'] ?? '' ) ) {
		$not[]                                = PRONB_COMMENT_TYPE;
		$query->query_vars['type__not_in'] = $not;
	}
}

/** Leave notebook comments out of the admin comment counts. */
add_filter( 'wp_count_comments', 'pronb_count_comments_without_notebook', 10, 2 );
function pronb_count_comments_without_notebook( $stats, $post_id ) {
	if ( $post_id ) {
		return $stats;
	}
	global $wpdb;
	// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- small aggregate, same shape as core's count.
	$rows = $wpdb->get_results( $wpdb->prepare( "SELECT comment_approved, COUNT(*) AS num_comments FROM {$wpdb->comments} WHERE comment_type != %s GROUP BY comment_approved", PRONB_COMMENT_TYPE ), ARRAY_A );
	$out  = array(
		'approved'       => 0,
		'moderated'      => 0,
		'spam'           => 0,
		'trash'          => 0,
		'post-trashed'   => 0,
		'total_comments' => 0,
		'all'            => 0,
	);
	$map  = array(
		'1'            => 'approved',
		'0'            => 'moderated',
		'spam'         => 'spam',
		'trash'        => 'trash',
		'post-trashed' => 'post-trashed',
	);
	foreach ( (array) $rows as $row ) {
		$key = $map[ $row['comment_approved'] ] ?? null;
		if ( ! $key ) {
			continue;
		}
		$out[ $key ] = (int) $row['num_comments'];
		if ( ! in_array( $key, array( 'spam', 'trash', 'post-trashed' ), true ) ) {
			$out['total_comments'] += (int) $row['num_comments'];
			$out['all']            += (int) $row['num_comments'];
		}
	}
	return (object) $out;
}

/** A comment as the app sees it. */
function pronb_format_comment( $c ) {
	$user     = get_userdata( (int) $c->user_id );
	$mentions = get_comment_meta( $c->comment_ID, '_pronb_mentions', true );
	return array(
		'id'          => (int) $c->comment_ID,
		'note_id'     => (int) $c->comment_post_ID,
		'page_id'     => (string) get_comment_meta( $c->comment_ID, '_pronb_page_id', true ),
		'author_id'   => (int) $c->user_id,
		'author_name' => $user ? $user->display_name : __( 'Former member', 'professional-notebook' ),
		'content'     => $c->comment_content,
		'mentions'    => is_array( $mentions ) ? array_map( 'intval', $mentions ) : array(),
		'created'     => mysql_to_rfc3339( $c->comment_date_gmt ),
		'edited'      => (bool) get_comment_meta( $c->comment_ID, '_pronb_edited', true ),
	);
}

/** Members of a workspace: user id => display name. */
function pronb_workspace_member_names( $workspace_id ) {
	global $wpdb;
	// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- the plugin's own membership table.
	$rows = $wpdb->get_results( $wpdb->prepare( "SELECT u.ID, u.display_name FROM {$wpdb->prefix}pronb_workspace_members m INNER JOIN {$wpdb->users} u ON m.user_id = u.ID WHERE m.workspace_id = %d", $workspace_id ) );
	$out  = array();
	foreach ( (array) $rows as $row ) {
		$out[ (int) $row->ID ] = $row->display_name;
	}
	return $out;
}

/**
 * Mentioned members: ids the app sent that belong to the workspace and whose
 * "@Name" is in the text. Never the author.
 */
function pronb_clean_mentions( $ids, $content, $workspace_id ) {
	$members = pronb_workspace_member_names( $workspace_id );
	$visible = pronb_visible_member_ids( $workspace_id );
	if ( null !== $visible ) {
		$members = array_intersect_key( $members, $visible );
	}
	$out     = array();
	foreach ( array_slice( (array) $ids, 0, 20 ) as $id ) {
		$id = absint( $id );
		if ( $id && isset( $members[ $id ] ) && get_current_user_id() !== $id && false !== stripos( $content, '@' . $members[ $id ] ) ) {
			$out[] = $id;
		}
	}
	return array_values( array_unique( $out ) );
}

/** Clean comment text: plain text, at most PRONB_COMMENT_MAX characters. */
function pronb_clean_comment_text( $text ) {
	$text = sanitize_textarea_field( is_string( $text ) ? $text : '' );
	return trim( function_exists( 'mb_substr' ) ? mb_substr( $text, 0, PRONB_COMMENT_MAX ) : substr( $text, 0, PRONB_COMMENT_MAX ) );
}

/** GET /notes/{id}/comments — oldest first. */
function pronb_api_get_comments( $request ) {
	$note_id = intval( $request['id'] );
	$ws      = pronb_get_note_workspace_id( $note_id );
	if ( ! $ws || ! pronb_is_user_authorized_for_workspace( $ws ) ) {
		return pronb_forbidden();
	}
	$comments = get_comments(
		array(
			'post_id'        => $note_id,
			'type'           => PRONB_COMMENT_TYPE,
			'status'         => 'approve',
			'orderby'        => 'comment_date_gmt',
			'order'          => 'ASC',
			'number'         => 500,
			'pronb_comments' => true,
		)
	);
	return rest_ensure_response(
		array(
			'can_comment' => pronb_user_can_comment( $ws ),
			'comments'    => array_map( 'pronb_format_comment', $comments ),
		)
	);
}

/** POST /notes/{id}/comments { content, page_id, mentions[] }. */
function pronb_api_add_comment( $request ) {
	$note_id = intval( $request['id'] );
	$ws      = pronb_get_note_workspace_id( $note_id );
	if ( ! $ws || ! pronb_is_user_authorized_for_workspace( $ws ) || ! pronb_user_can_comment( $ws ) ) {
		return pronb_forbidden();
	}
	if ( 0 === (int) get_post_field( 'post_parent', $note_id ) ) {
		return new WP_Error( 'invalid', __( 'Comments belong on notes, not folders.', 'professional-notebook' ), array( 'status' => 400 ) );
	}
	$params  = $request->get_json_params();
	$content = pronb_clean_comment_text( $params['content'] ?? '' );
	if ( '' === $content ) {
		return new WP_Error( 'invalid', __( 'Write something first.', 'professional-notebook' ), array( 'status' => 400 ) );
	}
	$user = wp_get_current_user();
	$id   = wp_insert_comment(
		array(
			'comment_post_ID'      => $note_id,
			'comment_content'      => $content,
			'comment_type'         => PRONB_COMMENT_TYPE,
			'comment_approved'     => 1,
			'user_id'              => $user->ID,
			'comment_author'       => $user->display_name,
			'comment_author_email' => '',
			'comment_author_url'   => '',
			'comment_author_IP'    => '',
			'comment_agent'        => '',
		)
	);
	if ( ! $id ) {
		return new WP_Error( 'failed', __( 'Could not save the comment.', 'professional-notebook' ), array( 'status' => 500 ) );
	}
	$page_id = preg_replace( '/[^A-Za-z0-9_-]/', '', (string) ( $params['page_id'] ?? '' ) );
	update_comment_meta( $id, '_pronb_page_id', substr( $page_id, 0, 64 ) );
	$mentions = pronb_clean_mentions( $params['mentions'] ?? array(), $content, $ws );
	update_comment_meta( $id, '_pronb_mentions', $mentions );

	$comment = get_comment( $id );
	/**
	 * Fires after a comment is added to a note (email alerts hook in here).
	 *
	 * @param WP_Comment $comment      The comment.
	 * @param int        $workspace_id Workspace id.
	 * @param int[]      $mentions     Mentioned user ids.
	 */
	do_action( 'pronb_comment_added', $comment, $ws, $mentions );
	return rest_ensure_response( pronb_format_comment( $comment ) );
}

/** The comment and its workspace, if the id is a notebook comment. */
function pronb_get_notebook_comment( $comment_id ) {
	$c = get_comment( intval( $comment_id ) );
	if ( ! $c || PRONB_COMMENT_TYPE !== $c->comment_type ) {
		return array( null, 0 );
	}
	return array( $c, pronb_get_note_workspace_id( (int) $c->comment_post_ID ) );
}

/** PUT /comments/{id} { content, mentions[] } — authors edit their own comments. */
function pronb_api_edit_comment( $request ) {
	list( $c, $ws ) = pronb_get_notebook_comment( $request['id'] );
	if ( ! $c ) {
		return new WP_Error( 'not_found', __( 'Comment not found.', 'professional-notebook' ), array( 'status' => 404 ) );
	}
	if ( ! $ws || ! pronb_is_user_authorized_for_workspace( $ws ) || (int) $c->user_id !== get_current_user_id() || ! pronb_user_can_comment( $ws ) ) {
		return pronb_forbidden();
	}
	$params  = $request->get_json_params();
	$content = pronb_clean_comment_text( $params['content'] ?? '' );
	if ( '' === $content ) {
		return new WP_Error( 'invalid', __( 'Write something first.', 'professional-notebook' ), array( 'status' => 400 ) );
	}
	wp_update_comment(
		array(
			'comment_ID'      => (int) $c->comment_ID,
			'comment_content' => $content,
		)
	);
	$old      = (array) get_comment_meta( $c->comment_ID, '_pronb_mentions', true );
	$mentions = pronb_clean_mentions( $params['mentions'] ?? array(), $content, $ws );
	update_comment_meta( $c->comment_ID, '_pronb_mentions', $mentions );
	update_comment_meta( $c->comment_ID, '_pronb_edited', 1 );
	$comment = get_comment( $c->comment_ID );
	$new     = array_values( array_diff( $mentions, array_map( 'intval', $old ) ) );
	if ( $new ) {
		/** This action is documented in includes/comments.php (pronb_comment_added); only newly mentioned people. */
		do_action( 'pronb_comment_mentions_added', $comment, $ws, $new );
	}
	return rest_ensure_response( pronb_format_comment( $comment ) );
}

/** DELETE /comments/{id} — the author, or the workspace's owners and organizers. */
function pronb_api_delete_comment( $request ) {
	list( $c, $ws ) = pronb_get_notebook_comment( $request['id'] );
	if ( ! $c ) {
		return new WP_Error( 'not_found', __( 'Comment not found.', 'professional-notebook' ), array( 'status' => 404 ) );
	}
	if ( ! $ws || ! pronb_is_user_authorized_for_workspace( $ws ) || ( (int) $c->user_id !== get_current_user_id() && ! pronb_user_can_manage_workspace( $ws ) ) ) {
		return pronb_forbidden();
	}
	wp_delete_comment( (int) $c->comment_ID, true );
	return rest_ensure_response( array( 'deleted' => true ) );
}
