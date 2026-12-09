<?php
declare( strict_types=1 );

namespace Blotout\Tests;

use Blotout\Cart;
use Blotout\Queue;
use Blotout\Rest\Sync;
use Brain\Monkey\Filters;
use Brain\Monkey\Functions;

final class SyncTest extends TestCase {

	/** @var array<int,array> */
	private $cookies = array();

	/** @var bool */
	private $loaded = false;

	protected function setUp(): void {
		parent::setUp();
		$this->configure( 'data.example.com' );
		$this->cookies = array();
		$this->loaded  = false;
		$_SERVER['HTTP_HOST'] = 'shop.example.com';
		Functions\when( 'wp_validate_auth_cookie' )->justReturn( false );
		Functions\when( 'wp_get_nocache_headers' )->justReturn( array( 'Cache-Control' => 'no-cache, must-revalidate, max-age=0, no-store, private' ) );
		Functions\when( 'is_ssl' )->justReturn( true );
		Functions\when( 'wp_set_current_user' )->justReturn( null );
		Functions\when( 'wp_parse_url' )->alias( 'parse_url' );
		Functions\when( 'wp_generate_uuid4' )->justReturn( '3f2b8c1e-9a4d-4e6f-8b2a-1c3d5e7f9a0b' );
		Functions\when( 'sanitize_text_field' )->returnArg();
		Functions\when( 'wp_unslash' )->returnArg();
		Functions\when( 'wc_load_cart' )->alias(
			function () {
				$this->loaded = true;
			}
		);
	}

	private function sync( ?Cart $cart = null, ?Queue $queue = null ): Sync {
		$queue = $queue ?? new Queue();

		return new Sync(
			$queue,
			$cart,
			function ( ...$args ) {
				$this->cookies[] = $args;
			}
		);
	}

	public function same_origin_cases(): array {
		return array(
			'fetch metadata same-origin'  => array( array( 'sec_fetch_site' => 'same-origin' ), true ),
			'fetch metadata cross-site'   => array( array( 'sec_fetch_site' => 'cross-site', 'origin' => 'https://shop.example.com' ), false ),
			'fetch metadata same-site'    => array( array( 'sec_fetch_site' => 'same-site' ), false ),
			'origin matches home'         => array( array( 'origin' => 'https://SHOP.example.com' ), true ),
			'origin elsewhere'            => array( array( 'origin' => 'https://evil.example' ), false ),
			'origin is the host visited'  => array( array( 'origin' => 'https://shop.example.com' ), true ),
			'origin other scheme'         => array( array( 'origin' => 'http://shop.example.com' ), false ),
			'origin other port'           => array( array( 'origin' => 'https://shop.example.com:8443' ), false ),
			'no headers'                  => array( array(), false ),
		);
	}

	/** @dataProvider same_origin_cases */
	public function test_answers_same_origin_only( array $headers, bool $allowed ): void {
		$response = $this->sync()->handle( new \WP_REST_Request( $headers ) );

		$this->assertSame( $allowed ? 200 : 403, $response->status );
		$this->assertCount( $allowed ? 1 : 0, $this->cookies );
	}

	public function test_sets_truid_when_missing_scoped_to_the_shared_domain(): void {
		$response = $this->sync()->handle( new \WP_REST_Request( array( 'sec_fetch_site' => 'same-origin' ) ) );

		$this->assertSame( array( 'events' => array(), 'identify' => null ), $response->data );
		$this->assertArrayHasKey( 'Cache-Control', $response->headers );
		$this->assertSame( 'truid', $this->cookies[0][0] );
		$this->assertSame( '3f2b8c1e-9a4d-4e6f-8b2a-1c3d5e7f9a0b', $this->cookies[0][1] );
		$this->assertSame( '.example.com', $this->cookies[0][2]['domain'] );
		$this->assertFalse( $this->cookies[0][2]['httponly'] );
	}

	public function test_resends_an_existing_truid_unchanged_and_readable(): void {
		$_COOKIE['truid'] = 'b2f1c0de-0000-4000-8000-000000000001';
		$this->sync()->handle( new \WP_REST_Request( array( 'sec_fetch_site' => 'same-origin' ) ) );

		$this->assertSame( 'b2f1c0de-0000-4000-8000-000000000001', $this->cookies[0][1] );
		$this->assertFalse( $this->cookies[0][2]['httponly'] );
		$this->assertSame( '.example.com', $this->cookies[0][2]['domain'] );
		$this->assertEqualsWithDelta( time() + 400 * 86400, $this->cookies[0][2]['expires'], 2 );
	}

	/**
	 * A WP Consent API plugin defines wp_has_consent for good, so this runs in its own process.
	 *
	 * @runInSeparateProcess
	 * @preserveGlobalState disabled
	 */
	public function test_no_truid_without_marketing_consent_unless_switched_off(): void {
		$allowed = false;
		Functions\when( 'wp_has_consent' )->alias(
			static function ( $category ) use ( &$allowed ) {
				return 'marketing' === $category && $allowed;
			}
		);
		$request = array( 'sec_fetch_site' => 'same-origin' );

		$this->assertSame( 200, $this->sync()->handle( new \WP_REST_Request( $request ) )->status );
		$this->assertCount( 0, $this->cookies );

		$allowed = true;
		$this->sync()->handle( new \WP_REST_Request( $request ) );
		$this->assertCount( 1, $this->cookies );

		$allowed                          = false;
		$this->options['blotout_consent'] = '0';
		$this->sync()->handle( new \WP_REST_Request( $request ) );
		$this->assertCount( 2, $this->cookies );
	}

