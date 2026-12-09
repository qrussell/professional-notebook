<?php
/**
 * "View details" listing for Professional Notebook updates from GitHub.
 *
 * WordPress shows a plugin's details in a popup (Plugins → View details) with
 * tabs built from the plugin's readme.txt. For plugins hosted on WordPress.org
 * the site fills those in; this plugin updates from GitHub instead, so this
 * class builds the same listing from the released readme.txt and the images
 * in the repository's .wordpress-org/ folder:
 *
 * - Description (with any extra readme sections, such as External services),
 *   Installation, FAQ, Screenshots (with images) and Changelog tabs;
 * - the banner at the top and the plugin icon;
 * - requirements, author, contributors and homepage in the sidebar.
 *
 * The Reviews tab and star ratings only exist for plugins on WordPress.org.
 * Only shipped in the GitHub/GitLab release zip, next to the updater.
 *
 * @package ProfessionalNotebook
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Fills the plugin_information response for this plugin.
 */
class PRONB_Update_Details {

	/** GitHub repository, owner/name. */
	const REPO = 'qrussell/professional-notebook';

	/** Plugin slug (folder name). */
	const SLUG = 'professional-notebook';

	/** Plugin homepage, shown as "Plugin Homepage". */
	const HOMEPAGE = 'https://professional-notebook.cielocloud.org/';

	/** Files in .wordpress-org/ on the main branch. */
	const BANNER_LOW  = 'banner-772x250.png';
	const BANNER_HIGH = 'banner-1544x500.png';
	const ICON_1X     = 'icon-128x128.png';
	const ICON_2X     = 'icon-256x256.png';

	/**
	 * Hooks in after the updater (priority 999), so its answer can be completed.
	 *
	 * @param object|null $checker plugin-update-checker instance, if the plugin uses one:
	 *                             its update offers then carry the icon too (Dashboard → Updates).
	 */
	public static function init( $checker = null ) {
		add_filter( 'plugins_api', array( __CLASS__, 'filter' ), 1000, 3 );
		if ( is_object( $checker ) && method_exists( $checker, 'addResultFilter' ) ) {
			$checker->addResultFilter(
				function ( $info ) {
					if ( is_object( $info ) ) {
						$info->icons   = self::icons();
						$info->banners = self::banners();
					}
					return $info;
				}
			);
		}
	}

	/**
	 * Icon URLs, as WordPress expects them in update offers and plugin details.
	 *
	 * @return array
	 */
	public static function icons() {
		$assets = 'https://raw.githubusercontent.com/' . self::REPO . '/main/.wordpress-org/';
		return array(
			'1x' => $assets . self::ICON_1X,
			'2x' => $assets . self::ICON_2X,
		);
	}

	/**
	 * Banner URLs for the top of the View details popup.
	 *
	 * @return array
	 */
	public static function banners() {
		$assets = 'https://raw.githubusercontent.com/' . self::REPO . '/main/.wordpress-org/';
		return array(
			'low'  => $assets . self::BANNER_LOW,
			'high' => $assets . self::BANNER_HIGH,
		);
	}

