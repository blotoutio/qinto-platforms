<?php
declare( strict_types=1 );

namespace Blotout\Tests;

use Blotout\Compat;
use Brain\Monkey\Functions;

final class CompatTest extends TestCase {

	public function test_privacy_text_names_the_data_the_cookie_and_storage(): void {
		Functions\when( 'wp_kses_post' )->returnArg();
		Functions\expect( 'wp_add_privacy_policy_content' )->once()->with(
			'Blotout',
			\Mockery::on(
				static function ( $text ) {
					foreach ( array( 'IP address', 'truid', '400 days', 'order number', 'browser storage' ) as $part ) {
						if ( false === strpos( $text, $part ) ) {
							return false;
						}
					}
					return true;
				}
			)
		);

		Compat::privacy();
	}

	public function test_eraser_deletes_the_pending_identity(): void {
		Functions\when( 'get_user_by' )->justReturn( new \WP_User( 42, 'ana@example.com' ) );
		$this->meta[42]['blotout_pending_identity'] = array( 'traits' => array( 'email' => 'ana@example.com' ) );

		$erasers = Compat::erasers( array() );
		$this->assertSame( array( Compat::class, 'erase' ), $erasers['blotout']['callback'] );
		$this->assertSame( array( 'items_removed' => true, 'items_retained' => false, 'messages' => array(), 'done' => true ), Compat::erase( 'ana@example.com' ) );
		$this->assertArrayNotHasKey( 'blotout_pending_identity', $this->meta[42] ?? array() );
	}
}
