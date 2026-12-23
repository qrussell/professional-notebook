<?php
/**
 * Dates: the Dates block (birthdays, appointments, renewals) and the
 * workspace Upcoming list, which also picks up date chips in text.
 *
 * @package ProfessionalNotebook
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/** How a date repeats. */
function pronb_date_repeats() {
	return array( 'none', 'weekly', 'monthly', 'yearly' );
}

/**
 * The next time a date happens on or after $today.
 *
 * @param string $date   YYYY-MM-DD.
 * @param string $repeat none, weekly, monthly or yearly.
 * @param string $today  YYYY-MM-DD.
 * @return string YYYY-MM-DD, or '' for a bad date.
 */
function pronb_next_occurrence( $date, $repeat, $today ) {
	if ( ! preg_match( '/^(\d{4})-(\d{2})-(\d{2})$/', (string) $date, $m ) || ! checkdate( (int) $m[2], (int) $m[3], (int) $m[1] ) ) {
		return '';
	}
	if ( 'none' === $repeat || '' === $repeat || $date >= $today ) {
		return $date;
	}
	$y = (int) $m[1];
	$mo = (int) $m[2];
	$d = (int) $m[3];
	list( $ty, $tm ) = array_map( 'intval', explode( '-', $today ) );
	$fit = function ( $year, $month ) use ( $d ) {
		$last = (int) gmdate( 't', gmmktime( 0, 0, 0, $month, 1, $year ) );
		return sprintf( '%04d-%02d-%02d', $year, $month, min( $d, $last ) );
	};
	if ( 'weekly' === $repeat ) {
		$start = gmmktime( 0, 0, 0, $mo, $d, $y );
		$now   = gmmktime( 0, 0, 0, (int) substr( $today, 5, 2 ), (int) substr( $today, 8, 2 ), $ty );
		$weeks = (int) ceil( ( $now - $start ) / ( 7 * DAY_IN_SECONDS ) );
		return gmdate( 'Y-m-d', $start + $weeks * 7 * DAY_IN_SECONDS );
	}
	if ( 'monthly' === $repeat ) {
		$next = $fit( $ty, $tm );
		if ( $next < $today ) {
			$next = 12 === $tm ? $fit( $ty + 1, 1 ) : $fit( $ty, $tm + 1 );
		}
		return $next;
	}
	if ( 'yearly' === $repeat ) {
		$next = $fit( $ty, $mo );
		return $next < $today ? $fit( $ty + 1, $mo ) : $next;
	}
	return $date;
}

/** Whole days from $today to $date (negative when past). */
function pronb_days_between( $today, $date ) {
	return (int) round( ( strtotime( $date . ' 00:00:00 UTC' ) - strtotime( $today . ' 00:00:00 UTC' ) ) / DAY_IN_SECONDS );
}

/**
 * Dates in one note: Dates block items, open Board cards and Checklist items with a due
 * date, and date chips in text blocks.
 *
 * @param array $content Note content.
 * @return array[] [ title, date, time, repeat, remindDays, page_id, page_title, source, assignee (cards and to-dos) ].
 */