	public function test_replaces_a_malformed_truid(): void {
		$_COOKIE['truid'] = 'bad value';
		$this->sync()->handle( new \WP_REST_Request( array( 'sec_fetch_site' => 'same-origin' ) ) );

		$this->assertSame( '3f2b8c1e-9a4d-4e6f-8b2a-1c3d5e7f9a0b', $this->cookies[0][1] );
	}

	public function test_host_only_when_the_store_and_first_party_domain_differ_and_filterable(): void {
		$this->configure( 'abc.dev.qinto.tech' );
		$this->sync()->handle( new \WP_REST_Request( array( 'sec_fetch_site' => 'same-origin' ) ) );
		$this->assertSame( '', $this->cookies[0][2]['domain'] );

		Filters\expectApplied( 'blotout_cookie_domain' )->once()->with( null, 'shop.example.com' )->andReturn( '.example.com' );
		$this->sync()->handle( new \WP_REST_Request( array( 'sec_fetch_site' => 'same-origin' ) ) );
		$this->assertSame( '.example.com', $this->cookies[1][2]['domain'] );
	}

	public function test_signed_in_user_gets_their_identity_and_session_events(): void {
		Functions\when( 'wp_validate_auth_cookie' )->justReturn( 42 );
		$users = array();
		Functions\when( 'wp_set_current_user' )->alias(
			static function ( $id ) use ( &$users ) {
				$users[] = $id;
			}
		);
		Queue::remember_identity( 42, array( 'traits' => array( 'email' => 'ana@example.com' ), 'alias' => array( 'ana@example.com', 'wp:42' ) ) );
		$this->session->set( Queue::SESSION_KEY, array( array( 'id' => 'aaaa1111', 'name' => 'AddToCart', 'properties' => array() ) ) );
		$queue = new Queue();

		$response = $this->sync( new Cart( $queue ), $queue )->handle( new \WP_REST_Request( array( 'sec_fetch_site' => 'same-origin' ) ) );

		$this->assertTrue( $this->loaded );
		$this->assertSame( 'AddToCart', $response->data['events'][0]['name'] );
		$this->assertSame( array( 'ana@example.com', 'wp:42' ), $response->data['identify']['alias'] );
		$this->assertSame( array( 42, 0 ), $users, 'signed in for the cart, then the request user is restored' );
	}

	public function test_a_guest_without_a_woo_session_never_loads_a_cart(): void {
		$queue = new Queue();
		$this->sync( new Cart( $queue ), $queue )->handle( new \WP_REST_Request( array( 'sec_fetch_site' => 'same-origin' ) ) );
		$this->assertFalse( $this->loaded );

		$_COOKIE['wp_woocommerce_session_abc'] = 'x';
		$this->sync( new Cart( $queue ), $queue )->handle( new \WP_REST_Request( array( 'sec_fetch_site' => 'same-origin' ) ) );
		unset( $_COOKIE['wp_woocommerce_session_abc'] );
		$this->assertTrue( $this->loaded );
	}

	public function test_origin_of_www_host_matches_when_home_is_apex(): void {
		$_SERVER['HTTP_HOST'] = 'www.example.com';
		$this->assertTrue( \Blotout\Rest\Sync::same_origin( new \WP_REST_Request( array( 'origin' => 'https://www.example.com' ) ) ) );
		$_SERVER['HTTP_HOST'] = 'shop.example.com';
	}

	public function test_an_error_still_answers_empty(): void {
		Functions\when( 'wp_validate_auth_cookie' )->alias(
			static function () {
				throw new \RuntimeException( 'boom' );
			}
		);

		$response = $this->sync()->handle( new \WP_REST_Request( array( 'sec_fetch_site' => 'same-origin' ) ) );

		$this->assertSame( 200, $response->status );
		$this->assertSame( array( 'events' => array(), 'identify' => null ), $response->data );
	}

	public function test_registers_a_public_post_route(): void {
		Functions\expect( 'register_rest_route' )->once()->with( 'blotout/v1', '/sync', \Mockery::on( static function ( $args ) {
			return 'POST' === $args['methods'] && '__return_true' === $args['permission_callback'];
		} ) );
		Functions\when( 'add_filter' )->justReturn( true );

		$this->sync()->register();
	}

	public function test_drops_core_cors_headers_on_its_own_route_only(): void {
		Functions\expect( 'remove_filter' )->once()->with( 'rest_pre_serve_request', 'rest_send_cors_headers' );

		$this->assertFalse( Sync::no_cors( false, null, new \WP_REST_Request( array(), '/blotout/v1/sync' ) ) );
		$this->assertTrue( Sync::no_cors( true, null, new \WP_REST_Request( array(), '/wc/store/v1/cart' ) ) );
	}
}
