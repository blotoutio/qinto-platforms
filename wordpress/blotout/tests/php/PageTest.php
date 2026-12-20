<?php
declare( strict_types=1 );

namespace Blotout\Tests;

use Blotout\Cart;
use Blotout\Queue;
use Blotout\Storefront\Page;
use Blotout\Storefront\Scripts;
use Brain\Monkey\Functions;

final class PageTest extends TestCase {

	/** @var array<string,bool> */
	private $is = array();

	/** @var array<string,string> Inline data printed before each script, by handle. */
	private $inline = array();

	/** @var int */
	private $nocache = 0;

	/** @var \FakeOrder */
	private $order;

	protected function setUp(): void {
		parent::setUp();
		$this->is      = array();
		$this->inline  = array();
		$this->nocache = 0;
		$this->order   = new \FakeOrder();
		foreach ( array( 'is_feed', 'is_robots', 'is_trackback', 'is_search', 'is_product', 'is_checkout', 'is_order_received_page' ) as $tag ) {
			Functions\when( $tag )->alias(
				function () use ( $tag ) {
					return $this->is[ $tag ] ?? false;
				}
			);
		}
		Functions\when( 'nocache_headers' )->alias(
			function () {
				++$this->nocache;
			}
		);
		Functions\when( 'wp_script_is' )->justReturn( true );
		Functions\when( 'wp_add_inline_script' )->alias(
			function ( $handle, $data, $position ) {
				if ( 'before' === $position ) {
					$this->inline[ $handle ] = $data;
				}
			}
		);
		Functions\when( 'get_queried_object_id' )->justReturn( 5 );
		Functions\when( 'wc_get_product' )->justReturn( new \FakeProduct( 5, 20 ) );
		Functions\when( 'get_search_query' )->justReturn( 'mug' );
		Functions\when( 'get_query_var' )->justReturn( '123' );
		Functions\when( 'absint' )->alias( 'intval' );
		Functions\when( 'sanitize_text_field' )->returnArg();
		Functions\when( 'wp_unslash' )->returnArg();
		Functions\when( 'wc_get_order' )->alias(
			function ( $id ) {
				return 123 === $id ? $this->order : false;
			}
		);
	}

	private function page( bool $woo = true, ?Queue $queue = null ): Page {
		$queue = $queue ?? new Queue();

		return new Page( $queue, $woo ? new Cart( $queue ) : null );
	}

	/** @return mixed The data a script reads from `window.<name>`, null when not printed. */
	private function data( string $handle, string $name ) {
		if ( ! isset( $this->inline[ $handle ] ) ) {
			return null;
		}
		$prefix = 'window.' . $name . '=';
		$this->assertStringStartsWith( $prefix, $this->inline[ $handle ] );

		return json_decode( substr( $this->inline[ $handle ], strlen( $prefix ), -1 ), true );
	}

	/** @return array<string,mixed> `blotoutPage`, plus `checkout` from `blotoutCheckout`. */
	private function config( Page $page ): array {
		( new Scripts( $page ) )->print_data();
		$this->assertSame( array( 'syncUrl' => 'https://shop.example.com/wp-json/blotout/v1/sync' ), $this->data( 'blotout-core', 'blotoutSettings' ) );

		return $this->data( 'blotout-page', 'blotoutPage' ) + array( 'checkout' => $this->data( 'blotout-checkout', 'blotoutCheckout' ) );
	}

	public function test_a_plain_page_is_cacheable_and_has_no_visitor_data(): void {
		$page = $this->page();
		$page->prepare();

		$this->assertSame( 0, $this->nocache );
		$this->assertSame(
			array( 'events' => array(), 'visitor' => null, 'checkout' => null ),
			$this->config( $page )
		);
	}

	public function test_pending_events_make_the_page_private_and_nocache(): void {
		$queue = new Queue();
		$queue->push( 'AddToCart', array( 'value' => 1 ) );
		$page = $this->page( true, $queue );
		$page->prepare();
		$config = $this->config( $page );

		$this->assertSame( 1, $this->nocache );
		$this->assertTrue( defined( 'DONOTCACHEPAGE' ) );
		$this->assertSame( 'AddToCart', $config['visitor']['events'][0]['name'] );
		$this->assertNull( $config['visitor']['purchase'] );
		$this->assertFalse( $queue->has( 0 ) );
	}

	public function test_nothing_private_on_feeds(): void {
		$queue = new Queue();
		$queue->push( 'AddToCart', array() );
		$this->is['is_feed'] = true;
		$this->page( true, $queue )->prepare();

		$this->assertSame( 0, $this->nocache );
		$this->assertTrue( $queue->has( 0 ) );
	}

