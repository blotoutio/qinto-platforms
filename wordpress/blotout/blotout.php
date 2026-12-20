<?php
/**
 * Plugin Name:          Blotout
 * Plugin URI:           https://blotout.io
 * Description:          Sends your WordPress and WooCommerce events to Blotout from your own first-party domain.
 * Version:              1.0.0
 * Requires at least:    6.3
 * Requires PHP:         7.4
 * Author:               Blotout
 * Author URI:           https://blotout.io
 * License:              GPL-2.0-or-later
 * License URI:          https://www.gnu.org/licenses/gpl-2.0.html
 * Text Domain:          blotout
 * WC requires at least: 8.2
 * WC tested up to:      10.1
 *
 * @package Blotout
 */

declare( strict_types=1 );

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

define( 'BLOTOUT_VERSION', '1.0.0' );
define( 'BLOTOUT_FILE', __FILE__ );

require_once __DIR__ . '/src/autoload.php';

\Blotout\Plugin::boot();
