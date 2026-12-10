<?php
/**
 * Wires the plugin into WordPress.
 *
 * @package Blotout
 */

declare( strict_types=1 );

namespace Blotout;

defined( 'ABSPATH' ) || exit;

use Blotout\Admin\SettingsPage;
use Blotout\Rest\Sync;
use Blotout\Storefront\Page;
use Blotout\Storefront\Scripts;
use Blotout\Storefront\Snippet;

/**
 * Registers only what the request needs; nothing on the storefront until a domain is set and Tracking is on.
 */
final class Plugin {

	/** Hooks the plugin in once every plugin is loaded, so WooCommerce can be detected. */
	public static function boot(): void {
		add_action( 'plugins_loaded', self::safe( array( self::class, 'init' ) ) );
	}

	/** Builds the modules this request needs. */
	public static function init(): void {
		Compat::register();
		if ( is_admin() ) {
			SettingsPage::register();
		}
		if ( ! Options::active() || wp_doing_cron() ) {
			return;
		}

		$queue = new Queue();
		$cart  = class_exists( 'WooCommerce' ) ? new Cart( $queue ) : null;
		Identity::register();
		if ( $cart && ( ! is_admin() || wp_doing_ajax() ) ) {
			$cart->register();
		}
		if ( ! is_admin() ) {
			$page = new Page( $queue, $cart );
			Snippet::register();
			$page->register();
			( new Scripts( $page ) )->register();
		}
		self::on(
			'rest_api_init',
			static function () use ( $queue, $cart ): void {
				( new Sync( $queue, $cart ) )->register();
			}
		);
	}

	/**
	 * Adds a hook whose callback can never break the page.
	 *
	 * @param string   $hook          Hook name.
	 * @param callable $callback      Callback.
	 * @param int      $priority      Priority.
	 * @param int      $accepted_args Number of arguments the callback takes.
	 */
	public static function on( string $hook, callable $callback, int $priority = 10, int $accepted_args = 1 ): void {
		add_filter( $hook, self::safe( $callback ), $priority, $accepted_args );
	}

	/**
	 * Wraps a callback so any error is swallowed and a filter gets its value back unchanged.
	 *
	 * @param callable $callback Callback.
	 */
	public static function safe( callable $callback ): \Closure {
		return static function ( ...$args ) use ( $callback ) {
			try {
				return $callback( ...$args );
			} catch ( \Throwable $error ) {
				self::log( $error );
				return $args[0] ?? null;
			}
		};
	}

	/**
	 * Logs an error, only with WP_DEBUG_LOG on.
	 *
	 * @param \Throwable $error Error.
	 */
	public static function log( \Throwable $error ): void {
		$debug_log_on = defined( 'WP_DEBUG' ) && WP_DEBUG && defined( 'WP_DEBUG_LOG' ) && WP_DEBUG_LOG;
		if ( ! $debug_log_on ) {
			return;
		}
		$message = 'Blotout: ' . $error->getMessage() . ' @ ' . $error->getFile() . ':' . $error->getLine();
		error_log( $message ); // phpcs:ignore WordPress.PHP.DevelopmentFunctions.error_log_error_log -- only with WP_DEBUG_LOG on.
	}
}