	public function test_nothing_private_when_a_script_fetches_the_page(): void {
		$queue = new Queue();
		$queue->push( 'AddToCart', array() );
		Functions\when( 'sanitize_key' )->alias( 'strtolower' );
		$_SERVER['HTTP_X_REQUESTED_WITH'] = 'XMLHttpRequest';
		$this->page( true, $queue )->prepare();
		unset( $_SERVER['HTTP_X_REQUESTED_WITH'] );
		$_SERVER['HTTP_SEC_FETCH_DEST'] = 'empty';
		$this->page( true, $queue )->prepare();
		$this->assertSame( 0, $this->nocache );
		$this->assertTrue( $queue->has( 0 ) );

		// Speculative loading (WP 6.8 prefetches on hover): the shopper may never open the page.
		$_SERVER['HTTP_SEC_FETCH_DEST'] = 'document';
		$_SERVER['HTTP_SEC_PURPOSE']    = 'prefetch';
		$this->page( true, $queue )->prepare();
		unset( $_SERVER['HTTP_SEC_PURPOSE'] );
		$_SERVER['HTTP_PURPOSE'] = 'prefetch';
		$this->page( true, $queue )->prepare();
		unset( $_SERVER['HTTP_PURPOSE'] );
		$this->assertSame( 0, $this->nocache );

		$this->page( true, $queue )->prepare();
		unset( $_SERVER['HTTP_SEC_FETCH_DEST'] );
		$this->assertSame( 1, $this->nocache );
	}

	public function test_signed_in_identity_is_printed_privately_without_woocommerce(): void {
		Functions\when( 'get_current_user_id' )->justReturn( 42 );
		Queue::remember_identity( 42, array( 'traits' => array( 'email' => 'ana@example.com' ), 'alias' => array( 'ana@example.com', 'wp:42' ) ) );
		$page = $this->page( false );
		$page->prepare();
		$config = $this->config( $page );

		$this->assertArrayNotHasKey( 'woo', $config );
		$this->assertSame( array( 'ana@example.com', 'wp:42' ), $config['visitor']['identify']['alias'] );
	}

	public function test_product_page_sends_view_content(): void {
		$this->is['is_product'] = true;

		$config = $this->config( $this->page() );

		$this->assertSame( 'ViewContent', $config['events'][0]['name'] );
		$this->assertSame( 20, $config['events'][0]['properties']['value'] );
	}

	public function test_search_page_without_woocommerce_sends_only_the_terms(): void {
		$this->is['is_search'] = true;

		$this->assertSame( array( array( 'name' => 'Search', 'properties' => array( 'search' => 'mug' ) ) ), $this->config( $this->page( false ) )['events'] );
	}

	public function test_checkout_with_items_sends_initiate_checkout_and_the_checkout_config(): void {
		$this->is['is_checkout'] = true;
		$this->cart->set( new \FakeProduct( 5, 10 ), 2 );
		$this->cart->total = 20;

		$config = $this->config( $this->page() );

		$this->assertSame( 'InitiateCheckout', $config['events'][0]['name'] );
		$this->assertSame( 'https://shop.example.com/checkout/', $config['events'][0]['properties']['checkoutUrl'] );
		$this->assertSame( array( 'currency' => 'EUR', 'value' => 20, 'contents' => $config['events'][0]['properties']['contents'] ), $config['checkout'] );
	}

	public function test_checkout_with_items_is_never_cached(): void {
		$this->is['is_checkout'] = true;
		$this->cart->set( new \FakeProduct( 5, 10 ), 2 );

		$this->page()->prepare();

		$this->assertSame( 1, $this->nocache );
	}

	public function test_empty_checkout_sends_nothing(): void {
		$this->is['is_checkout'] = true;

		$config = $this->config( $this->page() );

		$this->assertSame( array(), $config['events'] );
		$this->assertNull( $config['checkout'] );
	}

	public function test_order_received_with_its_key_sends_purchase_and_identity(): void {
		Functions\when( 'did_action' )->justReturn( 1 );
		$this->is['is_checkout']            = true;
		$this->is['is_order_received_page'] = true;
		$_GET['key']                        = 'wc_order_abc';
		$page                               = $this->page();
		$page->prepare();
		$config = $this->config( $page );

		$this->assertSame( 1, $this->nocache );
		$this->assertSame( '123', $config['visitor']['purchase']['orderId'] );
		$this->assertSame( 'JPY', $config['visitor']['purchase']['properties']['currency'] );
		$this->assertSame( array( 'ana@example.com' ), $config['visitor']['identify']['alias'] );
		$this->assertSame( array(), $config['events'] );
	}

