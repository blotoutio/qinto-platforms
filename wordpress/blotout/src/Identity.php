<?php
/**
 * Sign-in and sign-up identity, delivered on the user's next page.
 *
 * @package Blotout
 */

declare( strict_types=1 );

namespace Blotout;

defined( 'ABSPATH' ) || exit;

/**
 * No event is sent (Login is not a Qinto standard event): only identify plus alias.
 */
final class Identity {

	/** Hooks sign-in, front-end sign-up and a shopper changing their own email. */
	public static function register(): void {
		Plugin::on( 'wp_login', array( self::class, 'login' ), 10, 2 );
		Plugin::on( 'user_register', array( self::class, 'registered' ) );
		Plugin::on( 'profile_update', array( self::class, 'email_changed' ), 10, 2 );
	}

	/**
	 * Queues the new identity when a signed-in user changes their own email (My account).
	 *
	 * @param int      $user_id User.
	 * @param \WP_User $before  User before the change.
	 */
	public static function email_changed( $user_id, $before ): void {
		$is_own_profile = get_current_user_id() === (int) $user_id;
		$user           = $is_own_profile ? get_userdata( (int) $user_id ) : false;
		if ( $user instanceof \WP_User && $before instanceof \WP_User && $user->user_email !== $before->user_email ) {
			Queue::remember_identity( (int) $user->ID, self::from_user( $user ) );
		}
	}

	/**
	 * Queues the signed-in user's identity.
	 *
	 * @param string   $login User login.
	 * @param \WP_User $user  User.
	 */
	public static function login( $login, $user ): void {
		if ( $user instanceof \WP_User ) {
			Queue::remember_identity( (int) $user->ID, self::from_user( $user ) );
		}
	}

	/**
	 * Queues a new account's identity only when the shopper signed up themselves (not an admin, WP-CLI or a REST import).
	 *
	 * @param int $user_id New user.
	 */
	public static function registered( $user_id ): void {
		$current_user_id = get_current_user_id();
		$is_cli          = defined( 'WP_CLI' ) && WP_CLI;
		$signed_up_self  = ! $is_cli && ( 0 === $current_user_id || (int) $user_id === $current_user_id );
		$is_admin_screen = is_admin() && ! wp_doing_ajax();
		if ( ! $signed_up_self || $is_admin_screen ) {
			return;
		}
		$user = get_userdata( (int) $user_id );
		if ( $user instanceof \WP_User ) {
			Queue::remember_identity( (int) $user->ID, self::from_user( $user ) );
		}
	}

	/**
	 * Traits from the user and their WooCommerce billing details; alias is the email then `wp:<id>`.
	 *
	 * @param \WP_User $user User.
	 * @return array{traits:array<string,string>,alias:array<int,string>}
	 */
	public static function from_user( \WP_User $user ): array {
		$meta    = static function ( string $key ) use ( $user ): string {
			return (string) get_user_meta( (int) $user->ID, $key, true );
		};
		$traits  = array(
			'email'       => (string) $user->user_email,
			'phone'       => $meta( 'billing_phone' ),
			'first_name'  => '' !== $meta( 'first_name' ) ? $meta( 'first_name' ) : $meta( 'billing_first_name' ),
			'last_name'   => '' !== $meta( 'last_name' ) ? $meta( 'last_name' ) : $meta( 'billing_last_name' ),
			'city'        => $meta( 'billing_city' ),
			'state'       => $meta( 'billing_state' ),
			'country'     => $meta( 'billing_country' ),
			'postal_code' => $meta( 'billing_postcode' ),
		);
		$aliases = array( $traits['email'], 'wp:' . $user->ID );

		return array(
			'traits' => array_filter( $traits, 'strlen' ),
			'alias'  => array_values( array_filter( $aliases, 'strlen' ) ),
		);
	}

	/**
	 * Joins two identities: later traits win, aliases are kept in order without repeats.
	 *
	 * @param array<string,mixed>|null $first  Identity.
	 * @param array<string,mixed>|null $second Identity.
	 * @return array<string,mixed>|null
	 */
	public static function merge( ?array $first, ?array $second ): ?array {
		if ( null === $first || null === $second ) {
			return $first ?? $second;
		}

		$traits  = array_merge( (array) ( $first['traits'] ?? array() ), (array) ( $second['traits'] ?? array() ) );
		$aliases = array_merge( (array) ( $first['alias'] ?? array() ), (array) ( $second['alias'] ?? array() ) );

		return array(
			'traits' => $traits,
			'alias'  => array_values( array_unique( $aliases ) ),
		);
	}
}
