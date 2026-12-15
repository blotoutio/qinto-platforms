<?php
declare( strict_types=1 );

namespace Blotout\Tests;

use Blotout\Cart;
use Blotout\Queue;
use Brain\Monkey\Functions;

final class CartTest extends TestCase {

	/** @var Queue */
	private $queue;

	/** @var Cart */
	private $diff;

	/** @var \FakeProduct */
	private $shirt;

	protected function setUp(): void {
		parent::setUp();
		$this->queue = new Queue();
		$this->diff  = new Cart( $this->queue );
		$this->shirt = new \FakeProduct( 5, 9.99 );
	}

	/** @return array<int,array{0:string,1:int,2:float}> */
	private function events(): array {
		return array_map(
			static function ( $event ) {
				return array( $event['name'], $event['properties']['contents'][0]['quantity'], $event['properties']['value'] );
			},
			$this->queue->drain( 0 )['events']
		);
	}

	public function test_an_add_is_add_to_cart(): void {
		$this->diff->snapshot( $this->cart );
		$this->cart->set( $this->shirt, 2 );
		$this->diff->pending();

		$this->assertSame( array( array( 'AddToCart', 2, 19.98 ) ), $this->events() );
	}

	public function test_quantity_up_and_down_send_the_difference(): void {
		$this->cart->set( $this->shirt, 1 );
		$this->diff->snapshot( $this->cart );
		$this->cart->set( $this->shirt, 3 );
		$this->diff->pending();
		$this->cart->set( $this->shirt, 1 );
		$this->diff->pending();

		$this->assertSame( array( array( 'AddToCart', 2, 19.98 ), array( 'RemoveFromCart', 2, 19.98 ) ), $this->events() );
	}

	public function test_remove_then_restore(): void {
		$this->cart->set( $this->shirt, 2 );
		$this->diff->snapshot( $this->cart );
		$this->cart->set( $this->shirt, 0 );
		$this->diff->pending();
		$this->cart->set( $this->shirt, 2 );
		$this->diff->pending();

		$this->assertSame( array( array( 'RemoveFromCart', 2, 19.98 ), array( 'AddToCart', 2, 19.98 ) ), $this->events() );
	}

	public function test_variations_with_different_attributes_are_separate_lines(): void {
		$this->diff->snapshot( $this->cart );
		$this->cart->set( new \FakeProduct( 8, 10, 'Shirt', '', 5 ), 1, array( 'size' => 'S' ) );
		$this->cart->set( new \FakeProduct( 8, 10, 'Shirt', '', 5 ), 1, array( 'size' => 'L' ) );
		$this->diff->pending();

		$this->assertCount( 2, $this->events() );
	}

	/** @dataProvider skip_hooks */
	public function test_a_placed_order_or_sign_in_resnapshots_without_events( string $hook ): void {
		$this->assertContains( $hook, Cart::SKIP_HOOKS );
		$this->cart->set( $this->shirt, 2 );
		$this->diff->snapshot( $this->cart );
		$this->diff->skip();
		$this->cart->set( $this->shirt, 0 );
		$this->diff->pending();

		$this->assertSame( array(), $this->events() );
	}

	public function skip_hooks(): array {
		return array( array( 'woocommerce_checkout_order_processed' ), array( 'woocommerce_store_api_checkout_order_processed' ), array( 'wp_login' ), array( 'wp_logout' ) );
	}

	public function test_emptying_the_cart_is_a_removal_except_after_payment(): void {
		Functions\when( 'doing_action' )->justReturn( false );
		$this->cart->set( $this->shirt, 2 );
		$this->diff->snapshot( $this->cart );
		$this->diff->emptied();
		$this->cart->set( $this->shirt, 0 );
		$this->diff->pending();
		$this->assertSame( array( array( 'RemoveFromCart', 2, 19.98 ) ), $this->events() );

		// Woo's after-payment clear runs in template_redirect, on order-received or any later page after an off-site payment.
		Functions\when( 'doing_action' )->alias(
			static function ( $hook ) {
				return 'template_redirect' === $hook;
			}
		);
		$this->cart->set( $this->shirt, 2 );
		$this->diff->snapshot( $this->cart );
		$this->diff->emptied();
		$this->cart->set( $this->shirt, 0 );
		$this->diff->pending();
		$this->assertSame( array(), $this->events() );
	}

