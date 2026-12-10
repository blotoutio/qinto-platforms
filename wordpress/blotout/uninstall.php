<?php
/**
 * Removes everything the plugin stored.
 *
 * @package Blotout
 */

declare( strict_types=1 );

if ( ! defined( 'WP_UNINSTALL_PLUGIN' ) ) {
	exit;
}

$blotout_sites = is_multisite() ? get_sites(
	array(
		'fields' => 'ids',
		'number' => 0,
	)
) : array( 0 );
foreach ( $blotout_sites as $blotout_site ) {
	if ( $blotout_site ) {
		switch_to_blog( (int) $blotout_site );
	}
	foreach ( array( 'blotout_domain', 'blotout_enabled', 'blotout_consent', 'blotout_header_script' ) as $blotout_option ) {
		delete_option( $blotout_option );
	}
	// Pending identities are per-site user options.
	delete_metadata( 'user', 0, $GLOBALS['wpdb']->get_blog_prefix() . 'blotout_pending_identity', '', true );
	if ( $blotout_site ) {
		restore_current_blog();
	}
}
