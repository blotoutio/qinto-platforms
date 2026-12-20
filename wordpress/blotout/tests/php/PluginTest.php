<?php
declare( strict_types=1 );

namespace Blotout\Tests;

use Blotout\Plugin;
use Brain\Monkey\Filters;
use Brain\Monkey\Functions;

final class PluginTest extends TestCase {

	protected function setUp(): void {
		parent::setUp();
		Functions\when( 'wp_doing_cron' )->justReturn( false );
	}

	public function test_nothing_on_the_storefront_until_configured(): void {
		Filters\expectAdded( 'wp_head' )->never();
		Filters\expectAdded( 'rest_api_init' )->never();
		Filters\expectAdded( 'wp_login' )->never();

		Plugin::init();
		$this->configure( 'data.example.com', '0' );
		Plugin::init();
	}

	public function test_configured_storefront_hooks_the_loader_page_and_sync(): void {
		$this->configure();
		Filters\expectAdded( 'wp_head' )->twice();
		Filters\expectAdded( 'template_redirect' )->once();
		Filters\expectAdded( 'rest_api_init' )->once();
		Filters\expectAdded( 'woocommerce_cart_loaded_from_session' )->never();

		Plugin::init();
	}

	public function test_admin_page_loads_get_no_storefront_or_cart_hooks(): void {
		$this->configure();
		Functions\when( 'is_admin' )->justReturn( true );
		Functions\when( 'plugin_basename' )->justReturn( 'blotout/blotout.php' );
		\Brain\Monkey\Actions\expectAdded( 'admin_menu' )->once();
		Filters\expectAdded( 'wp_head' )->never();
		Filters\expectAdded( 'template_redirect' )->never();

		Plugin::init();
	}

	public function test_safe_swallows_errors_and_returns_the_filtered_value(): void {
		$safe = Plugin::safe(
			static function () {
				throw new \Error( 'boom' );
			}
		);

		$this->assertSame( 'value', $safe( 'value', 2 ) );
		$this->assertNull( $safe() );
	}
}
