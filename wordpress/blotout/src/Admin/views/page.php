<?php
/**
 * The Blotout settings screen.
 *
 * @package Blotout
 */

defined( 'ABSPATH' ) || exit;

use Blotout\Admin\SettingsPage;
use Blotout\Options;

$blotout_domain  = Options::domain();
$blotout_enabled = '' === $blotout_domain || Options::enabled();
$blotout_status  = SettingsPage::status();
$blotout_can_js  = current_user_can( 'unfiltered_html' );
$blotout_invalid = array() !== get_settings_errors( Options::DOMAIN );
$blotout_events  = array(
	array( 'PageView', false, __( 'Every page', 'blotout' ) ),
	array( 'ViewContent', true, __( 'A product page', 'blotout' ) ),
	array( 'AddToCart / RemoveFromCart', true, __( 'Any cart change: buttons, product page, cart page, block cart', 'blotout' ) ),
	array( 'InitiateCheckout', true, __( 'Opening the checkout', 'blotout' ) ),
	array( 'AddShippingInfo / AddPaymentInfo', true, __( 'Choosing shipping and payment at checkout', 'blotout' ) ),
	array( 'Purchase', true, __( 'Order received page, once per order', 'blotout' ) ),
	array( 'Search', false, __( 'A search results page', 'blotout' ) ),
	array( 'Subscribe', false, __( 'A newsletter form or a Klaviyo / Wisepops popup is submitted', 'blotout' ) ),
	array( 'Lead', false, __( 'A contact form is sent (Contact Form 7, WPForms, Gravity Forms, Fluent Forms)', 'blotout' ) ),
);
?>
<div class="wrap blotout">
	<h1 class="blotout-title">
		<span class="blotout-logo" aria-hidden="true">B</span>
		<?php esc_html_e( 'Blotout', 'blotout' ); ?>
		<span id="blotout-badge" class="blotout-badge blotout-badge--<?php echo esc_attr( $blotout_status[0] ); ?>"><?php echo esc_html( $blotout_status[1] ); ?></span>
	</h1>
	<?php settings_errors(); ?>
	<?php if ( '' !== $blotout_domain && ! Options::enabled() ) : ?>
		<div class="notice notice-warning inline"><p><?php esc_html_e( 'Tracking is off. Nothing is sent until you turn it back on.', 'blotout' ); ?></p></div>
	<?php endif; ?>

	<form class="blotout-card" method="post" action="options.php">
		<?php settings_fields( SettingsPage::GROUP ); ?>
		<table class="form-table" role="presentation">
			<tr>
				<th scope="row"><label for="blotout-domain"><?php esc_html_e( 'First-party domain', 'blotout' ); ?></label></th>
				<td>
					<input type="text" id="blotout-domain" name="<?php echo esc_attr( Options::DOMAIN ); ?>" class="regular-text<?php echo $blotout_invalid ? ' blotout-invalid' : ''; ?>" value="<?php echo esc_attr( $blotout_domain ); ?>" placeholder="data.yourstore.com" spellcheck="false" autocomplete="off" aria-describedby="blotout-domain-help"<?php echo $blotout_invalid ? ' aria-invalid="true"' : ''; ?><?php echo $blotout_can_js ? '' : ' readonly'; ?>>
					<span id="blotout-check" class="blotout-check" role="status"></span>
					<p class="description" id="blotout-domain-help">
						<?php
						/* translators: %s: https:// */
						printf( esc_html__( "Copy it from your site's page in the Blotout Platform. %s is optional.", 'blotout' ), '<code>https://</code>' );
						if ( ! $blotout_can_js ) {
							echo ' ' . esc_html__( 'Only administrators who can post unfiltered HTML can change the domain.', 'blotout' );
						}
						?>
					</p>
					<p class="description">
						<?php
						/* translators: 1: truid, 2: Recover visitors with your own cookie */
						printf( esc_html__( 'Then, in the Blotout Platform, open your site\'s Settings > Capturing data and enter %1$s under %2$s, so returning visitors are recognised.', 'blotout' ), '<code>truid</code>', '<em>' . esc_html__( 'Recover visitors with your own cookie', 'blotout' ) . '</em>' );
						echo ' ';
						/* translators: %s: Page load */
						printf( esc_html__( 'Leave %s off on that page: the plugin sends PageView itself, so turning it on counts each page twice.', 'blotout' ), '<em>' . esc_html__( 'Page load', 'blotout' ) . '</em>' );
						?>
					</p>
					<p><button type="button" class="button" id="blotout-check-button"><?php esc_html_e( 'Check connection', 'blotout' ); ?></button></p>
				</td>
			</tr>
			<tr>
				<th scope="row"><?php esc_html_e( 'Tracking', 'blotout' ); ?></th>
				<td>
					<input type="hidden" name="<?php echo esc_attr( Options::ENABLED ); ?>" value="0">
					<label class="blotout-toggle">
						<input type="checkbox" id="blotout-enabled" name="<?php echo esc_attr( Options::ENABLED ); ?>" value="1" <?php checked( $blotout_enabled ); ?>>
						<span class="blotout-toggle__track" aria-hidden="true"></span>
						<span id="blotout-enabled-label"><?php echo $blotout_enabled ? esc_html__( 'On', 'blotout' ) : esc_html__( 'Off', 'blotout' ); ?></span>
					</label>
					<p class="description"><?php esc_html_e( 'Off stops all tracking on your site and keeps your domain, so you can turn it back on without re-entering it.', 'blotout' ); ?></p>
				</td>
			</tr>
			<tr>
				<th scope="row"><?php esc_html_e( 'Consent', 'blotout' ); ?></th>
				<td>
					<input type="hidden" name="<?php echo esc_attr( Options::CONSENT ); ?>" value="0">
					<label><input type="checkbox" name="<?php echo esc_attr( Options::CONSENT ); ?>" value="1" <?php checked( Options::consent() ); ?>> <?php esc_html_e( 'Wait for marketing consent', 'blotout' ); ?></label>
					<p class="description">
						<?php
						if ( function_exists( 'wp_has_consent' ) ) {
							esc_html_e( 'Your consent plugin uses the WP Consent API: Blotout loads and sends nothing until the visitor allows marketing.', 'blotout' );
						} else {
							esc_html_e( 'Applies when a consent plugin that uses the WP Consent API is active (for example Complianz, CookieYes or Blotout Consent). None is active now.', 'blotout' );
						}
						echo ' ' . esc_html__( 'Turn this off only if consent is handled elsewhere, such as the consent app on your Blotout Platform site.', 'blotout' );
						?>
					</p>
				</td>
			</tr>
			<tr>
				<th scope="row"><label for="blotout-script"><?php esc_html_e( 'Header script', 'blotout' ); ?></label></th>
				<td>
					<textarea id="blotout-script" name="<?php echo esc_attr( Options::HEADER ); ?>" class="large-text code" rows="6" spellcheck="false" placeholder="<?php esc_attr_e( '// Optional JavaScript, printed in <head> on every page. No <script> tags.', 'blotout' ); ?>"<?php echo $blotout_can_js ? '' : ' readonly'; ?>><?php echo esc_textarea( Options::header_script() ); ?></textarea>
					<p class="description">
						<?php
						if ( $blotout_can_js ) {
							/* translators: %s: <head> */
							printf( esc_html__( "Optional JavaScript added to every page's %s. Most setups need nothing here: apps you install in the Blotout Platform load on their own.", 'blotout' ), '<code>&lt;head&gt;</code>' );
						} else {
							esc_html_e( 'Only administrators who can post unfiltered HTML can change this script.', 'blotout' );
						}
						?>
					</p>
				</td>
			</tr>
		</table>
		<?php submit_button(); ?>
	</form>

	<h2><?php esc_html_e( 'What Blotout tracks', 'blotout' ); ?></h2>
	<table class="widefat striped blotout-events">
		<thead><tr><th><?php esc_html_e( 'Event', 'blotout' ); ?></th><th><?php esc_html_e( 'When', 'blotout' ); ?></th></tr></thead>
		<tbody>
		<?php foreach ( $blotout_events as $blotout_event ) : ?>
			<tr>
				<td><code><?php echo esc_html( $blotout_event[0] ); ?></code><?php echo $blotout_event[1] ? ' <span class="blotout-tag">WooCommerce</span>' : ''; ?></td>
				<td><?php echo esc_html( $blotout_event[2] ); ?></td>
			</tr>
		<?php endforeach; ?>
		</tbody>
	</table>
	<p class="description"><?php esc_html_e( 'Customer details entered at checkout, at sign-up and on orders are linked to the visitor.', 'blotout' ); ?></p>
	<p><?php esc_html_e( 'Need help?', 'blotout' ); ?> <a href="https://docs.blotout.io" target="_blank" rel="noopener noreferrer"><?php esc_html_e( 'Blotout docs', 'blotout' ); ?></a></p>
</div>
