<?php
/**
 * Built-in template packs: ready-made notes and pages grouped by theme
 * (Clients, Household, School, Health, Travel, Kitchen). They ship with the plugin,
 * need no download, and are copied into the workspace when used, so edits
 * never change the original.
 *
 * Note and page templates for the template gallery. Not the same as
 * includes/template-packs.php, whose packs create whole workspaces.
 *
 * @package ProfessionalNotebook
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Small builders for pack content. Ids only need to be unique inside one
 * template: the app gives every block and item a fresh id when it is used.
 */
function pronb_ntpl_text( $id, $html ) {
	return array(
		'id'      => 'blk_' . $id,
		'type'    => 'rich-text',
		'content' => $html,
	);
}

/** Checklist block from [ text, category ] pairs. */
function pronb_ntpl_checklist( $id, $items ) {
	$out = array();
	foreach ( $items as $i => $item ) {
		$out[] = array(
			'id'        => 'item_' . $id . '_' . $i,
			'text'      => $item[0],
			'category'  => $item[1] ?? '',
			'completed' => false,
		);
	}
	return array(
		'id'    => 'blk_' . $id,
		'type'  => 'checklist',
		'items' => $out,
	);
}

/** Requested documents block: what the client is asked to send. */
function pronb_ntpl_documents( $id, $title, $items ) {
	$out = array();
	foreach ( $items as $i => $item ) {
		$out[] = array(
			'id'   => 'doc_' . $id . '_' . $i,
			'name' => $item[0],
			'note' => $item[1] ?? '',
		);
	}
	return array(
		'id'    => 'blk_' . $id,
		'type'  => 'documents',
		'title' => $title,
		'items' => $out,
	);
}

/** Links block with category hints and no links yet. */
function pronb_ntpl_links( $id, $hints, $title = '' ) {
	return array(
		'id'            => 'blk_' . $id,
		'type'          => 'links',
		'title'         => $title,
		'categoryHints' => $hints,
		'items'         => array(),
	);
}

/** Empty Contacts block with a title. */
function pronb_ntpl_contacts( $id, $title ) {
	return array(
		'id'    => 'blk_' . $id,
		'type'  => 'contacts',
		'title' => $title,
		'items' => array(),
	);
}

/** Chore chart block from [ text, category ] pairs. */
function pronb_ntpl_chores( $id, $rows ) {
	$out = array();
	foreach ( $rows as $i => $row ) {
		$out[] = array(
			'id'       => 'row_' . $id . '_' . $i,
			'text'     => $row[0],
			'category' => $row[1] ?? '',
			'days'     => array_fill( 0, 7, false ),
		);
	}
	return array(
		'id'   => 'blk_' . $id,
		'type' => 'chore-chart',
		'rows' => $out,
	);
}

/** Empty Dates block with a title. */
function pronb_ntpl_dates( $id, $title ) {
	return array(
		'id'    => 'blk_' . $id,
		'type'  => 'dates',
		'title' => $title,
		'items' => array(),
	);
}

/** One page (tab). */
function pronb_ntpl_page( $id, $title, $blocks ) {
	return array(
		'id'     => 'tab_' . $id,
		'title'  => $title,
		'blocks' => $blocks,
	);
}

/** "<h3>Title</h3>" with escaped text. */
function pronb_ntpl_h( $text, $level = 3 ) {
	return '<h' . $level . '>' . esc_html( $text ) . '</h' . $level . '>';
}

/** "<p><strong>Label</strong> </p>" lines for a fill-in form. */
function pronb_ntpl_fields( $labels ) {
	$html = '';
	foreach ( $labels as $label ) {
		$html .= '<p><strong>' . esc_html( $label ) . '</strong> </p>';
	}
	return $html;
}

/** A callout box. Tone: info, warn or tip. */
function pronb_ntpl_callout( $tone, $text ) {
	return '<div class="pn-callout" data-tone="' . esc_attr( $tone ) . '"><p>' . esc_html( $text ) . '</p></div>';
}

