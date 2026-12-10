<?php
declare( strict_types=1 );

namespace Blotout\Tests;

use Blotout\OrderPayloads;
use Blotout\Payloads;
use Brain\Monkey\Functions;

final class PayloadsTest extends TestCase {

	public function test_view_content_rounds_the_displayed_price(): void {
		$properties = Payloads::product_view( new \FakeProduct( 5, 12.345, 'Shirt', 'SH-1' ) );

		$this->assertSame(
			array(
				'currency' => 'EUR',
				'value'    => 12.35,
				'contents' => array(
					array(
						'id'       => '5',
						'quantity' => 1,
						'value'    => 12.35,
						'sku'      => 'SH-1',
						'title'    => 'Shirt',
						'url'      => 'https://shop.example.com/p/5',
					),
				),
			),
			$properties
		);
	}

	public function test_a_variation_reports_its_parent_and_variant(): void {
		$content = Payloads::content( new \FakeProduct( 8, 10, 'Shirt - Red', '', 5 ), 2, 10.0 );

		$this->assertSame( '5', $content['id'] );
		$this->assertSame( '8', $content['variantId'] );
		$this->assertArrayNotHasKey( 'sku', $content );
	}

	public function test_categories_and_brands_are_term_names(): void {
		Functions\when( 'taxonomy_exists' )->justReturn( true );
		Functions\when( 'get_the_terms' )->alias(
			static function ( $id, $taxonomy ) {
				return 'product_cat' === $taxonomy ? array( (object) array( 'term_id' => 20, 'name' => 'Tops' ), (object) array( 'term_id' => 21, 'name' => 'Sale' ) ) : array( (object) array( 'term_id' => 30, 'name' => 'Acme' ) );
			}
		);
		Functions\when( 'wp_list_pluck' )->alias(
			static function ( $list, $field ) {
				return array_map(
					static function ( $item ) use ( $field ) {
						return $item->$field;
					},
					$list
				);
			}
		);

		$content = Payloads::content( new \FakeProduct( 5, 10 ), 1, 10.0 );

		$this->assertSame( 'Tops,Sale', $content['category'] );
		$this->assertSame( 'Acme', $content['brand'] );
	}

	public function test_the_default_category_is_left_out_whatever_its_name(): void {
		$this->options['default_product_cat'] = '15';
		$categories                           = array();
		Functions\when( 'taxonomy_exists' )->justReturn( true );
		Functions\when( 'get_the_terms' )->alias(
			static function ( $id, $taxonomy ) use ( &$categories ) {
				return 'product_cat' === $taxonomy ? $categories : false;
			}
		);
		Functions\when( 'wp_list_pluck' )->alias(
			static function ( $list, $field ) {
				return array_map(
					static function ( $item ) use ( $field ) {
						return $item->$field;
					},
					$list
				);
			}
		);

		$categories = array( (object) array( 'term_id' => 15, 'name' => 'Sin categorizar' ), (object) array( 'term_id' => 20, 'name' => 'Tops' ) );
		$this->assertSame( 'Tops', Payloads::content( new \FakeProduct( 5, 10 ), 1, 10.0 )['category'] );

		$categories = array( (object) array( 'term_id' => 15, 'name' => 'Uncategorized' ) );
		$this->assertArrayNotHasKey( 'category', Payloads::content( new \FakeProduct( 5, 10 ), 1, 10.0 ) );
	}

	public function test_line_value_is_quantity_times_unit(): void {
		$properties = Payloads::cart_change( new \FakeProduct( 5, 9.99 ), 3 );

		$this->assertSame( 29.97, $properties['value'] );
		$this->assertSame( 3, $properties['contents'][0]['quantity'] );
		$this->assertSame( 'https://shop.example.com/checkout/', $properties['checkoutUrl'] );
	}

	public function test_cart_uses_the_cart_tax_display(): void {
		$contexts = array();
		Functions\when( 'wc_get_price_to_display' )->alias(
			static function ( $product, $args ) use ( &$contexts ) {
				$contexts[] = $args['display_context'];
				return $product->price;
			}
		);
		$this->cart->set( new \FakeProduct( 5, 10 ), 2 );
		$this->cart->total = 25.5;

		$properties = Payloads::cart( $this->cart );

		$this->assertSame( 25.5, $properties['value'] );
		$this->assertSame( 2, $properties['contents'][0]['quantity'] );
		$this->assertSame( array( 'cart' ), $contexts );
	}

