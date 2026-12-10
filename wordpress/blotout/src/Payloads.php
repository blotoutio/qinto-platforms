<?php
/**
 * WooCommerce products, carts and searches as Qinto standard-event properties.
 *
 * @package Blotout
 */

declare( strict_types=1 );

namespace Blotout;

defined( 'ABSPATH' ) || exit;

/**
 * Field names follow Qinto's standard events. Prices are what the shopper sees. Orders are in `OrderPayloads`.
 */
final class Payloads {

	/** At most this many products are listed with a Search. */
	const MAX_SEARCH_RESULTS = 10;

	/**
	 * One product line in `contents`.
	 *
	 * @param \WC_Product $product    Product or variation.
	 * @param int         $quantity   Quantity.
	 * @param float       $unit_price Unit price.
	 * @return array<string,mixed>
	 */
	public static function content( $product, int $quantity, float $unit_price ): array {
		$is_variation = $product->is_type( 'variation' );
		$product_id   = $is_variation ? $product->get_parent_id() : $product->get_id();

		return self::compact(
			array(
				'id'        => (string) $product_id,
				'variantId' => $is_variation ? (string) $product->get_id() : '',
				'quantity'  => $quantity,
				'value'     => $unit_price,
				'sku'       => (string) $product->get_sku(),
				'title'     => (string) $product->get_name(),
				'category'  => self::terms( (int) $product_id, 'product_cat' ),
				'brand'     => self::terms( (int) $product_id, 'product_brand' ),
				'image'     => (string) wp_get_attachment_image_url( (int) $product->get_image_id(), 'full' ),
				'url'       => (string) $product->get_permalink(),
			)
		);
	}

	/**
	 * The unit price the shopper sees, rounded to the store's decimals.
	 *
	 * @param \WC_Product $product Product.
	 * @param string      $context `shop` or `cart`, for the store's tax display setting.
	 */
	public static function unit_price( $product, string $context = 'shop' ): float {
		return self::money( wc_get_price_to_display( $product, array( 'display_context' => $context ) ) );
	}

	/**
	 * ViewContent.
	 *
	 * @param \WC_Product $product Product.
	 * @return array<string,mixed>
	 */
	public static function product_view( $product ): array {
		$unit_price = self::unit_price( $product );

		return array(
			'currency' => get_woocommerce_currency(),
			'value'    => $unit_price,
			'contents' => array( self::content( $product, 1, $unit_price ) ),
		);
	}

	/**
	 * AddToCart / RemoveFromCart.
	 *
	 * @param \WC_Product $product  Product.
	 * @param int         $quantity Quantity added or removed.
	 * @return array<string,mixed>
	 */
	public static function cart_change( $product, int $quantity ): array {
		$unit_price = self::unit_price( $product, 'cart' );

		return array(
			'currency'    => get_woocommerce_currency(),
			'value'       => self::money( $unit_price * $quantity ),
			'contents'    => array( self::content( $product, $quantity, $unit_price ) ),
			'checkoutUrl' => wc_get_checkout_url(),
		);
	}

	/**
	 * The whole cart, for InitiateCheckout and the checkout steps.
	 *
	 * @param \WC_Cart $cart Cart.
	 * @return array<string,mixed>
	 */
	public static function cart( $cart ): array {
		$contents = array();
		foreach ( $cart->get_cart() as $item ) {
			if ( isset( $item['data'] ) && is_object( $item['data'] ) ) {
				$product    = $item['data'];
				$contents[] = self::content( $product, (int) $item['quantity'], self::unit_price( $product, 'cart' ) );
			}
		}

		return array(
			'currency' => get_woocommerce_currency(),
			'value'    => self::money( $cart->get_total( 'edit' ) ),
			'contents' => $contents,
		);
	}

	/**
	 * Search, with the first products on the results page.
	 *
	 * @param string              $query Search terms.
	 * @param array<int,\WP_Post> $posts Posts in the main query.
	 * @return array<string,mixed>
	 */
	public static function search( string $query, array $posts ): array {
		$contents = array();
		foreach ( $posts as $post ) {
			$product = 'product' === get_post_type( $post ) ? wc_get_product( $post ) : null;
			if ( $product ) {
				$contents[] = self::content( $product, 1, self::unit_price( $product ) );
			}
			if ( count( $contents ) >= self::MAX_SEARCH_RESULTS ) {
				break;
			}
		}

		return self::compact(
			array(
				'search'   => $query,
				'contents' => $contents,
			)
		);
	}

	/**
	 * Term names joined by commas, or '' when the taxonomy does not exist.
	 * Leaves out WooCommerce's default category ("Uncategorized", whatever it is called on this store).
	 *
	 * @param int    $product_id Product id.
	 * @param string $taxonomy   Taxonomy.
	 */
	public static function terms( int $product_id, string $taxonomy ): string {
		$terms = taxonomy_exists( $taxonomy ) ? get_the_terms( $product_id, $taxonomy ) : false;
		if ( ! is_array( $terms ) ) {
			return '';
		}
		$default_category_id = 'product_cat' === $taxonomy ? (int) get_option( 'default_product_cat', 0 ) : 0;
		$named_terms         = array_filter(
			$terms,
			static function ( $term ) use ( $default_category_id ): bool {
				return (int) $term->term_id !== $default_category_id;
			}
		);

		return implode( ',', wp_list_pluck( $named_terms, 'name' ) );
	}

	/**
	 * Rounds to the store's price decimals.
	 *
	 * @param mixed $amount Amount.
	 */
	public static function money( $amount ): float {
		return round( (float) $amount, (int) wc_get_price_decimals() );
	}

	/**
	 * Drops empty strings and empty lists; keeps zeros.
	 *
	 * @param array<string,mixed> $values Values.
	 * @return array<string,mixed>
	 */
	public static function compact( array $values ): array {
		return array_filter(
			$values,
			static function ( $value ): bool {
				return null !== $value && '' !== $value && array() !== $value;
			}
		);
	}
}
