<?php
/**
 * What the current page carries: its own events, and this visitor's queued events, identity and order.
 *
 * @package Blotout
 */

declare( strict_types=1 );

namespace Blotout\Storefront;

defined( 'ABSPATH' ) || exit;

use Blotout\Cart;
use Blotout\Identity;
use Blotout\OrderPayloads;
use Blotout\Payloads;
use Blotout\Plugin;
use Blotout\Queue;
use Blotout\Request;

/**
 * Page events are the same for every visitor, so the page stays cacheable.
 * Visitor data is printed only on a response marked no-cache.
 */
final class Page {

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
	 * Whether this response carries visitor data.
	 *
	 * @var bool
	 */
	private $carries_visitor_data = false;

	/**
	 * The order on a valid order-received page.
	 *
	 * @var array{orderId:string,properties:array<string,mixed>,identify:array<string,mixed>|null}|null
	 */
	private $order = null;

	/**
	 * Takes the queue and the cart diff.
	 *
	 * @param Queue     $queue Event queue.
	 * @param Cart|null $cart  Cart diff, null without WooCommerce.
	 */
	public function __construct( Queue $queue, ?Cart $cart ) {
		$this->queue = $queue;
		$this->cart  = $cart;
	}

	/** Hooks in before any output, after WooCommerce has loaded the cart. */
	public function register(): void {
		Plugin::on( 'template_redirect', array( $this, 'prepare' ), 100 );
	}

	/** Whether WooCommerce is active. */
	public function has_woocommerce(): bool {
		return null !== $this->cart;
	}

	/** Marks the response no-cache when it will carry this visitor's events, identity or order. */
	public function prepare(): void {
		if ( is_feed() || is_robots() || is_trackback() || Request::is_background() ) {
			return;
		}
		if ( $this->cart ) {
			$this->cart->pending();
			$this->order = $this->order_received();
		}
		$has_visitor_data = null !== $this->order || null !== $this->checkout_cart() || $this->queue->has( get_current_user_id() );
		if ( ! $has_visitor_data ) {
			return;
		}
		$this->carries_visitor_data = true;
		nocache_headers();
		if ( ! defined( 'DONOTCACHEPAGE' ) ) {
			define( 'DONOTCACHEPAGE', true ); // phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedConstantFound -- the page-cache convention.
		}
	}

	/**
	 * ViewContent, Search and InitiateCheckout for this page.
	 *
	 * @return array<int,array{name:string,properties:array<string,mixed>}>
	 */
	public function events(): array {
		$events = array();
		if ( is_search() ) {
			$events[] = self::event( 'Search', $this->search() );
		}
		$product = $this->cart && is_product() ? wc_get_product( get_queried_object_id() ) : null;
		if ( $product ) {
			$events[] = self::event( 'ViewContent', Payloads::product_view( $product ) );
		}
		$checkout_cart = $this->checkout_cart();
		if ( $checkout_cart ) {
			$properties = Payloads::cart( $checkout_cart ) + array( 'checkoutUrl' => wc_get_checkout_url() );
			$events[]   = self::event( 'InitiateCheckout', $properties );
		}

		return $events;
	}

	/**
	 * This visitor's queued events, identity and order; null on a page that may be cached.
	 *
	 * @return array{events:array<int,array<string,mixed>>,identify:array<string,mixed>|null,purchase:array<string,mixed>|null}|null
	 */
	public function visitor_data(): ?array {
		if ( ! $this->carries_visitor_data ) {
			return null;
		}
		if ( $this->cart ) {
			$this->cart->pending();
		}
		$queued = $this->queue->drain( get_current_user_id() );
		// Only when WooCommerce showed the order: not to another account, nor a guest who must first verify the email.
		$order = $this->order && did_action( 'woocommerce_thankyou' ) ? $this->order : null;

		return array(
			'events'   => $queued['events'],
			'identify' => Identity::merge( $queued['identify'], $order['identify'] ?? null ),
			'purchase' => $order ? array(
				'orderId'    => $order['orderId'],
				'properties' => $order['properties'],
			) : null,
		);
	}

	/**
	 * The cart on a checkout page that is not the order-received page, when it has items.
	 *
	 * @return \WC_Cart|null
	 */
	public function checkout_cart() {
		if ( ! $this->cart || ! is_checkout() || is_order_received_page() || ! isset( WC()->cart ) ) {
			return null;
		}

		return WC()->cart->is_empty() ? null : WC()->cart;
	}

	/**
	 * Search properties: with WooCommerce, also the products found.
	 *
	 * @return array<string,mixed>
	 */
	private function search(): array {
		global $wp_query;
		$query = get_search_query( false );
		if ( ! $this->cart ) {
			return array( 'search' => $query );
		}
		$posts = isset( $wp_query->posts ) ? (array) $wp_query->posts : array();

		return Payloads::search( $query, $posts );
	}

	/**
	 * One page event.
	 *
	 * @param string              $name       Qinto event name.
	 * @param array<string,mixed> $properties Properties.
	 * @return array{name:string,properties:array<string,mixed>}
	 */
	private static function event( string $name, array $properties ): array {
		return array(
			'name'       => $name,
			'properties' => $properties,
		);
	}

	/**
	 * The order on its order-received page, checked against its key; never a failed or cancelled one.
	 *
	 * @return array{orderId:string,properties:array<string,mixed>,identify:array<string,mixed>|null}|null
	 */
	private function order_received(): ?array {
		if ( ! is_order_received_page() ) {
			return null;
		}
		$order = wc_get_order( absint( get_query_var( 'order-received' ) ) );
		$key   = isset( $_GET['key'] ) ? sanitize_text_field( wp_unslash( $_GET['key'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification.Recommended -- the order key is the check.
		if ( ! $order || '' === $key || ! hash_equals( (string) $order->get_order_key(), $key ) ) {
			return null;
		}
		if ( $order->has_status( array( 'failed', 'cancelled' ) ) ) {
			return null;
		}

		return array(
			'orderId'    => (string) $order->get_id(),
			'properties' => OrderPayloads::purchase( $order ),
			'identify'   => OrderPayloads::identity( $order ),
		);
	}
}