	/**
	 * Completes the details for this plugin.
	 *
	 * @param false|object|array $res    The answer so far.
	 * @param string             $action plugins_api action.
	 * @param object             $args   Request arguments.
	 * @return false|object|array
	 */
	public static function filter( $res, $action, $args ) {
		if ( 'plugin_information' !== $action || ! isset( $args->slug ) || self::SLUG !== $args->slug || ! is_object( $res ) ) {
			return $res;
		}

		$version = isset( $res->version ) ? (string) $res->version : '';
		$readme  = self::remote_readme( $version );
		$parsed  = null === $readme ? null : self::parse( $readme );

		$existing = isset( $res->sections ) ? (array) $res->sections : array();
		$res->sections = self::sections( $existing, $parsed );

		$res->banners = self::banners();
		$res->icons   = self::icons();

		if ( $parsed ) {
			foreach ( array( 'requires' => 'requires at least', 'tested' => 'tested up to', 'requires_php' => 'requires php' ) as $key => $header ) {
				if ( empty( $res->$key ) && ! empty( $parsed['headers'][ $header ] ) ) {
					$res->$key = $parsed['headers'][ $header ];
				}
			}
			if ( ! empty( $parsed['headers']['contributors'] ) ) {
				$res->contributors = array();
				foreach ( array_filter( array_map( 'trim', explode( ',', $parsed['headers']['contributors'] ) ) ) as $user ) {
					$res->contributors[ $user ] = array(
						'profile'      => 'https://github.com/' . rawurlencode( $user ),
						'avatar'       => 'https://github.com/' . rawurlencode( $user ) . '.png?size=64',
						'display_name' => $user,
					);
				}
			}
			if ( ! empty( $parsed['headers']['tags'] ) ) {
				$tags      = array_filter( array_map( 'trim', explode( ',', $parsed['headers']['tags'] ) ) );
				$res->tags = array_combine( array_map( 'sanitize_title', $tags ), $tags );
			}
			if ( ! empty( $parsed['short_description'] ) ) {
				$res->short_description = $parsed['short_description'];
			}
		}

		$res->name     = 'Professional Notebook';
		$res->slug     = self::SLUG;
		$res->homepage = self::HOMEPAGE;
		// Not on WordPress.org: hide the "WordPress.org Plugin Page" link.
		$res->external = true;

		return $res;
	}

	/**
	 * Orders the tabs like WordPress.org. Sections the updater already built
	 * win; the readme fills in the rest and adds the screenshots' images.
	 *
	 * @param array      $existing Sections from the updater.
	 * @param array|null $parsed   Parsed readme, or null.
	 * @return array
	 */
	private static function sections( $existing, $parsed ) {
		if ( isset( $existing['frequently_asked_questions'] ) ) {
			$existing['faq'] = $existing['frequently_asked_questions'];
			unset( $existing['frequently_asked_questions'] );
		}
		$from_readme = $parsed ? $parsed['sections'] : array();
		if ( ! empty( $parsed['screenshots'] ) ) {
			$from_readme['screenshots'] = self::screenshots( $parsed['screenshots'] );
		}
		if ( ! empty( $existing['screenshots'] ) && preg_match_all( '|<li>(.*?)</li>|s', $existing['screenshots'], $m ) ) {
			$existing['screenshots'] = self::screenshots( $m[1] );
		}
		$out = array();
		foreach ( array( 'description', 'installation', 'faq', 'screenshots', 'changelog' ) as $key ) {
			if ( ! empty( $from_readme[ $key ] ) && ( empty( $existing[ $key ] ) || ! empty( $parsed['override'] ) || 'screenshots' === $key ) ) {
				$out[ $key ] = $from_readme[ $key ];
			} elseif ( ! empty( $existing[ $key ] ) ) {
				$out[ $key ] = $existing[ $key ];
			}
		}
		if ( $parsed && ! empty( $parsed['other'] ) && isset( $out['description'] ) ) {
			$out['description'] .= $parsed['other'];
		}
		foreach ( $existing as $key => $html ) {
			if ( ! isset( $out[ $key ] ) && 'upgrade_notice' !== $key && ! empty( $html ) ) {
				$out[ $key ] = $html;
			}
		}
		return $out;
	}

	/**
	 * Screenshot list in WordPress.org's markup: image, then caption.
	 *
	 * @param string[] $captions Caption HTML, in order.
	 * @return string
	 */
	private static function screenshots( $captions ) {
		$base = 'https://raw.githubusercontent.com/' . self::REPO . '/main/.wordpress-org/screenshot-';
		$html = '<ol>';
		foreach ( array_values( $captions ) as $i => $caption ) {
			$src   = esc_url( $base . ( $i + 1 ) . '.png' );
			$html .= '<li><a href="' . $src . '" target="_blank"><img src="' . $src . '" alt="' . esc_attr( wp_strip_all_tags( $caption ) ) . '"></a><p>' . $caption . '</p></li>';
		}
		return $html . '</ol>';
	}

