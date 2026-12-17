<?php
/**
 * Loads the storefront scripts in `assets/js/` and prints the data each one reads.
 *
 * @package Blotout
 */

declare( strict_types=1 );

namespace Blotout\Storefront;

defined( 'ABSPATH' ) || exit;

use Blotout\Payloads;
use Blotout\Plugin;

/**
 * Every script is deferred, in the footer, and loaded only on the pages that need it.
 */
final class Scripts {

	const JSON_FLAGS = JSON_HEX_TAG | JSON_HEX_AMP | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE;

	/**
	 * What the current page carries.
	 *
	 * @var Page
	 */
	private $page;

	/**
	 * Takes the page.
	 *
	 * @param Page $page Current page.
	 */
	public function __construct( Page $page ) {
		$this->page = $page;
	}

	/** Hooks script loading after the WP Consent API's own, and the data late in the footer, once the page has queued its events. */
	public function register(): void {
		Plugin::on( 'wp_enqueue_scripts', array( $this, 'enqueue' ), PHP_INT_MAX );
		Plugin::on( 'wp_footer', array( $this, 'print_data' ), 1 );
	}

	/** Core, page and forms everywhere; cart with WooCommerce; checkout on a checkout with items. Core runs after the consent script when it waits for consent. */
	public function enqueue(): void {
		$waits = Snippet::waits_for_consent() && wp_script_is( 'wp-consent-api', 'registered' );
		self::enqueue_script( 'blotout-core', $waits ? array( 'wp-consent-api' ) : array() );
		self::enqueue_script( 'blotout-page', array( 'blotout-core' ) );
		self::enqueue_script( 'blotout-forms', array( 'blotout-core' ) );
		if ( $this->page->has_woocommerce() ) {
			self::enqueue_script( 'blotout-cart', array( 'blotout-core' ) );
		}
		if ( $this->page->checkout_cart() ) {
			self::enqueue_script( 'blotout-checkout', array( 'blotout-core' ) );
		}
	}

	/** Prints `blotoutSettings`, `blotoutPage` and, on checkout, `blotoutCheckout` before their scripts. */
	public function print_data(): void {
		if ( ! wp_script_is( 'blotout-core', 'enqueued' ) ) {
			return;
		}
		self::add_data( 'blotout-core', 'blotoutSettings', array( 'syncUrl' => rest_url( 'blotout/v1/sync' ) ) );
		self::add_data(
			'blotout-page',
			'blotoutPage',
			array(
				'events'  => $this->page->events(),
				'visitor' => $this->page->visitor_data(),
			)
		);
		$checkout_cart = $this->page->checkout_cart();
		if ( $checkout_cart && wp_script_is( 'blotout-checkout', 'enqueued' ) ) {
			self::add_data( 'blotout-checkout', 'blotoutCheckout', Payloads::cart( $checkout_cart ) );
		}
	}

	/**
	 * Enqueues `assets/js/<handle>.js`, deferred in the footer.
	 *
	 * @param string            $handle       Script handle, also its file name.
	 * @param array<int,string> $dependencies Handles that must run first.
	 */
	private static function enqueue_script( string $handle, array $dependencies ): void {
		wp_enqueue_script(
			$handle,
			plugins_url( 'assets/js/' . $handle . '.js', BLOTOUT_FILE ),
			$dependencies,
			BLOTOUT_VERSION,
			array(
				'in_footer' => true,
				'strategy'  => 'defer',
			)
		);
	}

	/**
	 * Prints `window.<name> = <data as JSON>` before a script.
	 *
	 * @param string              $handle Script handle.
	 * @param string              $name   Global variable name.
	 * @param array<string,mixed> $data   Data.
	 */
	private static function add_data( string $handle, string $name, array $data ): void {
		wp_add_inline_script( $handle, 'window.' . $name . '=' . wp_json_encode( $data, self::JSON_FLAGS ) . ';', 'before' );
	}
}
