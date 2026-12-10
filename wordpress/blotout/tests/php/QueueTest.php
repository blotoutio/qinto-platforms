<?php
declare( strict_types=1 );

namespace Blotout\Tests;

use Blotout\Identity;
use Blotout\Queue;
use Brain\Monkey\Functions;

final class QueueTest extends TestCase {

	public function test_drain_returns_stored_leftovers_then_clears_them(): void {
		$this->store_queue( array( array( 'id' => 'aaaa1111', 'name' => 'AddToCart', 'properties' => array() ) ) );
		$queue = new Queue();
		$queue->push( 'RemoveFromCart', array() );

		$this->assertTrue( $queue->has( 0 ) );
		$this->assertSame( array( 'AddToCart', 'RemoveFromCart' ), array_column( $queue->drain( 0 )['events'], 'name' ) );
		$queue->save();
		$this->assertNull( $this->stored_queue() );
		$this->assertFalse( $queue->has( 0 ) );
	}

	public function test_never_writes_the_woocommerce_session_so_it_cannot_put_back_an_old_cart(): void {
		$queue = new Queue();
		$queue->push( 'AddToCart', array() );
		$queue->save();
		$this->assertCount( 1, $this->stored_queue() );

		$queue->drain( 0 );
		$queue->save();

		$this->assertSame( array(), $this->session->data );
	}

	public function test_identity_waits_in_user_meta_for_that_user(): void {
		Queue::remember_identity( 42, array( 'traits' => array( 'email' => 'ana@example.com' ), 'alias' => array( 'ana@example.com', 'wp:42' ) ) );
		$queue = new Queue();

		$this->assertFalse( $queue->has( 0 ) );
		$this->assertNull( $queue->drain( 0 )['identify'] );
		$this->assertTrue( $queue->has( 42 ) );
		$this->assertSame( array( 'ana@example.com', 'wp:42' ), $queue->drain( 42 )['identify']['alias'] );
		$this->assertNull( $queue->drain( 42 )['identify'] );
	}

	public function test_events_pushed_and_drained_in_one_request(): void {
		$queue = new Queue();
		$queue->push( 'Search', array( 'search' => 'x' ) );
		$queue->save();

		$this->assertSame( 'Search', $queue->drain( 0 )['events'][0]['name'] );
	}

	public function test_login_queues_user_and_billing_traits(): void {
		$this->meta[42] = array(
			'first_name'       => 'Ana',
			'billing_phone'    => '+55 11 91234-5678',
			'billing_country'  => 'BR',
			'billing_postcode' => '01310-100',
		);

		Identity::login( 'ana', new \WP_User( 42, 'ana@example.com' ) );

		$this->assertSame(
			array(
				'traits' => array( 'email' => 'ana@example.com', 'phone' => '+55 11 91234-5678', 'first_name' => 'Ana', 'country' => 'BR', 'postal_code' => '01310-100' ),
				'alias'  => array( 'ana@example.com', 'wp:42' ),
			),
			$this->meta[42][ Queue::IDENTITY_KEY ]
		);
	}

	public function test_sign_up_queues_identity_except_when_an_admin_creates_the_user(): void {
		Functions\when( 'get_userdata' )->justReturn( new \WP_User( 9, 'new@example.com' ) );
		Identity::registered( 9 );
		$this->assertSame( array( 'new@example.com', 'wp:9' ), $this->meta[9][ Queue::IDENTITY_KEY ]['alias'] );

		$this->meta = array();
		Functions\when( 'is_admin' )->justReturn( true );
		Identity::registered( 9 );
		$this->assertSame( array(), $this->meta );
	}

	public function test_sign_up_by_someone_else_queues_nothing(): void {
		Functions\when( 'get_userdata' )->justReturn( new \WP_User( 9, 'new@example.com' ) );
		Functions\when( 'get_current_user_id' )->justReturn( 1 );
		Identity::registered( 9 );
		$this->assertSame( array(), $this->meta );

		Functions\when( 'get_current_user_id' )->justReturn( 9 );
		Identity::registered( 9 );
		$this->assertSame( array( 'new@example.com', 'wp:9' ), $this->meta[9][ Queue::IDENTITY_KEY ]['alias'] );
	}

	public function test_changing_your_own_email_queues_the_new_identity_only(): void {
		Functions\when( 'get_userdata' )->justReturn( new \WP_User( 9, 'new@example.com' ) );
		Functions\when( 'get_current_user_id' )->justReturn( 9 );
		Identity::email_changed( 9, new \WP_User( 9, 'new@example.com' ) );
		$this->assertSame( array(), $this->meta );

		Identity::email_changed( 9, new \WP_User( 9, 'old@example.com' ) );
		$this->assertSame( array( 'new@example.com', 'wp:9' ), $this->meta[9][ Queue::IDENTITY_KEY ]['alias'] );

		$this->meta = array();
		Functions\when( 'get_current_user_id' )->justReturn( 1 );
		Identity::email_changed( 9, new \WP_User( 9, 'old@example.com' ) );
		$this->assertSame( array(), $this->meta );
	}

	public function test_merge_prefers_later_traits_and_keeps_alias_order(): void {
		$login = array( 'traits' => array( 'email' => 'a@x.co', 'city' => 'Lima' ), 'alias' => array( 'a@x.co', 'wp:1' ) );
		$order = array( 'traits' => array( 'city' => 'Cusco' ), 'alias' => array( 'a@x.co' ) );

		$this->assertSame(
			array( 'traits' => array( 'email' => 'a@x.co', 'city' => 'Cusco' ), 'alias' => array( 'a@x.co', 'wp:1' ) ),
			Identity::merge( $login, $order )
		);
		$this->assertSame( $order, Identity::merge( null, $order ) );
		$this->assertNull( Identity::merge( null, null ) );
	}
}
