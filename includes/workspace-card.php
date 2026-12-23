<?php
/**
 * Workspace card (from Family Notebook !55): a logo, a short "about" line and pinned
 * notes, shown at the top of a workspace with its members. Workspace owners and
 * Managers edit it.
 *
 * Professional Notebook additions:
 * - Shared workspaces show their contact card (the workspace's own contact set in the
 *   portal, else the business profile) and, when the card has no logo of its own,
 *   the logo picture chosen in the portal (logo_id column).
 * - In shared workspaces, Viewers and Contributors see only the business side of the
 *   member list (Workspace owner, Managers, Editors), not the other clients.
 *
 * The logo is an emoji or a small picture the browser has already shrunk
 * (stored inline as a data URL, never in the Media Library, so it stays
 * private to the workspace and costs a few KB).
 *
 * @package ProfessionalNotebook
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/** Biggest stored logo picture, as a data URL (about 45 KB of image). */
const PRONB_LOGO_MAX_CHARS = 60000;

/** Most notes pinned to a card. */
const PRONB_MAX_PINNED = 6;

function pronb_card_option( $ws_id ) {
	return 'pronb_ws_card_' . absint( $ws_id );
}

/** The workspace's card: logo, about, pinned (note ids). */
function pronb_workspace_card( $ws_id ) {
	$card = get_option( pronb_card_option( $ws_id ), array() );
	$card = is_array( $card ) ? $card : array();
	return array(
		'logo'   => isset( $card['logo'] ) ? (string) $card['logo'] : '',
		'about'  => isset( $card['about'] ) ? (string) $card['about'] : '',
		'pinned' => isset( $card['pinned'] ) ? array_values( array_map( 'absint', (array) $card['pinned'] ) ) : array(),
	);
}

/**
 * A logo is an emoji (or a few letters) up to 8 characters, or a PNG, JPEG or
 * WebP data URL whose bytes really are that kind of image. SVG is refused
 * because it can carry script. Returns '' for anything else.
 */
function pronb_clean_logo( $logo ) {
	$logo = trim( (string) $logo );
	if ( '' === $logo ) {
		return '';
	}
	if ( 0 === strpos( $logo, 'data:' ) ) {
		if ( strlen( $logo ) > PRONB_LOGO_MAX_CHARS || ! preg_match( '#^data:image/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$#', $logo, $m ) ) {
			return '';
		}
		$bytes = base64_decode( $m[2], true ); // phpcs:ignore WordPress.PHP.DiscouragedPHPFunctions.obfuscation_base64_decode -- checking an uploaded logo picture.
		if ( false === $bytes ) {
			return '';
		}
		$info = function_exists( 'getimagesizefromstring' ) ? @getimagesizefromstring( $bytes ) : false; // phpcs:ignore WordPress.PHP.NoSilencedErrors.Discouraged -- bad bytes are expected input.
		$mime = 'image/' . $m[1];
		if ( ! $info || $info['mime'] !== $mime || $info[0] < 1 || $info[0] > 512 || $info[1] < 1 || $info[1] > 512 ) {
			return '';
		}
		return 'data:' . $mime . ';base64,' . base64_encode( $bytes ); // phpcs:ignore WordPress.PHP.DiscouragedPHPFunctions.obfuscation_base64_encode -- re-encoding the checked picture.
	}
	$logo = sanitize_text_field( $logo );
	return mb_strlen( $logo ) <= 8 ? $logo : mb_substr( $logo, 0, 8 );
}

/** Pinned notes: notes (not folders) of this workspace, in the given order, at most 6. */
function pronb_clean_pinned( $ids, $ws_id ) {
	$out = array();
	foreach ( (array) $ids as $id ) {
		$id   = absint( $id );
		$post = $id ? get_post( $id ) : null;
		if ( ! $post || 'pronb_note_page' !== $post->post_type || 0 === (int) $post->post_parent || in_array( $id, $out, true ) ) {
			continue;
		}
		if ( (int) get_post_meta( $id, '_pronb_workspace_id', true ) !== (int) $ws_id ) {
			continue;
		}
		$out[] = $id;
		if ( count( $out ) >= PRONB_MAX_PINNED ) {
			break;
		}
	}
	return $out;
}

/** Save a card from raw input. Only the keys present change. */
function pronb_save_workspace_card( $ws_id, $params ) {
	$card = pronb_workspace_card( $ws_id );
	if ( array_key_exists( 'logo', $params ) ) {
		$card['logo'] = pronb_clean_logo( $params['logo'] );
	}
	if ( array_key_exists( 'about', $params ) ) {
		$about         = sanitize_textarea_field( (string) $params['about'] );
		$card['about'] = mb_substr( $about, 0, 200 );
	}
	if ( array_key_exists( 'pinned', $params ) ) {
		$card['pinned'] = pronb_clean_pinned( $params['pinned'], $ws_id );
	}
	update_option( pronb_card_option( $ws_id ), $card, false );
	return $card;
}

