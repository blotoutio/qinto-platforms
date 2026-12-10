<?php
/**
 * Qinto's loader and the merchant's header script, in `<head>`.
 *
 * @package Blotout
 */

declare( strict_types=1 );

namespace Blotout\Storefront;

defined( 'ABSPATH' ) || exit;

use Blotout\Options;
use Blotout\Plugin;

/**
 * The loader mirrors Qinto's `snippetTag(host)`; `tests/fixtures/qinto-snippet.html` pins it byte for byte.
 */
final class Snippet {

	/** Early in `<head>`, so `window.qinto` exists before other tags. */
	public static function register(): void {
		Plugin::on( 'wp_head', array( self::class, 'loader' ), 2 );
		Plugin::on( 'wp_head', array( self::class, 'header_script' ), 3 );
	}

	/** Prints the loader for the saved host; behind a WP Consent API, `blotout-core.js` runs it once marketing is allowed. */
	public static function loader(): void {
		$host = Options::domain();
		if ( '' === $host ) {
			return;
		}
		$loader = self::js( $host );
		wp_print_inline_script_tag( self::waits_for_consent() ? 'window.blotoutLoadQinto=function(){' . $loader . '};' : $loader );
	}

	/** Prints the header script; while waiting for consent, as text that `blotout-core.js` runs as a script once marketing is allowed. */
	public static function header_script(): void {
		$script = trim( Options::header_script() );
		if ( '' === $script ) {
			return;
		}
		if ( self::waits_for_consent() ) {
			$script = 'window.blotoutHeaderScript=' . wp_json_encode( $script, JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP ) . ';';
		}
		wp_print_inline_script_tag( $script );
	}

	/** Whether the store waits for marketing consent behind a WP Consent API plugin. */
	private static function waits_for_consent(): bool {
		return Options::consent() && function_exists( 'wp_has_consent' );
	}

	/**
	 * The loader's JavaScript for a host. Does nothing when `window.qinto` already exists (e.g. Blotout Consent).
	 *
	 * @param string $host First-party host, already validated.
	 */
	public static function js( string $host ): string {
		$flags = JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP;
		$stub  = implode(
			"\n",
			array(
				'new Proxy(t,{get:function(o,n){',
				'if(typeof n!="string"||n=="then"||n=="ready"||n=="config"||n in o)return o[n];',
				'return o[n]=function(){var a=arguments;var p=new Promise(function(res,rej){o.q.push([n,a,res,rej])});p.catch(function(){});return p}}})',
			)
		);

		return implode(
			"\n",
			array(
				'(function(w,d,u,g){if(g in w){var o=w[g];',
				'if(!(o&&o._q))console.error("window."+g+" is already in use");return}',
				'var t={_q:1,q:[]};',
				'Object.defineProperty(w,g,{value:' . $stub . ',writable:true,enumerable:true,configurable:true});',
				'var s=d.createElement("script");s.async=true;s.src=u;s.dataset.qintoGlobal=g;',
				'd.head.appendChild(s)})(window,document,' . wp_json_encode( 'https://' . $host . '/q.js', $flags ) . ',' . wp_json_encode( 'qinto', $flags ) . ');',
			)
		);
	}
}
