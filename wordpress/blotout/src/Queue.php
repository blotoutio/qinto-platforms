<?php
/**
 * Events waiting for the browser, and identities waiting for a signed-in user's next page.
 *
 * @package Blotout
 */

declare( strict_types=1 );

namespace Blotout;

defined( 'ABSPATH' ) || exit;

/**
 * Events live in memory, and leftovers in a transient named after the shopper's WooCommerce session, when one
 * already exists. Never starts a session, and never writes WooCommerce's own session row: before Woo 11.4, saving
 * that row writes the whole cart, so a /sync finishing after an add to cart would put the old cart back.
 *
 * The browser gets them the first way that applies:
 * 1. printed on a page that is not cached (`Storefront\Page::visitor_data`);
 * 2. in WooCommerce's classic AJAX cart fragments (`Cart::fragments`);
 * 3. in the block cart's Store API response (`Cart::store_api`);
 * 4. otherwise from `POST /wp-json/blotout/v1/sync`, which the scripts call when the cart changed.
 */
final class Queue {

	const STORE_PREFIX = 'blotout_queue_';
	const STORE_TTL    = 172800; // 2 days.
	const IDENTITY_KEY = 'blotout_pending_identity';
	const MAX_EVENTS   = 20;

	/**
	 * Pending events, oldest first.
	 *
	 * @var array<int,array{id:string,name:string,properties:array<string,mixed>}>
	 */
	private $events = array();

	/**
	 * Whether the stored copy was read.
	 *
	 * @var bool
	 */
	private $loaded = false;

	/**
	 * Whether the stored copy is out of date.
	 *
	 * @var bool
	 */
	private $needs_saving = false;

	/**
	 * Adds an event; the oldest are dropped past the cap.
	 *
	 * @param string              $name       Qinto event name.
	 * @param array<string,mixed> $properties Properties.
	 */
	public function push( string $name, array $properties ): void {
		$this->load();
		$this->events[]     = array(
			'id'         => bin2hex( random_bytes( 4 ) ),
			'name'       => $name,
			'properties' => $properties,
		);
		$this->events       = array_slice( $this->events, -self::MAX_EVENTS );
		$this->needs_saving = true;
	}

	/**
	 * Whether anything waits for this visitor.
	 *
	 * @param int $user_id Signed-in user, or 0.
	 */
	public function has( int $user_id ): bool {
		$this->load();

		return array() !== $this->events || null !== $this->identity( $user_id, false );
	}

	/**
	 * Pending events, left queued for a reply that clears them.
	 *
	 * @return array<int,array<string,mixed>>
	 */
	public function peek(): array {
		$this->load();

		return $this->events;
	}

	/**
	 * Hands out and clears everything pending. Pass 0 to leave the identity for a reply that carries it.
	 *
	 * @param int $user_id Signed-in user, or 0.
	 * @return array{events:array<int,array<string,mixed>>,identify:array<string,mixed>|null}
	 */
	public function drain( int $user_id ): array {
		$this->load();
		$handed_out         = array(
			'events'   => $this->events,
			'identify' => $this->identity( $user_id, true ),
		);
		$this->needs_saving = $this->needs_saving || array() !== $this->events;
		$this->events       = array();

		return $handed_out;
	}

	/** Stores leftovers for this shopper, or clears them once handed out. */
	public function save(): void {
		$this->load();
		$key = self::store_key();
		if ( $this->needs_saving && null !== $key ) {
			if ( array() === $this->events ) {
				delete_transient( $key );
			} else {
				set_transient( $key, $this->events, self::STORE_TTL );
			}
		}
		$this->needs_saving = false;
	}

	/**
	 * Keeps an identity for the user's next page on this site (per site on multisite, where each may send to its own domain).
	 *
	 * @param int                 $user_id  User.
	 * @param array<string,mixed> $identity `{traits, alias}`.
	 */
	public static function remember_identity( int $user_id, array $identity ): void {
		update_user_option( $user_id, self::IDENTITY_KEY, $identity );
	}

	/**
	 * The user's pending identity, optionally removing it.
	 *
	 * @param int  $user_id User, or 0.
	 * @param bool $remove  Whether to delete it.
	 * @return array<string,mixed>|null
	 */
	private function identity( int $user_id, bool $remove ): ?array {
		$identity = $user_id ? get_user_option( self::IDENTITY_KEY, $user_id ) : null;
		if ( ! is_array( $identity ) || array() === $identity ) {
			return null;
		}
		if ( $remove ) {
			delete_user_option( $user_id, self::IDENTITY_KEY );
		}

		return $identity;
	}

	/** Reads the session copy once. */
	private function load(): void {
		if ( $this->loaded ) {
			return;
		}
		$key    = self::store_key();
		$stored = null !== $key ? get_transient( $key ) : false;
		if ( is_array( $stored ) ) {
			$this->events = array_merge( $stored, $this->events );
		}
		// Without a session yet, look again later in the request: WooCommerce may start one.
		$this->loaded = null !== $key || ! function_exists( 'WC' );
	}

	/** This shopper's transient name, only when they already have a WooCommerce session. */
	private static function store_key(): ?string {
		$woocommerce = function_exists( 'WC' ) ? WC() : null;
		$session     = $woocommerce && isset( $woocommerce->session ) && is_object( $woocommerce->session ) ? $woocommerce->session : null;
		if ( ! $session || ! $session->has_session() || ! method_exists( $session, 'get_customer_id' ) ) {
			return null;
		}
		$customer_id = (string) $session->get_customer_id();

		return '' === $customer_id ? null : self::STORE_PREFIX . md5( $customer_id );
	}
}