function pronb_note_dates( $content ) {
	if ( ! is_array( $content ) ) {
		return array();
	}
	$tabs  = isset( $content['tabs'] ) && is_array( $content['tabs'] ) ? $content['tabs'] : array(
		array(
			'id'     => '',
			'title'  => '',
			'blocks' => $content,
		),
	);
	$dates = array();
	foreach ( $tabs as $tab ) {
		if ( ! is_array( $tab ) || empty( $tab['blocks'] ) || ! is_array( $tab['blocks'] ) ) {
			continue;
		}
		$page = array(
			'page_id'    => isset( $tab['id'] ) && is_scalar( $tab['id'] ) ? (string) $tab['id'] : '',
			'page_title' => isset( $tab['title'] ) && is_string( $tab['title'] ) ? $tab['title'] : '',
		);
		foreach ( $tab['blocks'] as $block ) {
			if ( ! is_array( $block ) ) {
				continue;
			}
			$type = $block['type'] ?? '';
			if ( 'dates' === $type && ! empty( $block['items'] ) && is_array( $block['items'] ) ) {
				foreach ( $block['items'] as $item ) {
					if ( ! is_array( $item ) || empty( $item['date'] ) ) {
						continue;
					}
					$dates[] = array_merge(
						array(
							'title'      => (string) ( $item['title'] ?? '' ),
							'date'       => (string) $item['date'],
							'time'       => (string) ( $item['time'] ?? '' ),
							'repeat'     => in_array( $item['repeat'] ?? '', pronb_date_repeats(), true ) ? $item['repeat'] : 'none',
							'remindDays' => isset( $item['remindDays'] ) ? absint( $item['remindDays'] ) : 7,
							'source'     => 'dates',
						),
						$page
					);
				}
			} elseif ( 'board' === $type && ! empty( $block['items'] ) && is_array( $block['items'] ) ) {
				// Board cards with a due date, unless they sit in the last column (done).
				$cols = isset( $block['columns'] ) && is_array( $block['columns'] ) ? array_values( $block['columns'] ) : array();
				$last = $cols ? ( end( $cols )['id'] ?? null ) : null;
				foreach ( $block['items'] as $item ) {
					if ( ! is_array( $item ) || empty( $item['due'] ) || ( null !== $last && ( $item['col'] ?? '' ) === $last ) ) {
						continue;
					}
					$dates[] = array_merge(
						array(
							'title'      => (string) ( $item['text'] ?? '' ),
							'date'       => (string) $item['due'],
							'time'       => '',
							'repeat'     => 'none',
							'remindDays' => 1,
							'source'     => 'board',
							'assignee'   => absint( $item['assignee'] ?? 0 ),
						),
						$page
					);
				}
			} elseif ( 'checklist' === $type && ! empty( $block['items'] ) && is_array( $block['items'] ) ) {
				// Open to-dos with a due date.
				foreach ( $block['items'] as $item ) {
					if ( ! is_array( $item ) || empty( $item['due'] ) || ! empty( $item['completed'] ) ) {
						continue;
					}
					$dates[] = array_merge(
						array(
							'title'      => (string) ( $item['text'] ?? '' ),
							'date'       => (string) $item['due'],
							'time'       => '',
							'repeat'     => 'none',
							'remindDays' => 1,
							'source'     => 'checklist',
							'assignee'   => absint( $item['assignee'] ?? 0 ),
						),
						$page
					);
				}
			} elseif ( 'rich-text' === $type && ! empty( $block['content'] ) && is_string( $block['content'] ) && false !== strpos( $block['content'], 'pn-date' ) ) {
				// Each line (paragraph, list item, heading) with a date chip becomes one entry, titled by its text.
				$lines = preg_split( '#</(?:p|li|h[1-6]|summary|div|pre)>#i', $block['content'] );
				foreach ( $lines as $line ) {
					if ( ! preg_match_all( '#<time[^>]*class="pn-date"[^>]*datetime="(\d{4}-\d{2}-\d{2})"#i', $line, $mm ) && ! preg_match_all( '#<time[^>]*datetime="(\d{4}-\d{2}-\d{2})"[^>]*class="pn-date"#i', $line, $mm ) ) {
						continue;
					}
					$text = trim( preg_replace( '/\s+/', ' ', html_entity_decode( wp_strip_all_tags( $line ), ENT_QUOTES, 'UTF-8' ) ) );
					foreach ( array_unique( $mm[1] ) as $date ) {
						$dates[] = array_merge(
							array(
								'title'      => function_exists( 'mb_substr' ) ? mb_substr( $text, 0, 140 ) : substr( $text, 0, 140 ),
								'date'       => $date,
								'time'       => '',
								'repeat'     => 'none',
								'remindDays' => 7,
								'source'     => 'text',
							),
							$page
						);
					}
				}
			}
		}
	}
	return $dates;
}