/**
 * The packs. Each pack: title, icon, description, templates. Each template:
 * kind (note or page), title, icon, description, content ({ tabs: [...] }).
 *
 * @return array pack slug => pack.
 */
function pronb_note_template_packs() {
	$bookmark_pages = array(
		pronb_ntpl_page( 'family', __( 'Family', 'professional-notebook' ), array( pronb_ntpl_links( 'family_links', array( __( 'Calendars', 'professional-notebook' ), __( 'Photos', 'professional-notebook' ), __( 'Health', 'professional-notebook' ) ) ) ) ),
		pronb_ntpl_page( 'school', __( 'School', 'professional-notebook' ), array( pronb_ntpl_links( 'school_links', array( __( 'Portals', 'professional-notebook' ), __( 'Teachers', 'professional-notebook' ), __( 'Activities', 'professional-notebook' ) ) ) ) ),
		pronb_ntpl_page( 'money', __( 'Money', 'professional-notebook' ), array( pronb_ntpl_links( 'money_links', array( __( 'Banking', 'professional-notebook' ), __( 'Bills', 'professional-notebook' ), __( 'Insurance', 'professional-notebook' ) ) ) ) ),
		pronb_ntpl_page( 'home', __( 'Home', 'professional-notebook' ), array( pronb_ntpl_links( 'home_links', array( __( 'Utilities', 'professional-notebook' ), __( 'Repairs', 'professional-notebook' ), __( 'Manuals', 'professional-notebook' ) ) ) ) ),
		pronb_ntpl_page( 'shopping', __( 'Shopping', 'professional-notebook' ), array( pronb_ntpl_links( 'shopping_links', array( __( 'Groceries', 'professional-notebook' ), __( 'Wish lists', 'professional-notebook' ), __( 'Gift ideas', 'professional-notebook' ) ) ) ) ),
	);

	$packs = array(
		'clients' => array(
			'title'       => __( 'Clients', 'professional-notebook' ),
			'icon'        => '💼',
			'description' => __( 'Ready-made notes for working with clients: their bookmarks, your team, onboarding and meetings.', 'professional-notebook' ),
			'templates'   => array(
				'client-bookmarks' => array(
					'kind'        => 'note',
					'title'       => __( 'Client bookmarks', 'professional-notebook' ),
					'icon'        => '🔗',
					'description' => __( 'The links a client needs, with pages for their account, resources, booking and support.', 'professional-notebook' ),
					'content'     => array(
						'tabs' => array(
							pronb_ntpl_page( 'account', __( 'Your account', 'professional-notebook' ), array( pronb_ntpl_links( 'account_links', array( __( 'Portal', 'professional-notebook' ), __( 'Billing', 'professional-notebook' ), __( 'Documents', 'professional-notebook' ) ) ) ) ),
							pronb_ntpl_page( 'resources', __( 'Resources', 'professional-notebook' ), array( pronb_ntpl_links( 'resources_links', array( __( 'Guides', 'professional-notebook' ), __( 'Forms', 'professional-notebook' ), __( 'FAQs', 'professional-notebook' ) ) ) ) ),
							pronb_ntpl_page( 'booking', __( 'Booking', 'professional-notebook' ), array( pronb_ntpl_links( 'booking_links', array( __( 'Appointments', 'professional-notebook' ), __( 'Calendars', 'professional-notebook' ), __( 'Video calls', 'professional-notebook' ) ) ) ) ),
							pronb_ntpl_page( 'support', __( 'Support', 'professional-notebook' ), array( pronb_ntpl_links( 'support_links', array( __( 'Help desk', 'professional-notebook' ), __( 'Status', 'professional-notebook' ), __( 'Contact', 'professional-notebook' ) ) ) ) ),
						),
					),
				),
				'your-team' => array(
					'kind'        => 'note',
					'title'       => __( 'Your team', 'professional-notebook' ),
					'icon'        => '📇',
					'description' => __( 'Who the client works with and how to reach them.', 'professional-notebook' ),
					'content'     => array( 'tabs' => array( pronb_ntpl_page( 'team', __( 'Your team', 'professional-notebook' ), array( pronb_ntpl_text( 'team_intro', pronb_ntpl_callout( 'info', __( 'Office hours:', 'professional-notebook' ) ) ), pronb_ntpl_contacts( 'team_people', __( 'Contacts', 'professional-notebook' ) ) ) ) ) ),
				),
				'onboarding' => array(
					'kind'        => 'note',
					'title'       => __( 'Onboarding checklist', 'professional-notebook' ),
					'icon'        => '✅',
					'description' => __( 'The first steps with a new client, from paperwork to the first meeting.', 'professional-notebook' ),
					'content'     => array( 'tabs' => array( pronb_ntpl_page( 'start', __( 'Getting started', 'professional-notebook' ), array( pronb_ntpl_checklist( 'start_list', array( array( __( 'Sign the agreement', 'professional-notebook' ), __( 'Paperwork', 'professional-notebook' ) ), array( __( 'Send ID and documents', 'professional-notebook' ), __( 'Paperwork', 'professional-notebook' ) ), array( __( 'Set up the client portal', 'professional-notebook' ), __( 'Accounts', 'professional-notebook' ) ), array( __( 'Book the first meeting', 'professional-notebook' ), __( 'Meetings', 'professional-notebook' ) ) ) ) ) ) ) ),
				),
				'documents-needed' => array(
					'kind'        => 'note',
					'title'       => __( 'Documents we need', 'professional-notebook' ),
					'icon'        => '📥',
					'description' => __( 'A list of what the client should send. They add each file privately and you get an email.', 'professional-notebook' ),
					'content'     => array( 'tabs' => array( pronb_ntpl_page( 'documents', __( 'Documents', 'professional-notebook' ), array( pronb_ntpl_documents( 'client_docs', __( 'Please send us', 'professional-notebook' ), array( array( __( 'Photo ID', 'professional-notebook' ), __( 'Passport or driver\'s license, both sides', 'professional-notebook' ) ), array( __( 'Proof of address', 'professional-notebook' ), __( 'A bill or bank statement from the last 3 months', 'professional-notebook' ) ), array( __( 'Signed agreement', 'professional-notebook' ), '' ) ) ) ) ) ) ),
				),
				'key-dates' => array(
					'kind'        => 'note',
					'title'       => __( 'Key dates', 'professional-notebook' ),
					'icon'        => '📅',
					'description' => __( 'Deadlines, appointments and renewals for a client, shown in Upcoming before they come round.', 'professional-notebook' ),
					'content'     => array( 'tabs' => array( pronb_ntpl_page( 'dates', __( 'Key dates', 'professional-notebook' ), array( pronb_ntpl_dates( 'client_dates', __( 'Deadlines and appointments', 'professional-notebook' ) ) ) ) ) ),
				),
				'meeting-page' => array(
					'kind'        => 'page',
					'title'       => __( 'Meeting notes page', 'professional-notebook' ),
					'icon'        => '🗒️',
					'description' => __( 'A page for one meeting: who came, what was decided and the next steps.', 'professional-notebook' ),
					'content'     => array( 'tabs' => array( pronb_ntpl_page( 'meeting', __( 'Meeting', 'professional-notebook' ), array( pronb_ntpl_text( 'meeting_notes', pronb_ntpl_h( __( 'Meeting', 'professional-notebook' ) ) . pronb_ntpl_fields( array( __( 'Date:', 'professional-notebook' ), __( 'Who was there:', 'professional-notebook' ), __( 'Decisions:', 'professional-notebook' ) ) ) ), pronb_ntpl_checklist( 'meeting_next', array( array( __( 'Next step', 'professional-notebook' ), '' ) ) ) ) ) ) ),
				),
			),
		),
		'household' => array(
			'title'       => __( 'Household', 'professional-notebook' ),
			'icon'        => '🏠',
			'description' => __( 'Bookmarks, emergency info, Wi-Fi and utilities, home upkeep and chores.', 'professional-notebook' ),
			'templates'   => array(
				'bookmarks'        => array(
					'kind'        => 'note',
					'title'       => __( 'Bookmarks', 'professional-notebook' ),
					'icon'        => '🔗',
					'description' => __( 'One place for the family\'s links, with pages for Family, School, Money, Home and Shopping.', 'professional-notebook' ),
					'content'     => array( 'tabs' => $bookmark_pages ),
				),
				'emergency-info'   => array(
					'kind'        => 'note',
					'title'       => __( 'Emergency info', 'professional-notebook' ),
					'icon'        => '🚨',
					'description' => __( 'Who to call, medical details and where the shut-off valves are, for sitters and guests.', 'professional-notebook' ),
					'content'     => array(
						'tabs' => array(
							pronb_ntpl_page(
								'calls',
								__( 'Who to call', 'professional-notebook' ),
								array(
									pronb_ntpl_text( 'calls_note', pronb_ntpl_callout( 'warn', __( 'In an emergency, call your local emergency number first.', 'professional-notebook' ) ) . pronb_ntpl_fields( array( __( 'Our address:', 'professional-notebook' ), __( 'Nearest hospital:', 'professional-notebook' ) ) ) ),
									pronb_ntpl_contacts( 'calls_people', __( 'Emergency contacts', 'professional-notebook' ) ),
								)
							),
							pronb_ntpl_page(
								'medical',
								__( 'Medical', 'professional-notebook' ),
								array( pronb_ntpl_text( 'medical_info', pronb_ntpl_h( __( 'For each person', 'professional-notebook' ) ) . pronb_ntpl_fields( array( __( 'Name:', 'professional-notebook' ), __( 'Allergies:', 'professional-notebook' ), __( 'Medicines:', 'professional-notebook' ), __( 'Doctor:', 'professional-notebook' ) ) ) ) )
							),
							pronb_ntpl_page(
								'house',
								__( 'House', 'professional-notebook' ),
								array( pronb_ntpl_text( 'house_info', pronb_ntpl_fields( array( __( 'Water shut-off:', 'professional-notebook' ), __( 'Breaker panel:', 'professional-notebook' ), __( 'Gas valve:', 'professional-notebook' ), __( 'Spare key:', 'professional-notebook' ), __( 'First aid kit:', 'professional-notebook' ), __( 'Fire extinguisher:', 'professional-notebook' ) ) ) ) )
							),
						),
					),
				),
				'wifi-utilities'   => array(
					'kind'        => 'note',
					'title'       => __( 'Wi-Fi and utilities', 'professional-notebook' ),
					'icon'        => '📶',
					'description' => __( 'Network names and passwords, plus who provides power, water, internet and the rest.', 'professional-notebook' ),
					'content'     => array(
						'tabs' => array(
							pronb_ntpl_page(
								'wifi',
								__( 'Wi-Fi', 'professional-notebook' ),
								array( pronb_ntpl_text( 'wifi_info', pronb_ntpl_h( __( 'Home network', 'professional-notebook' ) ) . '<pre class="pn-code"><code>' . esc_html( __( 'Network:', 'professional-notebook' ) ) . "\n" . esc_html( __( 'Password:', 'professional-notebook' ) ) . '</code></pre>' . pronb_ntpl_h( __( 'Guest network', 'professional-notebook' ) ) . '<pre class="pn-code"><code>' . esc_html( __( 'Network:', 'professional-notebook' ) ) . "\n" . esc_html( __( 'Password:', 'professional-notebook' ) ) . '</code></pre>' . pronb_ntpl_callout( 'tip', __( 'The router is in:', 'professional-notebook' ) ) ) )
							),
							pronb_ntpl_page(
								'utilities',
								__( 'Utilities', 'professional-notebook' ),
								array(
									pronb_ntpl_contacts( 'utility_people', __( 'Providers', 'professional-notebook' ) ),
									pronb_ntpl_links( 'utility_links', array( __( 'Power', 'professional-notebook' ), __( 'Water', 'professional-notebook' ), __( 'Internet', 'professional-notebook' ), __( 'Phone', 'professional-notebook' ) ), __( 'Accounts', 'professional-notebook' ) ),
								)
							),
						),
					),
				),
				'home-maintenance' => array(
					'kind'        => 'note',
					'title'       => __( 'Home maintenance', 'professional-notebook' ),
					'icon'        => '🔧',
					'description' => __( 'A checklist of regular jobs around the house and a log of repairs.', 'professional-notebook' ),
					'content'     => array(
						'tabs' => array(
							pronb_ntpl_page(
								'jobs',
								__( 'Regular jobs', 'professional-notebook' ),
								array(
									pronb_ntpl_checklist(
										'jobs_list',
										array(
											array( __( 'Test smoke and CO alarms', 'professional-notebook' ), __( 'Monthly', 'professional-notebook' ) ),
											array( __( 'Clean the dishwasher filter', 'professional-notebook' ), __( 'Monthly', 'professional-notebook' ) ),
											array( __( 'Replace the furnace or AC filter', 'professional-notebook' ), __( 'Every season', 'professional-notebook' ) ),
											array( __( 'Clean the gutters', 'professional-notebook' ), __( 'Every season', 'professional-notebook' ) ),
											array( __( 'Check the fire extinguisher', 'professional-notebook' ), __( 'Yearly', 'professional-notebook' ) ),
											array( __( 'Service the heating', 'professional-notebook' ), __( 'Yearly', 'professional-notebook' ) ),
										)
									),
								)
							),
							pronb_ntpl_page(
								'repairs',
								__( 'Repairs log', 'professional-notebook' ),
								array( pronb_ntpl_text( 'repairs_log', pronb_ntpl_h( __( 'Repairs', 'professional-notebook' ) ) . '<ul><li>' . esc_html( __( 'Date, what was fixed, who did it, cost', 'professional-notebook' ) ) . '</li></ul>' ) )
							),
						),
					),
				),
				'family-dates'     => array(
					'kind'        => 'note',
					'title'       => __( 'Family dates', 'professional-notebook' ),
					'icon'        => '🎂',
					'description' => __( 'Birthdays, anniversaries and renewals, shown in Upcoming before they come round.', 'professional-notebook' ),
					'content'     => array(
						'tabs' => array(
							pronb_ntpl_page( 'birthdays', __( 'Birthdays', 'professional-notebook' ), array( pronb_ntpl_dates( 'birthdays_dates', __( 'Birthdays and anniversaries', 'professional-notebook' ) ) ) ),
							pronb_ntpl_page( 'renewals', __( 'Renewals', 'professional-notebook' ), array( pronb_ntpl_dates( 'renewal_dates', __( 'Renewals and bills', 'professional-notebook' ) ) ) ),
						),
					),
				),
				'chores'           => array(
					'kind'        => 'note',
					'title'       => __( 'Weekly chores', 'professional-notebook' ),
					'icon'        => '🧹',
					'description' => __( 'A chore chart to tick off through the week.', 'professional-notebook' ),
					'content'     => array(
						'tabs' => array(
							pronb_ntpl_page(
								'chores',
								__( 'This week', 'professional-notebook' ),
								array(
									pronb_ntpl_chores(
										'chores_chart',
										array(
											array( __( 'Make bed', 'professional-notebook' ), __( 'Every day', 'professional-notebook' ) ),
											array( __( 'Set the table', 'professional-notebook' ), __( 'Every day', 'professional-notebook' ) ),
											array( __( 'Take out the bins', 'professional-notebook' ), __( 'Weekly', 'professional-notebook' ) ),
											array( __( 'Tidy room', 'professional-notebook' ), __( 'Weekly', 'professional-notebook' ) ),
										)
									),
								)
							),
						),
					),
				),
			),
		),
		'school'    => array(
			'title'       => __( 'School', 'professional-notebook' ),
			'icon'        => '🎒',
			'description' => __( 'Class contacts, the weekly schedule, school links and supplies.', 'professional-notebook' ),
			'templates'   => array(
				'school-year'    => array(
					'kind'        => 'note',
					'title'       => __( 'School year', 'professional-notebook' ),
					'icon'        => '🏫',
					'description' => __( 'Everything for one child\'s school year: contacts, schedule, links and supplies.', 'professional-notebook' ),
					'content'     => array(
						'tabs' => array(
							pronb_ntpl_page( 'contacts', __( 'Contacts', 'professional-notebook' ), array( pronb_ntpl_contacts( 'class_people', __( 'Teachers and school office', 'professional-notebook' ) ) ) ),
							pronb_ntpl_page( 'schedule', __( 'Schedule', 'professional-notebook' ), array( pronb_ntpl_dates( 'school_dates', __( 'School dates', 'professional-notebook' ) ), pronb_ntpl_text( 'schedule_days', pronb_ntpl_fields( array( __( 'Monday:', 'professional-notebook' ), __( 'Tuesday:', 'professional-notebook' ), __( 'Wednesday:', 'professional-notebook' ), __( 'Thursday:', 'professional-notebook' ), __( 'Friday:', 'professional-notebook' ) ) ) . pronb_ntpl_callout( 'info', __( 'Pick-up time:', 'professional-notebook' ) ) ) ) ),
							pronb_ntpl_page( 'links', __( 'Links', 'professional-notebook' ), array( pronb_ntpl_links( 'school_portals', array( __( 'Portals', 'professional-notebook' ), __( 'Homework', 'professional-notebook' ), __( 'Activities', 'professional-notebook' ) ) ) ) ),
							pronb_ntpl_page(
								'supplies',
								__( 'Supplies', 'professional-notebook' ),
								array(
									pronb_ntpl_checklist(
										'supplies_list',
										array(
											array( __( 'Backpack', 'professional-notebook' ), '' ),
											array( __( 'Lunch box and water bottle', 'professional-notebook' ), '' ),
											array( __( 'Pencils and pens', 'professional-notebook' ), '' ),
											array( __( 'Notebooks', 'professional-notebook' ), '' ),
											array( __( 'Gym clothes', 'professional-notebook' ), '' ),
										)
									),
								)
							),
						),
					),
				),
				'class-contacts' => array(
					'kind'        => 'page',
					'title'       => __( 'Class contacts', 'professional-notebook' ),
					'icon'        => '📇',
					'description' => __( 'A page for teachers, the office and other parents.', 'professional-notebook' ),
					'content'     => array( 'tabs' => array( pronb_ntpl_page( 'class', __( 'Class contacts', 'professional-notebook' ), array( pronb_ntpl_contacts( 'class_list', __( 'Class contacts', 'professional-notebook' ) ) ) ) ) ),
				),
			),
		),
		'health'    => array(
			'title'       => __( 'Health', 'professional-notebook' ),
			'icon'        => '🩺',
			'description' => __( 'Doctors, medicines and a log of visits.', 'professional-notebook' ),
			'templates'   => array(
				'family-health' => array(
					'kind'        => 'note',
					'title'       => __( 'Family health', 'professional-notebook' ),
					'icon'        => '❤️',
					'description' => __( 'Doctors and dentists, current medicines and notes from each visit.', 'professional-notebook' ),
					'content'     => array(
						'tabs' => array(
							pronb_ntpl_page( 'doctors', __( 'Doctors', 'professional-notebook' ), array( pronb_ntpl_contacts( 'doctor_people', __( 'Doctors, dentists and pharmacy', 'professional-notebook' ) ) ) ),
							pronb_ntpl_page( 'medicines', __( 'Medicines', 'professional-notebook' ), array( pronb_ntpl_text( 'medicine_list', pronb_ntpl_callout( 'warn', __( 'Allergies:', 'professional-notebook' ) ) . pronb_ntpl_h( __( 'Current medicines', 'professional-notebook' ) ) . '<ul><li>' . esc_html( __( 'Name, dose, when, for whom', 'professional-notebook' ) ) . '</li></ul>' ) ) ),
							pronb_ntpl_page( 'visits', __( 'Visits', 'professional-notebook' ), array( pronb_ntpl_text( 'visit_log', pronb_ntpl_callout( 'tip', __( 'Type / and choose "Doctor visit" to add notes for a visit.', 'professional-notebook' ) ) ) ) ),
						),
					),
				),
				'medicine-list' => array(
					'kind'        => 'page',
					'title'       => __( 'Medicine list', 'professional-notebook' ),
					'icon'        => '💊',
					'description' => __( 'A page listing medicines, doses and times.', 'professional-notebook' ),
					'content'     => array( 'tabs' => array( pronb_ntpl_page( 'meds', __( 'Medicines', 'professional-notebook' ), array( pronb_ntpl_text( 'meds_list', pronb_ntpl_callout( 'warn', __( 'Allergies:', 'professional-notebook' ) ) . '<ul><li>' . esc_html( __( 'Name, dose, when, for whom', 'professional-notebook' ) ) . '</li></ul>' ) ) ) ) ),
				),
			),
		),
		'travel'    => array(
			'title'       => __( 'Travel', 'professional-notebook' ),
			'icon'        => '✈️',
			'description' => __( 'Packing lists, the plan for each day and travel documents.', 'professional-notebook' ),
			'templates'   => array(
				'trip-plan'    => array(
					'kind'        => 'note',
					'title'       => __( 'Trip plan', 'professional-notebook' ),
					'icon'        => '🧳',
					'description' => __( 'Packing, a day-by-day plan, documents and contacts for one trip.', 'professional-notebook' ),
					'content'     => array(
						'tabs' => array(
							pronb_ntpl_page(
								'packing',
								__( 'Packing', 'professional-notebook' ),
								array(
									pronb_ntpl_checklist(
										'packing_list',
										array(
											array( __( 'Clothes for each day', 'professional-notebook' ), __( 'Clothes', 'professional-notebook' ) ),
											array( __( 'Pyjamas', 'professional-notebook' ), __( 'Clothes', 'professional-notebook' ) ),
											array( __( 'Toothbrushes', 'professional-notebook' ), __( 'Toiletries', 'professional-notebook' ) ),
											array( __( 'Medicines', 'professional-notebook' ), __( 'Toiletries', 'professional-notebook' ) ),
											array( __( 'Chargers', 'professional-notebook' ), __( 'Gear', 'professional-notebook' ) ),
											array( __( 'Snacks for the journey', 'professional-notebook' ), __( 'Gear', 'professional-notebook' ) ),
										)
									),
								)
							),
							pronb_ntpl_page( 'plan', __( 'Day by day', 'professional-notebook' ), array( pronb_ntpl_text( 'plan_days', pronb_ntpl_h( __( 'Day 1', 'professional-notebook' ) ) . '<p></p>' . pronb_ntpl_h( __( 'Day 2', 'professional-notebook' ) ) . '<p></p>' ) ) ),
							pronb_ntpl_page(
								'documents',
								__( 'Documents', 'professional-notebook' ),
								array(
									pronb_ntpl_checklist(
										'documents_list',
										array(
											array( __( 'Passports or ID', 'professional-notebook' ), '' ),
											array( __( 'Tickets and bookings', 'professional-notebook' ), '' ),
											array( __( 'Travel insurance', 'professional-notebook' ), '' ),
										)
									),
									pronb_ntpl_contacts( 'trip_people', __( 'Where we stay', 'professional-notebook' ) ),
								)
							),
						),
					),
				),
				'packing-list' => array(
					'kind'        => 'page',
					'title'       => __( 'Packing list', 'professional-notebook' ),
					'icon'        => '🎒',
					'description' => __( 'A packing checklist for one person.', 'professional-notebook' ),
					'content'     => array(
						'tabs' => array(
							pronb_ntpl_page(
								'pack',
								__( 'Packing', 'professional-notebook' ),
								array(
									pronb_ntpl_checklist(
										'pack_list',
										array(
											array( __( 'Clothes for each day', 'professional-notebook' ), __( 'Clothes', 'professional-notebook' ) ),
											array( __( 'Toothbrush', 'professional-notebook' ), __( 'Toiletries', 'professional-notebook' ) ),
											array( __( 'Charger', 'professional-notebook' ), __( 'Gear', 'professional-notebook' ) ),
										)
									),
								)
							),
						),
					),
				),
			),
		),
		'kitchen'   => array(
			'title'       => __( 'Kitchen', 'professional-notebook' ),
			'icon'        => '🍳',
			'description' => __( 'The week\'s meals, the grocery list and pantry staples.', 'professional-notebook' ),
			'templates'   => array(
				'weekly-meals' => array(
					'kind'        => 'note',
					'title'       => __( 'Weekly meals', 'professional-notebook' ),
					'icon'        => '🥗',
					'description' => __( 'Plan dinners for the week and keep the shopping list next to it.', 'professional-notebook' ),
					'content'     => array(
						'tabs' => array(
							pronb_ntpl_page( 'meals', __( 'Meals', 'professional-notebook' ), array( pronb_ntpl_text( 'meals_week', pronb_ntpl_fields( array( __( 'Monday:', 'professional-notebook' ), __( 'Tuesday:', 'professional-notebook' ), __( 'Wednesday:', 'professional-notebook' ), __( 'Thursday:', 'professional-notebook' ), __( 'Friday:', 'professional-notebook' ), __( 'Saturday:', 'professional-notebook' ), __( 'Sunday:', 'professional-notebook' ) ) ) ) ) ),
							pronb_ntpl_page( 'shopping', __( 'Shopping', 'professional-notebook' ), array( pronb_ntpl_checklist( 'meals_shop', array() ) ) ),
						),
					),
				),
				'grocery-list' => array(
					'kind'        => 'note',
					'title'       => __( 'Grocery list', 'professional-notebook' ),
					'icon'        => '🛒',
					'description' => __( 'A shopping list sorted by aisle.', 'professional-notebook' ),
					'content'     => array(
						'tabs' => array(
							pronb_ntpl_page(
								'list',
								__( 'List', 'professional-notebook' ),
								array(
									pronb_ntpl_checklist(
										'grocery_items',
										array(
											array( __( 'Apples', 'professional-notebook' ), __( 'Produce', 'professional-notebook' ) ),
											array( __( 'Milk', 'professional-notebook' ), __( 'Dairy', 'professional-notebook' ) ),
											array( __( 'Bread', 'professional-notebook' ), __( 'Bakery', 'professional-notebook' ) ),
											array( __( 'Pasta', 'professional-notebook' ), __( 'Pantry', 'professional-notebook' ) ),
										)
									),
								)
							),
						),
					),
				),
				'pantry'       => array(
					'kind'        => 'page',
					'title'       => __( 'Pantry staples', 'professional-notebook' ),
					'icon'        => '🥫',
					'description' => __( 'A page of things to keep in stock; untick what runs out.', 'professional-notebook' ),
					'content'     => array(
						'tabs' => array(
							pronb_ntpl_page(
								'pantry',
								__( 'Pantry', 'professional-notebook' ),
								array(
									pronb_ntpl_checklist(
										'pantry_items',
										array(
											array( __( 'Rice', 'professional-notebook' ), __( 'Pantry', 'professional-notebook' ) ),
											array( __( 'Olive oil', 'professional-notebook' ), __( 'Pantry', 'professional-notebook' ) ),
											array( __( 'Eggs', 'professional-notebook' ), __( 'Fridge', 'professional-notebook' ) ),
											array( __( 'Frozen peas', 'professional-notebook' ), __( 'Freezer', 'professional-notebook' ) ),
										)
									),
								)
							),
						),
					),
				),
			),
		),
	);

	/**
	 * Filters the built-in template packs.
	 *
	 * @param array $packs pack slug => [ title, icon, description, templates => [ slug => [ kind, title, icon, description, content ] ] ].
	 */
	return apply_filters( 'pronb_note_template_packs', $packs );
}
