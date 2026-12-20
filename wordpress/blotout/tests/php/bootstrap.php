<?php
/**
 * PHPUnit bootstrap: Composer autoload, plugin constants, a few WordPress and WooCommerce stand-ins. No WordPress.
 *
 * @package Blotout
 */

declare( strict_types=1 );

require_once dirname( __DIR__, 2 ) . '/vendor/autoload.php';
require_once __DIR__ . '/fakes.php';

define( 'ABSPATH', '/tmp/wordpress/' );
define( 'ARRAY_A', 'ARRAY_A' );
define( 'BLOTOUT_VERSION', '1.0.0' );
define( 'BLOTOUT_FILE', '/srv/wp-content/plugins/blotout/blotout.php' );
