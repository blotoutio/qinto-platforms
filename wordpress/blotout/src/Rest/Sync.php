<?php
/**
 * `POST /wp-json/blotout/v1/sync`: sets `truid` and hands out this visitor's queue.
 *
 * @package Blotout
 */

declare( strict_types=1 );

namespace Blotout\Rest;

defined( 'ABSPATH' ) || exit;

use Blotout\Cookie;
use Blotout\Options;
use Blotout\Plugin;
use Blotout\Queue;
use Blotout\Cart;
use Blotout\Request;

/**
 * Same-origin only, no CORS, never cached. Reads and writes only the caller's own session and cookie.
 */
final class Sync {

	/**
	 * Event queue.
	 *
	 * @var Queue
	 */
	private $queue;

	/**
	 * Cart diff, when WooCommerce is active.
	 *
	 * @var Cart|null
	 */
	private $cart;

	/**
	 * Sets a cookie; `setcookie` outside tests.
	 *
	 * @var callable
	 */
	private $set_cookie;

	/**
	 * Takes the queue, the cart diff and the cookie setter.
	 *
	 * @param Queue         $queue      Event queue.
	 * @param Cart|null     $cart       Cart diff.
	 * @param callable|null $set_cookie Cookie setter.
	 */
	public function __construct( Queue $queue, ?Cart $cart, ?callable $set_cookie = null ) {
		$this->queue      = $queue;
		$this->cart       = $cart;
		$this->set_cookie = $set_cookie ?? 'setcookie';
	}

	/** Registers the route. */
	public function register(): void {
		register_rest_route(
			'blotout/v1',
			'/sync',
			array(
				'methods'             => 'POST',
				'callback'            => array( $this, 'handle' ),
				'permission_callback' => '__return_true',
			)
		);
		add_filter( 'rest_pre_serve_request', array( self::class, 'no_cors' ), 0, 4 );
	}

	/**
	 * Drops core's CORS headers for this route only, so no other origin may read the reply.
	 *
	 * @param bool             $served  Whether the request was served.
	 * @param mixed            $result  Result.
	 * @param \WP_REST_Request $request Request.
	 */
	public static function no_cors( $served, $result = null, $request = null ) {
		if ( $request instanceof \WP_REST_Request && '/blotout/v1/sync' === $request->get_route() ) {
			remove_filter( 'rest_pre_serve_request', 'rest_send_cors_headers' );
		}

		return $served;
	}

	/**
	 * Answers `{events, identify}`.
	 *
	 * @param \WP_REST_Request $request Request.
	 */
	public function handle( $request ): \WP_REST_Response {
		if ( ! self::same_origin( $request ) ) {
			return new \WP_REST_Response( array( 'error' => 'forbidden' ), 403 );
		}
		$data     = array(
			'events'   => array(),
			'identify' => null,
		);
		$previous = get_current_user_id();
		try {
			$user_id = (int) wp_validate_auth_cookie( '', 'logged_in' );
			// Needed to load a signed-in shopper's cart; the same-origin check above stands in for the REST nonce.
			if ( $user_id ) {
				wp_set_current_user( $user_id );
			}
			// A visitor with no Woo session and not signed in has no cart: skip loading one.
			if ( $this->cart && function_exists( 'wc_load_cart' ) && ( $user_id || self::has_woo_session() ) ) {
				wc_load_cart();
			}
			$this->set_visitor_cookie();
			$data = $this->cart ? $this->cart->deliver( $user_id ) : $this->queue->drain( $user_id );
		} catch ( \Throwable $error ) {
			Plugin::log( $error );
		} finally {
			wp_set_current_user( $previous );
		}
		$response = new \WP_REST_Response( $data, 200 );
		$response->set_headers( wp_get_nocache_headers() );

		return $response;
	}

	/**
	 * Whether the call came from a page on this site.
	 *
	 * @param \WP_REST_Request $request Request.
	 */
	public static function same_origin( $request ): bool {
		$site = (string) $request->get_header( 'sec_fetch_site' );
		if ( '' !== $site ) {
			return 'same-origin' === $site;
		}
		$origin = self::origin( (string) $request->get_header( 'origin' ) );
		if ( '' === $origin ) {
			return false;
		}
		$this_site = array(
			self::origin( home_url() ),
			self::origin( ( is_ssl() ? 'https://' : 'http://' ) . Request::header( 'HTTP_HOST' ) ),
		);

		return in_array( $origin, $this_site, true );
	}

	/**
	 * `scheme://host[:port]` of a URL, lower-cased; '' when it has no host.
	 *
	 * @param string $url URL.
	 */
	private static function origin( string $url ): string {
		$parts = wp_parse_url( $url );
		if ( ! is_array( $parts ) || empty( $parts['host'] ) ) {
			return '';
		}

		$port = isset( $parts['port'] ) ? ':' . $parts['port'] : '';

		return strtolower( ( $parts['scheme'] ?? '' ) . '://' . $parts['host'] . $port );
	}

	/** Whether the request carries a WooCommerce session cookie. */
	private static function has_woo_session(): bool {
		foreach ( array_keys( $_COOKIE ) as $name ) {
			if ( 0 === strpos( (string) $name, 'wp_woocommerce_session_' ) ) {
				return true;
			}
		}

		return false;
	}

	/**
	 * Sets the `truid` visitor cookie. An existing id is re-sent unchanged, so an old HttpOnly copy
	 * becomes readable and its expiry is refreshed. Nothing before marketing consent, when the store waits for it.
	 */
	private function set_visitor_cookie(): void {
		if ( Options::consent() && function_exists( 'wp_has_consent' ) && ! wp_has_consent( 'marketing' ) ) {
			return;
		}
		$current_id = isset( $_COOKIE[ Cookie::NAME ] ) ? sanitize_text_field( wp_unslash( $_COOKIE[ Cookie::NAME ] ) ) : '';
		$visitor_id = Cookie::is_valid( $current_id ) ? $current_id : wp_generate_uuid4();
		$host       = Request::host();
		$domain     = apply_filters( 'blotout_cookie_domain', Cookie::domain_for( $host, Options::domain() ), $host );
		$options    = Cookie::options( is_string( $domain ) ? $domain : '', is_ssl() );
		call_user_func( $this->set_cookie, Cookie::NAME, $visitor_id, $options );
	}
}