	public function test_order_woo_did_not_show_sends_neither_purchase_nor_buyer(): void {
		// Another account, or a guest past Woo's grace period: Woo shows a login or verify-email form instead.
		Functions\when( 'did_action' )->justReturn( 0 );
		$this->is['is_order_received_page'] = true;
		$_GET['key']                        = 'wc_order_abc';
		$page                               = $this->page();
		$page->prepare();
		$config = $this->config( $page );

		$this->assertNull( $config['visitor']['purchase'] );
		$this->assertNull( $config['visitor']['identify'] );
	}

	public function order_refusals(): array {
		return array(
			'wrong key' => array( 'wc_order_xyz', 'processing' ),
			'no key'    => array( '', 'processing' ),
			'failed'    => array( 'wc_order_abc', 'failed' ),
			'cancelled' => array( 'wc_order_abc', 'cancelled' ),
		);
	}

	/** @dataProvider order_refusals */
	public function test_order_received_needs_the_key_and_a_live_order( string $key, string $status ): void {
		$this->is['is_order_received_page'] = true;
		$_GET['key']                        = $key;
		$this->order->status                = $status;
		$page                               = $this->page();
		$page->prepare();

		$this->assertSame( 0, $this->nocache );
		$this->assertNull( $this->config( $page )['visitor'] );
	}

	/** @return array<string,array<int,string>> Enqueued handles with their dependencies. */
	private function enqueued( Page $page ): array {
		$scripts = array();
		Functions\when( 'plugins_url' )->returnArg();
		Functions\when( 'wp_enqueue_script' )->alias(
			function ( $handle, $src, $deps, $ver, $args ) use ( &$scripts ) {
				$this->assertSame( 'assets/js/' . $handle . '.js', $src );
				$this->assertSame( '1.0.0', $ver );
				$this->assertSame( array( 'in_footer' => true, 'strategy' => 'defer' ), $args );
				$scripts[ $handle ] = $deps;
			}
		);
		( new Scripts( $page ) )->enqueue();

		return $scripts;
	}

	public function test_without_woocommerce_enqueues_core_page_and_forms(): void {
		$this->assertSame(
			array( 'blotout-core' => array(), 'blotout-page' => array( 'blotout-core' ), 'blotout-forms' => array( 'blotout-core' ) ),
			$this->enqueued( $this->page( false ) )
		);
	}

	public function test_woocommerce_adds_the_cart_script_and_checkout_only_on_a_checkout_with_items(): void {
		$this->assertSame( array( 'blotout-core', 'blotout-page', 'blotout-forms', 'blotout-cart' ), array_keys( $this->enqueued( $this->page() ) ) );

		$this->is['is_checkout'] = true;
		$this->cart->set( new \FakeProduct( 5, 10 ), 2 );
		$this->assertSame( array( 'blotout-core' ), $this->enqueued( $this->page() )['blotout-checkout'] );
	}

	/**
	 * A WP Consent API plugin defines wp_has_consent for good, so this runs in its own process.
	 *
	 * @runInSeparateProcess
	 * @preserveGlobalState disabled
	 */
	public function test_core_loads_after_the_consent_script_only_when_it_waits_for_consent(): void {
		Functions\when( 'wp_has_consent' )->justReturn( false );
		$registered = true;
		Functions\when( 'wp_script_is' )->alias(
			function ( $handle, $status ) use ( &$registered ) {
				return 'wp-consent-api' === $handle && 'registered' === $status && $registered;
			}
		);
		$this->assertSame( array( 'wp-consent-api' ), $this->enqueued( $this->page( false ) )['blotout-core'] );

		$registered = false;
		$this->assertSame( array(), $this->enqueued( $this->page( false ) )['blotout-core'] );

		$registered                       = true;
		$this->options['blotout_consent'] = '0';
		$this->assertSame( array(), $this->enqueued( $this->page( false ) )['blotout-core'] );
	}

	public function test_printed_data_escapes_html_in_json(): void {
		$this->is['is_search'] = true;
		Functions\when( 'get_search_query' )->justReturn( '</script><b>' );
		( new Scripts( $this->page( false ) ) )->print_data();

		$this->assertStringNotContainsString( '</script>', $this->inline['blotout-page'] );
		$this->assertStringContainsString( 'u003C/script', $this->inline['blotout-page'] );
	}
}
