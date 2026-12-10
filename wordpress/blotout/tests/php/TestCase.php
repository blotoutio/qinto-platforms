<?php
/**
 * Brain Monkey base case with in-memory options and user meta, plus the WooCommerce helpers the plugin uses.
 *
 * @package Blotout
 */

declare( strict_types=1 );

namespace Blotout\Tests;

use Blotout\Queue;
use Brain\Monkey;
use Brain\Monkey\Functions;
use PHPUnit\Framework\TestCase as Base;

abstract class TestCase extends Base {

	/** @var array<string,mixed> */
	protected $options = array();

	/** @var array<int,array<string,mixed>> */
	protected $meta = array();

	/** @var array<int,array{0:string,1:string}> */
	protected $errors = array();

	/** @var \FakeCart */
	protected $cart;

	/** @var \FakeSession */
	protected $session;

	/** @var array<string,mixed> */
	protected $transients = array();

	protected function setUp(): void {
		parent::setUp();
		Monkey\setUp();
		$this->options = array();
		$this->meta    = array();
		$this->errors  = array();
		$this->cart    = new \FakeCart();
		$this->session = new \FakeSession();
		$this->transients = array();
		$_SERVER       = array();
		$_COOKIE       = array();
		$_GET          = array();
		\WC_Coupon::$types = array();

		Functions\when( 'get_option' )->alias(
			function ( $key, $fallback = false ) {
				return array_key_exists( $key, $this->options ) ? $this->options[ $key ] : $fallback;
			}
		);
		Functions\when( 'get_user_meta' )->alias(
			function ( $id, $key, $single = false ) {
				return $this->meta[ $id ][ $key ] ?? '';
			}
		);
		Functions\when( 'update_user_meta' )->alias(
			function ( $id, $key, $value ) {
				$this->meta[ $id ][ $key ] = $value;
				return true;
			}
		);
		// Per-site user options share the meta store here; the blog prefix is WordPress's business.
		Functions\when( 'get_user_option' )->alias(
			function ( $key, $id ) {
				return $this->meta[ $id ][ $key ] ?? false;
			}
		);
		Functions\when( 'update_user_option' )->alias(
			function ( $id, $key, $value ) {
				$this->meta[ $id ][ $key ] = $value;
				return true;
			}
		);
		Functions\when( 'delete_user_option' )->alias(
			function ( $id, $key ) {
				$had = isset( $this->meta[ $id ][ $key ] );
				unset( $this->meta[ $id ][ $key ] );
				return $had;
			}
		);
		Functions\when( 'get_transient' )->alias(
			function ( $key ) {
				return $this->transients[ $key ] ?? false;
			}
		);
		Functions\when( 'set_transient' )->alias(
			function ( $key, $value ) {
				$this->transients[ $key ] = $value;
				return true;
			}
		);
		Functions\when( 'delete_transient' )->alias(
			function ( $key ) {
				unset( $this->transients[ $key ] );
				return true;
			}
		);
		Functions\when( 'sanitize_text_field' )->returnArg();
		Functions\when( 'wp_unslash' )->returnArg();
		Functions\when( 'is_multisite' )->justReturn( false );
		Functions\when( 'plugin_basename' )->justReturn( 'blotout/blotout.php' );
		Functions\when( 'delete_user_meta' )->alias(
			function ( $id, $key ) {
				unset( $this->meta[ $id ][ $key ] );
				return true;
			}
		);
		Functions\when( 'add_settings_error' )->alias(
			function ( $setting, $code ) {
				$this->errors[] = array( $setting, $code );
			}
		);
		Functions\when( 'wp_parse_url' )->alias(
			static function ( $url, $component = -1 ) {
				return parse_url( $url, $component ); // phpcs:ignore
			}
		);
		Functions\when( 'wp_json_encode' )->alias(
			static function ( $value, $flags = 0 ) {
				return json_encode( $value, $flags ); // phpcs:ignore
			}
		);
		Functions\when( 'WC' )->alias(
			function () {
				return (object) array(
					'cart'    => $this->cart,
					'session' => $this->session,
				);
			}
		);
		Functions\when( '__' )->returnArg();
		Functions\when( 'esc_html__' )->returnArg();
		Functions\when( 'current_user_can' )->justReturn( true );
		Functions\when( 'is_admin' )->justReturn( false );
		Functions\when( 'wp_doing_ajax' )->justReturn( false );
		Functions\when( 'get_current_user_id' )->justReturn( 0 );
		Functions\when( 'home_url' )->justReturn( 'https://shop.example.com' );
		Functions\when( 'rest_url' )->alias(
			static function ( $path = '' ) {
				return 'https://shop.example.com/wp-json/' . $path;
			}
		);
		Functions\when( 'get_woocommerce_currency' )->justReturn( 'EUR' );
		Functions\when( 'wc_get_price_decimals' )->justReturn( 2 );
		Functions\when( 'wc_get_price_to_display' )->alias(
			static function ( $product ) {
				return $product->price;
			}
		);
		Functions\when( 'wc_get_checkout_url' )->justReturn( 'https://shop.example.com/checkout/' );
		Functions\when( 'taxonomy_exists' )->justReturn( false );
		Functions\when( 'wp_get_attachment_image_url' )->justReturn( false );
		Functions\when( 'wc_format_decimal' )->alias(
			static function ( $value, $dp ) {
				return number_format( (float) $value, (int) $dp, '.', '' );
			}
		);
	}

	protected function tearDown(): void {
		$this->addToAssertionCount( \Mockery::getContainer()->mockery_getExpectationCount() );
		Monkey\tearDown();
		parent::tearDown();
	}

	protected function configure( string $domain = 'data.example.com', string $enabled = '1' ): void {
		$this->options['blotout_domain']  = $domain;
		$this->options['blotout_enabled'] = $enabled;
	}

	/**
	 * Captures what a callable prints.
	 */
	protected function printed( callable $render ): string {
		ob_start();
		$render();
		return (string) ob_get_clean();
	}

	/** The queue stored for the fake shopper `guest-1`, or null. */
	protected function stored_queue() {
		return $this->transients[ Queue::STORE_PREFIX . md5( 'guest-1' ) ] ?? null;
	}

	/** Stores a queue for the fake shopper `guest-1`. */
	protected function store_queue( array $events ): void {
		$this->transients[ Queue::STORE_PREFIX . md5( 'guest-1' ) ] = $events;
	}
}
