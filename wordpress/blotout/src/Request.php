<?php
/**
 * Facts about the current request, read from its headers.
 *
 * @package Blotout
 */

declare( strict_types=1 );

namespace Blotout;

defined( 'ABSPATH' ) || exit;

/**
 * Small, read-only helpers, so the other classes never touch `$_SERVER` directly.
 */
final class Request {

	/**
	 * A request header, sanitized; '' when missing.
	 *
	 * @param string $name Header name as PHP stores it, e.g. `HTTP_HOST`.
	 */
	public static function header( string $name ): string {
		return isset( $_SERVER[ $name ] ) ? sanitize_text_field( wp_unslash( $_SERVER[ $name ] ) ) : '';
	}

	/** The host this request came to, e.g. `shop.example.com`. */
	public static function host(): string {
		$host = self::header( 'HTTP_HOST' );

		return '' !== $host ? $host : (string) wp_parse_url( home_url(), PHP_URL_HOST );
	}

	/** Whether a script sent this request with jQuery (`X-Requested-With: XMLHttpRequest`). */
	public static function is_from_script(): bool {
		return 'XMLHttpRequest' === self::header( 'HTTP_X_REQUESTED_WITH' );
	}

	/**
	 * Whether the shopper may never see this page: a script fetching HTML (e.g. Woo's classic cart update),
	 * or a link the browser prefetches or prerenders.
	 */
	public static function is_background(): bool {
		$destination = strtolower( self::header( 'HTTP_SEC_FETCH_DEST' ) );
		$is_prefetch = '' !== self::header( 'HTTP_SEC_PURPOSE' ) || '' !== self::header( 'HTTP_PURPOSE' );
		$is_not_page = '' !== $destination && 'document' !== $destination;

		return self::is_from_script() || $is_prefetch || $is_not_page;
	}
}
