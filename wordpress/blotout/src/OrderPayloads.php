<?php
/**
 * A WooCommerce order as Qinto's Purchase properties and the buyer's identity.
 *
 * @package Blotout
 */

declare( strict_types=1 );

namespace Blotout;

defined( 'ABSPATH' ) || exit;

/**
 * Prices are what the shopper saw at checkout.
 */
final class OrderPayloads {

	/**
	 * Purchase.
	 *
	 * @param \WC_Order $order Order.
	 * @return array<string,mixed>
	 */
	public static function purchase( $order ): array {
		return Payloads::compact(
			array(
				'orderId'      => (string) $order->get_id(),
				'currency'     => $order->get_currency(),
				'value'        => Payloads::money( $order->get_total() ),
				'grossValue'   => Payloads::money( $order->get_subtotal() ),
				'taxCost'      => Payloads::money( $order->get_total_tax() ),
				'shippingCost' => Payloads::money( $order->get_shipping_total() ),
				'discounts'    => self::discounts( $order ),
				'contents'     => self::contents( $order ),
			)
		);
	}

	/**
	 * The buyer's billing details; the alias is the order email. Null without an email or phone.
	 *
	 * @param \WC_Order $order Order.
	 * @return array{traits:array<string,string>,alias:array<int,string>}|null
	 */
	public static function identity( $order ): ?array {
		$traits = Payloads::compact(
			array(
				'email'       => (string) $order->get_billing_email(),
				'phone'       => (string) $order->get_billing_phone(),
				'first_name'  => (string) $order->get_billing_first_name(),
				'last_name'   => (string) $order->get_billing_last_name(),
				'city'        => (string) $order->get_billing_city(),
				'state'       => (string) $order->get_billing_state(),
				'country'     => (string) $order->get_billing_country(),
				'postal_code' => (string) $order->get_billing_postcode(),
			)
		);
		if ( empty( $traits['email'] ) && empty( $traits['phone'] ) ) {
			return null;
		}

		return array(
			'traits' => $traits,
			'alias'  => empty( $traits['email'] ) ? array() : array( $traits['email'] ),
		);
	}

	/**
	 * Order lines at the unit price shown to the shopper.
	 *
	 * @param \WC_Order $order Order.
	 * @return array<int,array<string,mixed>>
	 */
	private static function contents( $order ): array {
		$prices_include_tax = 'incl' === get_option( 'woocommerce_tax_display_cart' );
		$contents           = array();
		foreach ( $order->get_items() as $item ) {
			$product      = $item->get_product();
			$product_id   = (int) $item->get_product_id();
			$variation_id = (int) $item->get_variation_id();
			$contents[]   = Payloads::compact(
				array(
					'id'        => (string) $product_id,
					'variantId' => $variation_id ? (string) $variation_id : '',
					'quantity'  => (int) $item->get_quantity(),
					'value'     => Payloads::money( $order->get_item_subtotal( $item, $prices_include_tax, false ) ),
					'sku'       => $product ? (string) $product->get_sku() : '',
					'title'     => (string) $item->get_name(),
					'category'  => Payloads::terms( $product_id, 'product_cat' ),
					'url'       => $product ? (string) $product->get_permalink() : '',
				)
			);
		}

		return $contents;
	}

	/**
	 * Coupons used: code, Qinto type (`PERCENTAGE` or `FLAT`) and the amount it took off, as a string.
	 *
	 * @param \WC_Order $order Order.
	 * @return array<int,array<string,string>>
	 */
	private static function discounts( $order ): array {
		$discounts = array();
		foreach ( $order->get_items( 'coupon' ) as $item ) {
			$discounts[] = array(
				'code'  => (string) $item->get_code(),
				'type'  => self::coupon_type( (string) $item->get_code() ),
				'value' => (string) wc_format_decimal( $item->get_discount(), wc_get_price_decimals() ),
			);
		}

		return $discounts;
	}

	/**
	 * Qinto's coupon type, or '' when the coupon no longer exists.
	 *
	 * @param string $code Coupon code.
	 */
	private static function coupon_type( string $code ): string {
		$coupon = new \WC_Coupon( $code );
		if ( ! $coupon->get_id() ) {
			return '';
		}

		return 'percent' === $coupon->get_discount_type() ? 'PERCENTAGE' : 'FLAT';
	}
}
