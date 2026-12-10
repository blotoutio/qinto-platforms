<?php
/**
 * The `truid` visitor cookie: its domain rules and flags. Pure, no request state.
 *
 * @package Blotout
 */

declare( strict_types=1 );

namespace Blotout;

defined( 'ABSPATH' ) || exit;

/**
 * The cookie is host-only unless the store and the first-party host share a parent domain.
 */
final class Cookie {

	const NAME    = 'truid';
	const MAX_AGE = 34560000; // 400 days, the most browsers allow.

	/** Second-level labels that are public suffixes under a two-letter country TLD (`co.uk`, `com.au`). */
	const SECOND_LEVEL_SUFFIXES = array(
		'ac',
		'co',
		'com',
		'edu',
		'firm',
		'gen',
		'go',
		'gov',
		'govt',
		'ind',
		'ltd',
		'me',
		'mil',
		'ne',
		'net',
		'nom',
		'or',
		'org',
		'plc',
		'sch',
		'web',
	);

	/**
	 * The parent domain the store host and the first-party host share, as `.example.com`; null for a host-only cookie.
	 * Shared labels, not a suffix list, so `jane.id.au` and `data.jane.id.au` share `.jane.id.au`.
	 *
	 * @param string $store_host       Host the request came to.
	 * @param string $first_party_host The Qinto first-party host.
	 */
	public static function domain_for( string $store_host, string $first_party_host ): ?string {
		$store_labels       = self::labels( $store_host );
		$first_party_labels = self::labels( $first_party_host );
		$shared_labels      = array();
		// Walk both hosts from the right while their last labels match.
		while ( $store_labels && $first_party_labels && end( $store_labels ) === end( $first_party_labels ) ) {
			array_unshift( $shared_labels, array_pop( $store_labels ) );
			array_pop( $first_party_labels );
		}
		// Sharing only a public suffix (`.com`, `.co.uk`) is not sharing a domain.
		if ( count( $shared_labels ) <= self::suffix_length( $shared_labels ) ) {
			return null;
		}

		return '.' . implode( '.', $shared_labels );
	}

	/**
	 * A host's labels, or null for localhost, IPs and empty hosts.
	 *
	 * @param string $host Host, maybe with a port.
	 * @return array<int,string>|null
	 */
	private static function labels( string $host ): ?array {
		$host = strtolower( trim( $host ) );
		if ( '' === $host || '[' === $host[0] || self::is_ip( $host ) ) {
			return null;
		}
		$without_port = (string) preg_replace( '/:\d+$/', '', $host );
		$host         = Options::ascii( rtrim( $without_port, '.' ) );
		if ( 'localhost' === $host || '.localhost' === substr( $host, -10 ) || self::is_ip( $host ) ) {
			return null;
		}
		$labels = explode( '.', $host );

		return in_array( '', $labels, true ) ? null : $labels;
	}

	/**
	 * How many trailing labels are a public suffix: 2 for `co.uk` style, else 1. Only a guard against a shared bare suffix.
	 *
	 * @param array<int,string> $labels Labels.
	 */
	private static function suffix_length( array $labels ): int {
		$count = count( $labels );
		if ( $count < 2 ) {
			return 1;
		}
		$is_country_code      = 2 === strlen( $labels[ $count - 1 ] );
		$is_second_level_word = in_array( $labels[ $count - 2 ], self::SECOND_LEVEL_SUFFIXES, true );

		return $is_country_code && $is_second_level_word ? 2 : 1;
	}

	/**
	 * Whether a host is an IP address.
	 *
	 * @param string $host Host.
	 */
	private static function is_ip( string $host ): bool {
		return false !== filter_var( $host, FILTER_VALIDATE_IP );
	}

	/**
	 * Whether an existing cookie value is kept (any id another Blotout integration may have written).
	 *
	 * @param mixed $value Cookie value.
	 */
	public static function is_valid( $value ): bool {
		return is_string( $value ) && 1 === preg_match( '/^[A-Za-z0-9-]{16,64}\z/', $value );
	}

	/**
	 * `setcookie()` options: 400 days, readable by JS, Lax.
	 *
	 * @param string $domain `.example.com`, or '' for host-only.
	 * @param bool   $secure Whether the request is https.
	 * @return array<string,mixed>
	 */
	public static function options( string $domain, bool $secure ): array {
		return array(
			'expires'  => time() + self::MAX_AGE,
			'path'     => '/',
			'domain'   => $domain,
			'secure'   => $secure,
			'httponly' => false,
			'samesite' => 'Lax',
		);
	}
}
