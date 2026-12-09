<?php
declare( strict_types=1 );

namespace Blotout\Tests;

use Blotout\Cookie;

final class CookieTest extends TestCase {

	/** @dataProvider domains */
	public function test_domain_is_the_parent_both_hosts_share( string $store, string $first_party, ?string $expected ): void {
		$this->assertSame( $expected, Cookie::domain_for( $store, $first_party ) );
	}

	public function domains(): array {
		return array(
			'apex'                 => array( 'store.com', 'data.store.com', '.store.com' ),
			'www'                  => array( 'www.store.com', 'data.store.com', '.store.com' ),
			'subdomain'            => array( 'shop.store.com', 'data.store.com', '.store.com' ),
			'co.uk'                => array( 'shop.store.co.uk', 'data.store.co.uk', '.store.co.uk' ),
			'co.uk apex'           => array( 'store.co.uk', 'data.store.co.uk', '.store.co.uk' ),
			'com.au'               => array( 'www.store.com.au', 'data.store.com.au', '.store.com.au' ),
			'port and case'        => array( 'SHOP.Store.com:8080', 'data.store.com', '.store.com' ),
			'trailing dot'         => array( 'shop.store.com.', 'data.store.com', '.store.com' ),
			'punycode'             => array( 'shop.xn--bcher-kva.de', 'data.xn--bcher-kva.de', '.xn--bcher-kva.de' ),
			'id.au, not a listed suffix' => array( 'jane.id.au', 'data.jane.id.au', '.jane.id.au' ),
			'asso.fr'              => array( 'www.club.asso.fr', 'data.club.asso.fr', '.club.asso.fr' ),
			'deeper subdomain'     => array( 'eu.shop.store.com', 'data.shop.store.com', '.shop.store.com' ),
			'different domains'    => array( 'shop.store.com', 'data.other.com', null ),
			'shared co.uk only'    => array( 'store.co.uk', 'data.other.co.uk', null ),
			'dev host'             => array( 'shop.store.com', 'abc.dev.qinto.tech', null ),
			'ipv4'                 => array( '127.0.0.1', 'data.store.com', null ),
			'ipv4 with port'       => array( '10.0.0.5:8080', 'data.store.com', null ),
			'ipv6'                 => array( '[::1]:8080', 'data.store.com', null ),
			'localhost'            => array( 'localhost', 'data.store.com', null ),
			'dot localhost'        => array( 'shop.localhost', 'data.localhost', null ),
			'public suffix only'   => array( 'co.uk', 'data.co.uk', null ),
			'empty'                => array( '', 'data.store.com', null ),
			'no first-party host'  => array( 'shop.store.com', '', null ),
		);
	}

	public function test_unicode_and_punycode_hosts_compare_equal(): void {
		if ( ! function_exists( 'idn_to_ascii' ) ) {
			$this->markTestSkipped( 'intl not installed' );
		}
		$this->assertSame( '.xn--bcher-kva.de', Cookie::domain_for( 'shop.bücher.de', 'data.xn--bcher-kva.de' ) );
	}

	public function test_keeps_any_existing_id_shaped_value(): void {
		$this->assertTrue( Cookie::is_valid( '3f2b8c1e-9a4d-4e6f-8b2a-1c3d5e7f9a0b' ) );
		$this->assertTrue( Cookie::is_valid( 'ABCDEF0123456789' ) );
		$this->assertFalse( Cookie::is_valid( '' ) );
		$this->assertFalse( Cookie::is_valid( 'short' ) );
		$this->assertFalse( Cookie::is_valid( 'has space in it 12345' ) );
		$this->assertFalse( Cookie::is_valid( array( 'x' ) ) );
	}

	public function test_flags_are_400_days_readable_lax(): void {
		$options = Cookie::options( '.store.com', true );

		$this->assertEqualsWithDelta( time() + 400 * 86400, $options['expires'], 2 );
		$this->assertSame( '/', $options['path'] );
		$this->assertSame( '.store.com', $options['domain'] );
		$this->assertTrue( $options['secure'] );
		$this->assertFalse( $options['httponly'] );
		$this->assertSame( 'Lax', $options['samesite'] );
	}
}
