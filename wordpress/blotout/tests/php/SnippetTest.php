<?php
declare( strict_types=1 );

namespace Blotout\Tests;

use Blotout\Storefront\Snippet;
use Brain\Monkey\Functions;

final class SnippetTest extends TestCase {

	protected function setUp(): void {
		parent::setUp();
		Functions\when( 'wp_print_inline_script_tag' )->alias(
			static function ( $data ) {
				echo "<script>\n" . trim( $data, "\n\r " ) . "\n</script>\n";
			}
		);
	}

	public function test_loader_matches_qintos_own_snippet_tag(): void {
		$this->configure( 'cdn.example.com' );

		$this->assertSame( file_get_contents( dirname( __DIR__ ) . '/fixtures/qinto-snippet.html' ), $this->printed( array( Snippet::class, 'loader' ) ) );
	}

	public function test_loader_prints_only_a_valid_host(): void {
		$this->configure( 'x.com"});alert(1);//' );

		$this->assertSame( '', $this->printed( array( Snippet::class, 'loader' ) ) );
	}

	public function test_header_script_is_printed_when_set(): void {
		$this->options['blotout_header_script'] = 'window.dataLayer = [];';

		$this->assertSame( "<script>\nwindow.dataLayer = [];\n</script>\n", $this->printed( array( Snippet::class, 'header_script' ) ) );
	}

	public function test_header_script_never_prints_a_closing_tag_or_nothing(): void {
		$this->options['blotout_header_script'] = 'a();</ScRiPt><script>b()';
		$this->assertSame( '', $this->printed( array( Snippet::class, 'header_script' ) ) );

		$this->options['blotout_header_script'] = "  \n";
		$this->assertSame( '', $this->printed( array( Snippet::class, 'header_script' ) ) );
	}

	public function test_header_script_never_prints_a_saved_html_comment_opener(): void {
		$this->options['blotout_header_script'] = '<!--<script>a()';

		$this->assertSame( '', $this->printed( array( Snippet::class, 'header_script' ) ) );
	}

	/**
	 * A WP Consent API plugin defines wp_has_consent for good, so this runs in its own process.
	 *
	 * @runInSeparateProcess
	 * @preserveGlobalState disabled
	 */
	public function test_loader_waits_for_blotout_js_behind_a_consent_api_unless_switched_off(): void {
		Functions\when( 'wp_has_consent' )->justReturn( false );
		$this->configure( 'cdn.example.com' );
		$plain = trim( file_get_contents( dirname( __DIR__ ) . '/fixtures/qinto-snippet.html' ) );
		$inner = substr( $plain, strlen( "<script>\n" ), -strlen( "\n</script>" ) );

		$this->assertSame( "<script>\nwindow.blotoutLoadQinto=function(){" . $inner . "};\n</script>\n", $this->printed( array( Snippet::class, 'loader' ) ) );

		$this->options['blotout_consent'] = '0';
		$this->assertSame( $plain . "\n", $this->printed( array( Snippet::class, 'loader' ) ) );
	}

	/**
	 * @runInSeparateProcess
	 * @preserveGlobalState disabled
	 */
	public function test_header_script_waits_as_text_behind_a_consent_api_unless_switched_off(): void {
		Functions\when( 'wp_has_consent' )->justReturn( false );
		$this->options['blotout_header_script'] = 'var a = "x/y" && 1 < 2;';

		$this->assertSame( "<script>\nwindow.blotoutHeaderScript=\"var a = \\\"x/y\\\" \\u0026\\u0026 1 \\u003C 2;\";\n</script>\n", $this->printed( array( Snippet::class, 'header_script' ) ) );

		$this->options['blotout_consent'] = '0';
		$this->assertSame( "<script>\nvar a = \"x/y\" && 1 < 2;\n</script>\n", $this->printed( array( Snippet::class, 'header_script' ) ) );
	}
}
