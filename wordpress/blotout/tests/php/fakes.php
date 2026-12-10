<?php
// phpcs:ignoreFile
declare( strict_types=1 );

class WP_Error {}

class WP_User {
	public $ID;
	public $user_email;
	public function __construct( int $id = 0, string $email = '' ) {
		$this->ID         = $id;
		$this->user_email = $email;
	}
}

class WP_REST_Request {
	private $headers;
	private $route;
	public function __construct( array $headers = array(), string $route = '' ) {
		$this->headers = $headers;
		$this->route   = $route;
	}
	public function get_header( $key ) {
		return $this->headers[ $key ] ?? null;
	}
	public function get_route() {
		return $this->route;
	}
}

class WP_REST_Response {
	public $data;
	public $status;
	public $headers = array();
	public function __construct( $data = null, $status = 200 ) {
		$this->data   = $data;
		$this->status = $status;
	}
	public function set_headers( $headers ) {
		$this->headers = $headers;
	}
}

class WC_Coupon {
	public static $types = array();
	private $code;
	public function __construct( $code ) {
		$this->code = $code;
	}
	public function get_id() {
		return isset( self::$types[ $this->code ] ) ? 7 : 0;
	}
	public function get_discount_type() {
		return self::$types[ $this->code ] ?? 'fixed_cart';
	}
}

/** A product or variation with just what the plugin reads. */
class FakeProduct {
	public $id;
	public $parent_id;
	public $price;
	public $sku;
	public $name;
	public function __construct( int $id, float $price, string $name = 'Shirt', string $sku = '', int $parent_id = 0 ) {
		$this->id        = $id;
		$this->price     = $price;
		$this->name      = $name;
		$this->sku       = $sku;
		$this->parent_id = $parent_id;
	}
	public function is_type( $type ) {
		return 'variation' === $type && $this->parent_id > 0;
	}
	public function get_id() { return $this->id; }
	public function get_parent_id() { return $this->parent_id; }
	public function get_sku() { return $this->sku; }
	public function get_name() { return $this->name; }
	public function get_image_id() { return 0; }
	public function get_permalink() { return 'https://shop.example.com/p/' . $this->id; }
}

class FakeCart {
	public $items = array();
	public $total = 0.0;
	public function get_cart() { return $this->items; }
	public function get_total( $context = 'view' ) { return $this->total; }
	public function is_empty() { return array() === $this->items; }
	public function set( FakeProduct $product, int $qty, array $variation = array() ) {
		$key                 = $product->id . md5( serialize( $variation ) );
		$this->items[ $key ] = array(
			'product_id'   => $product->parent_id ?: $product->id,
			'variation_id' => $product->parent_id ? $product->id : 0,
			'variation'    => $variation,
			'quantity'     => $qty,
			'data'         => $product,
		);
		if ( $qty <= 0 ) {
			unset( $this->items[ $key ] );
		}
	}
}

class FakeSession {
	public $data = array();
	public $active;
	public function __construct( bool $active = true ) {
		$this->active = $active;
	}
	public function has_session() { return $this->active; }
	public function get_customer_id() { return 'guest-1'; }
	public function get( $key ) { return $this->data[ $key ] ?? null; }
	public function set( $key, $value ) { $this->data[ $key ] = $value; }
}

class FakeOrderItem {
	public $product;
	public $qty;
	public $subtotal;
	public function __construct( ?FakeProduct $product, int $qty, float $subtotal ) {
		$this->product  = $product;
		$this->qty      = $qty;
		$this->subtotal = $subtotal;
	}
	public function get_product() { return $this->product; }
	public function get_product_id() { return $this->product ? ( $this->product->parent_id ?: $this->product->id ) : 99; }
	public function get_variation_id() { return $this->product && $this->product->parent_id ? $this->product->id : 0; }
	public function get_quantity() { return $this->qty; }
	public function get_name() { return $this->product ? $this->product->name : 'Deleted'; }
}

class FakeCouponItem {
	public $code;
	public $discount;
	public function __construct( string $code, float $discount ) {
		$this->code     = $code;
		$this->discount = $discount;
	}
	public function get_code() { return $this->code; }
	public function get_discount() { return $this->discount; }
}

class FakeOrder {
	public $id = 123;
	public $key = 'wc_order_abc';
	public $status = 'processing';
	public $items = array();
	public $coupons = array();
	public $billing = array( 'email' => 'ana@example.com', 'phone' => '021 555 0199', 'first_name' => 'Ana', 'country' => 'NZ' );
	public $last_incl = null;
	public function get_id() { return $this->id; }
	public function get_order_key() { return $this->key; }
	public function has_status( $statuses ) { return in_array( $this->status, (array) $statuses, true ); }
	public function get_currency() { return 'JPY'; }
	public function get_total() { return 1234.4; }
	public function get_subtotal() { return 1100; }
	public function get_total_tax() { return 110.2; }
	public function get_shipping_total() { return 500; }
	public function get_items( $type = 'line_item' ) { return 'coupon' === $type ? $this->coupons : $this->items; }
	public function get_item_subtotal( $item, $incl = false, $round = true ) {
		$this->last_incl = $incl;
		return $item->subtotal / max( 1, $item->qty ) * ( $incl ? 1.1 : 1 );
	}
	public function __call( $name, $args ) {
		$field = substr( $name, strlen( 'get_billing_' ) );
		return $this->billing[ $field ] ?? '';
	}
}
