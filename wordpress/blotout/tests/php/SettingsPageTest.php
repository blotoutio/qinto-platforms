<?php
declare( strict_types=1 );

namespace Blotout\Tests;

use Blotout\Admin\SettingsPage;
use Brain\Monkey\Functions;

final class SettingsPageTest extends TestCase {

	/** @var array<string,mixed>|null */
	private $sent = null;

	protected function setUp(): void {
		parent::setUp();
		$this->sent = null;
		Functions\when( 'check_ajax_referer' )->justReturn( 1 );
		Functions\when( 'sanitize_text_field' )->returnArg();
		Functions\when( 'wp_unslash' )->returnArg();
		Functions\when( 'esc_url' )->returnArg();
		Functions\when( 'admin_url' )->alias(
			static function ( $path = '' ) {
				return 'https://shop.example.com/wp-admin/' . $path;
			}
		);
		Functions\when( 'is_wp_error' )->alias(
			static function ( $value ) {
				return $value instanceof \WP_Error;
			}
		);
		Functions\when( 'wp_remote_retrieve_response_code' )->alias(
			static function ( $response ) {
				return $response['response']['code'];
			}
		);
		foreach ( array( 'wp_send_json_success' => true, 'wp_send_json_error' => false ) as $function => $success ) {
			Functions\when( $function )->alias(
				function ( $data = null ) use ( $success ) {
					$this->sent = array( 'success' => $success, 'data' => $data );
					throw new \RuntimeException( 'sent' );
				}
			);
		}
	}

	private function check( string $domain ): array {
		$_POST['domain'] = $domain;
		try {
			SettingsPage::check();
		} catch ( \RuntimeException $e ) {
			unset( $e );
		}
		unset( $_POST['domain'] );

		return (array) $this->sent;
	}

	public function test_check_asks_the_loader_from_the_server(): void {
		Functions\expect( 'wp_safe_remote_head' )->once()->with( 'https://data.example.com/q.js', \Mockery::type( 'array' ) )->andReturn( array( 'response' => array( 'code' => 200 ) ) );

		$sent = $this->check( 'https://data.example.com' );

		$this->assertTrue( $sent['success'] );
		$this->assertTrue( $sent['data']['ok'] );
	}

	public function test_check_reports_an_unreachable_domain(): void {
		Functions\when( 'wp_safe_remote_head' )->justReturn( new \WP_Error() );

		$sent = $this->check( 'data.example.com' );

		$this->assertTrue( $sent['success'] );
		$this->assertFalse( $sent['data']['ok'] );
		$this->assertStringContainsString( 'data.example.com', $sent['data']['message'] );
	}

	public function test_check_refuses_an_invalid_domain_without_a_request(): void {
		Functions\expect( 'wp_safe_remote_head' )->never();

		$this->assertFalse( $this->check( 'http://10.0.0.1/admin' )['success'] );
	}

	public function test_check_needs_manage_options(): void {
		Functions\when( 'current_user_can' )->justReturn( false );
		Functions\expect( 'wp_safe_remote_head' )->never();

		$this->assertFalse( $this->check( 'data.example.com' )['success'] );
	}

	public function test_status_badge(): void {
		$this->assertSame( 'unset', SettingsPage::status()[0] );
		$this->configure( 'data.example.com', '0' );
		$this->assertSame( 'off', SettingsPage::status()[0] );
		$this->configure( 'data.example.com' );
		$this->assertSame( 'ok', SettingsPage::status()[0] );
	}

	public function test_settings_link_comes_first(): void {
		$links = SettingsPage::links( array( 'deactivate' => 'x' ) );

		$this->assertStringContainsString( 'admin.php?page=blotout', $links[0] );
	}

	public function test_notice_only_on_plugins_screen_without_a_domain(): void {
		Functions\when( 'wp_nonce_url' )->returnArg();
		Functions\when( 'esc_html__' )->returnArg();
		$screen = (object) array( 'id' => 'plugins' );
		Functions\when( 'get_current_screen' )->alias(
			static function () use ( &$screen ) {
				return $screen;
			}
		);

		$this->assertStringContainsString( 'not sending yet', $this->printed( array( SettingsPage::class, 'notice' ) ) );

		$screen = (object) array( 'id' => 'dashboard' );
		$this->assertSame( '', $this->printed( array( SettingsPage::class, 'notice' ) ) );

		$screen = (object) array( 'id' => 'plugins' );
		$this->configure( 'data.example.com' );
		$this->assertSame( '', $this->printed( array( SettingsPage::class, 'notice' ) ) );
	}
}
