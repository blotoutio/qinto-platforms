<?php
declare( strict_types=1 );

namespace Blotout\Tests;

use Blotout\Options;
use Brain\Monkey\Functions;

final class OptionsTest extends TestCase {

	/** @dataProvider valid_domains */
	public function test_accepts_a_bare_host_or_https_origin( string $typed, string $stored ): void {
		$this->assertSame( $stored, Options::parse_domain( $typed ) );
	}

	public function valid_domains(): array {
		return array(
			array( 'data.store.com', 'data.store.com' ),
			array( 'https://data.store.com', 'data.store.com' ),
			array( 'https://data.store.com/', 'data.store.com' ),
			array( '  Data.Store.COM ', 'data.store.com' ),
			array( 'data.store.co.uk', 'data.store.co.uk' ),
			array( 'data.xn--bcher-kva.de', 'data.xn--bcher-kva.de' ),
			array( 'data.shop.xn--p1ai', 'data.shop.xn--p1ai' ),
			array( 'abc.dev.qinto.tech', 'abc.dev.qinto.tech' ),
		);
	}

	/** @dataProvider invalid_domains */
	public function test_refuses_anything_but_a_host( string $typed ): void {
		$this->assertNull( Options::parse_domain( $typed ) );
	}

	public function invalid_domains(): array {
		return array(
			array( '' ),
			array( 'http://data.store.com' ),
			array( 'https://data.store.com/q.js' ),
			array( 'data.store.com/q.js' ),
			array( 'https://data.store.com?x=1' ),
			array( 'https://data.store.com#top' ),
			array( 'https://user:pass@data.store.com' ),
			array( 'data.store.com:8443' ),
			array( 'localhost' ),
			array( '10.0.0.1' ),
			array( 'x.com"});alert(1);//' ),
			array( 'data.store.com.' ),
			array( str_repeat( 'a', 250 ) . '.com' ),
		);
	}

	public function test_unicode_domains_are_stored_as_punycode(): void {
		if ( ! function_exists( 'idn_to_ascii' ) ) {
			$this->assertNull( Options::parse_domain( 'data.bücher.de' ) );
			return;
		}
		$this->assertSame( 'data.xn--bcher-kva.de', Options::parse_domain( 'data.bücher.de' ) );
	}

	public function test_an_invalid_domain_keeps_the_saved_one_and_says_why(): void {
		$this->options['blotout_domain'] = 'data.store.com';

		$this->assertSame( 'data.store.com', Options::sanitize_domain( 'https://data.other.com/q.js' ) );
		$this->assertSame( array( array( 'blotout_domain', 'blotout_domain' ) ), $this->errors );
		$this->assertSame( '', Options::sanitize_domain( '  ' ) );
		$this->assertSame( 'data.other.com', Options::sanitize_domain( 'https://data.other.com' ) );
	}

	public function test_tracking_is_on_until_switched_off(): void {
		$this->assertTrue( Options::enabled() );
		$this->assertSame( '0', Options::sanitize_switch( null ) );
		$this->assertSame( '1', Options::sanitize_switch( '1' ) );
		$this->options['blotout_enabled'] = '0';
		$this->assertFalse( Options::enabled() );
	}

	public function test_active_needs_a_valid_domain_and_tracking_on(): void {
		$this->assertFalse( Options::active() );
		$this->configure( 'bad host' );
		$this->assertFalse( Options::active() );
		$this->configure( 'data.store.com', '0' );
		$this->assertFalse( Options::active() );
		$this->configure( 'data.store.com' );
		$this->assertTrue( Options::active() );
	}

	public function test_domain_needs_unfiltered_html(): void {
		$this->options['blotout_domain'] = 'data.store.com';
		Functions\when( 'current_user_can' )->justReturn( false );

		$this->assertSame( 'data.store.com', Options::sanitize_domain( 'data.evil.com' ) );
		$this->assertSame( 'data.store.com', Options::sanitize_domain( '' ) );
	}

	public function test_header_script_needs_unfiltered_html(): void {
		$this->options['blotout_header_script'] = 'old();';
		Functions\when( 'current_user_can' )->justReturn( false );

		$this->assertSame( 'old();', Options::sanitize_header( 'new();' ) );
	}

	public function test_header_script_refuses_a_closing_script_tag(): void {
		$this->options['blotout_header_script'] = 'old();';

		$this->assertSame( 'old();', Options::sanitize_header( "x();</SCRIPT ><script>evil()" ) );
		$this->assertSame( 'old();', Options::sanitize_header( 'var a = "<!--<script>";' ) );
		$this->assertSame( array( array( 'blotout_header_script', 'blotout_header_script' ), array( 'blotout_header_script', 'blotout_header_script' ) ), $this->errors );
		$this->assertSame( 'window.dataLayer = [];', Options::sanitize_header( "  window.dataLayer = [];\n" ) );
	}

	public function test_consent_waits_by_default_until_switched_off(): void {
		$this->assertTrue( Options::consent() );
		$this->options['blotout_consent'] = '0';
		$this->assertFalse( Options::consent() );
	}
}