	public function test_nothing_happens_before_the_cart_loads(): void {
		$this->cart->set( $this->shirt, 1 );
		$this->diff->pending();

		$this->assertSame( array(), $this->events() );
	}

	public function test_shutdown_keeps_leftovers_for_a_shopper_with_a_session_capped(): void {
		$this->diff->snapshot( $this->cart );
		for ( $i = 1; $i <= 25; $i++ ) {
			$this->cart->set( new \FakeProduct( $i, 1 ), 1 );
			$this->diff->pending();
		}
		$this->diff->shutdown();

		$stored = $this->stored_queue();
		$this->assertCount( 20, $stored );
		$this->assertSame( '6', $stored[0]['properties']['contents'][0]['id'] );
	}

	public function test_shutdown_never_starts_a_session(): void {
		$this->session = new \FakeSession( false );
		$queue         = new Queue();
		$diff          = new Cart( $queue );
		$diff->snapshot( $this->cart );
		$this->cart->set( $this->shirt, 1 );
		$diff->shutdown();

		$this->assertSame( array(), $this->session->data );
		$this->assertSame( array(), $this->transients );
	}

	public function test_fragments_carry_events_only_on_a_jquery_wc_ajax_request(): void {
		$this->diff->snapshot( $this->cart );
		$this->cart->set( $this->shirt, 1 );

		$this->assertSame( array( 'a' => 'x' ), $this->diff->fragments( array( 'a' => 'x' ) ) );

		// admin-ajax (theme or side-cart add-to-cart): our JS ignores it, so the events stay queued for /sync.
		$_SERVER['HTTP_X_REQUESTED_WITH'] = 'XMLHttpRequest';
		$this->assertSame( array( 'a' => 'x' ), $this->diff->fragments( array( 'a' => 'x' ) ) );
		$this->diff->pending();
		$this->assertCount( 1, $this->queue->peek() );

		$_GET['wc-ajax'] = 'add_to_cart';
		$fragments                        = $this->diff->fragments( array( 'a' => 'x' ) );
		$data                             = json_decode( $fragments['blotout'], true );

		$this->assertSame( 'AddToCart', $data['events'][0]['name'] );
		$this->assertMatchesRegularExpression( '/^[0-9a-f]{8}$/', $data['events'][0]['id'] );
		$this->assertNull( $data['identify'] );
		$this->assertArrayNotHasKey( 'blotout', $this->diff->fragments( array() ) );
	}

	public function test_store_api_shows_events_without_clearing_them(): void {
		$registered = null;
		Functions\when( 'woocommerce_store_api_register_endpoint_data' )->alias(
			static function ( $args ) use ( &$registered ) {
				$registered = $args;
			}
		);
		$this->meta[7]['blotout_pending_identity'] = array( 'traits' => array( 'email' => 'a@b.co' ) );
		$this->diff->snapshot( $this->cart );
		$this->cart->set( $this->shirt, 1 );

		$this->diff->store_api();

		$this->assertSame( 'cart', $registered['endpoint'] );
		$this->assertSame( 'blotout', $registered['namespace'] );
		$first = $registered['data_callback']()['events'];
		$this->assertSame( 'AddToCart', $first[0]['name'] );
		$this->assertSame( $first, $registered['data_callback']()['events'] );
		$this->diff->shutdown();
		$this->assertSame( $first, $this->stored_queue() );
		$this->assertSame( $first, $this->queue->drain( 0 )['events'] );
		$this->assertArrayHasKey( 'blotout_pending_identity', $this->meta[7] );
	}

	public function test_store_api_registers_even_when_woo_blocks_loaded_first(): void {
		$namespaces = array();
		Functions\when( 'woocommerce_store_api_register_endpoint_data' )->alias(
			static function ( array $args ) use ( &$namespaces ) {
				$namespaces[] = $args['namespace'];
			}
		);
		do_action( 'woocommerce_blocks_loaded' );
		$this->diff->register();
		$this->assertSame( array( 'blotout' ), $namespaces );
	}
}
