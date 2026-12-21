<?php
/**
 * The Blotout admin page, the Plugins-row link and the one setup notice.
 *
 * @package Blotout
 */

declare( strict_types=1 );

namespace Blotout\Admin;

defined( 'ABSPATH' ) || exit;

use Blotout\Options;

/**
 * Settings API for the options; Check connection asks the domain from the server.
 */
final class SettingsPage {

	const SLUG  = 'blotout';
	const GROUP = 'blotout';
	const CHECK = 'blotout_check';

	/** The Blotout mark; WordPress recolours it to match the admin theme. */
	const MENU_ICON = 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9Ii0zIDYgMjQgMjQiPjxwYXRoIGZpbGw9ImJsYWNrIiBkPSJNMTcuNzU1OSAxMlYzMEgwVjE4SDUuOTE4OTVWMjRIMTEuODM2OVYxOEg1LjkxODk1VjEySDE3Ljc1NTlaTTUuOTE4OTUgMTJIMFY2SDUuOTE4OTVWMTJaIi8+PC9zdmc+';

	/** Hooks wp-admin. */
	public static function register(): void {
		add_action( 'admin_menu', array( self::class, 'menu' ) );
		add_action( 'admin_init', array( self::class, 'settings' ) );
		add_action( 'admin_enqueue_scripts', array( self::class, 'enqueue' ) );
		add_action( 'admin_notices', array( self::class, 'notice' ) );
		add_action( 'wp_ajax_' . self::CHECK, array( self::class, 'check' ) );
		add_filter( 'plugin_action_links_' . plugin_basename( BLOTOUT_FILE ), array( self::class, 'links' ) );
	}

	/** The settings page URL. */
	public static function url(): string {
		return admin_url( 'admin.php?page=' . self::SLUG );
	}

	/** Adds the top-level menu item. */
	public static function menu(): void {
		add_menu_page( __( 'Blotout', 'blotout' ), __( 'Blotout', 'blotout' ), 'manage_options', self::SLUG, array( self::class, 'render' ), self::MENU_ICON, 81 );
	}

	/** Registers the options. */
	public static function settings(): void {
		$fields = array(
			Options::DOMAIN  => array( 'sanitize_domain', '' ),
			Options::ENABLED => array( 'sanitize_switch', '1' ),
			Options::CONSENT => array( 'sanitize_switch', '1' ),
			Options::HEADER  => array( 'sanitize_header', '' ),
		);
		foreach ( $fields as $name => $field ) {
			register_setting(
				self::GROUP,
				$name,
				array(
					'type'              => 'string',
					'sanitize_callback' => array( Options::class, $field[0] ),
					'default'           => $field[1],
				)
			);
		}
	}

	/**
	 * Admin assets, on this page only.
	 *
	 * @param string $hook Page hook suffix.
	 */
	public static function enqueue( $hook ): void {
		if ( 'toplevel_page_' . self::SLUG !== $hook ) {
			return;
		}
		$url = plugins_url( 'assets/', BLOTOUT_FILE );
		wp_enqueue_style( 'blotout-admin', $url . 'css/blotout-admin.css', array(), BLOTOUT_VERSION );
		wp_enqueue_script( 'blotout-admin', $url . 'js/blotout-admin.js', array(), BLOTOUT_VERSION, true );
		wp_localize_script(
			'blotout-admin',
			'blotoutAdmin',
			array(
				'ajaxUrl' => admin_url( 'admin-ajax.php' ),
				'nonce'   => wp_create_nonce( self::CHECK ),
				'i18n'    => array(
					'checking'    => __( 'Checking…', 'blotout' ),
					'failed'      => __( 'The check could not run. Try again.', 'blotout' ),
					'unreachable' => __( "Can't reach domain", 'blotout' ),
					'on'          => __( 'On', 'blotout' ),
					'off'         => __( 'Off', 'blotout' ),
				),
			)
		);
	}

	/** Renders the page. */
	public static function render(): void {
		if ( current_user_can( 'manage_options' ) ) {
			include __DIR__ . '/views/page.php';
		}
	}

	/**
	 * The status badge: [modifier, label].
	 *
	 * @return array{0:string,1:string}
	 */
	public static function status(): array {
		if ( '' === Options::domain() ) {
			return array( 'unset', __( 'Not set', 'blotout' ) );
		}

		return Options::enabled() ? array( 'ok', __( 'Sending', 'blotout' ) ) : array( 'off', __( 'Off', 'blotout' ) );
	}

	/** AJAX: asks `https://<domain>/q.js` from this server and reports whether it answered. */
	public static function check(): void {
		check_ajax_referer( self::CHECK );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_send_json_error( null, 403 );
		}
		$host = Options::parse_domain( isset( $_POST['domain'] ) ? sanitize_text_field( wp_unslash( $_POST['domain'] ) ) : '' );
		if ( null === $host ) {
			wp_send_json_error( array( 'message' => Options::invalid_domain_message() ) );
		}
		$ok = self::reachable( (string) $host );
		wp_send_json_success(
			array(
				'ok'      => $ok,
				'message' => $ok
					/* translators: %s: first-party domain. */
					? sprintf( __( 'Blotout answered at %s (checked from your server).', 'blotout' ), $host )
					/* translators: %s: first-party domain. */
					: sprintf( __( "%s didn't answer. Finish the DNS step for this site in the Blotout Platform.", 'blotout' ), $host ),
			)
		);
	}

	/**
	 * Whether the loader answers on a host.
	 *
	 * @param string $host First-party host.
	 */
	public static function reachable( string $host ): bool {
		$response = wp_safe_remote_head(
			'https://' . $host . '/q.js',
			array(
				'timeout'     => 5,
				'redirection' => 2,
			)
		);
		$code     = is_wp_error( $response ) ? 0 : (int) wp_remote_retrieve_response_code( $response );

		return $code >= 200 && $code < 400;
	}

	/** One notice, on the Plugins screen only, until a domain is set. */
	public static function notice(): void {
		$screen = function_exists( 'get_current_screen' ) ? get_current_screen() : null;
		if ( ! $screen || 'plugins' !== $screen->id || '' !== Options::domain() || ! current_user_can( 'manage_options' ) ) {
			return;
		}
		printf(
			'<div class="notice notice-warning"><p><strong>%1$s</strong> %2$s <a href="%3$s">%4$s</a></p></div>',
			esc_html__( 'Blotout', 'blotout' ),
			esc_html__( 'is active but not sending yet.', 'blotout' ),
			esc_url( self::url() ),
			esc_html__( 'Add your first-party domain to start.', 'blotout' )
		);
	}

	/**
	 * Adds "Settings" to the plugin's row.
	 *
	 * @param mixed $links Row links.
	 * @return mixed
	 */
	public static function links( $links ) {
		if ( is_array( $links ) ) {
			array_unshift( $links, sprintf( '<a href="%s">%s</a>', esc_url( self::url() ), esc_html__( 'Settings', 'blotout' ) ) );
		}

		return $links;
	}
}