/** The card as the app shows it: pinned notes with titles and folders, plus members. */
function pronb_card_for_app( $ws_id ) {
	$card   = pronb_workspace_card( $ws_id );
	$pinned = array();
	foreach ( $card['pinned'] as $id ) {
		$post = get_post( $id );
		// A pinned note that was deleted or moved to another workspace drops off.
		if ( $post && 'pronb_note_page' === $post->post_type && 'trash' !== $post->post_status && (int) get_post_meta( $id, '_pronb_workspace_id', true ) === (int) $ws_id ) {
			$pinned[] = array(
				'id'        => $id,
				'title'     => $post->post_title,
				'parent_id' => (int) $post->post_parent,
			);
		}
	}
	$row     = pronb_card_workspace_row( $ws_id );
	$shared  = $row && 'shared' === $row->kind;
	$limited = $shared && ! in_array( pronb_get_workspace_role( $ws_id ), array( 'owner', 'organizer', 'user' ), true );
	$roles   = $limited ? pronb_card_member_roles( $ws_id ) : array();
	$members = array();
	foreach ( pronb_workspace_member_names( $ws_id ) as $uid => $name ) {
		if ( $limited && ! in_array( $roles[ $uid ] ?? '', array( 'owner', 'organizer', 'user' ), true ) ) {
			continue;
		}
		$members[] = array(
			'id'   => (int) $uid,
			'name' => $name,
		);
	}
	return array(
		'logo'       => $card['logo'],
		'brand_logo' => $shared && function_exists( 'pronb_image_url' ) ? pronb_image_url( $row->logo_id, 'thumbnail' ) : '',
		'about'      => $card['about'],
		'pinned'     => $pinned,
		'members'    => $members,
		'contact'    => $shared ? pronb_card_contact( $row ) : null,
		// A shared workspace's cover picture from the owner portal, shown behind the card's header.
		'cover'      => $shared && function_exists( 'pronb_image_url' ) ? pronb_image_url( $row->cover_id, 'large' ) : '',
	);
}

/** kind, logo_id, cover_id and contact of a workspace. */
function pronb_card_workspace_row( $ws_id ) {
	global $wpdb;
	// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- the plugin's own table.
	return $wpdb->get_row( $wpdb->prepare( "SELECT id, kind, logo_id, cover_id, contact FROM {$wpdb->prefix}pronb_workspaces WHERE id = %d", $ws_id ) );
}

/** user id => workspace role. */
function pronb_card_member_roles( $ws_id ) {
	global $wpdb;
	// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- the plugin's own table.
	$rows = $wpdb->get_results( $wpdb->prepare( "SELECT user_id, app_role FROM {$wpdb->prefix}pronb_workspace_members WHERE workspace_id = %d", $ws_id ) );
	$out  = array();
	foreach ( (array) $rows as $r ) {
		$out[ (int) $r->user_id ] = $r->app_role;
	}
	return $out;
}

/** The contact card of a shared workspace: its own contact, else the business profile; null when neither has a name. */
function pronb_card_contact( $row ) {
	if ( ! function_exists( 'pronb_business_card' ) ) {
		return null;
	}
	$own = $row->contact ? json_decode( (string) $row->contact, true ) : null;
	if ( is_array( $own ) && ( ! empty( $own['person_name'] ) || ! empty( $own['business_name'] ) ) ) {
		$card          = pronb_sanitize_business( $own, pronb_business_defaults() );
		$card['photo'] = pronb_image_url( $card['photo_id'], 'thumbnail' );
		unset( $card['photo_id'] );
		$card['social'] = array_filter( $card['social'] );
	} else {
		$card = pronb_business_card();
		// The staff member who manages the workspace, when they filled in their card (#20).
		if ( isset( $row->id ) && function_exists( 'pronb_staff_card_for_workspace' ) ) {
			$card = pronb_staff_card_for_workspace( (int) $row->id, $card );
		}
	}
	return ( '' !== $card['person_name'] || '' !== $card['business_name'] ) ? $card : null;
}

/** Logo for the workspace list: the card's logo, else a shared workspace's portal logo. */
function pronb_workspace_list_logo( $ws_id ) {
	$logo = pronb_workspace_card( $ws_id )['logo'];
	if ( '' === $logo && function_exists( 'pronb_image_url' ) ) {
		$row  = pronb_card_workspace_row( $ws_id );
		$logo = $row && 'shared' === $row->kind ? pronb_image_url( $row->logo_id, 'thumbnail' ) : '';
	}
	return $logo;
}

/** GET /workspaces/{id}/card — any member. */
function pronb_api_get_card( $request ) {
	$ws = intval( $request['id'] );
	if ( ! pronb_is_user_authorized_for_workspace( $ws ) ) {
		return pronb_forbidden();
	}
	return rest_ensure_response( pronb_card_for_app( $ws ) );
}

/** PUT /workspaces/{id}/card {logo?, about?, pinned?} — Workspace owners and Managers. */
function pronb_api_save_card( $request ) {
	$ws = intval( $request['id'] );
	if ( ! pronb_user_can_manage_workspace( $ws ) ) {
		return pronb_forbidden( __( 'Only the workspace owner and managers can change the workspace card.', 'professional-notebook' ) );
	}
	$params = (array) $request->get_json_params();
	if ( isset( $params['logo'] ) && '' !== trim( (string) $params['logo'] ) && '' === pronb_clean_logo( $params['logo'] ) ) {
		return new WP_Error( 'pronb_bad_logo', __( 'That picture could not be used. Try a PNG, JPEG or WebP image.', 'professional-notebook' ), array( 'status' => 400 ) );
	}
	pronb_save_workspace_card( $ws, $params );
	return rest_ensure_response( pronb_card_for_app( $ws ) );
}

/** Remove the card when its workspace is deleted. */
function pronb_delete_workspace_card( $ws_id ) {
	delete_option( pronb_card_option( $ws_id ) );
}
