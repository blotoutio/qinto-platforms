<?php
/**
 * The plugin's options and their validation.
 *
 * @package Blotout
 */

declare( strict_types=1 );

namespace Blotout;

defined( 'ABSPATH' ) || exit;

/**
 * Domain, Tracking and consent switches and header script, all autoloaded.
 */
final class Options {

	const DOMAIN  = 'blotout_domain';
	const ENABLED = 'blotout_enabled';
	const HEADER  = 'blotout_header_script';
	const CONSENT = 'blotout_consent';

	/** Lower-case ASCII hostname with a dot and an alphabetic or punycode TLD, so never an IP. */
	const HOST_PATTERN = '/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]{1,59})$/';

	/** The first-party host, or '' when none is set. */
	public static function domain(): string {
		$value = get_option( self::DOMAIN, '' );

		return is_string( $value ) && self::is_host( $value ) ? $value : '';
	}

	/** Whether Tracking is on (on until switched off). */
	public static function enabled(): bool {
		return '0' !== (string) get_option( self::ENABLED, '1' );
	}

	/** Whether to wait for marketing consent through the WP Consent API (on until switched off). */
	public static function consent(): bool {
		return '0' !== (string) get_option( self::CONSENT, '1' );
	}

	/** The header script, or '' when none is set or it could break out of its tag. */
	public static function header_script(): string {
		$value = get_option( self::HEADER, '' );

		return is_string( $value ) && self::is_script( $value ) ? $value : '';
	}

	/**
	 * Whether text can sit inside a `<script>` without ending it.
	 *
	 * @param string $value Script.
	 */
	public static function is_script( string $value ): bool {
		return false === stripos( $value, '</script' ) && false === strpos( $value, '<!--' );
	}

	/** Whether the storefront should send anything. */
	public static function active(): bool {
		return '' !== self::domain() && self::enabled();
	}

	/**
	 * Whether a value is a plain hostname.
	 *
	 * @param mixed $value Candidate.
	 */
	public static function is_host( $value ): bool {
		return is_string( $value ) && 1 === preg_match( self::HOST_PATTERN, $value );
	}

	/**
	 * A bare host or an https origin as the Blotout Platform shows it, normalised to the host; null when it is anything else.
	 *
	 * @param mixed $value Typed value.
	 */
	public static function parse_domain( $value ): ?string {
		$value = trim( is_string( $value ) ? $value : '' );
		if ( '' === $value || strlen( $value ) > 261 ) {
			return null;
		}
		$parts = wp_parse_url( false !== strpos( $value, '://' ) ? $value : 'https://' . $value );
		if ( ! is_array( $parts ) || 'https' !== strtolower( $parts['scheme'] ?? '' ) || '' !== trim( $parts['path'] ?? '', '/' ) ) {
			return null;
		}
		foreach ( array( 'user', 'pass', 'port', 'query', 'fragment' ) as $part ) {
			if ( isset( $parts[ $part ] ) ) {
				return null;
			}
		}
		$host = self::ascii( $parts['host'] ?? '' );

		return self::is_host( $host ) ? $host : null;
	}

	/**
	 * Lower-case punycode form of a host, so `bücher.de` and `xn--bcher-kva.de` compare equal.
	 *
	 * @param string $host Host.
	 */
	public static function ascii( string $host ): string {
		$host = strtolower( $host );
		if ( preg_match( '/[^\x00-\x7f]/', $host ) && function_exists( 'idn_to_ascii' ) ) {
			$host = (string) idn_to_ascii( $host, 0, INTL_IDNA_VARIANT_UTS46 );
		}

		return $host;
	}

	/**
	 * Settings API callback for the domain: only `unfiltered_html` users may change it (it loads q.js), and an invalid value keeps the saved one.
	 *
	 * @param mixed $value Posted value.
	 */
	public static function sanitize_domain( $value ): string {
		if ( ! current_user_can( 'unfiltered_html' ) ) {
			return self::domain();
		}
		if ( '' === trim( is_string( $value ) ? $value : '' ) ) {
			return '';
		}
		$host = self::parse_domain( $value );
		if ( null !== $host ) {
			return $host;
		}
		add_settings_error( self::DOMAIN, 'blotout_domain', self::invalid_domain_message() );

		return self::domain();
	}

	/**
	 * Settings API callback for the Tracking and consent switches.
	 *
	 * @param mixed $value Posted value.
	 */
	public static function sanitize_switch( $value ): string {
		return '1' === (string) $value ? '1' : '0';
	}

	/**
	 * Settings API callback for the header script: only `unfiltered_html` users may change it, and never a `</script`.
	 *
	 * @param mixed $value Posted value.
	 */
	public static function sanitize_header( $value ): string {
		if ( ! current_user_can( 'unfiltered_html' ) ) {
			return self::header_script();
		}
		$value = trim( is_string( $value ) ? $value : '' );
		if ( ! self::is_script( $value ) ) {
			add_settings_error( self::HEADER, 'blotout_header_script', esc_html__( 'The header script must be JavaScript only, without <script> tags.', 'blotout' ) );

			return self::header_script();
		}

		return $value;
	}

	/** The message shown for a domain that is not a bare host. */
	public static function invalid_domain_message(): string {
		return __( 'Enter the domain exactly as the Blotout Platform shows it, e.g. data.yourstore.com (no path).', 'blotout' );
	}
}
