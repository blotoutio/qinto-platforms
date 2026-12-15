<?php
/**
 * Cart events from one diff per request, and the two WooCommerce replies that carry them.
 *
 * @package Blotout
 */

declare( strict_types=1 );

namespace Blotout;

defined( 'ABSPATH' ) || exit;

/**
 * Snapshots the cart when WooCommerce loads it, diffs on delivery and at shutdown. Works for every theme, Classic or Blocks.
 */
final class Cart {

	const SKIP_HOOKS = array( 'woocommerce_checkout_order_processed', 'woocommerce_store_api_checkout_order_processed', 'wp_login', 'wp_logout' );

	/**
	 * Event queue.
	 *
	 * @var Queue
	 */
	private $queue;

	/**
	 * Cart lines at the last snapshot; null until the cart loads.
	 *
	 * @var array<string,array{quantity:int,product:\WC_Product}>|null
	 */
	private $snapshot = null;

	/**
	 * Whether this request's cart changes are not the shopper's: an order placed, a paid cart emptied,
	 * or a guest cart merged at sign-in.
	 *
	 * @var bool
	 */
	private $skip = false;

	/**
	 * Takes the queue.
	 *
	 * @param Queue $queue Event queue.
	 */
	public function __construct( Queue $queue ) {
		$this->queue = $queue;
	}

	/** Hooks into WooCommerce. */
	public function register(): void {
		Plugin::on( 'woocommerce_cart_loaded_from_session', array( $this, 'snapshot' ) );
		foreach ( self::SKIP_HOOKS as $hook ) {
			Plugin::on( $hook, array( $this, 'skip' ) );
		}
		Plugin::on( 'woocommerce_cart_emptied', array( $this, 'emptied' ) );
		Plugin::on( 'woocommerce_add_to_cart_fragments', array( $this, 'fragments' ) );
		// Fires inside `plugins_loaded`, so it may already be done when we register.
		if ( did_action( 'woocommerce_blocks_loaded' ) ) {
			$this->store_api();
		} else {
			Plugin::on( 'woocommerce_blocks_loaded', array( $this, 'store_api' ) );
		}
		Plugin::on( 'shutdown', array( $this, 'shutdown' ) );
	}

	/**
	 * Remembers the cart as loaded.
	 *
	 * @param \WC_Cart $cart Cart.
	 */
	public function snapshot( $cart ): void {
		$this->snapshot = self::lines( $cart );
	}

	/** Stops this request's changes from becoming events. */
	public function skip(): void {
		$this->skip = true;
	}

	/** Woo empties a paid cart in `template_redirect` (order-received page, or any page after an off-site payment): not a removal. */
	public function emptied(): void {
		if ( doing_action( 'template_redirect' ) ) {
			$this->skip = true;
		}
	}

	/** Queues what changed since the snapshot, then re-snapshots. */
	public function pending(): void {
		$cart = function_exists( 'WC' ) && isset( WC()->cart ) ? WC()->cart : null;
		if ( null === $this->snapshot || ! $cart ) {
			return;
		}
		$current_lines = self::lines( $cart );
		if ( ! $this->skip ) {
			$this->queue_changes( $this->snapshot, $current_lines );
		}
		$this->snapshot = $current_lines;
	}

	/**
	 * Diffs and hands out the queue.
	 *
	 * @param int $user_id Signed-in user, or 0 to leave the identity queued.
	 * @return array{events:array<int,array<string,mixed>>,identify:array<string,mixed>|null}
	 */
	public function deliver( int $user_id ): array {
		$this->pending();

		return $this->queue->drain( $user_id );
	}

	/** Last chance: diff and keep leftovers for this shopper. */
	public function shutdown(): void {
		$this->pending();
		$this->queue->save();
	}

	/**
	 * Adds the events to Woo's `wc-ajax` add/remove reply, the only one our JS reads; others leave them queued for /sync.
	 *
	 * @param mixed $fragments Fragments.
	 * @return mixed
	 */
	public function fragments( $fragments ) {
		$is_wc_ajax = ! empty( $_GET['wc-ajax'] ); // phpcs:ignore WordPress.Security.NonceVerification.Recommended -- only reads which endpoint this is.
		if ( ! Request::is_from_script() || ! $is_wc_ajax || ! is_array( $fragments ) ) {
			return $fragments;
		}
		$data = $this->deliver( get_current_user_id() );
		if ( array() !== $data['events'] || null !== $data['identify'] ) {
			$fragments['blotout'] = wp_json_encode( $data );
		}

		return $fragments;
	}

	/** Adds `extensions.blotout.events` to Store API cart replies (Blocks) without clearing: our JS may not read them. */
	public function store_api(): void {
		if ( ! function_exists( 'woocommerce_store_api_register_endpoint_data' ) ) {
			return;
		}
		woocommerce_store_api_register_endpoint_data(
			array(
				'endpoint'        => 'cart',
				'namespace'       => 'blotout',
				'data_callback'   => Plugin::safe(
					function (): array {
						$this->pending();

						return array( 'events' => $this->queue->peek() );
					}
				),
				'schema_callback' => static function (): array {
					return array(
						'events' => array(
							'type'     => 'array',
							'context'  => array( 'view', 'edit' ),
							'readonly' => true,
						),
					);
				},
				'schema_type'     => ARRAY_A,
			)
		);
	}

	/**
	 * Queues AddToCart for what grew and RemoveFromCart for what shrank or went.
	 *
	 * @param array<string,array{quantity:int,product:\WC_Product}> $previous_lines Lines before.
	 * @param array<string,array{quantity:int,product:\WC_Product}> $current_lines  Lines now.
	 */
	private function queue_changes( array $previous_lines, array $current_lines ): void {
		foreach ( $current_lines as $key => $line ) {
			$added = $line['quantity'] - ( $previous_lines[ $key ]['quantity'] ?? 0 );
			$this->queue_change( 'AddToCart', $line['product'], $added );
		}
		foreach ( $previous_lines as $key => $line ) {
			$removed = $line['quantity'] - ( $current_lines[ $key ]['quantity'] ?? 0 );
			$this->queue_change( 'RemoveFromCart', $line['product'], $removed );
		}
	}

	/**
	 * Queues one cart event when the quantity changed.
	 *
	 * @param string      $name     Event name.
	 * @param \WC_Product $product  Product.
	 * @param int         $quantity Quantity added or removed.
	 */
	private function queue_change( string $name, $product, int $quantity ): void {
		if ( $quantity > 0 ) {
			$this->queue->push( $name, Payloads::cart_change( $product, $quantity ) );
		}
	}

	/**
	 * Cart lines keyed by product, variation and chosen attributes (one line per distinct item).
	 *
	 * @param \WC_Cart $cart Cart.
	 * @return array<string,array{quantity:int,product:\WC_Product}>
	 */
	private static function lines( $cart ): array {
		$lines = array();
		foreach ( $cart->get_cart() as $item ) {
			if ( ! isset( $item['data'] ) || ! is_object( $item['data'] ) ) {
				continue;
			}
			$attributes    = md5( (string) wp_json_encode( $item['variation'] ?? array() ) );
			$key           = ( $item['product_id'] ?? 0 ) . ':' . ( $item['variation_id'] ?? 0 ) . ':' . $attributes;
			$lines[ $key ] = array(
				'quantity' => (int) ( $item['quantity'] ?? 0 ) + ( $lines[ $key ]['quantity'] ?? 0 ),
				'product'  => $item['data'],
			);
		}

		return $lines;
	}
}