	public function test_zero_decimal_currencies_round_to_whole_units(): void {
		Functions\when( 'wc_get_price_decimals' )->justReturn( 0 );

		$this->assertSame( 1235.0, Payloads::money( 1234.5 ) );
	}

	public function test_purchase_carries_totals_discounts_and_lines(): void {
		Functions\when( 'wc_get_price_decimals' )->justReturn( 0 );
		\WC_Coupon::$types = array( 'TEN' => 'percent', 'SHIP' => 'fixed_product' );
		$order             = new \FakeOrder();
		$order->items      = array( new \FakeOrderItem( new \FakeProduct( 8, 0, 'Mug', 'MUG', 5 ), 2, 1100 ), new \FakeOrderItem( null, 1, 0 ) );
		$order->coupons    = array( new \FakeCouponItem( 'TEN', 110.4 ), new \FakeCouponItem( 'SHIP', 20 ), new \FakeCouponItem( 'GONE', 5 ) );

		$properties = OrderPayloads::purchase( $order );

		$this->assertSame( '123', $properties['orderId'] );
		$this->assertSame( 'JPY', $properties['currency'] );
		$this->assertSame( 1234.0, $properties['value'] );
		$this->assertSame( 1100.0, $properties['grossValue'] );
		$this->assertSame( 110.0, $properties['taxCost'] );
		$this->assertSame( 500.0, $properties['shippingCost'] );
		$this->assertSame(
			array(
				array( 'code' => 'TEN', 'type' => 'PERCENTAGE', 'value' => '110' ),
				array( 'code' => 'SHIP', 'type' => 'FLAT', 'value' => '20' ),
				array( 'code' => 'GONE', 'type' => '', 'value' => '5' ),
			),
			$properties['discounts']
		);
		$this->assertSame( array( 'id' => '5', 'variantId' => '8', 'quantity' => 2, 'value' => 550.0, 'sku' => 'MUG', 'title' => 'Mug', 'url' => 'https://shop.example.com/p/8' ), $properties['contents'][0] );
		$this->assertSame( array( 'id' => '99', 'quantity' => 1, 'value' => 0.0, 'title' => 'Deleted' ), $properties['contents'][1] );
		$this->assertFalse( $order->last_incl );
	}

	public function test_order_lines_include_tax_when_the_cart_shows_it(): void {
		$this->options['woocommerce_tax_display_cart'] = 'incl';
		$order        = new \FakeOrder();
		$order->items = array( new \FakeOrderItem( new \FakeProduct( 5, 0 ), 1, 10 ) );

		$properties = OrderPayloads::purchase( $order );

		$this->assertTrue( $order->last_incl );
		$this->assertSame( 11.0, $properties['contents'][0]['value'] );
		$this->assertArrayNotHasKey( 'discounts', $properties );
	}

	public function test_order_identity_sends_the_phone_as_entered_with_the_country(): void {
		$identity = OrderPayloads::identity( new \FakeOrder() );

		$this->assertSame( array( 'email' => 'ana@example.com', 'phone' => '021 555 0199', 'first_name' => 'Ana', 'country' => 'NZ' ), $identity['traits'] );
		$this->assertSame( array( 'ana@example.com' ), $identity['alias'] );

		$anonymous          = new \FakeOrder();
		$anonymous->billing = array( 'country' => 'BR' );
		$this->assertNull( OrderPayloads::identity( $anonymous ) );
	}

	public function test_search_lists_up_to_ten_products(): void {
		$posts = array();
		for ( $i = 1; $i <= 12; $i++ ) {
			$posts[] = (object) array( 'ID' => $i, 'type' => 1 === $i ? 'page' : 'product' );
		}
		Functions\when( 'get_post_type' )->alias(
			static function ( $post ) {
				return $post->type;
			}
		);
		Functions\when( 'wc_get_product' )->alias(
			static function ( $post ) {
				return new \FakeProduct( $post->ID, 5 );
			}
		);

		$properties = Payloads::search( 'red shirt', $posts );

		$this->assertSame( 'red shirt', $properties['search'] );
		$this->assertCount( 10, $properties['contents'] );
		$this->assertSame( '2', $properties['contents'][0]['id'] );
		$this->assertSame( array( 'search' => 'none' ), Payloads::search( 'none', array() ) );
	}
}
