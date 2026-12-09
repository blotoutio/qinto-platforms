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
 * Events live in memory, and leftovers in the WooCommerce session when one already exists. Never starts a session.
 *
 * The browser gets them the first way that applies:
 * 1. printed on a page that is not cached (`Storefront\Page::visitor_data`);
 * 2. in WooCommerce's classic AJAX cart fragments (`Cart::fragments`);
 * 3. in the block cart's Store API response (`Cart::store_api`);
 * 4. otherwise from `POST /wp-json/blotout/v1/sync`, which the scripts call when the cart changed.
 */
final class Queue {

	const SESSION_KEY  = 'blotout_queue';
	const IDENTITY_KEY = 'blotout_pending_identity';
	const MAX_EVENTS   = 20;

	/**
	 * Pending events, oldest first.
	 *
	 * @var array<int,array{id:string,name:string,properties:array<string,mixed>}>
	 */
	private $events = array();

	/**
	 * Whether the copy in the WooCommerce session was read.
	 *
	 * @var bool
	 */
	private $loaded = false;

	/**
	 * Whether the copy in the WooCommerce session is out of date.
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

	/** Stores leftovers in the existing session (before WooCommerce saves it at shutdown 20). */
	public function save(): void {
		$this->load();
		$session = self::session();
		if ( $this->needs_saving && $session ) {
			$session->set( self::SESSION_KEY, array() === $this->events ? null : $this->events );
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
		$session = self::session();
		$stored  = $session ? $session->get( self::SESSION_KEY ) : null;
		if ( is_array( $stored ) ) {
			$this->events = array_merge( $stored, $this->events );
		}
		// Without a session yet, look again later in the request: WooCommerce may start one.
		$this->loaded = null !== $session || ! function_exists( 'WC' );
	}

	/** The WooCommerce session, only when the visitor already has one. */
	private static function session(): ?object {
		$woocommerce = function_exists( 'WC' ) ? WC() : null;
		if ( ! $woocommerce || ! isset( $woocommerce->session ) || ! is_object( $woocommerce->session ) ) {
			return null;
		}

		return $woocommerce->session->has_session() ? $woocommerce->session : null;
	}
}