	/**
	 * The released readme.txt (tag vX.Y.Z, else main), cached for six hours.
	 *
	 * @param string $version Version on offer.
	 * @return string|null
	 */
	private static function remote_readme( $version ) {
		$key    = self::SLUG . '_details_' . md5( $version );
		$cached = get_site_transient( $key );
		if ( is_string( $cached ) ) {
			return '' === $cached ? null : $cached;
		}
		$text = '';
		$refs = '' !== $version ? array( 'v' . $version, 'main' ) : array( 'main' );
		foreach ( $refs as $ref ) {
			$response = wp_remote_get( 'https://raw.githubusercontent.com/' . self::REPO . '/' . rawurlencode( $ref ) . '/readme.txt', array( 'timeout' => 10 ) );
			if ( ! is_wp_error( $response ) && 200 === (int) wp_remote_retrieve_response_code( $response ) ) {
				$text = (string) wp_remote_retrieve_body( $response );
				break;
			}
		}
		set_site_transient( $key, $text, '' === $text ? HOUR_IN_SECONDS : 6 * HOUR_IN_SECONDS );
		return '' === $text ? null : $text;
	}

	/**
	 * Parses a WordPress readme.txt.
	 *
	 * @param string $text Readme contents.
	 * @return array{headers: array, short_description: string, sections: array, other: string, screenshots: array, override: bool}
	 */
	public static function parse( $text ) {
		$text  = str_replace( array( "\r\n", "\r" ), "\n", $text );
		$parts = preg_split( '/^==(?!=)\s*(.+?)\s*(?<!=)==\s*$/m', $text, -1, PREG_SPLIT_DELIM_CAPTURE );
		$head  = array_shift( $parts );

		$headers = array();
		$short   = '';
		foreach ( explode( "\n", $head ) as $line ) {
			if ( preg_match( '/^===.*===\s*$/', $line ) ) {
				continue;
			}
			if ( preg_match( '/^([A-Za-z ]+):\s*(.+)$/', $line, $m ) && '' === $short ) {
				$headers[ strtolower( trim( $m[1] ) ) ] = trim( $m[2] );
			} elseif ( '' !== trim( $line ) && '' === $short ) {
				$short = trim( $line );
			}
		}

		$map = array(
			'description'                => 'description',
			'installation'               => 'installation',
			'frequently asked questions' => 'faq',
			'faq'                        => 'faq',
			'screenshots'                => 'screenshots',
			'changelog'                  => 'changelog',
			'change log'                 => 'changelog',
			'upgrade notice'             => 'upgrade_notice',
		);

		$sections    = array();
		$other       = '';
		$screenshots = array();
		for ( $i = 0; $i + 1 < count( $parts ); $i += 2 ) {
			$title = trim( $parts[ $i ] );
			$body  = trim( $parts[ $i + 1 ] );
			$key   = isset( $map[ strtolower( $title ) ] ) ? $map[ strtolower( $title ) ] : '';
			if ( 'screenshots' === $key ) {
				foreach ( explode( "\n", $body ) as $line ) {
					if ( preg_match( '/^\s*\d+\.\s+(.+)$/', $line, $m ) ) {
						$screenshots[] = self::inline( $m[1] );
					}
				}
				continue;
			}
			if ( 'upgrade_notice' === $key ) {
				continue;
			}
			if ( '' === $key ) {
				$other .= '<h3>' . esc_html( $title ) . '</h3>' . self::markdown( $body );
				continue;
			}
			$sections[ $key ] = self::markdown( $body );
		}

		return array(
			'headers'           => $headers,
			'short_description' => $short,
			'sections'          => $sections,
			'other'             => $other,
			'screenshots'       => $screenshots,
			'override'          => true,
		);
	}