/**
 * GET /upcoming?workspace_id=&days=60 — dates in the workspace's notes from
 * today until `days` ahead, soonest first. Repeating dates show their next time.
 */
function pronb_api_upcoming( $request ) {
	$ws_id = intval( $request->get_param( 'workspace_id' ) );
	if ( $ws_id <= 0 || ! pronb_is_user_authorized_for_workspace( $ws_id ) ) {
		return pronb_forbidden();
	}
	$days  = max( 1, min( 366, intval( $request->get_param( 'days' ) ? $request->get_param( 'days' ) : 60 ) ) );
	$today = $request->get_param( 'today' );
	// The person's own today (their time zone), else the site's.
	if ( ! is_string( $today ) || ! preg_match( '/^\d{4}-\d{2}-\d{2}$/', $today ) || abs( pronb_days_between( current_time( 'Y-m-d' ), $today ) ) > 1 ) {
		$today = current_time( 'Y-m-d' );
	}

	// Names of the people to-dos and cards are for, as far as this person may see them.
	$names   = pronb_workspace_member_names( $ws_id );
	$visible = pronb_visible_member_ids( $ws_id );
	if ( null !== $visible ) {
		$names = array_intersect_key( $names, $visible );
	}
	$out = array_slice( pronb_workspace_upcoming( $ws_id, $today, $days ), 0, 500 );
	foreach ( $out as $i => $d ) {
		$out[ $i ]['who']  = $names[ $d['assignee'] ] ?? '';
		$out[ $i ]['mine'] = $d['assignee'] > 0 && get_current_user_id() === $d['assignee'];
		unset( $out[ $i ]['assignee'] );
	}
	return rest_ensure_response( $out );
}

/**
 * Dates in a workspace's notes from $today until $days ahead, soonest first.
 *
 * @return array[]
 */
function pronb_workspace_upcoming( $ws_id, $today, $days ) {
	$notes = get_posts(
		array(
			'post_type'      => 'pronb_note_page',
			'post_status'    => 'publish',
			'posts_per_page' => 2000,
			'no_found_rows'  => true,
			// phpcs:ignore WordPress.DB.SlowDBQuery.slow_db_query_meta_query -- one workspace's notes, the same lookup the note list uses.
			'meta_query'     => array(
				array(
					'key'   => '_pronb_workspace_id',
					'value' => $ws_id,
				),
			),
		)
	);
	$out = array();
	foreach ( $notes as $note ) {
		if ( $note->post_parent <= 0 || ( false === strpos( $note->post_content, '"dates"' ) && false === strpos( $note->post_content, '"due"' ) && false === strpos( $note->post_content, 'pn-date' ) ) ) {
			continue;
		}
		foreach ( pronb_note_dates( json_decode( $note->post_content, true ) ) as $d ) {
			$next = pronb_next_occurrence( $d['date'], $d['repeat'], $today );
			if ( '' === $next ) {
				continue;
			}
			$in = pronb_days_between( $today, $next );
			if ( $in < 0 || $in > $days ) {
				continue;
			}
			$out[] = array(
				'note_id'     => $note->ID,
				'note_title'  => $note->post_title,
				'parent_id'   => (int) $note->post_parent,
				'page_id'     => $d['page_id'],
				'page_title'  => $d['page_title'],
				'title'       => $d['title'],
				'date'        => $next,
				'time'        => $d['time'],
				'repeat'      => $d['repeat'],
				'remind_days' => $d['remindDays'],
				'in_days'     => $in,
				'soon'        => $in <= $d['remindDays'],
				'source'      => $d['source'],
				'assignee'    => $d['assignee'] ?? 0,
			);
		}
	}
	usort(
		$out,
		function ( $a, $b ) {
			return array( $a['date'], $a['time'] ? $a['time'] : '99', $a['title'] ) <=> array( $b['date'], $b['time'] ? $b['time'] : '99', $b['title'] );
		}
	);
	return $out;
}

