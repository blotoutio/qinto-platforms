<?php
/**
 * WooCommerce feature declarations, WP Consent API registration and the privacy policy text.
 *
 * @package Blotout
 */

declare( strict_types=1 );

namespace Blotout;

defined( 'ABSPATH' ) || exit;

/**
 * HPOS and Cart/Checkout Blocks compatible; suggests privacy policy text.
 */
final class Compat {

	/** Hooks in. */
	public static function register(): void {
		Plugin::on( 'before_woocommerce_init', array( self::class, 'declare_features' ) );
		Plugin::on( 'admin_init', array( self::class, 'privacy' ) );
		Plugin::on( 'wp_privacy_personal_data_erasers', array( self::class, 'erasers' ) );
		// Tells the WP Consent API this plugin waits for consent, so it is not listed as non-compliant.
		if ( Options::consent() ) {
			add_filter( 'wp_consent_api_registered_' . plugin_basename( BLOTOUT_FILE ), '__return_true' );
		}
	}

	/**
	 * Registers the eraser for identity waiting to be sent.
	 *
	 * @param mixed $erasers Erasers.
	 * @return mixed
	 */
	public static function erasers( $erasers ) {
		if ( is_array( $erasers ) ) {
			$erasers['blotout'] = array(
				'eraser_friendly_name' => 'Blotout',
				'callback'             => array( self::class, 'erase' ),
			);
		}

		return $erasers;
	}

	/**
	 * Deletes the user's pending identity (email, phone, name, address not yet sent).
	 *
	 * @param string $email Email.
	 * @return array{items_removed:bool,items_retained:bool,messages:array<int,string>,done:bool}
	 */
	public static function erase( $email ): array {
		$user    = get_user_by( 'email', (string) $email );
		$removed = $user ? delete_user_option( (int) $user->ID, Queue::IDENTITY_KEY ) : false;

		return array(
			'items_removed'  => (bool) $removed,
			'items_retained' => false,
			'messages'       => array(),
			'done'           => true,
		);
	}

	/** Declares HPOS and Blocks compatibility. */
	public static function declare_features(): void {
		$features = 'Automattic\WooCommerce\Utilities\FeaturesUtil';
		if ( class_exists( $features ) ) {
			$features::declare_compatibility( 'custom_order_tables', BLOTOUT_FILE, true );
			$features::declare_compatibility( 'cart_checkout_blocks', BLOTOUT_FILE, true );
		}
	}

	/** Suggested text for the site's privacy policy. */
	public static function privacy(): void {
		if ( ! function_exists( 'wp_add_privacy_policy_content' ) ) {
			return;
		}
		$text = '<p>' . esc_html__( 'This site uses Blotout to measure visits and purchases. While you browse, your browser sends the pages you view, the products you view, add to or remove from your cart, your searches, forms you submit and your orders to our first-party domain, which is run by Blotout (Qinto), together with your IP address, browser user agent and the page address. Product, cart and order events include the products, totals, order number and coupons. When you sign in, register, check out or fill in a form with your email, the details you enter (email, phone, name, city, state, country, postal code) and, if you have an account, your account number are linked to your visits.', 'blotout' ) . '</p>'
			. '<p>' . esc_html__( 'This site sets the truid cookie, a random visitor id kept for up to 400 days, and keeps small markers in your browser storage so no event is sent twice. The Blotout script sets q_user_id (a visitor id, up to 400 days), q_session (30 minutes) and q_user_sig (a signature of the visitor id). When this site uses a consent tool, none of this happens until you allow marketing.', 'blotout' ) . '</p>';
		wp_add_privacy_policy_content( 'Blotout', wp_kses_post( $text ) );
	}
}
