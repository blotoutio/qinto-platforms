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
 * The cookie is host-only unless the store is on the first-party host's parent domain.
 */
final class Cookie {

	const NAME    = 'truid';
	const MAX_AGE = 34560000; // 400 days, the most browsers allow.

	/**
	 * The first-party host minus its first label, as `.example.com`, when the store host is that domain or under it;
	 * null for a host-only cookie. A first-party host two levels below the store's domain also gets null.
	 *
	 * @param string $store_host       Host the request came to.
	 * @param string $first_party_host The Qinto first-party host.
	 */
	public static function domain_for( string $store_host, string $first_party_host ): ?string {
		$store       = self::host_name( $store_host );
		$first_party = self::host_name( $first_party_host );
		$dot         = null === $first_party ? false : strpos( $first_party, '.' );
		if ( null === $store || false === $dot ) {
			return null;
		}
		$parent = substr( $first_party, $dot + 1 );
		// A bare top-level domain (`data.com` gives `com`) is never a cookie domain.
		if ( false === strpos( $parent, '.' ) ) {
			return null;
		}
		$under_parent = $store === $parent || substr( $store, -strlen( $parent ) - 1 ) === '.' . $parent;

		return $under_parent ? '.' . $parent : null;
	}

	/**
	 * A host in lower case without port or trailing dot, or null for localhost, IPs and empty hosts.
	 *
	 * @param string $host Host, maybe with a port.
	 */
	private static function host_name( string $host ): ?string {
		$host = strtolower( trim( $host ) );
		if ( '' === $host || '[' === $host[0] || self::is_ip( $host ) ) {
			return null;
		}
		$host = rtrim( (string) preg_replace( '/:\d+$/', '', $host ), '.' );
		if ( '' === $host || 'localhost' === $host || '.localhost' === substr( $host, -10 ) || self::is_ip( $host ) ) {
			return null;
		}

		return $host;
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
