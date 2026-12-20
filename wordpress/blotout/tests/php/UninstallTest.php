<?php
declare( strict_types=1 );

namespace Blotout\Tests;

use Brain\Monkey\Functions;

final class UninstallTest extends TestCase {

	public function test_removes_every_option_and_user_meta(): void {
		$deleted = array();
		Functions\when( 'delete_option' )->alias(
			static function ( $key ) use ( &$deleted ) {
				$deleted[] = $key;
			}
		);
		Functions\when( 'delete_metadata' )->alias(
			static function ( $type, $id, $key, $value, $all ) use ( &$deleted ) {
				$deleted[] = "$type:$key:" . ( $all ? 'all' : 'one' );
			}
		);
		$GLOBALS['wpdb'] = new class() {
			public function get_blog_prefix(): string {
				return 'wp_';
			}
		};
		if ( ! defined( 'WP_UNINSTALL_PLUGIN' ) ) {
			define( 'WP_UNINSTALL_PLUGIN', 'blotout/blotout.php' );
		}

		require dirname( __DIR__, 2 ) . '/uninstall.php';

		$this->assertSame(
			array( 'blotout_domain', 'blotout_enabled', 'blotout_consent', 'blotout_header_script', 'user:wp_blotout_pending_identity:all' ),
			$deleted
		);
	}
}