	/**
	 * Block-level readme markdown: = Headings =, ### headings, lists, code, paragraphs.
	 *
	 * @param string $text Section body.
	 * @return string HTML.
	 */
	private static function markdown( $text ) {
		$html  = '';
		$para  = array();
		$list  = '';
		$code  = null;
		$m2    = array();
		$flush = function () use ( &$html, &$para, &$list ) {
			if ( $para ) {
				$html .= '<p>' . implode( '<br>', array_map( array( __CLASS__, 'inline' ), $para ) ) . '</p>';
				$para  = array();
			}
			if ( $list ) {
				$html .= '</' . $list . '>';
				$list  = '';
			}
		};
		foreach ( explode( "\n", $text ) as $line ) {
			if ( null !== $code ) {
				if ( preg_match( '/^\s*```/', $line ) ) {
					$html .= '<pre><code>' . esc_html( implode( "\n", $code ) ) . '</code></pre>';
					$code  = null;
				} else {
					$code[] = $line;
				}
				continue;
			}
			if ( preg_match( '/^\s*```/', $line ) ) {
				$flush();
				$code = array();
			} elseif ( preg_match( '/^\s*=\s*(.+?)\s*=\s*$/', $line, $m ) || preg_match( '/^\s*#{2,4}\s+(.+)$/', $line, $m ) ) {
				$flush();
				$html .= '<h4>' . self::inline( $m[1] ) . '</h4>';
			} elseif ( preg_match( '/^\s*[*+-]\s+(.+)$/', $line, $m ) || preg_match( '/^\s*\d+\.\s+(.+)$/', $line, $m2 ) ) {
				$tag = isset( $m2 ) && $m2 ? 'ol' : 'ul';
				$item = isset( $m[1] ) ? $m[1] : $m2[1];
				if ( $para ) {
					$html .= '<p>' . implode( '<br>', array_map( array( __CLASS__, 'inline' ), $para ) ) . '</p>';
					$para  = array();
				}
				if ( $list !== $tag ) {
					if ( $list ) {
						$html .= '</' . $list . '>';
					}
					$html .= '<' . $tag . '>';
					$list  = $tag;
				}
				$html .= '<li>' . self::inline( $item ) . '</li>';
			} elseif ( '' === trim( $line ) ) {
				$flush();
			} else {
				if ( $list ) {
					$html .= '</' . $list . '>';
					$list  = '';
				}
				$para[] = trim( $line );
			}
			$m  = array();
			$m2 = array();
		}
		if ( null !== $code ) {
			$html .= '<pre><code>' . esc_html( implode( "\n", $code ) ) . '</code></pre>';
		}
		$flush();
		return $html;
	}

	/**
	 * Inline markdown: links, bold, italics and code; everything else escaped.
	 *
	 * @param string $text One line.
	 * @return string HTML.
	 */
	public static function inline( $text ) {
		$codes = array();
		$text  = preg_replace_callback(
			'/`([^`]+)`/',
			function ( $m ) use ( &$codes ) {
				$codes[] = '<code>' . esc_html( $m[1] ) . '</code>';
				return "\x01" . ( count( $codes ) - 1 ) . "\x02";
			},
			$text
		);
		$links = array();
		$text  = preg_replace_callback(
			'/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)|<(https?:\/\/[^>\s]+)>/',
			function ( $m ) use ( &$links ) {
				$url     = isset( $m[3] ) && '' !== $m[3] ? $m[3] : $m[2];
				$label   = isset( $m[3] ) && '' !== $m[3] ? $m[3] : $m[1];
				$links[] = array( $url, $label );
				return "\x03" . ( count( $links ) - 1 ) . "\x04";
			},
			$text
		);
		$text = esc_html( $text );
		$text = preg_replace( '/\*\*(.+?)\*\*/', '<strong>$1</strong>', $text );
		$text = preg_replace( '/(?<![\w*])\*(?!\s)(.+?)(?<!\s)\*(?![\w*])/', '<em>$1</em>', $text );
		$text = preg_replace( '/(?<![\w_])_(?!\s)(.+?)(?<!\s)_(?![\w_])/', '<em>$1</em>', $text );
		$text = preg_replace_callback(
			"/\x03(\d+)\x04/",
			function ( $m ) use ( $links ) {
				list( $url, $label ) = $links[ (int) $m[1] ];
				return '<a href="' . esc_url( $url ) . '" target="_blank">' . esc_html( $label ) . '</a>';
			},
			$text
		);
		return preg_replace_callback(
			"/\x01(\d+)\x02/",
			function ( $m ) use ( $codes ) {
				return $codes[ (int) $m[1] ];
			},
			$text
		);
	}
}
