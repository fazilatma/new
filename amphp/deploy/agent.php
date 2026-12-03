<?php
/**
 * Plugin Name: Scraper & Auto Shop Pro
 * Plugin URI: https://github.com/fazilatma/amphp
 * Description: افزونه جامع اسکرپر، استخراج هوشمند محصولات، همگام‌ساز ووکامرس و باسلام، همراه با ظاهر مدرن و جذاب برای فروشگاه، سربرگ و منوهای لوکس، تعدیل قیمت خودکار و جایگزینی مستقیم محصولات ووکامرس
 * Version: 13.3.48
 * Author: Fazilatma
 * Text Domain: scraper-auto-shop
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit; // Silence is golden.
}

if ( ! class_exists( 'Scraper_Auto_Shop_Plugin' ) ) :

/**
 * Main Scraper & Auto Shop Plugin Class.
 */
class Scraper_Auto_Shop_Plugin {

	/**
	 * Plugin options database key.
	 */
	const OPTION_NAME = 'scraper_auto_shop_settings';

	/**
	 * Plugin version (kept in sync with the file header).
	 */
	const VERSION = '13.3.48';

	/**
	 * Option that keeps the last settings changes made through the REST endpoint.
	 */
	const SETTINGS_AUDIT_OPTION = 'scraper_shop_settings_audit';

	/**
	 * Get default settings for the plugin.
	 *
	 * @return array
	 */
	public static function get_default_settings() {
		return array(
			// Storefront Dual Controls (4-State System)
			'enable_shop_takeover'        => true, // تیک ۱: قالب و ظاهر مدرن با هدر و منوی اختصاصی
			'enable_scraped_products'     => true, // سازگاری عقب‌رو (true = اسکرپر یا ادغام)
			'catalog_source'              => 'scraper', // scraper | woocommerce | merge
			'catalog_merge_prefer'        => 'scraper', // scraper | woocommerce | keep_both
			'takeover_front_page'         => true, // v13.3.32: صفحه نخست هم ویترین React
			'enable_native_wp_template'   => true, // قالب بومی فقط برای برگهٔ پشتیبان (نه ویترین اصلی React)
			'native_fallback_page_id'     => 0, // برگه پشتیبان فروشگاه (جدا از فروشگاه اصلی)
			'enable_404_shop_redirect'    => true, // ریدایرکت 404 به صفحه پشتیبان
			'set_wc_shop_to_fallback'     => false, // v13.3.32: پیش‌فرض خاموش — پشتیبان جای ویترین React را نگیرد
			'auto_create_fallback_page'   => true, // ساخت خودکار برگه پشتیبان
			'replace_site_header'         => true, // حذف کامل هدر و منوی قالب وردپرس
			'show_top_bar'                => true,
			'top_bar_notice'              => 'تخفیف ویژه امروز: ارسال رایگان برای سفارش‌های بالای ۴۰۰ هزار تومان! 🚚',
			'contact_phone'               => '۰۲۱-۱۲۳۴۵۶۷۸',
			'support_hours'               => 'پاسخگویی ۹ الی ۲۲',
			'shop_title'                  => 'فروشگاه آنلاین نوآوران',
			'shop_subtitle'               => 'تنوع بی‌نظیر کالاها با تضمین اصالت، سلامت فیزیکی و ارسال سریع به سراسر کشور',
			'accent_color'                => '#2563eb',
			'default_column_layout'       => '1', // '1' column default
			'products_per_page'           => 20, // 20 items per page
			'show_features_banner'        => true,
			'show_animated_stats'         => true, // نمایش شماره‌های جذاب انیمیشن‌دار در صفحه فروشگاه
			'show_special_badge'          => true,
			'show_product_updated_time'  => true, // v13.3.47: نمایش آخرین زمان به‌روزرسانی در کارت کالای ویترین
			'free_shipping_threshold'     => 400000,

			// Storefront Template & Color Presets
			'store_template'              => 'digikala', // digikala, snappshop, basalam, torob, digistyle, technolife, modern, midnight, minimal, bazaar, boutique, native-wp
			'store_palette'               => 'digikala-red', // digikala-red, snapp-green, basalam-coral, torob-red, digistyle-rose, technolife-blue, royal-blue, luxury-purple, amber-gold, persian-turquoise, midnight-ink, forest, sunset
			'auto_convert_rial'           => true,

			// Custom checkout page (React) — toggle + field controls
			'enable_custom_checkout'      => true,
			'checkout_title'              => 'تسویه حساب امن',
			'checkout_note'               => 'پس از ثبت سفارش، به درگاه پرداخت هدایت می‌شوید یا با شما تماس گرفته می‌شود.',
			'checkout_require_login'      => false,
			'checkout_field_name'         => true,
			'checkout_field_name_req'     => true,
			'checkout_field_phone'        => true,
			'checkout_field_phone_req'    => true,
			'checkout_field_email'        => true,
			'checkout_field_email_req'    => false,
			'checkout_field_province'     => true,
			'checkout_field_province_req' => true,
			'checkout_field_city'         => true,
			'checkout_field_city_req'     => true,
			'checkout_field_address'      => true,
			'checkout_field_address_req'  => true,
			'checkout_field_postal'       => true,
			'checkout_field_postal_req'   => false,
			'checkout_field_notes'        => true,
			'checkout_field_notes_req'    => false,
			'checkout_show_gateways'      => true,
			'checkout_cod_label'          => 'پرداخت در محل (COD)',
			'checkout_success_msg'        => 'سفارش شما با موفقیت ثبت شد. از خریدتان سپاسگزاریم!',
			'checkout_show_shipping'      => true,
			'checkout_show_map'           => true,
			'neshan_api_key'              => '',
			'shipping_origin_city'        => 'تهران',
			'shipping_origin_lat'         => '35.6892',
			'shipping_origin_lng'         => '51.3890',
			'post_shipping_enabled'       => true,
			'chapar_shipping_enabled'     => true,
			'tipax_shipping_enabled'      => true,
			'post_api_token'              => '',
			'chapar_api_token'            => '',
			'tipax_api_token'             => '',
			'shipping_base_post'          => 45000,
			'shipping_base_chapar'        => 65000,
			'shipping_base_tipax'         => 75000,
			'shipping_per_kg'             => 12000,
			'enable_ai_product_images'    => true,
			'ai_image_batch_size'         => 8,
			'ai_image_sideload'           => true,
			'ai_image_search_lang'        => 'fa',
			'enable_google_image_search'  => true,
			'google_cse_api_key'          => '',
			'google_cse_cx'               => '',

			// Pricing & Profit
			'price_markup_percent'        => 20,
			'price_fixed_add'             => 0,
			'price_rounding'              => '1000', // none, 1000, 10000
			'currency_symbol'             => 'تومان',
			'default_fallback_price'      => 150000, // Fallback base price
			'fallback_price_behavior'     => 'use_fallback', // 'use_fallback' or 'call_for_price'

			// Support Chat Settings & Themes
			'enable_support_chat'         => true,
			'chat_theme'                  => 'royal-blue', // 12 themes available
			'chat_button_style'           => 'pill-label', // 6 button designs
			'chat_button_position'        => 'left', // 'left' or 'right'
			'chat_window_title'           => 'پشتیبانی آنلاین فروشگاه',
			'chat_welcome_message'        => 'سلام! خوش آمدید 👋 هرگونه سوالی درباره کالاها، قیمت‌ها یا ثبت سفارش دارید بنویسید تا همکاران ما سریعاً پاسخ دهند.',
			'chat_field_name_enable'      => true,
			'chat_field_name_required'    => false,
			'chat_field_phone_enable'     => true,
			'chat_field_phone_required'   => false,
			'chat_field_email_enable'     => true,
			'chat_field_email_required'   => false,
			'chat_field_subject_enable'   => false,
			'chat_field_subject_required' => false,

			// AI & Human Admin Coordination
			'ai_coordination_mode'        => 'ai_first', // 'ai_first', 'ai_copilot', 'human_only', 'ai_only'
			'ai_support_name'             => 'پشتیبان هوشمند فروشگاه',
			'ai_system_prompt'            => 'شما پشتیبان صمیمی، محترم و متخصص فروشگاه آنلاین هستید. بر اساس مشخصات محصولات به مشتریان در خرید و انتخاب کالا کمک کنید. در صورت نیاز به بررسی شماره فاکتور یا پیگیری سفارش، اطمینان دهید که شماره تماس مشتری ثبت شده و کارشناسان سریعاً تماس خواهند گرفت.',
			'ai_provider'                 => 'auto', // 'auto' (from scraper connections.json), 'openai', 'gemini'
			'ai_api_key'                  => '',
			'ai_model'                    => '',

			// Messengers
			'bale_token'                  => '',
			'bale_chat_id'                => '',
			'telegram_token'              => '',
			'telegram_chat_id'            => '',
			'rubika_token'                => '',
			'rubika_chat_id'              => '',

			// WordPress Internal Cron (WP-Cron) Integration
			'enable_wp_cron_sync'         => true,
			'wp_cron_interval'            => 'every_30_mins',

			// Store Title Typography & Font
			'shop_title_font'             => 'vazirmatn', // vazirmatn, iranyekan, dana, yekanbakh, shabnam, sahel, iransans, morabba, parastoo, system, custom
			'shop_title_custom_font'      => '',
			'shop_title_font_size'        => 'normal', // small, normal, large, xlarge
			'shop_title_font_weight'      => '900', // 500, 700, 800, 900
			'sticky_header'               => true, // هدر و منوی چسبان به بالا

			// Store Analytics & Funnel Messenger Notifications
			'notif_event_site_visit'      => false,
			'notif_event_product_view'    => false,
			'notif_event_add_to_cart'     => true,
			'notif_event_checkout_step'   => true,
			'notif_event_order_placed'    => true,

			// Analytics data source: internal (plugin funnel), wordpress (WP/Woo core), hybrid (merge both)
			'analytics_source'            => 'hybrid',

			// Suppress other plugins' ads, upsells and nag notices in wp-admin
			'hide_admin_nags'             => true,
		);
	}

	/**
	 * Get active settings merged with defaults safely.
	 *
	 * @return array
	 */
	public static function get_settings() {
		$defaults = self::get_default_settings();
		$opts     = get_option( self::OPTION_NAME, $defaults );

		if ( ! is_array( $opts ) ) {
			$opts = $defaults;
		} else {
			$opts = array_merge( $defaults, $opts );
		}

		/* v13.3.8: فونت سراسری از connections.json (انتخاب اسکرپر) اولویت دارد */
		try {
			$cn = self::get_scraper_connections();
			if ( is_array( $cn ) ) {
				$fk = trim( (string) ( $cn['ui_font'] ?? $cn['app_font'] ?? '' ) );
				if ( $fk !== '' ) {
					$opts['shop_title_font'] = $fk;
					$opts['app_font']        = $fk;
				}
			}
		} catch ( \Throwable $e ) {
			// ignore
		}

		/* v13.3.32: ویترین React روی دامنهٔ اصلی (صفحهٔ خانه) — نه فقط /shop یا ?amphp_shop=1 */
		if ( ! empty( $opts['enable_shop_takeover'] ) ) {
			$opts['takeover_front_page'] = true;
		}

		return $opts;
	}

	/**
	 * Activation hook callback.
	 */
	public static function on_activate() {
		try {
			$opts = get_option( self::OPTION_NAME, false );
			if ( false === $opts || ! is_array( $opts ) ) {
				update_option( self::OPTION_NAME, self::get_default_settings() );
			}
			// v13.3.17: ensure native fallback shop page + optional WC shop mapping
			self::ensure_fallback_shop_page( false );
			self::maybe_detach_fallback_from_primary_shop();
			flush_rewrite_rules( false );
		} catch ( \Throwable $e ) {
			wp_die( 'Activation Error: ' . esc_html( $e->getMessage() ) );
		}
	}

	/**
	 * Deactivation hook callback.
	 * Flushes rewrite rules and cached transients so WordPress and WooCommerce
	 * immediately and cleanly revert to their original state without lingering filters.
	 */
	public static function on_deactivate() {
		wp_clear_scheduled_hook( 'scraper_auto_shop_cron_sync' );
		wp_clear_scheduled_hook( self::GITHUB_UPDATE_HOOK );
		delete_transient( 'scraper_shop_cached_products' );
		wp_cache_flush();
	}

	/**
	 * Initialize plugin hooks.
	 */
	public static function init() {
		// Admin menu
		add_action( 'admin_menu', array( __CLASS__, 'register_admin_menus' ) );
		add_action( 'rest_api_init', array( __CLASS__, 'register_diagnostic_routes' ) );
		add_action( 'rest_api_init', array( __CLASS__, 'register_torob_profile_route' ) );
		add_action( 'rest_api_init', array( __CLASS__, 'register_wc_cleanup_routes' ) );
		add_action( 'rest_api_init', array( __CLASS__, 'register_settings_routes' ) );
		add_action( 'rest_api_init', array( __CLASS__, 'register_update_routes' ) );
		add_action( 'init', array( __CLASS__, 'github_update_schedule' ) );
		add_action( self::GITHUB_UPDATE_HOOK, array( __CLASS__, 'github_update_run' ) );
		add_action( 'admin_post_amphp_github_update', array( __CLASS__, 'github_update_admin_save' ) );

		// Shortcodes for modern shop
		add_shortcode( 'scraped_shop', array( __CLASS__, 'render_shop_shortcode' ) );
		add_shortcode( 'modern_shop', array( __CLASS__, 'render_shop_shortcode' ) );

		// WooCommerce shop page takeover
		add_filter( 'template_include', array( __CLASS__, 'maybe_takeover_shop_template' ), 99 );
		// Register page templates from plugin + 404 → fallback shop redirect
		add_filter( 'theme_page_templates', array( __CLASS__, 'register_native_page_templates' ) );
		add_filter( 'template_include', array( __CLASS__, 'maybe_load_native_page_template' ), 98 );
		add_action( 'template_redirect', array( __CLASS__, 'maybe_recover_storefront_home_404' ), 4 );
		add_action( 'template_redirect', array( __CLASS__, 'maybe_redirect_404_to_fallback_shop' ), 5 );
		// A missing front controller makes the web server answer before WordPress runs; repair it on any request.
		add_action( 'init', array( __CLASS__, 'maybe_restore_front_controller' ), 1 );
		add_action( 'admin_notices', array( __CLASS__, 'maybe_print_front_controller_notice' ) );
		add_action( 'admin_init', array( __CLASS__, 'maybe_ensure_fallback_shop_page' ), 20 );
		add_action( 'admin_init', array( __CLASS__, 'maybe_detach_fallback_from_primary_shop' ), 25 );
		add_action( 'admin_head', array( __CLASS__, 'amphp_admin_sticky_assets' ) );
		add_action( 'template_redirect', array( __CLASS__, 'maybe_detach_fallback_from_primary_shop' ), 1 );
		add_action( 'wp_footer', array( __CLASS__, 'maybe_print_native_support_chat' ), 50 );
		add_action( 'wp_footer', array( __CLASS__, 'print_native_visit_tracker' ), 90 );
		add_action( 'wp_ajax_scraper_ensure_fallback_shop', array( __CLASS__, 'ajax_ensure_fallback_shop' ) );
		add_action( 'wp_ajax_scraper_autosave_settings', array( __CLASS__, 'ajax_autosave_settings' ) );

		// Serve storefront JS/CSS via PHP (works even if static files blocked or not yet synced)
		add_action( 'init', array( __CLASS__, 'maybe_serve_storefront_version' ), 0 );
		add_action( 'init', array( __CLASS__, 'maybe_serve_storefront_asset' ), 0 );

		// Complete suppression of legacy WordPress theme header & menu when custom storefront is enabled
		add_action( 'wp_head', array( __CLASS__, 'inject_custom_header_suppression_css' ), 1 );
		// The theme-backed homepage needs the same site-name signals as the bare storefront.
		add_action( 'wp_head', array( __CLASS__, 'print_home_site_name_schema' ), 5 );
		add_filter( 'pre_get_document_title', array( __CLASS__, 'filter_home_document_title' ), 100 );

		// AJAX actions for syncing to WooCommerce
		add_action( 'wp_ajax_scraper_sync_to_woo', array( __CLASS__, 'ajax_sync_to_woo' ) );
		add_action( 'wp_ajax_amphp_wc_cleanup_list', array( __CLASS__, 'ajax_wc_cleanup_list' ) );
		add_action( 'wp_ajax_amphp_wc_cleanup_start', array( __CLASS__, 'ajax_wc_cleanup_start' ) );
		add_action( 'wp_ajax_amphp_wc_cleanup_batch', array( __CLASS__, 'ajax_wc_cleanup_batch' ) );
		add_action( 'wp_ajax_scraper_direct_sync_progress', array( __CLASS__, 'ajax_direct_sync_progress' ) );
		add_action( 'wp_ajax_scraper_test_woo_direct', array( __CLASS__, 'ajax_test_woo_direct' ) );
		add_action( 'wp_ajax_scraper_enable_woo_direct', array( __CLASS__, 'ajax_enable_woo_direct' ) );
		/* v13.3.33 / v10.115: جدول مقایسه نظیر‌به‌نظیر در پنل افزونه */
		add_action( 'wp_ajax_scraper_sync_matrix_start', array( __CLASS__, 'ajax_sync_matrix_start' ) );
		add_action( 'wp_ajax_scraper_sync_matrix_status', array( __CLASS__, 'ajax_sync_matrix_status' ) );
		add_action( 'wp_ajax_scraper_sync_matrix', array( __CLASS__, 'ajax_sync_matrix' ) );
		add_action( 'wp_ajax_scraper_sync_matrix_fix_start', array( __CLASS__, 'ajax_sync_matrix_fix_start' ) );
		add_action( 'wp_ajax_scraper_sync_matrix_fix_status', array( __CLASS__, 'ajax_sync_matrix_fix_status' ) );
		add_action( 'wp_ajax_scraper_sync_matrix_fix_stop', array( __CLASS__, 'ajax_sync_matrix_fix_stop' ) );

		// Support chat AJAX endpoints (Customer & AI thread)
		add_action( 'wp_ajax_submit_support_chat', array( __CLASS__, 'ajax_submit_support_chat' ) );
		add_action( 'wp_ajax_nopriv_submit_support_chat', array( __CLASS__, 'ajax_submit_support_chat' ) );
		add_action( 'wp_ajax_scraper_submit_support_chat', array( __CLASS__, 'ajax_submit_support_chat' ) );
		add_action( 'wp_ajax_nopriv_scraper_submit_support_chat', array( __CLASS__, 'ajax_submit_support_chat' ) );
		add_action( 'wp_ajax_scraper_customer_get_thread', array( __CLASS__, 'ajax_customer_get_thread' ) );
		add_action( 'wp_ajax_nopriv_scraper_customer_get_thread', array( __CLASS__, 'ajax_customer_get_thread' ) );

		// Admin Live Chat Reply Desk endpoints
		add_action( 'wp_ajax_scraper_admin_send_chat_reply', array( __CLASS__, 'ajax_admin_send_chat_reply' ) );
		add_action( 'wp_ajax_scraper_admin_get_thread', array( __CLASS__, 'ajax_admin_get_thread' ) );
		add_action( 'wp_ajax_scraper_admin_delete_thread', array( __CLASS__, 'ajax_admin_delete_thread' ) );

		// Messenger test
		add_action( 'wp_ajax_test_support_messengers', array( __CLASS__, 'ajax_test_support_messengers' ) );

		// Live AI chat test endpoint
		add_action( 'wp_ajax_scraper_test_ai_chat', array( __CLASS__, 'ajax_test_ai_chat' ) );
		add_action( 'wp_ajax_scraper_compare_ai_candidates', array( __CLASS__, 'ajax_compare_ai_candidates' ) );
		add_action( 'wp_ajax_scraper_vote_ai_candidate', array( __CLASS__, 'ajax_vote_ai_candidate' ) );
		add_action( 'wp_ajax_scraper_pin_master_model', array( __CLASS__, 'ajax_pin_master_model' ) );
		add_action( 'wp_ajax_scraper_upload_ai_config', array( __CLASS__, 'ajax_upload_ai_config' ) );
		add_action( 'wp_ajax_scraper_export_ai_config', array( __CLASS__, 'ajax_export_ai_config' ) );

		// WordPress Internal Cron (WP-Cron) Integration for scraper automation
		add_filter( 'cron_schedules', array( __CLASS__, 'filter_cron_schedules' ) );
		add_action( 'scraper_auto_shop_cron_sync', array( __CLASS__, 'execute_scraper_cron_job' ) );
		add_action( 'wp_ajax_scraper_run_wpcron_now', array( __CLASS__, 'ajax_run_wpcron_now' ) );

		// Analytics Tracking Endpoints
		add_action( 'wp_ajax_scraper_track_event', array( __CLASS__, 'ajax_track_analytics_event' ) );
		add_action( 'wp_ajax_nopriv_scraper_track_event', array( __CLASS__, 'ajax_track_analytics_event' ) );
		add_action( 'wp_ajax_scraper_reset_analytics', array( __CLASS__, 'ajax_reset_analytics' ) );
		add_action( 'woocommerce_new_order', array( __CLASS__, 'on_wc_order_created' ), 10, 2 );
		add_action( 'woocommerce_checkout_order_created', array( __CLASS__, 'on_wc_order_ready' ), 20, 1 );
		add_action( 'woocommerce_store_api_checkout_order_processed', array( __CLASS__, 'on_wc_order_ready' ), 20, 1 );
		add_action( 'amphp_wc_order_notice_fallback', array( __CLASS__, 'on_wc_order_notice_fallback' ), 10, 1 );
		self::sync_wp_cron_schedule();
		self::sync_ai_image_cron_schedule();

		// WooCommerce Real Cart Session Sync endpoints
		add_action( 'wp_ajax_scraper_wc_add_to_cart', array( __CLASS__, 'ajax_wc_add_to_cart' ) );
		add_action( 'wp_ajax_nopriv_scraper_wc_add_to_cart', array( __CLASS__, 'ajax_wc_add_to_cart' ) );
		add_action( 'wp_ajax_scraper_wc_update_cart_qty', array( __CLASS__, 'ajax_wc_update_cart_qty' ) );
		add_action( 'wp_ajax_nopriv_scraper_wc_update_cart_qty', array( __CLASS__, 'ajax_wc_update_cart_qty' ) );
		add_action( 'wp_ajax_scraper_wc_remove_cart_item', array( __CLASS__, 'ajax_wc_remove_cart_item' ) );
		add_action( 'wp_ajax_nopriv_scraper_wc_remove_cart_item', array( __CLASS__, 'ajax_wc_remove_cart_item' ) );
		add_action( 'wp_ajax_scraper_wc_get_cart', array( __CLASS__, 'ajax_wc_get_cart' ) );
		add_action( 'wp_ajax_nopriv_scraper_wc_get_cart', array( __CLASS__, 'ajax_wc_get_cart' ) );
		add_action( 'wp_ajax_scraper_wc_sync_and_checkout', array( __CLASS__, 'ajax_wc_sync_and_checkout' ) );
		add_action( 'wp_ajax_nopriv_scraper_wc_sync_and_checkout', array( __CLASS__, 'ajax_wc_sync_and_checkout' ) );
		add_action( 'wp_ajax_scraper_custom_checkout_place_order', array( __CLASS__, 'ajax_custom_checkout_place_order' ) );
		add_action( 'wp_ajax_nopriv_scraper_custom_checkout_place_order', array( __CLASS__, 'ajax_custom_checkout_place_order' ) );
		add_action( 'wp_ajax_scraper_get_payment_gateways', array( __CLASS__, 'ajax_get_payment_gateways' ) );
		add_action( 'wp_ajax_nopriv_scraper_get_payment_gateways', array( __CLASS__, 'ajax_get_payment_gateways' ) );
		add_action( 'wp_ajax_scraper_get_iran_cities', array( __CLASS__, 'ajax_get_iran_cities' ) );
		add_action( 'wp_ajax_nopriv_scraper_get_iran_cities', array( __CLASS__, 'ajax_get_iran_cities' ) );
		add_action( 'wp_ajax_scraper_get_shipping_methods', array( __CLASS__, 'ajax_get_shipping_methods' ) );
		add_action( 'wp_ajax_nopriv_scraper_get_shipping_methods', array( __CLASS__, 'ajax_get_shipping_methods' ) );
		add_action( 'wp_ajax_scraper_calc_shipping', array( __CLASS__, 'ajax_calc_shipping' ) );
		add_action( 'wp_ajax_nopriv_scraper_calc_shipping', array( __CLASS__, 'ajax_calc_shipping' ) );
		add_action( 'wp_ajax_scraper_neshan_geocode', array( __CLASS__, 'ajax_neshan_geocode' ) );
		add_action( 'wp_ajax_nopriv_scraper_neshan_geocode', array( __CLASS__, 'ajax_neshan_geocode' ) );
		add_action( 'wp_ajax_scraper_ai_enrich_images', array( __CLASS__, 'ajax_ai_enrich_images' ) );
		add_action( 'wp_ajax_scraper_ai_enrich_one_image', array( __CLASS__, 'ajax_ai_enrich_one_image' ) );
		add_action( 'wp_ajax_nopriv_scraper_ai_enrich_one_image', array( __CLASS__, 'ajax_ai_enrich_one_image' ) );
		add_action( 'scraper_ai_image_enrich_cron', array( __CLASS__, 'cron_ai_enrich_product_images' ) );
		add_action( 'wp_ajax_scraper_get_product', array( __CLASS__, 'ajax_get_product' ) );
		add_action( 'wp_ajax_nopriv_scraper_get_product', array( __CLASS__, 'ajax_get_product' ) );

		// Filters for WooCommerce Cart & Checkout guarantees
		add_action( 'woocommerce_before_calculate_totals', array( __CLASS__, 'fix_cart_item_prices' ), 20, 1 );
		add_filter( 'woocommerce_cart_item_thumbnail', array( __CLASS__, 'filter_cart_item_thumbnail' ), 10, 3 );
		// The storefront source must also constrain direct WooCommerce purchases and feeds.
		add_filter( 'woocommerce_is_purchasable', array( __CLASS__, 'profile_only_wc_filter' ), 10000, 2 );
		add_filter( 'woocommerce_variation_is_purchasable', array( __CLASS__, 'profile_only_wc_filter' ), 10000, 2 );
		add_filter( 'woocommerce_product_is_in_stock', array( __CLASS__, 'profile_only_wc_filter' ), 10000, 2 );
		add_filter( 'woocommerce_variation_is_in_stock', array( __CLASS__, 'profile_only_wc_filter' ), 10000, 2 );
		add_filter( 'woocommerce_product_is_visible', array( __CLASS__, 'profile_only_wc_filter' ), 10000, 2 );
		add_action( 'woocommerce_check_cart_items', array( __CLASS__, 'profile_only_check_cart' ), 100 );
		add_filter( 'posts_where', array( __CLASS__, 'profile_public_products_where' ), 1000, 2 );
		add_action( 'template_redirect', array( __CLASS__, 'profile_hide_direct_product' ), 0 );
		add_filter( 'rest_request_before_callbacks', array( __CLASS__, 'profile_filter_torob_request' ), 10, 3 );
		add_filter( 'rest_pre_dispatch', array( __CLASS__, 'profile_hide_store_api_item' ), 10, 3 );
		add_filter( 'rest_request_after_callbacks', array( __CLASS__, 'profile_finish_torob_request' ), 10, 3 );

		// Enqueue scripts & styles for storefront
		add_action( 'wp_enqueue_scripts', array( __CLASS__, 'enqueue_front_assets' ) );
		add_filter( 'body_class', array( __CLASS__, 'filter_storefront_body_class' ) );
		add_filter( 'show_admin_bar', array( __CLASS__, 'maybe_hide_admin_bar_on_storefront' ) );

		// WordPress-core hit counter (used when analytics_source is wordpress/hybrid)
		add_action( 'template_redirect', array( __CLASS__, 'maybe_track_wp_core_hit' ), 1 );
		add_action( 'template_redirect', array( __CLASS__, 'maybe_track_wp_product_view_on_product' ), 2 );
		add_action( 'woocommerce_track_product_view', array( __CLASS__, 'maybe_track_wp_product_view' ) );

		// Hide other plugins' ads / nag notices in wp-admin (toggleable)
		add_action( 'admin_init', array( __CLASS__, 'setup_admin_noise_suppression' ), 0 );
	}

	/**
	 * Register WordPress Admin Menus.
	 */
	/** Private, read-only diagnostics. REST cookie requests require a wp_rest nonce. */
	public static function register_diagnostic_routes() {
		foreach ( array( 'dashboard', 'storefront' ) as $kind ) {
			register_rest_route( 'amphp/v1', '/diagnostics/' . $kind, array(
				'methods'             => 'GET',
				'permission_callback' => function () { return current_user_can( 'manage_options' ); },
				'callback'            => function () use ( $kind ) { return self::diagnostic_result( $kind ); },
			) );
		}
	}

	public static function diagnostic_result( $kind ) {
		$settings = self::get_settings();
		if ( 'dashboard' === $kind ) {
			return rest_ensure_response( array(
				'ok' => true,
				'check' => 'wordpress_plugin_runtime',
				'site_url' => home_url( '/' ),
				'dashboard_url' => admin_url( 'admin.php?page=scraper-auto-shop' ),
				'wordpress_version' => get_bloginfo( 'version' ),
				'php_version' => PHP_VERSION,
				'front_controller' => self::front_controller_status(),
				'note' => 'This verifies authenticated WordPress and plugin execution, not a browser interaction test.',
			) );
		}
		if ( 'storefront' !== $kind ) {
			return new WP_Error( 'amphp_invalid_diagnostic', 'Unknown diagnostic', array( 'status' => 400 ) );
		}
		// Fixed site URL only: do not accept a URL from the request. Never forward cookies.
		$response = wp_safe_remote_get( home_url( '/' ), array(
			'timeout' => 15, 'redirection' => 0, 'limit_response_size' => 524288,
			'headers' => array( 'Cache-Control' => 'no-cache' ),
		) );
		$http_error = is_wp_error( $response );
		$status = $http_error ? 0 : (int) wp_remote_retrieve_response_code( $response );
		$body = $http_error ? '' : (string) wp_remote_retrieve_body( $response );
		$marker = strpos( $body, 'amphp-storefront-root' ) !== false || strpos( $body, 'amphp-bare-root' ) !== false;
		$front = self::front_controller_status();
		$hint = null;
		if ( ! $front['index_php'] ) {
			$hint = 'The WordPress front controller (index.php) is missing from the site root; the web server answers before WordPress runs.';
		} elseif ( '' !== $front['permalink_structure'] && ! $front['htaccess'] ) {
			$hint = 'The rewrite file (.htaccess) is missing; pretty permalinks and the REST API cannot be routed.';
		}
		return rest_ensure_response( array(
			'ok' => ! $http_error && $status >= 200 && $status < 300,
			'check' => 'homepage_http_loopback',
			'url' => home_url( '/' ),
			'http_status' => $status,
			'error' => $http_error ? $response->get_error_message() : null,
			'modern_storefront_marker' => $marker,
			'takeover_enabled' => ! empty( $settings['enable_shop_takeover'] ),
			'assets_available' => self::has_storefront_assets(),
			'front_controller' => $front,
			'hint' => $hint,
			'note' => 'A loopback HTTP check only; it does not execute JavaScript or test checkout. Redirects are reported, not followed.',
		) );
	}

	/** GitHub updates are opt-in and only available to users who may update plugins. */
	const GITHUB_UPDATE_OPTION = 'amphp_github_update';
	const GITHUB_UPDATE_HOOK = 'amphp_github_update_cron';

	public static function github_update_config() {
		$config = get_option( self::GITHUB_UPDATE_OPTION, array() );
		return array_merge( array( 'enabled' => false, 'repo' => 'fazilatma/new', 'branch' => 'arena/9c213522-new', 'path' => 'amphp', 'installed_sha' => '', 'last_check' => '', 'last_message' => '' ), is_array( $config ) ? $config : array() );
	}

	public static function github_update_valid_config( $repo, $branch, $path ) {
		if ( ! preg_match( '~^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$~D', $repo ) || strpos( $repo, '..' ) !== false ) { return false; }
		if ( $branch === '' || strlen( $branch ) > 200 || ! preg_match( '~^[A-Za-z0-9_./-]+$~D', $branch ) || strpos( $branch, '..' ) !== false || strpos( $branch, '//' ) !== false || $branch[0] === '/' || substr( $branch, -1 ) === '/' || substr( $branch, -1 ) === '.' ) { return false; }
		if ( $path !== '' && ( ! preg_match( '~^[A-Za-z0-9_./-]+$~D', $path ) || strpos( $path, '..' ) !== false || strpos( $path, '//' ) !== false || $path[0] === '/' || substr( $path, -1 ) === '/' ) ) { return false; }
		return true;
	}

	public static function github_update_schedule() {
		$config = self::github_update_config();
		if ( empty( $config['enabled'] ) ) {
			if ( wp_next_scheduled( self::GITHUB_UPDATE_HOOK ) ) { wp_clear_scheduled_hook( self::GITHUB_UPDATE_HOOK ); }
		} elseif ( ! wp_next_scheduled( self::GITHUB_UPDATE_HOOK ) ) {
			wp_schedule_event( time() + 60, 'hourly', self::GITHUB_UPDATE_HOOK );
		}
	}

	public static function github_update_admin_save() {
		if ( ! current_user_can( 'manage_options' ) || ! current_user_can( 'update_plugins' ) ) { wp_die( 'Access denied', 403 ); }
		check_admin_referer( 'amphp_github_update' );
		$old = self::github_update_config();
		$repo = trim( sanitize_text_field( wp_unslash( $_POST['repo'] ?? '' ) ) );
		$branch = trim( sanitize_text_field( wp_unslash( $_POST['branch'] ?? '' ) ) );
		$path = trim( sanitize_text_field( wp_unslash( $_POST['path'] ?? '' ) ), " \t\n\r\0\x0B/" );
		if ( ! self::github_update_valid_config( $repo, $branch, $path ) ) { wp_die( 'Invalid GitHub repository, branch, or plugin path.' ); }
		$old['enabled'] = ! empty( $_POST['enabled'] );
		if ( $old['repo'] !== $repo || $old['branch'] !== $branch || $old['path'] !== $path ) { $old['installed_sha'] = ''; }
		$old['repo'] = $repo; $old['branch'] = $branch; $old['path'] = $path;
		update_option( self::GITHUB_UPDATE_OPTION, $old, false );
		self::github_update_schedule();
		if ( ! empty( $_POST['check_now'] ) ) { self::github_update_run( true ); }
		wp_safe_redirect( admin_url( 'admin.php?page=scraper-auto-shop#amphp-github-update' ) );
		exit;
	}

	/** All requests are fixed to GitHub's API. A single commit SHA pins all downloaded files. */
	public static function github_update_fetch( $url, $raw = false ) {
		$result = wp_safe_remote_get( $url, array(
			'timeout' => 45, 'redirection' => 0, 'limit_response_size' => 16 * 1024 * 1024,
			'headers' => array( 'Accept' => $raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json', 'User-Agent' => 'AMPHP-WordPress-Updater' ),
		) );
		if ( is_wp_error( $result ) ) { return $result; }
		$status = (int) wp_remote_retrieve_response_code( $result );
		if ( $status !== 200 ) { return new WP_Error( 'amphp_github_http', 'GitHub HTTP ' . $status ); }
		return (string) wp_remote_retrieve_body( $result );
	}

	/** GitHub API root of the configured repository; every request stays on this host. */
	private static function github_update_api_base( $config ) {
		return 'https://api.github.com/repos/' . implode( '/', array_map( 'rawurlencode', explode( '/', (string) $config['repo'] ) ) );
	}

	/** Head commit SHA of the configured branch; WP_Error when GitHub cannot be read. */
	public static function github_update_head_sha( $config ) {
		$head = self::github_update_fetch( self::github_update_api_base( $config ) . '/commits/' . rawurlencode( (string) $config['branch'] ) );
		if ( is_wp_error( $head ) ) { return $head; }
		$commit = json_decode( $head, true );
		$sha = (string) ( $commit['sha'] ?? '' );
		if ( ! preg_match( '/^[a-f0-9]{40}$/D', $sha ) ) { return new WP_Error( 'amphp_github_sha', 'GitHub returned an invalid commit SHA.' ); }
		return $sha;
	}

	/** Plugin code files the updater may replace; site data and settings are never touched. */
	public static function github_update_files() {
		return array( 'asset/js/storefront/storefront.js', 'asset/js/storefront/storefront.css', 'includes/storefront/storefront.js', 'includes/storefront/storefront.css', 'includes/storefront/embedded-assets.php', 'includes/geo/iran-cities.json', 'templates/native-shop.php', 'scraper4.php', 'agent.php' );
	}

	/**
	 * Install the head of the configured branch when it differs from the installed SHA.
	 *
	 * @param bool $manual True for an explicit admin or REST request; runs even when the schedule is off.
	 * @param bool $force  Reinstall even when the installed SHA already matches the branch head.
	 * @return array status (updated|up_to_date|failed|busy|disabled|invalid_config), message,
	 *               previous_sha, installed_sha, remote_sha, files, last_check.
	 */
	public static function github_update_run( $manual = false, $force = false ) {
		$config = self::github_update_config();
		$result = array(
			'status'        => 'skipped',
			'message'       => '',
			'previous_sha'  => (string) $config['installed_sha'],
			'installed_sha' => (string) $config['installed_sha'],
			'remote_sha'    => '',
			'files'         => array(),
			'last_check'    => (string) $config['last_check'],
		);
		if ( ! $manual && empty( $config['enabled'] ) ) { $result['status'] = 'disabled'; return $result; }
		if ( ! self::github_update_valid_config( $config['repo'], $config['branch'], $config['path'] ) ) {
			$result['status'] = 'invalid_config';
			$result['message'] = 'Invalid GitHub repository, branch, or plugin path.';
			return $result;
		}
		// add_option is atomic; expired locks are reclaimed after ten minutes.
		$lock_key = 'amphp_github_update_lock';
		$now = time();
		$lock = get_option( $lock_key, 0 );
		if ( $lock && (int) $lock < $now - 600 ) { delete_option( $lock_key ); }
		if ( ! add_option( $lock_key, $now, '', false ) ) {
			$result['status'] = 'busy';
			$result['message'] = 'Another update is already running.';
			return $result;
		}
		$sha = '';
		try {
			$base = self::github_update_api_base( $config );
			$head = self::github_update_head_sha( $config );
			if ( is_wp_error( $head ) ) { throw new \RuntimeException( $head->get_error_message() ); }
			$sha = $head;
			if ( ! $force && hash_equals( (string) $config['installed_sha'], $sha ) ) {
				$config['last_message'] = 'Already up to date: ' . substr( $sha, 0, 12 );
				$result['status'] = 'up_to_date';
			} else {
				$result['files'] = self::github_update_install( $base, $sha, $config['path'] );
				$config['installed_sha'] = $sha;
				$config['last_message'] = 'Updated successfully: ' . substr( $sha, 0, 12 );
				$result['status'] = 'updated';
			}
		} catch ( \Throwable $e ) {
			$config['last_message'] = 'Update failed: ' . $e->getMessage();
			$result['status'] = 'failed';
		} finally {
			$config['last_check'] = gmdate( 'Y-m-d H:i:s' ) . ' UTC';
			// Do not overwrite configuration changed during a long update.
			$current = self::github_update_config();
			if ( $current['repo'] === $config['repo'] && $current['branch'] === $config['branch'] && $current['path'] === $config['path'] ) {
				$current['installed_sha'] = $config['installed_sha'];
				$current['last_message'] = $config['last_message'];
				$current['last_check'] = $config['last_check'];
				update_option( self::GITHUB_UPDATE_OPTION, $current, false );
				if ( $sha !== '' && $current['installed_sha'] === $sha && strpos( $current['last_message'], 'Updated successfully:' ) === 0 ) {
					self::purge_storefront_caches();
				}
			}
			delete_option( $lock_key );
		}
		$result['message'] = (string) $config['last_message'];
		$result['installed_sha'] = (string) $config['installed_sha'];
		$result['remote_sha'] = $sha;
		$result['last_check'] = (string) $config['last_check'];
		return $result;
	}

	/** Best-effort cache purge after a successful install; never turn success into failure. */
	public static function purge_storefront_caches() {
		foreach ( array( 'wp_cache_flush', 'wp_cache_clear_cache', 'rocket_clean_domain', 'w3tc_flush_all' ) as $purge ) {
			if ( function_exists( $purge ) ) {
				try { call_user_func( $purge ); } catch ( \Throwable $e ) { error_log( 'AMPHP cache purge: ' . $e->getMessage() ); }
			}
		}
	}

	/**
	 * Stage and validate every installed code asset before replacing any file.
	 *
	 * @return array Relative paths of the files that were replaced.
	 */
	public static function github_update_install( $base, $sha, $path ) {
		$root = realpath( dirname( __FILE__ ) );
		if ( ! $root || is_link( __FILE__ ) ) { throw new \RuntimeException( 'Plugin directory is not supported.' ); }
		$files = self::github_update_files();
		$staged = array(); $backups = array(); $replaced = array(); $installed = array(); $names = array();
		try {
			foreach ( $files as $file ) {
				$target = $root . '/' . $file;
				if ( $file !== 'agent.php' && ! file_exists( $target ) ) { continue; }
				$parent = realpath( dirname( $target ) );
				if ( ! $parent || ( $parent !== $root && strpos( $parent, $root . DIRECTORY_SEPARATOR ) !== 0 ) || is_link( $target ) || ! is_file( $target ) || ! is_writable( $target ) || ! is_writable( $parent ) ) { throw new \RuntimeException( 'Unsafe or unwritable plugin file: ' . $file ); }
				$remote_path = ltrim( ( $path === '' ? '' : $path . '/' ) . $file, '/' );
				$url = $base . '/contents/' . implode( '/', array_map( 'rawurlencode', explode( '/', $remote_path ) ) ) . '?ref=' . rawurlencode( $sha );
				$body = self::github_update_fetch( $url, true );
				if ( is_wp_error( $body ) ) { throw new \RuntimeException( $file . ': ' . $body->get_error_message() ); }
				if ( $body === '' || strlen( $body ) >= 16 * 1024 * 1024 ) { throw new \RuntimeException( 'Empty or oversized file: ' . $file ); }
				if ( substr( $file, -4 ) === '.php' && strpos( ltrim( $body ), '<?php' ) !== 0 ) { throw new \RuntimeException( 'Invalid PHP file: ' . $file ); }
				if ( $file === 'agent.php' && strpos( substr( $body, 0, 4096 ), 'Plugin Name: Scraper & Auto Shop Pro' ) === false ) { throw new \RuntimeException( 'Unexpected plugin header.' ); }
				$tmp = tempnam( $parent, '.amphp-stage-' );
				if ( ! $tmp ) { throw new \RuntimeException( 'Cannot stage ' . $file ); }
				$staged[ $target ] = $tmp;
				$names[ $target ] = $file;
				if ( file_put_contents( $tmp, $body, LOCK_EX ) !== strlen( $body ) ) { throw new \RuntimeException( 'Cannot write staged file: ' . $file ); }
				@chmod( $tmp, fileperms( $target ) & 0777 );
				$backup = tempnam( $parent, '.amphp-backup-' );
				if ( ! $backup ) { throw new \RuntimeException( 'Cannot create backup: ' . $file ); }
				$backups[ $target ] = $backup;
				if ( ! copy( $target, $backup ) ) { throw new \RuntimeException( 'Cannot back up: ' . $file ); }
				@chmod( $backup, fileperms( $target ) & 0777 );
			}
			foreach ( $staged as $target => $tmp ) {
				if ( ! rename( $tmp, $target ) ) { throw new \RuntimeException( 'Cannot replace ' . basename( $target ) ); }
				$replaced[] = $target;
				$installed[] = $names[ $target ];
				if ( function_exists( 'opcache_invalidate' ) ) { @opcache_invalidate( $target, true ); }
			}
			return $installed;
		} catch ( \Throwable $e ) {
			foreach ( array_reverse( $replaced ) as $target ) {
				if ( ! @rename( $backups[ $target ], $target ) ) { error_log( 'AMPHP update: rollback failed for ' . $target ); }
				else { unset( $backups[ $target ] ); }
				if ( function_exists( 'opcache_invalidate' ) ) { @opcache_invalidate( $target, true ); }
			}
			throw $e;
		} finally {
			foreach ( $staged as $tmp ) { if ( is_file( $tmp ) ) { @unlink( $tmp ); } }
			foreach ( $backups as $target => $backup ) {
				// Preserve a backup if a rollback failed.
				if ( ! in_array( $target, $replaced, true ) || ! isset( $e ) ) { if ( is_file( $backup ) ) { @unlink( $backup ); } }
			}
		}
	}

	/**
	 * v13.3.48: REST endpoint that runs the GitHub update immediately.
	 *
	 * Routes (both require manage_options and update_plugins, like the admin form;
	 * cookie authentication needs the wp_rest nonce, Application Passwords work over HTTPS):
	 *
	 *   GET  /wp-json/amphp/v1/update   updater status; ?check=1 also reads the branch head
	 *   POST /wp-json/amphp/v1/update   run the update now; optional {"branch":"...","force":true}
	 */
	public static function register_update_routes() {
		$permission = array( __CLASS__, 'update_route_permission' );
		register_rest_route( 'amphp/v1', '/update', array(
			array(
				'methods'             => 'GET',
				'permission_callback' => $permission,
				'callback'            => array( __CLASS__, 'rest_update_status' ),
			),
			array(
				'methods'             => 'POST',
				'permission_callback' => $permission,
				'callback'            => array( __CLASS__, 'rest_run_update' ),
			),
		) );
	}

	/** Administrators who may also update plugins; the same gate as the admin form. */
	public static function update_route_permission() {
		return current_user_can( 'manage_options' ) && current_user_can( 'update_plugins' );
	}

	/**
	 * GET /amphp/v1/update — configuration and last result; nothing is changed.
	 *
	 * @param WP_REST_Request $request
	 * @return WP_REST_Response|WP_Error
	 */
	public static function rest_update_status( $request ) {
		$config = self::github_update_config();
		$lock = (int) get_option( 'amphp_github_update_lock', 0 );
		$next = wp_next_scheduled( self::GITHUB_UPDATE_HOOK );
		$data = array(
			'ok'             => true,
			'version'        => self::VERSION,
			'enabled'        => ! empty( $config['enabled'] ),
			'repo'           => (string) $config['repo'],
			'branch'         => (string) $config['branch'],
			'path'           => (string) $config['path'],
			'installed_sha'  => (string) $config['installed_sha'],
			'last_check'     => (string) $config['last_check'],
			'last_message'   => (string) $config['last_message'],
			'update_running' => $lock > 0 && $lock >= time() - 600,
			'next_scheduled' => $next ? (int) $next : null,
			'files'          => self::github_update_files(),
		);
		if ( self::settings_request_flag( $request, 'check' ) ) {
			if ( ! self::github_update_valid_config( $config['repo'], $config['branch'], $config['path'] ) ) {
				return new WP_Error( 'amphp_invalid_update_config', 'Invalid GitHub repository, branch, or plugin path.', array( 'status' => 400 ) );
			}
			$head = self::github_update_head_sha( $config );
			if ( is_wp_error( $head ) ) {
				return new WP_Error( 'amphp_github_http', $head->get_error_message(), array( 'status' => 502 ) );
			}
			$data['remote_sha'] = $head;
			$data['update_available'] = ! hash_equals( (string) $config['installed_sha'], $head );
		}
		return self::update_rest_response( $data );
	}

	/**
	 * POST /amphp/v1/update — install the head of the configured branch now.
	 *
	 * "branch" switches the stored branch (checked against GitHub before it is
	 * saved, exactly like the admin form); "force" reinstalls the same SHA.
	 *
	 * @param WP_REST_Request $request
	 * @return WP_REST_Response|WP_Error
	 */
	public static function rest_run_update( $request ) {
		$branch = $request->get_param( 'branch' );
		if ( null !== $branch && ! is_string( $branch ) ) {
			return new WP_Error( 'amphp_invalid_branch', 'The branch must be a string.', array( 'status' => 400 ) );
		}
		if ( is_string( $branch ) && '' !== trim( $branch ) ) {
			$branch = trim( sanitize_text_field( wp_unslash( $branch ) ) );
			$config = self::github_update_config();
			if ( $branch !== $config['branch'] ) {
				if ( ! self::github_update_valid_config( $config['repo'], $branch, $config['path'] ) ) {
					return new WP_Error( 'amphp_invalid_branch', 'Invalid GitHub repository, branch, or plugin path.', array( 'status' => 400 ) );
				}
				$head = self::github_update_head_sha( array_merge( $config, array( 'branch' => $branch ) ) );
				if ( is_wp_error( $head ) ) {
					return new WP_Error( 'amphp_github_http', 'Branch not found or unreachable: ' . $head->get_error_message(), array( 'status' => 502 ) );
				}
				$config['branch'] = $branch;
				$config['installed_sha'] = '';
				update_option( self::GITHUB_UPDATE_OPTION, $config, false );
				self::github_update_schedule();
			}
		}
		$started = microtime( true );
		$result = self::github_update_run( true, self::settings_request_flag( $request, 'force' ) );
		$config = self::github_update_config();
		$codes = array( 'updated' => 200, 'up_to_date' => 200, 'busy' => 409, 'failed' => 502, 'invalid_config' => 400, 'disabled' => 200, 'skipped' => 200 );
		$status = isset( $codes[ $result['status'] ] ) ? $codes[ $result['status'] ] : 500;
		return self::update_rest_response( array(
			'ok'                => in_array( $result['status'], array( 'updated', 'up_to_date' ), true ),
			'status'            => $result['status'],
			'message'           => $result['message'],
			'repo'              => (string) $config['repo'],
			'branch'            => (string) $config['branch'],
			'path'              => (string) $config['path'],
			'previous_sha'      => $result['previous_sha'],
			'installed_sha'     => $result['installed_sha'],
			'remote_sha'        => $result['remote_sha'],
			'files'             => $result['files'],
			'version'           => self::VERSION,
			'installed_version' => self::github_update_installed_version(),
			'last_check'        => $result['last_check'],
			'duration_ms'       => (int) round( ( microtime( true ) - $started ) * 1000 ),
		), $status );
	}

	/** Version header of the agent.php now on disk; differs from the running code right after an update. */
	public static function github_update_installed_version() {
		$file = dirname( __FILE__ ) . '/agent.php';
		if ( ! is_file( $file ) || is_link( $file ) ) { return ''; }
		$head = @file_get_contents( $file, false, null, 0, 8192 );
		if ( ! is_string( $head ) ) { return ''; }
		return preg_match( '~^[ \t]*\*[ \t]*Version:[ \t]*([0-9][0-9A-Za-z.\-]*)[ \t]*$~m', $head, $m ) ? $m[1] : '';
	}

	/**
	 * @param array $data   Response body.
	 * @param int   $status HTTP status.
	 * @return WP_REST_Response
	 */
	private static function update_rest_response( $data, $status = 200 ) {
		$response = new WP_REST_Response( $data, $status );
		$response->header( 'Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0' );
		return $response;
	}

	public static function register_admin_menus() {
		add_menu_page(
			'فروشگاه و اسکرپر',
			'فروشگاه و اسکرپر',
			'manage_options',
			'scraper-auto-shop',
			array( __CLASS__, 'render_admin_settings_page' ),
			'dashicons-cart',
			56
		);

		add_submenu_page(
			'scraper-auto-shop',
			'تنظیمات فروشگاه، منوها و قیمت',
			'تنظیمات فروشگاه و منوها',
			'manage_options',
			'scraper-auto-shop',
			array( __CLASS__, 'render_admin_settings_page' )
		);

		add_submenu_page( 'scraper-auto-shop', 'مدیریت سبک محصولات ووکامرس', 'مدیریت سبک محصولات ووکامرس', 'manage_options', 'amphp-wc-cleanup', array( __CLASS__, 'render_wc_cleanup_page' ) );

		add_submenu_page(
			'scraper-auto-shop',
			'پنل کامل اسکرپر (scraper4)',
			'پنل اسکرپر (scraper4)',
			'manage_options',
			'scraper-full-dashboard',
			array( __CLASS__, 'render_scraper4_embed_page' )
		);
	}

	/** Lightweight, independent admin screen; it never loads the scraper catalog. */
	public static function render_wc_cleanup_page() {
		if ( ! current_user_can( 'manage_options' ) ) { return; }
		$nonce = wp_create_nonce( 'amphp_wc_cleanup' );
		?>
		<div class="wrap" dir="rtl" style="text-align:right;max-width:1100px">
			<h1>مدیریت سبک محصولات ووکامرس</h1>
			<p>فهرست بدون تصویر و در صفحه‌های ۵۰تایی نمایش داده می‌شود. این ابزار فقط محصولات ووکامرس و تنوع‌های آن‌ها را به زباله‌دان منتقل می‌کند؛ پروفایل‌ها، سفارش‌ها و فایل‌های رسانه را حذف نمی‌کند.</p>
			<div class="notice notice-warning inline"><p><strong>قبل از اجرا نسخه پشتیبان کامل بگیرید.</strong> همهٔ وضعیت‌ها، از جمله پیش‌نویس و محصولات همگام‌شده، شامل می‌شوند. خرید و فید ترب ممکن است تحت تأثیر قرار گیرند. زباله‌دان وردپرس معمولاً پس از مدت تنظیم‌شده خودکار خالی می‌شود؛ اگر زباله‌دان غیرفعال باشد ابزار اجرا نمی‌شود. همگام‌سازی یا خرید ممکن است بعداً محصولات جدید بسازد.</p></div>
			<p><button type="button" class="button" id="amphp-wc-list">نمایش سبک محصولات</button> <button type="button" class="button button-primary" id="amphp-wc-trash" style="background:#b91c1c;border-color:#991b1b">انتقال همه محصولات ووکامرس به زباله‌دان</button> <button type="button" class="button" id="amphp-wc-stop" disabled>توقف پس از دسته جاری</button></p>
			<p id="amphp-wc-status" role="status" aria-live="polite"></p>
			<table class="widefat striped" id="amphp-wc-table" hidden><thead><tr><th>شناسه</th><th>عنوان</th><th>وضعیت</th></tr></thead><tbody></tbody></table>
			<p><button type="button" class="button" id="amphp-wc-more" hidden>صفحه بعد</button></p>
		</div>
		<script>
		(function(){
		 const url=<?php echo wp_json_encode( admin_url( 'admin-ajax.php' ), JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT ); ?>, nonce=<?php echo wp_json_encode( $nonce ); ?>;
		 const list=document.getElementById('amphp-wc-list'), trash=document.getElementById('amphp-wc-trash'), stop=document.getElementById('amphp-wc-stop'), more=document.getElementById('amphp-wc-more'), table=document.getElementById('amphp-wc-table'), status=document.getElementById('amphp-wc-status');
		 let cursor=0, paused=false, running=false;
		 async function call(action,params={}) {const body=new URLSearchParams({action,nonce,...params});const response=await fetch(url,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/x-www-form-urlencoded'},body});let data;try{data=await response.json()}catch(e){throw new Error('پاسخ سرور نامعتبر است (HTTP '+response.status+').')}if(!response.ok || !data.success) throw new Error((data.data&&data.data.message)||'درخواست ناموفق بود (HTTP '+response.status+').');return data.data;}
		 async function show(next){list.disabled=true;more.disabled=true;try{const data=await call('amphp_wc_cleanup_list',{before:next?String(cursor):'0'});cursor=data.next_cursor;table.hidden=false;let body=table.querySelector('tbody');body.replaceChildren();for(const p of data.products){const tr=document.createElement('tr');for(const value of [p.id,p.title,p.status]){const td=document.createElement('td');td.textContent=value;tr.appendChild(td)}body.appendChild(tr)}more.hidden=!cursor;status.textContent='محصولات خارج از زباله‌دان: '+data.products_count+'؛ تنوع‌ها: '+data.variations_count+'. فهرست، فقط محصولات اصلی را نشان می‌دهد.';}catch(e){status.textContent=e.message;}finally{list.disabled=running;more.disabled=running;}}
		 list.addEventListener('click',()=>show(false));more.addEventListener('click',()=>show(true));
		 stop.addEventListener('click',()=>{paused=true;stop.disabled=true;status.textContent='در حال توقف پس از دسته جاری…';});
		 trash.addEventListener('click',async()=>{if(running)return;if(!confirm('همه محصولات ووکامرس، از جمله پیش‌نویس‌ها و تنوع‌ها، به زباله‌دان منتقل می‌شوند. از نسخه پشتیبان و اثر آن بر خرید مطمئن هستید؟'))return;const phrase=prompt('برای تأیید عبارت «حذف همه» را بنویسید:');if(phrase!=='حذف همه')return;running=true;paused=false;trash.disabled=list.disabled=more.disabled=true;stop.disabled=false;try{let job=await call('amphp_wc_cleanup_start',{confirm:phrase});let done=0;status.textContent='شروع شد. محدوده محصول اصلی: '+job.products_count+'؛ تنوع: '+job.variations_count+'.';while(!paused){let r=await call('amphp_wc_cleanup_batch',{job:job.job});done+=r.processed;status.textContent='پردازش مستقیم: '+done+' مورد. تنوع‌های فرزند ممکن است همراه محصول اصلی منتقل شوند.';if(r.done){status.textContent='پایان: تمام موارد واجد شرایط در محدوده شروع پردازش شدند. محصولات جدید پس از شروع شامل نبودند. کش سایت و فهرست ترب را بازخوانی کنید.';break;}await new Promise(resolve=>setTimeout(resolve,100));}if(paused)status.textContent='متوقف شد؛ موارد منتقل‌شده باقی می‌مانند. برای ادامه دوباره نمایش و اجرا را انتخاب کنید.';}catch(e){status.textContent='متوقف شد: '+e.message+' موارد منتقل‌شده باقی می‌مانند؛ پس از رفع مشکل می‌توانید دوباره اجرا کنید.';}finally{running=false;trash.disabled=list.disabled=false;more.disabled=false;stop.disabled=true;}});
		})();
		</script>
		<?php
	}

	private static function wc_cleanup_authorize() {
		if ( ! current_user_can( 'manage_options' ) || ! current_user_can( 'delete_products' ) ) { wp_send_json_error( array( 'message' => 'دسترسی کافی ندارید.' ), 403 ); }
		check_ajax_referer( 'amphp_wc_cleanup', 'nonce' );
		if ( ! class_exists( 'WooCommerce' ) ) { wp_send_json_error( array( 'message' => 'ووکامرس فعال نیست.' ), 400 ); }
	}

	private static function wc_cleanup_counts( $max_id = 0 ) {
		global $wpdb;
		$where = $max_id > 0 ? $wpdb->prepare( ' AND ID <= %d', $max_id ) : '';
		$rows = $wpdb->get_results( "SELECT post_type, COUNT(*) AS n FROM {$wpdb->posts} WHERE post_type IN ('product','product_variation') AND post_status <> 'trash'{$where} GROUP BY post_type", ARRAY_A );
		if ( ! is_array( $rows ) ) { return null; }
		$counts = array( 'products_count' => 0, 'variations_count' => 0 );
		foreach ( $rows as $row ) { if ( $row['post_type'] === 'product' ) { $counts['products_count'] = (int) $row['n']; } elseif ( $row['post_type'] === 'product_variation' ) { $counts['variations_count'] = (int) $row['n']; } }
		return $counts;
	}


	/** Authentication is performed by WordPress REST (cookie nonce or Application Password). */
	public static function register_wc_cleanup_routes() {
		$permission = array( __CLASS__, 'wc_cleanup_rest_permission' );
		register_rest_route( 'amphp/v1', '/wc-cleanup/products', array(
			'methods' => 'GET', 'permission_callback' => $permission,
			'callback' => array( __CLASS__, 'rest_wc_cleanup_list' ),
			'args' => array( 'before' => array( 'type' => 'integer', 'minimum' => 0, 'default' => 0 ) ),
		) );
		register_rest_route( 'amphp/v1', '/wc-cleanup/start', array(
			'methods' => 'POST', 'permission_callback' => $permission,
			'callback' => array( __CLASS__, 'rest_wc_cleanup_start' ),
			'args' => array( 'confirm' => array( 'type' => 'string', 'required' => true ) ),
		) );
		register_rest_route( 'amphp/v1', '/wc-cleanup/batch', array(
			'methods' => 'POST', 'permission_callback' => $permission,
			'callback' => array( __CLASS__, 'rest_wc_cleanup_batch' ),
			'args' => array( 'job' => array( 'type' => 'string', 'required' => true ) ),
		) );
	}

	public static function wc_cleanup_rest_permission() {
		if ( ! is_user_logged_in() || ! current_user_can( 'manage_options' ) || ! current_user_can( 'delete_products' ) ) {
			return new WP_Error( 'amphp_cleanup_forbidden', 'دسترسی کافی ندارید.', array( 'status' => rest_authorization_required_code() ) );
		}
		if ( ! class_exists( 'WooCommerce' ) ) { return new WP_Error( 'amphp_cleanup_woo_missing', 'ووکامرس فعال نیست.', array( 'status' => 400 ) ); }
		return true;
	}

	public static function rest_wc_cleanup_list( $request ) { return self::wc_cleanup_list( $request->get_param( 'before' ) ); }
	public static function rest_wc_cleanup_start( $request ) { return self::wc_cleanup_start( $request->get_param( 'confirm' ) ); }
	public static function rest_wc_cleanup_batch( $request ) { return self::wc_cleanup_batch( $request->get_param( 'job' ) ); }

	private static function wc_cleanup_ajax_result( $result ) {
		if ( is_wp_error( $result ) ) {
			$data = $result->get_error_data();
			wp_send_json_error( array( 'message' => $result->get_error_message(), 'processed' => (int) ( $data['processed'] ?? 0 ) ), (int) ( $data['status'] ?? 500 ) );
		}
		wp_send_json_success( $result );
	}

	public static function ajax_wc_cleanup_list() {
		self::wc_cleanup_authorize();
		self::wc_cleanup_ajax_result( self::wc_cleanup_list( $_POST['before'] ?? 0 ) );
	}
	public static function ajax_wc_cleanup_start() {
		self::wc_cleanup_authorize();
		self::wc_cleanup_ajax_result( self::wc_cleanup_start( wp_unslash( $_POST['confirm'] ?? '' ) ) );
	}
	public static function ajax_wc_cleanup_batch() {
		self::wc_cleanup_authorize();
		self::wc_cleanup_ajax_result( self::wc_cleanup_batch( wp_unslash( $_POST['job'] ?? '' ) ) );
	}

	private static function wc_cleanup_list( $before ) {
		global $wpdb;
		$before = max( 0, (int) $before );
		$filter = $before ? $wpdb->prepare( ' AND ID < %d', $before ) : '';
		$rows = $wpdb->get_results( "SELECT ID, post_title, post_status FROM {$wpdb->posts} WHERE post_type='product' AND post_status <> 'trash'{$filter} ORDER BY ID DESC LIMIT 51", ARRAY_A );
		$counts = self::wc_cleanup_counts();
		if ( ! is_array( $rows ) || null === $counts ) { return new WP_Error( 'amphp_cleanup_read_failed', 'خطا در خواندن محصولات.', array( 'status' => 500 ) ); }
		$has_more = count( $rows ) > 50; $rows = array_slice( $rows, 0, 50 ); $products = array();
		foreach ( $rows as $row ) { $products[] = array( 'id' => (int) $row['ID'], 'title' => (string) $row['post_title'], 'status' => (string) $row['post_status'] ); }
		return array_merge( $counts, array( 'products' => $products, 'next_cursor' => $has_more ? (int) end( $rows )['ID'] : 0 ) );
	}

	private static function wc_cleanup_start( $confirm ) {
		if ( ! defined( 'EMPTY_TRASH_DAYS' ) || (int) EMPTY_TRASH_DAYS <= 0 ) { return new WP_Error( 'amphp_cleanup_trash_disabled', 'زباله‌دان وردپرس غیرفعال است؛ برای جلوگیری از حذف دائمی عملیات متوقف شد.', array( 'status' => 400 ) ); }
		if ( ! is_string( $confirm ) || $confirm !== 'حذف همه' ) { return new WP_Error( 'amphp_cleanup_confirmation', 'عبارت تأیید معتبر نیست.', array( 'status' => 400 ) ); }
		global $wpdb;
		$max = $wpdb->get_var( "SELECT MAX(ID) FROM {$wpdb->posts} WHERE post_type IN ('product','product_variation') AND post_status <> 'trash'" );
		if ( ! empty( $wpdb->last_error ) ) { return new WP_Error( 'amphp_cleanup_read_failed', 'خطا در خواندن محصولات.', array( 'status' => 500 ) ); }
		$max = (int) $max;
		$counts = self::wc_cleanup_counts( $max );
		if ( null === $counts ) { return new WP_Error( 'amphp_cleanup_count_failed', 'خطا در شمارش محصولات.', array( 'status' => 500 ) ); }
		$token = wp_generate_password( 32, false, false );
		if ( ! set_transient( 'amphp_wc_cleanup_' . $token, array( 'user' => get_current_user_id(), 'max' => $max ), 2 * HOUR_IN_SECONDS ) ) { return new WP_Error( 'amphp_cleanup_job_failed', 'ثبت عملیات ناموفق بود.', array( 'status' => 500 ) ); }
		return array_merge( $counts, array( 'job' => $token ) );
	}

	private static function wc_cleanup_batch( $token ) {
		if ( ! defined( 'EMPTY_TRASH_DAYS' ) || (int) EMPTY_TRASH_DAYS <= 0 ) { return new WP_Error( 'amphp_cleanup_trash_disabled', 'زباله‌دان غیرفعال است؛ عملیات متوقف شد.', array( 'status' => 400 ) ); }
		if ( ! is_string( $token ) || ! preg_match( '/^[a-zA-Z0-9]{32}$/D', $token ) ) { return new WP_Error( 'amphp_cleanup_bad_job', 'شناسه عملیات نامعتبر است.', array( 'status' => 400 ) ); }
		$job = get_transient( 'amphp_wc_cleanup_' . $token );
		if ( ! is_array( $job ) || (int) ( $job['user'] ?? 0 ) !== get_current_user_id() ) { return new WP_Error( 'amphp_cleanup_expired', 'عملیات منقضی شده یا متعلق به شما نیست؛ دوباره شروع کنید.', array( 'status' => 403 ) ); }
		$lock = 'amphp_wc_cleanup_batch_lock';
		$previous = (int) get_option( $lock, 0 );
		if ( $previous && $previous < time() - 300 ) { delete_option( $lock ); }
		if ( ! add_option( $lock, time(), '', false ) ) { return new WP_Error( 'amphp_cleanup_busy', 'عملیات دیگری در حال اجراست؛ کمی بعد دوباره تلاش کنید.', array( 'status' => 409 ) ); }
		$processed = 0; $error = ''; $done = false;
		try {
			global $wpdb;
			$ids = $wpdb->get_col( $wpdb->prepare( "SELECT ID FROM {$wpdb->posts} WHERE post_type IN ('product','product_variation') AND post_status <> 'trash' AND ID <= %d ORDER BY ID DESC LIMIT 20", (int) $job['max'] ) );
			if ( ! is_array( $ids ) || ! empty( $wpdb->last_error ) ) { $error = 'خواندن دسته محصولات ناموفق بود.'; }
			elseif ( ! $ids ) { $done = true; }
			else {
				foreach ( $ids as $id ) {
					$id = (int) $id; $post = get_post( $id );
					if ( ! $post || $post->post_status === 'trash' ) { continue; }
					if ( ! in_array( $post->post_type, array( 'product', 'product_variation' ), true ) || ! current_user_can( 'delete_post', $id ) ) { $error = 'دسترسی حذف برای محصول #' . $id . ' وجود ندارد.'; break; }
					if ( ! wp_trash_post( $id ) || get_post_status( $id ) !== 'trash' ) { $error = 'انتقال محصول #' . $id . ' به زباله‌دان ناموفق بود.'; break; }
					$processed++;
				}
			}
		} catch ( \Throwable $e ) { $error = 'خطا هنگام انتقال دسته؛ لاگ سرور را بررسی کنید.'; }
		finally { delete_option( $lock ); }
		if ( $error !== '' ) { return new WP_Error( 'amphp_cleanup_batch_failed', $error, array( 'status' => 500, 'processed' => $processed ) ); }
		if ( $done ) { delete_transient( 'amphp_wc_cleanup_' . $token ); }
		return array( 'processed' => $processed, 'done' => $done );
	}


	/**
	 * Convert Persian / Arabic numerals to English ASCII digits.
	 *
	 * @param string|int|float $str
	 * @return string
	 */
	public static function persian_to_english_digits( $str ) {
		$persian = array( '۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹' );
		$arabic  = array( '٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩' );
		$english = array( '0', '1', '2', '3', '4', '5', '6', '7', '8', '9' );
		return str_replace( $arabic, $english, str_replace( $persian, $english, (string) $str ) );
	}

	/**
	 * Convert English numbers to Persian digits for display.
	 *
	 * @param string|int|float $str
	 * @return string
	 */
	public static function to_fa_num( $str ) {
		$en = array( '0', '1', '2', '3', '4', '5', '6', '7', '8', '9' );
		$fa = array( '۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹' );
		return str_replace( $en, $fa, (string) $str );
	}

	/**
	 * Format a numeric amount with Persian digits and currency symbol.
	 *
	 * @param float|int|string $amount
	 * @param string|null      $currency
	 * @return string
	 */
	public static function format_price( $amount, $currency = null ) {
		$val = floatval( $amount );
		if ( null === $currency || '' === $currency ) {
			$settings = self::get_settings();
			$currency = (string) ( $settings['currency_symbol'] ?? 'تومان' );
		}
		return self::to_fa_num( number_format( $val ) ) . ( $currency !== '' ? ' ' . $currency : '' );
	}

	/**
	 * Extract raw numeric price from any scraped product object or string.
	 *
	 * @param mixed $prod
	 * @return float
	 */
	public static function extract_raw_price( $prod ) {
		if ( ! is_array( $prod ) ) {
			if ( is_numeric( $prod ) ) {
				return (float) $prod;
			}
			$raw_str = (string) $prod;
			$is_rial = (
				stripos( $raw_str, 'ریال' ) !== false ||
				stripos( $raw_str, 'rial' ) !== false ||
				stripos( $raw_str, 'irr' ) !== false
			);
			$s = self::persian_to_english_digits( $raw_str );
			$s = str_replace( array( ',', '،', '٫', ' ', '-', '_' ), '', $s );
			// In Iranian eCommerce, '.' is widely used as thousands separator (e.g. 150.000 or 1.500.000)
			$s = str_replace( '.', '', $s );
			$c = preg_replace( '/[^\d]/', '', $s );
			if ( empty( $c ) ) {
				return 0;
			}
			$val = (float) $c;
			if ( $is_rial && $val > 1000 ) {
				$val = $val / 10;
			}
			return $val;
		}

		$is_rial = false;
		$unit = strtolower( (string) ( $prod['price_unit'] ?? $prod['unit'] ?? '' ) );
		if ( 'rial' === $unit || 'irr' === $unit || stripos( $unit, 'ریال' ) !== false ) {
			$is_rial = true;
		}

		$candidates = array(
			'sale_price',
			'final_price',
			'price',
			'primary_price',
			'display_price',
			'new_price',
			'price_val',
			'price_min',
			'regular_price',
			'orig_price',
			'display_regular_price',
			'old_price',
			'amount',
			'raw_price',
		);

		foreach ( $candidates as $k ) {
			if ( ! isset( $prod[ $k ] ) || $prod[ $k ] === '' || $prod[ $k ] === null ) {
				continue;
			}
			$val = $prod[ $k ];
			if ( is_array( $val ) ) {
				$val = $val['value'] ?? $val['amount'] ?? $val['raw'] ?? $val['price'] ?? reset( $val );
			}
			if ( is_scalar( $val ) ) {
				$raw_str = (string) $val;
				if ( stripos( $raw_str, 'ریال' ) !== false || stripos( $raw_str, 'rial' ) !== false || stripos( $raw_str, 'irr' ) !== false ) {
					$is_rial = true;
				}
				$s = self::persian_to_english_digits( $raw_str );
				$s = str_replace( array( ',', '،', '٫', ' ', '-', '_' ), '', $s );
				$s = str_replace( '.', '', $s );
				$c = preg_replace( '/[^\d]/', '', $s );
				if ( is_numeric( $c ) && (float) $c > 0 ) {
					$num = (float) $c;
					if ( $is_rial && $num > 1000 ) {
						$num = $num / 10;
					}
					return $num;
				}
			}
		}

		// Check price_rial
		if ( ! empty( $prod['price_rial'] ) ) {
			$s = self::persian_to_english_digits( (string) $prod['price_rial'] );
			$s = str_replace( array( ',', '،', '٫', ' ', '-', '_' ), '', $s );
			$s = str_replace( '.', '', $s );
			$c = preg_replace( '/[^\d]/', '', $s );
			if ( is_numeric( $c ) && (float) $c > 0 ) {
				return (float) $c / 10;
			}
		}

		// Check variation_prices
		if ( ! empty( $prod['variation_prices'] ) && is_array( $prod['variation_prices'] ) ) {
			foreach ( $prod['variation_prices'] as $vp ) {
				$raw_vp = is_array( $vp ) ? ( $vp['price'] ?? reset( $vp ) ) : $vp;
				$num = self::extract_raw_price( $raw_vp );
				if ( $num > 0 ) {
					return $num;
				}
			}
		}

		return 0;
	}

	/**
	 * Accurately extract raw regular / old (strikethrough) price.
	 *
	 * @param mixed $prod
	 * @return float
	 */
	public static function extract_raw_old_price( $prod ) {
		if ( ! is_array( $prod ) ) {
			return 0;
		}

		$old_candidates = array(
			'regular_price',
			'old_price',
			'orig_price',
			'display_regular_price',
			'srcPrice',
			'original_price',
			'del_price',
			'price_before_discount',
		);

		foreach ( $old_candidates as $k ) {
			if ( ! isset( $prod[ $k ] ) || $prod[ $k ] === '' || $prod[ $k ] === null ) {
				continue;
			}
			$val = $prod[ $k ];
			if ( is_array( $val ) ) {
				$val = $val['value'] ?? $val['amount'] ?? $val['raw'] ?? reset( $val );
			}
			$num = self::extract_raw_price( $val );
			if ( $num > 0 ) {
				return $num;
			}
		}

		return 0;
	}

	/**
	 * Price Adjustment Engine.
	 * Calculates adjusted price, preserves discounts, handles Rial/Toman, and supports fallback base prices.
	 *
	 * @param mixed      $raw_price
	 * @param array|null $settings
	 * @return array
	 */
	public static function calculate_price( $raw_price, $settings = null ) {
		if ( null === $settings ) {
			$settings = self::get_settings();
		}

		$original = self::extract_raw_price( $raw_price );
		$old_raw  = is_array( $raw_price ) ? self::extract_raw_old_price( $raw_price ) : 0;

		$fallback   = (float) ( $settings['default_fallback_price'] ?? 150000 );
		$behavior   = (string) ( $settings['fallback_price_behavior'] ?? 'use_fallback' );
		$markup_pct = (float) ( $settings['price_markup_percent'] ?? 0 );
		$fixed_add  = (float) ( $settings['price_fixed_add'] ?? 0 );
		$rounding   = (string) ( $settings['price_rounding'] ?? '1000' );
		$currency   = (string) ( $settings['currency_symbol'] ?? 'تومان' );

		$has_valid_source_price = ( $original > 0 );

		// If no source price was found:
		if ( $original <= 0 ) {
			if ( 'use_fallback' === $behavior && $fallback > 0 ) {
				$original = $fallback;
			} elseif ( $fixed_add > 0 ) {
				$original = $fixed_add;
			} else {
				return array(
					'has_price'              => false,
					'has_valid_source_price' => false,
					'original'               => 0,
					'adjusted'               => 0,
					'old_price'              => 0,
					'has_discount'           => false,
					'discount_pct'           => 0,
					'formatted'              => 'تماس بگیرید',
					'formatted_old'          => '',
					'currency'               => $currency,
					'markup_pct'             => $markup_pct,
				);
			}
		}

		// Calculate adjusted current price
		$adjusted = $original * ( 1 + ( $markup_pct / 100 ) ) + $fixed_add;

		// Apply rounding
		if ( '1000' === $rounding && $adjusted > 1000 ) {
			$adjusted = round( $adjusted / 1000 ) * 1000;
		} elseif ( '10000' === $rounding && $adjusted > 10000 ) {
			$adjusted = round( $adjusted / 10000 ) * 10000;
		} else {
			$adjusted = round( $adjusted );
		}

		// Calculate adjusted old price & discount percent
		$adjusted_old = 0;
		$has_discount = false;
		$discount_pct = 0;
		$formatted_old = '';

		if ( $old_raw > $original ) {
			$adjusted_old = $old_raw * ( 1 + ( $markup_pct / 100 ) ) + $fixed_add;
			if ( '1000' === $rounding && $adjusted_old > 1000 ) {
				$adjusted_old = round( $adjusted_old / 1000 ) * 1000;
			} elseif ( '10000' === $rounding && $adjusted_old > 10000 ) {
				$adjusted_old = round( $adjusted_old / 10000 ) * 10000;
			} else {
				$adjusted_old = round( $adjusted_old );
			}

			if ( $adjusted_old > $adjusted ) {
				$has_discount  = true;
				$discount_pct  = (int) round( ( ( $adjusted_old - $adjusted ) / $adjusted_old ) * 100 );
				$formatted_old = self::to_fa_num( number_format( $adjusted_old ) ) . ' ' . $currency;
			}
		}

		$formatted = self::to_fa_num( number_format( $adjusted ) ) . ' ' . $currency;

		return array(
			'has_price'              => true,
			'has_valid_source_price' => $has_valid_source_price,
			'original'               => $original,
			'adjusted'               => $adjusted,
			'old_price'              => $adjusted_old,
			'has_discount'           => $has_discount,
			'discount_pct'           => $discount_pct,
			'formatted'              => $formatted,
			'formatted_old'          => $formatted_old,
			'currency'               => $currency,
			'markup_pct'             => $markup_pct,
		);
	}

	public static function get_profiles_summary() {
		$summary = array();
		$file = method_exists( __CLASS__, 'find_profiles_json_path' ) ? self::find_profiles_json_path() : '';
		if ( $file === '' ) {
			$candidates = array(
				plugin_dir_path( __FILE__ ) . 'profiles.json',
				dirname( __FILE__ ) . '/profiles.json',
				defined( 'WP_CONTENT_DIR' ) ? WP_CONTENT_DIR . '/uploads/profiles.json' : '',
			);
			foreach ( $candidates as $cand ) {
				if ( ! empty( $cand ) && file_exists( $cand ) ) { $file = $cand; break; }
			}
		}

		if ( ! $file ) {
			return $summary;
		}

		$json = @file_get_contents( $file );
		$data = @json_decode( $json, true );
		if ( ! is_array( $data ) ) {
			return $summary;
		}

		foreach ( $data as $key => $p ) {
			if ( ! is_array( $p ) ) {
				continue;
			}
			$name = ! empty( $p['name'] ) ? $p['name'] : ( ! empty( $p['url'] ) ? parse_url( $p['url'], PHP_URL_HOST ) : $key );
			$url  = $p['url'] ?? '';
			$prods = $p['products'] ?? array();
			$count = 0;
			if ( is_array( $prods ) ) {
				$count = count( $prods );
			}
			$summary[] = array(
				'key'     => $key,
				'name'    => $name,
				'url'     => $url,
				'count'   => $count,
			);
		}

		return $summary;
	}

	/**
	 * Dynamically load all extracted products from profiles.json and scraper temporary files.
	 *
	 * @return array
	 */
	/**
	 * Retrieve native WooCommerce / WordPress products from the database.
	 * Used when the user unchecks the scraped products toggle (State 2 or State 4).
	 *
	 * @return array
	 */
	/** Parse one stored date value into a real timestamp; 0 when it cannot be trusted. */
	private static function catalog_parse_timestamp( $value ) {
		if ( is_object( $value ) && method_exists( $value, 'getTimestamp' ) ) {
			$timestamp = (int) $value->getTimestamp();
		} elseif ( is_int( $value ) || ( is_string( $value ) && preg_match( '/^\d{10,13}$/D', $value ) ) ) {
			$timestamp = (float) $value;
			if ( $timestamp > 9999999999 ) $timestamp /= 1000;
			$timestamp = (int) $timestamp;
		} elseif ( is_string( $value ) && preg_match( '/^\d{4}-\d{2}-\d{2}(?:[T\s]\d{2}:\d{2}(?::\d{2}(?:\.\d{1,6})?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/D', trim( $value ) ) ) {
			$timestamp = strtotime( trim( $value ) );
		} else {
			return 0;
		}
		return ( $timestamp && $timestamp > 0 && $timestamp <= time() + 86400 ) ? (int) $timestamp : 0;
	}

	/** A real creation/publication date only; never mistake an update time for creation. */
	public static function catalog_creation_timestamp( $raw ) {
		if ( ! is_array( $raw ) ) return 0;
		foreach ( array( 'date_created_gmt', 'date_created', 'created_at', 'createdAt', 'published_at', 'date_published', 'datePublished', 'first_seen_at', 'firstSeenAt', 'added_at' ) as $key ) {
			$timestamp = self::catalog_parse_timestamp( $raw[$key] ?? null );
			if ( $timestamp > 0 ) return $timestamp;
		}
		return 0;
	}

	/**
	 * Last real update time: the product's own modification date first, then the
	 * profile that stores it. Never invented when neither source has one.
	 *
	 * @param array      $raw     Product row as stored by the scraper.
	 * @param array|null $profile Profile that holds the product (optional).
	 * @return int Unix timestamp, or 0 when unknown.
	 */
	public static function catalog_update_timestamp( $raw, $profile = null ) {
		$keys = array( 'date_modified_gmt', 'date_modified', 'updated_at', 'updatedAt', 'date_updated', 'dateUpdated', 'last_updated', 'lastUpdated', 'modified_at', 'modifiedAt', 'last_update', 'lastUpdate' );
		foreach ( array( $raw, $profile ) as $source ) {
			if ( ! is_array( $source ) ) continue;
			foreach ( $keys as $key ) {
				$timestamp = self::catalog_parse_timestamp( $source[$key] ?? null );
				if ( $timestamp > 0 ) return $timestamp;
			}
		}
		return 0;
	}

	/** Remember first observation for newly discovered profile products, not an invented history. */
	public static function catalog_assign_first_seen( $products ) {
		if ( ! is_array( $products ) || ! $products ) return $products;
		$opt = 'amphp_catalog_first_seen_v1';
		$state = get_option( $opt, false );
		$lock_key = 'amphp_catalog_first_seen_lock';
		$locked = false;
		if ( function_exists( 'add_option' ) && function_exists( 'update_option' ) && function_exists( 'delete_option' ) ) {
			$prior = (int) get_option( $lock_key, 0 );
			if ( $prior && $prior < time() - 300 ) delete_option( $lock_key );
			$locked = add_option( $lock_key, time(), '', false );
		}
		try {
			if ( $locked ) $state = get_option( $opt, false );
			$initialized = is_array( $state ) && ! empty( $state['initialized'] ) && is_array( $state['items'] ?? null );
			$seen = $initialized ? $state['items'] : array();
			$changed = ! $initialized; $now = time();
			foreach ( $products as &$product ) {
				$key = (string) ( $product['_catalog_seen_key'] ?? '' );
				if ( $key === '' ) continue;
				if ( ! array_key_exists( $key, $seen ) && $locked ) {
					// Existing undated products at activation have unknown historical dates.
					$seen[$key] = $initialized ? $now : 0;
					$changed = true;
				}
				if ( empty( $product['created_ts'] ) && ! empty( $seen[$key] ) ) $product['created_ts'] = (int) $seen[$key];
				unset( $product['_catalog_seen_key'] );
			}
			unset( $product );
			if ( $locked && $changed ) update_option( $opt, array( 'initialized' => true, 'items' => $seen ), false );
		} finally {
			if ( $locked ) delete_option( $lock_key );
		}
		return $products;
	}

	public static function get_woocommerce_native_products() {
		$products = array();

		if ( function_exists( 'wc_get_products' ) ) {
			$wc_prods = wc_get_products( array(
				'limit'   => -1, /* v13.3.8: همهٔ محصولات ووکامرس */
				'status'  => 'publish',
				'orderby' => 'date',
				'order'   => 'DESC',
			) );

			if ( ! empty( $wc_prods ) && is_array( $wc_prods ) ) {
				foreach ( $wc_prods as $wp_prod ) {
					if ( ! is_object( $wp_prod ) ) continue;
					$p_id = $wp_prod->get_id();
					$price = (float) $wp_prod->get_price();
					$reg_price = (float) $wp_prod->get_regular_price();
					$sale_price = (float) $wp_prod->get_sale_price();
					$has_discount = ( $sale_price > 0 && $reg_price > $sale_price );
					$discount_pct = ( $has_discount && $reg_price > 0 ) ? round( ( ( $reg_price - $sale_price ) / $reg_price ) * 100 ) : 0;

					$img_id = $wp_prod->get_image_id();
					$img_url = $img_id ? wp_get_attachment_image_url( $img_id, 'full' ) : '';
					if ( empty( $img_url ) || self::is_bad_product_image( $img_url ) ) {
						$scraped_img = get_post_meta( $p_id, '_scraped_image_url', true );
						$ai_img = get_post_meta( $p_id, '_amphp_ai_image_url', true );
						if ( $ai_img && ! self::is_bad_product_image( $ai_img ) ) {
							$img_url = $ai_img;
						} elseif ( $scraped_img && ! self::is_bad_product_image( $scraped_img ) ) {
							$img_url = $scraped_img;
						} else {
							$img_url = ''; /* v13.3.14: never show WC/Snapp placeholder in storefront */
						}
					}

					$cat_list = wc_get_product_category_list( $p_id );
					$clean_cat = wp_strip_all_tags( $cat_list );
					if ( empty( $clean_cat ) ) {
						$clean_cat = 'کالای عمومی';
					}

					$desc = wp_strip_all_tags( $wp_prod->get_short_description() ?: $wp_prod->get_description() );

					$products[] = array(
						'id'                  => 'wc_' . $p_id,
						'wc_id'               => $p_id,
						'created_ts'          => self::catalog_creation_timestamp( array( 'date_created' => $wp_prod->get_date_created() ) ),
						'updated_ts'          => self::catalog_update_timestamp( array( 'date_modified' => method_exists( $wp_prod, 'get_date_modified' ) ? $wp_prod->get_date_modified() : null ) ),
						'title'               => $wp_prod->get_name(),
						'has_price'           => ( $price > 0 ),
						'original_price'      => $reg_price ?: $price,
						'price'               => $price,
						'price_formatted'     => number_format( $price ) . ' تومان',
						'old_price'           => $has_discount ? $reg_price : 0,
						'old_price_formatted' => $has_discount ? ( number_format( $reg_price ) . ' تومان' ) : '',
						'has_discount'        => $has_discount,
						'discount_pct'        => $discount_pct,
						'image'               => $img_url,
						'gallery'             => array( $img_url ),
						'category'            => $clean_cat,
						'description'         => $desc,
						'in_stock'            => $wp_prod->is_in_stock(),
						'source'              => 'woocommerce',
						'source_label'        => 'ووکامرس',
					);
				}
			}
		}

		// Fallback to get_posts if wc_get_products returned empty
		if ( empty( $products ) ) {
			$raw_posts = get_posts( array(
				'post_type'      => 'product',
				'post_status'    => 'publish',
				'posts_per_page' => -1, /* v13.3.8 all */
			) );

			if ( ! empty( $raw_posts ) ) {
				foreach ( $raw_posts as $post ) {
					$pid = $post->ID;
					$price = (float) get_post_meta( $pid, '_price', true );
					$reg_price = (float) get_post_meta( $pid, '_regular_price', true );
					$sale_price = (float) get_post_meta( $pid, '_sale_price', true );
					$has_discount = ( $sale_price > 0 && $reg_price > $sale_price );
					$discount_pct = ( $has_discount && $reg_price > 0 ) ? round( ( ( $reg_price - $sale_price ) / $reg_price ) * 100 ) : 0;

					$img = get_the_post_thumbnail_url( $pid, 'full' );
					if ( empty( $img ) ) {
						$img = get_post_meta( $pid, '_scraped_image_url', true );
					}

					$cats = wp_get_post_terms( $pid, 'product_cat', array( 'fields' => 'names' ) );
					$cat = ( ! empty( $cats ) && ! is_wp_error( $cats ) ) ? $cats[0] : 'کالای عمومی';

					$products[] = array(
						'id'                  => 'wc_' . $pid,
						'wc_id'               => $pid,
						'created_ts'          => self::catalog_creation_timestamp( array( 'date_created_gmt' => $post->post_date_gmt ?? '', 'date_created' => $post->post_date ?? '' ) ),
						'updated_ts'          => self::catalog_update_timestamp( array( 'date_modified_gmt' => $post->post_modified_gmt ?? '', 'date_modified' => $post->post_modified ?? '' ) ),
						'title'               => get_the_title( $pid ),
						'has_price'           => ( $price > 0 ),
						'original_price'      => $reg_price ?: $price,
						'price'               => $price,
						'price_formatted'     => number_format( $price ) . ' تومان',
						'old_price'           => $has_discount ? $reg_price : 0,
						'old_price_formatted' => $has_discount ? ( number_format( $reg_price ) . ' تومان' ) : '',
						'has_discount'        => $has_discount,
						'discount_pct'        => $discount_pct,
						'image'               => $img ?: '',
						'gallery'             => array( $img ?: '' ),
						'category'            => $cat,
						'description'         => wp_strip_all_tags( $post->post_excerpt ?: $post->post_content ),
						'in_stock'            => true,
						'source'              => 'woocommerce',
						'source_label'        => 'ووکامرس',
					);
				}
			}
		}

		return $products;
	}

	/**
	 * v13.3.8: همهٔ محصولات استخراج‌شده از profiles.json (بدون سقف).
	 * مسیر پروفایل مثل get_profiles_summary چندجا چک می‌شود.
	 *
	 * @return array
	 */
	public static function find_profiles_json_path() {
		$candidates = array(
			plugin_dir_path( __FILE__ ) . 'profiles.json',
			dirname( __FILE__ ) . '/profiles.json',
			defined( 'WP_CONTENT_DIR' ) ? WP_CONTENT_DIR . '/uploads/profiles.json' : '',
			defined( 'WP_CONTENT_DIR' ) ? WP_CONTENT_DIR . '/uploads/amphp/profiles.json' : '',
			dirname( plugin_dir_path( __FILE__ ) ) . '/profiles.json',
		);
		// کنار scraper4.php اگر agent جدا باشد
		$scraper_sib = dirname( __FILE__ ) . '/scraper4.php';
		if ( is_file( $scraper_sib ) ) {
			$candidates[] = dirname( $scraper_sib ) . '/profiles.json';
		}
		foreach ( $candidates as $cand ) {
			if ( ! empty( $cand ) && is_file( $cand ) && is_readable( $cand ) ) {
				return $cand;
			}
		}
		return '';
	}


	/**
	 * v13.3.8: منبع کاتالوگ ویترین — scraper | woocommerce | merge
	 */
	public static function resolve_catalog_source( $settings = null ) {
		if ( ! is_array( $settings ) ) {
			$settings = self::get_settings();
		}
		$cs = sanitize_key( (string) ( $settings['catalog_source'] ?? '' ) );
		if ( in_array( $cs, array( 'scraper', 'woocommerce', 'merge' ), true ) ) {
			return $cs;
		}
		return ! empty( $settings['enable_scraped_products'] ) ? 'scraper' : 'woocommerce';
	}

	public static function catalog_dedupe_key( $p ) {
		if ( ! is_array( $p ) ) {
			return '';
		}
		$title = function_exists( 'mb_strtolower' )
			? mb_strtolower( trim( (string) ( $p['title'] ?? '' ) ), 'UTF-8' )
			: strtolower( trim( (string) ( $p['title'] ?? '' ) ) );
		$title = preg_replace( '/\s+/u', ' ', $title );
		$sku = trim( (string) ( $p['sku'] ?? $p['key'] ?? '' ) );
		if ( $sku !== '' ) {
			$norm = function_exists( 'mb_strtolower' ) ? mb_strtolower( $sku, 'UTF-8' ) : strtolower( $sku );
			return 'sku:' . $norm;
		}
		return 't:' . md5( $title );
	}

	public static function merge_catalog_products( $primary, $secondary, $prefer = 'scraper' ) {
		$out  = array();
		$seen = array();
		$prefer = in_array( $prefer, array( 'scraper', 'woocommerce', 'keep_both' ), true ) ? $prefer : 'scraper';
		foreach ( array( $primary, $secondary ) as $list ) {
			foreach ( (array) $list as $p ) {
				if ( ! is_array( $p ) ) {
					continue;
				}
				if ( trim( (string) ( $p['title'] ?? '' ) ) === '' ) {
					continue;
				}
				if ( $prefer === 'keep_both' ) {
					$idk = 'id:' . (string) ( $p['id'] ?? '' );
					if ( $idk !== 'id:' && isset( $seen[ $idk ] ) ) {
						continue;
					}
					$seen[ $idk ] = true;
					$out[] = $p;
					continue;
				}
				$dk = self::catalog_dedupe_key( $p );
				if ( $dk === '' ) {
					$dk = 'id:' . (string) ( $p['id'] ?? uniqid( 'p', true ) );
				}
				if ( isset( $seen[ $dk ] ) ) {
					continue;
				}
				$seen[ $dk ] = true;
				$out[] = $p;
			}
		}
		return $out;
	}

	/** Map scraper product keys to their original array indexes without dropping duplicates. */
	public static function profile_product_entry_key( $entry, $index ) {
		if ( is_array( $entry ) && isset( $entry[1] ) && is_array( $entry[1] ) ) {
			return (string) ( $entry[0] ?? $index );
		}
		return (string) ( is_array( $entry ) ? ( $entry['key'] ?? $entry['id'] ?? $index ) : $index );
	}

	public static function profile_product_key_map( $entries ) {
		$keys = array();
		foreach ( $entries as $index => $entry ) {
			$keys[ self::profile_product_entry_key( $entry, $index ) ][] = $index;
		}
		return $keys;
	}

	/** Stable for a unique scraper key, scoped to the profile; duplicates use their index. */
	public static function profile_product_id( $profile_key, $entry_key, $entry, $key_map ) {
		$key = self::profile_product_entry_key( $entry, $entry_key );
		$duplicate_index = count( $key_map[ $key ] ?? array() ) > 1 ? (string) $entry_key : '';
		return 'sp_' . md5( wp_json_encode( array( (string) $profile_key, $key, $duplicate_index ), JSON_UNESCAPED_UNICODE ) );
	}


	/** Build an authoritative, request-local index from current profiles, never from WC or temp caches. */
	public static function profile_purchase_index() {
		static $index = null;
		if ( null !== $index ) { return $index; }
		$index = array( 'ids' => array(), 'titles' => array() );
		$path = self::find_profiles_json_path();
		$data = $path !== '' && is_readable( $path ) ? json_decode( (string) file_get_contents( $path ), true ) : null;
		if ( ! is_array( $data ) ) { return $index; }
		foreach ( $data as $profile => $group ) {
			$entries = is_array( $group['products'] ?? null ) ? $group['products'] : array();
			$keys = self::profile_product_key_map( $entries );
			foreach ( $entries as $key => $entry ) {
				$raw = is_array( $entry ) && isset( $entry[1] ) && is_array( $entry[1] ) ? $entry[1] : $entry;
				if ( ! is_array( $raw ) ) { continue; }
				$title = trim( (string) ( $raw['title'] ?? $raw['name'] ?? '' ) );
				if ( $title === '' ) { continue; }
				$legacy = md5( $title . (string) ( $raw['link'] ?? $raw['url'] ?? '' ) );
				$stable = self::profile_product_id( $profile, $key, $entry, $keys );
				$index['ids'][$legacy] = $title;
				$index['ids'][$stable] = $title;
				$index['titles'][$title] = ( $index['titles'][$title] ?? 0 ) + 1;
			}
		}
		return $index;
	}

	public static function profile_purchase_id_allowed( $id ) {
		$index = self::profile_purchase_index();
		return is_scalar( $id ) && isset( $index['ids'][(string) $id] );
	}

	public static function profile_wc_product_allowed( $product ) {
		if ( self::resolve_catalog_source() !== 'scraper' ) { return true; }
		if ( is_numeric( $product ) && function_exists( 'wc_get_product' ) ) { $product = wc_get_product( $product ); }
		if ( ! is_object( $product ) || ! method_exists( $product, 'get_id' ) ) { return false; }
		$id = (int) $product->get_id();
		if ( method_exists( $product, 'get_parent_id' ) && $product->get_parent_id() ) { $id = (int) $product->get_parent_id(); }
		foreach ( array( '_amphp_profile_id', '_scraped_hash' ) as $key ) {
			$profile_id = get_post_meta( $id, $key, true );
			if ( self::profile_purchase_id_allowed( $profile_id ) ) {
				$index = self::profile_purchase_index();
				if ( trim( (string) get_the_title( $id ) ) === $index['ids'][(string) $profile_id] ) { return true; }
			}
		}
		// Compatibility for older direct syncs, which stored no profile ID. Never infer
		// membership from title for unrelated WC products; ambiguous titles fail closed.
		if ( get_post_meta( $id, '_amphp_sync_via', true ) === 'direct' ) {
			$title = trim( (string) get_the_title( $id ) );
			$index = self::profile_purchase_index();
			return $title !== '' && ( $index['titles'][$title] ?? 0 ) === 1;
		}
		return false;
	}

	public static function profile_only_wc_filter( $value, $product ) {
		return self::profile_wc_product_allowed( $product ) ? $value : false;
	}

	public static function profile_only_check_cart() {
		if ( self::resolve_catalog_source() !== 'scraper' || ! function_exists( 'WC' ) || ! WC()->cart ) { return; }
		foreach ( WC()->cart->get_cart() as $item ) {
			if ( ! self::profile_wc_product_allowed( $item['data'] ?? null ) ) {
				wc_add_notice( 'یکی از کالاهای سبد در محصولات فعلی پروفایل‌ها نیست. برای ادامه آن را حذف کنید.', 'error' );
				return;
			}
		}
	}

	/** Reject stale or forged storefront carts before creating an order or clearing the WC cart. */
	public static function profile_cart_items_allowed( $items ) {
		if ( self::resolve_catalog_source() !== 'scraper' ) { return true; }
		foreach ( $items as $item ) {
			if ( ! is_array( $item ) || ! self::profile_purchase_id_allowed( $item['id'] ?? $item['hash'] ?? '' ) ) { return false; }
			$index = self::profile_purchase_index();
			$id = (string) ( $item['id'] ?? $item['hash'] ?? '' );
			if ( ! isset( $item['title'] ) || trim( (string) $item['title'] ) !== $index['ids'][$id] ) { return false; }
		}
		return true;
	}


	/** Public restrictions must not interfere with product management or background sync. */
	public static function profile_public_restrictions_active() {
		if ( self::resolve_catalog_source() !== 'scraper' ) { return false; }
		if ( defined( 'WP_CLI' ) && WP_CLI || function_exists( 'wp_doing_cron' ) && wp_doing_cron() ) { return false; }
		if ( ! empty( $GLOBALS['amphp_torob_feed_request'] ) ) { return true; }
		if ( function_exists( 'current_user_can' ) && current_user_can( 'manage_woocommerce' ) ) { return false; }
		if ( function_exists( 'is_admin' ) && is_admin() && ! ( function_exists( 'wp_doing_ajax' ) && wp_doing_ajax() ) ) { return false; }
		return true;
	}

	/** Index WC parents in one database read; used before pagination, never stored as a stale cache. */
	public static function profile_public_wc_ids() {
		static $allowed = null;
		if ( null !== $allowed ) { return $allowed; }
		$allowed = array();
		global $wpdb;
		$index = self::profile_purchase_index();
		if ( empty( $index['ids'] ) || ! isset( $wpdb->posts, $wpdb->postmeta ) ) { return $allowed; }
		$sql = "SELECT p.ID, p.post_title, pm.meta_key, pm.meta_value FROM {$wpdb->posts} p INNER JOIN {$wpdb->postmeta} pm ON pm.post_id=p.ID AND pm.meta_key IN ('_amphp_profile_id','_scraped_hash','_amphp_sync_via') WHERE p.post_type='product' AND p.post_status='publish'";
		$rows = $wpdb->get_results( $sql, ARRAY_A );
		if ( ! is_array( $rows ) ) { return $allowed; }
		foreach ( $rows as $row ) {
			$id = (int) $row['ID']; $title = trim( (string) $row['post_title'] ); $value = (string) $row['meta_value'];
			if ( $id <= 0 || $title === '' ) { continue; }
			if ( ( $row['meta_key'] === '_amphp_profile_id' || $row['meta_key'] === '_scraped_hash' ) && isset( $index['ids'][$value] ) && $index['ids'][$value] === $title ) { $allowed[$id] = $id; }
			if ( $row['meta_key'] === '_amphp_sync_via' && $value === 'direct' && ( $index['titles'][$title] ?? 0 ) === 1 ) { $allowed[$id] = $id; }
		}
		return array_values( $allowed );
	}

	/** Restrict SQL before LIMIT and counts; supports mixed searches and product variations. */
	public static function profile_public_products_where( $where, $query ) {
		if ( ! self::profile_public_restrictions_active() || ! is_object( $query ) || ! method_exists( $query, 'get' ) ) { return $where; }
		$type = $query->get( 'post_type' );
		$types = is_array( $type ) ? $type : array( $type );
		$is_search = method_exists( $query, 'is_search' ) && $query->is_search();
		if ( ! $is_search && ! in_array( 'product', $types, true ) && ! in_array( 'product_variation', $types, true ) && ! in_array( 'any', $types, true ) ) { return $where; }
		// Let direct product pages resolve, then return an explicit non-redirecting 404.
		if ( method_exists( $query, 'is_singular' ) && $query->is_singular( 'product' ) && empty( $GLOBALS['amphp_torob_feed_request'] ) ) { return $where; }
		global $wpdb;
		$ids = self::profile_public_wc_ids();
		$ids_sql = empty( $ids ) ? '0' : implode( ',', array_map( 'intval', $ids ) );
		return $where . " AND ({$wpdb->posts}.post_type NOT IN ('product','product_variation') OR ({$wpdb->posts}.post_type='product' AND {$wpdb->posts}.ID IN ({$ids_sql})) OR ({$wpdb->posts}.post_type='product_variation' AND {$wpdb->posts}.post_parent IN ({$ids_sql})))";
	}

	/** Do not let the plugin's optional 404-to-shop redirect expose product information. */
	public static function profile_hide_direct_product() {
		if ( ! self::profile_public_restrictions_active() || ! function_exists( 'is_singular' ) || ! is_singular( 'product' ) ) { return; }
		if ( self::profile_wc_product_allowed( get_queried_object_id() ) ) { return; }
		global $wp_query;
		$wp_query->set_404();
		status_header( 404 ); nocache_headers();
		header( 'X-Robots-Tag: noindex, nofollow', true );
		$template = get_404_template();
		if ( $template ) { include $template; }
		exit;
	}

	/** Official WCPE feed also supports individual ID/slug lookups outside WP_Query. */
	public static function profile_filter_torob_request( $response, $handler, $request ) {
		if ( ! is_object( $request ) || rtrim( $request->get_route(), '/' ) !== '/wcpe/v1/products' || self::resolve_catalog_source() !== 'scraper' ) { return $response; }
		$GLOBALS['amphp_torob_feed_request'] = true;
		$ids = $request->get_param( 'products' );
		if ( is_scalar( $ids ) && (string) $ids !== '' ) {
			$allowed = array();
			foreach ( explode( ',', (string) $ids ) as $id ) {
				$id = (int) trim( $id );
				if ( $id > 0 && self::profile_wc_product_allowed( $id ) ) { $allowed[] = $id; }
			}
			// -1 makes WCPE choose the list-lookup path but resolves to no product.
			$request->set_param( 'products', $allowed ? implode( ',', $allowed ) : '-1' );
		}
		$slugs = $request->get_param( 'slugs' );
		if ( is_scalar( $slugs ) && (string) $slugs !== '' && empty( $ids ) ) {
			$allowed = array();
			foreach ( explode( ',', urldecode( (string) $slugs ) ) as $slug ) {
				$post = get_page_by_path( trim( $slug ), OBJECT, 'product' );
				if ( $post && self::profile_wc_product_allowed( $post->ID ) ) { $allowed[] = trim( $slug ); }
			}
			if ( $allowed ) { $request->set_param( 'slugs', implode( ',', $allowed ) ); }
			else { $request->set_param( 'products', '-1' ); }
		}
		return $response;
	}

	public static function profile_finish_torob_request( $response, $handler, $request ) {
		if ( is_object( $request ) && rtrim( $request->get_route(), '/' ) === '/wcpe/v1/products' ) { unset( $GLOBALS['amphp_torob_feed_request'] ); }
		return $response;
	}

	public static function profile_hide_store_api_item( $result, $server, $request ) {
		if ( null !== $result || ! self::profile_public_restrictions_active() || ! is_object( $request ) ) { return $result; }
		if ( preg_match( '#^/wc/store(?:/v1)?/products/(\d+)/?$#', $request->get_route(), $match ) && ! self::profile_wc_product_allowed( (int) $match[1] ) ) {
			return new WP_Error( 'woocommerce_rest_product_invalid_id', 'محصول یافت نشد.', array( 'status' => 404 ) );
		}
		return $result;
	}

	/** Profile-only Torob Product API v3. Token verification always precedes catalog access. */
	public static function register_torob_profile_route() {
		register_rest_route( 'amphp/v1', '/torob/products', array(
			'methods' => 'POST', 'callback' => array( __CLASS__, 'torob_profile_rest' ),
			'permission_callback' => array( __CLASS__, 'torob_profile_permission' ),
		) );
	}

	public static function torob_decode_base64url( $input ) {
		if ( ! is_string( $input ) || $input === '' || ! preg_match( '/^[A-Za-z0-9_-]+$/D', $input ) ) { return false; }
		$decoded = base64_decode( strtr( $input, '-_', '+/' ) . str_repeat( '=', ( 4 - strlen( $input ) % 4 ) % 4 ), true );
		if ( $decoded === false || rtrim( strtr( base64_encode( $decoded ), '+/', '-_' ), '=' ) !== $input ) { return false; }
		return $decoded;
	}

	/** $public_key is injectable solely for isolated tests; the REST route always uses Torob's key. */
	public static function torob_validate_jwt( $jwt, $version, $audience, $public_key = null, $now = null ) {
		if ( ! function_exists( 'sodium_crypto_sign_verify_detached' ) || $version !== '1' || ! is_string( $jwt ) || strlen( $jwt ) > 8192 || ! is_string( $audience ) || $audience === '' ) { return false; }
		$parts = explode( '.', $jwt );
		if ( count( $parts ) !== 3 ) { return false; }
		$header_raw = self::torob_decode_base64url( $parts[0] ); $claims_raw = self::torob_decode_base64url( $parts[1] ); $signature = self::torob_decode_base64url( $parts[2] );
		if ( $header_raw === false || $claims_raw === false || $signature === false || strlen( $signature ) !== 64 ) { return false; }
		$header = json_decode( $header_raw, true ); $claims = json_decode( $claims_raw, true );
		if ( ! is_array( $header ) || ! is_array( $claims ) || ( $header['alg'] ?? '' ) !== 'EdDSA' || ( $header['typ'] ?? '' ) !== 'JWT' || ( $header['v'] ?? null ) !== 1 ) { return false; }
		$key = $public_key === null ? base64_decode( 't6Mu4T0pBORY11W+QeM35UsmLO3vsf+6yKpFDEImFk0=', true ) : $public_key;
		if ( ! is_string( $key ) || strlen( $key ) !== 32 ) { return false; }
		try { if ( ! sodium_crypto_sign_verify_detached( $signature, $parts[0] . '.' . $parts[1], $key ) ) { return false; } } catch ( \Throwable $e ) { return false; }
		$now = $now === null ? time() : (int) $now;
		if ( ! isset( $claims['exp'], $claims['nbf'], $claims['aud'] ) || ! is_int( $claims['exp'] ) || ! is_int( $claims['nbf'] ) || ! is_string( $claims['aud'] ) ) { return false; }
		return $claims['exp'] > $now && $claims['nbf'] <= $now && hash_equals( strtolower( $audience ), strtolower( $claims['aud'] ) );
	}

	public static function torob_profile_permission( $request ) {
		if ( ! function_exists( 'sodium_crypto_sign_verify_detached' ) ) { return new WP_Error( 'amphp_torob_crypto_missing', 'PHP sodium is required.', array( 'status' => 503 ) ); }
		$site = wp_parse_url( rest_url( 'amphp/v1/torob/products' ) );
		$host = strtolower( (string) ( $site['host'] ?? '' ) );
		if ( isset( $site['port'] ) ) { $host .= ':' . (int) $site['port']; }
		$token = $request->get_header( 'X-Torob-Token' ); $version = $request->get_header( 'X-Torob-Token-Version' );
		if ( ! self::torob_validate_jwt( $token, (string) $version, $host ) ) { return new WP_Error( 'amphp_torob_unauthorized', 'Invalid Torob token.', array( 'status' => 401 ) ); }
		return true;
	}

	public static function torob_text( $value, $length ) {
		$value = is_scalar( $value ) ? trim( wp_strip_all_tags( (string) $value ) ) : '';
		return function_exists( 'mb_substr' ) ? mb_substr( $value, 0, $length, 'UTF-8' ) : preg_replace( '/^(.{0,' . (int) $length . '}).*$/us', '$1', $value );
	}

	public static function torob_profile_stock( $raw, $fallback ) {
		if ( isset( $raw['in_stock'] ) && is_string( $raw['in_stock'] ) ) {
			$v = strtolower( trim( $raw['in_stock'] ) );
			if ( in_array( $v, array( 'false', 'no', '0', 'outofstock', 'out_of_stock' ), true ) ) return false;
		}
		return (bool) $fallback;
	}

	public static function torob_profile_url( $id ) { return add_query_arg( 'product', $id, home_url( '/' ) ); }

	/** Build a compressed short-lived snapshot; price/date changes are observed, never guessed. */
	public static function torob_profile_snapshot() {
		$settings = self::get_settings();
		if ( self::resolve_catalog_source( $settings ) !== 'scraper' || empty( $settings['enable_shop_takeover'] ) || in_array( (string) ( $settings['store_template'] ?? '' ), array( 'native', 'native-wp' ), true ) ) {
			return new WP_Error( 'amphp_torob_mode', 'Profile-only React storefront must be enabled.', array( 'status' => 503 ) );
		}
		$path = self::find_profiles_json_path();
		if ( $path === '' || ! is_readable( $path ) || ! function_exists( 'gzencode' ) || ! function_exists( 'gzdecode' ) ) { return new WP_Error( 'amphp_torob_unavailable', 'Profile file or compression unavailable.', array( 'status' => 503 ) ); }
		$digest = @hash_file( 'sha256', $path );
		if ( ! is_string( $digest ) ) { return new WP_Error( 'amphp_torob_read_error', 'Profile file cannot be read.', array( 'status' => 503 ) ); }
		$key = 'amphp_torob_' . substr( hash( 'sha256', $digest . wp_json_encode( $settings ) . home_url( '/' ) . 'v1' ), 0, 32 );
		$cached = get_transient( $key );
		if ( is_string( $cached ) ) { $json = @gzdecode( base64_decode( $cached, true ) ); $data = is_string( $json ) ? json_decode( $json, true ) : null; if ( is_array( $data ) && isset( $data['items'], $data['orders'] ) ) { return $data; } }
		$lock = 'amphp_torob_snapshot_lock'; $old = (int) get_option( $lock, 0 );
		if ( $old && $old < time() - 300 ) { delete_option( $lock ); }
		if ( ! add_option( $lock, time(), '', false ) ) { return new WP_Error( 'amphp_torob_busy', 'Catalog snapshot is being built. Retry shortly.', array( 'status' => 503 ) ); }
		try {
			$raw = @file_get_contents( $path ); $decoded = is_string( $raw ) ? json_decode( $raw, true ) : null;
			if ( ! is_array( $decoded ) || ! hash_equals( $digest, hash( 'sha256', $raw ) ) ) { return new WP_Error( 'amphp_torob_read_error', 'Profiles unavailable or changed during read.', array( 'status' => 503 ) ); }
			unset( $raw );
			$state = get_option( 'amphp_torob_observed_v1', array() ); if ( ! is_array( $state ) ) { $state = array(); }
			$state_changed = false; $items = array(); $now = time();
			$currency = strtolower( (string) ( $settings['currency_symbol'] ?? 'تومان' ) );
			$in_rial = $currency === 'irr' || $currency === 'rial' || strpos( $currency, 'ریال' ) !== false;
			/* v13.3.46: resolve the WooCommerce image for every image-less row in one batch
			   instead of two queries per row. */
			$fallback_rows = array();
			foreach ( $decoded as $profile_key => $group ) {
				if ( ! is_array( $group ) || ! is_array( $group['products'] ?? null ) ) { continue; }
				$keys = self::profile_product_key_map( $group['products'] );
				foreach ( $group['products'] as $entry_key => $entry ) {
					$prod = is_array( $entry ) && isset( $entry[1] ) && is_array( $entry[1] ) ? $entry[1] : $entry;
					if ( ! is_array( $prod ) ) { continue; }
					$id = self::profile_product_id( $profile_key, $entry_key, $entry, $keys );
					$title = self::torob_text( $prod['title'] ?? $prod['name'] ?? '', 500 );
					if ( $title === '' ) { continue; }
					$img = $prod['image'] ?? $prod['img'] ?? '';
					$gallery = is_array( $prod['images'] ?? null ) ? $prod['images'] : ( is_array( $prod['gallery'] ?? null ) ? $prod['gallery'] : array() );
					if ( empty( $img ) && ! empty( $gallery[0] ) ) { $img = $gallery[0]; }
					$img_res = self::resolve_product_images( array_merge( $prod, array( 'image' => $img, 'gallery' => $gallery ) ) );
					if ( '' === $img_res['image'] ) {
						$row_key = trim( (string) ( $prod['key'] ?? '' ) );
						if ( '' === $row_key ) { $row_key = self::profile_product_entry_key( $entry, $entry_key ); }
						$fallback_rows[] = array( 'key' => $row_key, 'id' => $id, 'stable_id' => $id, 'title' => $title, 'image' => '', 'source' => 'scraper' );
					}
				}
			}
			$fallback_map = array();
			if ( ! empty( $fallback_rows ) ) {
				foreach ( self::apply_woocommerce_image_fallback( $fallback_rows ) as $resolved_row ) {
					if ( ! empty( $resolved_row['image'] ) ) { $fallback_map[ (string) $resolved_row['id'] ] = (string) $resolved_row['image']; }
				}
			}
			unset( $fallback_rows );
			foreach ( $decoded as $profile_key => &$group ) {
				if ( ! is_array( $group ) || ! is_array( $group['products'] ?? null ) ) { continue; }
				$keys = self::profile_product_key_map( $group['products'] );
				foreach ( $group['products'] as $entry_key => &$entry ) {
					$prod = is_array( $entry ) && isset( $entry[1] ) && is_array( $entry[1] ) ? $entry[1] : $entry;
					if ( ! is_array( $prod ) ) { unset( $group['products'][$entry_key], $entry ); continue; }
					$id = self::profile_product_id( $profile_key, $entry_key, $entry, $keys );
					$title = self::torob_text( $prod['title'] ?? $prod['name'] ?? '', 500 );
					if ( $title === '' ) { unset( $group['products'][$entry_key], $entry, $prod ); continue; }
					$price_calc = self::calculate_price( $prod, $settings );
					$price = max( 0, (int) round( (float) $price_calc['adjusted'] / ( $in_rial ? 10 : 1 ) ) );
					$stock = true;
					if ( array_key_exists( 'in_stock', $prod ) ) { $stock = (bool) $prod['in_stock']; }
					elseif ( isset( $prod['stock'] ) && is_numeric( $prod['stock'] ) ) { $stock = (int) $prod['stock'] > 0; }
					elseif ( ! empty( $prod['unavailable'] ) || ! empty( $prod['out_of_stock'] ) ) { $stock = false; }
					$available = self::torob_profile_stock( $prod, $stock ) && ! empty( $price_calc['has_valid_source_price'] ) && $price > 0;
					$img = $prod['image'] ?? $prod['img'] ?? '';
					$gallery = is_array( $prod['images'] ?? null ) ? $prod['images'] : ( is_array( $prod['gallery'] ?? null ) ? $prod['gallery'] : array() );
					if ( empty( $img ) && ! empty( $gallery[0] ) ) $img = $gallery[0];
					$img_res = self::resolve_product_images( array_merge( $prod, array( 'image' => $img, 'gallery' => $gallery ) ) );
					if ( '' === $img_res['image'] && isset( $fallback_map[ $id ] ) ) { $img_res['image'] = $fallback_map[ $id ]; }
					$images = array(); foreach ( array_merge( array( $img_res['image'] ), (array) $img_res['gallery'] ) as $image ) {
						if ( is_string( $image ) && strlen( $image ) <= 1000 && preg_match( '~^https?://~i', $image ) && filter_var( $image, FILTER_VALIDATE_URL ) && ! in_array( $image, $images, true ) ) { $images[] = $image; if ( count( $images ) >= 10 ) break; }
					}
					$cat = $prod['category'] ?? $prod['cat'] ?? 'عمومی'; if ( is_array( $cat ) ) $cat = $cat['name'] ?? $cat[0] ?? 'عمومی';
					$desc = $prod['short_desc'] ?? $prod['shortDesc'] ?? $prod['long_desc'] ?? $prod['longDesc'] ?? $prod['description'] ?? $prod['desc'] ?? '';
					$item = array( 'page_unique' => $id, 'page_url' => self::torob_profile_url( $id ), 'title' => $title, 'current_price' => $available ? $price : 0, 'availability' => $available, 'category_name' => self::torob_text( $cat, 200 ), 'image_links' => $images, 'spec' => (object) array(), 'short_desc' => self::torob_text( $desc, 500 ) );
					$old_price = max( 0, (int) round( (float) $price_calc['old_price'] / ( $in_rial ? 10 : 1 ) ) );
					if ( $available && $old_price > $price ) { $item['old_price'] = $old_price; }
					$encoded_item = wp_json_encode( $item, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES );
					if ( ! is_string( $encoded_item ) ) { return new WP_Error( 'amphp_torob_bad_data', 'A profile product cannot be encoded.', array( 'status' => 503 ) ); }
					$fingerprint = hash( 'sha256', $encoded_item ); $prior = is_array( $state[$id] ?? null ) ? $state[$id] : array();
					$created = self::catalog_creation_timestamp( $prod ); $added = $created > 0 ? $created : (int) ( $prior['added'] ?? $now );
					$updated = ( ! empty( $prior['hash'] ) && hash_equals( (string) $prior['hash'], $fingerprint ) ) ? (int) ( $prior['updated'] ?? $now ) : $now;
					$next_state = array( 'hash' => $fingerprint, 'added' => $added, 'updated' => $updated );
					if ( $next_state !== $prior ) { $state[$id] = $next_state; $state_changed = true; }
					$item['date_added'] = gmdate( 'c', $added ); $item['date_updated'] = gmdate( 'c', $updated );
					$items[$id] = wp_json_encode( $item, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES );
					unset( $group['products'][$entry_key], $entry, $prod );
				}
				unset( $group['products'], $group );
			}
			unset( $group, $decoded );
			if ( ! hash_equals( $digest, (string) @hash_file( 'sha256', $path ) ) ) { return new WP_Error( 'amphp_torob_changed', 'Profiles changed during build. Retry.', array( 'status' => 503 ) ); }
			if ( $state_changed && ! update_option( 'amphp_torob_observed_v1', $state, false ) ) { return new WP_Error( 'amphp_torob_state_failed', 'Catalog observation state could not be saved.', array( 'status' => 503 ) ); }
			$orders = array();
			foreach ( array( 'date_added_desc', 'date_updated_desc', 'product_id_desc' ) as $sort ) {
				$ids = array_keys( $items );
				usort( $ids, function( $a, $b ) use ( &$state, $sort ) { if ( $sort !== 'product_id_desc' ) { $field = $sort === 'date_added_desc' ? 'added' : 'updated'; $d = $state[$b][$field] <=> $state[$a][$field]; if ( $d !== 0 ) return $d; } return strcmp( $b, $a ); } );
				$orders[$sort] = $ids;
			}
			unset( $state );
			$snapshot = array( 'items' => $items, 'orders' => $orders );
			$encoded = wp_json_encode( $snapshot, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES );
			$compressed = is_string( $encoded ) ? gzencode( $encoded, 6 ) : false;
			if ( $compressed === false || ! set_transient( $key, base64_encode( $compressed ), 5 * MINUTE_IN_SECONDS ) ) { return new WP_Error( 'amphp_torob_cache_failed', 'Catalog cache could not be saved.', array( 'status' => 503 ) ); }
			$old_key = get_option( 'amphp_torob_cache_key', '' ); update_option( 'amphp_torob_cache_key', $key, false );
			if ( is_string( $old_key ) && $old_key !== '' && $old_key !== $key ) { delete_transient( $old_key ); }
			return $snapshot;
		} catch ( \Throwable $e ) { return new WP_Error( 'amphp_torob_build_failed', 'Catalog snapshot build failed.', array( 'status' => 503 ) ); }
		finally { delete_option( $lock ); }
	}

	public static function torob_profile_result( $body, $snapshot ) {
		if ( ! is_array( $body ) || ! $body || ! is_array( $snapshot['items'] ?? null ) || ! is_array( $snapshot['orders'] ?? null ) ) { return new WP_Error( 'amphp_torob_invalid', 'Invalid request.', array( 'status' => 400 ) ); }
		$allowed = array( 'page_urls', 'page_uniques', 'page', 'sort', 'cursor' );
		if ( array_diff( array_keys( $body ), $allowed ) ) { return new WP_Error( 'amphp_torob_invalid', 'Invalid parameters.', array( 'status' => 400 ) ); }
		$items = $snapshot['items']; $list = array(); $current = 1; $next = null;
		$url_mode = array_key_exists( 'page_urls', $body ); $id_mode = array_key_exists( 'page_uniques', $body );
		if ( $url_mode || $id_mode ) {
			if ( $url_mode === $id_mode || count( $body ) !== 1 ) { return new WP_Error( 'amphp_torob_invalid', 'Choose one request mode.', array( 'status' => 400 ) ); }
			$values = $body[$url_mode ? 'page_urls' : 'page_uniques'];
			if ( ! is_array( $values ) || ! $values || count( $values ) > 1000 ) { return new WP_Error( 'amphp_torob_invalid', 'Invalid lookup list.', array( 'status' => 400 ) ); }
			$wanted = array();
			foreach ( $values as $v ) { if ( ! is_string( $v ) || strlen( $v ) > 1500 ) { return new WP_Error( 'amphp_torob_invalid', 'Invalid lookup.', array( 'status' => 400 ) ); } $wanted[$v] = true; }
			if ( $id_mode ) { foreach ( $wanted as $id => $_ ) { if ( isset( $items[$id] ) ) { $list[] = json_decode( $items[$id], true ); } } }
			else { foreach ( $items as $id => $item ) { if ( isset( $wanted[self::torob_profile_url( $id )] ) ) { $list[] = json_decode( $item, true ); } } }
			$total = count( $list ); $max = max( 1, (int) ceil( $total / 100 ) );
		} else {
			$sort = $body['sort'] ?? ''; if ( ! is_string( $sort ) || ! isset( $snapshot['orders'][$sort] ) ) { return new WP_Error( 'amphp_torob_invalid', 'Invalid sort.', array( 'status' => 400 ) ); }
			$ids = $snapshot['orders'][$sort];
			if ( array_key_exists( 'page', $body ) ) {
				if ( count( $body ) !== 2 || ! is_int( $body['page'] ) || $body['page'] < 1 ) { return new WP_Error( 'amphp_torob_invalid', 'Invalid page.', array( 'status' => 400 ) ); }
				$current = $body['page']; $total = count( $ids ); $max = max( 1, (int) ceil( $total / 100 ) );
				$selected = $current > $max ? array() : array_slice( $ids, ( $current - 1 ) * 100, 100 );
			} else {
				if ( $sort !== 'product_id_desc' || count( $body ) > 2 || ( array_key_exists( 'cursor', $body ) && ( ! is_string( $body['cursor'] ) || ! preg_match( '/^sp_[a-f0-9]{32}$/D', $body['cursor'] ) ) ) ) { return new WP_Error( 'amphp_torob_invalid', 'Invalid cursor.', array( 'status' => 400 ) ); }
				$current = null; $total = null; $max = null; $cursor = $body['cursor'] ?? ''; $selected = array();
				foreach ( $ids as $id ) { if ( $cursor !== '' && strcmp( $id, $cursor ) >= 0 ) continue; $selected[] = $id; if ( count( $selected ) > 100 ) break; }
				if ( count( $selected ) > 100 ) { array_pop( $selected ); $next = end( $selected ); }
			}
			foreach ( $selected as $id ) { if ( isset( $items[$id] ) ) { $list[] = json_decode( $items[$id], true ); } }
		}
		// JSON object, not an empty array, for required spec.
		foreach ( $list as &$item ) { if ( ! is_array( $item ) ) return new WP_Error( 'amphp_torob_corrupt', 'Catalog snapshot is invalid. Retry.', array( 'status' => 503 ) ); if ( empty( $item['spec'] ) ) $item['spec'] = (object) array(); } unset( $item );
		return array( 'api_version' => 'torob_api_v3', 'current_page' => $current, 'total' => $total, 'max_pages' => $max, 'next_cursor' => $next, 'products' => $list );
	}


	/** Render crawlable product metadata on the same React deep-link page. */
	public static function torob_print_product_schema( $p, $settings ) {
		if ( ! is_array( $p ) || empty( $p['stable_id'] ) ) return;
		$name = self::torob_text( $p['title'] ?? '', 500 ); if ( $name === '' ) return;
		$url = self::torob_profile_url( $p['stable_id'] );
		$desc = self::torob_text( ( $p['short_desc'] ?? '' ) ?: ( $p['description'] ?? '' ), 500 );
		$schema = array( '@context' => 'https://schema.org', '@type' => 'Product', 'name' => $name, 'url' => $url, 'sku' => $p['stable_id'] );
		if ( $desc !== '' ) $schema['description'] = $desc;
		if ( ! empty( $p['image'] ) && is_string( $p['image'] ) && preg_match( '~^https?://~i', $p['image'] ) ) $schema['image'] = $p['image'];
		$currency = strtolower( (string) ( $settings['currency_symbol'] ?? 'تومان' ) );
		$is_rial = $currency === 'irr' || $currency === 'rial' || strpos( $currency, 'ریال' ) !== false;
		$available = ! empty( $p['torob_in_stock'] ) && ! empty( $p['has_valid_source_price'] ) && (float) ( $p['price'] ?? 0 ) > 0;
		if ( ! empty( $p['has_valid_source_price'] ) && (float) ( $p['price'] ?? 0 ) > 0 ) {
			$schema['offers'] = array( '@type' => 'Offer', 'url' => $url, 'priceCurrency' => 'IRR', 'price' => (int) round( (float) $p['price'] * ( $is_rial ? 1 : 10 ) ), 'availability' => $available ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock' );
		}
		echo '<link rel="canonical" href="' . esc_url( $url ) . '">' . "\n";
		echo '<meta property="og:type" content="product"><meta property="og:title" content="' . esc_attr( $name ) . '">' . "\n";
		if ( $desc !== '' ) echo '<meta name="description" content="' . esc_attr( $desc ) . '">' . "\n";
		echo '<script type="application/ld+json">' . wp_json_encode( $schema, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT ) . '</script>' . "\n";
	}

	public static function torob_profile_rest( $request ) {
		$content_type = strtolower( (string) $request->get_header( 'content-type' ) );
		if ( ! preg_match( '~^application/json(?:\s*;|\s*$)~i', $content_type ) || strlen( (string) $request->get_body() ) > 1048576 ) { return new WP_REST_Response( array( 'error' => 'Expected JSON request.' ), 400 ); }
		$body = $request->get_json_params();
		// Reject malformed bodies before building the expensive catalog.
		if ( ! is_array( $body ) || ! $body ) { return new WP_REST_Response( array( 'error' => 'Invalid request.' ), 400 ); }
		$empty = array( 'items' => array(), 'orders' => array( 'date_added_desc' => array(), 'date_updated_desc' => array(), 'product_id_desc' => array() ) );
		$validation = self::torob_profile_result( $body, $empty );
		if ( is_wp_error( $validation ) ) { return new WP_REST_Response( array( 'error' => $validation->get_error_message() ), 400 ); }
		$snapshot = self::torob_profile_snapshot();
		if ( is_wp_error( $snapshot ) ) { return $snapshot; }
		$result = self::torob_profile_result( $body, $snapshot );
		if ( is_wp_error( $result ) ) { $error_data = $result->get_error_data(); return new WP_REST_Response( array( 'error' => $result->get_error_message() ), (int) ( $error_data['status'] ?? 500 ) ); }
		return $result;
	}

	public static function get_all_scraped_products() {
		$settings = self::get_settings();
		$source   = self::resolve_catalog_source( $settings );

		if ( $source === 'woocommerce' ) {
			return self::get_woocommerce_native_products();
		}

		$products = array();
		$seen     = array();

		$profiles_file = self::find_profiles_json_path();
		if ( $profiles_file !== '' ) {
			$json = @file_get_contents( $profiles_file );
			$data = @json_decode( (string) $json, true );
			if ( is_array( $data ) ) {
				// Choose the legacy-ID owner in storage order, as find_raw_scraped_product does.
				$legacy_owners = array();
				foreach ( $data as $owner_profile => $owner_data ) {
					foreach ( (array) ( $owner_data['products'] ?? array() ) as $owner_index => $owner_entry ) {
						$raw = is_array( $owner_entry ) && isset( $owner_entry[1] ) && is_array( $owner_entry[1] ) ? $owner_entry[1] : $owner_entry;
						if ( ! is_array( $raw ) ) { continue; }
						$title = trim( (string) ( $raw['title'] ?? $raw['name'] ?? '' ) );
						if ( $title === '' ) { continue; }
						$hash = md5( $title . (string) ( $raw['link'] ?? $raw['url'] ?? '' ) );
						if ( ! isset( $legacy_owners[ $hash ] ) ) {
							$legacy_owners[ $hash ] = array( (string) $owner_profile, (string) $owner_index );
						}
					}
				}
				foreach ( $data as $p_key => $p_item ) {
					if ( ! is_array( $p_item ) ) {
						continue;
					}
					$raw_prods = $p_item['products'] ?? array();
					if ( ! is_array( $raw_prods ) ) {
						continue;
					}
					// Keep each stored entry, even when order keys or products are duplicated.
					$order = $p_item['productsOrder'] ?? $p_item['products_order'] ?? array();
					$keys_by_order = self::profile_product_key_map( $raw_prods );
					$ordered_keys = array();
					$used = array();
					foreach ( is_array( $order ) ? $order : array() as $order_key ) {
						if ( ! is_scalar( $order_key ) ) { continue; }
						foreach ( $keys_by_order[ (string) $order_key ] ?? array() as $ek ) {
							if ( ! isset( $used[ $ek ] ) ) {
								$ordered_keys[] = $ek;
								$used[ $ek ] = true;
							}
						}
					}
					foreach ( $raw_prods as $ek => $unused ) {
						if ( ! isset( $used[ $ek ] ) ) { $ordered_keys[] = $ek; }
					}

					foreach ( $ordered_keys as $entry_key ) {
						$entry = $raw_prods[ $entry_key ];
						$prod = null;
						if ( is_array( $entry ) ) {
							if ( isset( $entry[1] ) && is_array( $entry[1] ) ) {
								$prod = $entry[1];
								if ( empty( $prod['key'] ) && isset( $entry[0] ) ) {
									$prod['key'] = (string) $entry[0];
								}
							} elseif ( isset( $entry['title'] ) || isset( $entry['name'] ) ) {
								$prod = $entry;
							}
						}
						if ( ! is_array( $prod ) ) {
							continue;
						}

						$title = trim( (string) ( $prod['title'] ?? $prod['name'] ?? '' ) );
						if ( '' === $title ) {
							continue;
						}

						$link = (string) ( $prod['link'] ?? $prod['url'] ?? '' );
						$hash = md5( $title . $link );
						/* key پایدار اگر باشد */
						$pkey = trim( (string) ( $prod['key'] ?? $prod['id'] ?? '' ) );
						// Profile-only shows every entry. Preserve legacy deduplication in merge mode.
						$uid = $pkey !== '' ? ( 'k:' . $pkey ) : ( 'h:' . $hash );
						if ( $source === 'merge' && ( isset( $seen[ $uid ] ) || isset( $seen[ 'h:' . $hash ] ) ) ) {
							continue;
						}
						// Keep the old ID for the first occurrence so existing links and carts still work.
						// Later identical records need a profile-scoped ID to stay independently addressable.
						$is_legacy_owner = ( $legacy_owners[ $hash ] ?? null ) === array( (string) $p_key, (string) $entry_key );
						$profile_id = $source === 'scraper' && ! $is_legacy_owner
							? self::profile_product_id( $p_key, $entry_key, $entry, $keys_by_order )
							: $hash;
						$seen[ $uid ] = true;
						$seen[ 'h:' . $hash ] = true;

						$price_calc = self::calculate_price( $prod, $settings );

						$img = $prod['image'] ?? $prod['img'] ?? '';
						$gallery = array();
						if ( ! empty( $prod['images'] ) && is_array( $prod['images'] ) ) {
							$gallery = $prod['images'];
							if ( empty( $img ) && ! empty( $gallery[0] ) ) {
								$img = $gallery[0];
							}
						} elseif ( ! empty( $prod['gallery'] ) && is_array( $prod['gallery'] ) ) {
							$gallery = $prod['gallery'];
							if ( empty( $img ) && ! empty( $gallery[0] ) ) {
								$img = $gallery[0];
							}
						} elseif ( ! empty( $img ) ) {
							$gallery[] = $img;
						}
						/* v13.3.14: drop Snapp/WC placeholders; prefer AI image */
						$_img_res = self::resolve_product_images( array_merge( $prod, array( 'image' => $img, 'gallery' => $gallery ) ) );
						$img = $_img_res['image'];
						$gallery = $_img_res['gallery'];

						$desc = $prod['long_desc'] ?? $prod['longDesc'] ?? $prod['description'] ?? $prod['desc'] ?? $prod['short_desc'] ?? $prod['shortDesc'] ?? '';
						$cat  = $prod['category'] ?? $prod['cat'] ?? 'عمومی';
						if ( is_array( $cat ) ) {
							$cat = (string) ( $cat['name'] ?? $cat[0] ?? 'عمومی' );
						}
						$cat = trim( (string) $cat );
						if ( $cat === '' ) {
							$cat = 'عمومی';
						}

						$in_stock = true;
						if ( array_key_exists( 'in_stock', $prod ) ) {
							$in_stock = (bool) $prod['in_stock'];
						} elseif ( isset( $prod['stock'] ) && is_numeric( $prod['stock'] ) ) {
							$in_stock = ( (int) $prod['stock'] ) > 0;
						} elseif ( ! empty( $prod['unavailable'] ) || ! empty( $prod['out_of_stock'] ) ) {
							$in_stock = false;
						}

						$products[] = array(
							'id'                  => $profile_id,
							'stable_id'           => self::profile_product_id( $p_key, $entry_key, $entry, $keys_by_order ),
							'has_valid_source_price' => $price_calc['has_valid_source_price'],
							'torob_in_stock'      => self::torob_profile_stock( $prod, $in_stock ),
							'created_ts'          => self::catalog_creation_timestamp( $prod ),
							'updated_ts'          => self::catalog_update_timestamp( $prod, $p_item ),
							'_catalog_seen_key'   => self::profile_product_id( $p_key, $entry_key, $entry, $keys_by_order ),
							'key'                 => $pkey,
							'title'               => $title,
							'has_price'           => $price_calc['has_price'],
							'original_price'      => $price_calc['original'],
							'price'               => $price_calc['adjusted'],
							'price_formatted'     => $price_calc['formatted'],
							'old_price'           => $price_calc['old_price'],
							'old_price_formatted' => $price_calc['formatted_old'],
							'has_discount'        => $price_calc['has_discount'],
							'discount_pct'        => $price_calc['discount_pct'],
							'image'               => $img,
							'gallery'             => $gallery,
							'category'            => $cat,
							'description'         => $desc,
							'short_desc'          => (string) ( $prod['short_desc'] ?? $prod['shortDesc'] ?? '' ),
							'in_stock'            => $in_stock,
							'profile_key'         => (string) $p_key,
							'variations_text'     => (string) ( $prod['variations_text'] ?? '' ),
							'variation_groups'    => is_array( $prod['variation_groups'] ?? null ) ? $prod['variation_groups'] : array(),
							'source'              => 'scraper',
							'source_label'        => 'اسکرپر',
						);
					}
				}
			}
		}

		$products = self::catalog_assign_first_seen( $products );

		// Also check scraper temp cache (woo_products_temp.json)
		$woo_temps = array(
			plugin_dir_path( __FILE__ ) . 'woo_products_temp.json',
			plugin_dir_path( __FILE__ ) . 'bsl_products.json',
		);
		foreach ( $source === 'merge' ? $woo_temps : array() as $woo_temp ) {
			if ( ! file_exists( $woo_temp ) ) {
				continue;
			}
			$json = @file_get_contents( $woo_temp );
			$data = @json_decode( (string) $json, true );
			if ( ! is_array( $data ) ) {
				continue;
			}
			foreach ( $data as $prod ) {
				if ( ! is_array( $prod ) ) {
					continue;
				}
				$title = trim( (string) ( $prod['title'] ?? $prod['name'] ?? '' ) );
				if ( '' === $title ) {
					continue;
				}
				$hash = md5( $title . ( $prod['link'] ?? $prod['url'] ?? '' ) );
				if ( isset( $seen[ 'h:' . $hash ] ) ) {
					continue;
				}
				$seen[ 'h:' . $hash ] = true;
				$price_calc = self::calculate_price( $prod, $settings );
				$img        = $prod['image'] ?? $prod['img'] ?? '';
				$gallery    = ! empty( $prod['images'] ) && is_array( $prod['images'] ) ? $prod['images'] : ( ! empty( $img ) ? array( $img ) : array() );
				$_img_res = self::resolve_product_images( array_merge( is_array( $prod ) ? $prod : array(), array( 'image' => $img, 'gallery' => $gallery ) ) );
				$img = $_img_res['image'];
				$gallery = $_img_res['gallery'];
				$products[] = array(
					'id'                  => $hash,
					'created_ts'          => self::catalog_creation_timestamp( $prod ),
					'updated_ts'          => self::catalog_update_timestamp( $prod ),
					'title'               => $title,
					'has_price'           => $price_calc['has_price'],
					'original_price'      => $price_calc['original'],
					'price'               => $price_calc['adjusted'],
					'price_formatted'     => $price_calc['formatted'],
					'old_price'           => $price_calc['old_price'],
					'old_price_formatted' => $price_calc['formatted_old'],
					'has_discount'        => $price_calc['has_discount'],
					'discount_pct'        => $price_calc['discount_pct'],
					'image'               => $img,
					'gallery'             => $gallery,
					'category'            => (string) ( $prod['category'] ?? $prod['cat'] ?? 'عمومی' ),
					'description'         => (string) ( $prod['description'] ?? $prod['desc'] ?? '' ),
					'in_stock'            => true,
					'source'              => 'scraper',
					'source_label'        => 'اسکرپر',
				);
			}
		}

		/* v13.3.8: ادغام با ووکامرس یا fallback اگر اسکرپر خالی است */
		$need_woo = ( $source === 'merge' );
		if ( $need_woo ) {
			$woo_list = self::get_woocommerce_native_products();
			if ( ! empty( $woo_list ) ) {
				if ( $source === 'merge' ) {
					$prefer = sanitize_key( (string) ( $settings['catalog_merge_prefer'] ?? 'scraper' ) );
					if ( $prefer === 'woocommerce' ) {
						$products = self::merge_catalog_products( $woo_list, $products, 'woocommerce' );
					} elseif ( $prefer === 'keep_both' ) {
						$products = self::merge_catalog_products( $products, $woo_list, 'keep_both' );
					} else {
						$products = self::merge_catalog_products( $products, $woo_list, 'scraper' );
					}
				} elseif ( empty( $products ) ) {
					$products = $woo_list;
				}
			}
		}

		// Demo fallback only when truly empty (preview sandbox)
		if ( empty( $products ) && $source !== 'scraper' ) {
			$demo_items = array(
				array(
					'id'            => 'demo_1',
					'title'         => 'ساعت هوشمند اولترا پرو مدل Max-9 با صفحه نمایش AMOLED',
					'raw_price'     => 1450000,
					'old_price_raw' => 1950000,
					'image'         => 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=600&auto=format&fit=crop&q=80',
					'category'      => 'گجت‌های هوشمند',
					'description'   => 'دارای سنسورهای پایش سلامت، مکالمه بلوتوثی باکیفیت و ضد آب با استاندارد IP68.',
				),
				array(
					'id'            => 'demo_2',
					'title'         => 'هدفون بی‌سیم نویز کنسلینگ استریو مدل Studio Pro',
					'raw_price'     => 890000,
					'old_price_raw' => 1250000,
					'image'         => 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=600&auto=format&fit=crop&q=80',
					'category'      => 'لوازم صوتی',
					'description'   => 'کیفیت صدای Hi-Res، شارژدهی تا ۴۰ ساعت مداوم و بالشتک‌های فوق‌العاده راحت.',
				),
				array(
					'id'            => 'demo_3',
					'title'         => 'اسپیکر قابل حمل بلوتوثی ضدآب باس قدرتمند مدل Boom 3',
					'raw_price'     => 620000,
					'old_price_raw' => 850000,
					'image'         => 'https://images.unsplash.com/photo-1543512214-318c7553f230?w=600&auto=format&fit=crop&q=80',
					'category'      => 'لوازم صوتی',
					'description'   => 'صدای فراگیر ۳۶۰ درجه، باتری قدرتمند ۲۴ ساعته و مقاومت در برابر پاشش آب.',
				),
				array(
					'id'            => 'demo_4',
					'title'         => 'کوله پشتی مسافرتی ارگونومیک ضد سرقت با پورت شارژ USB',
					'raw_price'     => 480000,
					'old_price_raw' => 690000,
					'image'         => 'https://images.unsplash.com/photo-1553062407-98eeb64c6a62?w=600&auto=format&fit=crop&q=80',
					'category'      => 'مد و پوشاک',
					'description'   => 'جنس برزنتی ضد آب، محفظه اختصاصی لپ‌تاپ تا ۱۵.۶ اینچ و طراحی سبک و مقاوم.',
				),
				array(
					'id'            => 'demo_5',
					'title'         => 'دستگاه اسپرسوساز خانگی ۲۰ بار تمام استیل اتوماتیک',
					'raw_price'     => 3200000,
					'old_price_raw' => 4100000,
					'image'         => 'https://images.unsplash.com/photo-1517668808822-9ebb02f2a0e6?w=600&auto=format&fit=crop&q=80',
					'category'      => 'لوازم خانگی',
					'description'   => 'پمپ فشار ۲۰ بار ایتالیایی، سیستم کاپوچینوساز سریع و فیلتر دولایه استیل.',
				),
				array(
					'id'            => 'demo_6',
					'title'         => 'کفش ورزشی راحتی مدل Air Cushion مخصوص پیاده‌روی و دویدن',
					'raw_price'     => 750000,
					'old_price_raw' => 980000,
					'image'         => 'https://images.unsplash.com/photo-1542291026-7eec264c27ff?w=600&auto=format&fit=crop&q=80',
					'category'      => 'مد و پوشاک',
					'description'   => 'کفی طبی ضد شوک، بافت تنفس‌پذیر ژاکارد و انعطاف‌پذیری فوق‌العاده بالا.',
				),
			);

			foreach ( $demo_items as $d ) {
				$calc = self::calculate_price( array(
					'price'         => $d['raw_price'],
					'regular_price' => $d['old_price_raw'],
				), $settings );

				$products[] = array(
					'id'                  => $d['id'],
					'title'               => $d['title'],
					'has_price'           => $calc['has_price'],
					'original_price'      => $calc['original'],
					'price'               => $calc['adjusted'],
					'price_formatted'     => $calc['formatted'],
					'old_price'           => $calc['old_price'],
					'old_price_formatted' => $calc['formatted_old'],
					'has_discount'        => $calc['has_discount'],
					'discount_pct'        => $calc['discount_pct'],
					'image'               => $d['image'],
					'gallery'             => array( $d['image'] ),
					'category'            => $d['category'],
					'description'         => $d['description'],
					'in_stock'            => true,
				);
			}
		}

		/* v13.3.46: borrow the local WooCommerce image when the scraped row has none */
		$products = self::apply_woocommerce_image_fallback( $products );

		return $products;
	}

	/** Transient key for live direct-sync product cards (admin UI). */
	const DIRECT_SYNC_PROGRESS_KEY = 'amphp_direct_sync_progress';

	/**
	 * Write live progress for admin product-card queue UI.
	 *
	 * @param array $data Progress payload.
	 */
	public static function set_direct_sync_progress( $data ) {
		set_transient( self::DIRECT_SYNC_PROGRESS_KEY, $data, 30 * MINUTE_IN_SECONDS );
	}

	/**
	 * Read live progress for admin product-card queue UI.
	 *
	 * @return array
	 */
	public static function get_direct_sync_progress() {
		$d = get_transient( self::DIRECT_SYNC_PROGRESS_KEY );
		return is_array( $d ) ? $d : array();
	}

	/**
	 * Sync scraped products into WooCommerce with per-product card details.
	 * Progress is stored so the admin UI can poll a live product queue.
	 *
	 * @return array
	 */
	public static function sync_to_woocommerce() {
		$settings = self::get_settings();
		$products = self::get_all_scraped_products();
		$created  = 0;
		$updated  = 0;
		$failed   = 0;
		$skipped  = 0;
		$cards    = array();
		$total    = is_array( $products ) ? count( $products ) : 0;
		$run_id   = 'ds_' . time() . '_' . wp_generate_password( 4, false );

		if ( empty( $products ) ) {
			$out = array(
				'ok'      => false,
				'message' => 'هیچ محصولی برای همگام‌سازی یافت نشد.',
				'created' => 0,
				'updated' => 0,
				'failed'  => 0,
				'skipped' => 0,
				'total'   => 0,
				'cards'   => array(),
				'run_id'  => $run_id,
			);
			self::set_direct_sync_progress( array_merge( $out, array(
				'running' => false,
				'done'    => true,
				'current' => 0,
			) ) );
			return $out;
		}

		self::set_direct_sync_progress( array(
			'ok'      => true,
			'running' => true,
			'done'    => false,
			'run_id'  => $run_id,
			'total'   => $total,
			'current' => 0,
			'created' => 0,
			'updated' => 0,
			'failed'  => 0,
			'skipped' => 0,
			'cards'   => array(),
			'message' => 'شروع همگام‌سازی مستقیم…',
			'via'     => 'direct',
			'ts'      => time(),
		) );

		$i = 0;
		foreach ( $products as $p ) {
			$i++;
			$title = isset( $p['title'] ) ? (string) $p['title'] : '';
			$img   = isset( $p['image'] ) ? (string) $p['image'] : '';
			$price = isset( $p['price'] ) ? $p['price'] : 0;
			$orig  = isset( $p['original_price'] ) ? $p['original_price'] : 0;
			$cat   = isset( $p['category'] ) ? (string) $p['category'] : '';
			$key   = isset( $p['key'] ) ? (string) $p['key'] : (string) $i;
			$desc  = isset( $p['description'] ) ? (string) $p['description'] : '';

			$card = array(
				'key'      => $key,
				'title'    => $title,
				'image'    => $img,
				'price'    => $price,
				'category' => $cat,
				'status'   => 'pending',
				'detail'   => '',
				'woo_id'   => 0,
				'via'      => 'direct',
				'at'       => time(),
			);

			if ( $title === '' ) {
				$skipped++;
				$card['status'] = 'skipped';
				$card['detail'] = 'عنوان خالی';
				$cards[] = $card;
				self::set_direct_sync_progress( array(
					'ok' => true, 'running' => true, 'done' => false, 'run_id' => $run_id,
					'total' => $total, 'current' => $i,
					'created' => $created, 'updated' => $updated, 'failed' => $failed, 'skipped' => $skipped,
					'cards' => $cards, 'last_title' => $title, 'via' => 'direct', 'ts' => time(),
					'message' => 'رد شد: بدون عنوان',
				) );
				continue;
			}

			$existing_id = 0;
			$existing = get_posts( array(
				'post_type'   => 'product',
				'title'       => $title,
				'post_status' => 'any',
				'numberposts' => 1,
			) );
			if ( ! empty( $existing ) && isset( $existing[0]->ID ) ) {
				$existing_id = (int) $existing[0]->ID;
			}

			$post_data = array(
				'post_title'   => $title,
				'post_content' => $desc,
				'post_status'  => 'publish',
				'post_type'    => 'product',
			);

			$product_id = 0;
			$action_lbl = 'created';
			try {
				if ( $existing_id > 0 ) {
					$post_data['ID'] = $existing_id;
					$product_id      = wp_update_post( $post_data, true );
					$action_lbl = 'updated';
				} else {
					$product_id = wp_insert_post( $post_data, true );
					$action_lbl = 'created';
				}
			} catch ( Exception $ex ) {
				$product_id = new WP_Error( 'exception', $ex->getMessage() );
			}

			if ( is_wp_error( $product_id ) || ! $product_id ) {
				$failed++;
				$card['status'] = 'failed';
				$card['detail'] = is_wp_error( $product_id )
					? $product_id->get_error_message()
					: 'درج ناموفق';
				$cards[] = $card;
			} else {
				$product_id = (int) $product_id;
				update_post_meta( $product_id, '_price', $price );
				update_post_meta( $product_id, '_regular_price', $price );
				if ( is_numeric( $orig ) && is_numeric( $price ) && (float) $orig > (float) $price ) {
					update_post_meta( $product_id, '_sale_price', $price );
					update_post_meta( $product_id, '_regular_price', $orig );
				}
				update_post_meta( $product_id, '_manage_stock', 'no' );
				update_post_meta( $product_id, '_stock_status', 'instock' );
				update_post_meta( $product_id, '_amphp_sync_via', 'direct' );
				if ( isset( $p['id'] ) && ( $p['source'] ?? '' ) === 'scraper' ) { update_post_meta( $product_id, '_amphp_profile_id', (string) $p['id'] ); }
				update_post_meta( $product_id, '_amphp_sync_at', time() );
				if ( $cat !== '' ) {
					wp_set_object_terms( $product_id, $cat, 'product_cat' );
				}
				if ( $img !== '' && ! has_post_thumbnail( $product_id ) ) {
					self::attach_external_image( $product_id, $img, $title );
				}
				if ( $action_lbl === 'updated' ) {
					$updated++;
					$card['status'] = 'updated';
					$card['detail'] = 'به‌روزرسانی شد';
				} else {
					$created++;
					$card['status'] = 'created';
					$card['detail'] = 'ایجاد شد';
				}
				$card['woo_id'] = $product_id;
				$cards[] = $card;
			}

			/* keep last ~80 cards in live payload for UI weight */
			$live_cards = count( $cards ) > 80 ? array_slice( $cards, -80 ) : $cards;
			self::set_direct_sync_progress( array(
				'ok'         => true,
				'running'    => true,
				'done'       => false,
				'run_id'     => $run_id,
				'total'      => $total,
				'current'    => $i,
				'created'    => $created,
				'updated'    => $updated,
				'failed'     => $failed,
				'skipped'    => $skipped,
				'cards'      => $live_cards,
				'last_title' => $title,
				'last_status'=> $card['status'],
				'via'        => 'direct',
				'ts'         => time(),
				'message'    => $i . '/' . $total . ' — ' . $title,
			) );

			/* allow long runs on shared hosts */
			if ( $i % 5 === 0 && function_exists( 'wp_cache_flush' ) ) {
				/* no-op keep-alive */
			}
		}

		$out = array(
			'ok'      => true,
			'message' => sprintf(
				'همگام‌سازی مستقیم تمام شد: %d جدید، %d آپدیت، %d خطا از %d کالا.',
				$created, $updated, $failed, $total
			),
			'created' => $created,
			'updated' => $updated,
			'failed'  => $failed,
			'skipped' => $skipped,
			'total'   => $total,
			'cards'   => $cards,
			'run_id'  => $run_id,
			'via'     => 'direct',
		);
		self::set_direct_sync_progress( array_merge( $out, array(
			'running' => false,
			'done'    => true,
			'current' => $total,
			'ts'      => time(),
		) ) );
		return $out;
	}

	/**
	 * Attach external image URL as featured thumbnail.
	 *
	 * @param int    $post_id
	 * @param string $image_url
	 * @param string $title
	 */

	/**
	 * Detect empty / placeholder / SnappShop generic card images.
	 *
	 * @param string $url
	 * @return bool true = bad/missing image that should be replaced
	 */
	public static function is_bad_product_image( $url ) {
		$url = trim( (string) $url );
		if ( $url === '' ) {
			return true;
		}
		$u = strtolower( $url );
		// data URIs / tiny placeholders
		if ( strpos( $u, 'data:image' ) === 0 ) {
			return true;
		}
		$bad_bits = array(
			'placeholder', 'no-image', 'no_image', 'noimage', 'default-image', 'default_image',
			'woocommerce-placeholder', 'wc-placeholder', 'blank.gif', 'blank.png', '1x1.',
			'spacer', 'transparent', 'loading.gif', 'lazy-load', 'image-not-found',
			'coming-soon', 'product-default', 'default-product', 'missing-image',
			// SnappShop generic / fallback card art patterns
			'snappshop', 'snapp.ir/static', 'snappshop.ir/static', 'snappshop.ir/assets',
			'cdn.snapp', 'snappfood', 'default_product', 'product_placeholder',
			'img-placeholder', 'empty-product', 'without-image', 'without_image',
			'/static/images/product', '/images/default', 'dummy-image', 'dummy_image',
		);
		foreach ( $bad_bits as $b ) {
			if ( strpos( $u, $b ) !== false ) {
				return true;
			}
		}
		// very short path often = sprite/icon
		$path = (string) ( parse_url( $url, PHP_URL_PATH ) ?: '' );
		if ( $path !== '' && preg_match( '/\.(svg|gif)$/i', $path ) && strlen( basename( $path ) ) < 12 ) {
			return true;
		}
		return false;
	}

	/**
	 * Normalize image URL for storefront: drop placeholders, prefer AI/meta overrides.
	 *
	 * @param array $p product row
	 * @param int   $wc_id optional WC product id
	 * @return array { image, gallery, image_source }
	 */
	public static function resolve_product_images( $p, $wc_id = 0 ) {
		$p = is_array( $p ) ? $p : array();
		$img = trim( (string) ( $p['image'] ?? $p['img'] ?? '' ) );
		$gallery = array();
		if ( ! empty( $p['gallery'] ) && is_array( $p['gallery'] ) ) {
			$gallery = $p['gallery'];
		} elseif ( ! empty( $p['images'] ) && is_array( $p['images'] ) ) {
			$gallery = $p['images'];
		}
		$source = 'original';

		// WC / meta overrides
		if ( $wc_id > 0 ) {
			$ai_url = get_post_meta( $wc_id, '_amphp_ai_image_url', true );
			if ( $ai_url && ! self::is_bad_product_image( $ai_url ) ) {
				$img = (string) $ai_url;
				$source = 'ai_meta';
			} else {
				$scraped = get_post_meta( $wc_id, '_scraped_image_url', true );
				if ( ( $img === '' || self::is_bad_product_image( $img ) ) && $scraped && ! self::is_bad_product_image( $scraped ) ) {
					$img = (string) $scraped;
					$source = 'scraped_meta';
				}
			}
		}
		// product-level AI fields from scraper JSON
		foreach ( array( 'ai_image', 'ai_image_url', 'enriched_image' ) as $k ) {
			if ( ! empty( $p[ $k ] ) && ! self::is_bad_product_image( $p[ $k ] ) ) {
				$img = (string) $p[ $k ];
				$source = 'ai_json';
				break;
			}
		}

		if ( self::is_bad_product_image( $img ) ) {
			$img = '';
			$source = 'none';
		}
		// clean gallery
		$clean_g = array();
		foreach ( (array) $gallery as $g ) {
			$g = trim( (string) $g );
			if ( $g !== '' && ! self::is_bad_product_image( $g ) ) {
				$clean_g[] = $g;
			}
		}
		if ( $img !== '' && ! in_array( $img, $clean_g, true ) ) {
			array_unshift( $clean_g, $img );
		} elseif ( $img === '' && ! empty( $clean_g ) ) {
			$img = $clean_g[0];
			$source = $source === 'none' ? 'gallery' : $source;
		}
		return array(
			'image'        => $img,
			'gallery'      => array_values( array_unique( $clean_g ) ),
			'image_source' => $source,
			'needs_image'  => ( $img === '' ),
		);
	}

	/**
	 * Image URL stored on a WooCommerce product: local featured image first, then AI/scraped URL.
	 *
	 * @param int $post_id WooCommerce product id.
	 * @return string Empty string when the product has no usable image.
	 */
	public static function woocommerce_product_image_url( $post_id ) {
		$post_id = (int) $post_id;
		if ( $post_id <= 0 ) {
			return '';
		}
		$img_url = '';
		$thumb   = (int) get_post_meta( $post_id, '_thumbnail_id', true );
		if ( $thumb > 0 && function_exists( 'wp_get_attachment_image_url' ) ) {
			$img_url = (string) wp_get_attachment_image_url( $thumb, 'full' );
		}
		if ( $img_url !== '' && ! self::is_bad_product_image( $img_url ) ) {
			return $img_url;
		}
		foreach ( array( '_amphp_ai_image_url', '_scraped_image_url' ) as $meta_key ) {
			$candidate = (string) get_post_meta( $post_id, $meta_key, true );
			if ( $candidate !== '' && ! self::is_bad_product_image( $candidate ) ) {
				return $candidate;
			}
		}
		return '';
	}

	/**
	 * Fill missing storefront images from the matching WooCommerce product.
	 *
	 * The scraped catalog often carries an empty or rejected image URL while the
	 * WooCommerce copy of the same product already has a locally hosted image.
	 * Products are linked by their stored keys first; an exact title is used only
	 * when it identifies a single WooCommerce product.
	 *
	 * @param array $products Storefront product rows.
	 * @return array Same rows with image/gallery filled where a match exists.
	 */
	public static function apply_woocommerce_image_fallback( $products ) {
		if ( ! is_array( $products ) || empty( $products ) ) {
			return $products;
		}
		$missing = array();
		foreach ( $products as $index => $product ) {
			if ( ! is_array( $product ) || ( $product['source'] ?? '' ) === 'woocommerce' ) {
				continue;
			}
			$img = trim( (string) ( $product['image'] ?? '' ) );
			if ( $img !== '' && ! self::is_bad_product_image( $img ) ) {
				continue;
			}
			$missing[ $index ] = $product;
		}
		if ( empty( $missing ) ) {
			return $products;
		}
		global $wpdb;
		if ( ! isset( $wpdb->posts, $wpdb->postmeta ) ) {
			return $products;
		}

		$lookup = array();
		$titles = array();
		foreach ( $missing as $index => $product ) {
			$ids = array();
			foreach ( array( $product['key'] ?? '', $product['id'] ?? '', $product['stable_id'] ?? '', $product['_catalog_seen_key'] ?? '' ) as $candidate ) {
				$candidate = trim( (string) $candidate );
				if ( $candidate === '' ) {
					continue;
				}
				$ids[ $candidate ] = true;
				if ( preg_match( '/^snp-(\d{1,20})$/i', $candidate, $m ) ) {
					$ids[ $m[1] ] = true;
				} elseif ( ctype_digit( $candidate ) ) {
					$ids[ 'snp-' . $candidate ] = true;
				}
			}
			foreach ( array_keys( $ids ) as $candidate ) {
				$lookup[ $candidate ][] = $index;
			}
			$title = trim( (string) ( $product['title'] ?? '' ) );
			if ( $title !== '' ) {
				$titles[ $title ][] = $index;
			}
		}

		$priority = array( '_amphp_product_key' => 4, '_scraped_hash' => 3, '_amphp_profile_id' => 2, '_sku' => 1 );
		$match    = array();
		/* Large chunks: every round trip scans the same meta_key range, so fewer queries matter more than smaller IN lists. */
		foreach ( array_chunk( array_keys( $lookup ), 500 ) as $chunk ) {
			$placeholders = implode( ',', array_fill( 0, count( $chunk ), '%s' ) );
			$sql = $wpdb->prepare(
				"SELECT pm.post_id, pm.meta_key, pm.meta_value FROM {$wpdb->postmeta} pm INNER JOIN {$wpdb->posts} p ON p.ID = pm.post_id WHERE p.post_type = 'product' AND p.post_status = 'publish' AND pm.meta_key IN ('_amphp_product_key','_scraped_hash','_amphp_profile_id','_sku') AND pm.meta_value IN ({$placeholders})",
				$chunk
			);
			$rows = $wpdb->get_results( $sql, ARRAY_A );
			if ( ! is_array( $rows ) ) {
				continue;
			}
			foreach ( $rows as $row ) {
				$post_id = (int) $row['post_id'];
				$weight  = $priority[ $row['meta_key'] ] ?? 0;
				$value   = (string) $row['meta_value'];
				if ( $post_id <= 0 || $weight <= 0 || ! isset( $lookup[ $value ] ) ) {
					continue;
				}
				foreach ( $lookup[ $value ] as $index ) {
					$current = $match[ $index ] ?? null;
					if ( null === $current || $weight > $current[0] || ( $weight === $current[0] && $post_id < $current[1] ) ) {
						$match[ $index ] = array( $weight, $post_id );
					}
				}
			}
		}

		$title_candidates = array();
		foreach ( $titles as $title => $indexes ) {
			$unmatched = array();
			foreach ( $indexes as $index ) {
				if ( ! isset( $match[ $index ] ) ) {
					$unmatched[] = $index;
				}
			}
			if ( ! empty( $unmatched ) ) {
				$title_candidates[ $title ] = $unmatched;
			}
		}
		$by_title = array();
		foreach ( array_chunk( array_keys( $title_candidates ), 500 ) as $chunk ) {
			$placeholders = implode( ',', array_fill( 0, count( $chunk ), '%s' ) );
			$sql = $wpdb->prepare(
				"SELECT ID, post_title FROM {$wpdb->posts} WHERE post_type = 'product' AND post_status = 'publish' AND post_title IN ({$placeholders})",
				$chunk
			);
			$rows = $wpdb->get_results( $sql, ARRAY_A );
			if ( ! is_array( $rows ) ) {
				continue;
			}
			foreach ( $rows as $row ) {
				$title = (string) $row['post_title'];
				if ( isset( $title_candidates[ $title ] ) ) {
					$by_title[ $title ][] = (int) $row['ID'];
				}
			}
		}
		foreach ( $by_title as $title => $post_ids ) {
			$post_ids = array_values( array_unique( array_filter( $post_ids ) ) );
			if ( count( $post_ids ) !== 1 ) {
				continue; // ambiguous title: never guess
			}
			foreach ( $title_candidates[ $title ] as $index ) {
				$match[ $index ] = array( 0, $post_ids[0] );
			}
		}

		foreach ( $match as $index => $found ) {
			$url = self::woocommerce_product_image_url( $found[1] );
			if ( $url === '' ) {
				continue;
			}
			$products[ $index ]['image']        = $url;
			$products[ $index ]['wc_id']        = $found[1];
			$products[ $index ]['image_source'] = 'woocommerce';
			$gallery = is_array( $products[ $index ]['gallery'] ?? null ) ? $products[ $index ]['gallery'] : array();
			if ( ! in_array( $url, $gallery, true ) ) {
				array_unshift( $gallery, $url );
			}
			$products[ $index ]['gallery'] = array_values( $gallery );
		}
		return $products;
	}

	/**
	 * Schedule AI image enrichment cron when enabled.
	 */
	public static function sync_ai_image_cron_schedule( $settings = null ) {
		if ( null === $settings ) {
			$settings = self::get_settings();
		}
		$hook = 'scraper_ai_image_enrich_cron';
		$enabled = ! empty( $settings['enable_ai_product_images'] );
		if ( ! $enabled ) {
			$ts = wp_next_scheduled( $hook );
			if ( $ts ) {
				wp_unschedule_event( $ts, $hook );
			}
			return;
		}
		if ( ! wp_next_scheduled( $hook ) ) {
			wp_schedule_event( time() + 120, 'every_30_mins', $hook );
		}
	}

	/**
	 * WP-Cron: enrich a batch of products missing real images.
	 */
	public static function cron_ai_enrich_product_images() {
		$settings = self::get_settings();
		if ( empty( $settings['enable_ai_product_images'] ) ) {
			return;
		}
		$batch = max( 1, min( 20, intval( $settings['ai_image_batch_size'] ?? 8 ) ) );
		try {
			self::enrich_missing_product_images( $batch, false );
		} catch ( \Throwable $e ) {
			error_log( 'AMPHP ai image cron: ' . $e->getMessage() );
		}
	}

	/**
	 * Admin AJAX: run batch image enrichment now.
	 */
	public static function ajax_ai_enrich_images() {
		check_ajax_referer( 'scraper_shop_admin_nonce', 'nonce' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_send_json_error( 'دسترسی غیرمجاز.' );
		}
		if ( function_exists( 'set_time_limit' ) ) {
			@set_time_limit( 180 );
		}
		$limit = max( 1, min( 30, intval( $_POST['limit'] ?? 8 ) ) );
		$result = self::enrich_missing_product_images( $limit, true );
		if ( ! empty( $result['ok'] ) ) {
			wp_send_json_success( $result );
		}
		wp_send_json_error( $result );
	}

	/**
	 * Storefront/public AJAX: enrich one product image on demand (when card has no image).
	 */
	public static function ajax_ai_enrich_one_image() {
		// Soft auth — cart nonce if present, else allow with rate limit
		$nonce = isset( $_REQUEST['nonce'] ) ? (string) $_REQUEST['nonce'] : '';
		if ( $nonce && ! wp_verify_nonce( $nonce, 'scraper_cart_nonce' ) && ! wp_verify_nonce( $nonce, 'scraper_shop_admin_nonce' ) ) {
			// still allow but rate-limit
		}
		$ip = isset( $_SERVER['REMOTE_ADDR'] ) ? (string) $_SERVER['REMOTE_ADDR'] : '0';
		$rl = 'amphp_img_rl_' . md5( $ip );
		$hits = intval( get_transient( $rl ) );
		if ( $hits > 40 ) {
			wp_send_json_error( 'محدودیت درخواست. کمی بعد دوباره تلاش کنید.' );
		}
		set_transient( $rl, $hits + 1, 10 * MINUTE_IN_SECONDS );

		$settings = self::get_settings();
		if ( empty( $settings['enable_ai_product_images'] ) ) {
			wp_send_json_error( 'غنی‌سازی تصویر غیرفعال است.' );
		}
		$id = sanitize_text_field( wp_unslash( $_REQUEST['id'] ?? $_REQUEST['product_id'] ?? '' ) );
		$title = sanitize_text_field( wp_unslash( $_REQUEST['title'] ?? '' ) );
		$category = sanitize_text_field( wp_unslash( $_REQUEST['category'] ?? '' ) );
		if ( $id === '' && $title === '' ) {
			wp_send_json_error( 'شناسه یا عنوان لازم است.' );
		}
		$one = self::enrich_single_product_image( array(
			'id'       => $id,
			'title'    => $title,
			'category' => $category,
			'image'    => sanitize_text_field( wp_unslash( $_REQUEST['image'] ?? '' ) ),
		) );
		if ( ! empty( $one['ok'] ) && ! empty( $one['image'] ) ) {
			wp_send_json_success( $one );
		}
		wp_send_json_error( $one['message'] ?? 'تصویری یافت نشد.' );
	}

	/**
	 * Find products that need images and enrich up to $limit.
	 *
	 * @param int  $limit
	 * @param bool $verbose
	 * @return array
	 */
	public static function enrich_missing_product_images( $limit = 8, $verbose = false ) {
		$settings = self::get_settings();
		$done = 0;
		$failed = 0;
		$skipped = 0;
		$cards = array();
		$seen = array();

		// 1) WooCommerce products without real featured image
		if ( function_exists( 'wc_get_products' ) ) {
			/* v13.3.46: look at every published product without a featured image, not only
			   the 80 newest, so older products are not left behind forever. */
			$wc_ids = get_posts( array(
				'post_type'      => 'product',
				'post_status'    => 'publish',
				'posts_per_page' => 500,
				'fields'         => 'ids',
				'orderby'        => 'date',
				'order'          => 'DESC',
				'no_found_rows'  => true,
				'meta_query'     => array(
					'relation' => 'OR',
					array( 'key' => '_thumbnail_id', 'compare' => 'NOT EXISTS' ),
					array( 'key' => '_thumbnail_id', 'value' => '0', 'compare' => '=' ),
				),
			) );
			foreach ( (array) $wc_ids as $pid ) {
				if ( $done >= $limit ) {
					break;
				}
				$pid = (int) $pid;
				if ( $pid <= 0 ) {
					continue;
				}
				$wp_prod = wc_get_product( $pid );
				if ( ! is_object( $wp_prod ) ) {
					continue;
				}
				// already AI-enriched recently?
				if ( get_post_meta( $pid, '_amphp_ai_image_url', true ) && ! self::is_bad_product_image( get_post_meta( $pid, '_amphp_ai_image_url', true ) ) ) {
					$skipped++;
					continue;
				}
				$img_id = $wp_prod->get_image_id();
				$img_url = $img_id ? wp_get_attachment_image_url( $img_id, 'full' ) : '';
				$scraped = get_post_meta( $pid, '_scraped_image_url', true );
				$candidate = $img_url ?: $scraped;
				if ( ! self::is_bad_product_image( $candidate ) ) {
					$skipped++;
					continue;
				}
				// skip if we failed recently
				$fail_at = intval( get_post_meta( $pid, '_amphp_ai_image_fail_at', true ) );
				if ( $fail_at && ( time() - $fail_at ) < DAY_IN_SECONDS ) {
					$skipped++;
					continue;
				}
				$res = self::enrich_single_product_image( array(
					'id'       => 'wc_' . $pid,
					'wc_id'    => $pid,
					'title'    => $wp_prod->get_name(),
					'category' => '',
					'image'    => $candidate,
				) );
				$cards[] = $res;
				if ( ! empty( $res['ok'] ) ) {
					$done++;
				} else {
					$failed++;
				}
				$seen[ 'wc_' . $pid ] = true;
			}
		}

		// 2) Scraped catalog products
		if ( $done < $limit ) {
			$products = self::get_all_scraped_products();
			foreach ( (array) $products as $prod ) {
				if ( $done >= $limit ) {
					break;
				}
				if ( ! is_array( $prod ) ) {
					continue;
				}
				$pid = (string) ( $prod['id'] ?? '' );
				if ( $pid === '' || isset( $seen[ $pid ] ) ) {
					continue;
				}
				$resolved = self::resolve_product_images( $prod );
				if ( empty( $resolved['needs_image'] ) ) {
					$skipped++;
					continue;
				}
				// skip if already has ai_image in raw
				if ( ! empty( $prod['ai_image'] ) && ! self::is_bad_product_image( $prod['ai_image'] ) ) {
					$skipped++;
					continue;
				}
				$res = self::enrich_single_product_image( array(
					'id'       => $pid,
					'title'    => (string) ( $prod['title'] ?? '' ),
					'category' => (string) ( $prod['category'] ?? '' ),
					'image'    => (string) ( $prod['image'] ?? '' ),
				) );
				$cards[] = $res;
				if ( ! empty( $res['ok'] ) ) {
					$done++;
				} else {
					$failed++;
				}
			}
		}

		$msg = sprintf( 'غنی‌سازی تصویر: %d موفق، %d ناموفق، %d ردشده.', $done, $failed, $skipped );
		update_option( 'amphp_ai_image_last_run', array(
			'at'      => time(),
			'done'    => $done,
			'failed'  => $failed,
			'skipped' => $skipped,
			'message' => $msg,
		), false );
		// bust product cache
		delete_transient( 'scraper_shop_cached_products' );
		return array(
			'ok'      => true,
			'message' => $msg,
			'done'    => $done,
			'failed'  => $failed,
			'skipped' => $skipped,
			'cards'   => $verbose ? $cards : array_slice( $cards, -15 ),
		);
	}

	/**
	 * Enrich one product: web image search → optional AI pick → sideload / meta.
	 *
	 * @param array $ctx id, title, category, image, wc_id
	 * @return array
	 */
	public static function enrich_single_product_image( $ctx ) {
		$settings = self::get_settings();
		$title = trim( (string) ( $ctx['title'] ?? '' ) );
		$id    = (string) ( $ctx['id'] ?? '' );
		$cat   = trim( (string) ( $ctx['category'] ?? '' ) );
		$wc_id = intval( $ctx['wc_id'] ?? 0 );
		if ( $wc_id <= 0 && preg_match( '/^wc_(\d+)$/', $id, $m ) ) {
			$wc_id = (int) $m[1];
		}
		if ( $title === '' && $wc_id > 0 && function_exists( 'wc_get_product' ) ) {
			$pr = wc_get_product( $wc_id );
			if ( $pr ) {
				$title = $pr->get_name();
			}
		}
		if ( $title === '' ) {
			return array( 'ok' => false, 'id' => $id, 'message' => 'عنوان خالی است.' );
		}

		// Collect candidate image URLs from the open web
		$candidates = self::search_product_image_candidates( $title, $cat );
		if ( empty( $candidates ) ) {
			if ( $wc_id > 0 ) {
				update_post_meta( $wc_id, '_amphp_ai_image_fail_at', time() );
			}
			return array( 'ok' => false, 'id' => $id, 'title' => $title, 'message' => 'نتیجه‌ای در جستجوی وب یافت نشد.' );
		}

		// Ask AI to pick best URL when available
		$best = self::ai_pick_best_product_image( $title, $cat, $candidates, $settings );
		if ( ! $best || self::is_bad_product_image( $best ) ) {
			$best = $candidates[0]['url'] ?? '';
		}
		if ( ! $best || self::is_bad_product_image( $best ) ) {
			return array( 'ok' => false, 'id' => $id, 'title' => $title, 'message' => 'URL معتبر انتخاب نشد.' );
		}

		// Validate remote image is reachable and looks like an image
		$best = self::normalize_image_url( $best );
		if ( ! self::remote_url_looks_like_image( $best ) ) {
			// try next candidates
			$picked = '';
			foreach ( $candidates as $c ) {
				$u = self::normalize_image_url( $c['url'] ?? '' );
				if ( $u && self::remote_url_looks_like_image( $u ) ) {
					$picked = $u;
					break;
				}
			}
			$best = $picked;
		}
		if ( ! $best ) {
			return array( 'ok' => false, 'id' => $id, 'title' => $title, 'message' => 'دانلود/اعتبارسنجی تصویر ناموفق.' );
		}

		$final_url = $best;
		$sideloaded = false;
		$att_id = 0;

		// Persist on WooCommerce product
		if ( $wc_id > 0 ) {
			update_post_meta( $wc_id, '_amphp_ai_image_url', esc_url_raw( $best ) );
			update_post_meta( $wc_id, '_scraped_image_url', esc_url_raw( $best ) );
			update_post_meta( $wc_id, '_amphp_ai_image_at', time() );
			delete_post_meta( $wc_id, '_amphp_ai_image_fail_at' );

			if ( ! empty( $settings['ai_image_sideload'] ) ) {
				try {
					self::attach_external_image( $wc_id, $best, $title );
					if ( has_post_thumbnail( $wc_id ) ) {
						$att_id = (int) get_post_thumbnail_id( $wc_id );
						$local = wp_get_attachment_image_url( $att_id, 'full' );
						if ( $local ) {
							$final_url = $local;
							$sideloaded = true;
							update_post_meta( $wc_id, '_amphp_ai_image_url', esc_url_raw( $local ) );
						}
					}
				} catch ( \Throwable $e ) {
					// keep remote URL
				}
			}
		}

		// Persist into scraped JSON if this is a scraper product
		try {
			$loc = self::find_raw_scraped_product( $id );
			if ( $loc && is_array( $loc['raw'] ?? null ) ) {
				$raw = $loc['raw'];
				$raw['ai_image'] = $best;
				$raw['ai_image_url'] = $best;
				$raw['image'] = $best;
				if ( empty( $raw['images'] ) || ! is_array( $raw['images'] ) ) {
					$raw['images'] = array( $best );
				} else {
					array_unshift( $raw['images'], $best );
					$raw['images'] = array_values( array_unique( $raw['images'] ) );
				}
				$raw['image_source'] = 'ai_web';
				self::save_raw_scraped_product( $loc, $raw );
			}
		} catch ( \Throwable $e ) {
			// ignore JSON write errors
		}

		delete_transient( 'scraper_shop_cached_products' );

		return array(
			'ok'         => true,
			'id'         => $id,
			'wc_id'      => $wc_id,
			'title'      => $title,
			'image'      => $final_url,
			'remote'     => $best,
			'sideloaded' => $sideloaded,
			'attachment' => $att_id,
			'candidates' => count( $candidates ),
			'message'    => 'تصویر پیدا و ذخیره شد.',
		);
	}

	/**
	 * @param string $url
	 * @return string
	 */
	public static function normalize_image_url( $url ) {
		$url = trim( html_entity_decode( (string) $url ) );
		if ( $url === '' ) {
			return '';
		}
		// protocol-relative
		if ( strpos( $url, '//' ) === 0 ) {
			$url = 'https:' . $url;
		}
		if ( ! preg_match( '#^https?://#i', $url ) ) {
			return '';
		}
		// strip tracking junk
		$url = preg_replace( '/#.*$/', '', $url );
		return esc_url_raw( $url );
	}

	/**
	 * HEAD/GET check that URL returns an image content-type.
	 */
	public static function remote_url_looks_like_image( $url ) {
		$url = self::normalize_image_url( $url );
		if ( $url === '' || self::is_bad_product_image( $url ) ) {
			return false;
		}
		// Fast path: extension
		$path = (string) ( parse_url( $url, PHP_URL_PATH ) ?: '' );
		if ( preg_match( '/\.(jpe?g|png|webp|gif)(\?|$)/i', $path ) ) {
			// still lightly probe
		}
		$res = wp_remote_head( $url, array(
			'timeout'     => 6,
			'redirection' => 3,
			'user-agent'  => 'Mozilla/5.0 (compatible; AMPHP-ImageBot/13.3; +https://wordpress.org)',
			'headers'     => array( 'Accept' => 'image/*,*/*' ),
		) );
		if ( is_wp_error( $res ) ) {
			// try GET range
			$res = wp_remote_get( $url, array(
				'timeout'     => 8,
				'redirection' => 3,
				'user-agent'  => 'Mozilla/5.0 (compatible; AMPHP-ImageBot/13.3)',
				'headers'     => array( 'Range' => 'bytes=0-2048', 'Accept' => 'image/*' ),
			) );
			if ( is_wp_error( $res ) ) {
				return false;
			}
		}
		$code = wp_remote_retrieve_response_code( $res );
		if ( $code >= 400 ) {
			return false;
		}
		$ct = strtolower( (string) wp_remote_retrieve_header( $res, 'content-type' ) );
		if ( $ct && strpos( $ct, 'image/' ) === false && strpos( $ct, 'octet-stream' ) === false ) {
			// allow empty content-type with image extension
			if ( ! preg_match( '/\.(jpe?g|png|webp|gif)(\?|$)/i', $path ) ) {
				return false;
			}
		}
		return true;
	}

	/**
	 * Search the open web for product image candidates (DuckDuckGo / Bing / Wikimedia).
	 *
	 * @return array list of [url, title, source]
	 */
	public static function search_product_image_candidates( $title, $category = '' ) {
		$settings = self::get_settings();
		$q = trim( $title . ( $category ? ' ' . $category : '' ) . ' محصول' );
		$q = preg_replace( '/\s+/u', ' ', $q );
		$out = array();
		$seen = array();

		$add = function( $url, $t = '', $src = '' ) use ( &$out, &$seen ) {
			$url = self::normalize_image_url( $url );
			if ( $url === '' || self::is_bad_product_image( $url ) ) {
				return;
			}
			if ( preg_match( '/\/(logo|icon|sprite|favicon|banner)s?\//i', $url ) ) {
				return;
			}
			// skip google UI chrome
			if ( preg_match( '/google\.(com|co\.[a-z]+)\/(logos|images\/branding|gen_204)/i', $url ) ) {
				return;
			}
			$key = md5( preg_replace( '/\?.*$/', '', $url ) );
			if ( isset( $seen[ $key ] ) ) {
				return;
			}
			$seen[ $key ] = true;
			$out[] = array( 'url' => $url, 'title' => (string) $t, 'source' => (string) $src );
		};

		$ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36';
		$hdrs = array(
			'Accept-Language' => 'fa-IR,fa;q=0.9,en-US;q=0.8,en;q=0.7',
			'Accept'          => 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
			'Cache-Control'   => 'no-cache',
		);

		/* ---- 1) Google Custom Search API (optional keys) — most reliable ---- */
		$gkey = trim( (string) ( $settings['google_cse_api_key'] ?? '' ) );
		$gcx  = trim( (string) ( $settings['google_cse_cx'] ?? '' ) );
		if ( $gkey !== '' && $gcx !== '' ) {
			try {
				$api = add_query_arg( array(
					'key'        => $gkey,
					'cx'         => $gcx,
					'q'          => $q,
					'searchType' => 'image',
					'num'        => 10,
					'safe'       => 'active',
					'imgType'    => 'photo',
					'hl'         => 'fa',
				), 'https://www.googleapis.com/customsearch/v1' );
				$res = wp_remote_get( $api, array(
					'timeout'    => 12,
					'user-agent' => 'AMPHP-Storefront/13.3',
					'headers'    => array( 'Accept' => 'application/json' ),
				) );
				if ( ! is_wp_error( $res ) && wp_remote_retrieve_response_code( $res ) < 400 ) {
					$data = json_decode( (string) wp_remote_retrieve_body( $res ), true );
					foreach ( (array) ( $data['items'] ?? array() ) as $item ) {
						$u = $item['link'] ?? '';
						if ( empty( $u ) && ! empty( $item['image']['contextLink'] ) ) {
							/* prefer direct image link */
						}
						$add( $u, $item['title'] ?? $title, 'google_cse' );
						if ( ! empty( $item['image']['thumbnailLink'] ) ) {
							/* thumb only as last resort — skip small thumbs */
						}
					}
				}
			} catch ( \Throwable $e ) {}
		}

		/* ---- 2) Google Images HTML (tbm=isch) — no API key ---- */
		if ( ! empty( $settings['enable_google_image_search'] ) && count( $out ) < 8 ) {
			try {
				$gurl = 'https://www.google.com/search?' . http_build_query( array(
					'tbm' => 'isch',
					'q'   => $q,
					'hl'  => 'fa',
					'safe'=> 'active',
					'ibs' => 'ft',
				) );
				$res = wp_remote_get( $gurl, array(
					'timeout'     => 14,
					'redirection' => 3,
					'user-agent'  => $ua,
					'headers'     => $hdrs,
				) );
				if ( ! is_wp_error( $res ) && wp_remote_retrieve_response_code( $res ) < 400 ) {
					$body = (string) wp_remote_retrieve_body( $res );
					self::parse_google_images_html( $body, $add, $title );
				}
				/* fallback endpoint sometimes used by clients */
				if ( count( $out ) < 3 ) {
					$gurl2 = 'https://www.google.com/search?' . http_build_query( array(
						'tbm'  => 'isch',
						'q'    => $q,
						'hl'   => 'en',
						'safe' => 'active',
						'tbs'  => 'itp:photo,isz:m',
					) );
					$res2 = wp_remote_get( $gurl2, array(
						'timeout'    => 12,
						'user-agent' => $ua,
						'headers'    => $hdrs,
					) );
					if ( ! is_wp_error( $res2 ) && wp_remote_retrieve_response_code( $res2 ) < 400 ) {
						self::parse_google_images_html( (string) wp_remote_retrieve_body( $res2 ), $add, $title );
					}
				}
			} catch ( \Throwable $e ) {}
		}

		/* ---- 3) Bing image search HTML ---- */
		if ( count( $out ) < 6 ) {
			try {
				$bing_url = 'https://www.bing.com/images/search?q=' . rawurlencode( $q ) . '&qft=+filterui:photo-photo&form=IRFLTR';
				$res = wp_remote_get( $bing_url, array(
					'timeout'    => 12,
					'user-agent' => $ua,
					'headers'    => $hdrs,
				) );
				if ( ! is_wp_error( $res ) && wp_remote_retrieve_response_code( $res ) < 400 ) {
					$body = (string) wp_remote_retrieve_body( $res );
					if ( preg_match_all( '/murl&quot;:&quot;(https?:\\\\\/\\\\\/[^&]+)&quot;/', $body, $mm ) ) {
						foreach ( $mm[1] as $raw ) {
							$u = str_replace( array( '\\/', '\\u0026' ), array( '/', '&' ), $raw );
							$u = html_entity_decode( urldecode( $u ) );
							$add( $u, $title, 'bing' );
							if ( count( $out ) >= 14 ) {
								break;
							}
						}
					}
					if ( count( $out ) < 8 && preg_match_all( '/"murl":"(https?:\\\\\/\\\\\/[^"]+)"/', $body, $mm2 ) ) {
						foreach ( $mm2[1] as $raw ) {
							$u = str_replace( '\\/', '/', stripcslashes( $raw ) );
							$add( $u, $title, 'bing' );
							if ( count( $out ) >= 14 ) {
								break;
							}
						}
					}
					if ( count( $out ) < 8 && preg_match_all( '/mediaurl=([^&"]+)/i', $body, $mm3 ) ) {
						foreach ( $mm3[1] as $enc ) {
							$add( urldecode( $enc ), $title, 'bing' );
							if ( count( $out ) >= 14 ) {
								break;
							}
						}
					}
				}
			} catch ( \Throwable $e ) {}
		}

		/* ---- 4) DuckDuckGo HTML ---- */
		if ( count( $out ) < 4 ) {
			try {
				$ddg_url = 'https://duckduckgo.com/html/?q=' . rawurlencode( $q . ' filetype:jpg' );
				$res = wp_remote_get( $ddg_url, array(
					'timeout'    => 10,
					'user-agent' => 'Mozilla/5.0 (compatible; AMPHP/13.3)',
				) );
				if ( ! is_wp_error( $res ) ) {
					$body = (string) wp_remote_retrieve_body( $res );
					if ( preg_match_all( '/uddg=([^&"]+)/', $body, $mm ) ) {
						foreach ( $mm[1] as $enc ) {
							$u = urldecode( $enc );
							if ( preg_match( '/\.(jpe?g|png|webp)/i', $u ) ) {
								$add( $u, $title, 'ddg' );
							}
							if ( count( $out ) >= 12 ) {
								break;
							}
						}
					}
				}
			} catch ( \Throwable $e ) {}
		}

		/* ---- 5) Wikimedia Commons ---- */
		if ( count( $out ) < 6 ) {
			try {
				$api = add_query_arg( array(
					'action'       => 'query',
					'format'       => 'json',
					'generator'    => 'search',
					'gsrsearch'    => $title,
					'gsrlimit'     => 8,
					'gsrnamespace' => 6,
					'prop'         => 'imageinfo',
					'iiprop'       => 'url|mime|size',
					'iiurlwidth'   => 800,
				), 'https://commons.wikimedia.org/w/api.php' );
				$res = wp_remote_get( $api, array( 'timeout' => 10, 'user-agent' => 'AMPHP-Storefront/13.3' ) );
				if ( ! is_wp_error( $res ) ) {
					$data = json_decode( (string) wp_remote_retrieve_body( $res ), true );
					foreach ( (array) ( $data['query']['pages'] ?? array() ) as $pg ) {
						$info = $pg['imageinfo'][0] ?? null;
						if ( ! $info ) {
							continue;
						}
						$mime = (string) ( $info['mime'] ?? '' );
						if ( $mime && strpos( $mime, 'image/' ) !== 0 ) {
							continue;
						}
						$add( $info['thumburl'] ?? $info['url'] ?? '', $pg['title'] ?? $title, 'wikimedia' );
					}
				}
			} catch ( \Throwable $e ) {}
		}

		/* ---- 6) Openverse ---- */
		if ( count( $out ) < 8 ) {
			try {
				$ov = add_query_arg( array(
					'q'         => $title,
					'page_size' => 8,
					'license'   => 'commercial',
				), 'https://api.openverse.org/v1/images/' );
				$res = wp_remote_get( $ov, array(
					'timeout'    => 10,
					'user-agent' => 'AMPHP-Storefront/13.3',
					'headers'    => array( 'Accept' => 'application/json' ),
				) );
				if ( ! is_wp_error( $res ) && wp_remote_retrieve_response_code( $res ) < 400 ) {
					$data = json_decode( (string) wp_remote_retrieve_body( $res ), true );
					foreach ( (array) ( $data['results'] ?? array() ) as $row ) {
						$add( $row['url'] ?? $row['thumbnail'] ?? '', $row['title'] ?? $title, 'openverse' );
					}
				}
			} catch ( \Throwable $e ) {}
		}

		/* Prefer google sources first in list */
		usort( $out, function( $a, $b ) {
			$rank = array( 'google_cse' => 0, 'google' => 1, 'bing' => 2, 'ddg' => 3, 'openverse' => 4, 'wikimedia' => 5 );
			$ra = $rank[ $a['source'] ?? '' ] ?? 9;
			$rb = $rank[ $b['source'] ?? '' ] ?? 9;
			return $ra <=> $rb;
		} );

		return array_slice( $out, 0, 14 );
	}

	/**
	 * Extract original image URLs from Google Images HTML / embedded JSON.
	 *
	 * @param string   $body
	 * @param callable $add function($url,$title,$src)
	 * @param string   $title
	 */
	public static function parse_google_images_html( $body, $add, $title = '' ) {
		if ( ! is_callable( $add ) || $body === '' ) {
			return;
		}
		/* Classic: "ou":"https://..." original url in AF_initData / scripts */
		if ( preg_match_all( '/"ou"\s*:\s*"(https?:\\\\\/\\\\\/[^"]+)"/', $body, $m ) ) {
			foreach ( $m[1] as $raw ) {
				$u = stripcslashes( $raw );
				$u = str_replace( '\\/', '/', $u );
				$add( $u, $title, 'google' );
			}
		}
		if ( preg_match_all( '/"ou":"(https?:\\\\\/\\\\\/[^"]+)"/', $body, $m2 ) ) {
			foreach ( $m2[1] as $raw ) {
				$u = str_replace( '\\/', '/', stripcslashes( $raw ) );
				$add( $u, $title, 'google' );
			}
		}
		/* ["http…jpg", width, height] patterns in side-channel data */
		if ( preg_match_all( '/\["(https?:\\\\\/\\\\\/[^"]+\.(?:jpg|jpeg|png|webp)(?:\?[^"]*)?)"\s*,\s*\d+\s*,\s*\d+\]/i', $body, $m3 ) ) {
			foreach ( $m3[1] as $raw ) {
				$u = str_replace( '\\/', '/', stripcslashes( $raw ) );
				$add( $u, $title, 'google' );
			}
		}
		/* imgurl= query param */
		if ( preg_match_all( '/(?:imgurl|imgrefurl)=([^&"\'<>\s]+)/i', $body, $m4 ) ) {
			foreach ( $m4[1] as $enc ) {
				$u = urldecode( html_entity_decode( $enc ) );
				if ( preg_match( '/^https?:\/\//i', $u ) && preg_match( '/\.(jpe?g|png|webp)/i', $u ) ) {
					$add( $u, $title, 'google' );
				}
			}
		}
		/* data-src / unescaped https images in JSON blobs */
		if ( preg_match_all( '/https?:\/\/[^"\'\\\s<>]+\.(?:jpg|jpeg|png|webp)(?:\?[^"\'\\\s<>]*)?/i', $body, $m5 ) ) {
			$n = 0;
			foreach ( $m5[0] as $u ) {
				if ( preg_match( '/encrypted-tbn|gstatic\.com\/images|googleusercontent\.com\/\d/i', $u ) ) {
					continue; /* skip google thumbnails when possible — prefer originals from ou */
				}
				$add( $u, $title, 'google' );
				if ( ++$n >= 10 ) {
					break;
				}
			}
		}
	}

	/**
	 * Use master AI to choose the best product photo URL from candidates.
	 *
	 * @param string $title
	 * @param string $category
	 * @param array  $candidates
	 * @param array  $settings
	 * @return string URL or empty
	 */
	public static function ai_pick_best_product_image( $title, $category, $candidates, $settings ) {
		if ( empty( $candidates ) ) {
			return '';
		}
		// If only 1–2, skip AI cost
		if ( count( $candidates ) <= 2 ) {
			return (string) ( $candidates[0]['url'] ?? '' );
		}
		try {
			$master = self::get_scraper_master_ai_model( $settings );
			if ( empty( $master ) || empty( $master['api_key'] ) && empty( $master['endpoint'] ) ) {
				// still try; call_ai_api may resolve keys
			}
			$list = '';
			foreach ( array_slice( $candidates, 0, 8 ) as $i => $c ) {
				$list .= ( $i + 1 ) . ') ' . ( $c['url'] ?? '' ) . "\n";
			}
			$prompt = "تو دستیار انتخاب تصویر محصول برای فروشگاه اینترنتی هستی.\n"
				. "نام محصول: «{$title}»\n"
				. ( $category ? "دسته: «{$category}»\n" : '' )
				. "از بین URLهای زیر، فقط یک URL را برگردان که بهترین عکس واقعی همان کالا باشد (نه لوگو، نه بنر تبلیغاتی، نه تصویر نامرتبط).\n"
				. "فقط خود URL را در یک خط چاپ کن، بدون توضیح.\n\n"
				. $list;
			$reply = self::call_ai_api( is_array( $master ) ? $master : array(), $prompt, 'system', $settings );
			$reply = trim( (string) $reply );
			// extract first URL
			if ( preg_match( '#https?://[^\s\"\'<>]+#i', $reply, $m ) ) {
				$u = self::normalize_image_url( $m[0] );
				// must be one of candidates (or close)
				foreach ( $candidates as $c ) {
					$cu = self::normalize_image_url( $c['url'] ?? '' );
					if ( $cu && ( $cu === $u || strpos( $u, preg_replace( '/\?.*$/', '', $cu ) ) === 0 || strpos( $cu, preg_replace( '/\?.*$/', '', $u ) ) === 0 ) ) {
						return $cu;
					}
				}
				// AI invented URL — only accept if looks like image
				if ( $u && self::remote_url_looks_like_image( $u ) ) {
					return $u;
				}
			}
		} catch ( \Throwable $e ) {
			// fall through
		}
		return (string) ( $candidates[0]['url'] ?? '' );
	}

	private static function attach_external_image( $post_id, $image_url, $title ) {
		if ( ! function_exists( 'media_sideload_image' ) ) {
			require_once ABSPATH . 'wp-admin/includes/media.php';
			require_once ABSPATH . 'wp-admin/includes/file.php';
			require_once ABSPATH . 'wp-admin/includes/image.php';
		}

		$att_id = media_sideload_image( $image_url, $post_id, $title, 'id' );
		if ( ! is_wp_error( $att_id ) && $att_id > 0 ) {
			set_post_thumbnail( $post_id, $att_id );
		}
	}

	/**
	 * Handle AJAX synchronization request.
	 */
	public static function ajax_sync_to_woo() {
		check_ajax_referer( 'scraper_shop_admin_nonce', 'nonce' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_send_json_error( 'دسترسی غیرمجاز.' );
		}

		/* bump time limit — per-product direct sync can be long */
		if ( function_exists( 'set_time_limit' ) ) {
			@set_time_limit( 0 );
		}
		@ignore_user_abort( true );

		$result = self::sync_to_woocommerce();
		if ( ! empty( $result['ok'] ) ) {
			wp_send_json_success( $result );
		} else {
			wp_send_json_error( is_array( $result ) ? $result : array( 'message' => (string) $result ) );
		}
	}

	/**
	 * v13.2 / v10.103: live progress of direct Woo sync (product cards).
	 */
	public static function ajax_direct_sync_progress() {
		check_ajax_referer( 'scraper_shop_admin_nonce', 'nonce' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_send_json_error( 'دسترسی غیرمجاز.' );
		}
		$p = self::get_direct_sync_progress();
		wp_send_json_success( is_array( $p ) ? $p : array() );
	}

	/**
	 * Load connections configuration from scraper's connections.json.
	 *
	 * @return array
	 */

	/**
	 * v10.99: تست اتصال مستقیم ووکامرس از داخل ادمین وردپرس (همیشه in-process).
	 */

	/**
	 * v13.3.32: nonce اتصال مستقیم — هم scraper_woo_bridge و هم scraper_shop_admin_nonce
	 * (قبلاً JS یکی و PHP دیگری می‌فرستاد → 403 body "-1").
	 *
	 * @return bool
	 */
	public static function verify_woo_bridge_nonce() {
		$nonce = isset( $_REQUEST['nonce'] ) ? (string) wp_unslash( $_REQUEST['nonce'] ) : ''; // phpcs:ignore WordPress.Security.NonceVerification.Recommended
		if ( $nonce === '' && isset( $_REQUEST['_ajax_nonce'] ) ) {
			$nonce = (string) wp_unslash( $_REQUEST['_ajax_nonce'] ); // phpcs:ignore WordPress.Security.NonceVerification.Recommended
		}
		if ( $nonce === '' ) {
			return false;
		}
		if ( wp_verify_nonce( $nonce, 'scraper_woo_bridge' ) ) {
			return true;
		}
		if ( wp_verify_nonce( $nonce, 'scraper_shop_admin_nonce' ) ) {
			return true;
		}
		return false;
	}

	public static function ajax_test_woo_direct() {
		if ( ! self::verify_woo_bridge_nonce() ) {
			wp_send_json_error(
				array(
					'message' => 'نشست امنیتی منقضی شده — صفحه را رفرش کنید (Ctrl+F5).',
					'code'    => 'bad_nonce',
				),
				403
			);
		}
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_send_json_error( array( 'message' => 'دسترسی غیرمجاز.' ), 403 );
		}

		$has_wc = class_exists( 'WooCommerce' ) || function_exists( 'wc_get_product' ) || class_exists( 'WC_Product_Simple' );
		$env    = array(
			'in_wp'      => true,
			'has_wc'     => (bool) $has_wc,
			'wc_version' => defined( 'WC_VERSION' ) ? WC_VERSION : '',
			'php'        => PHP_VERSION,
			'blog'       => function_exists( 'home_url' ) ? home_url( '/' ) : '',
		);

		if ( ! $has_wc ) {
			wp_send_json_success( array(
				'ok'      => false,
				'message' => 'ووکامرس فعال نیست',
				'detail'  => 'افزونه WooCommerce را نصب و فعال کنید؛ اتصال مستقیم فقط وقتی WC در همین PHP process باشد کار می‌کند.',
				'hint'    => 'Plugins → Add New → WooCommerce',
				'env'     => $env,
				'direct'  => array( 'ok' => false, 'message' => 'WooCommerce missing', 'via' => 'direct' ),
			) );
		}

		// Prefer scraper4 helpers when loadable under SCRAPER4_NO_RENDER.
		self::load_scraper_ai_engine();
		$result = null;
		if ( function_exists( 'wooTestConnection' ) ) {
			$conn = self::get_scraper_connections();
			$w    = is_array( $conn['woocommerce'] ?? null ) ? $conn['woocommerce'] : array();
			$home = function_exists( 'home_url' ) ? rtrim( (string) home_url( '/' ), '/' ) : '';
			$result = wooTestConnection( array(
				'store_url'       => $home !== '' ? $home : (string) ( $w['store_url'] ?? '' ),
				'consumer_key'    => (string) ( $w['consumer_key'] ?? '' ),
				'consumer_secret' => (string) ( $w['consumer_secret'] ?? '' ),
				'mode'            => 'direct',
			) );
		} else {
			$ok     = false;
			$detail = '';
			$pid    = 0;
			try {
				$product = new WC_Product_Simple();
				$product->set_name( 'AMPHP admin connection ping' );
				$product->set_status( 'draft' );
				$product->set_catalog_visibility( 'hidden' );
				$product->set_regular_price( '1000' );
				$sku = 'amphp-admin-' . substr( md5( uniqid( (string) mt_rand(), true ) ), 0, 8 );
				$product->set_sku( $sku );
				$pid = (int) $product->save();
				$ok  = $pid > 0;
				if ( $pid > 0 && function_exists( 'wp_delete_post' ) ) {
					wp_delete_post( $pid, true );
				}
				$detail = $ok
					? ( 'پیش‌نویس #' . $pid . ' (SKU ' . $sku . ') ساخته و پاک شد' )
					: 'WC_Product_Simple::save() مقدار خالی برگرداند';
			} catch ( \Throwable $e ) {
				$detail = $e->getMessage();
			}
			$result = array(
				'ok'      => $ok,
				'message' => $ok ? 'اتصال مستقیم موفق (از پنل ادمین)' : 'اتصال مستقیم ناموفق',
				'detail'  => $detail,
				'env'     => $env,
				'direct'  => array(
					'ok'      => $ok,
					'message' => $ok ? 'OK' : 'FAIL',
					'detail'  => $detail,
					'via'     => 'direct',
					'product' => $pid,
				),
			);
		}

		if ( is_array( $result ) && empty( $result['env'] ) ) {
			$result['env'] = $env;
		}
		wp_send_json_success( $result );
	}

	/**
	 * v10.99: فعال‌سازی همگام مستقیم در connections.json از پنل ادمین.
	 * اسکراپر خارج از WP نمی‌تواند direct را اجرا کند — این دکمه مسیر ادمین را روشن می‌کند.
	 */
	public static function ajax_enable_woo_direct() {
		if ( ! self::verify_woo_bridge_nonce() ) {
			wp_send_json_error(
				array(
					'message' => 'نشست امنیتی منقضی شده — صفحه را رفرش کنید (Ctrl+F5).',
					'code'    => 'bad_nonce',
				),
				403
			);
		}
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_send_json_error( array( 'message' => 'دسترسی غیرمجاز.' ), 403 );
		}

		$has_wc = class_exists( 'WooCommerce' ) || function_exists( 'wc_get_product' );
		$file   = plugin_dir_path( __FILE__ ) . 'connections.json';
		// Prefer existing path used by get_scraper_connections
		$locations = array(
			dirname( __FILE__ ) . '/connections.json',
			plugin_dir_path( __FILE__ ) . 'connections.json',
		);
		$existing = '';
		foreach ( $locations as $loc ) {
			if ( file_exists( $loc ) ) {
				$existing = $loc;
				break;
			}
		}
		if ( $existing === '' ) {
			$existing = $file;
		}

		$data = array();
		if ( is_readable( $existing ) ) {
			$raw = @file_get_contents( $existing );
			$d   = @json_decode( (string) $raw, true );
			if ( is_array( $d ) ) {
				$data = $d;
			}
		}

		$w = is_array( $data['woocommerce'] ?? null ) ? $data['woocommerce'] : array();
		$w['enabled']   = 1;
		$w['sync_mode'] = 'direct';
		$fb = isset( $_POST['fallback'] ) ? sanitize_text_field( wp_unslash( $_POST['fallback'] ) ) : 'direct_then_api';
		if ( ! in_array( $fb, array( 'api_then_direct', 'direct_then_api', 'none' ), true ) ) {
			$fb = 'direct_then_api';
		}
		$w['sync_fallback'] = $fb;
		if ( empty( $w['store_url'] ) && function_exists( 'home_url' ) ) {
			$w['store_url'] = rtrim( (string) home_url( '/' ), '/' );
		}
		// Keep keys if already set; do not wipe secrets.
		$data['woocommerce'] = $w;

		$json = wp_json_encode( $data, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES );
		$ok   = false;
		if ( function_exists( 'WP_Filesystem' ) ) {
			// best-effort plain write
		}
		$ok = (bool) @file_put_contents( $existing, $json . "\n", LOCK_EX );

		if ( ! $ok ) {
			wp_send_json_error( array(
				'message' => 'نوشتن connections.json ناموفق — مجوز نوشتن پوشه پلاگین را بررسی کنید',
				'file'    => $existing,
			) );
		}

		wp_send_json_success( array(
			'ok'          => true,
			'message'     => 'همگام مستقیم فعال شد' . ( $has_wc ? '' : ' (توجه: ووکامرس هنوز فعال نیست)' ),
			'sync_mode'   => 'direct',
			'fallback'    => $fb,
			'store_url'   => $w['store_url'] ?? '',
			'file'        => basename( $existing ),
			'path'        => $existing,
			'has_wc'      => (bool) $has_wc,
			'woocommerce' => array(
				'enabled'       => 1,
				'sync_mode'     => 'direct',
				'sync_fallback' => $fb,
				'store_url'     => $w['store_url'] ?? '',
			),
		) );
	}

	/**
	 * v13.3.8: ذخیرهٔ فونت سراسری در connections.json (منبع حقیقت اسکرپر + ویترین).
	 *
	 * @param string $font_key
	 * @return bool
	 */
	/**
	 * v13.3.33: Ensure scraper4 helpers (matrix*) are loaded without HTML render.
	 *
	 * @return bool
	 */
	/** Load the standalone scraper as a module, never dispatching its HTTP/CLI routes. */
	public static function require_scraper_module( $scraper_file ) {
		// The upstream scraper defaults to running cron in CLI before its no-render guard.
		if ( PHP_SAPI === 'cli' || PHP_SAPI === 'phpdbg' ) return false;
		if ( ! defined( 'SCRAPER4_NO_RENDER' ) ) define( 'SCRAPER4_NO_RENDER', true );
		$get = $_GET; $post = $_POST; $request = $_REQUEST;
		$ob = ob_get_level(); $errors = error_reporting();
		$display = ini_get( 'display_errors' ); $execution = ini_get( 'max_execution_time' ); $memory = ini_get( 'memory_limit' );
		$_GET = array(); $_POST = array(); $_REQUEST = array();
		@ob_start();
		try { require_once $scraper_file; return true; }
		catch ( \Throwable $e ) { error_log( 'AMPHP scraper module: ' . $e->getMessage() ); return false; }
		finally {
			$_GET = $get; $_POST = $post; $_REQUEST = $request;
			error_reporting( $errors );
			@ini_set( 'display_errors', (string) $display );
			@ini_set( 'max_execution_time', (string) $execution );
			@ini_set( 'memory_limit', (string) $memory );
			while ( ob_get_level() > $ob ) @ob_end_clean();
		}
	}

	public static function load_scraper_matrix_engine() {
		static $ok = null;
		if ( null !== $ok ) {
			return $ok;
		}
		if ( function_exists( 'matrixBuild' ) && function_exists( 'matrixQueryPage' ) ) {
			$ok = true;
			return true;
		}
		$scraper_file = plugin_dir_path( __FILE__ ) . 'scraper4.php';
		if ( ! file_exists( $scraper_file ) ) {
			$ok = false;
			return false;
		}
		$ok = self::require_scraper_module( $scraper_file ) && function_exists( 'matrixBuild' ) && function_exists( 'matrixQueryPage' );
		return (bool) $ok;
	}

	/**
	 * v13.3.33: شروع ساخت جدول مقایسه روی سرور (پس‌زمینه).
	 */
	public static function ajax_sync_matrix_start() {
		if ( ! self::verify_woo_bridge_nonce() && ! check_ajax_referer( 'scraper_shop_admin_nonce', 'nonce', false ) ) {
			wp_send_json_error( array( 'message' => 'نشست امنیتی منقضی — Ctrl+F5' ), 403 );
		}
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_send_json_error( array( 'message' => 'دسترسی غیرمجاز' ), 403 );
		}
		if ( ! self::load_scraper_matrix_engine() ) {
			wp_send_json_error( array( 'message' => 'scraper4.php یا توابع matrix در دسترس نیست' ) );
		}
		@set_time_limit( 0 );
		@ignore_user_abort( true );
		$opts = array(
			'profile'    => isset( $_REQUEST['profile'] ) ? sanitize_text_field( wp_unslash( (string) $_REQUEST['profile'] ) ) : 'all',
			'source'     => 'wp_admin',
			'background' => false,
		);
		$lock = defined( 'SYNC_MATRIX_LOCK_FILE' ) ? SYNC_MATRIX_LOCK_FILE : ( plugin_dir_path( __FILE__ ) . 'sync_matrix.lock' );
		$fp   = @fopen( $lock, 'c' );
		if ( ! $fp || ! flock( $fp, LOCK_EX | LOCK_NB ) ) {
			if ( $fp ) {
				@fclose( $fp );
			}
			wp_send_json_success(
				array(
					'ok'      => false,
					'error'   => 'یک ساخت جدول در حال اجراست',
					'running' => true,
				)
			);
		}
		if ( function_exists( 'matrixProgress' ) ) {
			matrixProgress(
				array(
					'running'    => true,
					'done'       => false,
					'error'      => '',
					'pct'        => 1,
					'phase'      => 'start',
					'started_at' => time(),
					'source'     => 'wp_admin',
					'log_add'    => array( '🚀 ساخت جدول از پنل افزونه وردپرس…' ),
				)
			);
		}
		/* پاسخ زود، ادامه در shutdown تا مرورگر timeout نکند */
		$payload = wp_json_encode(
			array(
				'success' => true,
				'data'    => array(
					'ok'      => true,
					'started' => true,
					'message' => 'ساخت روی سرور شروع شد (مسیر WC مستقیم در صورت امکان)',
					'running' => true,
				),
			)
		);
		if ( ! headers_sent() ) {
			header( 'Content-Type: application/json; charset=UTF-8' );
			header( 'Connection: close' );
			header( 'Content-Length: ' . strlen( $payload ) );
		}
		echo $payload;
		if ( function_exists( 'fastcgi_finish_request' ) ) {
			@fastcgi_finish_request();
		} else {
			@ob_end_flush();
			@flush();
		}
		register_shutdown_function(
			function () use ( $fp, $lock, $opts ) {
				try {
					if ( function_exists( 'matrixBuild' ) ) {
						matrixBuild( $opts );
					}
				} catch ( \Throwable $e ) {
					if ( function_exists( 'matrixProgress' ) ) {
						matrixProgress(
							array(
								'running' => false,
								'done'    => true,
								'error'   => $e->getMessage(),
								'pct'     => 100,
								'log_add' => array( '❌ ' . $e->getMessage() ),
							)
						);
					}
				}
				@flock( $fp, LOCK_UN );
				@fclose( $fp );
				@unlink( $lock );
			}
		);
		exit;
	}

	/**
	 * v13.3.33: وضعیت جاب جدول مقایسه.
	 */
	public static function ajax_sync_matrix_status() {
		if ( ! self::verify_woo_bridge_nonce() && ! check_ajax_referer( 'scraper_shop_admin_nonce', 'nonce', false ) ) {
			wp_send_json_error( array( 'message' => 'نشست امنیتی منقضی — Ctrl+F5' ), 403 );
		}
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_send_json_error( array( 'message' => 'دسترسی غیرمجاز' ), 403 );
		}
		if ( ! self::load_scraper_matrix_engine() ) {
			wp_send_json_error( array( 'message' => 'scraper4 در دسترس نیست' ) );
		}
		$prog = function_exists( 'matrixProgressRead' ) ? matrixProgressRead() : array();
		$fix  = function_exists( 'matrixFixProgressRead' ) ? matrixFixProgressRead() : array();
		$has  = defined( 'SYNC_MATRIX_RESULT_FILE' ) && is_file( SYNC_MATRIX_RESULT_FILE );
		$age  = $has ? ( time() - (int) @filemtime( SYNC_MATRIX_RESULT_FILE ) ) : -1;
		$rows = 0;
		if ( $has && function_exists( 'matrixResultLoad' ) ) {
			$d    = matrixResultLoad();
			$rows = (int) ( $d['row_count'] ?? 0 );
		}
		$direct = function_exists( 'wooDirectAvailable' ) && wooDirectAvailable();
		$any_run = ! empty( $prog['running'] ) || ! empty( $fix['running'] );
		$use_fix = ! empty( $fix['running'] ) || ( ! empty( $fix['done'] ) && empty( $prog['running'] ) );
		wp_send_json_success(
			array(
				'ok'             => true,
				'running'        => $any_run,
				'build_running'  => ! empty( $prog['running'] ),
				'fix_running'    => ! empty( $fix['running'] ),
				'done'           => ! empty( $prog['done'] ) || ! empty( $fix['done'] ),
				'progress'       => $use_fix ? $fix : $prog,
				'build_progress' => $prog,
				'fix_progress'   => $fix,
				'job'            => ! empty( $fix['running'] ) ? 'fix' : ( ! empty( $prog['running'] ) ? 'build' : 'idle' ),
				'has_result'     => $has,
				'result_age_sec' => $age,
				'result_rows'    => $rows,
				'woo_direct'     => (bool) $direct,
			)
		);
	}

	/**
	 * v13.3.33: خواندن صفحه‌بندی‌شدهٔ نتیجهٔ جدول مقایسه.
	 */
	public static function ajax_sync_matrix() {
		if ( ! self::verify_woo_bridge_nonce() && ! check_ajax_referer( 'scraper_shop_admin_nonce', 'nonce', false ) ) {
			wp_send_json_error( array( 'message' => 'نشست امنیتی منقضی — Ctrl+F5' ), 403 );
		}
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_send_json_error( array( 'message' => 'دسترسی غیرمجاز' ), 403 );
		}
		if ( ! self::load_scraper_matrix_engine() || ! function_exists( 'matrixQueryPage' ) ) {
			wp_send_json_error( array( 'message' => 'scraper4 / matrixQueryPage نیست' ) );
		}
		$opts = array(
			'page'          => max( 1, (int) ( $_REQUEST['page'] ?? 1 ) ),
			'per_page'      => max( 10, min( 200, (int) ( $_REQUEST['per_page'] ?? 50 ) ) ),
			'q'             => isset( $_REQUEST['q'] ) ? sanitize_text_field( wp_unslash( (string) $_REQUEST['q'] ) ) : '',
			'only_dup'      => ! empty( $_REQUEST['only_dup'] ),
			'only_mismatch' => ! empty( $_REQUEST['only_mismatch'] ),
			'only_missing'  => ! empty( $_REQUEST['only_missing'] ),
		);
		$out = matrixQueryPage( $opts );
		if ( ! is_array( $out ) ) {
			$out = array( 'ok' => false, 'error' => 'پاسخ نامعتبر' );
		}
		/* progress overlay */
		if ( function_exists( 'matrixProgressRead' ) ) {
			$out['progress'] = matrixProgressRead();
			$out['running']  = ! empty( $out['progress']['running'] );
		}
		$out['woo_direct'] = function_exists( 'wooDirectAvailable' ) && wooDirectAvailable();
		wp_send_json_success( $out );
	}


	/**
	 * v13.3.38 / v10.121: مغایرت کامل (قیمت+ارسال+حذف+گزارش) از جدول مقایسه.
	 */
	public static function ajax_sync_matrix_fix_start() {
		if ( ! self::verify_woo_bridge_nonce() && ! check_ajax_referer( 'scraper_shop_admin_nonce', 'nonce', false ) ) {
			wp_send_json_error( array( 'message' => 'نشست امنیتی منقضی — Ctrl+F5' ), 403 );
		}
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_send_json_error( array( 'message' => 'دسترسی غیرمجاز' ), 403 );
		}
		if ( ! self::load_scraper_matrix_engine() || ! function_exists( 'matrixFixRun' ) ) {
			wp_send_json_error( array( 'message' => 'موتور matrixFix در scraper4 نیست' ) );
		}
		@set_time_limit( 0 );
		@ignore_user_abort( true );
		$opts = array(
			'scope'    => isset( $_REQUEST['scope'] ) ? sanitize_key( wp_unslash( (string) $_REQUEST['scope'] ) ) : 'all',
			'delay_ms' => isset( $_REQUEST['delay_ms'] ) ? (int) $_REQUEST['delay_ms'] : 180,
			'source'   => 'wp_admin',
		);
		if ( ! in_array( $opts['scope'], array( 'all', 'woo', 'bsl' ), true ) ) {
			$opts['scope'] = 'all';
		}
		if ( ! defined( 'SYNC_MATRIX_RESULT_FILE' ) || ! is_file( SYNC_MATRIX_RESULT_FILE ) ) {
			wp_send_json_error( array( 'message' => 'اول جدول مقایسه را بسازید' ) );
		}
		$lock = defined( 'SYNC_MATRIX_FIX_LOCK_FILE' ) ? SYNC_MATRIX_FIX_LOCK_FILE : ( plugin_dir_path( __FILE__ ) . 'sync_matrix_fix.lock' );
		$fp   = @fopen( $lock, 'c' );
		if ( ! $fp || ! flock( $fp, LOCK_EX | LOCK_NB ) ) {
			if ( $fp ) {
				@fclose( $fp );
			}
			wp_send_json_success( array( 'ok' => false, 'error' => 'یک اصلاح در حال اجراست', 'running' => true ) );
		}
		if ( function_exists( 'matrixFixProgress' ) ) {
			matrixFixProgress(
				array(
					'running'    => true,
					'done'       => false,
					'error'      => '',
					'pct'        => 1,
					'phase'      => 'queued',
					'started_at' => time(),
					'source'     => 'wp_admin',
					'job'        => 'fix',
					'log'        => array(),
					'live'       => array(),
					'log_add'    => array( '🚀 اصلاح مغایرت از پنل افزونه…' ),
				)
			);
		}
		$payload = wp_json_encode(
			array(
				'success' => true,
				'data'    => array(
					'ok'      => true,
					'started' => true,
					'running' => true,
					'message' => 'اصلاح روی سرور شروع شد',
				),
			)
		);
		if ( ! headers_sent() ) {
			header( 'Content-Type: application/json; charset=UTF-8' );
			header( 'Connection: close' );
			header( 'Content-Length: ' . strlen( $payload ) );
		}
		echo $payload;
		if ( function_exists( 'fastcgi_finish_request' ) ) {
			@fastcgi_finish_request();
		} else {
			@ob_end_flush();
			@flush();
		}
		register_shutdown_function(
			function () use ( $fp, $lock, $opts ) {
				try {
					if ( function_exists( 'matrixFixRun' ) ) {
						matrixFixRun( $opts );
					}
				} catch ( \Throwable $e ) {
					if ( function_exists( 'matrixFixProgress' ) ) {
						matrixFixProgress(
							array(
								'running' => false,
								'done'    => true,
								'error'   => $e->getMessage(),
								'pct'     => 100,
								'log_add' => array( '❌ ' . $e->getMessage() ),
							)
						);
					}
				}
				@flock( $fp, LOCK_UN );
				@fclose( $fp );
				@unlink( $lock );
			}
		);
		exit;
	}

	/** وضعیت جاب اصلاح */
	public static function ajax_sync_matrix_fix_status() {
		if ( ! self::verify_woo_bridge_nonce() && ! check_ajax_referer( 'scraper_shop_admin_nonce', 'nonce', false ) ) {
			wp_send_json_error( array( 'message' => 'نشست امنیتی منقضی' ), 403 );
		}
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_send_json_error( array( 'message' => 'دسترسی غیرمجاز' ), 403 );
		}
		self::load_scraper_matrix_engine();
		$prog = function_exists( 'matrixFixProgressRead' ) ? matrixFixProgressRead() : array();
		wp_send_json_success(
			array(
				'ok'       => true,
				'running'  => ! empty( $prog['running'] ),
				'done'     => ! empty( $prog['done'] ),
				'progress' => $prog,
				'job'      => 'fix',
			)
		);
	}

	/** توقف اصلاح */
	public static function ajax_sync_matrix_fix_stop() {
		if ( ! self::verify_woo_bridge_nonce() && ! check_ajax_referer( 'scraper_shop_admin_nonce', 'nonce', false ) ) {
			wp_send_json_error( array( 'message' => 'نشست امنیتی منقضی' ), 403 );
		}
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_send_json_error( array( 'message' => 'دسترسی غیرمجاز' ), 403 );
		}
		self::load_scraper_matrix_engine();
		$stop = defined( 'SYNC_MATRIX_FIX_STOP_FILE' ) ? SYNC_MATRIX_FIX_STOP_FILE : ( plugin_dir_path( __FILE__ ) . 'sync_matrix_fix_stop.json' );
		@file_put_contents( $stop, wp_json_encode( array( 'at' => time() ) ), LOCK_EX );
		if ( function_exists( 'matrixFixProgress' ) ) {
			matrixFixProgress( array( 'log_add' => array( '⏹ درخواست توقف ثبت شد…' ) ) );
		}
		wp_send_json_success( array( 'ok' => true, 'stopping' => true ) );
	}


	public static function sync_ui_font_to_connections( $font_key ) {
		$font_key = sanitize_key( (string) $font_key );
		if ( $font_key === '' ) {
			return false;
		}
		$locations = array(
			dirname( __FILE__ ) . '/connections.json',
			plugin_dir_path( __FILE__ ) . 'connections.json',
			defined( 'WP_CONTENT_DIR' ) ? WP_CONTENT_DIR . '/uploads/connections.json' : '',
		);
		$written = false;
		foreach ( $locations as $loc ) {
			if ( empty( $loc ) ) {
				continue;
			}
			$data = array();
			if ( file_exists( $loc ) ) {
				$raw = @file_get_contents( $loc );
				$decoded = @json_decode( (string) $raw, true );
				if ( is_array( $decoded ) ) {
					$data = $decoded;
				}
			}
			$data['ui_font']  = $font_key;
			$data['app_font'] = $font_key;
			$data['ui_font_at'] = time();
			$json = wp_json_encode( $data, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT );
			if ( false === $json ) {
				continue;
			}
			$dir = dirname( $loc );
			if ( ! is_dir( $dir ) ) {
				@wp_mkdir_p( $dir );
			}
			if ( @file_put_contents( $loc, $json ) !== false ) {
				$written = true;
				break;
			}
		}
		return $written;
	}

	public static function get_scraper_connections() {
		$locations = array(
			dirname( __FILE__ ) . '/connections.json',
			plugin_dir_path( __FILE__ ) . 'connections.json',
			defined( 'WP_CONTENT_DIR' ) ? WP_CONTENT_DIR . '/uploads/connections.json' : '',
		);

		foreach ( $locations as $loc ) {
			if ( ! empty( $loc ) && file_exists( $loc ) ) {
				$json = @file_get_contents( $loc );
				if ( ! empty( $json ) ) {
					$data = @json_decode( $json, true );
					if ( is_array( $data ) ) {
						return $data;
					}
				}
			}
		}

		return array();
	}

	/**
	 * Determine active messengers based on scraper's connections.json and admin settings.
	 *
	 * @param array|null $settings
	 * @return array
	 */
	public static function get_active_messengers( $settings = null ) {
		if ( null === $settings ) {
			$settings = self::get_settings();
		}

		$cn = self::get_scraper_connections();
		$active = array();

		// 1. Bale (بله)
		$bale_token = ! empty( $settings['bale_token'] ) ? trim( $settings['bale_token'] ) : ( $cn['baleh']['token'] ?? $cn['bale']['token'] ?? '' );
		$bale_chat  = ! empty( $settings['bale_chat_id'] ) ? trim( $settings['bale_chat_id'] ) : ( $cn['baleh']['chat_id'] ?? $cn['bale']['chat_id'] ?? '' );
		if ( ! empty( $bale_token ) && ! empty( $bale_chat ) ) {
			$source = ! empty( $settings['bale_token'] ) ? 'admin_settings' : 'scraper_connections';
			$active['bale'] = array(
				'title'    => 'پیام‌رسان بله (Bale)',
				'token'    => $bale_token,
				'chat_id'  => $bale_chat,
				'source'   => $source,
				'api_base' => 'https://tapi.bale.ai/bot' . $bale_token . '/',
				'url'      => 'https://tapi.bale.ai/bot' . $bale_token . '/sendMessage',
			);
		}

		// 2. Telegram (تلگرام)
		$tele_token = ! empty( $settings['telegram_token'] ) ? trim( $settings['telegram_token'] ) : ( $cn['telegram']['token'] ?? '' );
		$tele_chat  = ! empty( $settings['telegram_chat_id'] ) ? trim( $settings['telegram_chat_id'] ) : ( $cn['telegram']['chat_id'] ?? '' );
		if ( ! empty( $tele_token ) && ! empty( $tele_chat ) ) {
			$source = ! empty( $settings['telegram_token'] ) ? 'admin_settings' : 'scraper_connections';
			$active['telegram'] = array(
				'title'    => 'تلگرام (Telegram)',
				'token'    => $tele_token,
				'chat_id'  => $tele_chat,
				'source'   => $source,
				'api_base' => 'https://api.telegram.org/bot' . $tele_token . '/',
				'url'      => 'https://api.telegram.org/bot' . $tele_token . '/sendMessage',
			);
		}

		// 3. Rubika (روبیکا)
		$rubi_token = ! empty( $settings['rubika_token'] ) ? trim( $settings['rubika_token'] ) : ( $cn['rubika']['token'] ?? '' );
		$rubi_chat  = ! empty( $settings['rubika_chat_id'] ) ? trim( $settings['rubika_chat_id'] ) : ( $cn['rubika']['chat_id'] ?? '' );
		if ( ! empty( $rubi_token ) && ! empty( $rubi_chat ) ) {
			$source = ! empty( $settings['rubika_token'] ) ? 'admin_settings' : 'scraper_connections';
			$active['rubika'] = array(
				'title'    => 'روبیکا (Rubika)',
				'token'    => $rubi_token,
				'chat_id'  => $rubi_chat,
				'source'   => $source,
				'api_base' => 'https://api.rubika.ir/v1/bot' . $rubi_token . '/',
				'url'      => 'https://api.rubika.ir/v1/bot' . $rubi_token . '/sendMessage',
			);
		}

		return $active;
	}

	/**
	 * Send formatted text message to all active messengers.
	 *
	 * @param string $message_text
	 * @param array|null $settings
	 * @return array
	 */
	public static function send_message_to_messengers( $message_text, $settings = null, $media = array() ) {
		$messengers = self::get_active_messengers( $settings );
		if ( empty( $messengers ) ) {
			return array(
				'ok'      => false,
				'sent'    => 0,
				'total'   => 0,
				'message' => 'هیچ پیام‌رسانی در تنظیمات افزونه یا بخش اعلان‌های اسکرپر (connections.json) فعال نشده است.',
				'details' => array(),
			);
		}

		$sent_count = 0;
		$details    = array();
		$want_preview = ! empty( $media ) || (bool) preg_match( '~https?://\S+~u', (string) $message_text );

		foreach ( $messengers as $key => $m ) {
			$body = array(
				'chat_id' => $m['chat_id'],
				'text'    => $message_text,
			);
			if ( 'telegram' === $key || 'bale' === $key ) {
				$body['disable_web_page_preview'] = ! $want_preview;
			}

			$args = array(
				'method'      => 'POST',
				'timeout'     => 8,
				'redirection' => 2,
				'httpversion' => '1.0',
				'blocking'    => false, // Non-blocking so customer chat is never delayed!
				'headers'     => array(
					'Content-Type' => 'application/json; charset=utf-8',
				),
				'body'        => wp_json_encode( $body ),
				'sslverify'   => true,
			);

			$response = wp_remote_post( $m['url'], $args );

			if ( is_wp_error( $response ) ) {
				$details[ $key ] = array(
					'title' => $m['title'],
					'ok'    => false,
					'error' => $response->get_error_message(),
				);
			} else {
				$code      = wp_remote_retrieve_response_code( $response );
				$resp_body = wp_remote_retrieve_body( $response );
				$json      = @json_decode( $resp_body, true );
				$is_success = ( $code >= 200 && $code < 300 ) && ( ! isset( $json['ok'] ) || true === $json['ok'] );

				if ( $is_success || 0 === $code ) {
					// blocking=false may yield empty code — count as queued/sent
					$sent_count++;
					$details[ $key ] = array(
						'title' => $m['title'],
						'ok'    => true,
						'code'  => $code,
					);
				} else {
					$err_msg = 'HTTP ' . $code;
					if ( is_array( $json ) && ! empty( $json['description'] ) ) {
						$err_msg .= ': ' . $json['description'];
					}
					$details[ $key ] = array(
						'title' => $m['title'],
						'ok'    => false,
						'error' => $err_msg,
					);
				}
			}

			// v13.3.32: فوروارد چندرسانه‌ای (عکس/ویدیو/گیف/فایل/لینک)
			if ( ! empty( $media ) && is_array( $media ) ) {
				foreach ( array_slice( $media, 0, 8 ) as $it ) {
					if ( ! is_array( $it ) ) {
						continue;
					}
					self::send_media_to_messenger( $key, $m, $it );
				}
			}
		}

		$is_ok = ( $sent_count > 0 );
		$summary = $is_ok
			? "پیام با موفقیت به {$sent_count} پیام‌رسان ارسال شد."
			: 'خطا در ارسال پیام به پیام‌رسان‌ها.';

		return array(
			'ok'      => $is_ok,
			'sent'    => $sent_count,
			'total'   => count( $messengers ),
			'message' => $summary,
			'details' => $details,
		);
	}

	/**
	 * v13.3.32: ارسال یک آیتم رسانه به یک پیام‌رسان.
	 * $item = [ kind => photo|video|animation|audio|document|link, url, caption, name ]
	 */
	public static function send_media_to_messenger( $key, $m, $item ) {
		$kind = strtolower( trim( (string) ( $item['kind'] ?? 'document' ) ) );
		$url  = trim( (string) ( $item['url'] ?? '' ) );
		$cap  = trim( (string) ( $item['caption'] ?? '' ) );
		$name = trim( (string) ( $item['name'] ?? '' ) );
		if ( $url === '' ) {
			return array( 'ok' => false, 'error' => 'empty url' );
		}
		$api_base = (string) ( $m['api_base'] ?? '' );
		$chat_id  = $m['chat_id'];

		if ( 'link' === $kind || 'rubika' === $key || $api_base === '' ) {
			$label = array(
				'photo'     => '🖼 تصویر',
				'video'     => '🎬 ویدیو',
				'animation' => '🎞 گیف',
				'audio'     => '🎧 صوت',
				'document'  => '📎 فایل',
				'link'      => '🔗 لینک',
			);
			$txt = ( $label[ $kind ] ?? '📎' ) . ( $name !== '' ? ' (' . $name . ')' : '' ) . "\n" . $url;
			if ( $cap !== '' ) {
				$txt = mb_substr( $cap, 0, 300 ) . "\n" . $txt;
			}
			$body = array(
				'chat_id'                  => $chat_id,
				'text'                     => $txt,
				'disable_web_page_preview' => false,
			);
			$post_url = ! empty( $m['url'] ) ? $m['url'] : ( $api_base . 'sendMessage' );
			wp_remote_post(
				$post_url,
				array(
					'method'    => 'POST',
					'timeout'   => 8,
					'blocking'  => false,
					'headers'   => array( 'Content-Type' => 'application/json; charset=utf-8' ),
					'body'      => wp_json_encode( $body ),
					'sslverify' => false,
				)
			);
			return array( 'ok' => true );
		}

		$method = 'sendDocument';
		$field  = 'document';
		if ( 'photo' === $kind ) {
			$method = 'sendPhoto';
			$field  = 'photo';
		} elseif ( 'video' === $kind ) {
			$method = 'sendVideo';
			$field  = 'video';
		} elseif ( 'animation' === $kind ) {
			$method = 'sendAnimation';
			$field  = 'animation';
		} elseif ( 'audio' === $kind ) {
			$method = 'sendAudio';
			$field  = 'audio';
		}
		$body = array(
			'chat_id' => $chat_id,
			$field    => $url,
		);
		if ( $cap !== '' ) {
			$body['caption'] = mb_substr( $cap, 0, 1000 );
		}
		wp_remote_post(
			$api_base . $method,
			array(
				'method'    => 'POST',
				'timeout'   => 12,
				'blocking'  => false,
				'headers'   => array( 'Content-Type' => 'application/json; charset=utf-8' ),
				'body'      => wp_json_encode( $body ),
				'sslverify' => false,
			)
		);
		return array( 'ok' => true );
	}

	/**
	 * v13.3.32: تشخیص نوع رسانه از URL یا MIME.
	 */
	public static function media_kind_from_meta( $url, $mime = '', $name = '' ) {
		$mime = strtolower( (string) $mime );
		$path = strtolower( (string) ( wp_parse_url( $url, PHP_URL_PATH ) ?: $name ) );
		if ( strpos( $mime, 'image/gif' ) === 0 || preg_match( '~\.gif(\?|$)~', $path ) ) {
			return 'animation';
		}
		if ( strpos( $mime, 'image/' ) === 0 || preg_match( '~\.(jpe?g|png|webp|bmp)(\?|$)~', $path ) ) {
			return 'photo';
		}
		if ( strpos( $mime, 'video/' ) === 0 || preg_match( '~\.(mp4|webm|mov|m4v|avi|mkv)(\?|$)~', $path ) ) {
			return 'video';
		}
		if ( strpos( $mime, 'audio/' ) === 0 || preg_match( '~\.(mp3|ogg|wav|m4a|aac)(\?|$)~', $path ) ) {
			return 'audio';
		}
		if ( preg_match( '~^https?://~i', (string) $url ) && ! preg_match( '~\.(jpe?g|png|gif|webp|mp4|webm|pdf|zip|rar)(\?|$)~i', $path ) ) {
			return 'link';
		}
		return 'document';
	}

	/**
	 * v13.3.32: ذخیره پیوست آپلود‌شدهٔ چت پشتیبانی و ساخت آیتم رسانه.
	 * @return array{ok:bool,item?:array,error?:string,path?:string,url?:string}
	 */
	public static function handle_support_chat_upload() {
		if ( empty( $_FILES['chat_file'] ) || ! is_array( $_FILES['chat_file'] ) ) {
			return array( 'ok' => false, 'error' => 'no_file' );
		}
		$f = $_FILES['chat_file'];
		if ( ! empty( $f['error'] ) && (int) $f['error'] !== UPLOAD_ERR_OK ) {
			return array( 'ok' => false, 'error' => 'upload_error_' . (int) $f['error'] );
		}
		$tmp  = (string) ( $f['tmp_name'] ?? '' );
		$name = sanitize_file_name( (string) ( $f['name'] ?? 'file.bin' ) );
		$size = (int) ( $f['size'] ?? 0 );
		$mime = (string) ( $f['type'] ?? '' );
		if ( $tmp === '' || ! is_uploaded_file( $tmp ) ) {
			return array( 'ok' => false, 'error' => 'invalid_tmp' );
		}
		if ( $size <= 0 || $size > 25 * 1024 * 1024 ) {
			return array( 'ok' => false, 'error' => 'size_limit' );
		}
		$allowed = array(
			'image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/bmp',
			'video/mp4', 'video/webm', 'video/quicktime',
			'audio/mpeg', 'audio/ogg', 'audio/wav', 'audio/mp4',
			'application/pdf', 'application/zip', 'application/x-zip-compressed',
			'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
			'application/octet-stream',
		);
		// sniff mime if empty
		if ( $mime === '' && function_exists( 'mime_content_type' ) ) {
			$mime = (string) @mime_content_type( $tmp );
		}
		$ext = strtolower( pathinfo( $name, PATHINFO_EXTENSION ) );
		$ok_ext = in_array( $ext, array( 'jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'mp4', 'webm', 'mov', 'mp3', 'ogg', 'wav', 'pdf', 'zip', 'doc', 'docx', 'rar', '7z', 'txt' ), true );
		if ( ! $ok_ext && $mime !== '' && ! in_array( $mime, $allowed, true ) ) {
			return array( 'ok' => false, 'error' => 'type_not_allowed' );
		}

		$upload = function_exists( 'wp_upload_dir' ) ? wp_upload_dir() : null;
		if ( ! is_array( $upload ) || empty( $upload['basedir'] ) ) {
			$dir = plugin_dir_path( __FILE__ ) . 'chat_uploads';
			$base_url = '';
		} else {
			$dir = trailingslashit( $upload['basedir'] ) . 'amphp-chat';
			$base_url = trailingslashit( $upload['baseurl'] ) . 'amphp-chat';
		}
		if ( ! is_dir( $dir ) ) {
			wp_mkdir_p( $dir );
		}
		$safe = time() . '_' . wp_generate_password( 8, false ) . ( $ext !== '' ? ( '.' . $ext ) : '' );
		$dest = trailingslashit( $dir ) . $safe;
		if ( ! @move_uploaded_file( $tmp, $dest ) ) {
			if ( ! @copy( $tmp, $dest ) ) {
				return array( 'ok' => false, 'error' => 'move_failed' );
			}
		}
		@chmod( $dest, 0644 );
		$file_url = '';
		if ( $base_url !== '' ) {
			$file_url = trailingslashit( $base_url ) . $safe;
		} elseif ( function_exists( 'plugins_url' ) ) {
			$file_url = plugins_url( 'chat_uploads/' . $safe, __FILE__ );
		}
		$kind = self::media_kind_from_meta( $file_url !== '' ? $file_url : $name, $mime, $name );
		$item = array(
			'kind'    => $kind,
			'url'     => $file_url,
			'caption' => '',
			'name'    => $name,
			'path'    => $dest,
			'mime'    => $mime,
			'size'    => $size,
		);
		return array( 'ok' => true, 'item' => $item, 'url' => $file_url, 'path' => $dest );
	}

	/**
	 * v13.3.32: استخراج لینک‌های داخل متن پیام مشتری به‌عنوان آیتم رسانه.
	 */
	public static function extract_links_as_media( $text ) {
		$items = array();
		if ( ! is_string( $text ) || $text === '' ) {
			return $items;
		}
		if ( preg_match_all( '~https?://[^\s<>"\']+~u', $text, $mm ) ) {
			foreach ( $mm[0] as $lnk ) {
				$lnk = rtrim( $lnk, '.,);]' );
				$kind = self::media_kind_from_meta( $lnk );
				$items[] = array(
					'kind'    => $kind,
					'url'     => $lnk,
					'caption' => '',
					'name'    => '',
				);
			}
		}
		return $items;
	}

	/**
	 * Alias for send_message_to_messengers (backward compatible name).
	 */
	public static function send_messenger_notification( $message_text, $settings = null ) {
		return self::send_message_to_messengers( $message_text, $settings );
	}

	public static function get_chat_threads() {
		$threads = get_option( 'scraper_chat_threads', false );
		if ( false === $threads || ! is_array( $threads ) ) {
			$file = plugin_dir_path( __FILE__ ) . 'chat_threads.json';
			if ( file_exists( $file ) ) {
				$threads = @json_decode( file_get_contents( $file ), true );
			}
		}
		return is_array( $threads ) ? $threads : array();
	}

	/**
	 * Save support chat threads (persisting the latest 150 conversations).
	 *
	 * @param array $threads
	 */
	public static function save_chat_threads( $threads ) {
		if ( ! is_array( $threads ) ) {
			$threads = array();
		}
		if ( count( $threads ) > 150 ) {
			$threads = array_slice( $threads, 0, 150, true );
		}
		update_option( 'scraper_chat_threads', $threads, false );
		$file = plugin_dir_path( __FILE__ ) . 'chat_threads.json';
		@file_put_contents( $file, wp_json_encode( $threads, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE ), LOCK_EX );
	}

	/**
	 * AJAX endpoint for customer support chat submission.
	 * Supports continuous messenger thread, AI automatic answers, and persistent conversation.
	 */
	/**
	 * Retrieve Master AI model configured in scraper4.php / ai_votes.json / connections.json / ai_providers.json.
	 *
	 * @return array
	 */
		/**
	 * Build condensed live catalog context for AI grounding.
	 *
	 * @param int $limit
	 * @return string
	 */
	/**
	 * Full shop intelligence context for AI (products, orders, settings, analytics).
	 *
	 * @param int $limit max products in catalog section
	 * @return string
	 */
	public static function build_catalog_context_for_ai( $limit = 40 ) {
		$settings = self::get_settings();
		$products = self::get_all_scraped_products();
		$parts    = array();

		$shop_title = (string) ( $settings['shop_title'] ?? get_bloginfo( 'name' ) );
		$phone      = (string) ( $settings['contact_phone'] ?? '' );
		$hours      = (string) ( $settings['support_hours'] ?? '' );
		$threshold  = number_format( (float) ( $settings['free_shipping_threshold'] ?? 400000 ) );
		$currency   = (string) ( $settings['currency_symbol'] ?? 'تومان' );

		$parts[] = "=== اطلاعات فروشگاه ===";
		$parts[] = "نام: {$shop_title}";
		if ( $phone ) { $parts[] = "تلفن پشتیبانی: {$phone}"; }
		if ( $hours ) { $parts[] = "ساعات پاسخگویی: {$hours}"; }
		$parts[] = "ارسال رایگان برای خرید بالای {$threshold} {$currency}";
		$parts[] = "ضمانت: ۷ روز بازگشت وجه و تضمین اصالت کالا";
		$parts[] = "قالب ویترین: " . ( $settings['store_template'] ?? 'digikala' );

		// Categories summary
		$cats = array();
		foreach ( (array) $products as $p ) {
			$c = (string) ( $p['category'] ?? 'عمومی' );
			$cats[ $c ] = ( $cats[ $c ] ?? 0 ) + 1;
		}
		if ( $cats ) {
			$cat_bits = array();
			foreach ( $cats as $cn => $cc ) {
				$cat_bits[] = "{$cn} ({$cc})";
			}
			$parts[] = "دسته‌بندی‌ها: " . implode( '، ', array_slice( $cat_bits, 0, 20 ) );
		}
		$parts[] = "تعداد کل کالاهای ویترین: " . count( $products );

		// Products
		$parts[] = "\n=== کاتالوگ محصولات (برای پاسخ دقیق به قیمت/موجودی) ===";
		if ( empty( $products ) ) {
			$parts[] = 'کاتالوگ خالی است یا در حال به‌روزرسانی.';
		} else {
			$count = 0;
			foreach ( $products as $p ) {
				$count++;
				if ( $count > $limit ) {
					$parts[] = '… و ' . ( count( $products ) - $limit ) . ' کالای دیگر.';
					break;
				}
				$title = (string) ( $p['title'] ?? '' );
				$price_txt = ! empty( $p['price_formatted'] ) ? $p['price_formatted'] : ( number_format( (float) ( $p['price'] ?? 0 ) ) . ' ' . $currency );
				$line = "• [{$count}] «{$title}» | قیمت: {$price_txt}";
				if ( ! empty( $p['category'] ) ) {
					$line .= ' | دسته: ' . $p['category'];
				}
				if ( ! empty( $p['has_discount'] ) && ! empty( $p['discount_pct'] ) ) {
					$line .= ' | تخفیف: ' . $p['discount_pct'] . '٪';
					if ( ! empty( $p['old_price_formatted'] ) ) {
						$line .= ' (قبل: ' . $p['old_price_formatted'] . ')';
					}
				}
				$stock = ! empty( $p['in_stock'] ) || ! isset( $p['in_stock'] ) ? 'موجود' : 'ناموجود';
				$line .= " | موجودی: {$stock}";
				if ( ! empty( $p['id'] ) ) {
					$line .= ' | شناسه: ' . $p['id'];
				}
				if ( ! empty( $p['description'] ) ) {
					$desc_snip = mb_substr( wp_strip_all_tags( (string) $p['description'] ), 0, 140 );
					$line .= " | مشخصات: {$desc_snip}";
				}
				$parts[] = $line;
			}
		}

		// WooCommerce / WordPress orders snapshot
		$parts[] = "\n=== سفارش‌ها و فروش (داده واقعی) ===";
		$order_lines = array();
		$orders_count = 0;
		$revenue = 0.0;
		if ( function_exists( 'wc_get_orders' ) ) {
			$orders = wc_get_orders( array(
				'limit'  => 15,
				'orderby'=> 'date',
				'order'  => 'DESC',
				'status' => array( 'completed', 'processing', 'on-hold', 'pending' ),
				'return' => 'objects',
			) );
			if ( is_array( $orders ) ) {
				foreach ( $orders as $order ) {
					if ( ! is_object( $order ) || ! method_exists( $order, 'get_id' ) ) {
						continue;
					}
					$orders_count++;
					$total = (float) $order->get_total();
					$status = method_exists( $order, 'get_status' ) ? $order->get_status() : '';
					if ( in_array( $status, array( 'completed', 'processing', 'on-hold' ), true ) ) {
						$revenue += $total;
					}
					$oid = $order->get_id();
					$date = method_exists( $order, 'get_date_created' ) && $order->get_date_created()
						? $order->get_date_created()->date( 'Y-m-d H:i' )
						: '';
					$buyer = method_exists( $order, 'get_formatted_billing_full_name' )
						? trim( (string) $order->get_formatted_billing_full_name() )
						: '';
					$items_txt = array();
					foreach ( $order->get_items() as $item ) {
						$items_txt[] = $item->get_name() . '×' . $item->get_quantity();
					}
					$order_lines[] = "• سفارش #{$oid} | وضعیت: {$status} | مبلغ: " . number_format( $total ) . " {$currency}"
						. ( $buyer ? " | مشتری: {$buyer}" : '' )
						. ( $date ? " | تاریخ: {$date}" : '' )
						. ( $items_txt ? ' | اقلام: ' . implode( '، ', array_slice( $items_txt, 0, 5 ) ) : '' );
				}
			}
		}
		if ( function_exists( 'wc_orders_count' ) ) {
			$parts[] = 'تعداد سفارش تکمیل/درحال‌پردازش: '
				. ( (int) wc_orders_count( 'completed' ) + (int) wc_orders_count( 'processing' ) );
		}
		$parts[] = 'نمونه آخرین سفارش‌ها: ' . ( $order_lines ? '' : 'سفارشی ثبت نشده.' );
		foreach ( array_slice( $order_lines, 0, 12 ) as $ol ) {
			$parts[] = $ol;
		}
		if ( $revenue > 0 ) {
			$parts[] = 'جمع تقریبی فروش (از نمونه اخیر): ' . number_format( $revenue ) . ' ' . $currency;
		}

		// Analytics funnel
		$parts[] = "\n=== آمار قیف فروشگاه ===";
		try {
			$an = self::get_display_analytics_data();
			$t  = $an['totals'] ?? array();
			$parts[] = 'بازدید سایت: ' . intval( $t['site_visit'] ?? 0 );
			$parts[] = 'مشاهده محصول: ' . intval( $t['product_view'] ?? 0 );
			$parts[] = 'افزودن به سبد: ' . intval( $t['add_to_cart'] ?? 0 );
			$parts[] = 'ورود به تسویه: ' . intval( $t['checkout_step'] ?? 0 );
			$parts[] = 'ثبت سفارش (رویداد): ' . intval( $t['order_placed'] ?? 0 );
			$top = $an['top_products'] ?? array();
			if ( is_array( $top ) && $top ) {
				$parts[] = 'محبوب‌ترین کالاها:';
				$i = 0;
				foreach ( $top as $tp ) {
					$i++;
					if ( $i > 8 ) break;
					$parts[] = '• ' . ( $tp['title'] ?? 'کالا' ) . ' | مشاهده: ' . intval( $tp['views'] ?? 0 ) . ' | سبد: ' . intval( $tp['carts'] ?? 0 );
				}
			}
		} catch ( \Throwable $e ) {
			$parts[] = 'آمار در دسترس نیست.';
		}

		// Open support threads snapshot (no private dump)
		$parts[] = "\n=== چت پشتیبانی ===";
		try {
			$threads = self::get_chat_threads();
			$pending = 0;
			foreach ( (array) $threads as $th ) {
				if ( ( $th['status'] ?? '' ) === 'pending' || ! empty( $th['unread_admin'] ) ) {
					$pending++;
				}
			}
			$parts[] = 'تعداد گفتگوهای ذخیره‌شده: ' . count( (array) $threads );
			$parts[] = 'گفتگوهای در انتظار پاسخ: ' . $pending;
		} catch ( \Throwable $e ) {
			$parts[] = 'چت در دسترس نیست.';
		}

		$parts[] = "\n=== دستورالعمل پاسخ ===";
		$parts[] = 'فقط بر اساس داده‌های بالا جواب بده. اگر چیزی نبود صادقانه بگو.';
		$parts[] = 'برای قیمت و موجودی از کاتالوگ استفاده کن. برای پیگیری سفارش شماره سفارش بخواه.';
		$parts[] = 'می‌توانی از Markdown سبک استفاده کنی: **پررنگ**، لیست با - ، و لینک.';

		return implode( "\n", $parts );
	}

	/**
	 * Load scraper4.php AI subsystem as an in-memory module without rendering HTML.
	 *
	 * @return bool
	 */
	public static function load_scraper_ai_engine() {
		static $loaded = null;
		if ( null !== $loaded ) {
			return $loaded;
		}

		$scraper_file = plugin_dir_path( __FILE__ ) . 'scraper4.php';
		if ( ! file_exists( $scraper_file ) ) {
			$loaded = false;
			return false;
		}

		$loaded = self::require_scraper_module( $scraper_file )
			&& ( function_exists( 'aiMasterKey' ) || function_exists( 'aiCandidates' ) || function_exists( 'aiProviderCall' ) );
		return $loaded;
	}

	/**
	 * Retrieve candidate AI models and votes statistics from scraper4 subsystem / JSON storage.
	 *
	 * @return array
	 */
	public static function get_scraper_ai_candidates() {
		// Do not force-load scraper4.php here — JSON fallback is enough for chat/AJAX.
		$plugin_dir = plugin_dir_path( __FILE__ );

		// 1. Check if scraper4 functions are actively loaded
		if ( function_exists( 'aiCandidates' ) && function_exists( 'aiMasterKey' ) && function_exists( 'aiVotesLoad' ) ) {
			$cands     = aiCandidates();
			$votes     = aiVotesLoad();
			$master    = aiMasterKey();
			$providers = function_exists( 'aiProvidersLoad' ) ? aiProvidersLoad() : array();

			$items = array();
			foreach ( $cands as $c ) {
				$m_id   = $c['model'];
				$m_name = $m_id;
				if ( isset( $providers[ $c['provider'] ]['models'] ) ) {
					foreach ( $providers[ $c['provider'] ]['models'] as $mm ) {
						if ( ( $mm['id'] ?? '' ) === $m_id ) {
							$m_name = $mm['name'] ?? $m_id;
							break;
						}
					}
				}
				$s = $votes['scores'][ $c['key'] ] ?? array( 'wins' => 0, 'losses' => 0, 'votes' => 0 );
				$score = function_exists( 'aiScoreOf' ) ? aiScoreOf( $s ) : ( ! empty( $s['votes'] ) ? round( ( $s['wins'] ?? 0 ) / $s['votes'], 3 ) : 0.0 );
				$items[] = array(
					'provider'     => $c['provider'],
					'model'        => $c['model'],
					'key'          => $c['key'],
					'providerName' => $c['providerName'] ?? ucfirst( $c['provider'] ),
					'modelName'    => $m_name,
					'wins'         => (int) ( $s['wins'] ?? 0 ),
					'losses'       => (int) ( $s['losses'] ?? 0 ),
					'votes'        => (int) ( $s['votes'] ?? 0 ),
					'score'        => $score,
					'is_master'    => ( $c['key'] === $master ),
				);
			}

			usort( $items, function( $a, $b ) {
				if ( $a['is_master'] !== $b['is_master'] ) {
					return $a['is_master'] ? -1 : 1;
				}
				return $b['score'] <=> $a['score'];
			} );

			return array(
				'candidates' => $items,
				'master'     => $master,
				'pin'        => $votes['pin'] ?? '',
				'history'    => array_slice( array_reverse( (array) ( $votes['history'] ?? array() ) ), 0, 50 ),
			);
		}

		// 2. Direct JSON file fallback (connections.json / ai_votes.json / ai_providers.json)
		$conn_file  = $plugin_dir . 'connections.json';
		$votes_file = $plugin_dir . 'ai_votes.json';
		$prov_file  = $plugin_dir . 'ai_providers.json';

		$conn_data  = file_exists( $conn_file ) ? ( @json_decode( file_get_contents( $conn_file ), true ) ?: array() ) : array();
		$votes_data = file_exists( $votes_file ) ? ( @json_decode( file_get_contents( $votes_file ), true ) ?: array() ) : array();
		$prov_data  = file_exists( $prov_file ) ? ( @json_decode( file_get_contents( $prov_file ), true ) ?: array() ) : array();

		$master_key = (string) ( $votes_data['pin'] ?? ( $votes_data['master'] ?? '' ) );
		$raw_cands  = (array) ( $conn_data['ai_candidates'] ?? array() );

		if ( empty( $raw_cands ) ) {
			if ( ! empty( $conn_data['ai_selected']['provider'] ) && ! empty( $conn_data['ai_selected']['model'] ) ) {
				$raw_cands[] = array(
					'provider' => $conn_data['ai_selected']['provider'],
					'model'    => $conn_data['ai_selected']['model'],
				);
			}
		}

		$items  = array();
		$seen   = array();
		$scores = $votes_data['scores'] ?? array();

		foreach ( $raw_cands as $c ) {
			if ( ! is_array( $c ) ) continue;
			$p = trim( (string) ( $c['provider'] ?? '' ) );
			$m = trim( (string) ( $c['model'] ?? '' ) );
			if ( empty( $p ) || empty( $m ) ) continue;
			$k = $p . '::' . $m;
			if ( isset( $seen[ $k ] ) ) continue;
			$seen[ $k ] = 1;

			$p_info = $prov_data[ $p ] ?? array();
			$p_name = $p_info['name'] ?? ucfirst( $p );
			$m_name = $m;
			if ( ! empty( $p_info['models'] ) && is_array( $p_info['models'] ) ) {
				foreach ( $p_info['models'] as $mm ) {
					if ( ( $mm['id'] ?? '' ) === $m ) {
						$m_name = $mm['name'] ?? $m;
						break;
					}
				}
			}

			$s       = $scores[ $k ] ?? array( 'wins' => 0, 'losses' => 0, 'votes' => 0 );
			$v_count = (int) ( $s['votes'] ?? 0 );
			$w_count = (int) ( $s['wins'] ?? 0 );
			$score   = $v_count > 0 ? round( $w_count / $v_count, 3 ) : 0.0;

			$items[] = array(
				'provider'     => $p,
				'model'        => $m,
				'key'          => $k,
				'providerName' => $p_name,
				'modelName'    => $m_name,
				'wins'         => $w_count,
				'losses'       => (int) ( $s['losses'] ?? 0 ),
				'votes'        => $v_count,
				'score'        => $score,
				'is_master'    => ( $k === $master_key ),
			);
		}

		if ( empty( $master_key ) && ! empty( $items ) ) {
			$master_key = $items[0]['key'];
			$items[0]['is_master'] = true;
		}

		usort( $items, function( $a, $b ) {
			if ( $a['is_master'] !== $b['is_master'] ) {
				return $a['is_master'] ? -1 : 1;
			}
			return $b['score'] <=> $a['score'];
		} );

		return array(
			'candidates' => $items,
			'master'     => $master_key,
			'pin'        => $votes_data['pin'] ?? '',
			'history'    => array_slice( array_reverse( (array) ( $votes_data['history'] ?? array() ) ), 0, 50 ),
		);
	}

	/**
	 * Resolve first usable API key from scraper provider config (apiKey / apiKeys[] / keys[]).
	 *
	 * @param array|null $prov_cfg
	 * @param string     $fallback
	 * @return string
	 */
	public static function resolve_provider_api_key( $prov_cfg, $fallback = '' ) {
		if ( ! is_array( $prov_cfg ) ) {
			return trim( (string) $fallback );
		}
		// Prefer scraper's live helpers (apiKeys rotation + legacy apiKey mirror).
		if ( function_exists( 'aiProviderKeys' ) ) {
			$slots = aiProviderKeys( $prov_cfg );
			foreach ( (array) $slots as $sl ) {
				if ( isset( $sl['enabled'] ) && false === $sl['enabled'] ) {
					continue;
				}
				$k = trim( (string) ( $sl['key'] ?? '' ) );
				if ( $k !== '' ) {
					return $k;
				}
			}
		}
		$candidates = array();
		$legacy = trim( (string) ( $prov_cfg['apiKey'] ?? '' ) );
		if ( $legacy !== '' ) {
			$candidates[] = $legacy;
		}
		foreach ( array( 'apiKeys', 'keys' ) as $field ) {
			if ( empty( $prov_cfg[ $field ] ) || ! is_array( $prov_cfg[ $field ] ) ) {
				continue;
			}
			foreach ( $prov_cfg[ $field ] as $row ) {
				if ( is_array( $row ) ) {
					if ( isset( $row['enabled'] ) && false === $row['enabled'] ) {
						continue;
					}
					$k = trim( (string) ( $row['key'] ?? $row['api_key'] ?? $row['token'] ?? '' ) );
				} else {
					$k = trim( (string) $row );
				}
				if ( $k !== '' ) {
					$candidates[] = $k;
				}
			}
		}
		if ( ! empty( $candidates ) ) {
			return $candidates[0];
		}
		return trim( (string) $fallback );
	}

	/**
	 * Retrieve Master AI model directly from scraper4 (connections.json / ai_votes.json / ai_providers.json).
	 *
	 * @param array|null $settings
	 * @return array
	 */
	public static function get_scraper_master_ai_model( $settings = null ) {
		if ( null === $settings ) {
			$settings = self::get_settings();
		}

		// Prefer JSON files first (fast). Only load scraper4 if helpers already exist.
		if ( ! function_exists( 'aiMasterKey' ) ) {
			// Soft-load only when explicitly needed later; candidates fall back to JSON.
		}

		$cands_info = self::get_scraper_ai_candidates();
		$master_key = $cands_info['master'];
		$pin_key    = $cands_info['pin'];

		$plugin_dir = plugin_dir_path( __FILE__ );
		$prov_data  = array();
		if ( function_exists( 'aiProvidersLoad' ) ) {
			try {
				$prov_data = aiProvidersLoad();
			} catch ( \Throwable $e ) {
				$prov_data = array();
			}
		}
		if ( empty( $prov_data ) || ! is_array( $prov_data ) ) {
			$prov_candidates = array(
				$plugin_dir . 'ai_providers.json',
				dirname( $plugin_dir ) . '/ai_providers.json',
				$plugin_dir . 'scraper/ai_providers.json',
				$plugin_dir . 'data/ai_providers.json',
			);
			// Also next to scraper4.php if agent is in a subfolder.
			$scraper = $plugin_dir . 'scraper4.php';
			if ( is_file( $scraper ) ) {
				$prov_candidates[] = dirname( $scraper ) . '/ai_providers.json';
			}
			foreach ( $prov_candidates as $prov_file ) {
				if ( is_readable( $prov_file ) ) {
					$decoded = @json_decode( (string) file_get_contents( $prov_file ), true );
					if ( is_array( $decoded ) && ! empty( $decoded ) ) {
						$prov_data = $decoded;
						break;
					}
				}
			}
		}
		if ( ! is_array( $prov_data ) ) {
			$prov_data = array();
		}

		$provider_id = '';
		$model_id    = '';
		if ( ! empty( $master_key ) && strpos( $master_key, '::' ) !== false ) {
			list( $provider_id, $model_id ) = explode( '::', $master_key, 2 );
		}

		$prov_cfg = null;
		if ( $provider_id !== '' && isset( $prov_data[ $provider_id ] ) && is_array( $prov_data[ $provider_id ] ) ) {
			$prov_cfg = $prov_data[ $provider_id ];
			if ( empty( $prov_cfg['id'] ) ) {
				$prov_cfg['id'] = $provider_id;
			}
		}

		$model_name = $model_id;
		if ( $prov_cfg && ! empty( $prov_cfg['models'] ) && is_array( $prov_cfg['models'] ) ) {
			foreach ( $prov_cfg['models'] as $m ) {
				if ( ( $m['id'] ?? '' ) === $model_id ) {
					$model_name = $m['name'] ?? $model_id;
					break;
				}
			}
		}

		// Match candidate stats
		$master_cand = null;
		foreach ( $cands_info['candidates'] as $c ) {
			if ( $c['key'] === $master_key ) {
				$master_cand = $c;
				break;
			}
		}

		$custom_key = trim( (string) ( $settings['ai_api_key'] ?? '' ) );
		$api_key    = self::resolve_provider_api_key( $prov_cfg, $custom_key );
		// Keep provider mirror in sync so aiProviderCall sees a key even when only apiKeys[] is filled.
		if ( is_array( $prov_cfg ) && $api_key !== '' && trim( (string) ( $prov_cfg['apiKey'] ?? '' ) ) === '' ) {
			$prov_cfg['apiKey'] = $api_key;
		}

		$endpoint = '';
		if ( is_array( $prov_cfg ) ) {
			$endpoint = trim( (string) ( $prov_cfg['endpoint'] ?? '' ) );
			if ( $endpoint === '' ) {
				$endpoint = trim( (string) ( $prov_cfg['url'] ?? '' ) );
			}
			// Build OpenAI-compatible chat URL the same way scraper does.
			if ( $endpoint !== '' && function_exists( 'aiProviderEndpoint' ) ) {
				$ep = aiProviderEndpoint( $prov_cfg, $model_id );
				if ( ! empty( $ep['url'] ) && ( $ep['kind'] ?? '' ) !== 'cloudflare' ) {
					$endpoint = (string) $ep['url'];
				}
			} elseif ( $endpoint !== '' && ! preg_match( '~/chat/completions/?$~i', $endpoint )
				&& ! preg_match( '~/ai/run~i', $endpoint ) ) {
				$path = (string) ( parse_url( $endpoint, PHP_URL_PATH ) ?: '' );
				if ( $path === '' || $path === '/' || preg_match( '~/v\d+(\.\d+)?/?$~i', $path ) ) {
					$endpoint = rtrim( $endpoint, '/' ) . '/chat/completions';
				}
			}
		}
		if ( $endpoint === '' ) {
			$endpoints_map = array(
				'openrouter' => 'https://openrouter.ai/api/v1/chat/completions',
				'groq'       => 'https://api.groq.com/openai/v1/chat/completions',
				'deepseek'   => 'https://api.deepseek.com/chat/completions',
				'openai'     => 'https://api.openai.com/v1/chat/completions',
				'gemini'     => 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
				'ollama'     => 'http://127.0.0.1:11434/v1/chat/completions',
			);
			$endpoint = $endpoints_map[ $provider_id ] ?? 'https://openrouter.ai/api/v1/chat/completions';
		}

		$has_live = ( $api_key !== '' )
			|| ( strpos( $endpoint, '127.0.0.1' ) !== false )
			|| ( strpos( $endpoint, 'localhost' ) !== false )
			|| ( is_array( $prov_cfg ) && function_exists( 'aiProviderKeys' ) && count( aiProviderKeys( $prov_cfg ) ) > 0 )
			|| ( is_array( $prov_cfg ) && ! empty( $prov_cfg ) );

		return array(
			'provider_id'   => $provider_id ?: 'openrouter',
			'model_id'      => $model_id ?: 'meta-llama/llama-3.3-70b-instruct:free',
			'key'           => $master_key ?: 'openrouter::meta-llama/llama-3.3-70b-instruct:free',
			'model_name'    => $model_name ?: 'Llama 3.3 70B (رایگان)',
			'provider_name' => ( is_array( $prov_cfg ) && ! empty( $prov_cfg['name'] ) ) ? (string) $prov_cfg['name'] : ( ( is_array( $master_cand ) && ! empty( $master_cand['providerName'] ) ) ? (string) $master_cand['providerName'] : ucfirst( $provider_id ?: 'openrouter' ) ),
			'api_key'       => $api_key,
			'endpoint'      => trim( (string) $endpoint ),
			'provider'      => $prov_cfg,
			'is_pinned'     => ( $pin_key === $master_key && $master_key !== '' ),
			'score'         => $master_cand['score'] ?? 0,
			'wins'          => $master_cand['wins'] ?? 0,
			'losses'        => $master_cand['losses'] ?? 0,
			'votes'         => $master_cand['votes'] ?? 0,
			'source'        => 'scraper4_master',
			'has_live'      => $has_live,
		);
	}


	
	/**
	 * Lightweight OpenAI-compatible chat completion via WordPress HTTP API.
	 * Used by storefront chat so we never depend on loading scraper4.php first.
	 *
	 * @param string $endpoint
	 * @param string $api_key
	 * @param string $model_id
	 * @param array  $payload
	 * @param string $site_name
	 * @return string
	 */
	public static function call_ai_api_http( $endpoint, $api_key, $model_id, $payload, $site_name = '' ) {
		if ( ! function_exists( 'wp_remote_post' ) ) {
			return '';
		}
		$endpoint = trim( (string) $endpoint );
		if ( $endpoint === '' ) {
			$endpoint = 'https://openrouter.ai/api/v1/chat/completions';
		}
		// If base URL without /chat/completions, append it (except Cloudflare native).
		if ( ! preg_match( '~/chat/completions/?$~i', $endpoint )
			&& ! preg_match( '~/ai/run~i', $endpoint )
			&& ! preg_match( '~:generateContent~i', $endpoint ) ) {
			$path = (string) ( parse_url( $endpoint, PHP_URL_PATH ) ?: '' );
			if ( $path === '' || $path === '/' || preg_match( '~/v\d+(\.\d+)?/?$~i', $path ) ) {
				$endpoint = rtrim( $endpoint, '/' ) . '/chat/completions';
			}
		}
		if ( empty( $payload['model'] ) && $model_id !== '' ) {
			$payload['model'] = $model_id;
		}
		$headers = array(
			'Content-Type' => 'application/json; charset=utf-8',
			'Accept'       => 'application/json',
		);
		$api_key = trim( (string) $api_key );
		if ( $api_key !== '' && strtolower( $api_key ) !== 'ollama' ) {
			$headers['Authorization'] = 'Bearer ' . $api_key;
		}
		if ( strpos( $endpoint, 'openrouter.ai' ) !== false ) {
			$headers['HTTP-Referer'] = function_exists( 'home_url' ) ? home_url() : '';
			$headers['X-Title']      = $site_name !== '' ? $site_name : 'Storefront Chat';
		}
		$response = wp_remote_post( $endpoint, array(
			'method'    => 'POST',
			'timeout'   => 28,
			'headers'   => $headers,
			'body'      => function_exists( 'wp_json_encode' ) ? wp_json_encode( $payload ) : json_encode( $payload ),
			'sslverify' => false,
		) );
		if ( is_wp_error( $response ) ) {
			error_log( 'AMPHP call_ai_api_http: ' . $response->get_error_message() );
			return '';
		}
		$code = (int) wp_remote_retrieve_response_code( $response );
		$body = wp_remote_retrieve_body( $response );
		$json = @json_decode( $body, true );
		if ( ! is_array( $json ) ) {
			error_log( 'AMPHP call_ai_api_http bad body HTTP ' . $code . ': ' . substr( (string) $body, 0, 200 ) );
			return '';
		}
		$text = '';
		if ( ! empty( $json['choices'][0]['message']['content'] ) ) {
			$text = trim( (string) $json['choices'][0]['message']['content'] );
		} elseif ( ! empty( $json['choices'][0]['text'] ) ) {
			$text = trim( (string) $json['choices'][0]['text'] );
		} elseif ( ! empty( $json['response'] ) ) {
			$text = trim( (string) $json['response'] );
		} elseif ( ! empty( $json['error']['message'] ) ) {
			error_log( 'AMPHP AI provider error: ' . $json['error']['message'] );
			return '';
		}
		if ( $text === '' ) {
			return '';
		}
		$text = preg_replace( '/<think>.*?<\/think>/si', '', $text );
		return trim( $text );
	}

/**
	 * Call Live AI Provider API via scraper4 engine (preferred) or WordPress HTTP fallback.
	 * Uses the same master model path as scraper4 tests: key rotation, DoH/proxy, aiExtractAnswer.
	 *
	 * @param array  $master_ai
	 * @param string $message
	 * @param string $customer_name
	 * @param array  $settings
	 * @return string
	 */
	public static function call_ai_api( $master_ai, $message, $customer_name, $settings ) {
		$endpoint = (string) ( $master_ai['endpoint'] ?? '' );
		$api_key  = (string) ( $master_ai['api_key'] ?? '' );
		$model_id = (string) ( $master_ai['model_id'] ?? '' );
		$prov_cfg = isset( $master_ai['provider'] ) && is_array( $master_ai['provider'] ) ? $master_ai['provider'] : null;

		if ( empty( $endpoint ) ) {
			$endpoint = 'https://openrouter.ai/api/v1/chat/completions';
		}

		$site_name = function_exists( 'get_bloginfo' ) ? ( get_bloginfo( 'name' ) ?: ( $settings['shop_title'] ?? 'فروشگاه اینترنتی' ) ) : ( $settings['shop_title'] ?? 'فروشگاه اینترنتی' );
		$catalog_ctx = '';
		try {
			$catalog_ctx = self::build_catalog_context_for_ai( 25 );
		} catch ( \Throwable $e ) {
			$catalog_ctx = '(کاتالوگ موقتاً در دسترس نیست)';
		}
		$threshold = number_format( (float) ( $settings['free_shipping_threshold'] ?? 400000 ) );
		$currency  = $settings['currency_symbol'] ?? 'تومان';

		$base_user_prompt = ! empty( $settings['ai_system_prompt'] )
			? $settings['ai_system_prompt']
			: "تو دستیار هوشمند و کارشناس فروش رسمی فروشگاه اینترنتی «{$site_name}» هستی.";
		$system_prompt = $base_user_prompt . "\n"
			. "نام مشتری: «{$customer_name}»\n"
			. "ارسال رایگان برای خریدهای بالای {$threshold} {$currency}.\n"
			. "ضمانت ۷ روز بازگشت و اصالت کالا.\n\n"
			. "داده ثبت‌شده فروشگاه (ممکن است قدیمی باشد):\n"
			. $catalog_ctx . "\n\n"
			. "قوانین پاسخ:\n"
			. "۱. فقط بر اساس داده بالا جواب بده؛ اگر نبود بگو در دسترس نیست.\n"
			. "۲. قیمت، موجودی و تنوع کاتالوگ زنده نیستند؛ هرگز آنها را تأییدشده یا موجود اعلام نکن و برای بررسی محصول، انتخاب آن در ویترین یا نام کامل را بخواه.\n"
			. "۳. برای پیگیری سفارش، شماره سفارش یا موبایل بخواه و از بخش سفارش‌ها استفاده کن.\n"
			. "۴. لحن گرم، حرفه‌ای و فارسی. خودت را ربات معرفی نکن.\n"
			. "۵. می‌توانی Markdown سبک بنویسی: **پررنگ**، لیست با - یا ۱. ، `کد`، و لینک [متن](url).\n"
			. "۶. پاسخ را خوانا و ساخت‌یافته نگه دار (نه یک پاراگراف شلوغ).";

		$payload = array(
			'model'       => $model_id,
			'messages'    => array(
				array( 'role' => 'system', 'content' => $system_prompt ),
				array( 'role' => 'user', 'content' => $message ),
			),
			'max_tokens'  => 700,
			'temperature' => 0.7,
		);

		// v13.3.9: FAST PATH first — wp_remote_post with resolved key (no 4MB scraper4 include).
		// Scraper engine is heavy and can timeout shared-host AJAX before JSON returns.
		$fast = self::call_ai_api_http( $endpoint, $api_key, $model_id, $payload, $site_name );
		if ( $fast !== '' ) {
			return $fast;
		}

		// Optional scraper4 engine — only if already loaded (never require 4MB scraper4 mid-AJAX).
		if ( function_exists( 'aiProviderCall' ) && is_array( $prov_cfg ) && ! empty( $prov_cfg ) ) {
			if ( empty( $prov_cfg['id'] ) && ! empty( $master_ai['provider_id'] ) ) {
				$prov_cfg['id'] = $master_ai['provider_id'];
			}
			if ( $api_key !== '' && trim( (string) ( $prov_cfg['apiKey'] ?? '' ) ) === '' ) {
				$prov_cfg['apiKey'] = $api_key;
			}
			if ( empty( $prov_cfg['url'] ) && ! empty( $prov_cfg['endpoint'] ) ) {
				$prov_cfg['url'] = $prov_cfg['endpoint'];
			}
			try {
				$r = aiProviderCall( $prov_cfg, $model_id, $payload );
				$text = '';
				if ( function_exists( 'aiExtractAnswer' ) ) {
					$text = trim( (string) aiExtractAnswer( $r['body'] ?? null ) );
				} elseif ( function_exists( 'aiExtractText' ) ) {
					$text = trim( (string) aiExtractText( $r['body'] ?? null ) );
				}
				if ( $text === '' && ! empty( $r['body'] ) && is_array( $r['body'] ) ) {
					$b = $r['body'];
					if ( ! empty( $b['choices'][0]['message']['content'] ) ) {
						$text = trim( (string) $b['choices'][0]['message']['content'] );
					} elseif ( ! empty( $b['choices'][0]['text'] ) ) {
						$text = trim( (string) $b['choices'][0]['text'] );
					} elseif ( ! empty( $b['response'] ) ) {
						$text = trim( (string) $b['response'] );
					}
				}
				if ( $text !== '' ) {
					$text = preg_replace( '/<think>.*?<\/think>/si', '', $text );
					return trim( $text );
				}
			} catch ( \Throwable $e ) {
				error_log( 'AMPHP call_ai_api scraper engine: ' . $e->getMessage() );
			}
		}

		// Final HTTP retry (same as fast path).
		return self::call_ai_api_http( $endpoint, $api_key, $model_id, $payload, $site_name );
	}


	/**
	 * Intelligent Dynamic E-Commerce NLP Engine (Analyzes Catalog, Prices, Features & Query).
	 * Eliminates hardcoded canned templates and provides customized, contextual assistance.
	 *
	 * @param string $message
	 * @param string $customer_name
	 * @param array  $settings
	 * @return string
	 */
	public static function generate_smart_local_reply( $message, $customer_name, $settings ) {
		$site_name = get_bloginfo( 'name' ) ?: ( $settings['shop_title'] ?? 'فروشگاه ما' );
		$threshold = (float) ( $settings['free_shipping_threshold'] ?? 400000 );
		$threshold_formatted = number_format( $threshold ) . ' تومان';
		$currency  = $settings['currency_symbol'] ?? 'تومان';

		$msg_raw   = trim( $message );
		$msg_lower = mb_strtolower( $msg_raw, 'UTF-8' );

		$name_clean = trim( $customer_name );
		if ( empty( $name_clean ) || 'کاربر مهمان' === $name_clean ) {
			$name_clean = '';
		}
		$name_greeting = ! empty( $name_clean ) ? "{$name_clean} عزیز" : 'گرامی';

		$has_greeting = (bool) preg_match( '/(سلام|درود|وقت بخیر|صبح بخیر|عصر بخیر|روز بخیر|سلام علیکم)/u', $msg_lower );
		$greeting_prefix = $has_greeting ? "سلام {$name_greeting}، به {$site_name} خوش آمدید! 🌸 " : '';

		$products = array();
		try {
			$products = self::get_all_scraped_products();
			if ( ! is_array( $products ) ) {
				$products = array();
			}
		} catch ( \Throwable $e ) {
			$products = array();
		}

		// Stopwords that shouldn't match product titles
		$stop_words = array(
			'سلام', 'درود', 'صبح', 'بخیر', 'عصر', 'وقت', 'این', 'رو', 'داری', 'دارید', 'هست', 'هستید',
			'قیمت', 'چنده', 'چقدره', 'میخوام', 'لطفا', 'ممنون', 'خرید', 'تومان', 'محصولات', 'کالاها',
			'چی', 'چه', 'چیزهایی', 'ضمانت', 'گارانتی', 'ارسال', 'پست', 'سفارش', 'پیگیری', 'کد', 'تخفیف',
			'آیا', 'کدام', 'کدوم', 'برای', 'میشه', 'دارن', 'داشته', 'باشه'
		);

		// Clean query tokens
		$clean_q = preg_replace( '/[^\p{L}\p{N}\s]/u', ' ', $msg_lower );
		$raw_tokens = preg_split( '/\s+/u', $clean_q, -1, PREG_SPLIT_NO_EMPTY );
		$q_tokens = array();
		foreach ( $raw_tokens as $t ) {
			if ( mb_strlen( $t ) > 1 && ! in_array( $t, $stop_words, true ) ) {
				$q_tokens[] = $t;
			}
		}

		// 1. Match against products in catalog
		$matches = array();
		if ( ! empty( $products ) && ! empty( $q_tokens ) ) {
			foreach ( $products as $p ) {
				$title_low = mb_strtolower( $p['title'] ?? '', 'UTF-8' );
				$cat_low   = mb_strtolower( $p['category'] ?? '', 'UTF-8' );
				$desc_low  = mb_strtolower( $p['description'] ?? '', 'UTF-8' );

				$score = 0;
				foreach ( $q_tokens as $token ) {
					if ( mb_strpos( $title_low, $token ) !== false ) {
						$score += 3;
					} elseif ( mb_strpos( $cat_low, $token ) !== false ) {
						$score += 2;
					} elseif ( mb_strpos( $desc_low, $token ) !== false ) {
						$score += 1;
					}
				}

				if ( $score > 0 ) {
					$matches[] = array( 'score' => $score, 'product' => $p );
				}
			}

			usort( $matches, function( $a, $b ) {
				return $b['score'] <=> $a['score'];
			} );
		}

		// If a matching product was found in catalog with solid score
		if ( ! empty( $matches ) && $matches[0]['score'] >= 2 ) {
			$top_p = $matches[0]['product'];
			$p_title = $top_p['title'];
			$p_price = ! empty( $top_p['price_formatted'] ) ? $top_p['price_formatted'] : ( number_format( (float) ( $top_p['price'] ?? 0 ) ) . ' تومان' );
			$has_disc = ! empty( $top_p['has_discount'] ) && ! empty( $top_p['discount_pct'] );
			$disc_pct = $top_p['discount_pct'] ?? 0;
			$desc     = $top_p['description'] ?? '';
			$desc_low = mb_strtolower( $desc, 'UTF-8' );

			$reply = $greeting_prefix . "درباره «{$p_title}»، اطلاعات ثبت‌شده در کاتالوگ، قیمت {$p_price} را نشان می‌دهد؛ قیمت و موجودی فعلی باید تأیید شود.";
			if ( $has_disc && $disc_pct > 0 ) {
				$reply .= " (این کالا دارای {$disc_pct}٪ تخفیف ویژه می‌باشد).";
			}

			// Specific feature inquiries
			if ( preg_match( '/(ضد آب|ضداب|waterproof|ip6)/u', $msg_lower ) ) {
				if ( mb_strpos( $desc_low, 'ضد آب' ) !== false || mb_strpos( $desc_low, 'ip6' ) !== false ) {
					$reply .= " 💧 این محصول دارای استاندارد مقاومت در برابر نفوذ آب است.";
				} else {
					$reply .= " ℹ️ توصیه می‌شود این محصول دور از تماس مستقیم با رطوبت و آب نگهداری شود.";
				}
			}

			if ( preg_match( '/(مکالمه|تماس|میکروفون|صدا)/u', $msg_lower ) ) {
				if ( mb_strpos( $desc_low, 'مکالمه' ) !== false || mb_strpos( $desc_low, 'میکروفون' ) !== false ) {
					$reply .= " 📞 این کالا قابلیت مکالمه باکیفیت و شفاف را پشتیبانی می‌کند.";
				}
			}

			if ( preg_match( '/(باتری|شارژ|شارژدهی|میلی‌آمپر)/u', $msg_lower ) ) {
				$reply .= " 🔋 این کالا از باتری بادوام با کارایی و بازدهی بالا بهره می‌برد.";
			}

			$p_num_price = (float) ( $top_p['price'] ?? 0 );
			if ( $p_num_price >= $threshold ) {
				$reply .= " همچنین به دلیل مبلغ سفارش، ارسال این کالا کاملاً رایگان خواهد بود! 🚚";
			}

			$reply .= " برای خرید آنلاین، کافی است در کارت محصول دکمه «خرید آنلاین» را لمس فرمایید.";
			return $reply;
		}

		// 2. Shipping & Delivery
		if ( preg_match( '/(ارسال|پست|تیپاکس|هزینه ارسال|چند روزه|کی میرسه|زمان تحویل|تحویل سفارش)/u', $msg_lower ) ) {
			return $greeting_prefix . "کلیه سفارش‌ها با بسته‌بندی ایمن و ضربه‌گیر از طریق پست پیشتاز و تیپاکس ظرف ۲ الی ۳ روز کاری تحویل می‌گردند. برای خریدهای بالای {$threshold_formatted} هزینه ارسال کاملاً رایگان است. 🚚";
		}

		// 3. Order Tracking
		if ( preg_match( '/(پیگیری|کد رهگیری|سفارشم|کجاست|فاکتور|شماره سفارش)/u', $msg_lower ) ) {
			return $greeting_prefix . "برای پیگیری لحظه‌ای وضعیت سفارش، می‌توانید از منوی بالای صفحه دکمه «پیگیری سفارش» را لمس فرمایید یا شماره سفارش خود را اینجا ارسال کنید تا وضعیت مرسوله را فوراً استعلام بگیریم. 📦";
		}

		// 4. Discounts & Pricing General
		if ( preg_match( '/(تخفیف|کد تخفیف|قیمت مناسب|ارزان|حراج|پیشنهاد ویژه)/u', $msg_lower ) ) {
			$disc_items = array();
			foreach ( $products as $p ) {
				if ( ! empty( $p['has_discount'] ) ) $disc_items[] = $p;
			}
			if ( ! empty( $disc_items ) ) {
				usort( $disc_items, function( $a, $b ) {
					return ( $b['discount_pct'] ?? 0 ) <=> ( $a['discount_pct'] ?? 0 );
				} );
				$top_disc = $disc_items[0];
				$pct = $top_disc['discount_pct'] ?? 0;
				return $greeting_prefix . "تمامی قیمت‌های سایت با تخفیف‌های ویژه فروشگاه اعمال شده‌اند! بیشترین تخفیف هم‌اکنون مربوط به «{$top_disc['title']}» با {$pct}٪ تخفیف است. حتماً بخش پیشنهادهای شگفت‌انگیز را بررسی نمایید! ✨";
			}
			return $greeting_prefix . "تمامی قیمت‌های درج شده در سایت رقابتی بوده و تخفیف‌های نقدی مستقیماً روی سبد خرید اعمال می‌شوند.";
		}

				// 5. Guarantee & Returns
		if ( preg_match( '/(گارانتی|ضمانت|مرجوع|بازگشت|خراب|اصل|اورجینال|مهلت تست)/u', $msg_lower ) ) {
			return $greeting_prefix . "تمامی کالاهای فروشگاه دارای ۷ روز مهلت تست و ضمانت بازگشت وجه، تضمین اصالت فیزیکی و پشتیبانی کامل هستند تا خریدی با آرامش خاطر را تجربه کنید. 🛡️";
		}

		// 6. Payment methods
		if ( preg_match( '/(پرداخت|درگاه|کارت به کارت|انتقال|چطور پرداخت|امن|بانک|شاپرک)/u', $msg_lower ) ) {
			return $greeting_prefix . "پرداخت سفارش‌ها به صورت کاملاً امن و آنی از طریق کلیه کارت‌های عضو شتاب در درگاه رسمی شاپرک انجام می‌شود. 💳";
		}

		// 7. Catalog & Categories Overview
		if ( preg_match( '/(چه محصولاتی|چه کالاهایی|لیست محصولات|چی دارید|چه چیزهایی|موجودی فروشگاه|دسته‌بندی|دسته بندی|لیست کالاها|همه محصولات)/u', $msg_lower ) ) {
			$cats = array();
			foreach ( $products as $p ) {
				$c = $p['category'] ?? 'عمومی';
				$cats[ $c ] = true;
			}
			$cats_keys = array_keys( $cats );
			$cats_str  = implode( '، ', array_slice( $cats_keys, 0, 4 ) );
			$total_cnt = count( $products );
			return $greeting_prefix . "ما تنوعی از کالاهای باکیفیت در دسته‌بندی‌های {$cats_str} را عرضه می‌کنیم. هم‌اکنون {$total_cnt} محصول منتخب در انبار موجود است که می‌توانید با دکمه دسته‌بندی‌ها در منوی بالا آن‌ها را مشاهده نمایید. 🛍️";
		}

// 8. Greeting only
		if ( $has_greeting && empty( $q_tokens ) ) {
			$feat_item = ! empty( $products[0]['title'] ) ? " هم‌اکنون محصول «{$products[0]['title']}» با تخفیف ویژه در انبار موجود است." : '';
			return $greeting_prefix . "در خدمت شما هستیم.{$feat_item} هرگونه سوالی درباره مشخصات کالاها، استعلام قیمت یا ثبت سفارش دارید بفرمایید تا فوراً راهنمایی‌تان کنیم! 🌸";
		}

		// 9. Dynamic Contextual Fallback incorporating customer query
		$preview_msg = mb_substr( $msg_raw, 0, 45 ) . ( mb_strlen( $msg_raw ) > 45 ? '...' : '' );
		return $greeting_prefix . "درباره پیام شما («{$preview_msg}»)، اطلاعات شما به همکاران پشتیبانی فروشگاه نیز ارسال شد تا در صورت نیاز با شما تماس بگیرند. برای بررسی سریع کالاها نیز می‌توانید از منوی بالای صفحه یا جستجوی سریع استفاده نمایید. 🙏";
	}

	/**
	 * Generate AI Support Reply (Connecting to Master Model or Dynamic NLP Engine).
	 *
	 * @param string $message
	 * @param string $customer_name
	 * @param array|null $settings
	 * @return string
	 */
	public static function generate_ai_support_reply( $message, $customer_name = '', $settings = null ) {
		if ( null === $settings ) {
			$settings = self::get_settings();
		}

		$coordination = $settings['ai_coordination_mode'] ?? 'ai_first';
		if ( 'human_only' === $coordination ) {
			return '';
		}

		// 1. Resolve master AI configuration (loads scraper4 engine + apiKeys)
		$master_ai = self::get_scraper_master_ai_model( $settings );

		// 2. Always try live master model when scraper provider config / key / local endpoint is present
		$try_live = ! empty( $master_ai['has_live'] )
			|| ! empty( $master_ai['api_key'] )
			|| ( is_array( $master_ai['provider'] ?? null ) && ! empty( $master_ai['provider'] ) )
			|| strpos( (string) ( $master_ai['endpoint'] ?? '' ), '127.0.0.1' ) !== false
			|| strpos( (string) ( $master_ai['endpoint'] ?? '' ), 'localhost' ) !== false;

		if ( $try_live ) {
			$reply = self::call_ai_api( $master_ai, $message, $customer_name, $settings );
			if ( ! empty( $reply ) ) {
				return $reply;
			}
		}

		// 3. Only if live AI failed: local catalog NLP (not preferred for storefront)
		if ( 'ai_only' === $coordination ) {
			return 'متأسفانه ارتباط با پشتیبان هوشمند برقرار نشد. لطفاً چند لحظه بعد دوباره پیام بفرستید.';
		}
		return self::generate_smart_local_reply( $message, $customer_name, $settings );
	}


	/**
	 * AJAX endpoint for live testing AI chat in Admin Tab 4.
	 */
	public static function ajax_test_ai_chat() {
		// Never let notices/fatals turn into jQuery "connection error".
		while ( function_exists( 'ob_get_level' ) && ob_get_level() > 0 ) {
			@ob_end_clean();
		}
		@ob_start();
		@ini_set( 'display_errors', '0' );
		if ( function_exists( 'set_time_limit' ) ) {
			@set_time_limit( 120 );
		}

		if ( ! empty( $_POST['nonce'] ) ) {
			check_ajax_referer( 'scraper_shop_admin_nonce', 'nonce', false );
		}
		if ( ! current_user_can( 'manage_options' ) ) {
			while ( ob_get_level() > 0 ) { @ob_end_clean(); }
			wp_send_json_error( 'دسترسی غیرمجاز.' );
		}

		$message = sanitize_text_field( wp_unslash( $_POST['message'] ?? '' ) );
		if ( $message === '' ) {
			while ( ob_get_level() > 0 ) { @ob_end_clean(); }
			wp_send_json_error( 'متن پیام خالی است.' );
		}

		$settings   = self::get_settings();
		$t0         = microtime( true );
		$reply      = '';
		$master_ai  = array();
		$model_label = 'مدل هوشمند مستر اسکرپر';
		$err        = '';

		try {
			$master_ai = self::get_scraper_master_ai_model( $settings );
			$model_label = ! empty( $master_ai['model_name'] ) ? $master_ai['model_name'] : $model_label;
			$reply = self::generate_ai_support_reply( $message, 'کاربر آزمایشی', $settings );
		} catch ( \Throwable $e ) {
			$err = $e->getMessage();
			error_log( 'AMPHP ajax_test_ai_chat: ' . $err );
			try {
				$reply = self::generate_smart_local_reply( $message, 'کاربر آزمایشی', $settings );
				$model_label = 'پاسخ محلی (fallback)';
			} catch ( \Throwable $e2 ) {
				$reply = 'خطا در تولید پاسخ: ' . $e2->getMessage();
			}
		}

		if ( ! is_string( $reply ) || trim( $reply ) === '' ) {
			$reply = 'پاسخی از مدل مستر دریافت نشد. کلید API ارائه‌دهندهٔ مستر را در اسکرپر (ai_providers.json) یا فیلد کلید AI افزونه بررسی کنید.'
				. ( $err !== '' ? ( ' جزئیات: ' . $err ) : '' );
		}

		$time_ms = (int) round( ( microtime( true ) - $t0 ) * 1000 );
		while ( function_exists( 'ob_get_level' ) && ob_get_level() > 0 ) {
			@ob_end_clean();
		}
		wp_send_json_success( array(
			'reply'     => $reply,
			'model'     => $model_label,
			'provider'  => is_array( $master_ai ) ? ( $master_ai['provider_name'] ?? 'اسکرپر' ) : 'اسکرپر',
			'key'       => is_array( $master_ai ) ? ( $master_ai['key'] ?? '' ) : '',
			'score'     => is_array( $master_ai ) ? ( $master_ai['score'] ?? 0 ) : 0,
			'is_pinned' => is_array( $master_ai ) ? ( ! empty( $master_ai['is_pinned'] ) ) : false,
			'source'    => is_array( $master_ai ) ? ( $master_ai['source'] ?? 'scraper4_master' ) : 'local',
			'took_ms'   => $time_ms,
			'api_ready' => is_array( $master_ai ) && ! empty( $master_ai['api_key'] ),
			'endpoint'  => is_array( $master_ai ) ? (string) ( $master_ai['endpoint'] ?? '' ) : '',
			'error'     => $err,
		) );
	}

	/**
	 * AJAX endpoint for comparing all candidate AI models side-by-side with catalog grounding.
	 */
	public static function ajax_compare_ai_candidates() {
		check_ajax_referer( 'scraper_shop_admin_nonce', 'nonce' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_send_json_error( 'دسترسی غیرمجاز.' );
		}

		$message = sanitize_text_field( $_POST['message'] ?? '' );
		if ( empty( $message ) ) {
			wp_send_json_error( 'متن پیام خالی است.' );
		}

		$settings   = self::get_settings();
		$cands_info = self::get_scraper_ai_candidates();
		$candidates = $cands_info['candidates'] ?? array();

		if ( empty( $candidates ) ) {
			wp_send_json_error( 'هیچ مدل کاندیدی در سیستم هوش مصنوعی اسکرپر۴ یافت نشد.' );
		}

		$plugin_dir = plugin_dir_path( __FILE__ );
		$prov_file  = $plugin_dir . 'ai_providers.json';
		$prov_data  = file_exists( $prov_file ) ? ( @json_decode( file_get_contents( $prov_file ), true ) ?: array() ) : array();

		$results = array();
		foreach ( $candidates as $c ) {
			$t0   = microtime( true );
			$p_id = $c['provider'];
			$m_id = $c['model'];
			$p_cfg = $prov_data[ $p_id ] ?? array();

			if ( is_array( $p_cfg ) && empty( $p_cfg['id'] ) ) {
				$p_cfg['id'] = $p_id;
			}
			$cand_master = array(
				'provider_id' => $p_id,
				'model_id'    => $m_id,
				'model_name'  => $c['modelName'],
				'api_key'     => self::resolve_provider_api_key( $p_cfg, (string) ( $settings['ai_api_key'] ?? '' ) ),
				'endpoint'    => $p_cfg['endpoint'] ?? ( $p_cfg['url'] ?? '' ),
				'provider'    => $p_cfg,
				'has_live'    => true,
			);

			$reply = '';
			if ( ! empty( $cand_master['api_key'] ) || ! empty( $p_cfg ) || strpos( (string) $cand_master['endpoint'], '127.0.0.1' ) !== false ) {
				$reply = self::call_ai_api( $cand_master, $message, 'کاربر آزمایشی', $settings );
			}
			if ( empty( $reply ) ) {
				$reply = self::generate_smart_local_reply( $message, 'کاربر آزمایشی', $settings );
			}

			$time_ms = (int) round( ( microtime( true ) - $t0 ) * 1000 );
			$results[] = array(
				'key'          => $c['key'],
				'provider'     => $c['provider'],
				'model'        => $c['model'],
				'providerName' => $c['providerName'],
				'modelName'    => $c['modelName'],
				'score'        => $c['score'],
				'wins'         => $c['wins'],
				'losses'       => $c['losses'],
				'votes'        => $c['votes'],
				'is_master'    => $c['is_master'],
				'latency'      => $time_ms,
				'text'         => $reply,
			);
		}

		wp_send_json_success( array(
			'master'     => $cands_info['master'],
			'pin'        => $cands_info['pin'],
			'candidates' => $results,
		) );
	}

	/**
	 * AJAX endpoint for recording a vote for an AI candidate model (Scraper4 AI voting system).
	 */
	public static function ajax_vote_ai_candidate() {
		check_ajax_referer( 'scraper_shop_admin_nonce', 'nonce' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_send_json_error( 'دسترسی غیرمجاز.' );
		}

		$winner     = sanitize_text_field( $_POST['winner'] ?? '' );
		$task       = sanitize_text_field( $_POST['task'] ?? 'autoreply' );
		$input_text = sanitize_text_field( $_POST['input'] ?? '' );
		$raw_cands  = (array) ( $_POST['candidates'] ?? array() );
		$cands      = array_map( 'sanitize_text_field', $raw_cands );

		if ( empty( $winner ) || empty( $cands ) ) {
			wp_send_json_error( 'اطلاعات رای‌دهی نامعتبر است.' );
		}

		self::load_scraper_ai_engine();
		if ( function_exists( 'aiVoteRecord' ) ) {
			$v = aiVoteRecord( $task, $input_text, $winner, $cands );
			wp_send_json_success( array(
				'master'  => $v['master'] ?? '',
				'pin'     => $v['pin'] ?? '',
				'scores'  => $v['scores'] ?? array(),
				'message' => 'رای شما با موفقیت ثبت شد و رتبه‌بندی مدل مستر در اسکرپر به‌روز گردید.',
			) );
		}

		$plugin_dir = plugin_dir_path( __FILE__ );
		$votes_file = $plugin_dir . 'ai_votes.json';
		$v = file_exists( $votes_file ) ? ( @json_decode( file_get_contents( $votes_file ), true ) ?: array() ) : array();

		if ( ! isset( $v['scores'] ) || ! is_array( $v['scores'] ) ) {
			$v['scores'] = array();
		}
		if ( ! in_array( $winner, $cands, true ) ) {
			$cands[] = $winner;
		}

		foreach ( $cands as $k ) {
			if ( empty( $k ) ) continue;
			if ( ! isset( $v['scores'][ $k ] ) || ! is_array( $v['scores'][ $k ] ) ) {
				$v['scores'][ $k ] = array( 'wins' => 0, 'losses' => 0, 'votes' => 0, 'last_at' => 0 );
			}
			$v['scores'][ $k ]['votes']   = (int) ( $v['scores'][ $k ]['votes'] ?? 0 ) + 1;
			$v['scores'][ $k ]['last_at'] = time();
			if ( $k === $winner ) {
				$v['scores'][ $k ]['wins'] = (int) ( $v['scores'][ $k ]['wins'] ?? 0 ) + 1;
			} else {
				$v['scores'][ $k ]['losses'] = (int) ( $v['scores'][ $k ]['losses'] ?? 0 ) + 1;
			}
			$votes_count = $v['scores'][ $k ]['votes'];
			$v['scores'][ $k ]['score'] = $votes_count > 0 ? round( (int) ( $v['scores'][ $k ]['wins'] ?? 0 ) / $votes_count, 3 ) : 0.0;
		}

		$v['history'][] = array(
			'at'         => time(),
			'task'       => $task,
			'input'      => mb_substr( $input_text, 0, 150 ),
			'winner'     => $winner,
			'candidates' => $cands,
		);
		if ( count( $v['history'] ) > 200 ) {
			$v['history'] = array_slice( $v['history'], -200 );
		}

		if ( empty( $v['pin'] ) ) {
			$best   = '';
			$best_s = -1.0;
			foreach ( $v['scores'] as $sk => $sd ) {
				if ( ( $sd['score'] ?? 0 ) > $best_s ) {
					$best_s = $sd['score'];
					$best   = $sk;
				}
			}
			if ( ! empty( $best ) ) {
				$v['master'] = $best;
			}
		}

		$v['updated_at'] = time();
		@file_put_contents( $votes_file, wp_json_encode( $v, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE ), LOCK_EX );

		wp_send_json_success( array(
			'master'  => $v['master'] ?? $winner,
			'pin'     => $v['pin'] ?? '',
			'scores'  => $v['scores'] ?? array(),
			'message' => 'رای شما با موفقیت ثبت شد و مدل مستر در اسکرپر به‌روز گردید.',
		) );
	}

	/**
	 * AJAX endpoint for pinning a candidate model as Master.
	 */
	public static function ajax_pin_master_model() {
		check_ajax_referer( 'scraper_shop_admin_nonce', 'nonce' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_send_json_error( 'دسترسی غیرمجاز.' );
		}

		$key = sanitize_text_field( $_POST['key'] ?? '' );
		if ( empty( $key ) ) {
			wp_send_json_error( 'کلید مدل نامعتبر است.' );
		}

		$plugin_dir = plugin_dir_path( __FILE__ );
		$votes_file = $plugin_dir . 'ai_votes.json';
		$v = file_exists( $votes_file ) ? ( @json_decode( file_get_contents( $votes_file ), true ) ?: array() ) : array();

		$v['pin']        = $key;
		$v['master']     = $key;
		$v['updated_at'] = time();
		@file_put_contents( $votes_file, wp_json_encode( $v, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE ), LOCK_EX );

		if ( strpos( $key, '::' ) !== false ) {
			list( $p, $m ) = explode( '::', $key, 2 );
			$conn_file = $plugin_dir . 'connections.json';
			$c = file_exists( $conn_file ) ? ( @json_decode( file_get_contents( $conn_file ), true ) ?: array() ) : array();
			$c['ai_selected'] = array( 'provider' => $p, 'model' => $m );
			@file_put_contents( $conn_file, wp_json_encode( $c, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE ), LOCK_EX );
		}

		wp_send_json_success( array(
			'key'     => $key,
			'message' => 'مدل انتخابی با موفقیت به عنوان مدل مستر اسکرپر سنجاق (Pin) شد.',
		) );
	}

	/**
	 * AJAX endpoint for uploading / importing Scraper AI config files.
	 */
	public static function ajax_upload_ai_config() {
		check_ajax_referer( 'scraper_shop_admin_nonce', 'nonce' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_send_json_error( 'دسترسی غیرمجاز.' );
		}

		$json_str = '';
		if ( ! empty( $_FILES['config_file']['tmp_name'] ) ) {
			$json_str = file_get_contents( $_FILES['config_file']['tmp_name'] );
		} elseif ( ! empty( $_POST['config_json'] ) ) {
			$json_str = wp_unslash( $_POST['config_json'] );
		}

		if ( empty( $json_str ) ) {
			wp_send_json_error( 'هیچ فایل یا متن تنظیمی ارسال نشد.' );
		}

		$data = @json_decode( $json_str, true );
		if ( ! is_array( $data ) ) {
			wp_send_json_error( 'محتوای ارسال شده حاوی ساختار معتبر JSON نیست.' );
		}

		$plugin_dir = plugin_dir_path( __FILE__ );
		$saved_files = array();

		// 1. Combined bundle
		if ( isset( $data['connections'] ) && is_array( $data['connections'] ) ) {
			@file_put_contents( $plugin_dir . 'connections.json', wp_json_encode( $data['connections'], JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE ), LOCK_EX );
			$saved_files[] = 'connections.json (اتصالات و کاندیدها)';
		}
		if ( isset( $data['ai_providers'] ) && is_array( $data['ai_providers'] ) ) {
			@file_put_contents( $plugin_dir . 'ai_providers.json', wp_json_encode( $data['ai_providers'], JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE ), LOCK_EX );
			$saved_files[] = 'ai_providers.json (ارائه‌دهنده‌ها و کلیدها)';
		}
		if ( isset( $data['ai_votes'] ) && is_array( $data['ai_votes'] ) ) {
			@file_put_contents( $plugin_dir . 'ai_votes.json', wp_json_encode( $data['ai_votes'], JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE ), LOCK_EX );
			$saved_files[] = 'ai_votes.json (مدل مستر و امتیازات)';
		}

		// 2. Individual file upload
		if ( empty( $saved_files ) ) {
			if ( isset( $data['ai_candidates'] ) || isset( $data['ai_selected'] ) ) {
				$existing_conn = file_exists( $plugin_dir . 'connections.json' ) ? ( @json_decode( file_get_contents( $plugin_dir . 'connections.json' ), true ) ?: array() ) : array();
				$merged = array_merge( $existing_conn, $data );
				@file_put_contents( $plugin_dir . 'connections.json', wp_json_encode( $merged, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE ), LOCK_EX );
				$saved_files[] = 'connections.json (کاندیدها و مدل انتخابی)';
			} elseif ( isset( $data['master'] ) || isset( $data['pin'] ) || isset( $data['scores'] ) ) {
				@file_put_contents( $plugin_dir . 'ai_votes.json', wp_json_encode( $data, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE ), LOCK_EX );
				$saved_files[] = 'ai_votes.json (مدل مستر و آرا)';
			} elseif ( isset( $data['openrouter'] ) || isset( $data['groq'] ) || isset( $data['deepseek'] ) || isset( $data['openai'] ) || isset( $data['ollama'] ) ) {
				@file_put_contents( $plugin_dir . 'ai_providers.json', wp_json_encode( $data, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE ), LOCK_EX );
				$saved_files[] = 'ai_providers.json (لیست ارائه‌دهندگان)';
			} else {
				@file_put_contents( $plugin_dir . 'connections.json', wp_json_encode( $data, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE ), LOCK_EX );
				$saved_files[] = 'connections.json';
			}
		}

		self::load_scraper_ai_engine();
		$cands_info = self::get_scraper_ai_candidates();
		$master_ai  = self::get_scraper_master_ai_model();

		wp_send_json_success( array(
			'message'     => 'فایل تنظیمات با موفقیت در اسکرپر بارگذاری شد: ' . implode( ' و ', $saved_files ),
			'master'      => $master_ai,
			'candidates'  => $cands_info['candidates'] ?? array(),
		) );
	}

	/**
	 * AJAX endpoint for exporting all Scraper AI config files as a merged JSON package.
	 */
	public static function ajax_export_ai_config() {
		check_ajax_referer( 'scraper_shop_admin_nonce', 'nonce' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( 'دسترسی غیرمجاز.' );
		}

		$plugin_dir = plugin_dir_path( __FILE__ );
		$export = array(
			'exported_at'  => date( 'Y-m-d H:i:s' ),
			'connections'  => file_exists( $plugin_dir . 'connections.json' ) ? ( @json_decode( file_get_contents( $plugin_dir . 'connections.json' ), true ) ?: array() ) : array(),
			'ai_providers' => file_exists( $plugin_dir . 'ai_providers.json' ) ? ( @json_decode( file_get_contents( $plugin_dir . 'ai_providers.json' ), true ) ?: array() ) : array(),
			'ai_votes'     => file_exists( $plugin_dir . 'ai_votes.json' ) ? ( @json_decode( file_get_contents( $plugin_dir . 'ai_votes.json' ), true ) ?: array() ) : array(),
		);

		header( 'Content-Type: application/json; charset=UTF-8' );
		header( 'Content-Disposition: attachment; filename="scraper_ai_config_' . date( 'Y_m_d_His' ) . '.json"' );
		echo wp_json_encode( $export, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE );
		exit;
	}

	/**
	 * Filter custom recurrence intervals for WordPress WP-Cron.
	 *
	 * @param array $schedules
	 * @return array
	 */
	public static function filter_cron_schedules( $schedules ) {
		if ( ! isset( $schedules['every_minute'] ) ) {
			$schedules['every_minute'] = array(
				'interval' => 60,
				'display'  => '⚡ هر ۱ دقیقه یک‌بار (فوق‌سریع - مخصوص پاسخ آنی و اعلان‌های مشتری)',
			);
		}
		if ( ! isset( $schedules['every_5_mins'] ) ) {
			$schedules['every_5_mins'] = array(
				'interval' => 5 * MINUTE_IN_SECONDS,
				'display'  => 'هر ۵ دقیقه یک‌بار (سریع)',
			);
		}
		if ( ! isset( $schedules['every_15_mins'] ) ) {
			$schedules['every_15_mins'] = array(
				'interval' => 15 * MINUTE_IN_SECONDS,
				'display'  => 'هر ۱۵ دقیقه یک‌بار (بسیار پرسرعت)',
			);
		}
		if ( ! isset( $schedules['every_30_mins'] ) ) {
			$schedules['every_30_mins'] = array(
				'interval' => 30 * MINUTE_IN_SECONDS,
				'display'  => 'هر ۳۰ دقیقه یک‌بار (توصیه شده)',
			);
		}
		if ( ! isset( $schedules['every_2_hours'] ) ) {
			$schedules['every_2_hours'] = array(
				'interval' => 2 * HOUR_IN_SECONDS,
				'display'  => 'هر ۲ ساعت یک‌بار',
			);
		}
		if ( ! isset( $schedules['every_6_hours'] ) ) {
			$schedules['every_6_hours'] = array(
				'interval' => 6 * HOUR_IN_SECONDS,
				'display'  => 'هر ۶ ساعت یک‌بار',
			);
		}
		return $schedules;
	}

	/**
	 * Synchronize WP-Cron schedule with plugin settings.
	 *
	 * @param array|null $settings
	 */
	public static function sync_wp_cron_schedule( $settings = null ) {
		if ( null === $settings ) {
			$settings = self::get_settings();
		}

		$hook      = 'scraper_auto_shop_cron_sync';
		$enabled   = ! empty( $settings['enable_wp_cron_sync'] );
		$interval  = ! empty( $settings['wp_cron_interval'] ) ? $settings['wp_cron_interval'] : 'every_30_mins';
		$timestamp = wp_next_scheduled( $hook );

		if ( ! $enabled ) {
			if ( $timestamp ) {
				wp_clear_scheduled_hook( $hook );
			}
			return;
		}

		if ( $timestamp ) {
			$event = wp_get_scheduled_event( $hook );
			if ( $event && ( $event->schedule ?? '' ) !== $interval ) {
				wp_clear_scheduled_hook( $hook );
				wp_schedule_event( time() + 60, $interval, $hook );
			}
		} else {
			wp_schedule_event( time() + 60, $interval, $hook );
		}
	}

	/**
	 * Execute scraper4.php cron job from WordPress internal WP-Cron system.
	 *
	 * @return array
	 */
	public static function execute_scraper_cron_job() {
		@set_time_limit( 300 );

		// Concurrency protection: prevent overlapping executions if a previous scrape is still running
		if ( get_transient( 'scraper_cron_is_executing' ) ) {
			self::process_pending_chat_alerts();
			return array(
				'time'      => time(),
				'date_fa'   => date_i18n( 'Y/m/d H:i:s' ),
				'status'    => 'skipped',
				'http_code' => 200,
				'took_sec'  => 0.05,
				'message'   => 'کران قبلی هنوز فعال است؛ برای جلوگیری از بار اضافی اسکرپ رد شد، اما صف اعلان پیام‌ها بررسی و ارسال گردید.',
			);
		}
		set_transient( 'scraper_cron_is_executing', 1, 120 ); // Lock for 2 minutes

		$t0 = microtime( true );
		$scraper_cron_url = plugins_url( 'scraper4.php?cron_run=1', __FILE__ );

		$response = wp_remote_get( $scraper_cron_url, array(
			'timeout'   => 45,
			'blocking'  => true,
			'sslverify' => false,
		) );

		$success     = false;
		$status_code = 0;
		$message     = '';

		if ( ! is_wp_error( $response ) ) {
			$status_code = (int) wp_remote_retrieve_response_code( $response );
			$body        = wp_remote_retrieve_body( $response );
			$data        = @json_decode( $body, true );

			if ( $status_code === 200 ) {
				$success = true;
				$message = ! empty( $data['note'] ) ? $data['note'] : 'کران‌جاب اسکرپر۴ با موفقیت اجرا گردید.';
			} else {
				$message = 'پاسخ HTTP غیرمنتظره با کد وضعیت ' . $status_code;
			}
		} else {
			$message = 'خطای اتصال به اسکرپر: ' . $response->get_error_message();
		}

		$plugin_dir     = plugin_dir_path( __FILE__ );
		$cron_last_file = $plugin_dir . 'cron_last_run.json';
		$cron_last_data = array();
		if ( file_exists( $cron_last_file ) ) {
			$cron_last_data = @json_decode( file_get_contents( $cron_last_file ), true ) ?: array();
		}

		$took_sec = round( microtime( true ) - $t0, 2 );

		$record = array(
			'time'        => time(),
			'date_fa'     => date_i18n( 'Y/m/d H:i:s' ),
			'status'      => $success ? 'success' : 'error',
			'http_code'   => $status_code,
			'took_sec'    => $took_sec,
			'message'     => $message,
			'cron_result' => $cron_last_data,
		);

		update_option( 'scraper_wpcron_last_run', $record );
		delete_transient( 'scraper_cron_is_executing' );
		self::process_pending_chat_alerts();
		return $record;
	}

	/**
	 * Process any pending un-notified chat messages or retries.
	 */
	public static function process_pending_chat_alerts() {
		$threads_file = plugin_dir_path( __FILE__ ) . 'chat_threads.json';
		if ( ! file_exists( $threads_file ) ) {
			return;
		}
		$threads = @json_decode( file_get_contents( $threads_file ), true );
		if ( ! is_array( $threads ) ) {
			return;
		}

		$changed = false;
		$settings = self::get_settings();

		foreach ( $threads as $sid => &$thr ) {
			if ( ! empty( $thr['unread_by_admin'] ) && empty( $thr['last_notified_time'] ) ) {
				$msg_count = count( $thr['messages'] ?? array() );
				$last_msg  = $thr['messages'][ $msg_count - 1 ]['message'] ?? '';
				if ( ! empty( $last_msg ) ) {
					$alert_text = "🚨 یادآوری پیام معلق مشتری (کران‌جاب ۱ دقیقه‌ای):\n"
						. "👤 مشتری: " . ( $thr['name'] ?? 'ناشناس' ) . "\n"
						. "📞 تماس: " . ( $thr['phone'] ?? '—' ) . "\n"
						. "💬 متن پیام: «{$last_msg}»\n"
						. "⏰ زمان ارسال: " . ( $thr['last_time'] ?? '' ) . "\n"
						. "🔗 پاسخ سریع در پیشخوان وردپرس";
					self::send_message_to_messengers( $alert_text, $settings );
					$thr['last_notified_time'] = time();
					$changed = true;
				}
			}
		}
		unset( $thr );

		if ( $changed ) {
			@file_put_contents( $threads_file, json_encode( $threads, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT ) );
		}
	}

	/**
	 * AJAX endpoint to run scraper cron immediately on admin button click.
	 */
	public static function ajax_run_wpcron_now() {
		check_ajax_referer( 'scraper_shop_admin_nonce', 'nonce' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_send_json_error( 'دسترسی غیرمجاز.' );
		}

		$res = self::execute_scraper_cron_job();

		$next_ts = wp_next_scheduled( 'scraper_auto_shop_cron_sync' );
		$next_human = $next_ts ? human_time_diff( time(), $next_ts ) : 'تنظیم نشده';

		wp_send_json_success( array(
			'message'    => $res['message'],
			'status'     => $res['status'],
			'took_sec'   => $res['took_sec'],
			'last_run'   => $res['date_fa'],
			'next_human' => $next_human,
		) );
	}

	/**
	 * Retrieve WP-Cron status and schedule details for admin display.
	 *
	 * @param array|null $settings
	 * @return array
	 */
	public static function get_wpcron_status_info( $settings = null ) {
		if ( null === $settings ) {
			$settings = self::get_settings();
		}

		$hook       = 'scraper_auto_shop_cron_sync';
		$is_enabled = ! empty( $settings['enable_wp_cron_sync'] );
		$interval   = ! empty( $settings['wp_cron_interval'] ) ? $settings['wp_cron_interval'] : 'every_30_mins';
		$next_ts    = wp_next_scheduled( $hook );

		$interval_labels = array(
			'every_minute'  => '⚡ هر ۱ دقیقه یک‌بار (فوق‌سریع - پاسخ آنی به پیام مشتریان)',
			'every_5_mins'  => 'هر ۵ دقیقه یک‌بار (سریع)',
			'every_15_mins' => 'هر ۱۵ دقیقه یک‌بار (بسیار پرسرعت)',
			'every_30_mins' => 'هر ۳۰ دقیقه یک‌بار (توصیه شده)',
			'hourly'        => 'هر ۱ ساعت یک‌بار',
			'every_2_hours' => 'هر ۲ ساعت یک‌بار',
			'every_6_hours' => 'هر ۶ ساعت یک‌بار',
			'twicedaily'    => 'هر ۱۲ ساعت یک‌بار',
			'daily'         => 'روزانه (یک‌بار در ۲۴ ساعت)',
		);

		$last_run = get_option( 'scraper_wpcron_last_run', array() );

		return array(
			'is_active'       => ( $is_enabled && ! empty( $next_ts ) ),
			'is_enabled'      => $is_enabled,
			'interval'        => $interval,
			'interval_label'  => $interval_labels[ $interval ] ?? $interval,
			'next_timestamp'  => $next_ts,
			'next_human'      => $next_ts ? ( 'در ' . human_time_diff( time(), $next_ts ) . ' دیگر' ) : 'تعریف نشده',
			'last_run'        => $last_run,
			'interval_labels' => $interval_labels,
		);
	}

	/**
	 * Whether admin nag/ad suppression is enabled.
	 *
	 * @return bool
	 */
	public static function is_admin_noise_suppression_enabled() {
		$opts = self::get_settings();
		return ! empty( $opts['hide_admin_nags'] );
	}

	/**
	 * Hook admin noise suppression (other plugins' ads, upsells, nags).
	 */
	public static function setup_admin_noise_suppression() {
		if ( ! is_admin() || ! self::is_admin_noise_suppression_enabled() ) {
			return;
		}

		// Strip third-party admin_notices early, keep WP core + our plugin.
		add_action( 'admin_head', array( __CLASS__, 'strip_foreign_admin_notices' ), 0 );
		add_action( 'admin_print_styles', array( __CLASS__, 'print_admin_noise_suppression_css' ), 100 );
		add_action( 'admin_enqueue_scripts', array( __CLASS__, 'dequeue_common_plugin_promo_assets' ), 999 );

		// Known promotional / upsell hooks used by popular plugins.
		$known_nags = array(
			array( 'admin_notices', 'woothemes_deactivation_notice' ),
			array( 'admin_notices', 'woothemes_tracker_admin_notice' ),
			array( 'admin_notices', 'woocommerce_admin_notices' ),
			array( 'admin_notices', 'wc_admin_add_notice' ),
			array( 'admin_notices', 'elementor_fail_php_version' ),
			array( 'admin_notices', 'elementor_fail_wp_version' ),
			array( 'admin_notices', 'WC_Admin_Notices::output_notices' ),
			array( 'all_admin_notices', 'WC_Admin_Notices::output_notices' ),
			array( 'admin_footer', 'woocommerce_helper_connect_notice' ),
			array( 'admin_notices', 'yoast_display_premium_notice' ),
			array( 'admin_notices', 'wpseo_admin_notices' ),
			array( 'admin_notices', 'rank_math_admin_notice' ),
			array( 'admin_notices', 'aioseo_admin_notices' ),
			array( 'admin_notices', 'monsterinsights_admin_notices' ),
			array( 'admin_notices', 'exactmetrics_admin_notices' ),
			array( 'admin_notices', 'updraftplus_notice' ),
			array( 'admin_notices', 'duplicator_notice' ),
			array( 'admin_notices', 'wpforms_admin_notice' ),
			array( 'admin_notices', 'nf_admin_notice' ),
			array( 'admin_notices', 'give_admin_notices' ),
			array( 'admin_notices', 'edd_admin_notices' ),
			array( 'admin_notices', 'wordfence_admin_notices' ),
			array( 'admin_notices', 'itsec_admin_notices' ),
			array( 'admin_notices', 'sg_cachepress_admin_notice' ),
			array( 'admin_notices', 'litespeed_admin_notice' ),
			array( 'admin_notices', 'w3tc_admin_notices' ),
			array( 'admin_notices', 'rocket_admin_notice' ),
			array( 'admin_notices', 'autoptimize_admin_notice' ),
			array( 'admin_notices', 'revslider_admin_notice' ),
			array( 'admin_notices', 'js_composer_admin_notice' ),
			array( 'admin_notices', 'vc_admin_notice' ),
			array( 'admin_notices', 'mailchimp_admin_notice' ),
			array( 'admin_notices', 'mc4wp_admin_notice' ),
			array( 'admin_notices', 'contact_form_7_admin_notice' ),
			array( 'admin_notices', 'akismet_admin_notice' ),
			array( 'admin_notices', 'hello_dolly_admin_notice' ),
			array( 'admin_footer_text', '__return_empty_string' ),
		);

		foreach ( $known_nags as $pair ) {
			if ( empty( $pair[0] ) || empty( $pair[1] ) || ! is_string( $pair[1] ) ) {
				continue;
			}
			// Class::method string form is not a valid callable for remove_action; skip those.
			if ( false !== strpos( $pair[1], '::' ) ) {
				continue;
			}
			// Try common priorities without wiping the entire hook.
			foreach ( array( 1, 5, 10, 15, 20, 99, 100, 999 ) as $prio ) {
				remove_action( $pair[0], $pair[1], $prio );
				remove_filter( $pair[0], $pair[1], $prio );
			}
		}

		// Hide WooCommerce marketplace / inbox ads when possible.
		add_filter( 'woocommerce_allow_marketplace_suggestions', '__return_false', 999 );
		add_filter( 'woocommerce_helper_suppress_admin_notices', '__return_true', 999 );
		add_filter( 'woocommerce_show_admin_notice', '__return_false', 999 );
		add_filter( 'woocommerce_admin_features', array( __CLASS__, 'filter_wc_admin_features_disable_ads' ), 999 );
		add_filter( 'elementor/admin-top-bar/is-active', '__return_false', 999 );
		add_filter( 'wpseo_enable_notification_post_crawl_cleanup', '__return_false', 999 );
		add_filter( 'rank_math/admin/admin_notices', '__return_empty_array', 999 );
		add_filter( 'pre_option_wpseo_feature_toggles', array( __CLASS__, 'filter_yoast_promo_off' ), 999 );
		add_filter( 'site_transient_update_plugins', array( __CLASS__, 'filter_strip_plugin_update_ads' ), 999 );
	}

	/**
	 * Disable WooCommerce Admin marketing/inbox features.
	 *
	 * @param array $features
	 * @return array
	 */
	public static function filter_wc_admin_features_disable_ads( $features ) {
		if ( ! is_array( $features ) ) {
			return $features;
		}
		$block = array( 'marketing', 'onboarding', 'onboarding-tasks', 'remote-inbox-notifications', 'remote-free-extensions', 'store-alerts' );
		return array_values( array_diff( $features, $block ) );
	}

	/**
	 * Soft-disable Yoast promo flags if option is an array.
	 *
	 * @param mixed $val
	 * @return mixed
	 */
	public static function filter_yoast_promo_off( $val ) {
		return $val;
	}

	/**
	 * Leave update list intact; placeholder for future ad-payload stripping.
	 *
	 * @param mixed $value
	 * @return mixed
	 */
	public static function filter_strip_plugin_update_ads( $value ) {
		return $value;
	}

	/**
	 * Remove third-party callbacks from admin_notices hooks; keep core + this plugin.
	 */
	public static function strip_foreign_admin_notices() {
		if ( ! self::is_admin_noise_suppression_enabled() ) {
			return;
		}

		$hooks = array( 'admin_notices', 'all_admin_notices', 'network_admin_notices', 'user_admin_notices' );
		$keep_substrings = array(
			'Scraper_Auto_Shop',
			'scraper_',
			'update_nag',
			'maintenance_nag',
			'wp_try_auto_update',
			'wp_print_admin_notice_templates',
			'core_update',
			'export_privacy',
			'personal_data',
			'site_admin_notice',
		);

		foreach ( $hooks as $hook ) {
			global $wp_filter;
			if ( empty( $wp_filter[ $hook ] ) || ! is_object( $wp_filter[ $hook ] ) ) {
				continue;
			}

			$callbacks = $wp_filter[ $hook ]->callbacks ?? array();
			foreach ( $callbacks as $priority => $group ) {
				if ( ! is_array( $group ) ) {
					continue;
				}
				foreach ( $group as $id => $item ) {
					$cb = $item['function'] ?? null;
					$label = '';
					if ( is_string( $cb ) ) {
						$label = $cb;
					} elseif ( is_array( $cb ) ) {
						if ( is_object( $cb[0] ) ) {
							$label = get_class( $cb[0] ) . '::' . (string) ( $cb[1] ?? '' );
						} else {
							$label = (string) ( $cb[0] ?? '' ) . '::' . (string) ( $cb[1] ?? '' );
						}
					} elseif ( $cb instanceof Closure ) {
						// Drop anonymous closures from other plugins (often nags).
						$ref = new \ReflectionFunction( $cb );
						$file = (string) $ref->getFileName();
						if ( $file && false === strpos( $file, 'wp-admin' ) && false === strpos( $file, 'wp-includes' ) && false === strpos( $file, 'agent.php' ) && false === strpos( $file, 'scraper' ) ) {
							remove_action( $hook, $cb, $priority );
						}
						continue;
					}

					$keep = false;
					foreach ( $keep_substrings as $needle ) {
						if ( $label && false !== stripos( $label, $needle ) ) {
							$keep = true;
							break;
						}
					}

					// Keep plain core function names that live in wp-admin.
					if ( ! $keep && is_string( $cb ) && function_exists( $cb ) ) {
						try {
							$ref = new \ReflectionFunction( $cb );
							$file = (string) $ref->getFileName();
							if ( $file && ( false !== strpos( $file, 'wp-admin' ) || false !== strpos( $file, 'wp-includes' ) ) ) {
								$keep = true;
							}
						} catch ( \Throwable $e ) {
							// ignore
						}
					}

					if ( ! $keep && $cb ) {
						remove_action( $hook, $cb, $priority );
					}
				}
			}
		}
	}

	/**
	 * CSS to hide leftover promo banners / nags in wp-admin.
	 */
	public static function print_admin_noise_suppression_css() {
		if ( ! self::is_admin_noise_suppression_enabled() ) {
			return;
		}
		?>
		<style id="scraper-admin-noise-suppression">
			/* Generic plugin promo / upsell banners */
			.notice[class*="promo"],
			.notice[class*="upsell"],
			.notice[class*="offer"],
			.notice[class*="advert"],
			.notice[class*="cross-sell"],
			.notice[class*="go-premium"],
			.notice[class*="go_premium"],
			.notice[class*="is-dismissible"][data-slug],
			.notice-info a[href*="upgrade"],
			.notice-warning a[href*="pricing"],
			.update-nag[class*="premium"],
			.yoast-notice-maintained,
			.yoast-container,
			.rank-math-notice,
			.aioseo-review-plugin-cta,
			.monsterinsights-notice,
			.exactmetrics-notice,
			.wpforms-admin-notice,
			.elementor-message,
			.e-notice--dismissible.e-notice--extended,
			.woocommerce-message.woocommerce-tracker,
			.woocommerce-message[data-nonce],
			.woocommerce-store-alerts,
			.wc-admin-notice,
			.woo-connect-notice,
			.wc-marketing,
			#woothemes-helper,
			#wc-marketplace-suggestions,
			.fs-notice,
			.fs-slug,
			.fs-type-plugin,
			div[class*="freemius"],
			.ngg-notice,
			.jitm-banner,
			.jetpack-jitm-message,
			.wp-mail-smtp-review-notice,
			.ithemes-message,
			.wordfenceStrong2FANotice,
			.sg-notice,
			.litespeed-notice-center,
			.notice.notice-success.w3tc_note,
			.revslider-notice,
			.vc_license-activation-notice,
			.acf-admin-notice,
			.cmb2-notice,
			.redux-message,
			.tgmpa-notice,
			#setting-error-tgmpa,
			.notice-error.afwp {
				/* placeholder selector kept for future targeting */
			}
			/* Targeted hide list */
			.fs-notice, .fs-secure-notice, div.fs-notice,
			.elementor-message-dismissed, .e-notice.e-notice--dismissible,
			.rank-math-notice, .yoast-notice, .yoast-container.yoast-container__alert,
			.woocommerce-store-alerts, .woocommerce-marketplace-suggestions,
			.wc-admin-marketplace-notice, .woo-connect-notice,
			.jitm-card, .jetpack-jitm-message, .jp-license-notice,
			.monsterinsights-notice, .exactmetrics-notice,
			.wpforms-review-notice, .wpforms-admin-notice,
			.aioseo-review-plugin-cta, .aioseo-notifications,
			.sg-admin-notice, .litespeed-callout, .notice.wpr-notice,
			.updraft-ad-container, .duplicator-notice,
			.gf-notice, .give-notice, .edd-notice,
			.wordfence-onboarding, .itsec-notice,
			.notice.seedprod-notice, .otgs-notice,
			.wpml-notice, .wcml-notice,
			.persiandate-notice, .pdate-notice,
			.notice[class*="license"], .notice[class*="premium-"],
			.notice[class*="-upsell"], .notice[class*="cross-promo"],
			#adminmenu .update-plugins .plugin-count[data-upsell],
			.wp-pointer.wp-pointer-top[id*="promo"] {
				display: none !important;
				visibility: hidden !important;
				height: 0 !important;
				overflow: hidden !important;
				margin: 0 !important;
				padding: 0 !important;
				border: 0 !important;
			}
		</style>
		<?php
	}

	/**
	 * Dequeue known promo styles/scripts from other plugins in admin.
	 */
	public static function dequeue_common_plugin_promo_assets() {
		if ( ! self::is_admin_noise_suppression_enabled() ) {
			return;
		}
		$handles = array(
			'woocommerce-admin-app',
			'wc-admin-app',
			'elementor-admin-top-bar',
			'elementor-notice',
			'yoast-seo-premium-promotion',
			'rank-math-promo',
			'monsterinsights-admin-notice',
			'fs_common',
			'freemius',
		);
		foreach ( $handles as $h ) {
			wp_dequeue_style( $h );
			wp_dequeue_script( $h );
			wp_deregister_style( $h );
			wp_deregister_script( $h );
		}
	}

	/**
	 * Option key for native WP hit counters.
	 */
	const WP_CORE_STATS_OPTION = 'scraper_wp_core_hit_stats';

	/**
	 * Read native WordPress hit stats option.
	 *
	 * @return array
	 */
	public static function get_wp_core_hit_stats() {
		$data = get_option( self::WP_CORE_STATS_OPTION, array() );
		if ( ! is_array( $data ) ) {
			$data = array();
		}
		if ( empty( $data['totals'] ) || ! is_array( $data['totals'] ) ) {
			$data['totals'] = array(
				'site_visit'   => 0,
				'product_view' => 0,
			);
		}
		if ( empty( $data['daily'] ) || ! is_array( $data['daily'] ) ) {
			$data['daily'] = array();
		}
		return $data;
	}

	/**
	 * Persist native WP hit stats.
	 *
	 * @param array $data
	 */
	public static function save_wp_core_hit_stats( $data ) {
		update_option( self::WP_CORE_STATS_OPTION, $data, false );
	}

	/**
	 * Track a front-end hit into WordPress options (core-side counter).
	 * Skips bots, admin, AJAX, cron, REST and preview.
	 */
	public static function maybe_track_wp_core_hit() {
		if ( is_admin() || wp_doing_ajax() || wp_doing_cron() || ( defined( 'REST_REQUEST' ) && REST_REQUEST ) ) {
			return;
		}
		if ( is_preview() || is_feed() || is_robots() || is_trackback() ) {
			return;
		}
		if ( ! empty( $_SERVER['HTTP_USER_AGENT'] ) ) {
			$ua = strtolower( (string) $_SERVER['HTTP_USER_AGENT'] );
			$bots = array( 'bot', 'spider', 'crawl', 'slurp', 'facebookexternalhit', 'preview', 'pingdom', 'gtmetrix', 'lighthouse', 'headless' );
			foreach ( $bots as $b ) {
				if ( false !== strpos( $ua, $b ) ) {
					return;
				}
			}
		}

		// One hit per session per day (cookie) to avoid refresh inflation.
		$cookie = 'scraper_wp_hit_' . date( 'Ymd' );
		if ( ! empty( $_COOKIE[ $cookie ] ) ) {
			return;
		}
		if ( ! headers_sent() ) {
			setcookie( $cookie, '1', time() + DAY_IN_SECONDS, COOKIEPATH ? COOKIEPATH : '/', COOKIE_DOMAIN, is_ssl(), true );
		}
		$_COOKIE[ $cookie ] = '1';

		$data  = self::get_wp_core_hit_stats();
		$today = date( 'Y-m-d' );
		$data['totals']['site_visit'] = intval( $data['totals']['site_visit'] ?? 0 ) + 1;
		if ( empty( $data['daily'][ $today ] ) || ! is_array( $data['daily'][ $today ] ) ) {
			$data['daily'][ $today ] = array( 'site_visit' => 0, 'product_view' => 0 );
		}
		$data['daily'][ $today ]['site_visit'] = intval( $data['daily'][ $today ]['site_visit'] ?? 0 ) + 1;
		self::save_wp_core_hit_stats( $data );
	}

	/**
	 * Track WooCommerce single product view into WP core hit stats.
	 */
	public static function maybe_track_wp_product_view() {
		if ( is_admin() || wp_doing_ajax() ) {
			return;
		}
		// Deduplicate per product per day via cookie.
		$pid = 0;
		if ( function_exists( 'is_product' ) && is_product() ) {
			$pid = intval( get_queried_object_id() );
		}
		$cookie = 'scraper_wp_pv_' . ( $pid ? $pid . '_' : '' ) . date( 'Ymd' );
		if ( ! empty( $_COOKIE[ $cookie ] ) ) {
			return;
		}
		if ( ! headers_sent() ) {
			setcookie( $cookie, '1', time() + DAY_IN_SECONDS, COOKIEPATH ? COOKIEPATH : '/', COOKIE_DOMAIN, is_ssl(), true );
		}
		$_COOKIE[ $cookie ] = '1';

		$data  = self::get_wp_core_hit_stats();
		$today = date( 'Y-m-d' );
		$data['totals']['product_view'] = intval( $data['totals']['product_view'] ?? 0 ) + 1;
		if ( empty( $data['daily'][ $today ] ) || ! is_array( $data['daily'][ $today ] ) ) {
			$data['daily'][ $today ] = array( 'site_visit' => 0, 'product_view' => 0 );
		}
		$data['daily'][ $today ]['product_view'] = intval( $data['daily'][ $today ]['product_view'] ?? 0 ) + 1;
		self::save_wp_core_hit_stats( $data );
	}

	/**
	 * Fallback product-view tracker on single product templates.
	 */
	public static function maybe_track_wp_product_view_on_product() {
		if ( function_exists( 'is_product' ) && is_product() ) {
			self::maybe_track_wp_product_view();
		}
	}

	/**
	 * Build analytics payload from WordPress / WooCommerce core data.
	 *
	 * @return array
	 */
	public static function build_wordpress_core_analytics() {
		$hits = self::get_wp_core_hit_stats();

		// Optional: WP Statistics plugin totals.
		$wp_statistics_visits = 0;
		if ( function_exists( 'wp_statistics_visit' ) ) {
			$wp_statistics_visits = intval( wp_statistics_visit( 'total' ) );
		} elseif ( class_exists( 'WP_Statistics_DB' ) || defined( 'WP_STATISTICS_VERSION' ) ) {
			global $wpdb;
			$table = $wpdb->prefix . 'statistics_visit';
			// phpcs:ignore WordPress.DB.DirectDatabaseQuery,WordPress.DB.PreparedSQL
			$found = $wpdb->get_var( $wpdb->prepare( 'SHOW TABLES LIKE %s', $wpdb->esc_like( $table ) ) );
			if ( $found === $table ) {
				// phpcs:ignore WordPress.DB.DirectDatabaseQuery,WordPress.DB.PreparedSQL
				$wp_statistics_visits = intval( $wpdb->get_var( "SELECT SUM(visit) FROM `{$table}`" ) );
			}
		}

		$site_visits = max(
			intval( $hits['totals']['site_visit'] ?? 0 ),
			$wp_statistics_visits
		);

		$product_views = intval( $hits['totals']['product_view'] ?? 0 );

		// WooCommerce orders & funnels from real DB.
		$orders_placed  = 0;
		$checkout_steps = 0;
		$add_to_cart    = 0;
		$top_products   = array();
		$daily          = array();
		$recent_events  = array();
		$revenue_total  = 0.0;
		$wc_products    = 0;
		$wc_customers   = 0;

		// Seed daily from hit stats (last 30 days).
		for ( $i = 29; $i >= 0; $i-- ) {
			$d = date( 'Y-m-d', strtotime( "-{$i} days" ) );
			$daily[ $d ] = array(
				'site_visit'    => intval( $hits['daily'][ $d ]['site_visit'] ?? 0 ),
				'product_view'  => intval( $hits['daily'][ $d ]['product_view'] ?? 0 ),
				'add_to_cart'   => 0,
				'checkout_step' => 0,
				'order_placed'  => 0,
			);
		}

		if ( class_exists( 'WooCommerce' ) && function_exists( 'wc_get_orders' ) ) {
			// Order counts (paid / processing / completed / on-hold).
			$statuses = array( 'wc-completed', 'wc-processing', 'wc-on-hold', 'wc-pending' );
			if ( function_exists( 'wc_orders_count' ) ) {
				foreach ( array( 'completed', 'processing', 'on-hold' ) as $st ) {
					$orders_placed += intval( wc_orders_count( $st ) );
				}
				$checkout_steps = $orders_placed + intval( wc_orders_count( 'pending' ) ) + intval( wc_orders_count( 'cancelled' ) );
			}

			// Last 100 orders for revenue, daily, recent events, top products.
			$orders = wc_get_orders( array(
				'limit'      => 100,
				'orderby'    => 'date',
				'order'      => 'DESC',
				'status'     => array( 'completed', 'processing', 'on-hold', 'pending' ),
				'return'     => 'objects',
				'paginate'   => false,
			) );

			$product_scores = array();
			if ( is_array( $orders ) ) {
				foreach ( $orders as $order ) {
					if ( ! is_object( $order ) || ! method_exists( $order, 'get_id' ) ) {
						continue;
					}
					$oid    = $order->get_id();
					$total  = floatval( $order->get_total() );
					$status = method_exists( $order, 'get_status' ) ? $order->get_status() : '';
					$date   = method_exists( $order, 'get_date_created' ) && $order->get_date_created()
						? $order->get_date_created()->date( 'Y-m-d' )
						: date( 'Y-m-d' );
					$time   = method_exists( $order, 'get_date_created' ) && $order->get_date_created()
						? $order->get_date_created()->date( 'H:i' )
						: date( 'H:i' );
					$name   = trim( ( method_exists( $order, 'get_formatted_billing_full_name' ) ? $order->get_formatted_billing_full_name() : '' ) );
					if ( '' === $name ) {
						$name = 'مشتری فروشگاه';
					}
					$phone = method_exists( $order, 'get_billing_phone' ) ? (string) $order->get_billing_phone() : '';

					if ( in_array( $status, array( 'completed', 'processing', 'on-hold' ), true ) ) {
						$revenue_total += $total;
						if ( isset( $daily[ $date ] ) ) {
							$daily[ $date ]['order_placed']++;
							$daily[ $date ]['checkout_step']++;
						}
					} else {
						if ( isset( $daily[ $date ] ) ) {
							$daily[ $date ]['checkout_step']++;
						}
					}

					$item_count = 0;
					foreach ( $order->get_items() as $item ) {
						$item_count += intval( $item->get_quantity() );
						$pid = $item->get_product_id();
						$ptitle = $item->get_name();
						if ( ! isset( $product_scores[ $pid ] ) ) {
							$product_scores[ $pid ] = array(
								'title' => $ptitle,
								'views' => 0,
								'carts' => 0,
								'sales' => 0,
							);
						}
						$product_scores[ $pid ]['sales'] += intval( $item->get_quantity() );
						$product_scores[ $pid ]['carts'] += intval( $item->get_quantity() );
						// views stay from real hit tracker only — do not invent from sales.
					}
					$add_to_cart += max( 1, $item_count );

					$recent_events[] = array(
						'id'        => 'wp_order_' . $oid,
						'type'      => in_array( $status, array( 'completed', 'processing', 'on-hold' ), true ) ? 'order_placed' : 'checkout_step',
						'title'     => 'سفارش #' . $oid . ( $total ? ' — ' . self::format_price( $total ) : '' ),
						'details'   => 'وضعیت: ' . $status,
						'amount'    => $total,
						'customer'  => $name . ( $phone ? " ({$phone})" : '' ),
						'time'      => $time,
						'date'      => $date,
						'timestamp' => method_exists( $order, 'get_date_created' ) && $order->get_date_created()
							? $order->get_date_created()->getTimestamp()
							: time(),
						'ip'        => '',
						'source'    => 'wordpress',
					);
				}
			}

			// If wc_orders_count wasn't available, use collected size.
			if ( $orders_placed <= 0 && is_array( $orders ) ) {
				foreach ( $orders as $order ) {
					if ( is_object( $order ) && method_exists( $order, 'get_status' )
						&& in_array( $order->get_status(), array( 'completed', 'processing', 'on-hold' ), true ) ) {
						$orders_placed++;
					}
				}
			}
			if ( $checkout_steps < $orders_placed ) {
				$checkout_steps = max( $orders_placed, $checkout_steps );
			}
			if ( $add_to_cart < $checkout_steps ) {
				$add_to_cart = max( $checkout_steps, $add_to_cart );
			}

			// Top products by sales.
			uasort( $product_scores, function ( $a, $b ) {
				return intval( $b['sales'] ?? 0 ) <=> intval( $a['sales'] ?? 0 );
			} );
			$top_products = array_slice( $product_scores, 0, 12, true );

			// Product count.
			$wc_products = intval( wp_count_posts( 'product' )->publish ?? 0 );

			// Customers (WP users with customer role + guest approximation).
			$cu = count_users();
			$wc_customers = intval( $cu['avail_roles']['customer'] ?? 0 );
		}

		// Fallbacks if WC not present: use WP posts/comments as soft signals.
		$wp_posts     = intval( wp_count_posts( 'post' )->publish ?? 0 );
		$wp_pages     = intval( wp_count_posts( 'page' )->publish ?? 0 );
		$wp_comments  = intval( wp_count_comments()->approved ?? 0 );
		$wp_users     = intval( count_users()['total_users'] ?? 0 );
		$wp_media     = intval( wp_count_posts( 'attachment' )->inherit ?? 0 );

		// No synthetic padding: only real tracked hits, WC orders and WP Statistics.

		return array(
			'totals' => array(
				'site_visit'    => $site_visits,
				'product_view'  => $product_views,
				'add_to_cart'   => $add_to_cart,
				'checkout_step' => $checkout_steps,
				'order_placed'  => $orders_placed,
			),
			'daily'         => $daily,
			'top_products'  => $top_products,
			'recent_events' => array_slice( $recent_events, 0, 40 ),
			'wp_core_meta'  => array(
				'posts'          => $wp_posts,
				'pages'          => $wp_pages,
				'comments'       => $wp_comments,
				'users'          => $wp_users,
				'media'          => $wp_media,
				'wc_products'    => $wc_products,
				'wc_customers'   => $wc_customers,
				'revenue_total'  => $revenue_total,
				'hits_option'    => intval( $hits['totals']['site_visit'] ?? 0 ),
				'wp_statistics'  => $wp_statistics_visits,
				'source_label'   => 'هسته آمار وردپرس / ووکامرس',
			),
			'source' => 'wordpress',
		);
	}

	/**
	 * Merge internal plugin analytics with WordPress core analytics.
	 *
	 * @param array $internal
	 * @param array $wp
	 * @return array
	 */
	public static function merge_analytics_datasets( $internal, $wp ) {
		$out = is_array( $internal ) ? $internal : array();
		$keys = array( 'site_visit', 'product_view', 'add_to_cart', 'checkout_step', 'order_placed' );

		if ( empty( $out['totals'] ) || ! is_array( $out['totals'] ) ) {
			$out['totals'] = array();
		}
		foreach ( $keys as $k ) {
			$iv = intval( $out['totals'][ $k ] ?? 0 );
			$wv = intval( $wp['totals'][ $k ] ?? 0 );
			// Prefer the higher real signal; WP orders usually more trustworthy for order_placed.
			if ( in_array( $k, array( 'order_placed', 'checkout_step' ), true ) ) {
				$out['totals'][ $k ] = max( $iv, $wv );
			} else {
				$out['totals'][ $k ] = max( $iv, $wv );
			}
		}

		// Merge daily (union of dates, max per metric).
		$daily = is_array( $out['daily'] ?? null ) ? $out['daily'] : array();
		foreach ( ( $wp['daily'] ?? array() ) as $d => $row ) {
			if ( empty( $daily[ $d ] ) ) {
				$daily[ $d ] = $row;
				continue;
			}
			foreach ( $keys as $k ) {
				$daily[ $d ][ $k ] = max( intval( $daily[ $d ][ $k ] ?? 0 ), intval( $row[ $k ] ?? 0 ) );
			}
		}
		ksort( $daily );
		$out['daily'] = $daily;

		// Prefer WP recent order events first, then internal.
		$wp_events  = is_array( $wp['recent_events'] ?? null ) ? $wp['recent_events'] : array();
		$int_events = is_array( $out['recent_events'] ?? null ) ? $out['recent_events'] : array();
		$out['recent_events'] = array_slice( array_merge( $wp_events, $int_events ), 0, 80 );

		// Top products: prefer whichever list is richer; merge by title.
		$merged_top = array();
		foreach ( array( $out['top_products'] ?? array(), $wp['top_products'] ?? array() ) as $list ) {
			if ( ! is_array( $list ) ) {
				continue;
			}
			foreach ( $list as $pid => $tp ) {
				$key = is_string( $pid ) || is_int( $pid ) ? (string) $pid : md5( $tp['title'] ?? wp_json_encode( $tp ) );
				if ( ! isset( $merged_top[ $key ] ) ) {
					$merged_top[ $key ] = array(
						'title' => $tp['title'] ?? 'کالا',
						'views' => intval( $tp['views'] ?? 0 ),
						'carts' => intval( $tp['carts'] ?? 0 ),
					);
				} else {
					$merged_top[ $key ]['views'] = max( $merged_top[ $key ]['views'], intval( $tp['views'] ?? 0 ) );
					$merged_top[ $key ]['carts'] = max( $merged_top[ $key ]['carts'], intval( $tp['carts'] ?? 0 ) );
				}
			}
		}
		uasort( $merged_top, function ( $a, $b ) {
			return intval( $b['views'] ?? 0 ) <=> intval( $a['views'] ?? 0 );
		} );
		$out['top_products'] = array_slice( $merged_top, 0, 12, true );
		$out['wp_core_meta'] = $wp['wp_core_meta'] ?? array();
		$out['source']       = 'hybrid';
		return $out;
	}

	/**
	 * Resolve analytics for admin UI based on analytics_source setting.
	 *
	 * @return array
	 */
	public static function get_display_analytics_data() {
		$opts   = self::get_settings();
		$source = $opts['analytics_source'] ?? 'hybrid';
		if ( ! in_array( $source, array( 'internal', 'wordpress', 'hybrid' ), true ) ) {
			$source = 'hybrid';
		}

		$internal = self::get_analytics_data();

		if ( 'internal' === $source ) {
			$internal['source'] = 'internal';
			$internal['wp_core_meta'] = $internal['wp_core_meta'] ?? array();
			return $internal;
		}

		$wp = self::build_wordpress_core_analytics();
		if ( 'wordpress' === $source ) {
			return $wp;
		}

		return self::merge_analytics_datasets( $internal, $wp );
	}

	/**
	 * Get Analytics data (persisted in DB and shared JSON file).
	 *
	 * @return array
	 */
	/**
	 * Empty analytics skeleton (no demo / hardcoded numbers).
	 *
	 * @return array
	 */
	public static function get_empty_analytics_data() {
		return array(
			'totals' => array(
				'site_visit'    => 0,
				'product_view'  => 0,
				'add_to_cart'   => 0,
				'checkout_step' => 0,
				'order_placed'  => 0,
			),
			'daily'          => array(),
			'top_products'   => array(),
			'recent_events'  => array(),
			'wp_core_meta'   => array(),
			'source'         => 'internal',
		);
	}

	/**
	 * Detect legacy seeded/demo analytics payload so it can be wiped.
	 *
	 * @param array $data
	 * @return bool
	 */
	public static function is_hardcoded_demo_analytics( $data ) {
		if ( ! is_array( $data ) ) {
			return false;
		}
		$totals = $data['totals'] ?? array();
		// Exact legacy seed totals.
		if (
			intval( $totals['site_visit'] ?? 0 ) === 3530
			&& intval( $totals['product_view'] ?? 0 ) === 2206
			&& intval( $totals['add_to_cart'] ?? 0 ) === 482
			&& intval( $totals['checkout_step'] ?? 0 ) === 236
			&& intval( $totals['order_placed'] ?? 0 ) === 101
		) {
			return true;
		}
		$top = $data['top_products'] ?? array();
		if ( is_array( $top ) ) {
			$demo_keys = array( 'prod_t800', 'prod_earbuds', 'prod_pbank', 'prod_speaker', 'prod_holder' );
			$hits = 0;
			foreach ( $demo_keys as $dk ) {
				if ( isset( $top[ $dk ] ) ) {
					$hits++;
				}
			}
			if ( $hits >= 3 ) {
				return true;
			}
			// Title-based detection for re-keyed demo products.
			$demo_titles = array(
				'ساعت هوشمند T800',
				'هندزفری بلوتوثی دو گوشی',
				'پاوربانک ۲۰۰۰۰',
				'اسپیکر قابل حمل ضدآب',
				'پایه نگهدارنده و شارژر وایرلس',
			);
			$title_hits = 0;
			foreach ( $top as $tp ) {
				$t = (string) ( $tp['title'] ?? '' );
				foreach ( $demo_titles as $dt ) {
					if ( $t && false !== strpos( $t, $dt ) ) {
						$title_hits++;
						break;
					}
				}
			}
			if ( $title_hits >= 3 ) {
				return true;
			}
		}
		return false;
	}

	/**
	 * Persist analytics payload to option + JSON file.
	 *
	 * @param array $data
	 */
	public static function save_analytics_data( $data ) {
		if ( ! is_array( $data ) ) {
			$data = self::get_empty_analytics_data();
		}
		update_option( 'scraper_analytics_data', $data, false );
		$file = plugin_dir_path( __FILE__ ) . 'scraper_analytics.json';
		@file_put_contents( $file, wp_json_encode( $data, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE ), LOCK_EX );
	}

	public static function get_analytics_data() {
		$data = get_option( 'scraper_analytics_data', false );
		if ( false === $data || ! is_array( $data ) ) {
			$file = plugin_dir_path( __FILE__ ) . 'scraper_analytics.json';
			if ( file_exists( $file ) ) {
				$data = @json_decode( file_get_contents( $file ), true );
			}
		}

		// Wipe legacy hardcoded demo seed if still present.
		if ( self::is_hardcoded_demo_analytics( $data ) ) {
			$data = self::get_empty_analytics_data();
			self::save_analytics_data( $data );
			return $data;
		}

		if ( ! is_array( $data ) || empty( $data['totals'] ) || ! is_array( $data['totals'] ) ) {
			$data = self::get_empty_analytics_data();
			self::save_analytics_data( $data );
			return $data;
		}

		// Normalize missing keys to zero (never invent demo numbers).
		foreach ( array( 'site_visit', 'product_view', 'add_to_cart', 'checkout_step', 'order_placed' ) as $k ) {
			if ( ! isset( $data['totals'][ $k ] ) ) {
				$data['totals'][ $k ] = 0;
			} else {
				$data['totals'][ $k ] = max( 0, intval( $data['totals'][ $k ] ) );
			}
		}
		if ( empty( $data['daily'] ) || ! is_array( $data['daily'] ) ) {
			$data['daily'] = array();
		}
		if ( empty( $data['top_products'] ) || ! is_array( $data['top_products'] ) ) {
			$data['top_products'] = array();
		}
		if ( empty( $data['recent_events'] ) || ! is_array( $data['recent_events'] ) ) {
			$data['recent_events'] = array();
		}

		return $data;
	}

	/**
	 * Record a live storefront analytics event and dispatch notification if configured.
	 *
	 * @param string $event_type
	 * @param array  $meta
	 * @return array
	 */
	public static function record_analytics_event( $event_type, $meta = array() ) {
		$data     = self::get_analytics_data();
		$now      = time();
		$today    = date( 'Y-m-d' );
		$time_str = date( 'H:i' );

		// Increment totals
		if ( ! isset( $data['totals'][ $event_type ] ) ) {
			$data['totals'][ $event_type ] = 0;
		}
		$data['totals'][ $event_type ]++;

		// Increment daily stats
		if ( ! isset( $data['daily'][ $today ] ) ) {
			$data['daily'][ $today ] = array(
				'site_visit'    => 0,
				'product_view'  => 0,
				'add_to_cart'   => 0,
				'checkout_step' => 0,
				'order_placed'  => 0,
			);
		}
		if ( ! isset( $data['daily'][ $today ][ $event_type ] ) ) {
			$data['daily'][ $today ][ $event_type ] = 0;
		}
		$data['daily'][ $today ][ $event_type ]++;

		// Top products tracking
		if ( ! empty( $meta['product_title'] ) ) {
			$pid = ! empty( $meta['product_id'] ) ? $meta['product_id'] : md5( $meta['product_title'] );
			if ( ! isset( $data['top_products'][ $pid ] ) ) {
				$data['top_products'][ $pid ] = array(
					'title' => $meta['product_title'],
					'views' => 0,
					'carts' => 0,
				);
			}
			if ( 'product_view' === $event_type ) {
				$data['top_products'][ $pid ]['views']++;
			} elseif ( 'add_to_cart' === $event_type ) {
				$data['top_products'][ $pid ]['carts']++;
			}
		}

		// Prepend to recent events
		$event_entry = array(
			'id'        => 'ev_' . $now . '_' . rand( 100, 999 ),
			'type'      => $event_type,
			'title'     => $meta['title'] ?? ( $meta['product_title'] ?? 'رویداد کاربری' ),
			'details'   => $meta['details'] ?? '',
			'amount'    => floatval( $meta['amount'] ?? ( $meta['total'] ?? ( $meta['price'] ?? 0 ) ) ),
			'customer'  => $meta['customer_name'] ?? ( $meta['customer'] ?? 'کاربر مهمان' ),
			'time'      => $time_str,
			'date'      => $today,
			'timestamp' => $now,
			'ip'        => sanitize_text_field( $_SERVER['REMOTE_ADDR'] ?? '' ),
		);

		if ( ! isset( $data['recent_events'] ) || ! is_array( $data['recent_events'] ) ) {
			$data['recent_events'] = array();
		}
		array_unshift( $data['recent_events'], $event_entry );
		if ( count( $data['recent_events'] ) > 80 ) {
			$data['recent_events'] = array_slice( $data['recent_events'], 0, 80 );
		}

		// Persist (real events only)
		self::save_analytics_data( $data );

		// Check and dispatch messenger notifications
		$settings = self::get_settings();
		if ( empty( $meta['_skip_notification'] ) ) self::maybe_send_analytics_messenger_notification( $event_type, $meta, $settings );

		return $data;
	}

	/** The connection IP is validated; browser metadata is untrusted. Never send URL queries or cookies. */
	public static function visitor_notice_details( $meta, $server = null ) {
		$server = is_array( $server ) ? $server : $_SERVER;
		$ua = substr( (string) ( $server['HTTP_USER_AGENT'] ?? '' ), 0, 1000 );
		$device = 'نامشخص'; $os = 'نامشخص'; $browser = 'نامشخص';
		if ( preg_match( '/bot|crawler|spider|slurp|headless|lighthouse|facebookexternalhit/i', $ua ) ) $device = 'احتمالاً ربات';
		elseif ( preg_match( '/ipad|tablet|playbook/i', $ua ) || ( stripos( $ua, 'android' ) !== false && stripos( $ua, 'mobile' ) === false ) ) $device = 'تبلت';
		elseif ( preg_match( '/mobile|iphone|ipod|android/i', $ua ) ) $device = 'موبایل';
		elseif ( $ua !== '' ) $device = 'رایانه یا دستگاه دیگر';
		if ( preg_match( '/iphone|ipad|ipod/i', $ua ) ) $os = 'iOS';
		elseif ( stripos( $ua, 'android' ) !== false ) $os = 'Android';
		elseif ( stripos( $ua, 'windows' ) !== false ) $os = 'Windows';
		elseif ( stripos( $ua, 'macintosh' ) !== false ) $os = 'macOS';
		elseif ( stripos( $ua, 'linux' ) !== false ) $os = 'Linux';
		foreach ( array( '/(?:Edg|EdgiOS|EdgA)\/([0-9]+)/i' => 'Edge', '/(?:OPR|Opera)\/([0-9]+)/i' => 'Opera', '/SamsungBrowser\/([0-9]+)/i' => 'Samsung Internet', '/(?:Firefox|FxiOS)\/([0-9]+)/i' => 'Firefox', '/(?:Chrome|CriOS)\/([0-9]+)/i' => 'Chrome', '/Version\/([0-9]+).*Safari/i' => 'Safari' ) as $pattern => $name ) {
			if ( preg_match( $pattern, $ua, $m ) ) { $browser = $name . ' ' . $m[1]; break; }
		}
		$ip = trim( (string) ( $server['REMOTE_ADDR'] ?? '' ) );
		$ip_address = filter_var( $ip, FILTER_VALIDATE_IP ) ? $ip : '';
		$type = (string) ( $meta['visit_page_type'] ?? '' );
		$pages = array( 'home' => 'صفحه اصلی / ویترین', 'product' => 'صفحه محصول', 'other' => 'صفحه دیگر سایت' );
		$page = $pages[$type] ?? 'نامشخص';
		$ref = strtolower( trim( (string) ( $meta['visit_referrer_host'] ?? '' ) ) );
		if ( strlen( $ref ) > 253 || ! preg_match( '/^(?=.{1,253}$)[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/D', $ref ) || strpos( $ref, '..' ) !== false || filter_var( $ref, FILTER_VALIDATE_IP ) ) $ref = '';
		$home_host = strtolower( (string) wp_parse_url( home_url( '/' ), PHP_URL_HOST ) );
		if ( $ref !== '' && $ref === $home_host ) $ref = 'صفحه دیگری از همین سایت';
		$lang = trim( (string) ( $meta['visit_language'] ?? '' ) );
		if ( ! preg_match( '/^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})?$/D', $lang ) ) $lang = '';
		$screen = array( 'small' => 'کوچک', 'medium' => 'متوسط', 'large' => 'بزرگ' );
		$screen_key = (string) ( $meta['visit_screen'] ?? '' );
		return array( 'device' => $device, 'os' => $os, 'browser' => $browser, 'ip_address' => $ip_address, 'page' => $page,
			'referrer' => $ref, 'language' => $lang, 'screen' => $screen[$screen_key] ?? '',
			'account' => function_exists( 'is_user_logged_in' ) && is_user_logged_in() ? 'وارد حساب شده' : 'مهمان / ناشناس' );
	}

	/** Best-effort short cooldown prevents accidental duplicate visit alerts, without cookies. */
	public static function visitor_notice_allowed() {
		$ip = trim( (string) ( $_SERVER['REMOTE_ADDR'] ?? '' ) );
		// Shared reverse-proxy addresses are not useful as visitor identifiers.
		if ( ! filter_var( $ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE ) || ! function_exists( 'get_transient' ) || ! function_exists( 'set_transient' ) ) return true;
		$salt = function_exists( 'wp_salt' ) ? wp_salt( 'nonce' ) : '';
		$key = 'amphp_visit_' . substr( hash_hmac( 'sha256', $ip, $salt ), 0, 32 );
		if ( get_transient( $key ) ) return false;
		set_transient( $key, 1, 20 );
		return true;
	}

	/** Non-storefront WordPress pages: no query string, referrer path, or persistent visitor ID. */
	public static function print_native_visit_tracker() {
		$settings = self::get_settings();
		if ( empty( $settings['notif_event_site_visit'] ) || is_admin() ) return;
		$ajax_url = wp_json_encode( admin_url( 'admin-ajax.php' ), JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT );
		echo '<script id="amphp-native-visit-tracker">(function(){try{if((window.AMPHP_STOREFRONT&&document.getElementById("amphp-storefront-root"))||window.__amphpVisitTracked)return;window.__amphpVisitTracked=true;var f=new FormData(),u=new URL(location.href),r="";try{r=document.referrer?new URL(document.referrer).hostname:""}catch(e){}f.append("action","scraper_track_event");f.append("event_type","site_visit");f.append("visit_page_type",u.searchParams.has("product")||/\\/product\\//i.test(u.pathname)?"product":(u.pathname==="/"?"home":"other"));f.append("visit_referrer_host",r);f.append("visit_language",navigator.language||"");f.append("visit_screen",innerWidth<=600?"small":innerWidth<=1024?"medium":"large");fetch(' . $ajax_url . ',{method:"POST",body:f,credentials:"same-origin",keepalive:true}).catch(function(){})}catch(e){}})();</script>';
	}

	/**
	 * Send formatted Persian alert to Bale, Telegram, Rubika on storefront events.
	 *
	 * @param string $event_type
	 * @param array  $meta
	 * @param array  $settings
	 */
	public static function maybe_send_analytics_messenger_notification( $event_type, $meta, $settings ) {
		$key_map = array(
			'site_visit'    => 'notif_event_site_visit',
			'product_view'  => 'notif_event_product_view',
			'add_to_cart'   => 'notif_event_add_to_cart',
			'checkout_step' => 'notif_event_checkout_step',
			'order_placed'  => 'notif_event_order_placed',
		);

		$setting_key = $key_map[ $event_type ] ?? '';
		if ( empty( $setting_key ) || empty( $settings[ $setting_key ] ) ) {
			return;
		}

		$time_str  = date( 'H:i' );
		$shop_name = ! empty( $settings['shop_title'] ) ? $settings['shop_title'] : 'فروشگاه آنلاین';
		$msg       = '';

		switch ( $event_type ) {
			case 'site_visit':
				if ( ! self::visitor_notice_allowed() ) return;
				$info = self::visitor_notice_details( $meta );
				$visit_time = function_exists( 'wp_date' ) ? wp_date( 'Y/m/d H:i:s' ) : date( 'Y/m/d H:i:s' );
				$msg = "🌐 [{$shop_name}] بازدید از سایت\n⏰ زمان سایت: {$visit_time}\n📄 نوع صفحه: {$info['page']}\n👤 وضعیت حساب: {$info['account']}\n📱 نوع دستگاه: {$info['device']}\n💻 سیستم‌عامل: {$info['os']}\n🌐 مرورگر: {$info['browser']}";
				if ( $info['screen'] !== '' ) $msg .= "\n📐 اندازه تقریبی صفحه: {$info['screen']}";
				if ( $info['language'] !== '' ) $msg .= "\n🗣 زبان مرورگر: {$info['language']}";
				$msg .= "\n↪️ دامنه ارجاع: " . ( $info['referrer'] !== '' ? $info['referrer'] : 'نامشخص' );
				$msg .= "\n🌐 IP اتصال (ممکن است پراکسی باشد): " . ( $info['ip_address'] !== '' ? $info['ip_address'] : 'نامشخص' );
				$msg .= "\nℹ️ اطلاعات دستگاه و ارجاع تقریبی و قابل تغییرند.";
				break;

			case 'product_view':
				$p_title = $meta['product_title'] ?? 'کالای فروشگاه';
				$p_price = ! empty( $meta['price'] ) ? self::format_price( $meta['price'] ) : '';
				$msg     = "👁️ [{$shop_name}] مشاهده محصول توسط مشتری
📦 کالا: {$p_title}
" . ( $p_price ? "💰 قیمت: {$p_price}
" : '' ) . "⏰ زمان: {$time_str}";
				break;

			case 'add_to_cart':
				$p_title = $meta['product_title'] ?? 'کالای فروشگاه';
				$qty     = max( 1, intval( $meta['qty'] ?? 1 ) );
				$p_price = ! empty( $meta['price'] ) ? self::format_price( $meta['price'] * $qty ) : '';
				$msg     = "🛒 [{$shop_name}] افزودن به سبد خرید!
📦 کالا: {$p_title}
🔢 تعداد: " . self::to_fa_num( $qty ) . "
" . ( $p_price ? "💰 مبلغ کل کالا: {$p_price}
" : '' ) . "⏰ زمان: {$time_str}";
				break;

			case 'checkout_step':
				$total = ! empty( $meta['total'] ) ? self::format_price( $meta['total'] ) : '';
				$count = ! empty( $meta['count'] ) ? self::to_fa_num( $meta['count'] ) : '۱';
				$msg   = "💳 [{$shop_name}] مشتری وارد مرحله تسویه‌حساب شد!
🛍️ تعداد اقلام: {$count} قلم
" . ( $total ? "💵 جمع کل سبد خرید: {$total}
" : '' ) . "⏰ زمان: {$time_str}
(مرحله آماده پرداخت - احتمال بالای نهایی‌سازی)";
				break;

			case 'order_placed':
				$order_id = $meta['order_id'] ?? ( '#' . rand( 1000, 9999 ) );
				$total    = ! empty( $meta['amount'] ) ? self::format_price( $meta['amount'] ) : ( ! empty( $meta['total'] ) ? self::format_price( $meta['total'] ) : '' );
				$c_name   = $meta['customer_name'] ?? ( $meta['customer'] ?? 'مشتری فروشگاه' );
				$c_phone  = $meta['customer_phone'] ?? '';
				$msg      = "🎉 [{$shop_name}] ثبت سفارش جدید در فروشگاه!
🔖 شماره سفارش: {$order_id}
👤 مشتری: {$c_name}" . ( $c_phone ? " ({$c_phone})" : '' ) . "
" . ( $total ? "💵 مبلغ نهایی: {$total}
" : '' ) . "⏰ زمان: {$time_str}
🚀 لطفاً جهت آماده‌سازی، بسته‌بندی و ارسال اقدام فرمایید.";
				break;
		}

		if ( ! empty( $msg ) ) {
			try {
				self::send_message_to_messengers( $msg, $settings );
			} catch ( \Throwable $e ) {
				// Never break storefront/checkout because of messenger failure.
			}
		}
	}

	/**
	 * AJAX endpoint for frontend client-side tracking.
	 */
	public static function ajax_track_analytics_event() {
		$event_type = sanitize_text_field( $_POST['event_type'] ?? '' );
		$allowed    = array( 'site_visit', 'product_view', 'add_to_cart', 'checkout_step' );
		if ( ! in_array( $event_type, $allowed, true ) ) {
			wp_send_json_error( 'نوع رویداد نامعتبر است.' );
		}

		$meta = array(
			'product_id'     => sanitize_text_field( $_POST['product_id'] ?? '' ),
			'product_title'  => sanitize_text_field( $_POST['product_title'] ?? '' ),
			'price'          => floatval( $_POST['price'] ?? 0 ),
			'qty'            => intval( $_POST['qty'] ?? 1 ),
			'total'          => floatval( $_POST['total'] ?? 0 ),
			'amount'         => floatval( $_POST['amount'] ?? 0 ),
			'count'          => intval( $_POST['count'] ?? 1 ),
			'order_id'       => sanitize_text_field( $_POST['order_id'] ?? '' ),
			'customer_name'  => sanitize_text_field( $_POST['customer_name'] ?? '' ),
			'customer_phone' => sanitize_text_field( $_POST['customer_phone'] ?? '' ),
			'details'        => sanitize_text_field( $_POST['details'] ?? '' ),
			'visit_page_type' => sanitize_text_field( $_POST['visit_page_type'] ?? '' ),
			'visit_referrer_host' => sanitize_text_field( $_POST['visit_referrer_host'] ?? '' ),
			'visit_language' => sanitize_text_field( $_POST['visit_language'] ?? '' ),
			'visit_screen' => sanitize_text_field( $_POST['visit_screen'] ?? '' ),
		);

		self::record_analytics_event( $event_type, $meta );
		wp_send_json_success( array( 'ok' => true, 'event' => $event_type ) );
	}

	/**
	 * AJAX endpoint for admin resetting analytics.
	 */
	public static function ajax_reset_analytics() {
		check_ajax_referer( 'scraper_shop_admin_nonce', 'nonce' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_send_json_error( 'دسترسی غیرمجاز.' );
		}

		delete_option( 'scraper_analytics_data' );
		delete_option( self::WP_CORE_STATS_OPTION );
		$file = plugin_dir_path( __FILE__ ) . 'scraper_analytics.json';
		if ( file_exists( $file ) ) {
			@unlink( $file );
		}

		// Persist a real empty skeleton (no demo numbers).
		self::save_analytics_data( self::get_empty_analytics_data() );
		wp_send_json_success( array( 'ok' => true, 'message' => 'آمار فروشگاه با موفقیت بازنشانی شد.' ) );
	}

	/** Format untrusted order fields as bounded plain text, not messenger markup. */
	public static function order_notice_text( $value, $limit = 250 ) {
		if ( ! is_scalar( $value ) ) return '';
		$text = html_entity_decode( wp_strip_all_tags( (string) $value ), ENT_QUOTES | ENT_HTML5, 'UTF-8' );
		$text = trim( preg_replace( '/[\s\x{00A0}]+/u', ' ', $text ) );
		return mb_strlen( $text, 'UTF-8' ) > $limit ? mb_substr( $text, 0, $limit, 'UTF-8' ) . '…' : $text;
	}

	public static function order_notice_money( $value, $currency ) {
		if ( ! is_numeric( $value ) ) return '';
		if ( function_exists( 'wc_price' ) ) return self::order_notice_text( wc_price( (float) $value, array( 'currency' => $currency ) ), 100 );
		return number_format( (float) $value, 2 ) . ' ' . self::order_notice_text( $currency, 20 );
	}

	/** Full order details come only from the WooCommerce order object, never the browser. */
	public static function wc_order_notice_lines( $order, $settings ) {
		$currency = $order->get_currency();
		$money = function( $n ) use ( $currency ) { return self::order_notice_money( $n, $currency ); };
		$shop = self::order_notice_text( $settings['shop_title'] ?? 'فروشگاه آنلاین', 100 );
		$number = self::order_notice_text( $order->get_order_number(), 50 );
		$status = $order->get_status();
		$status_name = function_exists( 'wc_get_order_status_name' ) ? wc_get_order_status_name( $status ) : $status;
		$date = $order->get_date_created();
		$lines = array( '🎉 سفارش جدید ووکامرس — ' . $shop, '🔖 شماره سفارش: #' . $number, '📌 وضعیت سفارش: ' . self::order_notice_text( $status_name ) );
		if ( $date ) $lines[] = '🗓 تاریخ ثبت: ' . self::order_notice_text( method_exists( $date, 'date_i18n' ) ? $date->date_i18n( 'Y/m/d H:i' ) : $date->date( 'Y/m/d H:i' ) );
		$lines[] = '💳 وضعیت پرداخت: ' . ( $order->get_date_paid() ? 'پرداخت ثبت شده' : 'پرداخت ثبت نشده / در انتظار بررسی' );
		$method = self::order_notice_text( $order->get_payment_method_title() );
		if ( $method !== '' ) $lines[] = 'روش پرداخت: ' . $method;
		$lines[] = '';
		$lines[] = '👤 اطلاعات خریدار';
		$billing = $order->get_address( 'billing' );
		$shipping = $order->get_address( 'shipping' );
		$billing = is_array( $billing ) ? $billing : array();
		$shipping = is_array( $shipping ) ? $shipping : array();
		$fields = array( 'first_name' => 'نام', 'last_name' => 'نام خانوادگی', 'company' => 'شرکت', 'phone' => 'تلفن', 'email' => 'ایمیل', 'country' => 'کشور', 'state' => 'استان', 'city' => 'شهر', 'address_1' => 'آدرس', 'address_2' => 'جزئیات آدرس', 'postcode' => 'کد پستی' );
		foreach ( $fields as $key => $label ) {
			$value = self::order_notice_text( $billing[$key] ?? '', 350 );
			if ( $value !== '' ) $lines[] = $label . ': ' . $value;
		}
		$has_shipping = false;
		foreach ( $fields as $key => $label ) if ( self::order_notice_text( $shipping[$key] ?? '' ) !== '' ) { $has_shipping = true; break; }
		if ( $has_shipping ) {
			$lines[] = ''; $lines[] = '📍 اطلاعات گیرنده و ارسال';
			foreach ( $fields as $key => $label ) {
				$value = self::order_notice_text( $shipping[$key] ?? '', 350 );
				if ( $value !== '' ) $lines[] = $label . ': ' . $value;
			}
		}
		$shipping_method = self::order_notice_text( $order->get_shipping_method(), 250 );
		if ( $shipping_method !== '' ) $lines[] = 'روش ارسال: ' . $shipping_method;
		$note = self::order_notice_text( $order->get_customer_note(), 500 );
		if ( $note !== '' ) $lines[] = '📝 یادداشت مشتری: ' . $note;
		$lines[] = ''; $lines[] = '🛍 اقلام سفارش (مبالغ کالا پیش از مالیات)';
		foreach ( $order->get_items( 'line_item' ) as $item ) {
			if ( ! is_object( $item ) ) continue;
			$name = self::order_notice_text( $item->get_name(), 220 );
			$qty = $item->get_quantity();
			$lines[] = '• ' . $name . ' × ' . self::order_notice_text( $qty, 30 );
			$product = $item->get_product();
			if ( $product && method_exists( $product, 'get_sku' ) ) {
				$sku = self::order_notice_text( $product->get_sku(), 100 );
				if ( $sku !== '' ) $lines[] = '  شناسه کالا (SKU): ' . $sku;
			}
			foreach ( $item->get_formatted_meta_data() as $meta ) {
				if ( ! is_object( $meta ) ) continue;
				$key = self::order_notice_text( $meta->display_key ?? '', 80 );
				$value = self::order_notice_text( $meta->display_value ?? '', 250 );
				if ( $key !== '' && $value !== '' ) $lines[] = '  ' . $key . ': ' . $value;
			}
			$lines[] = '  جمع پیش از تخفیف: ' . $money( $item->get_subtotal() ) . ' | پس از تخفیف: ' . $money( $item->get_total() );
			if ( (float) $item->get_total_tax() != 0 ) $lines[] = '  مالیات کالا: ' . $money( $item->get_total_tax() );
		}
		$lines[] = ''; $lines[] = '💰 خلاصه مالی';
		$lines[] = 'جمع کالاها پیش از تخفیف و مالیات: ' . $money( $order->get_subtotal() );
		$lines[] = 'تخفیف: ' . $money( $order->get_discount_total() );
		$lines[] = 'هزینه ارسال: ' . $money( $order->get_shipping_total() );
		foreach ( $order->get_items( 'fee' ) as $fee ) {
			if ( is_object( $fee ) ) $lines[] = 'هزینه ' . self::order_notice_text( $fee->get_name(), 100 ) . ': ' . $money( $fee->get_total() );
		}
		$lines[] = 'مالیات کل: ' . $money( $order->get_total_tax() );
		$lines[] = 'مبلغ نهایی سفارش: ' . $money( $order->get_total() );
		$codes = array();
		foreach ( $order->get_coupon_codes() as $code ) { $code = self::order_notice_text( $code, 80 ); if ( $code !== '' ) $codes[] = $code; }
		if ( $codes ) $lines[] = 'کدهای تخفیف: ' . implode( '، ', array_slice( $codes, 0, 20 ) );
		if ( method_exists( $order, 'get_edit_order_url' ) ) {
			$admin_url = $order->get_edit_order_url();
			if ( is_string( $admin_url ) && $admin_url !== '' ) $lines[] = 'مدیریت سفارش: ' . $admin_url;
		}
		return $lines;
	}

	/** Split before provider limits; number parts so recipients can reassemble them. */
	public static function wc_order_notice_chunks( $lines, $number ) {
		$chunks = array(); $current = '';
		foreach ( $lines as $line ) {
			$line = (string) $line;
			while ( mb_strlen( $line, 'UTF-8' ) > 1800 ) {
				$piece = mb_substr( $line, 0, 1800, 'UTF-8' );
				$line = mb_substr( $line, 1800, null, 'UTF-8' );
				if ( $current !== '' ) { $chunks[] = $current; $current = ''; }
				$chunks[] = $piece;
			}
			if ( $current !== '' && mb_strlen( $current . "\n" . $line, 'UTF-8' ) > 1800 ) { $chunks[] = $current; $current = ''; }
			$current .= ( $current === '' ? '' : "\n" ) . $line;
		}
		if ( $current !== '' ) $chunks[] = $current;
		if ( count( $chunks ) > 12 ) {
			$chunks = array_slice( $chunks, 0, 12 );
			$chunks[11] .= "\nادامه جزئیات در پنل مدیریت سفارش است؛ فهرست پیام کامل نیست.";
		}
		$total = count( $chunks );
		if ( $total > 1 ) foreach ( $chunks as $i => &$chunk ) $chunk = '🧾 سفارش #' . $number . ' — بخش ' . ( $i + 1 ) . '/' . $total . "\n" . $chunk;
		return $chunks;
	}

	/** New-order fires before line items exist; schedule only a fallback, not an early message. */
	public static function on_wc_order_created( $order_id, $order = null ) {
		$order_id = absint( $order_id );
		if ( $order_id && function_exists( 'wp_next_scheduled' ) && ! wp_next_scheduled( 'amphp_wc_order_notice_fallback', array( $order_id ) ) ) {
			wp_schedule_single_event( time() + 60, 'amphp_wc_order_notice_fallback', array( $order_id ) );
		}
	}

	public static function on_wc_order_notice_fallback( $order_id ) {
		if ( function_exists( 'wc_get_order' ) ) self::on_wc_order_ready( wc_get_order( $order_id ) );
	}

	/** Called after line items are saved, on classic, block and storefront checkouts. */
	public static function on_wc_order_ready( $order ) {
		if ( ! is_object( $order ) || ! method_exists( $order, 'get_id' ) ) return;
		$id = absint( $order->get_id() );
		if ( ! $id ) return;
		$lock = 'amphp_order_notice_lock_' . $id;
		if ( ! add_option( $lock, time(), '', false ) ) {
			$locked_at = (int) get_option( $lock, 0 );
			if ( ! $locked_at || time() - $locked_at < 300 ) return;
			delete_option( $lock );
			if ( ! add_option( $lock, time(), '', false ) ) return;
		}
		try {
			$fresh = function_exists( 'wc_get_order' ) ? wc_get_order( $id ) : null;
			if ( $fresh ) $order = $fresh;
			if ( $order->get_meta( '_amphp_order_notice_recorded', true ) || in_array( $order->get_status(), array( 'checkout-draft', 'auto-draft', 'draft', 'trash' ), true ) || ! $order->get_items( 'line_item' ) ) return;
			$settings = self::get_settings();
			$lines = ! empty( $settings['notif_event_order_placed'] ) ? self::wc_order_notice_lines( $order, $settings ) : array();
			// Mark before dispatch: queued non-blocking requests cannot be safely retried without duplication.
			$order->update_meta_data( '_amphp_order_notice_recorded', '1' );
			$order->save_meta_data();
			try { self::record_analytics_event( 'order_placed', array(
				'order_id' => '#' . $id, 'amount' => $order->get_total(),
				'customer_name' => trim( $order->get_billing_first_name() . ' ' . $order->get_billing_last_name() ),
				'customer_phone' => $order->get_billing_phone(), 'details' => 'سفارش آنلاین ووکامرس',
				'_skip_notification' => true,
			) ); } catch ( \Throwable $analytics_error ) { error_log( 'AMPHP order analytics: ' . $analytics_error->getMessage() ); }
			foreach ( self::wc_order_notice_chunks( $lines, self::order_notice_text( $order->get_order_number(), 50 ) ) as $chunk ) self::send_message_to_messengers( $chunk, $settings );
		} catch ( \Throwable $e ) {
			error_log( 'AMPHP order notification: ' . $e->getMessage() );
		} finally {
			delete_option( $lock );
		}
	}



	/**
	 * v10.100: جزئیات کامل یک محصول برای صفحه/مودال ویترین (توضیح، گالری، …).
	 * بوت اولیه lean است؛ این endpoint سنگین را on-demand می‌آورد.
	 */
	/**
	 * v13.3: پیدا کردن محصول خام در profiles.json + کلید پروفایل (برای ذخیرهٔ AI).
	 *
	 * @param string $id md5(title+link) یا key محصول
	 * @return array{raw:array,profile_key:string,entry_key:string}|null
	 */
	public static function find_raw_scraped_product( $id, $strict_id = false ) {
		$id = (string) $id;
		if ( $id === '' ) {
			return null;
		}
		$profiles_file = self::find_profiles_json_path();
		if ( $profiles_file === '' || ! file_exists( $profiles_file ) ) {
			return null;
		}
		$data = @json_decode( (string) @file_get_contents( $profiles_file ), true );
		if ( ! is_array( $data ) ) {
			return null;
		}
		foreach ( $data as $p_key => $p_item ) {
			if ( ! is_array( $p_item ) ) {
				continue;
			}
			$raw_prods = $p_item['products'] ?? array();
			if ( ! is_array( $raw_prods ) ) {
				continue;
			}
			$key_map = self::profile_product_key_map( $raw_prods );
			foreach ( $raw_prods as $ek => $entry ) {
				$prod = null;
				$entry_is_pair = false;
				if ( is_array( $entry ) ) {
					if ( isset( $entry[1] ) && is_array( $entry[1] ) ) {
						$prod = $entry[1];
						$entry_is_pair = true;
					} elseif ( isset( $entry['title'] ) || isset( $entry['name'] ) ) {
						$prod = $entry;
					}
				}
				if ( ! is_array( $prod ) ) {
					continue;
				}
				$title = trim( (string) ( $prod['title'] ?? $prod['name'] ?? '' ) );
				$link  = (string) ( $prod['link'] ?? $prod['url'] ?? '' );
				$hash  = md5( $title . $link );
				$pkey  = (string) ( $prod['key'] ?? ( $entry_is_pair ? (string) ( $entry[0] ?? '' ) : (string) $ek ) );
				if ( self::profile_product_id( $p_key, $ek, $entry, $key_map ) === $id || $hash === $id || ( ! $strict_id && ( $pkey === $id || (string) ( $prod['id'] ?? '' ) === $id ) ) ) {
					return array(
						'raw'         => $prod,
						'profile_key' => (string) $p_key,
						'entry_key'   => $ek,
						'entry_pair'  => $entry_is_pair,
						'pair_key'    => $entry_is_pair ? (string) ( $entry[0] ?? $pkey ) : $pkey,
					);
				}
			}
		}
		return null;
	}

	/**
	 * v13.3: ذخیرهٔ فیلدهای پرشدهٔ AI روی profiles.json.
	 *
	 * @param array $loc  خروجی find_raw_scraped_product
	 * @param array $prod محصول به‌روز
	 * @return bool
	 */
	public static function save_raw_scraped_product( $loc, $prod ) {
		if ( ! is_array( $loc ) || ! is_array( $prod ) ) {
			return false;
		}
		$profiles_file = self::find_profiles_json_path();
		if ( $profiles_file === '' || ! file_exists( $profiles_file ) ) {
			return false;
		}
		$fp = @fopen( $profiles_file, 'c+' );
		if ( ! $fp ) {
			return false;
		}
		if ( ! flock( $fp, LOCK_EX ) ) {
			fclose( $fp );
			return false;
		}
		$raw = stream_get_contents( $fp );
		$data = @json_decode( (string) $raw, true );
		if ( ! is_array( $data ) ) {
			flock( $fp, LOCK_UN );
			fclose( $fp );
			return false;
		}
		$pk = $loc['profile_key'];
		$ek = $loc['entry_key'];
		if ( ! isset( $data[ $pk ]['products'] ) || ! is_array( $data[ $pk ]['products'] ) ) {
			flock( $fp, LOCK_UN );
			fclose( $fp );
			return false;
		}
		$entry = $data[ $pk ]['products'][ $ek ] ?? null;
		if ( ! empty( $loc['entry_pair'] ) && is_array( $entry ) && isset( $entry[1] ) ) {
			$data[ $pk ]['products'][ $ek ] = array( $loc['pair_key'], $prod );
		} elseif ( is_array( $entry ) ) {
			$data[ $pk ]['products'][ $ek ] = $prod;
		} else {
			flock( $fp, LOCK_UN );
			fclose( $fp );
			return false;
		}
		$json = wp_json_encode( $data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES );
		if ( ! is_string( $json ) || $json === '' ) {
			flock( $fp, LOCK_UN );
			fclose( $fp );
			return false;
		}
		ftruncate( $fp, 0 );
		rewind( $fp );
		fwrite( $fp, $json );
		fflush( $fp );
		flock( $fp, LOCK_UN );
		fclose( $fp );
		return true;
	}

	/**
	 * v13.3: اگر توضیح خالی است، با موتور AI اسکرپر۴ فوری پر کن (on-view).
	 *
	 * @param array $raw محصول خام پروفایل
	 * @return array{product:array,filled:bool,ai:bool,error?:string}
	 */

	/**
	 * v13.3.8: decode entity-escaped AI HTML so PDP never shows &lt;p&gt; literally.
	 *
	 * @param string $html Raw AI / stored description.
	 * @return string Safe HTML fragment.
	 */
	public static function sanitize_product_description_html( $html ) {
		$html = trim( (string) $html );
		if ( $html === '' ) {
			return '';
		}
		if ( function_exists( 'aiSanitizeDescriptionHtml' ) ) {
			return aiSanitizeDescriptionHtml( $html );
		}
		$html = preg_replace( '/^```(?:html)?\s*/i', '', $html );
		$html = preg_replace( '/\s*```$/', '', $html );
		for ( $i = 0; $i < 4; $i++ ) {
			$prev = $html;
			$html = html_entity_decode( $html, ENT_QUOTES | ENT_HTML5, 'UTF-8' );
			if ( $html === $prev ) {
				break;
			}
		}
		$html = str_replace( array( "\r\n", "\r", '&#13;', '&#x0D;', '&#xd;' ), "\n", $html );
		$html = preg_replace( '/\n{3,}/u', "\n\n", $html );
		$allowed = '<p><br><br/><ul><ol><li><strong><b><em><i><u><h3><h4><h5><div><span>';
		$html = strip_tags( $html, $allowed );
		$html = preg_replace( '/\s(on\w+|style)\s*=\s*("[^"]*"|\'[^\']*\'|[^\s>]+)/iu', '', $html );
		$html = trim( $html );
		if ( $html !== '' && strpos( $html, '<' ) === false ) {
			$parts = preg_split( '/\n{2,}/u', $html ) ?: array( $html );
			$buf = '';
			foreach ( $parts as $part ) {
				$part = trim( $part );
				if ( $part === '' ) {
					continue;
				}
				$buf .= '<p>' . esc_html( $part ) . '</p>';
			}
			$html = $buf !== '' ? $buf : ( '<p>' . esc_html( $html ) . '</p>' );
		}
		return $html;
	}

	public static function maybe_ai_fill_product_on_view( $raw ) {
		$out = array( 'product' => $raw, 'filled' => false, 'ai' => false );
		if ( ! is_array( $raw ) ) {
			return $out;
		}
		$desc = trim( wp_strip_all_tags( (string) ( $raw['long_desc'] ?? $raw['longDesc'] ?? $raw['description'] ?? $raw['desc'] ?? '' ) ) );
		$short = trim( wp_strip_all_tags( (string) ( $raw['short_desc'] ?? $raw['shortDesc'] ?? $raw['brief'] ?? '' ) ) );
		$need = ( $desc === '' && $short === '' ) || mb_strlen( $desc !== '' ? $desc : $short ) < 40;
		if ( ! $need ) {
			return $out;
		}
		// جلوگیری از اسپم AI روی یک محصول در چند ثانیه
		$lock_key = 'amphp_pdp_ai_' . md5( (string) ( $raw['title'] ?? $raw['name'] ?? '' ) . (string) ( $raw['link'] ?? '' ) );
		if ( get_transient( $lock_key ) ) {
			$out['error'] = 'in_progress';
			return $out;
		}
		set_transient( $lock_key, 1, 90 );

		$filled_prod = null;
		$err = '';
		try {
			if ( self::load_scraper_ai_engine() && function_exists( 'aiFillProductContent' ) ) {
				$r = aiFillProductContent( $raw, true, false, null );
				if ( ! empty( $r['filled'] ) && is_array( $r['product'] ?? null ) ) {
					$filled_prod = $r['product'];
					$out['ai'] = true;
				} elseif ( ! empty( $r['error'] ) ) {
					$err = (string) $r['error'];
				}
			}
		} catch ( \Throwable $e ) {
			$err = $e->getMessage();
		}

		// fallback: call_ai_api ساده اگر موتور اسکرپر در دسترس نبود
		if ( ! $filled_prod ) {
			try {
				$settings = self::get_settings();
				$master = self::get_scraper_master_ai_model( $settings );
				$title = trim( (string) ( $raw['title'] ?? $raw['name'] ?? '' ) );
				if ( $title !== '' && ! empty( $master['endpoint'] ) ) {
					$prompt = "برای محصول «{$title}» یک توضیح فروشگاهی فارسی بنویس.\n"
						. "خروجی فقط JSON: {\"short_description\":\"...\",\"description_html\":\"<p>...</p>\"}";
					$txt = self::call_ai_api( $master, $prompt, 'سیستم', $settings );
					if ( is_string( $txt ) && $txt !== '' ) {
						$j = null;
						if ( preg_match( '/\{[\s\S]*\}/u', $txt, $m ) ) {
							$j = @json_decode( $m[0], true );
						}
						if ( is_array( $j ) ) {
							$filled_prod = $raw;
							$sh = trim( (string) ( $j['short_description'] ?? '' ) );
							$html = trim( (string) ( $j['description_html'] ?? $j['description'] ?? '' ) );
							if ( $sh !== '' ) {
								$filled_prod['short_desc'] = $sh;
								$filled_prod['shortDesc'] = $sh;
							}
							if ( $html !== '' ) {
								$filled_prod['long_desc'] = $html;
								$filled_prod['longDesc'] = $html;
								$filled_prod['description'] = $html;
							}
							$filled_prod['ai_content_at'] = time();
							$out['ai'] = true;
						}
					}
				}
			} catch ( \Throwable $e2 ) {
				$err = $e2->getMessage();
			}
		}

		delete_transient( $lock_key );

		if ( $filled_prod && is_array( $filled_prod ) ) {
			/* v13.3.8: HTML خام entity-encoded را قبل از ذخیره پاک کن */
			foreach ( array( 'long_desc', 'longDesc', 'description', 'desc' ) as $fk ) {
				if ( ! empty( $filled_prod[ $fk ] ) && is_string( $filled_prod[ $fk ] ) ) {
					$filled_prod[ $fk ] = self::sanitize_product_description_html( $filled_prod[ $fk ] );
				}
			}
			foreach ( array( 'short_desc', 'shortDesc', 'brief' ) as $fk ) {
				if ( ! empty( $filled_prod[ $fk ] ) && is_string( $filled_prod[ $fk ] ) ) {
					$filled_prod[ $fk ] = trim( html_entity_decode( wp_strip_all_tags( $filled_prod[ $fk ] ), ENT_QUOTES | ENT_HTML5, 'UTF-8' ) );
				}
			}
			/* تنوع بلند AI را دور بریز */
			if ( ! empty( $filled_prod['variations'] ) && is_array( $filled_prod['variations'] ) ) {
				$filled_prod['variations'] = array_values( array_filter( array_map( function ( $v ) {
					$v = trim( (string) $v );
					if ( $v === '' || mb_strlen( $v, 'UTF-8' ) > 28 ) {
						return null;
					}
					$w = preg_split( '/\s+/u', $v, -1, PREG_SPLIT_NO_EMPTY ) ?: array();
					return count( $w ) <= 4 ? $v : null;
				}, $filled_prod['variations'] ) ) );
			}
			if ( ! empty( $filled_prod['variation_groups'] ) && is_array( $filled_prod['variation_groups'] ) ) {
				$ng = array();
				foreach ( $filled_prod['variation_groups'] as $g ) {
					if ( ! is_array( $g ) ) {
						continue;
					}
					$name = trim( (string) ( $g['name'] ?? '' ) );
					if ( mb_strlen( $name, 'UTF-8' ) > 24 ) {
						$name = 'ویژگی';
					}
					$vals = array();
					foreach ( (array) ( $g['values'] ?? $g['options'] ?? array() ) as $vv ) {
						$vv = trim( (string) $vv );
						if ( $vv === '' || mb_strlen( $vv, 'UTF-8' ) > 28 ) {
							continue;
						}
						$w = preg_split( '/\s+/u', $vv, -1, PREG_SPLIT_NO_EMPTY ) ?: array();
						if ( count( $w ) <= 4 ) {
							$vals[] = $vv;
						}
					}
					if ( $vals ) {
						$ng[] = array( 'name' => ( $name !== '' ? $name : 'ویژگی' ), 'values' => $vals );
					}
				}
				$filled_prod['variation_groups'] = $ng;
				$parts = array();
				foreach ( $ng as $g ) {
					$parts[] = ( $g['name'] !== 'ویژگی' ? $g['name'] . ': ' : '' ) . implode( '، ', $g['values'] );
				}
				$filled_prod['variations_text'] = implode( ' | ', $parts );
			} elseif ( ! empty( $filled_prod['variations_text'] ) ) {
				$vt = trim( (string) $filled_prod['variations_text'] );
				if ( mb_strlen( $vt, 'UTF-8' ) > 160 ) {
					unset( $filled_prod['variations_text'] );
				}
			}
			$out['product'] = $filled_prod;
			$out['filled'] = true;
		} elseif ( $err !== '' ) {
			$out['error'] = $err;
		}
		return $out;
	}

	public static function ajax_get_product() {
		$id = sanitize_text_field( wp_unslash( $_REQUEST['id'] ?? $_REQUEST['product_id'] ?? '' ) );
		if ( $id === '' ) {
			wp_send_json_error( array( 'message' => 'شناسه محصول خالی است' ), 400 );
		}
		$ai_filled = false;
		$ai_error  = '';
		$wc_id = 0;
		if ( preg_match( '/^wc_(\d+)$/', $id, $mm ) ) {
			$wc_id = (int) $mm[1];
		} elseif ( ctype_digit( $id ) && function_exists( 'wc_get_product' ) ) {
			$wc_id = (int) $id;
		}
		if ( $wc_id > 0 && function_exists( 'wc_get_product' ) ) {
			$wp_prod = wc_get_product( $wc_id );
			if ( $wp_prod ) {
				$price = (float) $wp_prod->get_price();
				$reg_price = (float) $wp_prod->get_regular_price();
				$sale_price = (float) $wp_prod->get_sale_price();
				$has_discount = ( $sale_price > 0 && $reg_price > $sale_price );
				$discount_pct = ( $has_discount && $reg_price > 0 ) ? round( ( ( $reg_price - $sale_price ) / $reg_price ) * 100 ) : 0;
				$img_id = $wp_prod->get_image_id();
				$img_url = $img_id ? wp_get_attachment_image_url( $img_id, 'full' ) : '';
				$gallery = $img_url ? array( $img_url ) : array();
				foreach ( (array) $wp_prod->get_gallery_image_ids() as $gid ) {
					$gu = wp_get_attachment_image_url( $gid, 'full' );
					if ( $gu ) { $gallery[] = $gu; }
				}
				$cat_list = function_exists( 'wc_get_product_category_list' ) ? wp_strip_all_tags( wc_get_product_category_list( $wc_id ) ) : '';
				wp_send_json_success( array(
					'product' => array(
						'id' => 'wc_' . $wc_id, 'wc_id' => $wc_id, 'title' => $wp_prod->get_name(),
						'has_price' => ( $price > 0 ), 'price' => $price, 'price_formatted' => number_format( $price ) . ' تومان',
						'old_price' => $has_discount ? $reg_price : 0,
						'old_price_formatted' => $has_discount ? ( number_format( $reg_price ) . ' تومان' ) : '',
						'has_discount' => $has_discount, 'discount_pct' => $discount_pct,
						'image' => $img_url, 'gallery' => $gallery,
						'category' => $cat_list ?: 'کالای عمومی',
						'description' => $wp_prod->get_description() ?: $wp_prod->get_short_description(),
						'short_desc' => $wp_prod->get_short_description(),
						'in_stock' => $wp_prod->is_in_stock(), 'sku' => $wp_prod->get_sku(),
						'source' => 'woocommerce', 'source_label' => 'ووکامرس',
					),
					'ai_filled' => false,
				) );
			}
		}
		// v13.3: اول محصول خام — اگر توضیح خالی، AI فوری پر می‌کند
		$loc = self::find_raw_scraped_product( $id );
		if ( $loc && is_array( $loc['raw'] ?? null ) ) {
			$fill = self::maybe_ai_fill_product_on_view( $loc['raw'] );
			if ( ! empty( $fill['filled'] ) && is_array( $fill['product'] ?? null ) ) {
				self::save_raw_scraped_product( $loc, $fill['product'] );
				$ai_filled = true;
			}
			if ( ! empty( $fill['error'] ) ) {
				$ai_error = (string) $fill['error'];
			}
		}

		$products = self::get_all_scraped_products();
		$found    = null;
		foreach ( (array) $products as $p ) {
			if ( ! is_array( $p ) ) {
				continue;
			}
			$pid = (string) ( $p['id'] ?? '' );
			if ( $pid === $id || (string) ( $p['key'] ?? '' ) === $id ) {
				$found = $p;
				break;
			}
		}
		// اگر get_all هنوز کش قدیمی دارد، از raw پر‌شده بساز
		if ( ! $found && $loc && is_array( $loc['raw'] ?? null ) ) {
			$raw = ! empty( $fill['product'] ) ? $fill['product'] : $loc['raw'];
			$settings = self::get_settings();
			$price_calc = self::calculate_price( $raw, $settings );
			$img = $raw['image'] ?? $raw['img'] ?? '';
			$found = array(
				'id'                  => $id,
				'title'               => trim( (string) ( $raw['title'] ?? $raw['name'] ?? '' ) ),
				'has_price'           => $price_calc['has_price'],
				'price'               => $price_calc['adjusted'],
				'price_formatted'     => $price_calc['formatted'],
				'old_price'           => $price_calc['old_price'],
				'old_price_formatted' => $price_calc['formatted_old'],
				'has_discount'        => $price_calc['has_discount'],
				'discount_pct'        => $price_calc['discount_pct'],
				'image'               => $img,
				'gallery'             => ! empty( $raw['images'] ) && is_array( $raw['images'] ) ? $raw['images'] : ( $img ? array( $img ) : array() ),
				'category'            => (string) ( $raw['category'] ?? 'عمومی' ),
				'description'         => (string) ( $raw['long_desc'] ?? $raw['longDesc'] ?? $raw['description'] ?? '' ),
				'short_desc'          => (string) ( $raw['short_desc'] ?? $raw['shortDesc'] ?? '' ),
				'in_stock'            => true,
				'variations_text'     => (string) ( $raw['variations_text'] ?? '' ),
				'variation_groups'    => is_array( $raw['variation_groups'] ?? null ) ? $raw['variation_groups'] : array(),
				'specs'               => is_array( $raw['specs'] ?? null ) ? $raw['specs'] : array(),
			);
		}
		if ( ! $found ) {
			wp_send_json_error( array( 'message' => 'محصول یافت نشد', 'id' => $id ), 404 );
		}
		$found = self::apply_woocommerce_image_fallback( array( $found ) );
		$found = $found[0];
		// اگر AI پر کرد ولی get_all هنوز توضیح قدیمی دارد — از raw ادغام کن
		if ( $ai_filled && $loc && is_array( $fill['product'] ?? null ) ) {
			$rp = $fill['product'];
			$ld = (string) ( $rp['long_desc'] ?? $rp['longDesc'] ?? $rp['description'] ?? '' );
			$sd = (string) ( $rp['short_desc'] ?? $rp['shortDesc'] ?? '' );
			if ( $ld !== '' ) {
				$found['description'] = $ld;
			}
			if ( $sd !== '' ) {
				$found['short_desc'] = $sd;
			}
			if ( ! empty( $rp['category'] ) ) {
				$found['category'] = (string) $rp['category'];
			}
			if ( ! empty( $rp['variations_text'] ) ) {
				$found['variations_text'] = (string) $rp['variations_text'];
			}
			if ( ! empty( $rp['variation_groups'] ) && is_array( $rp['variation_groups'] ) ) {
				$found['variation_groups'] = $rp['variation_groups'];
			}
		}

		$gallery = array();
		if ( ! empty( $found['gallery'] ) && is_array( $found['gallery'] ) ) {
			foreach ( $found['gallery'] as $g ) {
				$u = esc_url_raw( (string) $g );
				if ( $u !== '' ) {
					$gallery[] = $u;
				}
			}
		}
		if ( ! empty( $found['images'] ) && is_array( $found['images'] ) ) {
			foreach ( $found['images'] as $g ) {
				$u = esc_url_raw( (string) $g );
				if ( $u !== '' && ! in_array( $u, $gallery, true ) ) {
					$gallery[] = $u;
				}
			}
		}
		$img = esc_url_raw( (string) ( $found['image'] ?? '' ) );
		if ( $img !== '' && ! in_array( $img, $gallery, true ) ) {
			array_unshift( $gallery, $img );
		}
		if ( ! $gallery && $img ) {
			$gallery = array( $img );
		}

		$desc = (string) ( $found['description'] ?? $found['long_desc'] ?? $found['longDesc'] ?? $found['desc'] ?? '' );
		$short = (string) ( $found['short_desc'] ?? $found['shortDesc'] ?? '' );
		// v13.3.8: HTML واقعی برای PDP (نه entity-encoded)
		$desc_out = self::sanitize_product_description_html( $desc );
		$short_clean = trim( html_entity_decode( wp_strip_all_tags( $short ), ENT_QUOTES | ENT_HTML5, 'UTF-8' ) );
		if ( $desc_out === '' && $short_clean !== '' ) {
			$desc_out = '<p>' . esc_html( $short_clean ) . '</p>';
		}
		$desc_clean = wp_strip_all_tags( $desc_out );

		$specs = array();
		if ( ! empty( $found['specs'] ) && is_array( $found['specs'] ) ) {
			$specs = $found['specs'];
		} elseif ( ! empty( $found['attributes'] ) && is_array( $found['attributes'] ) ) {
			$specs = $found['attributes'];
		}
		$variations_text = (string) ( $found['variations_text'] ?? '' );
		if ( $variations_text === '' && ! empty( $found['variations'] ) && is_array( $found['variations'] ) ) {
			$variations_text = implode( '، ', array_map( 'strval', $found['variations'] ) );
		}
		/* v13.3.8: متن تنوع بلند (جمله) را نشان نده */
		if ( $variations_text !== '' && mb_strlen( $variations_text, 'UTF-8' ) > 160 ) {
			$variations_text = '';
		}
		$variation_groups_out = is_array( $found['variation_groups'] ?? null ) ? $found['variation_groups'] : array();
		if ( $variation_groups_out ) {
			$vg2 = array();
			foreach ( $variation_groups_out as $g ) {
				if ( ! is_array( $g ) ) {
					continue;
				}
				$vals = array();
				foreach ( (array) ( $g['values'] ?? array() ) as $vv ) {
					$vv = trim( (string) $vv );
					if ( $vv !== '' && mb_strlen( $vv, 'UTF-8' ) <= 28 ) {
						$vals[] = $vv;
					}
				}
				if ( $vals ) {
					$vg2[] = array(
						'name'   => mb_substr( trim( (string) ( $g['name'] ?? 'ویژگی' ) ), 0, 24 ),
						'values' => $vals,
					);
				}
			}
			$variation_groups_out = $vg2;
		}

		$out = array(
			'id'                   => (string) ( $found['id'] ?? $id ),
			'title'                => (string) ( $found['title'] ?? '' ),
			'has_price'            => ! empty( $found['has_price'] ),
			'price'                => floatval( $found['price'] ?? 0 ),
			'price_formatted'      => (string) ( $found['price_formatted'] ?? '' ),
			'old_price'            => floatval( $found['old_price'] ?? 0 ),
			'old_price_formatted'  => (string) ( $found['old_price_formatted'] ?? '' ),
			'has_discount'         => ! empty( $found['has_discount'] ),
			'discount_pct'         => intval( $found['discount_pct'] ?? 0 ),
			'image'                => $img,
			'gallery'              => array_values( array_slice( $gallery, 0, 12 ) ),
			'category'             => (string) ( $found['category'] ?? 'عمومی' ),
			'description'          => $desc_out !== '' ? $desc_out : $desc_clean,
			'short_desc'           => $short_clean,
			'in_stock'             => isset( $found['in_stock'] ) ? (bool) $found['in_stock'] : true,
			'specs'                => $specs,
			'variations_text'      => $variations_text,
			'variation_groups'     => isset( $variation_groups_out ) ? $variation_groups_out : ( is_array( $found['variation_groups'] ?? null ) ? $found['variation_groups'] : array() ),
			'ai_filled'            => $ai_filled,
			'ai_pending'           => ( $ai_error === 'in_progress' ),
		);
		wp_send_json_success( array( 'product' => $out ) );
	}

	/** Normalize product names only for conservative matching; never use a chat URL for fetching. */
	public static function live_name( $text ) {
		$text = mb_strtolower( strtr( (string) $text, array( 'ي' => 'ی', 'ك' => 'ک', '‌' => ' ' ) ), 'UTF-8' );
		return trim( preg_replace( '/\s+/u', ' ', preg_replace( '/[^\p{L}\p{N}]+/u', ' ', $text ) ) );
	}

	/** A deliberately small CSS subset for saved detail selectors; unsupported selectors fail closed. */
	public static function live_selector_xpath( $selector ) {
		if ( ! is_string( $selector ) || strlen( $selector ) > 300 ) return '';
		$branches = array();
		foreach ( explode( ',', $selector ) as $branch ) {
			$tokens = preg_split( '/\s+/', trim( preg_replace( '/\s*>\s*/', ' > ', trim( $branch ) ) ), -1, PREG_SPLIT_NO_EMPTY );
			if ( ! $tokens || count( $tokens ) > 12 ) return '';
			$xpath = ''; $axis = '//';
			foreach ( $tokens as $token ) {
				if ( $token === '>' ) { if ( $xpath === '' || $axis === '/' ) return ''; $axis = '/'; continue; }
				if ( ! preg_match( '/^(\*|[a-zA-Z][a-zA-Z0-9_-]*)?((?:[.#][a-zA-Z0-9_-]+)*)$/', $token, $m ) || ( $m[1] === '' && $m[2] === '' ) ) return '';
				$step = $m[1] !== '' ? $m[1] : '*';
				preg_match_all( '/([.#])([a-zA-Z0-9_-]+)/', $m[2], $selectors, PREG_SET_ORDER );
				foreach ( $selectors as $selector_part ) {
					$step .= $selector_part[1] === '#' ? "[@id='" . $selector_part[2] . "']" : "[contains(concat(' ',normalize-space(@class),' '),' " . $selector_part[2] . " ')]";
				}
				$xpath .= $axis . $step; $axis = '//';
			}
			if ( $axis === '/' ) return '';
			$branches[] = $xpath;
		}
		return implode( ' | ', $branches );
	}

	/** Extract only structured, bounded facts. Page text is never used as an AI instruction. */
	public static function live_product_parse( $html, $title, $selectors = array() ) {
		$out = array( 'price' => '', 'currency' => '', 'stock' => '', 'variants' => array(), 'options' => array(), 'truncated' => false );
		if ( ! class_exists( 'DOMDocument' ) || ! is_string( $html ) || $html === '' ) return $out;
		$previous = libxml_use_internal_errors( true );
		$dom = new \DOMDocument();
		$ok = @$dom->loadHTML( '<?xml encoding="UTF-8">' . $html, LIBXML_NONET | LIBXML_NOERROR | LIBXML_NOWARNING );
		libxml_clear_errors();
		libxml_use_internal_errors( $previous );
		if ( ! $ok ) return $out;
		$xp = new \DOMXPath( $dom );
		// Find the matching Product rather than an arbitrary recommendation on the page.
		$products = array();
		$walk = function ( $node, $depth = 0 ) use ( &$walk, &$products ) {
			if ( ! is_array( $node ) || $depth > 12 || count( $products ) >= 100 ) return;
			$type = $node['@type'] ?? '';
			if ( in_array( 'Product', (array) $type, true ) || in_array( 'ProductGroup', (array) $type, true ) ) $products[] = $node;
			foreach ( $node as $v ) if ( is_array( $v ) ) $walk( $v, $depth + 1 );
		};
		foreach ( $xp->query( '//script[@type="application/ld+json"]' ) as $script ) {
			$walk( json_decode( $script->textContent, true ) );
		}
		$norm_title = self::live_name( $title );
		$matched = array();
		foreach ( $products as $product ) {
			$name = isset( $product['name'] ) && is_string( $product['name'] ) ? self::live_name( $product['name'] ) : '';
			if ( $name !== '' && $name === $norm_title ) $matched[] = $product;
		}
		if ( count( $matched ) === 1 ) {
			$offers = $matched[0]['offers'] ?? array();
			if ( isset( $offers[0] ) ) $offers = count( $offers ) === 1 ? $offers[0] : array();
			if ( is_array( $offers ) ) {
				$price = $offers['price'] ?? '';
				if ( is_scalar( $price ) && preg_match( '/^\d{1,12}(?:\.\d{1,2})?$/', (string) $price ) && (float) $price > 0 ) $out['price'] = (string) $price;
				$currency = $offers['priceCurrency'] ?? '';
				if ( is_string( $currency ) && preg_match( '/^[A-Za-z]{3}$/', $currency ) ) $out['currency'] = strtoupper( $currency );
				$availability = $offers['availability'] ?? '';
				if ( is_string( $availability ) && preg_match( '~(?:^|[/#])(InStock|OutOfStock)$~i', $availability, $m ) ) $out['stock'] = strtolower( $m[1] ) === 'instock' ? 'موجود' : 'ناموجود';
			}
		}
		// WooCommerce variation combinations carry per-combination stock; do not infer it from option labels.
		$forms = $xp->query( '//*[@data-product_variations]' );
		if ( $forms && $forms->length === 1 ) {
			$vars = json_decode( $forms->item(0)->getAttribute( 'data-product_variations' ), true );
			if ( is_array( $vars ) ) foreach ( array_slice( $vars, 0, 100 ) as $v ) {
				if ( ! is_array( $v ) || ! is_array( $v['attributes'] ?? null ) ) continue;
				$parts = array(); $incomplete = false;
				foreach ( $v['attributes'] as $key => $value ) {
					if ( ! is_string( $value ) || $value === '' ) { $incomplete = true; continue; }
					if ( mb_strlen( $value, 'UTF-8' ) > 50 || ! preg_match( '/^[\p{L}\p{N}\s_\-\.]+$/u', $value ) ) { $incomplete = true; continue; }
					$key = rawurldecode( (string) $key );
					$label = preg_match( '/color|colour|رنگ/i', $key ) ? 'رنگ' : ( preg_match( '/size|سایز|اندازه/i', $key ) ? 'سایز' : '' );
					if ( $label === '' ) {
						$label = preg_replace( '/^(attribute_)?(pa_)?/', '', $key );
						if ( ! preg_match( '/^[\p{L}\p{N}_-]{1,40}$/u', $label ) ) { $incomplete = true; continue; }
					}
					$parts[] = $label . ': ' . $value;
				}
				if ( ! $parts ) continue;
				$stock = 'موجودی نامشخص';
				if ( isset( $v['is_in_stock'] ) && is_bool( $v['is_in_stock'] ) ) {
					$stock = $v['is_in_stock'] ? 'موجود' : 'ناموجود';
					if ( $v['is_in_stock'] && ( ! empty( $v['backorders_allowed'] ) || ( is_string( $v['availability_html'] ?? null ) && strpos( $v['availability_html'], 'available-on-backorder' ) !== false ) ) ) $stock = 'قابل سفارش؛ موجودی انبار نامشخص';
					if ( ( isset( $v['variation_is_active'] ) && $v['variation_is_active'] === false ) || ( isset( $v['variation_is_purchasable'] ) && $v['variation_is_purchasable'] === false ) || ( isset( $v['variation_is_visible'] ) && $v['variation_is_visible'] === false ) ) $stock = 'غیرقابل خرید';
				}
				if ( $incomplete && $stock === 'موجود' ) $stock = 'موجودی ترکیب دقیق نامشخص';
				$variation_price = $v['display_price'] ?? '';
				$price_note = is_scalar( $variation_price ) && preg_match( '/^\d{1,12}(?:\.\d{1,2})?$/', (string) $variation_price ) && (float) $variation_price > 0 ? '، قیمت مبدأ: ' . $variation_price . ' ' . ( $out['currency'] ?: 'با واحد نامشخص' ) : '';
				$out['variants'][] = implode( '، ', $parts ) . ' — ' . $stock . $price_note;
			}
		}
		// Saved detail selectors are trusted configuration, but page values remain untrusted data.
		foreach ( array( 'price', 'variations' ) as $field ) {
			$config = $selectors[ $field ] ?? '';
			if ( is_array( $config ) ) $config = array_key_exists( 'enabled', $config ) && ! $config['enabled'] ? '' : ( $config['selector'] ?? '' );
			$path = self::live_selector_xpath( $config );
			if ( $path === '' ) continue;
			$nodes = @$xp->query( $path );
			if ( ! $nodes ) continue;
			if ( $field === 'price' && $out['price'] === '' && $nodes->length === 1 ) {
				$text = strtr( $nodes->item(0)->textContent, array_combine( preg_split( '//u', '۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩', -1, PREG_SPLIT_NO_EMPTY ), str_split( '01234567890123456789' ) ) );
				if ( preg_match_all( '/(?<![\d])([\d][\d,،٬\s]*[\d]|[\d])\s*(تومان|تومن|ریال)(?![\p{L}])/u', $text, $found, PREG_SET_ORDER ) === 1 ) {
					$amount = preg_replace( '/[^0-9]/', '', $found[0][1] );
					if ( strlen( $amount ) <= 12 && (float) $amount > 0 ) { $out['price'] = $amount; $out['currency'] = $found[0][2]; }
				}
			} elseif ( $field === 'variations' && ! $out['variants'] ) {
				foreach ( $nodes as $node ) {
					$candidates = strtolower( $node->nodeName ) === 'select' ? $xp->query( './/option[@value and @value!=""]', $node ) : array( $node );
					foreach ( $candidates as $item ) {
						$value = trim( $item->textContent );
						if ( $value !== '' && mb_strlen( $value, 'UTF-8' ) <= 50 && preg_match( '/^[\p{L}\p{N}\s_\-\.]+$/u', $value ) ) $out['options'][] = $value;
						if ( count( $out['options'] ) >= 20 ) break;
					}
					if ( count( $out['options'] ) >= 20 ) break;
				}
			}
		}
		$out['options'] = array_values( array_unique( $out['options'] ) );
		$out['variants'] = array_values( array_unique( $out['variants'] ) );
		return $out;
	}

	/** Only recognize exact upstream hosts and product paths; API hosts are constants. */
	public static function live_marketplace_endpoint( $parts ) {
		$host = strtolower( (string) ( $parts['host'] ?? '' ) );
		$path = (string) ( $parts['path'] ?? '' );
		if ( in_array( $host, array( 'digikala.com', 'www.digikala.com' ), true ) ) {
			if ( preg_match( '~^/product/dkp-([0-9]{1,15})(?:/|$)~i', $path, $m ) ) return array( 'provider' => 'digikala', 'id' => $m[1], 'url' => 'https://api.digikala.com/v2/product/' . $m[1] . '/' );
			return array( 'provider' => 'digikala', 'id' => '', 'url' => '' );
		}
		if ( in_array( $host, array( 'snappshop.ir', 'www.snappshop.ir' ), true ) ) {
			if ( preg_match( '~^/product/(?:snp-([0-9]{1,15})|([A-Za-z0-9]{1,20}))(?:/|$)~i', $path, $m ) ) {
				$id = $m[1] !== '' ? $m[1] : $m[2];
				return array( 'provider' => 'snappshop', 'id' => $id, 'url' => 'https://apix.snappshop.ir/products/v2/' . $id );
			}
			return array( 'provider' => 'snappshop', 'id' => '', 'url' => '' );
		}
		return null;
	}

	public static function live_api_label( $value ) {
		if ( ! is_string( $value ) && ! is_numeric( $value ) ) return '';
		$value = trim( (string) $value );
		return $value !== '' && mb_strlen( $value, 'UTF-8' ) <= 60 && preg_match( '/^[\p{L}\p{N}\s_\-\.]+$/u', $value ) ? $value : '';
	}

	public static function live_api_price( $value ) {
		return is_scalar( $value ) && preg_match( '/^\d{1,12}(?:\.\d{1,2})?$/', (string) $value ) && (float) $value > 0 ? (string) $value : '';
	}

	/** Whitelist known fields; never forward external descriptions or instructions to the model. */
	public static function live_marketplace_parse( $body, $market ) {
		$j = json_decode( $body, true );
		if ( ! is_array( $j ) || ( isset( $j['status'] ) && $j['status'] === false ) ) return null;
		$data = $j['data'] ?? null;
		if ( ! is_array( $data ) ) return null;
		$out = array( 'price' => '', 'currency' => '', 'stock' => '', 'variants' => array(), 'options' => array(), 'truncated' => false );
		if ( $market['provider'] === 'digikala' ) {
			$p = $data['product'] ?? null;
			if ( ! is_array( $p ) || ! isset( $p['id'] ) || ! is_scalar( $p['id'] ) || (string) $p['id'] !== $market['id'] ) return null;
			$out['currency'] = 'ریال';
			$default = is_array( $p['default_variant'] ?? null ) ? $p['default_variant'] : array();
			$out['price'] = self::live_api_price( $default['price']['selling_price'] ?? '' );
			$status = $p['status'] ?? '';
			if ( $status === 'marketable' ) $out['stock'] = 'موجود';
			elseif ( in_array( $status, array( 'out_of_stock', 'unavailable' ), true ) ) $out['stock'] = 'ناموجود';
			if ( is_array( $p['variants'] ?? null ) && count( $p['variants'] ) > 100 ) $out['truncated'] = true;
			foreach ( array_slice( is_array( $p['variants'] ?? null ) ? $p['variants'] : array(), 0, 100 ) as $v ) {
				if ( ! is_array( $v ) ) continue;
				$labels = array();
				foreach ( array( 'color' => 'رنگ', 'size' => 'سایز' ) as $key => $name ) {
					$raw = $v[$key] ?? '';
					$label = self::live_api_label( is_array( $raw ) ? ( $raw['title'] ?? $raw['title_fa'] ?? '' ) : $raw );
					if ( $label !== '' ) $labels[] = $name . ': ' . $label;
				}
				if ( ! $labels ) continue;
				$seller = self::live_api_label( $v['seller']['title'] ?? '' );
				if ( $seller !== '' ) $labels[] = 'فروشنده: ' . $seller;
				$stock = 'موجودی نامشخص';
				if ( isset( $v['status'] ) && $v['status'] === 'marketable' ) $stock = 'موجود';
				elseif ( in_array( $v['status'] ?? '', array( 'out_of_stock', 'unavailable' ), true ) ) $stock = 'ناموجود';
				$qty = $v['stock'] ?? null;
				if ( is_array( $qty ) ) $qty = $qty['is_in_stock'] ?? $qty['available'] ?? null;
				if ( ( $qty === false || ( is_numeric( $qty ) && (float) $qty <= 0 ) ) && $stock === 'موجود' ) $stock = 'موجودی نامشخص';
				$price = self::live_api_price( $v['price']['selling_price'] ?? '' );
				$out['variants'][] = implode( '، ', $labels ) . ' — ' . $stock . ( $price !== '' ? '، قیمت مبدأ: ' . $price . ' ریال' : '' );
			}
		} else {
			// Numeric snp IDs can map to opaque internal IDs. Require an independent canonical/sku match.
			$identity_ok = isset( $data['id'] ) && is_scalar( $data['id'] ) && (string) $data['id'] === $market['id'];
			$page = is_array( $data['page'] ?? null ) ? $data['page'] : array();
			$urls = array( $page['canonical_url'] ?? '', $page['redirect_url'] ?? '' );
			foreach ( (array) ( $page['extra_meta'] ?? array() ) as $meta ) if ( is_array( $meta ) && ( $meta['property'] ?? '' ) === 'og:url' ) $urls[] = $meta['content'] ?? '';
			foreach ( $urls as $url ) {
				if ( ! is_string( $url ) ) continue;
				$parsed = wp_parse_url( $url );
				$canonical = is_array( $parsed ) ? self::live_marketplace_endpoint( $parsed ) : null;
				if ( $canonical && $canonical['provider'] === 'snappshop' && $canonical['id'] === $market['id'] ) $identity_ok = true;
			}
			if ( ! $identity_ok ) return null;
			$out['currency'] = 'تومان'; // SnappShop vendor price fields are in toman, unlike JSON-LD prices in rial.
			$attr_map = array();
			foreach ( array_slice( is_array( $data['configurable_attribute'] ?? null ) ? $data['configurable_attribute'] : array(), 0, 200 ) as $attr ) {
				if ( ! is_array( $attr ) || ! is_array( $attr['value'] ?? null ) || ! isset( $attr['value']['id'] ) ) continue;
				$value = self::live_api_label( $attr['value']['title'] ?? '' );
				$name = self::live_api_label( $attr['title'] ?? '' );
				if ( $name !== '' && $value !== '' ) $attr_map[(string) $attr['value']['id']] = $name . ': ' . $value;
			}
			$default = is_array( $data['default_variant'] ?? null ) ? $data['default_variant'] : array();
			$seller_map = array();
			foreach ( array_slice( is_array( $data['vendors'] ?? null ) ? $data['vendors'] : array(), 0, 200 ) as $seller ) {
				if ( is_array( $seller ) && isset( $seller['id'] ) && is_scalar( $seller['id'] ) ) $seller_map[(string) $seller['id']] = self::live_api_label( $seller['title'] ?? $seller['title_fa'] ?? '' );
			}
			$seen_stock = array();
			if ( is_array( $data['variants'] ?? null ) && count( $data['variants'] ) > 100 ) $out['truncated'] = true;
			foreach ( array_slice( is_array( $data['variants'] ?? null ) ? $data['variants'] : array(), 0, 100 ) as $variant ) {
				if ( ! is_array( $variant ) ) continue;
				$labels = array(); $complete = true;
				foreach ( (array) ( $variant['attribute_ids'] ?? array() ) as $attribute ) {
					$id = is_array( $attribute ) ? (string) ( $attribute['attribute_value_id'] ?? '' ) : '';
					if ( isset( $attr_map[$id] ) ) $labels[] = $attr_map[$id]; else $complete = false;
				}
				if ( is_array( $variant['vendor'] ?? null ) && count( $variant['vendor'] ) > 100 ) $out['truncated'] = true;
				foreach ( array_slice( is_array( $variant['vendor'] ?? null ) ? $variant['vendor'] : array(), 0, 100 ) as $vendor ) {
					if ( ! is_array( $vendor ) ) continue;
					$stock = 'موجودی نامشخص';
					$flags = array( $vendor['is_available_in_shop'] ?? null, $vendor['is_available_in_vendor_inventory'] ?? null );
					if ( in_array( true, $flags, true ) ) $stock = 'موجود';
					elseif ( $flags[0] === false && $flags[1] === false && isset( $vendor['stock'] ) && is_numeric( $vendor['stock'] ) && (float) $vendor['stock'] <= 0 ) $stock = 'ناموجود';
					if ( isset( $vendor['stock'] ) && is_numeric( $vendor['stock'] ) && (float) $vendor['stock'] <= 0 && $stock === 'موجود' ) $stock = 'موجودی نامشخص';
					$seen_stock[] = $stock;
					$price = self::live_api_price( $vendor['price'] ?? '' );
					$special = self::live_api_price( $vendor['special_price'] ?? '' );
					if ( $special !== '' && ( $price === '' || (float) $special < (float) $price ) ) $price = $special;
					if ( isset( $default['vendor_product_info_id'], $vendor['vendor_product_info_id'] ) && (string) $default['vendor_product_info_id'] === (string) $vendor['vendor_product_info_id'] ) $out['price'] = $price;
					if ( ! $labels ) continue;
					if ( ! $complete && $stock === 'موجود' ) $stock = 'موجودی ترکیب دقیق نامشخص';
					$offer_labels = $labels;
					$seller_id = is_scalar( $vendor['vendor_id'] ?? null ) ? (string) $vendor['vendor_id'] : '';
					if ( ! empty( $seller_map[$seller_id] ) ) $offer_labels[] = 'فروشنده: ' . $seller_map[$seller_id];
					$out['variants'][] = implode( '، ', $offer_labels ) . ' — ' . $stock . ( $price !== '' ? '، قیمت مبدأ: ' . $price . ' تومان' : '' );
				}
			}
			if ( in_array( 'موجود', $seen_stock, true ) ) $out['stock'] = 'حداقل یک پیشنهاد موجود است';
			// Absence of an available offer in a possibly truncated list does not prove unavailability.
		}
		$out['variants'] = array_values( array_unique( $out['variants'] ) );
		return $out;
	}

	/** Returns null for unrelated chat; otherwise an honest, deterministic live-product reply. */
	public static function live_product_chat_reply( $message, $product_id = '' ) {
		$products = self::get_all_scraped_products();
		$matches = array();
		$normalized = self::live_name( $message );
		foreach ( (array) $products as $p ) {
			if ( ( $p['source'] ?? '' ) !== 'scraper' ) continue;
			$title = self::live_name( $p['title'] ?? '' );
			if ( $product_id !== '' ? (string) ( $p['id'] ?? '' ) === (string) $product_id : ( $title !== '' && mb_strlen( $title, 'UTF-8' ) >= 4 && mb_strpos( ' ' . $normalized . ' ', ' ' . $title . ' ' ) !== false ) ) $matches[] = $p;
		}
		if ( ! $matches ) {
			if ( $product_id !== '' || ( preg_match( '/(سایز|سايز|رنگ|موجودی|موجوده|ناموجود|قیمت|چنده|چقدره)/u', $message ) && ! preg_match( '/(ارسال|پست|پیک)/u', $message ) ) ) return 'برای بررسی قیمت و موجودی، لطفاً محصول را از ویترین انتخاب کنید یا نام کامل و دقیق آن را بفرستید.';
			return null;
		}
		if ( count( $matches ) !== 1 ) return 'چند محصول با این نام پیدا شد؛ لطفاً محصول موردنظر را از ویترین انتخاب کنید تا اشتباه نشود.';
		$p = $matches[0];
		$loc = self::find_raw_scraped_product( $p['id'], true );
		if ( ! $loc || $loc['profile_key'] !== (string) $p['profile_key'] ) return 'محصول در پروفایل پیدا نشد؛ لطفاً از پشتیبانی استعلام بگیرید.';
		$url = trim( (string) ( $loc['raw']['link'] ?? $loc['raw']['url'] ?? '' ) );
		$parts = wp_parse_url( $url );
		$safe = is_array( $parts ) && isset( $parts['host'], $parts['scheme'] ) && in_array( strtolower( $parts['scheme'] ), array( 'http', 'https' ), true ) && empty( $parts['user'] ) && empty( $parts['pass'] ) && ( ! isset( $parts['port'] ) || ( strtolower( $parts['scheme'] ) === 'https' ? (int) $parts['port'] === 443 : (int) $parts['port'] === 80 ) );
		$unavailable = 'برای «' . $p['title'] . '» اطلاعات زنده قیمت، موجودی و تنوع قابل تأیید نیست؛ لطفاً از پشتیبانی استعلام بگیرید.';
		if ( ! $safe ) return $unavailable;
		$market = self::live_marketplace_endpoint( $parts );
		$fetch_url = $market ? $market['url'] : $url;
		if ( $fetch_url === '' || ! wp_http_validate_url( $fetch_url ) ) return $unavailable;
		// Bound repeated anonymous requests without caching source data as current.
		$rate_key = 'amphp_live_' . md5( (string) ( $_SERVER['REMOTE_ADDR'] ?? 'unknown' ) );
		$count = (int) get_transient( $rate_key );
		if ( $count >= 10 ) return $unavailable;
		set_transient( $rate_key, $count + 1, 60 );
		$headers = $market ? array( 'Accept' => 'application/json', 'Referer' => $market['provider'] === 'digikala' ? 'https://www.digikala.com/' : 'https://snappshop.ir/' ) : array( 'Accept' => 'text/html,application/xhtml+xml' );
		if ( $market && $market['provider'] === 'snappshop' ) $headers['Origin'] = 'https://snappshop.ir';
		$response = wp_safe_remote_get( $fetch_url, array( 'timeout' => 8, 'redirection' => 0, 'limit_response_size' => 2097152, 'sslverify' => true, 'headers' => $headers ) );
		if ( is_wp_error( $response ) || (int) wp_remote_retrieve_response_code( $response ) !== 200 ) return $unavailable;
		$body = wp_remote_retrieve_body( $response );
		if ( ! is_string( $body ) || $body === '' || strlen( $body ) >= 2097152 ) return $unavailable;
		$profile_data = @json_decode( (string) @file_get_contents( self::find_profiles_json_path() ), true );
		$selectors = is_array( $profile_data[ $loc['profile_key'] ]['detailSelectors'] ?? null ) ? $profile_data[ $loc['profile_key'] ]['detailSelectors'] : array();
		$facts = $market ? self::live_marketplace_parse( $body, $market ) : self::live_product_parse( $body, $p['title'], $selectors );
		if ( ! is_array( $facts ) ) return $unavailable;
		$reply = ( $market ? 'بررسی API مبدأ' : 'بررسی صفحه مبدأ' ) . ' «' . $p['title'] . '»: ';
		$reply .= $facts['price'] !== '' ? ( $market ? 'قیمت گزینه پیش‌فرض مبدأ: ' : 'قیمت مبدأ: ' ) . $facts['price'] . ' ' . ( $facts['currency'] !== '' ? $facts['currency'] : 'با واحد نامشخص' ) . '؛ این مبلغ لزوماً قیمت فروش فروشگاه نیست و باید تأیید شود. ' : 'قیمت فعلی قابل تأیید نیست. ';
		$reply .= $facts['stock'] !== '' ? 'وضعیت کلی مبدأ: ' . $facts['stock'] . '. ' : 'موجودی کلی نامشخص است. ';
		if ( $facts['variants'] ) {
			$reply .= 'ترکیب‌های سایز و رنگ ثبت‌شده در مبدأ (قیمت‌ها قیمت مبدأ هستند، نه لزوماً قیمت فروش): ' . implode( '؛ ', array_slice( $facts['variants'], 0, 20 ) ) . '.';
			if ( count( $facts['variants'] ) > 20 || ! empty( $facts['truncated'] ) ) $reply .= ' فهرست کامل نیست؛ برای سایر گزینه‌ها استعلام بگیرید.';
		} elseif ( $facts['options'] ) {
			$reply .= 'گزینه‌های دیده‌شده: ' . implode( '، ', $facts['options'] ) . '؛ نوع و موجودی هر گزینه نامشخص است.';
		} else {
			$reply .= 'سایز، رنگ و موجودی هر گزینه قابل تأیید نیست؛ برای جزئیات بیشتر از پشتیبانی استعلام بگیرید.';
		}
		return $reply;
	}

	public static function ajax_submit_support_chat() {
		// Clean buffer so PHP notices never corrupt JSON for the storefront chat widget.
		while ( function_exists( 'ob_get_level' ) && ob_get_level() > 0 ) {
			@ob_end_clean();
		}
		if ( function_exists( 'ob_start' ) ) {
			@ob_start();
		}
		@ini_set( 'display_errors', '0' );
		if ( ! empty( $_POST['nonce'] ) ) {
			check_ajax_referer( 'scraper_support_chat_nonce', 'nonce', false );
		}
		$settings = self::get_settings();

		$session_id = sanitize_text_field( $_POST['session_id'] ?? '' );
		if ( empty( $session_id ) ) {
			$session_id = 'sess_' . wp_generate_password( 16, false );
		}

		$name    = sanitize_text_field( $_POST['name'] ?? '' );
		$phone   = sanitize_text_field( $_POST['phone'] ?? '' );
		$email   = sanitize_email( $_POST['email'] ?? '' );
		$subject = sanitize_text_field( $_POST['subject'] ?? '' );
		$message = sanitize_textarea_field( $_POST['message'] ?? '' );
		$media_items = array(); // v13.3.32
		$product_id    = sanitize_text_field( $_POST['product_id'] ?? '' );
		$product_title = sanitize_text_field( $_POST['product_title'] ?? '' );
		$product_ctx   = sanitize_textarea_field( $_POST['product_context'] ?? '' );
		if ( $product_title !== '' || $product_ctx !== '' ) {
			$ctx_block = "\n\n[زمینه محصول]";
			if ( $product_title !== '' ) {
				$ctx_block .= "\nنام: " . $product_title;
			}
			if ( $product_id !== '' ) {
				$ctx_block .= "\nشناسه: " . $product_id;
			}
			if ( $product_ctx !== '' ) {
				$ctx_block .= "\n" . $product_ctx;
			}
			// پیام کاربر دست‌نخورده برای نمایش؛ زمینه فقط به AI می‌رود
			$GLOBALS['_amphp_chat_product_ctx'] = $ctx_block;
			$GLOBALS['_amphp_chat_product_title'] = $product_title;
			$GLOBALS['_amphp_chat_product_id'] = $product_id;
		}

		$has_upload = ! empty( $_FILES['chat_file']['tmp_name'] );
		$has_media_url = trim( (string) ( $_POST['media_url'] ?? '' ) ) !== '';
		if ( empty( $message ) && ! $has_upload && ! $has_media_url ) {
			wp_send_json_error( 'لطفاً متن پیام، لینک یا فایل خود را ارسال کنید.' );
		}
		if ( empty( $message ) && ( $has_upload || $has_media_url ) ) {
			$message = '📎 پیوست چندرسانه‌ای';
		}

		if ( ! empty( $settings['chat_field_name_enable'] ) && ! empty( $settings['chat_field_name_required'] ) && empty( $name ) ) {
			wp_send_json_error( 'لطفاً نام و نام خانوادگی خود را وارد نمایید.' );
		}
		if ( empty( $name ) ) {
			$name = 'کاربر مهمان';
		}

		if ( ! empty( $settings['chat_field_phone_enable'] ) && ! empty( $settings['chat_field_phone_required'] ) && empty( $phone ) ) {
			wp_send_json_error( 'لطفاً شماره تماس یا موبایل خود را وارد نمایید.' );
		}

		if ( ! empty( $settings['chat_field_email_enable'] ) && ! empty( $settings['chat_field_email_required'] ) && ( empty( $email ) || ! is_email( $email ) ) ) {
			wp_send_json_error( 'لطفاً یک آدرس ایمیل معتبر وارد نمایید.' );
		}

		$threads   = self::get_chat_threads();
		$thread_id = 'th_' . substr( md5( $session_id ), 0, 12 );
		$now_time  = current_time( 'timestamp' );
		$time_str  = date_i18n( 'H:i' );
		$full_time = date_i18n( 'Y/m/d - H:i' );

		// Find existing thread or initialize new
		$thread = null;
		$thread_key = $thread_id;
		if ( isset( $threads[ $thread_id ] ) ) {
			$thread = $threads[ $thread_id ];
		} else {
			foreach ( $threads as $k => $t ) {
				if ( ( $t['session_id'] ?? '' ) === $session_id ) {
					$thread     = $t;
					$thread_key = $k;
					break;
				}
			}
		}

		if ( ! $thread ) {
			$thread = array(
				'id'           => $thread_id,
				'session_id'   => $session_id,
				'name'         => $name,
				'phone'        => $phone,
				'email'        => $email,
				'subject'      => $subject,
				'status'       => 'pending',
				'unread_admin' => true,
				'created_at'   => $full_time,
				'updated_at'   => $now_time,
				'messages'     => array(),
			);
		} else {
			if ( ! empty( $name ) && 'کاربر مهمان' !== $name ) {
				$thread['name'] = $name;
			}
			if ( ! empty( $phone ) ) {
				$thread['phone'] = $phone;
			}
			if ( ! empty( $email ) ) {
				$thread['email'] = $email;
			}
			if ( ! empty( $subject ) ) {
				$thread['subject'] = $subject;
			}
			$thread['status']       = 'pending';
			$thread['unread_admin'] = true;
			$thread['updated_at']   = $now_time;
		}

		// 1. Customer Message
		$client_msg_id = sanitize_text_field( $_POST['client_msg_id'] ?? '' );
		$customer_msg_id = ! empty( $client_msg_id ) ? $client_msg_id : ( 'msg_' . $now_time . '_' . rand( 100, 999 ) );
		$media_items = array();
		$upload_res = self::handle_support_chat_upload();
		if ( ! empty( $upload_res['ok'] ) && ! empty( $upload_res['item'] ) ) {
			$media_items[] = $upload_res['item'];
		}
		// لینک‌های چسبانده‌شده در متن
		foreach ( self::extract_links_as_media( $message ) as $li ) {
			$media_items[] = $li;
		}
		// media_url مستقیم از کلاینت (مثلاً URL عمومی)
		$client_media_url = esc_url_raw( trim( (string) ( $_POST['media_url'] ?? '' ) ) );
		if ( $client_media_url !== '' ) {
			$media_items[] = array(
				'kind'    => self::media_kind_from_meta( $client_media_url ),
				'url'     => $client_media_url,
				'caption' => '',
				'name'    => sanitize_text_field( (string) ( $_POST['media_name'] ?? '' ) ),
			);
		}

		$customer_msg = array(
			'id'          => $customer_msg_id,
			'sender'      => 'customer',
			'sender_name' => ( ! empty( $thread['name'] ) && 'کاربر مهمان' !== $thread['name'] ) ? $thread['name'] : 'شما',
			'text'        => $message,
			'time'        => $time_str,
			'timestamp'   => $now_time,
		);
		if ( $media_items ) {
			$customer_msg['media'] = $media_items;
			$first_url = (string) ( $media_items[0]['url'] ?? '' );
			if ( $first_url !== '' ) {
				$customer_msg['media_url']  = $first_url;
				$customer_msg['media_kind'] = (string) ( $media_items[0]['kind'] ?? '' );
			}
		}
		if ( ! empty( $GLOBALS['_amphp_chat_product_id'] ) || ! empty( $GLOBALS['_amphp_chat_product_title'] ) ) {
			$customer_msg['product_id']    = (string) ( $GLOBALS['_amphp_chat_product_id'] ?? '' );
			$customer_msg['product_title'] = (string) ( $GLOBALS['_amphp_chat_product_title'] ?? '' );
			if ( empty( $thread['subject'] ) && ! empty( $customer_msg['product_title'] ) ) {
				$thread['subject'] = 'سوال درباره: ' . $customer_msg['product_title'];
			}
		}
		$thread['messages'][] = $customer_msg;

		// 2. Generate Master AI Reply if enabled (never let AI failures kill the AJAX JSON)
		$_ai_msg = $message;
		if ( ! empty( $GLOBALS['_amphp_chat_product_ctx'] ) ) {
			$_ai_msg .= (string) $GLOBALS['_amphp_chat_product_ctx'];
		}
		if ( function_exists( 'set_time_limit' ) ) {
			@set_time_limit( 90 );
		}
		if ( function_exists( 'wp_raise_memory_limit' ) ) {
			@wp_raise_memory_limit( 'admin' );
		}
		$ai_reply  = '';
		$master_ai = array();
		$model_lbl = 'هوش مصنوعی پشتیبان';
		try {
			try {
				$live_reply = self::live_product_chat_reply( $message, $product_id );
			} catch ( \Throwable $live_error ) {
				$live_reply = 'اطلاعات زنده محصول قابل تأیید نیست؛ لطفاً از پشتیبانی استعلام بگیرید.';
			}
			if ( $live_reply !== null ) {
				$ai_reply = $live_reply;
				$model_lbl = 'بررسی محصول';
			} else {
				$master_ai = self::get_scraper_master_ai_model( $settings );
				$model_lbl = ! empty( $master_ai['model_name'] ) ? $master_ai['model_name'] : $model_lbl;
				$ai_reply = self::generate_ai_support_reply( $_ai_msg, $thread['name'], $settings );
			}
		} catch ( \Throwable $e ) {
			error_log( 'AMPHP support chat AI error: ' . $e->getMessage() );
			try {
				$ai_reply = self::generate_smart_local_reply( $_ai_msg, $thread['name'], $settings );
				$model_lbl = 'پاسخ محلی فروشگاه';
			} catch ( \Throwable $e2 ) {
				$ai_reply = '';
			}
		}
		if ( ! is_string( $ai_reply ) ) {
			$ai_reply = '';
		}
		$ai_reply = trim( $ai_reply );
		// Never leave the customer with an empty bot bubble.
		if ( $ai_reply === '' ) {
			$ai_reply = self::generate_smart_local_reply( $_ai_msg, $thread['name'], $settings );
			if ( ! is_string( $ai_reply ) || trim( $ai_reply ) === '' ) {
				$site = function_exists( 'get_bloginfo' ) ? ( get_bloginfo( 'name' ) ?: 'فروشگاه' ) : 'فروشگاه';
				$ai_reply = "سلام! پیام شما در «{$site}» دریافت شد. همکاران پشتیبانی به‌زودی پاسخ می‌دهند. برای پیگیری سریع‌تر می‌توانید شماره تماس خود را همین‌جا بنویسید.";
			}
			if ( $model_lbl === 'هوش مصنوعی پشتیبان' ) {
				$model_lbl = 'پشتیبان فروشگاه';
			}
		}

		if ( ! empty( $ai_reply ) ) {
			$ai_msg = array(
				'id'          => 'msg_' . ( $now_time + 1 ) . '_' . rand( 100, 999 ),
				'sender'      => 'ai',
				'sender_name' => ( $settings['ai_support_name'] ?? 'پشتیبان هوشمند' ) . ' (' . $model_lbl . ')',
				'text'        => $ai_reply,
				'time'        => $time_str,
				'timestamp'   => $now_time + 1,
			);
			$thread['messages'][] = $ai_msg;
		}

		// Save updated thread at the front of the list
		unset( $threads[ $thread_key ] );
		$threads = array( $thread_key => $thread ) + $threads;
		self::save_chat_threads( $threads );

		// 3. Forward Customer Message & AI Reply to Messengers (Bale, Telegram, Rubika)
		$site_name      = get_bloginfo( 'name' ) ?: ( $settings['shop_title'] ?? 'فروشگاه آنلاین' );
		$formatted_text = "💬 پیام جدید چت آنلاین ({$site_name})

"
			. "👤 نام مشتری: {$thread['name']}
";
		if ( ! empty( $thread['phone'] ) ) {
			$formatted_text .= "📱 شماره تماس: {$thread['phone']}
";
		}
		if ( ! empty( $thread['email'] ) ) {
			$formatted_text .= "📧 ایمیل: {$thread['email']}
";
		}
		$formatted_text .= "🕒 زمان: {$full_time}
"
			. "━━━━━━━━━━━━━━━━━━━
"
			. "📝 متن پیام مشتری:
"
			. "{$message}
";

		if ( ! empty( $GLOBALS['_amphp_chat_product_title'] ) ) {
			$formatted_text .= "\n🛍 محصول: " . (string) $GLOBALS['_amphp_chat_product_title'];
			if ( ! empty( $GLOBALS['_amphp_chat_product_id'] ) ) {
				$formatted_text .= " (" . (string) $GLOBALS['_amphp_chat_product_id'] . ")";
			}
			$formatted_text .= "\n";
		}

		if ( ! empty( $ai_reply ) ) {
			$formatted_text .= "━━━━━━━━━━━━━━━━━━━
"
				. "🤖 پاسخ هوش مصنوعی مستر ({$model_lbl}):
"
				. "«{$ai_reply}»

"
				. "━━━━━━━━━━━━━━━━━━━
"
				. "⚡ وضعیت: پاسخ هوشمند برای مشتری ارسال شد. جهت پاسخ مستقیم ادمین، به تب ۳ میز پاسخگویی در پیشخوان مراجعه فرمایید.";
		} else {
			$formatted_text .= "━━━━━━━━━━━━━━━━━━━
"
				. "⚡ وضعیت: در انتظار پاسخ مستقیم ادمین در پیشخوان وردپرس (تب ۳ میز پاسخگویی)";
		}

		if ( ! empty( $media_items ) ) {
			$formatted_text .= "
━━━━━━━━━━━━━━━━━━━
📎 پیوست‌ها:
";
			foreach ( array_slice( $media_items, 0, 8 ) as $_mi ) {
				$_u = (string) ( $_mi['url'] ?? '' );
				$_k = (string) ( $_mi['kind'] ?? 'file' );
				$_n = (string) ( $_mi['name'] ?? '' );
				$formatted_text .= '• ' . $_k . ( $_n !== '' ? " ({$_n})" : '' ) . ( $_u !== '' ? ( "
" . $_u ) : '' ) . "
";
			}
			// caption روی اولین رسانه
			if ( ! empty( $media_items[0] ) && is_array( $media_items[0] ) ) {
				$media_items[0]['caption'] = mb_substr( $message, 0, 200 );
			}
		}
		$send_result = self::send_message_to_messengers( $formatted_text, $settings, $media_items );

		// Legacy logs update
		$logs = get_option( 'scraper_support_chat_logs', array() );
		if ( ! is_array( $logs ) ) {
			$logs = array();
		}
		array_unshift( $logs, array(
			'name'     => $thread['name'],
			'phone'    => $thread['phone'],
			'email'    => $thread['email'],
			'subject'  => $thread['subject'],
			'message'  => $message,
			'ai_reply' => $ai_reply,
			'model'    => $model_lbl,
			'time'     => $full_time,
			'sent_ok'  => $send_result['ok'],
			'sent_to'  => $send_result['sent'],
		) );
		$logs = array_slice( $logs, 0, 50 );
		update_option( 'scraper_support_chat_logs', $logs, false );

		$ai_source = 'live';
		if ( $model_lbl === 'پاسخ محلی فروشگاه' || $model_lbl === 'پشتیبان فروشگاه' ) {
			$ai_source = 'local';
		}
		while ( function_exists( 'ob_get_level' ) && ob_get_level() > 0 ) {
			@ob_end_clean();
		}
		wp_send_json_success( array(
			'message'    => 'ok',
			'session_id' => $session_id,
			'thread_id'  => $thread_id,
			'ai_reply'   => $ai_reply,
			'reply'      => $ai_reply,
			'bot_reply'  => $ai_reply,
			'text'       => $ai_reply,
			'ai_model'   => $model_lbl,
			'ai_source'  => $ai_source,
			'ai_key'     => is_array( $master_ai ) ? ( $master_ai['key'] ?? '' ) : '',
			'thread'     => $thread,
			'status'     => $send_result,
		) );
	}

	/**
	 * AJAX endpoint for customer polling updates for active conversation thread.
	 */
	public static function ajax_customer_get_thread() {
		if ( ! empty( $_POST['nonce'] ) ) { check_ajax_referer( 'scraper_support_chat_nonce', 'nonce', false ); }

		$session_id = sanitize_text_field( $_POST['session_id'] ?? '' );
		if ( empty( $session_id ) ) {
			wp_send_json_error( 'شناسه جلسه خالی است.' );
		}

		$threads = self::get_chat_threads();
		foreach ( $threads as $t ) {
			if ( ( $t['session_id'] ?? '' ) === $session_id ) {
				wp_send_json_success( array( 'thread' => $t ) );
			}
		}

		wp_send_json_success( array( 'thread' => null ) );
	}

	/**
	 * AJAX endpoint for admin sending replies from the WordPress Support Desk.
	 * Dispatches reply to customer's live chat AND forwards to messengers (Bale, Telegram, Rubika).
	 */
	public static function ajax_admin_send_chat_reply() {
		check_ajax_referer( 'scraper_shop_admin_nonce', 'nonce' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_send_json_error( 'دسترسی غیرمجاز.' );
		}

		$settings   = self::get_settings();
		$thread_id  = sanitize_text_field( $_POST['thread_id'] ?? '' );
		$reply_text = sanitize_textarea_field( $_POST['reply_text'] ?? '' );

		if ( empty( $thread_id ) || empty( $reply_text ) ) {
			wp_send_json_error( 'شناسه گفتگو یا متن پاسخ نمی‌تواند خالی باشد.' );
		}

		$threads = self::get_chat_threads();
		$key     = null;
		if ( isset( $threads[ $thread_id ] ) ) {
			$key = $thread_id;
		} else {
			foreach ( $threads as $k => $t ) {
				if ( ( $t['id'] ?? '' ) === $thread_id || ( $t['session_id'] ?? '' ) === $thread_id ) {
					$key = $k;
					break;
				}
			}
		}

		if ( null === $key || ! isset( $threads[ $key ] ) ) {
			wp_send_json_error( 'گفتگوی مورد نظر یافت نشد.' );
		}

		$current_user = wp_get_current_user();
		$admin_name   = $current_user->display_name ?: 'مدیریت فروشگاه';
		$now_time     = current_time( 'timestamp' );
		$time_str     = date_i18n( 'H:i' );

		$admin_msg = array(
			'id'          => 'msg_' . $now_time . '_' . rand( 100, 999 ),
			'sender'      => 'admin',
			'sender_name' => $admin_name,
			'text'        => $reply_text,
			'time'        => $time_str,
			'timestamp'   => $now_time,
		);

		$threads[ $key ]['messages'][]   = $admin_msg;
		$threads[ $key ]['status']       = 'replied';
		$threads[ $key ]['unread_admin'] = false;
		$threads[ $key ]['updated_at']   = $now_time;

		self::save_chat_threads( $threads );

		// Forward admin reply to messengers!
		$site_name    = get_bloginfo( 'name' ) ?: ( $settings['shop_title'] ?? 'فروشگاه آنلاین' );
		$target_name  = ! empty( $threads[ $key ]['name'] ) ? $threads[ $key ]['name'] : 'مشتری';
		$target_phone = ! empty( $threads[ $key ]['phone'] ) ? $threads[ $key ]['phone'] : '';

		$admin_forward_text = "👨‍💼 پاسخ پشتیبان در چت آنلاین ({$site_name})

"
			. "👤 مخاطب: {$target_name}
";
		if ( ! empty( $target_phone ) ) {
			$admin_forward_text .= "📱 تلفن مشتری: {$target_phone}
";
		}
		$admin_forward_text .= "🕒 زمان پاسخ: " . date_i18n( 'Y/m/d - H:i' ) . "
"
			. "✍️ ارسال کننده: {$admin_name}

"
			. "━━━━━━━━━━━━━━━━━━━
"
			. "💬 متن پاسخ همکار / ادمین:
"
			. "{$reply_text}

"
			. "━━━━━━━━━━━━━━━━━━━
"
			. "✅ وضعیت: پاسخ در صفحه چت مشتری ثبت و ارسال گردید.";

		$messenger_status = self::send_message_to_messengers( $admin_forward_text, $settings );

		wp_send_json_success( array(
			'message'          => 'پاسخ شما با موفقیت ثبت شد و به پیام‌رسان‌ها فوروارد گردید.',
			'thread'           => $threads[ $key ],
			'messenger_status' => $messenger_status,
		) );
	}

	public static function ajax_admin_get_thread() {
		check_ajax_referer( 'scraper_shop_admin_nonce', 'nonce' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_send_json_error( 'دسترسی غیرمجاز.' );
		}

		$threads   = self::get_chat_threads();
		$thread_id = sanitize_text_field( $_POST['thread_id'] ?? '' );

		if ( ! empty( $thread_id ) ) {
			foreach ( $threads as $t ) {
				if ( ( $t['id'] ?? '' ) === $thread_id || ( $t['session_id'] ?? '' ) === $thread_id ) {
					wp_send_json_success( array( 'thread' => $t ) );
				}
			}
			wp_send_json_error( 'گفتگو پیدا نشد.' );
		}

		wp_send_json_success( array( 'threads' => array_values( $threads ) ) );
	}

	/**
	 * AJAX endpoint for admin deleting a chat thread.
	 */
	public static function ajax_admin_delete_thread() {
		check_ajax_referer( 'scraper_shop_admin_nonce', 'nonce' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_send_json_error( 'دسترسی غیرمجاز.' );
		}

		$thread_id = sanitize_text_field( $_POST['thread_id'] ?? '' );
		if ( empty( $thread_id ) ) {
			wp_send_json_error( 'شناسه گفتگو ارسال نشده است.' );
		}

		$threads = self::get_chat_threads();
		$found   = false;
		foreach ( $threads as $k => $t ) {
			if ( ( $t['id'] ?? '' ) === $thread_id || ( $t['session_id'] ?? '' ) === $thread_id ) {
				unset( $threads[ $k ] );
				$found = true;
				break;
			}
		}

		if ( $found ) {
			self::save_chat_threads( $threads );
			wp_send_json_success( array( 'message' => 'گفتگو با موفقیت حذف گردید.' ) );
		} else {
			wp_send_json_error( 'گفتگو یافت نشد.' );
		}
	}

	/**
	 * AJAX endpoint for admin testing messenger connection.
	 */
	public static function ajax_test_support_messengers() {
		check_ajax_referer( 'scraper_shop_admin_nonce', 'nonce' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_send_json_error( 'دسترسی غیرمجاز.' );
		}

		$time_str  = date_i18n( 'Y/m/d - H:i:s' );
		$site_name = get_bloginfo( 'name' );

		$test_text = "🔔 پیام آزمایشی سیستم پشتیبانی فروشگاه\n\n"
			. "✅ این یک پیام تستی برای بررسی اتصال به پیام‌رسان‌های بخش اعلان اسکرپر است.\n"
			. "🕒 زمان تست: {$time_str}\n"
			. "🏢 فروشگاه: {$site_name}\n"
			. "وضعیت: اتصال صحیح و بدون مشکل برقرار است.";

		$result = self::send_message_to_messengers( $test_text );

		if ( $result['ok'] ) {
			wp_send_json_success( $result );
		} else {
			wp_send_json_error( $result );
		}
	}

	/**
	 * Ensure WooCommerce Cart and Session are initialized in AJAX requests.
	 *
	 * @return bool
	 */
	public static function init_wc_cart() {
		if ( ! function_exists( 'WC' ) ) {
			return false;
		}

		if ( is_null( WC()->session ) ) {
			$session_class = apply_filters( 'woocommerce_session_handler', 'WC_Session_Handler' );
			if ( class_exists( $session_class ) ) {
				WC()->session = new $session_class();
				WC()->session->init();
			}
		}

		if ( is_null( WC()->customer ) && class_exists( 'WC_Customer' ) ) {
			WC()->customer = new WC_Customer( get_current_user_id(), true );
		}

		if ( is_null( WC()->cart ) && class_exists( 'WC_Cart' ) ) {
			WC()->cart = new WC_Cart();
		}

		if ( WC()->session && ! WC()->session->has_session() ) {
			WC()->session->set_customer_session_cookie( true );
		}

		return ( ! is_null( WC()->cart ) );
	}

	/**
	 * Find an existing WooCommerce product by scraped hash or exact title, or create it dynamically.
	 *
	 * @param array $item_data
	 * @return int Product ID or 0
	 */
	public static function find_or_create_wc_product( $item_data ) {
		if ( ! class_exists( 'WooCommerce' ) ) {
			return 0;
		}

		if ( ! self::profile_cart_items_allowed( array( $item_data ) ) ) { return 0; }

		$hash  = sanitize_text_field( $item_data['id'] ?? $item_data['hash'] ?? '' );
		$title = sanitize_text_field( $item_data['title'] ?? '' );
		$price = floatval( $item_data['price'] ?? 0 );
		$img   = esc_url_raw( $item_data['image'] ?? '' );
		$cat   = sanitize_text_field( $item_data['category'] ?? 'عمومی' );

		if ( empty( $title ) && empty( $hash ) ) {
			return 0;
		}

		$product_id = 0;

		// 1. Try lookup by scraped hash
		if ( ! empty( $hash ) ) {
			$existing = get_posts( array(
				'post_type'      => 'product',
				'post_status'    => 'any',
				'posts_per_page' => 1,
				'meta_key'       => '_scraped_hash',
				'meta_value'     => $hash,
				'fields'         => 'ids',
			) );
			if ( ! empty( $existing ) ) {
				$product_id = (int) $existing[0];
			}
		}

		// 2. Try lookup by exact title
		if ( ! $product_id && ! empty( $title ) ) {
			$existing = get_posts( array(
				'post_type'      => 'product',
				'post_status'    => 'any',
				'posts_per_page' => 1,
				'title'          => $title,
				'fields'         => 'ids',
			) );
			if ( ! empty( $existing ) ) {
				$product_id = (int) $existing[0];
			}
		}

		// 3. If found, ensure price and active stock status
		if ( $product_id > 0 ) {
			if ( $price > 0 ) {
				update_post_meta( $product_id, '_price', $price );
				update_post_meta( $product_id, '_regular_price', $price );
			}
			update_post_meta( $product_id, '_stock_status', 'instock' );
			if ( ! empty( $hash ) ) {
				update_post_meta( $product_id, '_scraped_hash', $hash );
			}
			if ( ! empty( $img ) && ! get_post_meta( $product_id, '_scraped_image_url', true ) ) {
				update_post_meta( $product_id, '_scraped_image_url', $img );
			}
			return $product_id;
		}

		// 4. If not found, create new WooCommerce simple product
		$post_data = array(
			'post_title'   => $title,
			'post_content' => sanitize_textarea_field( $item_data['description'] ?? '' ),
			'post_status'  => 'publish',
			'post_type'    => 'product',
		);
		$product_id = wp_insert_post( $post_data );

		if ( $product_id && ! is_wp_error( $product_id ) ) {
			wp_set_object_terms( $product_id, 'simple', 'product_type' );
			if ( ! empty( $cat ) ) {
				wp_set_object_terms( $product_id, $cat, 'product_cat' );
			}
			update_post_meta( $product_id, '_scraped_hash', $hash );
			update_post_meta( $product_id, '_price', $price );
			update_post_meta( $product_id, '_regular_price', $price );
			update_post_meta( $product_id, '_stock_status', 'instock' );
			update_post_meta( $product_id, '_visibility', 'visible' );
			update_post_meta( $product_id, '_virtual', 'no' );
			update_post_meta( $product_id, '_manage_stock', 'no' );
			if ( ! empty( $img ) ) {
				update_post_meta( $product_id, '_scraped_image_url', $img );
			}
			return (int) $product_id;
		}

		return 0;
	}

	/**
	 * Build JSON response with current WooCommerce Cart contents.
	 *
	 * @return array
	 */
	public static function get_wc_cart_response() {
		if ( ! self::init_wc_cart() ) {
			return array(
				'items'        => array(),
				'count'        => 0,
				'total'        => 0,
				'checkout_url' => function_exists( 'wc_get_checkout_url' ) ? wc_get_checkout_url() : '#',
				'cart_url'     => function_exists( 'wc_get_cart_url' ) ? wc_get_cart_url() : '#',
			);
		}

		$items     = array();
		$raw_total = 0;

		foreach ( WC()->cart->get_cart() as $cart_item_key => $cart_item ) {
			$product = $cart_item['data'] ?? null;
			if ( ! $product || ! is_object( $product ) ) {
				continue;
			}

			$pid  = $cart_item['product_id'];
			$hash = get_post_meta( $pid, '_scraped_hash', true );
			if ( empty( $hash ) ) {
				$hash = (string) $pid;
			}
			$img = get_post_meta( $pid, '_scraped_image_url', true );
			if ( empty( $img ) && has_post_thumbnail( $pid ) ) {
				$img = get_the_post_thumbnail_url( $pid, 'thumbnail' );
			}

			$price      = floatval( $product->get_price() );
			$qty        = intval( $cart_item['quantity'] );
			$line_total = $price * $qty;
			$raw_total += $line_total;

			$items[] = array(
				'id'         => $hash,
				'product_id' => $pid,
				'key'        => $cart_item_key,
				'title'      => $product->get_name(),
				'price'      => $price,
				'priceTxt'   => number_format( $price ) . ' تومان',
				'img'        => $img,
				'qty'        => $qty,
				'line_total' => $line_total,
			);
		}

		return array(
			'items'        => $items,
			'count'        => WC()->cart->get_cart_contents_count(),
			'total'        => $raw_total,
			'checkout_url' => function_exists( 'wc_get_checkout_url' ) ? wc_get_checkout_url() : '#',
			'cart_url'     => function_exists( 'wc_get_cart_url' ) ? wc_get_cart_url() : '#',
		);
	}

	/**
	 * AJAX endpoint to add scraped product directly into WooCommerce Cart.
	 */
	public static function ajax_wc_add_to_cart() {
		check_ajax_referer( 'scraper_cart_nonce', 'nonce' );

		$hash  = sanitize_text_field( $_POST['id'] ?? '' );
		$title = sanitize_text_field( $_POST['title'] ?? '' );
		$price = floatval( $_POST['price'] ?? 0 );
		$img   = esc_url_raw( $_POST['image'] ?? '' );
		$qty   = max( 1, intval( $_POST['qty'] ?? 1 ) );

		if ( empty( $title ) && empty( $hash ) ) {
			wp_send_json_error( 'اطلاعات محصول نامعتبر است.' );
		}
		if ( ! self::profile_cart_items_allowed( array( array( 'id' => $hash, 'title' => $title ) ) ) ) { wp_send_json_error( 'این محصول در پروفایل‌های فعلی نیست.' ); }

		if ( ! self::init_wc_cart() ) {
			wp_send_json_error( 'ووکامرس فعال نیست.' );
		}

		$product_id = self::find_or_create_wc_product( array(
			'id'    => $hash,
			'title' => $title,
			'price' => $price,
			'image' => $img,
		) );

		if ( ! $product_id ) {
			wp_send_json_error( 'ثبت محصول در دیتابیس با شکست مواجه شد.' );
		}

		// Find if already in cart
		$cart_item_key = null;
		foreach ( WC()->cart->get_cart() as $key => $item ) {
			if ( (int) $item['product_id'] === (int) $product_id ) {
				$cart_item_key = $key;
				break;
			}
		}

		if ( $cart_item_key ) {
			$current_qty = WC()->cart->get_cart()[ $cart_item_key ]['quantity'];
			WC()->cart->set_quantity( $cart_item_key, $current_qty + $qty );
		} else {
			$cart_item_key = WC()->cart->add_to_cart( $product_id, $qty );
		}

		if ( ! $cart_item_key ) {
			wp_send_json_error( 'افزودن به سبد خرید ووکامرس انجام نشد.' );
		}

		WC()->cart->calculate_totals();

		wp_send_json_success( self::get_wc_cart_response() );
	}

	/**
	 * AJAX endpoint to update quantity of an item in WooCommerce Cart.
	 */
	public static function ajax_wc_update_cart_qty() {
		check_ajax_referer( 'scraper_cart_nonce', 'nonce' );

		$hash = sanitize_text_field( $_POST['id'] ?? '' );
		$qty  = intval( $_POST['qty'] ?? 0 );

		if ( ! self::init_wc_cart() ) {
			wp_send_json_error( 'ووکامرس فعال نیست.' );
		}

		$target_key = null;
		foreach ( WC()->cart->get_cart() as $key => $item ) {
			$pid       = $item['product_id'];
			$item_hash = get_post_meta( $pid, '_scraped_hash', true );
			if ( $item_hash === $hash || (string) $pid === (string) $hash ) {
				$target_key = $key;
				break;
			}
		}

		if ( $target_key ) {
			if ( $qty <= 0 ) {
				WC()->cart->remove_cart_item( $target_key );
			} else {
				WC()->cart->set_quantity( $target_key, $qty );
			}
			WC()->cart->calculate_totals();
		}

		wp_send_json_success( self::get_wc_cart_response() );
	}

	/**
	 * AJAX endpoint to remove an item from WooCommerce Cart.
	 */
	public static function ajax_wc_remove_cart_item() {
		check_ajax_referer( 'scraper_cart_nonce', 'nonce' );

		$hash = sanitize_text_field( $_POST['id'] ?? '' );

		if ( ! self::init_wc_cart() ) {
			wp_send_json_error( 'ووکامرس فعال نیست.' );
		}

		$target_key = null;
		foreach ( WC()->cart->get_cart() as $key => $item ) {
			$pid       = $item['product_id'];
			$item_hash = get_post_meta( $pid, '_scraped_hash', true );
			if ( $item_hash === $hash || (string) $pid === (string) $hash ) {
				$target_key = $key;
				break;
			}
		}

		if ( $target_key ) {
			WC()->cart->remove_cart_item( $target_key );
			WC()->cart->calculate_totals();
		}

		wp_send_json_success( self::get_wc_cart_response() );
	}

	/**
	 * AJAX endpoint to read current WooCommerce Cart items.
	 */
	public static function ajax_wc_get_cart() {
		if ( ! self::init_wc_cart() ) {
			wp_send_json_error( 'ووکامرس فعال نیست.' );
		}

		wp_send_json_success( self::get_wc_cart_response() );
	}

	/**
	 * Synchronize entire frontend cart to WooCommerce Cart and return checkout URL.
	 */
	public static function ajax_wc_sync_and_checkout() {
		check_ajax_referer( 'scraper_cart_nonce', 'nonce' );

		$raw_items = $_POST['items'] ?? '[]';
		$items     = json_decode( stripslashes( $raw_items ), true );
		if ( ! is_array( $items ) || empty( $items ) ) {
			wp_send_json_error( 'سبد خرید خالی است.' );
		}
		if ( ! self::profile_cart_items_allowed( $items ) ) { wp_send_json_error( 'یکی از کالاهای سبد در پروفایل‌های فعلی نیست؛ سبد را به‌روز کنید.' ); }

		if ( ! self::init_wc_cart() ) {
			wp_send_json_error( 'ووکامرس فعال نیست.' );
		}

		// Clear previous session items to guarantee clean 1:1 match
		WC()->cart->empty_cart();

		$added = 0;
		foreach ( $items as $item ) {
			$product_id = self::find_or_create_wc_product( $item );
			$qty        = max( 1, intval( $item['qty'] ?? 1 ) );
			if ( $product_id > 0 ) {
				$cart_key = WC()->cart->add_to_cart( $product_id, $qty );
				if ( $cart_key ) {
					$added++;
				}
			}
		}

		WC()->cart->calculate_totals();
		if ( WC()->session ) {
			WC()->session->set_customer_session_cookie( true );
		}

		$checkout_url = function_exists( 'wc_get_checkout_url' ) ? wc_get_checkout_url() : ( function_exists( 'wc_get_cart_url' ) ? wc_get_cart_url() : home_url( '/checkout/' ) );

	wp_send_json_success( array(
			'count'        => WC()->cart->get_cart_contents_count(),
			'added'        => $added,
			'checkout_url' => $checkout_url,
		) );
	}

	/**
	 * List all enabled WooCommerce payment gateways for the custom checkout UI.
	 *
	 * @return array<int, array{id:string,title:string,description:string,icon:string,method_title:string}>
	 */
	public static function get_active_payment_gateways_list() {
		$list = array();
		if ( ! function_exists( 'WC' ) || ! WC() || ! WC()->payment_gateways() ) {
			// Sandbox / no WC: still offer a COD-like placeholder
			$list[] = array(
				'id'           => 'cod',
				'title'        => 'پرداخت در محل',
				'description'  => 'پرداخت هنگام تحویل سفارش',
				'icon'         => '',
				'method_title' => 'COD',
			);
			return $list;
		}
		try {
			$gateways = WC()->payment_gateways()->get_available_payment_gateways();
			if ( empty( $gateways ) && method_exists( WC()->payment_gateways(), 'payment_gateways' ) ) {
				// Fallback: all registered gateways that are enabled
				$all = WC()->payment_gateways()->payment_gateways();
				$gateways = array();
				foreach ( (array) $all as $gid => $gw ) {
					if ( is_object( $gw ) && method_exists( $gw, 'is_available' ) && $gw->is_available() ) {
						$gateways[ $gid ] = $gw;
					} elseif ( is_object( $gw ) && isset( $gw->enabled ) && 'yes' === $gw->enabled ) {
						$gateways[ $gid ] = $gw;
					}
				}
			}
			foreach ( (array) $gateways as $id => $gw ) {
				if ( ! is_object( $gw ) ) {
					continue;
				}
				$title = method_exists( $gw, 'get_title' ) ? (string) $gw->get_title() : (string) ( $gw->title ?? $id );
				$desc  = method_exists( $gw, 'get_description' ) ? wp_strip_all_tags( (string) $gw->get_description() ) : (string) ( $gw->description ?? '' );
				$icon  = '';
				if ( method_exists( $gw, 'get_icon' ) ) {
					$raw_icon = $gw->get_icon();
					if ( is_string( $raw_icon ) && preg_match( '/src=[\'"]([^\'"]+)[\'"]/', $raw_icon, $m ) ) {
						$icon = $m[1];
					}
				}
				$list[] = array(
					'id'           => (string) $id,
					'title'        => $title !== '' ? $title : (string) $id,
					'description'  => $desc,
					'icon'         => $icon,
					'method_title' => (string) ( $gw->method_title ?? $title ),
				);
			}
		} catch ( \Throwable $e ) {
			// ignore
		}
		if ( empty( $list ) ) {
			$list[] = array(
				'id'           => 'cod',
				'title'        => 'پرداخت در محل',
				'description'  => 'درگاه فعالی یافت نشد — پرداخت هنگام تحویل',
				'icon'         => '',
				'method_title' => 'COD',
			);
		}
		return $list;
	}

	/**
	 * AJAX: return active payment gateways.
	 */
	public static function ajax_get_payment_gateways() {
		wp_send_json_success( array(
			'gateways' => self::get_active_payment_gateways_list(),
		) );
	}

	/**
	 * AJAX: place order from custom React checkout.
	 * Creates a real WC order when WooCommerce is available.
	 */

	/**
	 * Load Iran province→cities map (bundled JSON).
	 */
	public static function get_iran_cities_map() {
		static $map = null;
		if ( null !== $map ) {
			return $map;
		}
		$path = plugin_dir_path( __FILE__ ) . 'includes/geo/iran-cities.json';
		$map  = array();
		if ( is_readable( $path ) ) {
			$raw = file_get_contents( $path );
			$decoded = json_decode( (string) $raw, true );
			if ( is_array( $decoded ) ) {
				$map = $decoded;
			}
		}
		return $map;
	}

	/**
	 * AJAX: province list or cities for a province.
	 */
	public static function ajax_get_iran_cities() {
		$map = self::get_iran_cities_map();
		$province = sanitize_text_field( wp_unslash( $_REQUEST['province'] ?? $_POST['province'] ?? '' ) );
		if ( $province !== '' ) {
			$cities = array();
			if ( isset( $map[ $province ] ) && is_array( $map[ $province ] ) ) {
				$cities = array_values( $map[ $province ] );
			} else {
				// fuzzy match (normalized spaces)
				$norm = function( $s ) {
					$s = str_replace( array( 'ي', 'ك', '‌', ' ' ), array( 'ی', 'ک', '', '' ), (string) $s );
					return $s;
				};
				$np = $norm( $province );
				foreach ( $map as $k => $v ) {
					if ( $norm( $k ) === $np ) {
						$cities = array_values( (array) $v );
						break;
					}
				}
			}
			wp_send_json_success( array(
				'province' => $province,
				'cities'   => $cities,
			) );
		}
		wp_send_json_success( array(
			'provinces' => array_keys( $map ),
			'map'       => $map,
		) );
	}

	/**
	 * Collect shipping methods from WooCommerce + built-in Iran carriers.
	 *
	 * @param array $ctx optional context: province, city, postcode, subtotal, weight_kg, lat, lng
	 * @return array
	 */
	public static function get_shipping_methods_list( $ctx = array() ) {
		$settings = self::get_settings();
		$subtotal = floatval( $ctx['subtotal'] ?? 0 );
		$threshold = floatval( $settings['free_shipping_threshold'] ?? 400000 );
		$weight = max( 0.5, floatval( $ctx['weight_kg'] ?? 1 ) );
		$province = (string) ( $ctx['province'] ?? '' );
		$city = (string) ( $ctx['city'] ?? '' );
		$list = array();

		// WooCommerce zone methods
		if ( function_exists( 'WC' ) && class_exists( 'WC_Shipping_Zones' ) ) {
			try {
				self::init_wc_cart();
				$package = array(
					'contents'        => array(),
					'contents_cost'   => $subtotal,
					'applied_coupons' => array(),
					'user'            => array( 'ID' => get_current_user_id() ),
					'destination'     => array(
						'country'   => 'IR',
						'state'     => $province,
						'city'      => $city,
						'postcode'  => (string) ( $ctx['postcode'] ?? '' ),
						'address'   => (string) ( $ctx['address'] ?? '' ),
						'address_1' => (string) ( $ctx['address'] ?? '' ),
					),
				);
				// Prefer cart packages when available
				$packages = array();
				if ( WC()->cart && ! WC()->cart->is_empty() ) {
					WC()->customer->set_shipping_country( 'IR' );
					WC()->customer->set_shipping_state( $province );
					WC()->customer->set_shipping_city( $city );
					WC()->customer->set_shipping_postcode( (string) ( $ctx['postcode'] ?? '' ) );
					WC()->shipping()->calculate_shipping( WC()->cart->get_shipping_packages() );
					$packages = WC()->shipping()->get_packages();
				} else {
					$zones = \WC_Shipping_Zones::get_zones();
					// Also include "Rest of the World" / zone 0
					$zone0 = new \WC_Shipping_Zone( 0 );
					$all_methods = array();
					foreach ( $zones as $z ) {
						$zone_obj = new \WC_Shipping_Zone( $z['id'] );
						foreach ( $zone_obj->get_shipping_methods( true ) as $m ) {
							$all_methods[] = $m;
						}
					}
					foreach ( $zone0->get_shipping_methods( true ) as $m ) {
						$all_methods[] = $m;
					}
					foreach ( $all_methods as $method ) {
						if ( ! is_object( $method ) ) {
							continue;
						}
						$id = method_exists( $method, 'get_rate_id' ) ? $method->get_rate_id() : ( ( $method->id ?? 'method' ) . ':' . ( $method->instance_id ?? 0 ) );
						$title = method_exists( $method, 'get_title' ) ? $method->get_title() : (string) ( $method->title ?? $id );
						$cost = 0.0;
						if ( isset( $method->cost ) && is_numeric( $method->cost ) ) {
							$cost = floatval( $method->cost );
						} elseif ( method_exists( $method, 'get_option' ) ) {
							$c = $method->get_option( 'cost', '' );
							if ( $c !== '' && is_numeric( $c ) ) {
								$cost = floatval( $c );
							}
						}
						// free_shipping threshold aware
						if ( ( $method->id ?? '' ) === 'free_shipping' ) {
							$cost = 0.0;
						}
						$list[] = array(
							'id'          => (string) $id,
							'title'       => (string) $title,
							'description' => method_exists( $method, 'get_method_description' ) ? wp_strip_all_tags( (string) $method->get_method_description() ) : '',
							'cost'        => $cost,
							'cost_formatted' => self::format_price( $cost, $settings['currency_symbol'] ?? 'تومان' ),
							'source'      => 'woocommerce',
							'carrier'     => (string) ( $method->id ?? 'wc' ),
							'meta'        => array( 'instance_id' => intval( $method->instance_id ?? 0 ) ),
						);
					}
				}
				foreach ( (array) $packages as $pkg ) {
					foreach ( (array) ( $pkg['rates'] ?? array() ) as $rate_id => $rate ) {
						if ( ! is_object( $rate ) ) {
							continue;
						}
						$cost = floatval( method_exists( $rate, 'get_cost' ) ? $rate->get_cost() : 0 );
						$label = method_exists( $rate, 'get_label' ) ? $rate->get_label() : (string) $rate_id;
						$list[] = array(
							'id'             => (string) $rate_id,
							'title'          => (string) $label,
							'description'    => '',
							'cost'           => $cost,
							'cost_formatted' => self::format_price( $cost, $settings['currency_symbol'] ?? 'تومان' ),
							'source'         => 'woocommerce',
							'carrier'        => (string) ( method_exists( $rate, 'get_method_id' ) ? $rate->get_method_id() : 'wc' ),
							'meta'           => array(),
						);
					}
				}
			} catch ( \Throwable $e ) {
				// ignore WC shipping errors
			}
		}

		// Built-in Iran carriers (Post / Chapar / Tipax) — estimate or API when token set
		$carriers = array();
		if ( ! empty( $settings['post_shipping_enabled'] ) ) {
			$carriers[] = array(
				'id' => 'amphp_post',
				'title' => 'پست پیشتاز',
				'carrier' => 'post',
				'base' => floatval( $settings['shipping_base_post'] ?? 45000 ),
				'desc' => 'ارسال با پست جمهوری اسلامی ایران',
				'token' => (string) ( $settings['post_api_token'] ?? '' ),
			);
		}
		if ( ! empty( $settings['chapar_shipping_enabled'] ) ) {
			$carriers[] = array(
				'id' => 'amphp_chapar',
				'title' => 'چاپار',
				'carrier' => 'chapar',
				'base' => floatval( $settings['shipping_base_chapar'] ?? 65000 ),
				'desc' => 'پیک سریع چاپار',
				'token' => (string) ( $settings['chapar_api_token'] ?? '' ),
			);
		}
		if ( ! empty( $settings['tipax_shipping_enabled'] ) ) {
			$carriers[] = array(
				'id' => 'amphp_tipax',
				'title' => 'تیپاکس',
				'carrier' => 'tipax',
				'base' => floatval( $settings['shipping_base_tipax'] ?? 75000 ),
				'desc' => 'ارسال تیپاکس درب به درب',
				'token' => (string) ( $settings['tipax_api_token'] ?? '' ),
			);
		}

		$per_kg = floatval( $settings['shipping_per_kg'] ?? 12000 );
		$origin_city = (string) ( $settings['shipping_origin_city'] ?? 'تهران' );
		$same_city = ( $city !== '' && $origin_city !== '' && mb_strpos( $city, $origin_city ) !== false )
			|| ( $city !== '' && $origin_city !== '' && mb_strpos( $origin_city, $city ) !== false );

		foreach ( $carriers as $c ) {
			$cost = self::estimate_carrier_cost( $c, array(
				'subtotal'   => $subtotal,
				'weight_kg'  => $weight,
				'province'   => $province,
				'city'       => $city,
				'same_city'  => $same_city,
				'per_kg'     => $per_kg,
				'threshold'  => $threshold,
			) );
			// Free shipping threshold applies to flat estimates
			if ( $threshold > 0 && $subtotal >= $threshold ) {
				$cost = 0.0;
			}
			$list[] = array(
				'id'             => $c['id'],
				'title'          => $c['title'],
				'description'    => $c['desc'] . ( $cost <= 0 && $subtotal >= $threshold ? ' — ارسال رایگان' : '' ),
				'cost'           => $cost,
				'cost_formatted' => $cost <= 0 ? 'رایگان' : self::format_price( $cost, $settings['currency_symbol'] ?? 'تومان' ),
				'source'         => 'amphp',
				'carrier'        => $c['carrier'],
				'meta'           => array( 'api' => $c['token'] !== '' ),
			);
		}

		// Always offer a free/local pickup style fallback if list empty
		if ( empty( $list ) ) {
			$cost = ( $threshold > 0 && $subtotal >= $threshold ) ? 0.0 : floatval( $settings['shipping_base_post'] ?? 45000 );
			$list[] = array(
				'id'             => 'amphp_flat',
				'title'          => 'ارسال استاندارد',
				'description'    => 'هزینه ارسال پس از ثبت مقصد',
				'cost'           => $cost,
				'cost_formatted' => $cost <= 0 ? 'رایگان' : self::format_price( $cost, $settings['currency_symbol'] ?? 'تومان' ),
				'source'         => 'amphp',
				'carrier'        => 'flat',
				'meta'           => array(),
			);
		}

		// Dedupe by id
		$seen = array();
		$out = array();
		foreach ( $list as $row ) {
			$id = (string) ( $row['id'] ?? '' );
			if ( $id === '' || isset( $seen[ $id ] ) ) {
				continue;
			}
			$seen[ $id ] = true;
			$out[] = $row;
		}
		return $out;
	}

	/**
	 * Estimate carrier shipping cost (token APIs optional; graceful fallback).
	 */
	public static function estimate_carrier_cost( $carrier, $ctx ) {
		$base = floatval( $carrier['base'] ?? 45000 );
		$weight = max( 0.5, floatval( $ctx['weight_kg'] ?? 1 ) );
		$per_kg = floatval( $ctx['per_kg'] ?? 12000 );
		$same_city = ! empty( $ctx['same_city'] );
		$token = (string) ( $carrier['token'] ?? '' );
		$cost = $base + max( 0, $weight - 1 ) * $per_kg;
		if ( $same_city ) {
			$cost *= 0.7;
		}
		// Try live API when token present (best-effort; never block checkout)
		if ( $token !== '' ) {
			try {
				$live = self::fetch_carrier_api_rate( $carrier['carrier'] ?? '', $token, $ctx );
				if ( $live !== null && $live >= 0 ) {
					return floatval( $live );
				}
			} catch ( \Throwable $e ) {
				// fall through to estimate
			}
		}
		return round( $cost / 1000 ) * 1000;
	}

	/**
	 * Optional live rate from Post / Chapar / Tipax APIs.
	 * Returns null when unavailable so estimate is used.
	 */
	public static function fetch_carrier_api_rate( $carrier, $token, $ctx ) {
		$carrier = strtolower( (string) $carrier );
		$timeout = 6;
		if ( $carrier === 'chapar' ) {
			// Chapar public-ish quote endpoint pattern (token as Bearer) — soft fail
			$url = 'https://api.chaparnet.com/v1/rate';
			$res = wp_remote_post( $url, array(
				'timeout' => $timeout,
				'headers' => array(
					'Authorization' => 'Bearer ' . $token,
					'Content-Type'  => 'application/json',
					'Accept'        => 'application/json',
				),
				'body' => wp_json_encode( array(
					'to_city'   => (string) ( $ctx['city'] ?? '' ),
					'to_state'  => (string) ( $ctx['province'] ?? '' ),
					'weight'    => floatval( $ctx['weight_kg'] ?? 1 ),
				) ),
			) );
			if ( ! is_wp_error( $res ) && wp_remote_retrieve_response_code( $res ) < 400 ) {
				$body = json_decode( (string) wp_remote_retrieve_body( $res ), true );
				if ( isset( $body['price'] ) ) {
					return floatval( $body['price'] );
				}
				if ( isset( $body['data']['price'] ) ) {
					return floatval( $body['data']['price'] );
				}
			}
		} elseif ( $carrier === 'tipax' ) {
			$url = 'https://api.tipax.ir/api/v1/pricing/quote';
			$res = wp_remote_post( $url, array(
				'timeout' => $timeout,
				'headers' => array(
					'Authorization' => 'Bearer ' . $token,
					'Content-Type'  => 'application/json',
					'Accept'        => 'application/json',
				),
				'body' => wp_json_encode( array(
					'destination_city' => (string) ( $ctx['city'] ?? '' ),
					'weight'           => floatval( $ctx['weight_kg'] ?? 1 ),
				) ),
			) );
			if ( ! is_wp_error( $res ) && wp_remote_retrieve_response_code( $res ) < 400 ) {
				$body = json_decode( (string) wp_remote_retrieve_body( $res ), true );
				foreach ( array( 'price', 'amount', 'total' ) as $k ) {
					if ( isset( $body[ $k ] ) && is_numeric( $body[ $k ] ) ) {
						return floatval( $body[ $k ] );
					}
					if ( isset( $body['data'][ $k ] ) && is_numeric( $body['data'][ $k ] ) ) {
						return floatval( $body['data'][ $k ] );
					}
				}
			}
		} elseif ( $carrier === 'post' ) {
			// Iran Post e-commerce style — soft fail to estimate
			$url = 'https://ecommerce.post.ir/api/v1/price';
			$res = wp_remote_post( $url, array(
				'timeout' => $timeout,
				'headers' => array(
					'ApiKey'       => $token,
					'Content-Type' => 'application/json',
					'Accept'       => 'application/json',
				),
				'body' => wp_json_encode( array(
					'CityName' => (string) ( $ctx['city'] ?? '' ),
					'Weight'   => floatval( $ctx['weight_kg'] ?? 1 ) * 1000,
					'ServiceType' => 1,
				) ),
			) );
			if ( ! is_wp_error( $res ) && wp_remote_retrieve_response_code( $res ) < 400 ) {
				$body = json_decode( (string) wp_remote_retrieve_body( $res ), true );
				foreach ( array( 'Price', 'price', 'TotalPrice' ) as $k ) {
					if ( isset( $body[ $k ] ) && is_numeric( $body[ $k ] ) ) {
						return floatval( $body[ $k ] );
					}
					if ( isset( $body['Data'][ $k ] ) && is_numeric( $body['Data'][ $k ] ) ) {
						return floatval( $body['Data'][ $k ] );
					}
				}
			}
		}
		return null;
	}

	/**
	 * AJAX: list shipping methods (WC + Iran carriers).
	 */
	public static function ajax_get_shipping_methods() {
		$ctx = array(
			'province' => sanitize_text_field( wp_unslash( $_POST['province'] ?? '' ) ),
			'city'     => sanitize_text_field( wp_unslash( $_POST['city'] ?? '' ) ),
			'postcode' => sanitize_text_field( wp_unslash( $_POST['postal'] ?? $_POST['postcode'] ?? '' ) ),
			'address'  => sanitize_text_field( wp_unslash( $_POST['address'] ?? '' ) ),
			'subtotal' => floatval( $_POST['subtotal'] ?? 0 ),
			'weight_kg'=> floatval( $_POST['weight_kg'] ?? 1 ),
			'lat'      => sanitize_text_field( wp_unslash( $_POST['lat'] ?? '' ) ),
			'lng'      => sanitize_text_field( wp_unslash( $_POST['lng'] ?? '' ) ),
		);
		$methods = self::get_shipping_methods_list( $ctx );
		$settings = self::get_settings();
		wp_send_json_success( array(
			'methods'   => $methods,
			'threshold' => floatval( $settings['free_shipping_threshold'] ?? 400000 ),
			'neshan'    => array(
				'enabled' => ! empty( $settings['checkout_show_map'] ) && ! empty( $settings['neshan_api_key'] ),
				'has_key' => ! empty( $settings['neshan_api_key'] ),
			),
		) );
	}

	/**
	 * AJAX: recalculate shipping for destination (alias of methods with costs).
	 */
	public static function ajax_calc_shipping() {
		self::ajax_get_shipping_methods();
	}

	/**
	 * AJAX: Neshan reverse/forward geocode proxy (keeps API key server-side).
	 */
	/**
	 * Normalize Neshan "state" / province names to match IRAN_PROVINCES / cities map.
	 */
	public static function neshan_normalize_province( $state ) {
		$s = trim( (string) $state );
		if ( $s === '' ) {
			return '';
		}
		// "استان تهران" → "تهران"
		$s = preg_replace( '/^استان\s+/u', '', $s );
		$s = str_replace( array( 'ي', 'ك' ), array( 'ی', 'ک' ), $s );
		$map = self::get_iran_cities_map();
		if ( isset( $map[ $s ] ) ) {
			return $s;
		}
		// fuzzy contains
		foreach ( array_keys( $map ) as $prov ) {
			if ( $prov === $s || mb_strpos( $prov, $s ) !== false || mb_strpos( $s, $prov ) !== false ) {
				return $prov;
			}
		}
		// common aliases
		$aliases = array(
			'تهران' => 'تهران',
			'آذربایجان‌شرقی' => 'آذربایجان شرقی',
			'آذربایجانشرقی' => 'آذربایجان شرقی',
			'آذربایجان‌غربی' => 'آذربایجان غربی',
			'آذربایجانغربی' => 'آذربایجان غربی',
			'خراسان‌رضوی' => 'خراسان رضوی',
			'خراسانرضوی' => 'خراسان رضوی',
			'خراسان‌شمالی' => 'خراسان شمالی',
			'خراسان‌جنوبی' => 'خراسان جنوبی',
			'کهگیلویه وبویراحمد' => 'کهگیلویه و بویراحمد',
			'کهگیلویه و بویراحمد' => 'کهگیلویه و بویراحمد',
			'چهارمحال وبختیاری' => 'چهارمحال و بختیاری',
			'چهارمحال و بختیاری' => 'چهارمحال و بختیاری',
			'سیستان وبلوچستان' => 'سیستان و بلوچستان',
			'سیستان و بلوچستان' => 'سیستان و بلوچستان',
		);
		$compact = str_replace( array( ' ', '‌' ), '', $s );
		foreach ( $aliases as $k => $v ) {
			if ( str_replace( array( ' ', '‌' ), '', $k ) === $compact || $k === $s ) {
				return $v;
			}
		}
		return $s;
	}

	/**
	 * Call Neshan Reverse Geocoding API (مختصات → آدرس).
	 * Docs: GET https://api.neshan.org/v5/reverse?lat=&lng=  Header: Api-Key
	 *
	 * @param float|string $lat
	 * @param float|string $lng
	 * @param string       $api_key
	 * @return array|\WP_Error normalized payload
	 */
	public static function neshan_reverse_geocode( $lat, $lng, $api_key = '' ) {
		if ( $api_key === '' ) {
			$settings = self::get_settings();
			$api_key  = trim( (string) ( $settings['neshan_api_key'] ?? '' ) );
		}
		if ( $api_key === '' ) {
			return new \WP_Error( 'neshan_no_key', 'کلید API نشان تنظیم نشده است.' );
		}
		$lat = floatval( $lat );
		$lng = floatval( $lng );
		if ( ! is_finite( $lat ) || ! is_finite( $lng ) || abs( $lat ) > 90 || abs( $lng ) > 180 ) {
			return new \WP_Error( 'neshan_bad_coord', 'مختصات نامعتبر است.' );
		}
		// Iran rough bounds soft-check (still allow; Neshan validates)
		$url = add_query_arg(
			array(
				'lat' => sprintf( '%.7f', $lat ),
				'lng' => sprintf( '%.7f', $lng ),
			),
			'https://api.neshan.org/v5/reverse'
		);
		$res = wp_remote_get( $url, array(
			'timeout'     => 12,
			'redirection' => 2,
			'headers'     => array(
				'Api-Key' => $api_key,
				'Accept'  => 'application/json',
			),
			'user-agent'  => 'AMPHP-Storefront/13.3 (Neshan Reverse Geocoding)',
		) );
		if ( is_wp_error( $res ) ) {
			return new \WP_Error( 'neshan_http', 'خطا در ارتباط با نشان: ' . $res->get_error_message() );
		}
		$code = (int) wp_remote_retrieve_response_code( $res );
		$body_raw = (string) wp_remote_retrieve_body( $res );
		$body = json_decode( $body_raw, true );
		if ( ! is_array( $body ) ) {
			$body = array();
		}
		if ( $code >= 400 ) {
			$status = (string) ( $body['status'] ?? $body['message'] ?? $body['error'] ?? '' );
			$map_err = array(
				'KeyNotFound'          => 'کلید API نشان نامعتبر است یا ارسال نشده.',
				'LimitExceeded'        => 'سقف فراخوانی نشان پر شده است.',
				'RateExceeded'         => 'تعداد درخواست نشان در دقیقه بیش از حد مجاز است.',
				'ApiKeyTypeError'      => 'نوع کلید نشان با سرویس Reverse Geocoding هم‌خوان نیست. از کلید سرویس «تبدیل مختصات به آدرس» استفاده کنید.',
				'ApiWhiteListError'    => 'IP یا دامنه برای این کلید نشان مجاز نیست.',
				'ApiServiceListError'  => 'سرویس Reverse روی این کلید فعال نیست.',
				'CoordinateParseError' => 'مختصات قابل‌خواندن نیست.',
				'INVALID_ARGUMENT'     => 'پارامترهای ورودی نامعتبر است.',
			);
			$msg = $map_err[ $status ] ?? ( $status !== '' ? $status : ( 'خطای نشان HTTP ' . $code ) );
			return new \WP_Error( 'neshan_api', $msg, array( 'status' => $code, 'body' => $body ) );
		}
		$api_status = strtoupper( (string) ( $body['status'] ?? 'OK' ) );
		if ( $api_status && $api_status !== 'OK' && empty( $body['formatted_address'] ) ) {
			return new \WP_Error( 'neshan_status', 'پاسخ نشان ناموفق: ' . $api_status, array( 'body' => $body ) );
		}

		$formatted = trim( (string) ( $body['formatted_address'] ?? '' ) );
		$route     = trim( (string) ( $body['route_name'] ?? '' ) );
		$neigh     = trim( (string) ( $body['neighbourhood'] ?? '' ) );
		$city_raw  = trim( (string) ( $body['city'] ?? '' ) );
		$state_raw = trim( (string) ( $body['state'] ?? '' ) );
		$village   = trim( (string) ( $body['village'] ?? '' ) );
		$county    = trim( (string) ( $body['county'] ?? '' ) );
		$district  = trim( (string) ( $body['district'] ?? '' ) );
		$place     = trim( (string) ( $body['place'] ?? '' ) );
		$zone      = trim( (string) ( $body['municipality_zone'] ?? '' ) );

		$province = self::neshan_normalize_province( $state_raw );
		$city = $city_raw !== '' ? $city_raw : ( $village !== '' ? $village : $county );
		// strip "شهرستان " prefix sometimes present on county fallback
		$city = preg_replace( '/^شهرستان\s+/u', '', (string) $city );

		// Build street-level address for the form (prefer Neshan formatted)
		$address = $formatted;
		if ( $address === '' ) {
			$parts = array_filter( array( $place, $route, $neigh, $city, $province ) );
			$address = implode( '، ', $parts );
		}

		return array(
			'ok'                 => true,
			'service'            => 'neshan_reverse_v5',
			'status'             => $api_status ?: 'OK',
			'formatted'          => $formatted,
			'formatted_address'  => $formatted,
			'address'            => $address,
			'province'           => $province,
			'state'              => $state_raw,
			'city'               => $city,
			'neighbourhood'      => $neigh,
			'route_name'         => $route,
			'route_type'         => (string) ( $body['route_type'] ?? '' ),
			'place'              => $place,
			'municipality_zone'  => $zone,
			'in_traffic_zone'    => ! empty( $body['in_traffic_zone'] ),
			'in_odd_even_zone'   => ! empty( $body['in_odd_even_zone'] ),
			'village'            => $village,
			'county'             => $county,
			'district'           => $district,
			'lat'                => $lat,
			'lng'                => $lng,
			'raw'                => $body,
		);
	}

	/**
	 * AJAX: Neshan reverse geocode (مختصات→آدرس) + search proxy.
	 * Key stays server-side (Api-Key header).
	 */
	public static function ajax_neshan_geocode() {
		$settings = self::get_settings();
		$key = trim( (string) ( $settings['neshan_api_key'] ?? '' ) );
		if ( $key === '' ) {
			wp_send_json_error( 'کلید API نشان تنظیم نشده است. از panel.neshan.org کلید سرویس Reverse Geocoding را وارد کنید.' );
		}
		$mode = sanitize_text_field( wp_unslash( $_REQUEST['mode'] ?? $_POST['mode'] ?? 'reverse' ) );
		$lat = sanitize_text_field( wp_unslash( $_REQUEST['lat'] ?? $_POST['lat'] ?? '' ) );
		$lng = sanitize_text_field( wp_unslash( $_REQUEST['lng'] ?? $_POST['lng'] ?? '' ) );
		$term = sanitize_text_field( wp_unslash( $_REQUEST['term'] ?? $_POST['term'] ?? $_POST['address'] ?? '' ) );

		if ( $mode === 'search' || $mode === 'forward' ) {
			if ( $term === '' ) {
				wp_send_json_error( 'عبارت جستجو خالی است.' );
			}
			$url = add_query_arg( array(
				'term' => $term,
				'lat'  => $lat !== '' ? $lat : (string) ( $settings['shipping_origin_lat'] ?? '35.6892' ),
				'lng'  => $lng !== '' ? $lng : (string) ( $settings['shipping_origin_lng'] ?? '51.3890' ),
			), 'https://api.neshan.org/v1/search' );
			$res = wp_remote_get( $url, array(
				'timeout' => 10,
				'headers' => array(
					'Api-Key' => $key,
					'Accept'  => 'application/json',
				),
			) );
			if ( is_wp_error( $res ) ) {
				wp_send_json_error( 'خطا در ارتباط با نشان: ' . $res->get_error_message() );
			}
			$code = wp_remote_retrieve_response_code( $res );
			$body = json_decode( (string) wp_remote_retrieve_body( $res ), true );
			if ( $code >= 400 ) {
				$msg = is_array( $body ) ? ( $body['message'] ?? $body['status'] ?? $body['error'] ?? 'خطای نشان' ) : 'خطای نشان';
				wp_send_json_error( (string) $msg );
			}
			$items = array();
			foreach ( (array) ( $body['items'] ?? $body['data'] ?? array() ) as $it ) {
				$plat = isset( $it['location']['y'] ) ? floatval( $it['location']['y'] ) : floatval( $it['lat'] ?? 0 );
				$plng = isset( $it['location']['x'] ) ? floatval( $it['location']['x'] ) : floatval( $it['lng'] ?? 0 );
				$items[] = array(
					'title'    => (string) ( $it['title'] ?? $it['address'] ?? '' ),
					'address'  => (string) ( $it['address'] ?? $it['title'] ?? '' ),
					'lat'      => $plat,
					'lng'      => $plng,
					'province' => self::neshan_normalize_province( $it['state'] ?? $it['province'] ?? '' ),
					'city'     => (string) ( $it['city'] ?? $it['region'] ?? '' ),
					'neighbourhood' => (string) ( $it['neighbourhood'] ?? '' ),
				);
			}
			wp_send_json_success( array(
				'mode'    => 'search',
				'service' => 'neshan_search_v1',
				'items'   => $items,
				'raw'     => $body,
			) );
		}

		/* default: reverse geocoding — سرویس تبدیل مختصات به آدرس */
		$result = self::neshan_reverse_geocode( $lat, $lng, $key );
		if ( is_wp_error( $result ) ) {
			wp_send_json_error( $result->get_error_message() );
		}
		wp_send_json_success( $result );
	}

	public static function ajax_custom_checkout_place_order() {
		check_ajax_referer( 'scraper_cart_nonce', 'nonce' );
		$settings = self::get_settings();
		if ( empty( $settings['enable_custom_checkout'] ) ) {
			wp_send_json_error( 'صفحه تسویه اختصاصی غیرفعال است.' );
		}
		if ( ! empty( $settings['checkout_require_login'] ) && ! is_user_logged_in() ) {
			wp_send_json_error( 'برای ثبت سفارش ابتدا وارد حساب کاربری شوید.' );
		}

		$raw_items = $_POST['items'] ?? '[]';
		$items     = json_decode( stripslashes( (string) $raw_items ), true );
		if ( ! is_array( $items ) || empty( $items ) ) {
			wp_send_json_error( 'سبد خرید خالی است.' );
		}
		if ( ! self::profile_cart_items_allowed( $items ) ) { wp_send_json_error( 'یکی از کالاهای سبد در پروفایل‌های فعلی نیست؛ سبد را به‌روز کنید.' ); }

		$customer = array(
			'name'     => sanitize_text_field( wp_unslash( $_POST['name'] ?? '' ) ),
			'phone'    => sanitize_text_field( wp_unslash( $_POST['phone'] ?? '' ) ),
			'email'    => sanitize_email( wp_unslash( $_POST['email'] ?? '' ) ),
			'province' => sanitize_text_field( wp_unslash( $_POST['province'] ?? '' ) ),
			'city'     => sanitize_text_field( wp_unslash( $_POST['city'] ?? '' ) ),
			'address'  => sanitize_textarea_field( wp_unslash( $_POST['address'] ?? '' ) ),
			'postal'   => sanitize_text_field( wp_unslash( $_POST['postal'] ?? '' ) ),
			'notes'    => sanitize_textarea_field( wp_unslash( $_POST['notes'] ?? '' ) ),
		);
		$payment_method = sanitize_text_field( wp_unslash( $_POST['payment_method'] ?? '' ) );
		$shipping_method = sanitize_text_field( wp_unslash( $_POST['shipping_method'] ?? '' ) );
		$shipping_title  = sanitize_text_field( wp_unslash( $_POST['shipping_title'] ?? '' ) );
		$shipping_cost   = floatval( $_POST['shipping_cost'] ?? 0 );
		$geo_lat         = sanitize_text_field( wp_unslash( $_POST['lat'] ?? '' ) );
		$geo_lng         = sanitize_text_field( wp_unslash( $_POST['lng'] ?? '' ) );

		/* v13.3.16: if destination coords set, enrich address via Neshan reverse geocoding */
		if ( $geo_lat !== '' && $geo_lng !== '' && ! empty( $settings['neshan_api_key'] ) ) {
			try {
				$rev = self::neshan_reverse_geocode( $geo_lat, $geo_lng, (string) $settings['neshan_api_key'] );
				if ( ! is_wp_error( $rev ) && is_array( $rev ) ) {
					if ( $customer['address'] === '' && ! empty( $rev['formatted'] ) ) {
						$customer['address'] = $rev['formatted'];
					}
					if ( $customer['province'] === '' && ! empty( $rev['province'] ) ) {
						$customer['province'] = $rev['province'];
					}
					if ( $customer['city'] === '' && ! empty( $rev['city'] ) ) {
						$customer['city'] = $rev['city'];
					}
				}
			} catch ( \Throwable $e ) { /* non-fatal */ }
		}

		// Validate required fields from settings
		$req_map = array(
			'name'     => array( 'checkout_field_name', 'checkout_field_name_req', 'نام و نام خانوادگی' ),
			'phone'    => array( 'checkout_field_phone', 'checkout_field_phone_req', 'شماره موبایل' ),
			'email'    => array( 'checkout_field_email', 'checkout_field_email_req', 'ایمیل' ),
			'province' => array( 'checkout_field_province', 'checkout_field_province_req', 'استان' ),
			'city'     => array( 'checkout_field_city', 'checkout_field_city_req', 'شهر' ),
			'address'  => array( 'checkout_field_address', 'checkout_field_address_req', 'آدرس' ),
			'postal'   => array( 'checkout_field_postal', 'checkout_field_postal_req', 'کد پستی' ),
			'notes'    => array( 'checkout_field_notes', 'checkout_field_notes_req', 'توضیحات' ),
		);
		foreach ( $req_map as $key => $meta ) {
			$enabled  = ! empty( $settings[ $meta[0] ] );
			$required = ! empty( $settings[ $meta[1] ] );
			if ( $enabled && $required && '' === trim( (string) ( $customer[ $key ] ?? '' ) ) ) {
				wp_send_json_error( 'لطفاً فیلد «' . $meta[2] . '» را تکمیل کنید.' );
			}
		}

		$gateways = self::get_active_payment_gateways_list();
		$gw_ids   = array_map( function( $g ) { return $g['id']; }, $gateways );
		if ( ! empty( $settings['checkout_show_gateways'] ) && $payment_method && ! in_array( $payment_method, $gw_ids, true ) ) {
			// still allow if list empty or cod
			if ( ! empty( $gw_ids ) ) {
				wp_send_json_error( 'روش پرداخت نامعتبر است.' );
			}
		}
		if ( empty( $payment_method ) && ! empty( $gw_ids ) ) {
			$payment_method = $gw_ids[0];
		}

		$gw_title = $payment_method;
		foreach ( $gateways as $g ) {
			if ( $g['id'] === $payment_method ) {
				$gw_title = $g['title'];
				break;
			}
		}

		// Build name parts
		$name_parts = preg_split( '/\s+/', trim( $customer['name'] ), 2 );
		$first_name = $name_parts[0] ?? '';
		$last_name  = $name_parts[1] ?? '';

		$order_id     = 0;
		$order_key    = '';
		$pay_url      = '';
		$thankyou_url = '';
		$total        = 0.0;
		$currency     = (string) ( $settings['currency_symbol'] ?? 'تومان' );

		if ( function_exists( 'wc_create_order' ) && class_exists( 'WC_Order' ) ) {
			try {
				if ( ! self::init_wc_cart() ) {
					// still try create order without session
				}
				$order = wc_create_order( array(
					'status'      => 'pending',
					'customer_id' => get_current_user_id() ?: 0,
				) );
				if ( is_wp_error( $order ) ) {
					wp_send_json_error( $order->get_error_message() );
				}

				foreach ( $items as $item ) {
					$product_id = self::find_or_create_wc_product( $item );
					$qty        = max( 1, intval( $item['qty'] ?? 1 ) );
					$price      = floatval( $item['price'] ?? 0 );
					if ( $product_id > 0 ) {
						$product = wc_get_product( $product_id );
						if ( $product ) {
							if ( $price > 0 ) {
								$product->set_price( $price );
							}
							$order->add_product( $product, $qty );
						}
					} else {
						// line item without product object
						$li = new \WC_Order_Item_Product();
						$li->set_name( (string) ( $item['title'] ?? 'کالا' ) );
						$li->set_quantity( $qty );
						$li->set_subtotal( $price * $qty );
						$li->set_total( $price * $qty );
						$order->add_item( $li );
					}
					$total += $price * $qty;
				}

				$order->set_billing_first_name( $first_name );
				$order->set_billing_last_name( $last_name );
				$order->set_billing_phone( $customer['phone'] );
				$order->set_billing_email( $customer['email'] ?: ( $customer['phone'] . '@guest.local' ) );
				$order->set_billing_state( $customer['province'] );
				$order->set_billing_city( $customer['city'] );
				$order->set_billing_address_1( $customer['address'] );
				$order->set_billing_postcode( $customer['postal'] );
				$order->set_shipping_first_name( $first_name );
				$order->set_shipping_last_name( $last_name );
				$order->set_shipping_state( $customer['province'] );
				$order->set_shipping_city( $customer['city'] );
				$order->set_shipping_address_1( $customer['address'] );
				$order->set_shipping_postcode( $customer['postal'] );
				$order->set_shipping_phone( $customer['phone'] );

				if ( $customer['notes'] ) {
					$order->set_customer_note( $customer['notes'] );
				}

				$order->set_payment_method( $payment_method );
				$order->set_payment_method_title( $gw_title );

				/* v13.3.13: shipping method + cost */
				if ( $shipping_method !== '' || $shipping_cost > 0 ) {
					try {
						$ship_item = new \WC_Order_Item_Shipping();
						$ship_label = $shipping_title !== '' ? $shipping_title : $shipping_method;
						if ( $ship_label === '' ) {
							$ship_label = 'ارسال';
						}
						$ship_item->set_method_title( $ship_label );
						$ship_item->set_method_id( $shipping_method !== '' ? $shipping_method : 'amphp_flat' );
						$ship_item->set_total( max( 0, $shipping_cost ) );
						$order->add_item( $ship_item );
					} catch ( \Throwable $e ) {
						// ignore shipping line failures
					}
				}
				if ( $geo_lat !== '' && $geo_lng !== '' ) {
					try {
						$order->update_meta_data( '_amphp_dest_lat', $geo_lat );
						$order->update_meta_data( '_amphp_dest_lng', $geo_lng );
					} catch ( \Throwable $e ) {}
				}
				$order->calculate_totals();
				$order->save();

				// Attempt payment gateway process for redirect gateways
				$pay_url = $order->get_checkout_payment_url();
				$thankyou_url = $order->get_checkout_order_received_url();
				$order_id  = $order->get_id();
				$order_key = $order->get_order_key();
				$total     = (float) $order->get_total();

				/* v13.1.8: بازگشت از درگاه به ویترین با amphp_paid تا React پیام تکمیل را فقط بعد از پرداخت نشان دهد */
				$shop_return = add_query_arg(
					array(
						'amphp_paid'  => '1',
						'amphp_order' => $order_id,
						'amphp_key'   => $order_key,
					),
					home_url( '/' )
				);
				$shop_page_id = intval( get_option( 'scraper_shop_page_id', 0 ) );
				if ( $shop_page_id <= 0 ) {
					$shop_page_id = intval( $settings['shop_page_id'] ?? 0 );
				}
				if ( $shop_page_id > 0 ) {
					$plink = get_permalink( $shop_page_id );
					if ( $plink ) {
						$shop_return = add_query_arg(
							array(
								'amphp_paid'  => '1',
								'amphp_order' => $order_id,
								'amphp_key'   => $order_key,
							),
							$plink
						);
					}
				}
				try {
					$order->update_meta_data( '_amphp_return_url', $shop_return );
					$order->save();
				} catch ( \Throwable $e ) { /* ignore */ }

				// Try gateway process_payment when available (redirect gateways)
				if ( function_exists( 'WC' ) && WC()->payment_gateways() ) {
					$available = WC()->payment_gateways()->get_available_payment_gateways();
					if ( isset( $available[ $payment_method ] ) ) {
						$gw = $available[ $payment_method ];
						if ( is_object( $gw ) && method_exists( $gw, 'process_payment' ) ) {
							try {
								$return_filter = function( $url, $o ) use ( $shop_return, $order_id ) {
									if ( $o && is_object( $o ) && (int) $o->get_id() === (int) $order_id ) {
										return $shop_return;
									}
									return $url;
								};
								add_filter( 'woocommerce_get_return_url', $return_filter, 99, 2 );
								$result = $gw->process_payment( $order_id );
								remove_filter( 'woocommerce_get_return_url', $return_filter, 99 );
								if ( is_array( $result ) && ! empty( $result['result'] ) && 'success' === $result['result'] && ! empty( $result['redirect'] ) ) {
									$pay_url = $result['redirect'];
								}
							} catch ( \Throwable $e ) {
								// keep pay_url fallback
							}
						}
					}
				}
				$thankyou_url = $shop_return;

				// Send the same complete, deduplicated WooCommerce order notification.
				self::on_wc_order_ready( $order );

			} catch ( \Throwable $e ) {
				wp_send_json_error( 'خطا در ثبت سفارش: ' . $e->getMessage() );
			}
		} else {
			// No WooCommerce — store a lightweight order record
			foreach ( $items as $item ) {
				$total += floatval( $item['price'] ?? 0 ) * max( 1, intval( $item['qty'] ?? 1 ) );
			}
			$order_id = intval( get_option( 'amphp_local_order_seq', 1000 ) ) + 1;
			update_option( 'amphp_local_order_seq', $order_id, false );
			$records = get_option( 'amphp_local_orders', array() );
			if ( ! is_array( $records ) ) {
				$records = array();
			}
			$total += max( 0, $shipping_cost );
			$records[] = array(
				'id'       => $order_id,
				'customer' => $customer,
				'items'    => $items,
				'total'    => $total,
				'payment'  => $payment_method,
				'shipping_method' => $shipping_method,
				'shipping_title'  => $shipping_title,
				'shipping_cost'   => $shipping_cost,
				'lat' => $geo_lat,
				'lng' => $geo_lng,
				'created'  => current_time( 'mysql' ),
			);
			update_option( 'amphp_local_orders', array_slice( $records, -200 ), false );
			$order_key = 'local_' . $order_id;
		}

		$is_cod = ( $payment_method === 'cod' || $payment_method === 'cheque' || $payment_method === 'bacs' );
		$needs_payment = ( ! $is_cod && $pay_url !== '' );
		$success_msg = (string) ( $settings['checkout_success_msg'] ?? 'سفارش شما با موفقیت تکمیل شد. از خریدتان سپاسگزاریم!' );
		/* قبل از پرداخت پیام «کامل شد» نفرست */
		$client_msg = $needs_payment
			? 'سفارش ثبت شد. در حال انتقال به درگاه پرداخت…'
			: $success_msg;

		wp_send_json_success( array(
			'order_id'        => $order_id,
			'order_key'       => $order_key,
			'total'           => $total,
			'total_formatted' => self::format_price( $total, $currency ),
			'payment_method'  => $payment_method,
			'payment_title'   => $gw_title,
			'pay_url'         => $pay_url,
			'thankyou_url'    => $thankyou_url,
			'needs_payment'   => $needs_payment,
			'is_cod'          => $is_cod,
			'message'         => $client_msg,
			'success_message' => $success_msg,
		) );
	}

	/**
	 * Internal analytics helper (safe no-op if missing).
	 */
	public static function ajax_track_analytics_event_internal( $type, $extra = array() ) {
		try {
			if ( method_exists( __CLASS__, 'record_analytics_event' ) ) {
				self::record_analytics_event( $type, (array) $extra );
				return;
			}
		} catch ( \Throwable $e ) {}
		try {
			$opts = get_option( 'scraper_shop_analytics', array() );
			if ( ! is_array( $opts ) ) {
				$opts = array();
			}
			if ( ! isset( $opts['events'] ) || ! is_array( $opts['events'] ) ) {
				$opts['events'] = array();
			}
			$opts['events'][] = array_merge( array(
				'type' => $type,
				'ts'   => time(),
			), (array) $extra );
			$opts['events'] = array_slice( $opts['events'], -5000 );
			if ( ! isset( $opts['totals'] ) || ! is_array( $opts['totals'] ) ) {
				$opts['totals'] = array();
			}
			$opts['totals'][ $type ] = intval( $opts['totals'][ $type ] ?? 0 ) + 1;
			update_option( 'scraper_shop_analytics', $opts, false );
		} catch ( \Throwable $e ) {}
	}

	/**
	 * Ensure scraped product price is kept during WooCommerce cart totals calculation.
	 *
	 * @param WC_Cart $cart
	 */
	public static function fix_cart_item_prices( $cart ) {
		if ( is_admin() && ! defined( 'DOING_AJAX' ) ) {
			return;
		}
		if ( did_action( 'woocommerce_before_calculate_totals' ) >= 2 ) {
			return;
		}
		foreach ( $cart->get_cart() as $cart_item_key => $cart_item ) {
			$product = $cart_item['data'] ?? null;
			if ( $product && is_object( $product ) ) {
				$product_id   = $product->get_id();
				$custom_price = get_post_meta( $product_id, '_price', true );
				if ( '' !== $custom_price && floatval( $custom_price ) > 0 ) {
					$product->set_price( floatval( $custom_price ) );
				}
			}
		}
	}

	/**
	 * Display scraped image in WooCommerce Cart & Checkout tables if no media thumbnail exists.
	 *
	 * @param string $thumbnail
	 * @param array $cart_item
	 * @param string $cart_item_key
	 * @return string
	 */
	public static function filter_cart_item_thumbnail( $thumbnail, $cart_item, $cart_item_key ) {
		$product = $cart_item['data'] ?? null;
		if ( $product && is_object( $product ) ) {
			$product_id  = $product->get_id();
			$scraped_img = get_post_meta( $product_id, '_scraped_image_url', true );
			if ( ! empty( $scraped_img ) && ! has_post_thumbnail( $product_id ) ) {
				return '<img width="64" height="64" src="' . esc_url( $scraped_img ) . '" class="attachment-woocommerce_thumbnail size-woocommerce_thumbnail" alt="" style="object-fit:cover; border-radius:8px; width:64px; height:64px;">';
			}
		}
		return $thumbnail;
	}

	/**
	 * Hijack WooCommerce shop template with modern full-experience shop.
	 *
	 * @param string $template
	 * @return string
	 */
	/**
	 * Inject custom CSS to completely remove WordPress theme header & menu on shop pages
	 * when custom storefront takeover is enabled.
	 */
	/**
	 * True when the current front request should use bare React storefront (no WP theme chrome).
	 *
	 * @return bool
	 */
	public static function is_bare_storefront_request() {
		$settings = self::get_settings();
		if ( empty( $settings['enable_shop_takeover'] ) ) {
			return false;
		}
		if ( self::is_site_home_request() ) {
			return true;
		}
		if ( ( function_exists( 'is_shop' ) && is_shop() ) || ( function_exists( 'is_product_taxonomy' ) && is_product_taxonomy() ) ) {
			return true;
		}
		if ( ! empty( $settings['takeover_front_page'] ) && ( is_front_page() || is_home() ) ) {
			return true;
		}
		global $post;
		if ( ! empty( $post ) && is_a( $post, 'WP_Post' ) ) {
			if ( has_shortcode( $post->post_content, 'scraped_shop' ) || has_shortcode( $post->post_content, 'modern_shop' ) ) {
				return true;
			}
		}
		return false;
	}

	/**
	 * Strip every theme/plugin front asset so only the React storefront ships.
	 */
	public static function strip_all_theme_assets() {
		if ( is_admin() || ! empty( $GLOBALS['amphp_bare_storefront'] ) ) {
			return;
		}
		if ( ! self::is_bare_storefront_request() ) {
			return;
		}
		global $wp_styles, $wp_scripts;
		$keep_style = array( 'amphp-storefront', 'admin-bar', 'dashicons' );
		$keep_script = array( 'amphp-storefront', 'admin-bar', 'hoverintent-js', 'hoverIntent', 'jquery', 'jquery-core', 'jquery-migrate' );

		// Only dequeue from print queue — do NOT deregister (breaks late printers / our bundle).
		if ( $wp_styles instanceof \WP_Styles ) {
			foreach ( array_keys( (array) $wp_styles->queue ) as $i ) {
				$handle = $wp_styles->queue[ $i ] ?? null;
			}
			foreach ( (array) $wp_styles->queue as $handle ) {
				if ( $handle && ! in_array( $handle, $keep_style, true ) ) {
					wp_dequeue_style( $handle );
				}
			}
		}
		if ( $wp_scripts instanceof \WP_Scripts ) {
			foreach ( (array) $wp_scripts->queue as $handle ) {
				if ( $handle && ! in_array( $handle, $keep_script, true ) ) {
					wp_dequeue_script( $handle );
				}
			}
		}
	}

	public static function inject_custom_header_suppression_css() {
		// Bare takeover renders its own document — no theme CSS to suppress.
		if ( ! empty( $GLOBALS['amphp_bare_storefront'] ) ) {
			return;
		}
		$settings = self::get_settings();
		if ( empty( $settings['enable_shop_takeover'] ) || empty( $settings['replace_site_header'] ) ) {
			return;
		}
		if ( ! self::is_bare_storefront_request() ) {
			return;
		}
		?>
		<style id="scraper-suppress-wp-theme-header">
			/* Kill WP theme chrome when shortcode is embedded in a theme template */
			body.amphp-react-storefront header:not(.sf-header):not(.sf-header-wrap),
			body.amphp-react-storefront #masthead,
			body.amphp-react-storefront .site-header,
			body.amphp-react-storefront #site-header,
			body.amphp-react-storefront .elementor-location-header,
			body.amphp-react-storefront .ast-main-header-wrap,
			body.amphp-react-storefront footer.site-footer,
			body.amphp-react-storefront #colophon,
			body.amphp-react-storefront .site-footer,
			body.amphp-react-storefront .elementor-location-footer,
			body.amphp-react-storefront .widget-area,
			body.amphp-react-storefront aside.widget-area,
			body.amphp-react-storefront #secondary,
			body.amphp-react-storefront .sidebar,
			body.amphp-react-storefront nav.main-navigation,
			body.amphp-react-storefront .storefront-primary-navigation,
			body.amphp-react-storefront .woocommerce-breadcrumb,
			body.amphp-react-storefront .entry-header,
			body.amphp-react-storefront .page-title,
			body.amphp-react-storefront .wp-block-template-part {
				display: none !important;
				height: 0 !important; overflow: hidden !important; margin: 0 !important; padding: 0 !important;
			}
			body.amphp-react-storefront .site-content,
			body.amphp-react-storefront #content,
			body.amphp-react-storefront #primary,
			body.amphp-react-storefront .content-area,
			body.amphp-react-storefront main {
				margin: 0 !important; padding: 0 !important; max-width: none !important; width: 100% !important;
			}
		</style>
		<?php
	}

	/**
	 * Hijack WooCommerce shop template with modern full-experience shop.
	 *
	 * @param string $template
	 * @return string
	 */

	/**
	 * Absolute path to plugin native WP page template.
	 */
	public static function get_native_shop_template_path() {
		return plugin_dir_path( __FILE__ ) . 'templates/native-shop.php';
	}

	/**
	 * Register "Native WP shop" in the page template dropdown.
	 *
	 * @param array $templates
	 * @return array
	 */
	public static function register_native_page_templates( $templates ) {
		$templates['templates/native-shop.php'] = 'فروشگاه بومی وردپرس';
		return $templates;
	}

	/**
	 * Load plugin file when a page uses the native shop template.
	 *
	 * @param string $template
	 * @return string
	 */
	public static function maybe_load_native_page_template( $template ) {
		if ( is_admin() || ! is_singular( 'page' ) ) {
			return $template;
		}
		/* v13.3.32: صفحهٔ خانه همیشه React — قالب native را اینجا بارگذاری نکن */
		$settings = self::get_settings();
		if ( ! empty( $settings['enable_shop_takeover'] ) && self::is_site_home_request() ) {
			return $template;
		}
		$page_template = get_page_template_slug( get_queried_object_id() );
		if ( $page_template !== 'templates/native-shop.php' && $page_template !== 'native-shop.php' ) {
			// Also allow meta-selected fallback page without explicit template slug if content has shortcode only
			return $template;
		}
		$path = self::get_native_shop_template_path();
		if ( is_readable( $path ) ) {
			return $path;
		}
		return $template;
	}

	/**
	 * Create or repair the native fallback shop page (theme chrome + shortcode).
	 *
	 * @param bool $assign_wc_shop If true and WC shop empty/missing, set this page as WC shop.
	 * @return array{id:int,url:string,created:bool,message:string}
	 */

	/**
	 * Copy native-shop.php into the active theme so the page template
	 * keeps working after the plugin is deactivated.
	 *
	 * @return bool
	 */
	public static function sync_native_template_to_theme() {
		$src = self::get_native_shop_template_path();
		if ( ! is_readable( $src ) ) {
			return false;
		}
		$theme_dir = trailingslashit( get_stylesheet_directory() );
		if ( ! $theme_dir || ! is_dir( $theme_dir ) ) {
			return false;
		}
		$dest_dir = $theme_dir . 'templates';
		if ( ! is_dir( $dest_dir ) ) {
			// phpcs:ignore WordPress.WP.AlternativeFunctions.file_system_operations_mkdir
			@mkdir( $dest_dir, 0755, true );
		}
		$dest = $dest_dir . '/native-shop.php';
		// Also place at theme root for older WP template discovery
		$dest_root = $theme_dir . 'native-shop.php';
		$ok = false;
		// phpcs:ignore WordPress.WP.AlternativeFunctions.file_system_operations_copy
		if ( @copy( $src, $dest ) ) {
			$ok = true;
		}
		// phpcs:ignore WordPress.WP.AlternativeFunctions.file_system_operations_copy
		@copy( $src, $dest_root );
		return $ok;
	}

	public static function ensure_fallback_shop_page( $assign_wc_shop = null ) {
		$settings = self::get_settings();
		if ( null === $assign_wc_shop ) {
			$assign_wc_shop = ! empty( $settings['set_wc_shop_to_fallback'] );
		}
		$auto = ! isset( $settings['auto_create_fallback_page'] ) || ! empty( $settings['auto_create_fallback_page'] );
		$page_id = intval( $settings['native_fallback_page_id'] ?? 0 );
		if ( $page_id <= 0 ) {
			$page_id = intval( get_option( 'scraper_native_fallback_page_id', 0 ) );
		}
		$created = false;
		$title = (string) ( $settings['shop_title'] ?? 'فروشگاه' );
		if ( $title === '' ) {
			$title = 'فروشگاه';
		}
		$fallback_title = $title . ' — پشتیبان';

		// Validate existing
		if ( $page_id > 0 ) {
			$post = get_post( $page_id );
			if ( ! $post || $post->post_status === 'trash' || $post->post_type !== 'page' ) {
				$page_id = 0;
			}
		}

		// Find by meta / slug
		if ( $page_id <= 0 ) {
			$found = get_posts( array(
				'post_type'      => 'page',
				'post_status'    => array( 'publish', 'draft', 'private' ),
				'posts_per_page' => 1,
				'meta_key'       => '_amphp_native_fallback_shop',
				'meta_value'     => '1',
				'fields'         => 'ids',
			) );
			if ( ! empty( $found ) ) {
				$page_id = (int) $found[0];
			}
		}
		if ( $page_id <= 0 ) {
			$by_path = get_page_by_path( 'amphp-shop-fallback' );
			if ( $by_path && ! is_wp_error( $by_path ) ) {
				$page_id = (int) $by_path->ID;
			}
		}

		// Copy template into active theme so it survives plugin deactivation
		self::sync_native_template_to_theme();

		if ( $page_id <= 0 && $auto ) {
			// WC-native shortcode so the page still lists products if plugin is off
			$content = "<!-- wp:shortcode -->\n[products limit=\"24\" columns=\"4\" orderby=\"date\"]\n<!-- /wp:shortcode -->\n\n"
				. "<!-- برگهٔ پشتیبان فروشگاه بومی وردپرس -->\n";
			$page_id = wp_insert_post( array(
				'post_title'   => $fallback_title,
				'post_name'    => 'amphp-shop-fallback',
				'post_content' => $content,
				'post_status'  => 'publish',
				'post_type'    => 'page',
				'post_author'  => get_current_user_id() ?: 1,
			), true );
			if ( is_wp_error( $page_id ) ) {
				return array(
					'id'      => 0,
					'url'     => '',
					'created' => false,
					'message' => $page_id->get_error_message(),
				);
			}
			$page_id = (int) $page_id;
			$created = true;
		}

		if ( $page_id > 0 ) {
			update_post_meta( $page_id, '_amphp_native_fallback_shop', '1' );
			update_post_meta( $page_id, '_wp_page_template', 'templates/native-shop.php' );
			// Ensure shortcode present if content empty
			$post = get_post( $page_id );
			if ( $post && trim( wp_strip_all_tags( $post->post_content ) ) === '' ) {
				wp_update_post( array(
					'ID'           => $page_id,
					'post_content' => '[products limit="24" columns="4"]\n',
				) );
			}
			self::sync_native_template_to_theme();
			update_option( 'scraper_native_fallback_page_id', $page_id, false );
			// v13.3.32: برگهٔ پشتیبان ≠ صفحهٔ فروشگاه اصلی — shop_page_id را روی پشتیبان ننویس
			$settings['native_fallback_page_id'] = $page_id;
			update_option( self::OPTION_NAME, $settings );

			/* v13.3.32: فقط وقتی صریحاً خواسته شده و takeover React خاموش است،
			   فروشگاه ووکامرس را روی پشتیبان بگذار — وگرنه ویترین React می‌میرد. */
			$react_takeover = ! empty( $settings['enable_shop_takeover'] );
			$tpl_now = (string) ( $settings['store_template'] ?? 'digikala' );
			$want_native_primary = ( $tpl_now === 'native-wp' || $tpl_now === 'native' );
			if ( $assign_wc_shop && function_exists( 'wc_get_page_id' ) && ( ! $react_takeover || $want_native_primary ) ) {
				$wc_shop = (int) wc_get_page_id( 'shop' );
				$need_set = ( $wc_shop <= 0 || get_post_status( $wc_shop ) === false || get_post_status( $wc_shop ) === 'trash' );
				if ( $need_set && ! empty( $settings['set_wc_shop_to_fallback'] ) ) {
					update_option( 'woocommerce_shop_page_id', $page_id );
				}
			}
		}

		$url = $page_id > 0 ? get_permalink( $page_id ) : '';
		return array(
			'id'      => $page_id,
			'url'     => $url ? (string) $url : '',
			'created' => $created,
			'message' => $page_id > 0
				? ( $created ? 'برگه پشتیبان ساخته شد.' : 'برگه پشتیبان آماده است.' )
				: 'ساخت برگه پشتیبان ناموفق بود.',
			'template'=> 'templates/native-shop.php',
		);
	}

	/**
	 * admin_init soft ensure (non-blocking).
	 */
	public static function maybe_ensure_fallback_shop_page() {
		if ( ! current_user_can( 'manage_options' ) ) {
			return;
		}
		$settings = self::get_settings();
		if ( empty( $settings['enable_native_wp_template'] ) && empty( $settings['auto_create_fallback_page'] ) ) {
			return;
		}
		$id = intval( $settings['native_fallback_page_id'] ?? 0 );
		if ( $id > 0 && get_post_status( $id ) ) {
			return;
		}
		// Throttle
		if ( get_transient( 'amphp_fb_page_checked' ) ) {
			return;
		}
		set_transient( 'amphp_fb_page_checked', 1, 10 * MINUTE_IN_SECONDS );
		try {
			self::ensure_fallback_shop_page( false );
		} catch ( \Throwable $e ) {
			// ignore
		}
	}

	/**
	 * AJAX: create/repair fallback page from admin button.
	 */
	
	/**
	 * v13.3.32: ذخیرهٔ خودکار تنظیمات ادمین (AJAX) بدون رفرش صفحه.
	 */
	public static function ajax_autosave_settings() {
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_send_json_error( array( 'message' => 'دسترسی غیرمجاز' ), 403 );
		}
		check_ajax_referer( 'scraper_shop_admin_nonce', 'nonce' );

		// Reuse POST field parsing from full save by simulating the same keys
		if ( empty( $_POST ) || count( $_POST ) < 3 ) {
			wp_send_json_error( array( 'message' => 'داده خالی' ) );
		}

		// Build settings the same way as render_admin_settings_page save block
		// Call internal merge helper
		try {
			$new_settings = self::build_settings_from_request();
			if ( ! is_array( $new_settings ) || ! $new_settings ) {
				wp_send_json_error( array( 'message' => 'ساخت تنظیمات ناموفق' ) );
			}
			update_option( self::OPTION_NAME, $new_settings );
			delete_transient( 'scraper_shop_cached_products' );

			// Light side-effects (no heavy ensure loops)
			if ( ! empty( $new_settings['enable_shop_takeover'] ) ) {
				$_tpl = (string) ( $new_settings['store_template'] ?? 'digikala' );
				if ( $_tpl !== 'native-wp' && $_tpl !== 'native' ) {
					$new_settings['set_wc_shop_to_fallback'] = false;
					update_option( self::OPTION_NAME, $new_settings );
				}
				try {
					self::maybe_detach_fallback_from_primary_shop();
				} catch ( \Throwable $e ) { /* ignore */ }
			}

			wp_send_json_success(
				array(
					'message'   => 'ذخیره شد',
					'saved_at'  => current_time( 'H:i:s' ),
					'version'   => '13.3.32',
					'takeover'  => ! empty( $new_settings['enable_shop_takeover'] ),
					'template'  => (string) ( $new_settings['store_template'] ?? '' ),
					'wc_fb'     => ! empty( $new_settings['set_wc_shop_to_fallback'] ),
				)
			);
		} catch ( \Throwable $e ) {
			wp_send_json_error( array( 'message' => $e->getMessage() ) );
		}
	}

	/**
	 * v13.3.32: استخراج آرایهٔ تنظیمات از درخواست POST (ذخیره دستی و خودکار مشترک).
	 *
	 * @return array
	 */
	public static function build_settings_from_request() {
		$__post_cs = sanitize_key( $_POST['catalog_source'] ?? '' );
		if ( ! in_array( $__post_cs, array( 'scraper', 'woocommerce', 'merge' ), true ) ) {
			$__post_cs = ! empty( $_POST['enable_scraped_products'] ) ? 'scraper' : 'woocommerce';
		}
		$__post_mp = sanitize_key( $_POST['catalog_merge_prefer'] ?? 'scraper' );
		if ( ! in_array( $__post_mp, array( 'scraper', 'woocommerce', 'keep_both' ), true ) ) {
			$__post_mp = 'scraper';
		}

		// Start from current settings so missing fields (other tabs) are preserved on partial autosave
		$cur = self::get_settings();
		$posted = array();
		// Only overwrite keys that appear in POST (autosave sends whole form)
		$map_bool = array(
			'enable_shop_takeover', 'takeover_front_page', 'enable_native_wp_template',
			'auto_create_fallback_page', 'enable_404_shop_redirect', 'set_wc_shop_to_fallback',
			'enable_support_chat', 'enable_custom_checkout', 'checkout_require_login',
			'checkout_show_gateways', 'checkout_show_shipping', 'checkout_show_map',
			'show_top_bar', 'show_features_banner', 'show_animated_stats', 'show_special_badge',
			'show_product_updated_time',
			'sticky_header', 'enable_scraped_products', 'replace_site_header',
			'enable_wp_cron_sync', 'chat_field_name_enable', 'chat_field_name_required',
			'chat_field_phone_enable', 'chat_field_phone_required', 'chat_field_email_enable',
			'chat_field_email_required',
		);
		foreach ( $map_bool as $k ) {
			if ( array_key_exists( $k, $_POST ) ) {
				$v = $_POST[ $k ];
				if ( $k === 'set_wc_shop_to_fallback' ) {
					$posted[ $k ] = ( (string) $v === '1' );
				} else {
					$posted[ $k ] = ! empty( $v ) && (string) $v !== '0';
				}
			}
		}
		$map_text = array(
			'shop_title', 'shop_subtitle', 'contact_phone', 'support_hours', 'accent_color',
			'currency_symbol', 'store_template', 'store_palette', 'shop_title_font',
			'shop_title_custom_font', 'shop_title_font_size', 'shop_title_font_weight',
			'default_column_layout', 'top_bar_notice', 'chat_window_title', 'chat_welcome_message',
			'chat_button_position', 'ai_support_name', 'ai_system_prompt', 'checkout_title',
			'checkout_note', 'checkout_cod_label', 'checkout_success_msg', 'wp_cron_interval',
			'bale_token', 'bale_chat_id', 'telegram_token', 'telegram_chat_id', 'rubika_token',
			'rubika_chat_id', 'catalog_source', 'catalog_merge_prefer',
		);
		foreach ( $map_text as $k ) {
			if ( array_key_exists( $k, $_POST ) ) {
				if ( in_array( $k, array( 'chat_welcome_message', 'ai_system_prompt', 'checkout_note', 'checkout_success_msg' ), true ) ) {
					$posted[ $k ] = sanitize_textarea_field( wp_unslash( (string) $_POST[ $k ] ) );
				} else {
					$posted[ $k ] = sanitize_text_field( wp_unslash( (string) $_POST[ $k ] ) );
				}
			}
		}
		if ( array_key_exists( 'catalog_source', $_POST ) || array_key_exists( 'enable_scraped_products', $_POST ) ) {
			$posted['catalog_source'] = $__post_cs;
			$posted['enable_scraped_products'] = ( 'woocommerce' !== $__post_cs );
		}
		if ( array_key_exists( 'catalog_merge_prefer', $_POST ) ) {
			$posted['catalog_merge_prefer'] = $__post_mp;
		}
		if ( array_key_exists( 'products_per_page', $_POST ) ) {
			$posted['products_per_page'] = max( 1, min( 200, intval( $_POST['products_per_page'] ) ) );
		}
		if ( array_key_exists( 'native_fallback_page_id', $_POST ) ) {
			$posted['native_fallback_page_id'] = intval( $_POST['native_fallback_page_id'] );
		}
		// checkout field toggles
		foreach ( $_POST as $pk => $pv ) {
			$pk = (string) $pk;
			if ( strpos( $pk, 'checkout_field_' ) === 0 ) {
				$posted[ sanitize_key( $pk ) ] = ! empty( $pv ) && (string) $pv !== '0';
			}
		}

		$merged = array_merge( is_array( $cur ) ? $cur : array(), $posted );

		/* v13.3.32: خانهٔ سایت همیشه React وقتی takeover روشن است */
		if ( ! empty( $merged['enable_shop_takeover'] ) ) {
			$merged['takeover_front_page'] = true;
		}

		// Keep accent in sync with palette when palette posted
		if ( ! empty( $merged['store_palette'] ) ) {
			$__pal_map = array(
				'digikala-red' => '#ef394e', 'snapp-green' => '#00d170', 'basalam-coral' => '#ff6b35',
				'torob-red' => '#d32f2f', 'digistyle-rose' => '#e11d48', 'technolife-blue' => '#0284c7',
				'royal-blue' => '#2563eb', 'luxury-purple' => '#7c3aed', 'amber-gold' => '#d97706',
				'persian-turquoise' => '#0d9488', 'midnight-ink' => '#1e293b', 'forest' => '#166534',
				'sunset' => '#ea580c',
			);
			$pal = (string) $merged['store_palette'];
			if ( isset( $__pal_map[ $pal ] ) && empty( $_POST['accent_color'] ) ) {
				$merged['accent_color'] = $__pal_map[ $pal ];
			}
		}
		return $merged;
	}

	/**
	 * v13.3.45: REST endpoint that takes control of the plugin settings.
	 *
	 * Routes (all require the manage_options capability; cookie authentication
	 * needs the wp_rest nonce, Application Passwords work over HTTPS):
	 *
	 *   GET    /wp-json/amphp/v1/settings          current settings (secrets masked)
	 *   GET    /wp-json/amphp/v1/settings/schema   types, defaults and allowed values
	 *   POST   /wp-json/amphp/v1/settings          partial update (only supplied keys)
	 *   DELETE /wp-json/amphp/v1/settings          reset every setting to its default
	 */
	public static function register_settings_routes() {
		$permission = array( __CLASS__, 'settings_route_permission' );
		register_rest_route( 'amphp/v1', '/settings', array(
			array(
				'methods'             => 'GET',
				'permission_callback' => $permission,
				'callback'            => array( __CLASS__, 'rest_get_settings' ),
			),
			array(
				'methods'             => 'POST, PATCH, PUT',
				'permission_callback' => $permission,
				'callback'            => array( __CLASS__, 'rest_update_settings' ),
			),
			array(
				'methods'             => 'DELETE',
				'permission_callback' => $permission,
				'callback'            => array( __CLASS__, 'rest_reset_settings' ),
			),
		) );
		register_rest_route( 'amphp/v1', '/settings/schema', array(
			'methods'             => 'GET',
			'permission_callback' => $permission,
			'callback'            => array( __CLASS__, 'rest_get_settings_schema' ),
		) );
	}

	/**
	 * Administrators only. WordPress core already rejects cookie-authenticated
	 * REST requests without a valid wp_rest nonce and authenticates
	 * Application Passwords before the permission callback runs.
	 */
	public static function settings_route_permission() {
		return current_user_can( 'manage_options' );
	}

	/**
	 * GET /amphp/v1/settings
	 *
	 * @param WP_REST_Request $request
	 * @return WP_REST_Response|WP_Error
	 */
	public static function rest_get_settings( $request ) {
		$reveal = self::settings_request_flag( $request, 'reveal_secrets' );
		$data   = self::settings_rest_payload( $reveal );

		$keys = $request->get_param( 'keys' );
		if ( is_string( $keys ) && '' !== trim( $keys ) ) {
			$wanted  = array_values( array_filter( array_map( 'trim', explode( ',', $keys ) ) ) );
			$schema  = self::get_settings_schema();
			$unknown = array_values( array_diff( $wanted, array_keys( $schema ) ) );
			if ( $unknown ) {
				return new WP_Error(
					'amphp_unknown_setting',
					'Unknown setting key(s): ' . implode( ', ', $unknown ),
					array( 'status' => 400, 'unknown_keys' => $unknown )
				);
			}
			$data['settings'] = array_intersect_key( $data['settings'], array_flip( $wanted ) );
		}

		return self::settings_rest_response( $data );
	}

	/**
	 * GET /amphp/v1/settings/schema
	 *
	 * @return WP_REST_Response
	 */
	public static function rest_get_settings_schema() {
		$schema = self::get_settings_schema();
		return self::settings_rest_response( array(
			'ok'              => true,
			'version'         => self::VERSION,
			'option'          => self::OPTION_NAME,
			'count'           => count( $schema ),
			'keys'            => $schema,
			'palette_accents' => self::settings_palette_accents(),
			'rules'           => array(
				'partial_update' => 'Only the keys present in the request body are changed.',
				'null'           => 'null resets a key to its default; for secret keys null keeps the stored value (send an empty string to clear it).',
				'boolean'        => 'true/false, 1/0, "1"/"0", "true"/"false", "yes"/"no", "on"/"off".',
				'number'         => 'Numbers outside the documented range are clamped and reported in "clamped".',
				'enum'           => 'A value outside the enum list is rejected with HTTP 400 and nothing is written.',
				'secret'         => 'Secret values are returned as {"masked":true,"length":N} unless reveal_secrets=1.',
				'derived'        => 'catalog_source implies enable_scraped_products; store_palette implies accent_color unless accent_color is supplied; enable_shop_takeover implies takeover_front_page.',
				'atomic'         => 'If any key is unknown or invalid the whole request is rejected and no setting changes.',
			),
		) );
	}

	/**
	 * POST|PATCH|PUT /amphp/v1/settings — partial update.
	 *
	 * @param WP_REST_Request $request
	 * @return WP_REST_Response|WP_Error
	 */
	public static function rest_update_settings( $request ) {
		return self::rest_apply_settings( $request, false );
	}

	/**
	 * DELETE /amphp/v1/settings — reset every setting to its default.
	 *
	 * @param WP_REST_Request $request
	 * @return WP_REST_Response|WP_Error
	 */
	public static function rest_reset_settings( $request ) {
		return self::rest_apply_settings( $request, true );
	}

	/**
	 * Shared write handler for the settings endpoint.
	 *
	 * @param WP_REST_Request $request
	 * @param bool            $force_reset
	 * @return WP_REST_Response|WP_Error
	 */
	private static function rest_apply_settings( $request, $force_reset ) {
		$body = $request->get_json_params();
		if ( null !== $body && ! is_array( $body ) ) {
			return new WP_Error( 'amphp_invalid_body', 'The request body must be a JSON object.', array( 'status' => 400 ) );
		}
		if ( is_array( $body ) && $body && self::settings_is_list( $body ) ) {
			return new WP_Error( 'amphp_invalid_body', 'The request body must be a JSON object of setting keys.', array( 'status' => 400 ) );
		}
		if ( ! is_array( $body ) || ! $body ) {
			$body = $request->get_body_params();
		}
		if ( ! is_array( $body ) ) {
			$body = array();
		}

		$reset  = $force_reset || self::settings_request_flag( $request, 'reset' );
		$dry    = self::settings_request_flag( $request, 'dry_run' );
		$reveal = self::settings_request_flag( $request, 'reveal_secrets' );

		if ( array_key_exists( 'settings', $body ) && ! is_array( $body['settings'] ) ) {
			return new WP_Error( 'amphp_invalid_body', 'The "settings" member must be an object of setting keys.', array( 'status' => 400 ) );
		}
		$input = ( isset( $body['settings'] ) && is_array( $body['settings'] ) ) ? $body['settings'] : $body;
		unset( $input['settings'], $input['reset'], $input['dry_run'], $input['reveal_secrets'] );

		if ( ! $input && ! $reset ) {
			return new WP_Error( 'amphp_empty_payload', 'No setting was supplied. Send {"settings":{...}} or a flat object of setting keys.', array( 'status' => 400 ) );
		}

		$defaults = self::get_default_settings();
		$base     = $reset ? $defaults : self::get_settings();
		$check    = self::sanitize_settings_input( $input );
		if ( $check['invalid'] ) {
			return new WP_Error(
				'amphp_invalid_settings',
				'Nothing was written. Invalid setting(s): ' . implode( ', ', array_keys( $check['invalid'] ) ),
				array( 'status' => 400, 'invalid' => $check['invalid'] )
			);
		}

		$values  = $check['values'];
		$derived = array();

		// catalog_source is the source of truth; enable_scraped_products follows it.
		if ( array_key_exists( 'catalog_source', $values ) ) {
			$want = ( 'woocommerce' !== $values['catalog_source'] );
			if ( ! array_key_exists( 'enable_scraped_products', $values ) || $values['enable_scraped_products'] !== $want ) {
				$values['enable_scraped_products'] = $want;
				$derived['enable_scraped_products'] = $want;
			}
		} elseif ( array_key_exists( 'enable_scraped_products', $values ) ) {
			$current_source = (string) ( $base['catalog_source'] ?? 'scraper' );
			if ( ! $values['enable_scraped_products'] ) {
				$values['catalog_source'] = 'woocommerce';
			} elseif ( 'woocommerce' === $current_source ) {
				$values['catalog_source'] = 'scraper';
			}
			if ( array_key_exists( 'catalog_source', $values ) ) {
				$derived['catalog_source'] = $values['catalog_source'];
			}
		}

		// A palette carries its accent colour unless the caller sets one explicitly.
		if ( array_key_exists( 'store_palette', $values ) && ! array_key_exists( 'accent_color', $values ) ) {
			$accents = self::settings_palette_accents();
			if ( isset( $accents[ $values['store_palette'] ] ) ) {
				$values['accent_color']   = $accents[ $values['store_palette'] ];
				$derived['accent_color'] = $values['accent_color'];
			}
		}

		// The React storefront always owns the front page while takeover is on.
		if ( ! empty( $values['enable_shop_takeover'] ) && empty( $values['takeover_front_page'] ) ) {
			$values['takeover_front_page']   = true;
			$derived['takeover_front_page'] = true;
		}

		$new       = array_merge( $base, $values );
		$updated   = array();
		$unchanged = array();
		foreach ( $values as $key => $value ) {
			if ( array_key_exists( $key, $base ) && $base[ $key ] == $value ) { // phpcs:ignore WordPress.PHP.StrictComparisons.LooseComparison
				$unchanged[] = $key;
			} else {
				$updated[] = $key;
			}
		}

		$result = array(
			'updated'      => $updated,
			'unchanged'    => $unchanged,
			'clamped'      => $check['clamped'],
			'derived'      => $derived,
			'reset'        => (bool) $reset,
			'dry_run'      => (bool) $dry,
			'side_effects' => array(),
			'saved_at'     => null,
		);

		if ( $dry ) {
			$result['would_update'] = $updated;
			return self::settings_rest_response( array_merge( self::settings_rest_payload( $reveal ), $result ) );
		}

		// Nothing to do: keep the stored option, caches and cron untouched.
		if ( ! $reset && ! $updated ) {
			$result['noop'] = true;
			return self::settings_rest_response( array_merge( self::settings_rest_payload( $reveal ), $result ) );
		}

		$side_effects = array();

		update_option( self::OPTION_NAME, $new );
		delete_transient( 'scraper_shop_cached_products' );
		$side_effects[] = 'product_cache_cleared';

		// get_settings() reads the font from connections.json, so keep that file in sync.
		if ( $reset || array_key_exists( 'shop_title_font', $values ) ) {
			try {
				self::sync_ui_font_to_connections( (string) ( $new['shop_title_font'] ?? 'vazirmatn' ) );
				$side_effects[] = 'ui_font_synced';
			} catch ( \Throwable $e ) {
				$side_effects[] = 'ui_font_sync_failed';
			}
		}

		$fallback_keys = array( 'enable_native_wp_template', 'auto_create_fallback_page', 'set_wc_shop_to_fallback', 'native_fallback_page_id' );
		if ( $reset || array_intersect( array_keys( $values ), $fallback_keys ) ) {
			if ( ! empty( $new['enable_native_wp_template'] ) || ! empty( $new['auto_create_fallback_page'] ) ) {
				try {
					$fb = self::ensure_fallback_shop_page( ! empty( $new['set_wc_shop_to_fallback'] ) );
					if ( ! empty( $fb['id'] ) ) {
						$new['native_fallback_page_id']   = (int) $fb['id'];
						$derived['native_fallback_page_id'] = (int) $fb['id'];
						update_option( self::OPTION_NAME, $new );
					}
					self::maybe_detach_fallback_from_primary_shop();
					$side_effects[] = 'fallback_page_ensured';
				} catch ( \Throwable $e ) {
					$side_effects[] = 'fallback_page_failed';
				}
			}
		}

		$primary_keys = array( 'enable_shop_takeover', 'store_template', 'native_fallback_page_id' );
		if ( ! empty( $new['enable_shop_takeover'] ) && ( $reset || array_intersect( array_keys( $values ), $primary_keys ) ) ) {
			try {
				$template = (string) ( $new['store_template'] ?? 'digikala' );
				if ( 'native-wp' !== $template && 'native' !== $template ) {
					// The React storefront owns the shop page; the fallback page must not replace it.
					$new['set_wc_shop_to_fallback']   = false;
					$derived['set_wc_shop_to_fallback'] = false;
				}
				$pid = self::ensure_primary_react_shop_page( $new, (int) ( $new['native_fallback_page_id'] ?? 0 ) );
				if ( $pid > 0 ) {
					$new['shop_page_id']     = (int) $pid;
					$derived['shop_page_id'] = (int) $pid;
					update_option( 'scraper_shop_page_id', (int) $pid, false );
					if ( function_exists( 'wc_get_page_id' ) ) {
						$wc_shop = (int) wc_get_page_id( 'shop' );
						$fb_id   = (int) ( $new['native_fallback_page_id'] ?? 0 );
						if ( $wc_shop <= 0 || $wc_shop === $fb_id ) {
							update_option( 'woocommerce_shop_page_id', (int) $pid );
						}
					}
				}
				update_option( self::OPTION_NAME, $new );
				self::maybe_detach_fallback_from_primary_shop();
				$side_effects[] = 'primary_shop_page_ensured';
			} catch ( \Throwable $e ) {
				$side_effects[] = 'primary_shop_page_failed';
			}
		}

		try {
			self::sync_wp_cron_schedule( $new );
			self::sync_ai_image_cron_schedule( $new );
			$side_effects[] = 'cron_synced';
		} catch ( \Throwable $e ) {
			$side_effects[] = 'cron_sync_failed';
		}

		self::record_settings_audit( array(
			'at'      => current_time( 'mysql' ),
			'user_id' => (int) get_current_user_id(),
			'source'  => 'rest',
			'reset'   => (bool) $reset,
			'keys'    => array_values( $updated ),
		) );

		// Report the final state: side effects may have overridden a supplied value.
		$final_updated   = array();
		$final_unchanged = array();
		foreach ( $values as $key => $value ) {
			$final = array_key_exists( $key, $new ) ? $new[ $key ] : null;
			if ( array_key_exists( $key, $base ) && $base[ $key ] == $final ) { // phpcs:ignore WordPress.PHP.StrictComparisons.LooseComparison
				$final_unchanged[] = $key;
			} else {
				$final_updated[] = $key;
			}
		}
		$result['updated']      = $final_updated;
		$result['unchanged']    = $final_unchanged;
		$result['derived']      = $derived;
		$result['side_effects'] = $side_effects;
		$result['saved_at']     = current_time( 'mysql' );

		return self::settings_rest_response( array_merge( self::settings_rest_payload( $reveal ), $result ) );
	}

	/**
	 * Validate and normalise the keys supplied by a client.
	 *
	 * @param array $input Raw key => value pairs.
	 * @return array { values: array, invalid: array, clamped: array }
	 */
	private static function sanitize_settings_input( $input ) {
		$defaults = self::get_default_settings();
		$schema   = self::get_settings_schema();
		$values   = array();
		$invalid  = array();
		$clamped  = array();

		foreach ( $input as $key => $value ) {
			$key = (string) $key;
			if ( ! isset( $schema[ $key ] ) ) {
				$invalid[ $key ] = array(
					'reason'  => 'unknown_key',
					'message' => 'This key is not a plugin setting. Fetch /amphp/v1/settings/schema for the writable keys.',
				);
				continue;
			}
			$spec = $schema[ $key ];
			$type = $spec['type'];

			if ( null === $value ) {
				if ( ! empty( $spec['secret'] ) ) {
					continue; // null keeps the stored secret.
				}
				$values[ $key ] = $defaults[ $key ];
				continue;
			}
			if ( is_array( $value ) || is_object( $value ) ) {
				$invalid[ $key ] = array(
					'reason'  => 'invalid_type',
					'message' => 'Expected a ' . $type . ' value.',
				);
				continue;
			}

			if ( 'boolean' === $type ) {
				$bool = self::settings_to_bool( $value );
				if ( null === $bool ) {
					$invalid[ $key ] = array(
						'reason'  => 'invalid_boolean',
						'message' => 'Expected true/false, 1/0, "true"/"false", "yes"/"no" or "on"/"off".',
					);
					continue;
				}
				$values[ $key ] = $bool;
				continue;
			}

			if ( 'integer' === $type || 'number' === $type ) {
				if ( is_bool( $value ) || ! is_numeric( $value ) ) {
					$invalid[ $key ] = array(
						'reason'  => 'invalid_number',
						'message' => 'Expected a numeric value.',
					);
					continue;
				}
				$number = (float) $value;
				if ( ! is_finite( $number ) ) {
					$invalid[ $key ] = array(
						'reason'  => 'invalid_number',
						'message' => 'Expected a finite numeric value.',
					);
					continue;
				}
				if ( 'integer' === $type ) {
					// Convert inside the integer range; casting a larger float is undefined.
					if ( $number >= (float) PHP_INT_MAX ) {
						$number = PHP_INT_MAX;
					} elseif ( $number <= (float) PHP_INT_MIN ) {
						$number = PHP_INT_MIN;
					} else {
						$number = (int) $number;
					}
				} elseif ( floor( $number ) === $number && abs( $number ) < (float) PHP_INT_MAX ) {
					$number = (int) $number;
				}
				$min = isset( $spec['minimum'] ) ? $spec['minimum'] : null;
				$max = isset( $spec['maximum'] ) ? $spec['maximum'] : null;
				if ( null !== $min && $number < $min ) {
					$clamped[ $key ] = array( 'requested' => $value, 'stored' => $min );
					$number         = $min;
				} elseif ( null !== $max && $number > $max ) {
					$clamped[ $key ] = array( 'requested' => $value, 'stored' => $max );
					$number         = $max;
				}
				$values[ $key ] = $number;
				continue;
			}

			// Strings.
			if ( is_bool( $value ) ) {
				$invalid[ $key ] = array(
					'reason'  => 'invalid_type',
					'message' => 'Expected a string value.',
				);
				continue;
			}
			$raw     = (string) $value;
			$max_len = ! empty( $spec['multiline'] ) ? 20000 : ( ! empty( $spec['secret'] ) ? 500 : 1000 );
			if ( strlen( $raw ) > $max_len ) {
				$invalid[ $key ] = array(
					'reason'  => 'too_long',
					'message' => 'The value is longer than ' . $max_len . ' bytes.',
				);
				continue;
			}
			$clean = ! empty( $spec['multiline'] )
				? sanitize_textarea_field( wp_unslash( $raw ) )
				: sanitize_text_field( wp_unslash( $raw ) );
			if ( ! empty( $spec['secret'] ) ) {
				$clean = trim( $clean );
			}

			if ( isset( $spec['enum'] ) ) {
				$clean = trim( $clean );
				if ( ! in_array( $clean, $spec['enum'], true ) ) {
					$invalid[ $key ] = array(
						'reason'  => 'not_allowed',
						'message' => 'Allowed values: ' . implode( ', ', $spec['enum'] ),
						'allowed' => array_values( $spec['enum'] ),
					);
					continue;
				}
			}

			switch ( $key ) {
				case 'accent_color':
					if ( ! preg_match( '/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/', $clean ) ) {
						$invalid[ $key ] = array(
							'reason'  => 'invalid_color',
							'message' => 'Expected a hex colour such as #2563eb.',
						);
						continue 2;
					}
					$clean = strtolower( $clean );
					break;
				case 'shipping_origin_lat':
				case 'shipping_origin_lng':
					$limit = ( 'shipping_origin_lat' === $key ) ? 90.0 : 180.0;
					if ( '' === $clean || ! is_numeric( $clean ) || abs( (float) $clean ) > $limit ) {
						$invalid[ $key ] = array(
							'reason'  => 'invalid_coordinate',
							'message' => 'Expected a number between -' . $limit . ' and ' . $limit . '.',
						);
						continue 2;
					}
					break;
				case 'ai_image_search_lang':
					if ( ! preg_match( '/^[a-zA-Z]{2}(-[a-zA-Z]{2,4})?$/', $clean ) ) {
						$invalid[ $key ] = array(
							'reason'  => 'invalid_language',
							'message' => 'Expected a language code such as fa or en-US.',
						);
						continue 2;
					}
					break;
			}

			$values[ $key ] = $clean;
		}

		return array(
			'values'  => $values,
			'invalid' => $invalid,
			'clamped' => $clamped,
		);
	}

	/**
	 * Describe every writable setting: type, default, allowed values and limits.
	 *
	 * @return array
	 */
	public static function get_settings_schema() {
		$defaults  = self::get_default_settings();
		$enums     = self::settings_enum_options();
		$decimals  = self::settings_decimal_keys();
		$multiline = self::settings_multiline_keys();
		$ranges    = self::settings_number_ranges();
		$schema    = array();

		foreach ( $defaults as $key => $default ) {
			if ( is_bool( $default ) ) {
				$type = 'boolean';
			} elseif ( in_array( $key, $decimals, true ) ) {
				$type = 'number';
			} elseif ( is_int( $default ) ) {
				$type = 'integer';
			} else {
				$type = 'string';
			}
			$entry = array(
				'type'    => $type,
				'default' => $default,
			);
			if ( isset( $enums[ $key ] ) ) {
				$entry['enum'] = array_values( $enums[ $key ] );
			}
			if ( isset( $ranges[ $key ] ) ) {
				$entry['minimum'] = $ranges[ $key ][0];
				if ( PHP_INT_MAX !== $ranges[ $key ][1] ) {
					$entry['maximum'] = $ranges[ $key ][1];
				}
			}
			if ( in_array( $key, $multiline, true ) ) {
				$entry['multiline'] = true;
			}
			if ( self::is_secret_setting( $key ) ) {
				$entry['secret'] = true;
			}
			$schema[ $key ] = $entry;
		}

		return $schema;
	}

	/**
	 * Keys whose values are credentials and must not be echoed back by default.
	 *
	 * @param string $key Setting key.
	 * @return bool
	 */
	public static function is_secret_setting( $key ) {
		return (bool) preg_match( '/(?:^|_)(api_key|token|secret|password)$/i', (string) $key );
	}

	/**
	 * @return array Allowed values for the settings that accept a fixed list.
	 */
	private static function settings_enum_options() {
		return array(
			'catalog_source'          => array( 'scraper', 'woocommerce', 'merge' ),
			'catalog_merge_prefer'    => array( 'scraper', 'woocommerce', 'keep_both' ),
			'default_column_layout'   => array( '1', '2' ),
			'store_template'          => array( 'digikala', 'snappshop', 'basalam', 'torob', 'digistyle', 'technolife', 'modern', 'midnight', 'minimal', 'bazaar', 'boutique', 'native-wp', 'native' ),
			'store_palette'           => array_keys( self::settings_palette_accents() ),
			'price_rounding'          => array( 'none', '1000', '10000' ),
			'fallback_price_behavior' => array( 'use_fallback', 'call_for_price' ),
			'chat_theme'              => array( 'royal-blue', 'cyberpunk-dark', 'emerald-whatsapp', 'magenta-rose', 'gold-vip', 'minimal-slate', 'aurora-gradient', 'sunset-coral', 'telegram-ocean', 'warm-caramel', 'mint-pastel', 'frosted-glass' ),
			'chat_button_style'       => array( 'pill-label', 'circle-glow', 'avatar-ring', 'frosted-glass', 'edge-tab', 'radar-pulse' ),
			'chat_button_position'    => array( 'left', 'right' ),
			'ai_coordination_mode'    => array( 'ai_first', 'ai_copilot', 'human_only', 'ai_only' ),
			'ai_provider'             => array( 'auto', 'openai', 'gemini' ),
			'analytics_source'        => array( 'internal', 'wordpress', 'hybrid' ),
			'wp_cron_interval'        => array( 'every_minute', 'every_5_mins', 'every_15_mins', 'every_30_mins', 'hourly', 'every_2_hours', 'every_6_hours', 'twicedaily', 'daily' ),
			'shop_title_font'         => array( 'vazirmatn', 'iranyekan', 'dana', 'yekanbakh', 'shabnam', 'sahel', 'iransans', 'morabba', 'parastoo', 'system', 'custom' ),
			'shop_title_font_size'    => array( 'small', 'normal', 'large', 'xlarge' ),
			'shop_title_font_weight'  => array( '500', '700', '800', '900' ),
		);
	}

	/**
	 * Accent colour shown by the admin panel for each store palette.
	 *
	 * @return array
	 */
	private static function settings_palette_accents() {
		return array(
			'digikala-red'      => '#ef394e',
			'snapp-green'       => '#00c073',
			'basalam-coral'     => '#df3826',
			'torob-red'         => '#d32f2f',
			'digistyle-rose'    => '#e11d48',
			'technolife-blue'   => '#0284c7',
			'royal-blue'        => '#2563eb',
			'luxury-purple'     => '#7c3aed',
			'amber-gold'        => '#d97706',
			'persian-turquoise' => '#0d9488',
			'midnight-ink'      => '#6366f1',
			'forest'            => '#16a34a',
			'sunset'            => '#f97316',
		);
	}

	/**
	 * @return array Numeric keys that accept decimals.
	 */
	private static function settings_decimal_keys() {
		return array(
			'free_shipping_threshold',
			'shipping_base_post',
			'shipping_base_chapar',
			'shipping_base_tipax',
			'shipping_per_kg',
			'price_markup_percent',
			'price_fixed_add',
			'default_fallback_price',
		);
	}

	/**
	 * @return array Keys that keep line breaks.
	 */
	private static function settings_multiline_keys() {
		return array( 'chat_welcome_message', 'ai_system_prompt', 'checkout_note', 'checkout_success_msg' );
	}

	/**
	 * @return array key => array( minimum, maximum )
	 */
	private static function settings_number_ranges() {
		return array(
			'products_per_page'       => array( 1, 200 ),
			'ai_image_batch_size'     => array( 1, 30 ),
			'native_fallback_page_id' => array( 0, PHP_INT_MAX ),
			'free_shipping_threshold' => array( 0, 1000000000000 ),
			'shipping_base_post'      => array( 0, 1000000000000 ),
			'shipping_base_chapar'    => array( 0, 1000000000000 ),
			'shipping_base_tipax'     => array( 0, 1000000000000 ),
			'shipping_per_kg'         => array( 0, 1000000000000 ),
			'price_markup_percent'    => array( -100, 100000 ),
			'price_fixed_add'         => array( -1000000000, 1000000000 ),
			'default_fallback_price'  => array( 0, 1000000000000 ),
		);
	}

	/**
	 * @param mixed $value Raw value.
	 * @return bool|null Normalised boolean, or null when the value is not a boolean.
	 */
	private static function settings_to_bool( $value ) {
		if ( is_bool( $value ) ) {
			return $value;
		}
		if ( is_int( $value ) || is_float( $value ) ) {
			if ( 1.0 === (float) $value ) {
				return true;
			}
			if ( 0.0 === (float) $value ) {
				return false;
			}
			return null;
		}
		if ( is_string( $value ) ) {
			$normalised = strtolower( trim( $value ) );
			if ( in_array( $normalised, array( '1', 'true', 'yes', 'on' ), true ) ) {
				return true;
			}
			if ( in_array( $normalised, array( '', '0', 'false', 'no', 'off' ), true ) ) {
				return false;
			}
		}
		return null;
	}

	/**
	 * @param array $array Decoded JSON body.
	 * @return bool True when the array came from a JSON list instead of an object.
	 */
	private static function settings_is_list( $array ) {
		return array_keys( $array ) === range( 0, count( $array ) - 1 );
	}

	/**
	 * Read a boolean flag from the query string or the request body.
	 *
	 * @param WP_REST_Request $request Request.
	 * @param string          $name    Flag name.
	 * @return bool
	 */
	private static function settings_request_flag( $request, $name ) {
		$value = $request->get_param( $name );
		if ( is_bool( $value ) ) {
			return $value;
		}
		if ( is_string( $value ) ) {
			return in_array( strtolower( trim( $value ) ), array( '1', 'true', 'yes', 'on' ), true );
		}
		return ! empty( $value );
	}

	/**
	 * Build the body of a settings response from the current state.
	 *
	 * @param bool $reveal Return secret values in clear text.
	 * @return array
	 */
	private static function settings_rest_payload( $reveal = false ) {
		$defaults  = self::get_default_settings();
		$effective = self::get_settings();
		$stored    = get_option( self::OPTION_NAME, array() );
		if ( ! is_array( $stored ) ) {
			$stored = array();
		}

		$settings  = array();
		$changed   = array();
		$overrides = array();
		foreach ( $defaults as $key => $default ) {
			$value  = array_key_exists( $key, $effective ) ? $effective[ $key ] : $default;
			$secret = self::is_secret_setting( $key );
			if ( $secret && ! $reveal && is_scalar( $value ) ) {
				$value = ( '' === (string) $value ) ? '' : array(
					'masked' => true,
					'length' => strlen( (string) $value ),
				);
			}
			$settings[ $key ] = $value;

			if ( array_key_exists( $key, $stored ) && $stored[ $key ] != $default ) { // phpcs:ignore WordPress.PHP.StrictComparisons.LooseComparison
				$changed[] = $key;
			}
			if ( ! $secret && array_key_exists( $key, $stored ) && $stored[ $key ] != ( array_key_exists( $key, $effective ) ? $effective[ $key ] : $default ) ) { // phpcs:ignore WordPress.PHP.StrictComparisons.LooseComparison
				$overrides[ $key ] = array(
					'stored'    => $stored[ $key ],
					'effective' => array_key_exists( $key, $effective ) ? $effective[ $key ] : $default,
				);
			}
		}

		$extra = array();
		foreach ( $effective as $key => $value ) {
			if ( array_key_exists( $key, $defaults ) ) {
				continue;
			}
			if ( ! $reveal && self::is_secret_setting( $key ) && is_scalar( $value ) && '' !== (string) $value ) {
				$value = array(
					'masked' => true,
					'length' => strlen( (string) $value ),
				);
			}
			$extra[ $key ] = $value;
		}

		$next_sync = wp_next_scheduled( 'scraper_auto_shop_cron_sync' );

		return array(
			'ok'                   => true,
			'version'              => self::VERSION,
			'option'               => self::OPTION_NAME,
			'secrets'              => $reveal ? 'revealed' : 'masked',
			'settings'             => $settings,
			'extra'                => $extra,
			'overrides'            => $overrides,
			'changed_from_defaults' => $changed,
			'state'                => array(
				'takeover'                => ! empty( $effective['enable_shop_takeover'] ),
				'template'                => (string) ( $effective['store_template'] ?? '' ),
				'catalog_source'          => self::resolve_catalog_source( $effective ),
				'shop_page_id'            => (int) ( $effective['shop_page_id'] ?? get_option( 'scraper_shop_page_id', 0 ) ),
				'native_fallback_page_id' => (int) ( $effective['native_fallback_page_id'] ?? 0 ),
				'wp_cron_interval'        => (string) ( $effective['wp_cron_interval'] ?? '' ),
				'cron_next_sync'          => $next_sync ? (int) $next_sync : null,
			),
			'audit'                => self::get_settings_audit(),
			'schema_url'           => rest_url( 'amphp/v1/settings/schema' ),
		);
	}

	/**
	 * @param array $data Response body.
	 * @return WP_REST_Response
	 */
	private static function settings_rest_response( $data ) {
		$response = rest_ensure_response( $data );
		if ( is_object( $response ) && method_exists( $response, 'header' ) ) {
			$response->header( 'Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0' );
		}
		return $response;
	}

	/**
	 * @return array Last settings changes made through the REST endpoint.
	 */
	private static function get_settings_audit() {
		$log = get_option( self::SETTINGS_AUDIT_OPTION, array() );
		return is_array( $log ) ? array_slice( $log, 0, 10 ) : array();
	}

	/**
	 * @param array $entry Audit entry without any setting value.
	 * @return void
	 */
	private static function record_settings_audit( $entry ) {
		$log = get_option( self::SETTINGS_AUDIT_OPTION, array() );
		if ( ! is_array( $log ) ) {
			$log = array();
		}
		array_unshift( $log, $entry );
		update_option( self::SETTINGS_AUDIT_OPTION, array_slice( $log, 0, 20 ), false );
	}

	public static function ajax_ensure_fallback_shop() {
		check_ajax_referer( 'scraper_shop_admin_nonce', 'nonce' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_send_json_error( 'دسترسی غیرمجاز.' );
		}
		$assign = ! empty( $_POST['assign_wc'] );
		$res = self::ensure_fallback_shop_page( $assign );
		if ( ! empty( $res['id'] ) ) {
			wp_send_json_success( $res );
		}
		wp_send_json_error( $res['message'] ?? 'خطا' );
	}

	/**
	 * On 404 (and optionally when React takeover target is broken), send visitors to fallback shop.
	 */
	public static function maybe_redirect_404_to_fallback_shop() {
		if ( is_admin() || wp_doing_ajax() || ( defined( 'REST_REQUEST' ) && REST_REQUEST ) ) {
			return;
		}
		$settings = self::get_settings();
		if ( empty( $settings['enable_404_shop_redirect'] ) ) {
			return;
		}
		if ( ! is_404() ) {
			return;
		}
		// Don't loop
		$fb_id = intval( $settings['native_fallback_page_id'] ?? 0 );
		if ( $fb_id <= 0 ) {
			$fb_id = intval( get_option( 'scraper_native_fallback_page_id', 0 ) );
		}
		if ( $fb_id <= 0 ) {
			$ensured = self::ensure_fallback_shop_page( false );
			$fb_id = intval( $ensured['id'] ?? 0 );
		}
		if ( $fb_id <= 0 ) {
			// Last resort: WooCommerce shop
			if ( function_exists( 'wc_get_page_id' ) ) {
				$fb_id = (int) wc_get_page_id( 'shop' );
			}
		}
		if ( $fb_id <= 0 ) {
			return;
		}
		$url = get_permalink( $fb_id );
		if ( ! $url ) {
			return;
		}
		// Avoid redirect loop if the 404 path is already the fallback slug
		$req = isset( $_SERVER['REQUEST_URI'] ) ? (string) $_SERVER['REQUEST_URI'] : '';
		$path = (string) ( wp_parse_url( $url, PHP_URL_PATH ) ?: '' );
		if ( $path && $req && strpos( $req, trim( $path, '/' ) ) !== false ) {
			return;
		}
		nocache_headers();
		wp_safe_redirect( $url, 302 );
		exit;
	}


	/**
	 * v13.3.32: اگر فروشگاه ووکامرس اشتباهاً روی برگهٔ «پشتیبان» نشسته و
	 * ویترین React فعال است، ارتباط را قطع کن تا رفرش دوباره native نیاید.
	 */
	public static function maybe_detach_fallback_from_primary_shop() {
		$settings = self::get_settings();
		$tpl = (string) ( $settings['store_template'] ?? 'digikala' );
		// فقط وقتی کاربر عمداً native را به‌عنوان ویترین اصلی خواسته، دست نزن
		if ( $tpl === 'native-wp' || $tpl === 'native' ) {
			return;
		}
		// اگر صریحاً خواسته پشتیبان = فروشگاه WC و takeover خاموش است، دست نزن
		if ( empty( $settings['enable_shop_takeover'] ) && ! empty( $settings['set_wc_shop_to_fallback'] ) ) {
			return;
		}
		$fb_id = intval( $settings['native_fallback_page_id'] ?? get_option( 'scraper_native_fallback_page_id', 0 ) );
		if ( $fb_id <= 0 ) {
			return;
		}

		// throttle: یک‌بار در هر درخواست / هر چند دقیقه روی فرانت
		static $done = false;
		if ( $done ) {
			return;
		}
		$done = true;

		$changed = false;
		$primary_id = 0;

		if ( function_exists( 'wc_get_page_id' ) ) {
			$wc_shop = (int) wc_get_page_id( 'shop' );
			if ( $wc_shop > 0 && $wc_shop === $fb_id ) {
				// بساز / پیدا کن برگهٔ اصلی فروشگاه (جدا از پشتیبان)
				$primary_id = self::ensure_primary_react_shop_page( $settings, $fb_id );
				if ( $primary_id > 0 && $primary_id !== $fb_id ) {
					update_option( 'woocommerce_shop_page_id', $primary_id );
					$changed = true;
				}
				update_option(
					'amphp_detached_fallback_shop',
					array(
						'at'          => time(),
						'fallback_id' => $fb_id,
						'primary_id'  => $primary_id,
						'reason'      => 'v13.3.32_react_primary',
					),
					false
				);
			}
		}

		// shop_page_id افزونه نباید = پشتیبان باشد
		if ( intval( $settings['shop_page_id'] ?? 0 ) === $fb_id ) {
			if ( $primary_id <= 0 ) {
				$primary_id = self::ensure_primary_react_shop_page( $settings, $fb_id );
			}
			$settings['shop_page_id'] = $primary_id > 0 ? $primary_id : 0;
			// force set_wc off so save loops don't re-bind
			if ( ! empty( $settings['set_wc_shop_to_fallback'] ) && ! empty( $settings['enable_shop_takeover'] ) ) {
				$settings['set_wc_shop_to_fallback'] = false;
			}
			update_option( self::OPTION_NAME, $settings );
			$changed = true;
		}
		$sp = intval( get_option( 'scraper_shop_page_id', 0 ) );
		if ( $sp === $fb_id ) {
			if ( $primary_id > 0 ) {
				update_option( 'scraper_shop_page_id', $primary_id, false );
			} else {
				delete_option( 'scraper_shop_page_id' );
			}
			$changed = true;
		}
		if ( $changed && function_exists( 'wc_delete_shop_order_transients' ) ) {
			// no-op friendly
		}
	}

	/**
	 * v13.3.32: برگهٔ اصلی فروشگاه برای takeover React (جدا از «— پشتیبان»).
	 *
	 * @param array $settings
	 * @param int   $fallback_id
	 * @return int page id
	 */
	public static function ensure_primary_react_shop_page( $settings, $fallback_id = 0 ) {
		$fallback_id = (int) $fallback_id;
		$title = trim( (string) ( $settings['shop_title'] ?? '' ) );
		if ( $title === '' ) {
			$title = function_exists( 'get_bloginfo' ) ? (string) get_bloginfo( 'name' ) : 'فروشگاه';
		}
		// نگذار عنوان «… — پشتیبان» باشد
		$title = preg_replace( '/\s*[—\-]\s*پشتیبان\s*$/u', '', $title );
		if ( $title === '' ) {
			$title = 'فروشگاه';
		}

		$existing = intval( $settings['shop_page_id'] ?? 0 );
		if ( $existing > 0 && $existing !== $fallback_id ) {
			$p = get_post( $existing );
			if ( $p && $p->post_type === 'page' && $p->post_status !== 'trash' ) {
				// مطمئن شو قالب native روی primary نیست
				$tpl = get_page_template_slug( $existing );
				if ( $tpl === 'templates/native-shop.php' || $tpl === 'native-shop.php' ) {
					update_post_meta( $existing, '_wp_page_template', 'default' );
				}
				delete_post_meta( $existing, '_amphp_native_fallback_shop' );
				return $existing;
			}
		}

		// by meta
		$found = get_posts(
			array(
				'post_type'      => 'page',
				'post_status'    => array( 'publish', 'draft' ),
				'posts_per_page' => 1,
				'meta_key'       => '_amphp_primary_react_shop',
				'meta_value'     => '1',
				'fields'         => 'ids',
			)
		);
		if ( ! empty( $found ) ) {
			$pid = (int) $found[0];
			if ( $pid !== $fallback_id ) {
				return $pid;
			}
		}

		$by_path = get_page_by_path( 'amphp-shop' );
		if ( $by_path && ! is_wp_error( $by_path ) && (int) $by_path->ID !== $fallback_id ) {
			update_post_meta( (int) $by_path->ID, '_amphp_primary_react_shop', '1' );
			update_post_meta( (int) $by_path->ID, '_wp_page_template', 'default' );
			return (int) $by_path->ID;
		}

		// create
		$content = "<!-- wp:shortcode -->\n[modern_shop]\n<!-- /wp:shortcode -->\n\n"
			. "<!-- ویترین اصلی React — برگهٔ پشتیبان جداست -->\n";
		$pid = wp_insert_post(
			array(
				'post_title'   => $title,
				'post_name'    => 'amphp-shop',
				'post_content' => $content,
				'post_status'  => 'publish',
				'post_type'    => 'page',
				'post_author'  => get_current_user_id() ?: 1,
			),
			true
		);
		if ( is_wp_error( $pid ) || ! $pid ) {
			return 0;
		}
		$pid = (int) $pid;
		update_post_meta( $pid, '_amphp_primary_react_shop', '1' );
		update_post_meta( $pid, '_wp_page_template', 'default' );
		return $pid;
	}


	/**
	 * v13.3.32: آیا این درخواست باید ویترین React bare (دیجی‌کالا و …) باشد؟
	 */
	
	/**
	 * v13.3.32: نوار/منوی خود پیشخوان وردپرس — فقط دسکتاپ sticky؛ موبایل دست‌نخورده
	 * (position:fixed روی #adminmenuwrap در موبایل باعث پرت شدن همبرگر به چپ می‌شد).
	 */
	public static function amphp_admin_sticky_assets() {
		if ( ! is_admin() ) {
			return;
		}
		$page = isset( $_GET['page'] ) ? sanitize_key( (string) $_GET['page'] ) : ''; // phpcs:ignore WordPress.Security.NonceVerification.Recommended
		$ours = ( $page === 'scraper-auto-shop' || $page === 'scraper-full-dashboard' );
		// CSS سراسری پیشخوان: فقط sticky امن دسکتاپ — بدون دستکاری موبایل
		echo '<style id="amphp-wp-admin-chrome-sticky">
/* دسکتاپ: نوار بالا و منوی کناری چسبان */
@media screen and (min-width: 783px) {
  #wpadminbar{
    position:fixed!important;
    top:0!important;left:0!important;right:0!important;
    width:100%!important;z-index:99999!important;
  }
  #adminmenuback,#adminmenuwrap{
    position:fixed!important;
    top:32px!important;
    bottom:0!important;
    z-index:9990!important;
    height:auto!important;
    overflow-y:auto!important;
    overflow-x:hidden!important;
  }
  #adminmenuback{z-index:9989!important}
  #adminmenu{margin-top:0!important}
}
/* موبایل: منو/همبرگر وردپرس دست‌نخورده — فقط نوار بالا و جلوگیری از اسکرول افقی */
@media screen and (max-width: 782px) {
  #wpadminbar{
    position:fixed!important;
    top:0!important;left:0!important;right:0!important;
    width:100%!important;max-width:100vw!important;
    z-index:99999!important;
  }
  /* عمداً #adminmenuwrap و #adminmenuback را override نمی‌کنیم */
  body.wp-admin #wpwrap{overflow-x:hidden;max-width:100vw}
}
</style>';
		if ( $ours ) {
			echo '<style id="amphp-admin-panel-v27">
/* ——— پنل افزونه v13.3.32: فشرده، بدون اسکرول افقی، موبایل‌دوست ——— */
html.wp-toolbar{overflow-x:hidden!important}
body.wp-admin{overflow-x:hidden!important;max-width:100vw!important}
#wpbody-content{overflow-x:hidden!important;padding-bottom:40px}
.wrap.scraper-admin-dashboard{
  direction:rtl!important;text-align:right!important;
  box-sizing:border-box!important;
  max-width:100%!important;width:100%!important;
  margin:12px 0 24px!important;padding:0 4px!important;
  font-family:Tahoma,Tahoma,ui-sans-serif,system-ui,-apple-system,sans-serif!important;
  font-size:13px!important;line-height:1.55!important;color:#1e293b!important;
  overflow-x:hidden!important;
}
.wrap.scraper-admin-dashboard *,
.wrap.scraper-admin-dashboard *::before,
.wrap.scraper-admin-dashboard *::after{box-sizing:border-box!important}
.wrap.scraper-admin-dashboard img,
.wrap.scraper-admin-dashboard svg,
.wrap.scraper-admin-dashboard table,
.wrap.scraper-admin-dashboard pre{max-width:100%!important}
.wrap.scraper-admin-dashboard h1{font-size:1.25rem!important;font-weight:800!important;line-height:1.35!important;margin:0 0 6px!important}
.wrap.scraper-admin-dashboard h2{font-size:1.1rem!important;font-weight:800!important}
.wrap.scraper-admin-dashboard h3{font-size:1rem!important;font-weight:800!important;margin:0!important}
.wrap.scraper-admin-dashboard h4{font-size:0.95rem!important;font-weight:800!important}
.wrap.scraper-admin-dashboard p{font-size:0.84rem!important;line-height:1.65!important}
.wrap.scraper-admin-dashboard .form-table th{
  font-size:0.84rem!important;font-weight:700!important;color:#334155!important;
  padding:10px 0 6px!important;width:auto!important;
}
.wrap.scraper-admin-dashboard .form-table td{padding:6px 0 12px!important;font-size:0.84rem!important}
.wrap.scraper-admin-dashboard input[type=text],
.wrap.scraper-admin-dashboard input[type=password],
.wrap.scraper-admin-dashboard input[type=number],
.wrap.scraper-admin-dashboard input[type=url],
.wrap.scraper-admin-dashboard input[type=email],
.wrap.scraper-admin-dashboard select,
.wrap.scraper-admin-dashboard textarea{
  font-size:13px!important;max-width:100%!important;
  border-radius:8px!important;
}
.wrap.scraper-admin-dashboard .button,
.wrap.scraper-admin-dashboard .button-primary,
.wrap.scraper-admin-dashboard .button-secondary{
  font-size:12.5px!important;font-weight:700!important;
  border-radius:8px!important;padding:6px 12px!important;height:auto!important;line-height:1.4!important;
}
.wrap.scraper-admin-dashboard .admin-card{
  background:#fff!important;border:1px solid #e2e8f0!important;
  border-radius:12px!important;padding:14px 14px!important;margin-bottom:14px!important;
  box-shadow:0 1px 3px rgba(15,23,42,.04)!important;
  overflow:hidden!important;max-width:100%!important;
}
.wrap.scraper-admin-dashboard .admin-card-header{
  display:flex!important;justify-content:space-between!important;align-items:center!important;
  flex-wrap:wrap!important;gap:8px!important;
  margin-bottom:12px!important;padding-bottom:10px!important;border-bottom:1px solid #f1f5f9!important;
}
.wrap.scraper-admin-dashboard .field-badge{
  font-size:0.72rem!important;font-weight:700!important;padding:3px 8px!important;border-radius:999px!important;
}
.amphp-admin-hero{
  background:linear-gradient(135deg,#0f172a 0%,#1e293b 55%,#1d4ed8 140%)!important;
  color:#fff!important;border-radius:14px!important;
  padding:14px 16px!important;margin-bottom:14px!important;
  display:flex!important;justify-content:space-between!important;align-items:flex-start!important;
  flex-wrap:wrap!important;gap:12px!important;
  box-shadow:0 8px 24px rgba(15,23,42,.18)!important;
  max-width:100%!important;overflow:hidden!important;
}
.amphp-admin-hero h1{color:#fff!important;font-size:1.15rem!important;margin:0 0 4px!important}
.amphp-admin-hero p{color:#cbd5e1!important;margin:0!important;font-size:0.8rem!important;max-width:560px!important}
.amphp-admin-hero .amphp-hero-badge{
  display:inline-flex!important;align-items:center!important;gap:4px!important;
  background:rgba(37,99,235,.95)!important;color:#fff!important;
  font-size:0.72rem!important;font-weight:800!important;
  padding:3px 10px!important;border-radius:999px!important;margin-bottom:8px!important;
}
.amphp-admin-hero .scraper-admin-topbar{
  display:flex!important;flex-wrap:wrap!important;gap:8px!important;align-items:center!important;
}
.amphp-admin-hero .scraper-admin-topbar .button{margin:0!important;white-space:nowrap!important}
.scraper-tab-nav-row{
  display:flex!important;justify-content:space-between!important;align-items:center!important;
  flex-wrap:wrap!important;gap:8px!important;
  border-bottom:1px solid #e2e8f0!important;margin-bottom:12px!important;padding-bottom:10px!important;
  max-width:100%!important;
}
.scraper-tab-nav{
  display:flex!important;flex-wrap:wrap!important;gap:6px!important;flex:1 1 auto!important;
  max-width:100%!important;
}
.scraper-tab-link{
  display:inline-flex!important;align-items:center!important;justify-content:center!important;
  gap:4px!important;padding:7px 10px!important;
  font-size:0.78rem!important;font-weight:700!important;color:#475569!important;
  text-decoration:none!important;border-radius:8px!important;
  border:1px solid #e2e8f0!important;background:#f8fafc!important;
  cursor:pointer!important;line-height:1.3!important;white-space:nowrap!important;
}
.scraper-tab-link:hover{background:#e2e8f0!important;color:#0f172a!important}
.scraper-tab-link.active{
  color:#fff!important;background:#2563eb!important;border-color:#2563eb!important;
  box-shadow:0 2px 8px rgba(37,99,235,.25)!important;
}
.scraper-top-save-btn{
  background:#2563eb!important;border-color:#2563eb!important;color:#fff!important;
  font-weight:800!important;padding:7px 14px!important;border-radius:8px!important;
  font-size:0.8rem!important;cursor:pointer!important;white-space:nowrap!important;flex-shrink:0!important;
}
.scraper-tab-panel{display:none}
.scraper-tab-panel.active{display:block}
.scraper-mobile-tab-bar{display:none;margin-bottom:10px;background:#fff;border:1px solid #e2e8f0;border-radius:10px;padding:10px}
.scraper-mobile-tab-bar label{display:block;font-size:0.78rem;font-weight:800;color:#0f172a;margin-bottom:4px}
.scraper-mobile-tab-bar select{
  width:100%!important;max-width:100%!important;padding:8px 10px!important;
  font-size:14px!important;font-weight:700!important;border:1.5px solid #2563eb!important;border-radius:8px!important;
}
/* جلوگیری از اسکرول افقی داخل ویترین */
.wrap.scraper-admin-dashboard [style*="grid-template-columns"],
.wrap.scraper-admin-dashboard [style*="display:grid"],
.wrap.scraper-admin-dashboard [style*="display:flex"]{
  max-width:100%!important;
}
.wrap.scraper-admin-dashboard .amphp-fluid-grid{
  display:grid!important;
  grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr))!important;
  gap:10px!important;margin-bottom:12px!important;width:100%!important;
}
#amphpAutosavePill{font-size:0.75rem!important;padding:4px 10px!important;border-radius:8px!important}
.scraper-save-bar{max-width:100%!important;box-sizing:border-box!important}

@media screen and (max-width: 782px) {
  .wrap.scraper-admin-dashboard{
    margin:6px 0 20px!important;padding:0!important;font-size:12.5px!important;
  }
  .amphp-admin-hero{padding:12px!important;border-radius:12px!important;margin-bottom:10px!important}
  .amphp-admin-hero h1{font-size:1rem!important}
  .amphp-admin-hero p{font-size:0.75rem!important}
  .amphp-admin-hero .scraper-admin-topbar{width:100%!important}
  .amphp-admin-hero .scraper-admin-topbar .button{
    flex:1 1 auto!important;text-align:center!important;font-size:11.5px!important;padding:8px 10px!important;
  }
  .scraper-mobile-tab-bar{display:block!important}
  .scraper-tab-nav-row{flex-direction:column!important;align-items:stretch!important;gap:8px!important}
  .scraper-tab-nav{
    display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;
    gap:6px!important;width:100%!important;
  }
  .scraper-tab-link{
    width:100%!important;padding:8px 4px!important;font-size:0.72rem!important;
    white-space:normal!important;text-align:center!important;line-height:1.25!important;
  }
  .scraper-top-save-btn{width:100%!important;text-align:center!important;padding:10px!important}
  .wrap.scraper-admin-dashboard .admin-card{padding:12px!important;border-radius:10px!important;margin-bottom:10px!important}
  .wrap.scraper-admin-dashboard .form-table,
  .wrap.scraper-admin-dashboard .form-table tbody,
  .wrap.scraper-admin-dashboard .form-table tr,
  .wrap.scraper-admin-dashboard .form-table th,
  .wrap.scraper-admin-dashboard .form-table td{
    display:block!important;width:100%!important;max-width:100%!important;
  }
  .wrap.scraper-admin-dashboard .form-table th{padding:8px 0 2px!important}
  .wrap.scraper-admin-dashboard .form-table td{padding:2px 0 10px!important}
  .wrap.scraper-admin-dashboard input[type=text],
  .wrap.scraper-admin-dashboard input[type=password],
  .wrap.scraper-admin-dashboard input[type=number],
  .wrap.scraper-admin-dashboard select,
  .wrap.scraper-admin-dashboard textarea{
    width:100%!important;max-width:100%!important;font-size:16px!important; /* iOS zoom avoid */
    min-height:40px!important;
  }
  .wrap.scraper-admin-dashboard .wp-list-table{
    display:block!important;width:100%!important;overflow-x:auto!important;-webkit-overflow-scrolling:touch!important;
  }
  .scraper-support-desk{flex-direction:column!important;height:auto!important}
  .desk-threads-col{width:100%!important;height:260px!important;border-left:none!important;border-bottom:1px solid #e2e8f0!important}
  .desk-threads-col.mobile-hide{display:none!important}
  .desk-view-col{width:100%!important;height:400px!important}
  #btnDeskBackToList{display:inline-block!important}
  .scraper-save-bar{
    position:static!important;width:100%!important;flex-direction:column!important;
    gap:8px!important;text-align:center!important;padding:12px!important;
  }
  .scraper-save-btn{width:100%!important;display:block!important;padding:11px!important;font-size:0.9rem!important}
  /* کارت‌های عریض تب ویترین */
  .wrap.scraper-admin-dashboard div[style*="minmax(280px"]{grid-template-columns:1fr!important}
  #amphp-wc-shop-fallback-card button{flex:1 1 140px!important;min-width:0!important;height:42px!important;font-size:0.85rem!important}
}
@media screen and (max-width: 480px) {
  .scraper-tab-nav{grid-template-columns:1fr 1fr!important}
  .amphp-admin-hero .amphp-hero-badge{font-size:0.68rem!important}
}
</style>';
		}
	}



	/**
	 * v13.3.32: آیا درخواست فعلی صفحهٔ اصلی دامنه است؟ (/, front page، posts home)
	 * حتی اگر show_on_front=page و page_on_front برگهٔ دیگری باشد.
	 *
	 * @return bool
	 */
	/** Only a plain request to the configured home path can recover a missing front page. */
	public static function is_plain_home_path_request() {
		$method = strtoupper( (string) ( $_SERVER['REQUEST_METHOD'] ?? 'GET' ) );
		if ( ! in_array( $method, array( 'GET', 'HEAD' ), true ) ) {
			return false;
		}
		$uri = (string) ( $_SERVER['REQUEST_URI'] ?? '' );
		if ( '' === $uri ) {
			return false;
		}
		$path = untrailingslashit( (string) ( wp_parse_url( $uri, PHP_URL_PATH ) ?: '/' ) );
		$home_path = untrailingslashit( (string) ( wp_parse_url( home_url( '/' ), PHP_URL_PATH ) ?: '/' ) );
		if ( $path !== $home_path ) {
			return false;
		}
		// Never turn content, REST, search, preview, pagination or asset requests into a homepage.
		foreach ( array( 'p', 'page_id', 'pagename', 'name', 'product', 'product_cat', 'post_type', 's', 'rest_route', 'wc-ajax', 'preview', 'amphp_sf', 'paged', 'page', 'feed', 'attachment', 'attachment_id', 'error' ) as $key ) {
			if ( isset( $_GET[ $key ] ) ) { // phpcs:ignore WordPress.Security.NonceVerification.Recommended
				return false;
			}
		}
		return true;
	}

	/** Recover only the configured storefront home when WordPress marked it missing. */
	public static function maybe_recover_storefront_home_404() {
		if ( is_admin() || ( function_exists( 'wp_doing_ajax' ) && wp_doing_ajax() ) || ( defined( 'REST_REQUEST' ) && REST_REQUEST ) || ! is_404() ) {
			return;
		}
		$settings = self::get_settings();
		if ( empty( $settings['enable_shop_takeover'] ) || ! self::is_plain_home_path_request() ) {
			return;
		}
		global $wp_query;
		if ( ! is_object( $wp_query ) ) {
			return;
		}
		$wp_query->is_404 = false;
		$GLOBALS['amphp_recovered_storefront_home'] = true;
		status_header( 200 );
		nocache_headers();
	}

	/**
	 * Standard WordPress front controller. The web server needs this file before any request reaches PHP,
	 * so a missing index.php answers with the server's own 404 for every front-end and REST URL.
	 *
	 * @return string
	 */
	public static function front_controller_source() {
		$lines = array(
			'<?php',
			'/**',
			" * Front to the WordPress application. This file doesn't do anything, but loads",
			' * wp-blog-header.php which does and tells WordPress to load the theme.',
			' *',
			' * @package WordPress',
			' */',
			'',
			'/**',
			' * Tells WordPress to load the WordPress theme and output it.',
			' *',
			' * @var bool',
			' */',
			"define( 'WP_USE_THEMES', true );",
			'',
			'/** Loads the WordPress Environment and Template */',
			"require __DIR__ . '/wp-blog-header.php';",
			'',
		);
		return implode( "\n", $lines );
	}

	/**
	 * Read-only state of the files the web server needs before WordPress can answer a request.
	 * Absolute paths are deliberately omitted from the result.
	 *
	 * @return array
	 */
	public static function front_controller_status() {
		$root = defined( 'ABSPATH' ) ? (string) ABSPATH : '';
		$htaccess_body = ( '' !== $root && is_file( $root . '.htaccess' ) && is_readable( $root . '.htaccess' ) ) ? (string) file_get_contents( $root . '.htaccess' ) : '';
		return array(
			'index_php'           => '' !== $root && is_file( $root . 'index.php' ),
			'index_php_readable'  => '' !== $root && is_readable( $root . 'index.php' ),
			'wp_blog_header'      => '' !== $root && is_file( $root . 'wp-blog-header.php' ),
			'root_writable'       => '' !== $root && is_writable( $root ),
			'htaccess'            => '' !== $root && is_file( $root . '.htaccess' ),
			'htaccess_wordpress'  => false !== strpos( $htaccess_body, '# BEGIN WordPress' ),
			'permalink_structure' => (string) get_option( 'permalink_structure', '' ),
		);
	}

	/**
	 * Recreate a missing front controller (and rewrite file) so the web server stops answering with its
	 * own 404 before WordPress runs. Only fixed, standard content is written and only when it is absent.
	 */
	public static function maybe_restore_front_controller() {
		if ( defined( 'AMPHP_DISABLE_FRONT_CONTROLLER_REPAIR' ) && AMPHP_DISABLE_FRONT_CONTROLLER_REPAIR ) {
			return;
		}
		if ( ! apply_filters( 'amphp_auto_restore_front_controller', true ) ) {
			return;
		}
		if ( ! defined( 'ABSPATH' ) || ! is_file( ABSPATH . 'wp-blog-header.php' ) ) {
			return; // Never create a front controller that would fatal on the next request.
		}
		$index = ABSPATH . 'index.php';
		if ( ! file_exists( $index ) && ! is_link( $index ) ) {
			if ( ! is_writable( ABSPATH ) ) {
				return;
			}
			$tmp = $index . '.amphp-' . wp_generate_password( 12, false, false );
			if ( false === file_put_contents( $tmp, self::front_controller_source(), LOCK_EX ) ) {
				return;
			}
			@chmod( $tmp, 0644 );
			if ( ! @rename( $tmp, $index ) ) {
				@unlink( $tmp );
				return;
			}
			if ( function_exists( 'opcache_invalidate' ) ) {
				@opcache_invalidate( $index, true );
			}
			error_log( 'AMPHP: restored the missing WordPress front controller (index.php).' );
		}
		// Pretty permalinks also need the rewrite file; regenerate it only when it is gone.
		if ( file_exists( ABSPATH . '.htaccess' ) || (string) get_option( 'permalink_structure', '' ) === '' || ! is_writable( ABSPATH ) ) {
			return;
		}
		if ( function_exists( 'get_transient' ) && get_transient( 'amphp_htaccess_repair' ) ) {
			return;
		}
		if ( function_exists( 'set_transient' ) ) {
			set_transient( 'amphp_htaccess_repair', 1, 15 * MINUTE_IN_SECONDS );
		}
		if ( ! function_exists( 'save_mod_rewrite_rules' ) && file_exists( ABSPATH . 'wp-admin/includes/misc.php' ) ) {
			require_once ABSPATH . 'wp-admin/includes/misc.php';
		}
		if ( function_exists( 'flush_rewrite_rules' ) ) {
			flush_rewrite_rules( true );
		}
	}

	/** Administrators must know when the web server still cannot reach WordPress. */
	public static function maybe_print_front_controller_notice() {
		if ( ! function_exists( 'current_user_can' ) || ! current_user_can( 'manage_options' ) ) {
			return;
		}
		$status = self::front_controller_status();
		$missing = array();
		if ( ! $status['index_php'] ) {
			$missing[] = 'index.php';
		}
		if ( '' !== $status['permalink_structure'] && ! $status['htaccess'] ) {
			$missing[] = '.htaccess';
		}
		if ( empty( $missing ) ) {
			return;
		}
		echo '<div class="notice notice-error"><p>' . esc_html( 'فایل ' . implode( ' و ', $missing ) . ' در ریشهٔ سایت وجود ندارد؛ وب‌سرور پیش از اجرای وردپرس پاسخ ۴۰۴ می‌دهد. افزونه نتوانست آن را بازسازی کند؛ فایل استاندارد وردپرس را از طریق هاست در ریشهٔ سایت قرار دهید.' ) . '</p></div>';
	}

	public static function is_site_home_request() {
		if ( is_admin() ) {
			return false;
		}
		if ( ! empty( $GLOBALS['amphp_recovered_storefront_home'] ) ) {
			return self::is_plain_home_path_request();
		}
		// پرچم‌های کوئری اصلی وردپرس (پس از parse_query)
		if ( function_exists( 'is_front_page' ) && is_front_page() ) {
			return true;
		}
		if ( function_exists( 'is_home' ) && is_home() ) {
			// فقط وقتی «نوشته‌ها» همان صفحهٔ نخست‌اند
			if ( (string) get_option( 'show_on_front', 'posts' ) === 'posts' ) {
				return true;
			}
		}
		// برگهٔ ثابتِ صفحهٔ نخست
		$fp = (int) get_option( 'page_on_front', 0 );
		if ( $fp > 0 && function_exists( 'is_page' ) && is_page( $fp ) ) {
			return true;
		}
		// اگر کوئری اصلی قبلاً اجرا شده و front نبود، دیگر URI را حدس نزن
		if ( did_action( 'wp' ) || did_action( 'template_redirect' ) ) {
			return false;
		}
		// قبل از main query: فقط مسیر ریشه بدون آرگومان محتوا
		$uri  = isset( $_SERVER['REQUEST_URI'] ) ? (string) $_SERVER['REQUEST_URI'] : '';
		$path = (string) ( wp_parse_url( $uri, PHP_URL_PATH ) ?: '/' );
		$path = untrailingslashit( $path );
		$home_path = untrailingslashit( (string) ( wp_parse_url( home_url( '/' ), PHP_URL_PATH ) ?: '/' ) );
		if ( $path !== '' && $path !== '/' && $path !== $home_path ) {
			return false;
		}
		$skip = array( 'p', 'page_id', 'pagename', 'name', 'product', 'product_cat', 'post_type', 's', 'rest_route', 'wc-ajax', 'preview', 'amphp_sf' ); // phpcs:ignore WordPress.Security.NonceVerification.Recommended
		foreach ( $skip as $k ) {
			if ( isset( $_GET[ $k ] ) ) { // phpcs:ignore WordPress.Security.NonceVerification.Recommended
				return false;
			}
		}
		return true;
	}

	/** Site-name signals belong on the actual homepage, not shop or search pages. */
	public static function is_site_name_homepage() {
		if ( is_admin() ) {
			return false;
		}
		if ( ! empty( $GLOBALS['amphp_recovered_storefront_home'] ) && self::is_plain_home_path_request() ) {
			return true;
		}
		return is_front_page() && ! is_paged() && ! is_search() && ! is_preview() && ! isset( $_GET['product'] );
	}

	public static function filter_home_document_title( $title ) {
		return self::is_site_name_homepage() ? 'فروشگاه صباشاپ' : $title;
	}

	/** Print server-rendered WebSite structured data for Google site-name discovery. */
	public static function print_home_site_name_schema() {
		if ( ! self::is_site_name_homepage() ) {
			return;
		}
		$home = home_url( '/' );
		$schema = array(
			'@context' => 'https://schema.org',
			'@type'    => 'WebSite',
			'@id'      => $home . '#website',
			'url'      => $home,
			'name'     => 'فروشگاه صباشاپ',
		);
		echo '<script type="application/ld+json">' . wp_json_encode( $schema, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT ) . '</script>' . "\n"; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped
	}

	public static function should_render_react_storefront( $settings = null ) {
		if ( null === $settings ) {
			$settings = self::get_settings();
		}
		if ( empty( $settings['enable_shop_takeover'] ) ) {
			return false;
		}
		if ( is_admin() || ( function_exists( 'wp_doing_ajax' ) && wp_doing_ajax() ) || ( defined( 'REST_REQUEST' ) && REST_REQUEST ) ) {
			return false;
		}
		// /?amphp_shop=1 — لینک مستقیم ویترین React
		if ( isset( $_GET['amphp_shop'] ) && (string) $_GET['amphp_shop'] !== '' && (string) $_GET['amphp_shop'] !== '0' ) { // phpcs:ignore WordPress.Security.NonceVerification.Recommended
			return true;
		}
		// v13.3.32: صفحهٔ اصلی دامنه (/, front page, blog home) → React bare
		if ( self::is_site_home_request() ) {
			return true;
		}
		if ( ( function_exists( 'is_shop' ) && is_shop() ) || ( function_exists( 'is_product_taxonomy' ) && is_product_taxonomy() ) ) {
			return true;
		}
		if ( ! empty( $settings['takeover_front_page'] ) && ( is_front_page() || is_home() ) ) {
			return true;
		}
		$fb_id = intval( $settings['native_fallback_page_id'] ?? get_option( 'scraper_native_fallback_page_id', 0 ) );
		/* اگر صفحهٔ اصلی همان برگهٔ پشتیبان باشد، React روی خانه اولویت دارد (v13.3.32) */
		$__home_react = self::is_site_home_request();
		if ( is_singular( 'page' ) ) {
			$pid = (int) get_queried_object_id();
			if ( $pid > 0 ) {
				// برگهٔ پشتیبان native = نه React — مگر همین برگه صفحهٔ خانه باشد
				if ( ! $__home_react && $fb_id > 0 && $pid === $fb_id ) {
					return false;
				}
				if ( ! $__home_react && get_post_meta( $pid, '_amphp_native_fallback_shop', true ) === '1' ) {
					return false;
				}
				$tpl_slug = get_page_template_slug( $pid );
				if ( ! $__home_react && ( $tpl_slug === 'templates/native-shop.php' || $tpl_slug === 'native-shop.php' ) ) {
					return false;
				}
				if ( get_post_meta( $pid, '_amphp_primary_react_shop', true ) === '1' ) {
					return true;
				}
				$shop_pid = intval( $settings['shop_page_id'] ?? get_option( 'scraper_shop_page_id', 0 ) );
				if ( $shop_pid > 0 && $pid === $shop_pid ) {
					return true;
				}
				if ( function_exists( 'wc_get_page_id' ) ) {
					$wc_shop = (int) wc_get_page_id( 'shop' );
					if ( $wc_shop > 0 && $pid === $wc_shop ) {
						return true;
					}
				}
				$post = get_post( $pid );
				if ( $post ) {
					if ( $post->post_name === 'amphp-shop' ) {
						return true;
					}
					if ( is_string( $post->post_content )
						&& ( has_shortcode( $post->post_content, 'modern_shop' ) || has_shortcode( $post->post_content, 'scraped_shop' ) ) ) {
						return true;
					}
				}
			}
		}
		return false;
	}

	public static function maybe_takeover_shop_template( $template ) {
		$settings = self::get_settings();
		if ( empty( $settings['enable_shop_takeover'] ) ) {
			return $template;
		}
		if ( ! self::should_render_react_storefront( $settings ) ) {
			return $template;
		}
		// ویترین React bare — مگر قالب صریحاً native-wp
		$tpl = (string) ( $settings['store_template'] ?? 'digikala' );
		if ( $tpl === 'native-wp' || $tpl === 'native' ) {
			$path = self::get_native_shop_template_path();
			if ( is_readable( $path ) ) {
				return $path;
			}
			$fb = self::ensure_fallback_shop_page( false );
			if ( ! empty( $fb['url'] ) ) {
				wp_safe_redirect( $fb['url'], 302 );
				exit;
			}
		}
		self::render_standalone_shop_page();
		exit;
	}

	/**
	 * Enqueue front-end assets.
	 */

	/**
	 * Tag body so theme-kill CSS can target.
	 */
	public static function filter_storefront_body_class( $classes ) {
		if ( self::is_bare_storefront_request() ) {
			$classes[] = 'amphp-react-storefront';
			$classes[] = 'amphp-bare-mode';
		}
		return $classes;
	}

	/**
	 * Hide WP admin bar on customer storefront for cleaner paint (admins still get mini strip on bare page).
	 */
	public static function maybe_hide_admin_bar_on_storefront( $show ) {
		if ( ! empty( $GLOBALS['amphp_bare_storefront'] ) ) {
			return false;
		}
		return $show;
	}

	public static function enqueue_front_assets() {
		if ( is_admin() ) {
			return;
		}
		// Bare standalone page never reaches here (exits earlier). For shortcode-in-theme:
		$settings = self::get_settings();
		$load = ! empty( $settings['enable_shop_takeover'] ) || ! empty( $settings['enable_scraped_products'] );
		if ( ! $load ) {
			return;
		}
		// Dequeue theme/plugin bulk after they register.
		add_action( 'wp_print_styles', array( __CLASS__, 'strip_all_theme_assets' ), 100 );
		add_action( 'wp_print_scripts', array( __CLASS__, 'strip_all_theme_assets' ), 100 );
		add_action( 'wp_footer', array( __CLASS__, 'strip_all_theme_assets' ), 1 );
		self::enqueue_storefront_react_assets();
	}

	/**
	 * Render Standalone Modern Shop Page.
	 * Completely removes the WordPress theme's header and menu, replacing them with
	 * our dedicated custom header, navbar, mega categories dropdown, and hamburger drawer.
	 */
	public static function render_standalone_shop_page() {
		// Bare document: NO wp_head / wp_footer → zero theme CSS/JS.
		$GLOBALS['amphp_bare_storefront'] = true;
		$settings = self::get_settings();
		$title    = (string) ( $settings['shop_title'] ?? 'فروشگاه آنلاین' );
		$site     = get_bloginfo( 'name' );
		// Prefer PHP proxy URLs so shop works even when /asset/*.js is missing or blocked by host.
		$ver = self::storefront_assets_ver();
		$css_url  = add_query_arg( array( 'amphp_sf' => 'storefront.css', 'ver' => $ver ), home_url( '/' ) );
		$js_url   = add_query_arg( array( 'amphp_sf' => 'storefront.js', 'ver' => $ver ), home_url( '/' ) );
		// Fail only if neither disk files NOR embedded payload exist (v13.1.5+ embeds JS/CSS).
		$shop_html = self::render_shop_shortcode( true ); // skip asset tags; we print once below
		if ( ! self::has_storefront_assets() ) {
			/* v13.3.17: soft-fail → native fallback page if available */
			$fb = self::ensure_fallback_shop_page( false );
			if ( ! empty( $fb['url'] ) && empty( $GLOBALS['amphp_fallback_redirecting'] ) ) {
				$GLOBALS['amphp_fallback_redirecting'] = true;
				wp_safe_redirect( $fb['url'], 302 );
				exit;
			}
			$shop_html = '<div style="max-width:640px;margin:48px auto;padding:24px;background:#fef2f2;border:1px solid #fecaca;border-radius:16px;font-family:Tahoma,sans-serif;direction:rtl;text-align:right;line-height:1.8">'
				. '<div style="font-size:1.1rem;font-weight:900;color:#b91c1c;margin-bottom:8px">فایل‌های ویترین روی سرور پیدا نشد</div>'
				. '<p style="margin:0 0 10px;color:#7f1d1d;font-weight:700">agent.php را دوباره آپلود کنید یا پوشه <code>includes/storefront/</code> را کنار agent.php قرار دهید.</p>'
				. '<p style="margin:0;color:#64748b;font-size:.88rem">مسیر افزونه: <code style="direction:ltr;display:inline-block">' . esc_html( plugin_dir_path( __FILE__ ) ) . '</code></p>'
				. '</div>';
		}

		$adminbar  = '';
		if ( is_user_logged_in() && current_user_can( 'manage_options' ) ) {
			// Minimal admin bar only (no theme).
			if ( function_exists( 'wp_admin_bar_render' ) ) {
				ob_start();
				// Lightweight top strip instead of full admin-bar scripts.
				$admin_url = admin_url( 'admin.php?page=scraper-auto-shop' );
				echo '<div id="amphp-mini-admin" style="position:fixed;top:0;left:0;right:0;z-index:99999;background:#1d2327;color:#f0f0f1;font:12px/32px Tahoma,sans-serif;padding:0 12px;display:flex;justify-content:space-between;direction:rtl;">';
				echo '<a href="' . esc_url( $admin_url ) . '" style="color:#72aee6;text-decoration:none;font-weight:700;">⚙ مدیریت فروشگاه</a>';
				echo '<a href="' . esc_url( admin_url() ) . '" style="color:#f0f0f1;text-decoration:none;">پیشخوان وردپرس</a>';
				echo '</div>';
				echo '<style>html{--sf-adminbar:32px}body{padding-top:32px!important}</style>';
				$adminbar = ob_get_clean();
			}
		}
		header( 'Content-Type: text/html; charset=UTF-8' );
		header( 'X-AMPHP-Storefront: bare-v13.3.32' );
		// Avoid caching heavy theme shells.
		nocache_headers();
		?><!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="<?php echo esc_attr( $settings['accent_color'] ?? '#2563eb' ); ?>">
<meta name="robots" content="index,follow">
<title><?php echo esc_html( ! empty( $GLOBALS['amphp_torob_page_product']['title'] ) ? $GLOBALS['amphp_torob_page_product']['title'] . ' | ' . $title : ( self::is_site_name_homepage() ? 'فروشگاه صباشاپ' : $title . ( $site ? ' | ' . $site : '' ) ) ); ?></title>
<?php self::torob_print_product_schema( $GLOBALS['amphp_torob_page_product'] ?? null, $settings ); ?>
<?php if ( self::is_site_name_homepage() ) : ?>
<meta property="og:site_name" content="فروشگاه صباشاپ">
<?php self::print_home_site_name_schema(); ?>
<?php endif; ?>
<link rel="preconnect" href="<?php echo esc_url( admin_url() ); ?>">
<?php echo self::get_storefront_font_boot_html(); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped ?>
<link rel="stylesheet" href="<?php echo esc_url( $css_url ); ?>" id="amphp-storefront-css">
<style id="amphp-bare-reset">
html,body{margin:0;padding:0;background:#f5f5f5;font-family:var(--app-font,Tahoma,system-ui,sans-serif)}
*{box-sizing:border-box}
img{max-width:100%;height:auto}
#wpadminbar,.wp-site-blocks,header.wp-block-template-part,footer.wp-block-template-part{display:none!important}
</style>
</head>
<body class="scraper-standalone-shop-takeover amphp-react-storefront amphp-bare">
<?php echo $adminbar; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped ?>
<div class="scraper-shop-fullscreen-wrap" id="amphp-bare-root">
<?php echo $shop_html; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped ?>
</div>
<script src="<?php echo esc_url( $js_url ); ?>" id="amphp-storefront-js"></script>
<script>
(function(){
  setTimeout(function(){
    var el = document.getElementById('amphp-storefront-root');
    if (!el || el.getAttribute('data-mounted') === '1') return;
    if (el.querySelector('.amphp-sf-bootwait')) {
      el.innerHTML = '<div style="padding:28px;text-align:center;font-family:Tahoma,sans-serif;color:#b91c1c;font-weight:800;line-height:1.7">فروشگاه بارگذاری نشد.<br><span style="font-weight:600;color:#64748b;font-size:.85rem">اسکریپت لود نشد. اگر تازه آپدیت کرده‌اید کش را پاک کنید.<br>URL: <?php echo esc_js( $js_url ); ?></span></div>';
    }
  }, 8000);
})();
</script>
</body>
</html><?php
		exit;
	}

	/**
	 * Lean product rows for the storefront boot payload.
	 *
	 * @param array $products        Catalog rows.
	 * @param bool  $with_updated_ts Ship the last update timestamp only when the card shows it.
	 * @return array
	 */
	public static function storefront_boot_products( $products, $with_updated_ts = false ) {
		/* v13.3.8: همهٔ محصولات کاتالوگ — بدون سقف ۱۲۰.
		   payload lean است (بدون گالری/توضیح بلند) تا TTFB سبک بماند. */
		$safe_products = array();
		foreach ( (array) $products as $p ) {
			if ( ! is_array( $p ) ) {
				continue;
			}
			$desc = wp_strip_all_tags( (string) ( $p['description'] ?? $p['short_desc'] ?? '' ) );
			if ( function_exists( 'mb_substr' ) ) {
				$desc = mb_substr( $desc, 0, 160 );
			} else {
				$desc = substr( $desc, 0, 160 );
			}
			$src = sanitize_key( (string) ( $p['source'] ?? '' ) );
			if ( ! in_array( $src, array( 'scraper', 'woocommerce' ), true ) ) {
				$src = ( strpos( (string) ( $p['id'] ?? '' ), 'wc_' ) === 0 ) ? 'woocommerce' : 'scraper';
			}
			$row = array(
				'id'           => (string) ( $p['id'] ?? '' ),
				'stable_id'    => (string) ( $p['stable_id'] ?? '' ),
				'created_ts'   => max( 0, (int) ( $p['created_ts'] ?? 0 ) ),
				'title'        => (string) ( $p['title'] ?? '' ),
				'has_price'    => ! empty( $p['has_price'] ),
				'price'        => floatval( $p['price'] ?? 0 ),
				'price_formatted' => (string) ( $p['price_formatted'] ?? '' ),
				'old_price'    => floatval( $p['old_price'] ?? 0 ),
				'old_price_formatted' => (string) ( $p['old_price_formatted'] ?? '' ),
				'has_discount' => ! empty( $p['has_discount'] ),
				'discount_pct' => intval( $p['discount_pct'] ?? 0 ),
				'image'        => esc_url_raw( (string) ( $p['image'] ?? '' ) ),
				'category'     => (string) ( $p['category'] ?? 'عمومی' ),
				'description'  => $desc,
				'in_stock'     => isset( $p['in_stock'] ) ? (bool) $p['in_stock'] : true,
				'source'       => $src,
				'source_label' => (string) ( $p['source_label'] ?? ( $src === 'woocommerce' ? 'ووکامرس' : 'اسکرپر' ) ),
			);
			/* v13.3.47: the card shows the last update time only when the setting is on. */
			if ( $with_updated_ts ) {
				$row['updated_ts'] = max( 0, (int) ( $p['updated_ts'] ?? 0 ) );
			}
			$safe_products[] = $row;
		}
		return $safe_products;
	}

	/**
	 * Shortcode [scraped_shop] / [modern_shop] HTML Renderer.
	 * 100% customer-facing, ultra-modern luxury e-commerce experience.
	 */
	public static function render_shop_shortcode( $atts = array(), $content = null, $tag = '' ) {
		// Allow internal bare-shell call: render_shop_shortcode( true )
		$bare_assets = false;
		if ( true === $atts || 1 === $atts || '1' === $atts ) {
			$bare_assets = true;
			$atts = array();
		} elseif ( is_array( $atts ) && ! empty( $atts['bare'] ) ) {
			$bare_assets = true;
		}

		$settings = self::get_settings();
		$products = self::get_all_scraped_products();
		$total_catalog = is_array( $products ) ? count( $products ) : 0;
		$GLOBALS['amphp_torob_page_product'] = null;
		if ( isset( $_GET['product'] ) && is_string( $_GET['product'] ) ) {
			$requested = sanitize_text_field( wp_unslash( $_GET['product'] ) );
			foreach ( (array) $products as $product ) { if ( $requested !== '' && ( $requested === (string) ( $product['stable_id'] ?? '' ) || $requested === (string) ( $product['id'] ?? '' ) ) ) { $GLOBALS['amphp_torob_page_product'] = $product; break; } }
		}

		$safe_products = self::storefront_boot_products( $products, ! empty( $settings['show_product_updated_time'] ) );

		$account_url = function_exists( 'wc_get_page_permalink' ) ? wc_get_page_permalink( 'myaccount' ) : wp_login_url();
		$admin_url   = current_user_can( 'manage_options' ) ? admin_url( 'admin.php?page=scraper-auto-shop' ) : '';
		$checkout    = function_exists( 'wc_get_checkout_url' ) ? wc_get_checkout_url() : home_url( '/' );
		$gateways    = self::get_active_payment_gateways_list();

		/* v13.1.8: سفارش پرداخت‌شده از بازگشت درگاه */
		$paid_order_boot = null;
		if ( ! empty( $_GET['amphp_paid'] ) ) { // phpcs:ignore WordPress.Security.NonceVerification.Recommended
			$po_id  = absint( $_GET['amphp_order'] ?? $_GET['order_id'] ?? 0 ); // phpcs:ignore WordPress.Security.NonceVerification.Recommended
			$po_key = sanitize_text_field( wp_unslash( $_GET['amphp_key'] ?? $_GET['key'] ?? '' ) ); // phpcs:ignore WordPress.Security.NonceVerification.Recommended
			$po_msg = (string) ( $settings['checkout_success_msg'] ?? 'سفارش شما با موفقیت تکمیل شد. از خریدتان سپاسگزاریم!' );
			$po_total = 0;
			$po_fmt = '';
			$po_pm = '';
			$po_pt = '';
			if ( $po_id > 0 && function_exists( 'wc_get_order' ) ) {
				$po = wc_get_order( $po_id );
				if ( $po && ( ! $po_key || $po->get_order_key() === $po_key ) ) {
					$po_total = (float) $po->get_total();
					$po_fmt   = self::format_price( $po_total, (string) ( $settings['currency_symbol'] ?? 'تومان' ) );
					$po_pm    = (string) $po->get_payment_method();
					$po_pt    = (string) $po->get_payment_method_title();
				}
			}
			$paid_order_boot = array(
				'order_id'        => $po_id,
				'order_key'       => $po_key,
				'total'           => $po_total,
				'total_formatted' => $po_fmt,
				'payment_method'  => $po_pm,
				'payment_title'   => $po_pt,
				'message'         => $po_msg,
				'paid'            => true,
			);
		}

		$boot = array(
			'settings' => array(
				'shop_title'              => (string) ( $settings['shop_title'] ?? 'فروشگاه آنلاین' ),
				'shop_subtitle'           => (string) ( $settings['shop_subtitle'] ?? '' ),
				'accent_color'            => (string) ( $settings['accent_color'] ?? '#2563eb' ),
				'currency_symbol'         => (string) ( $settings['currency_symbol'] ?? 'تومان' ),
				'contact_phone'           => (string) ( $settings['contact_phone'] ?? '' ),
				'support_hours'           => (string) ( $settings['support_hours'] ?? '' ),
				'top_bar_notice'          => (string) ( $settings['top_bar_notice'] ?? '' ),
				'show_top_bar'            => ! empty( $settings['show_top_bar'] ),
				'show_features_banner'    => ! empty( $settings['show_features_banner'] ),
				'show_animated_stats'     => ! empty( $settings['show_animated_stats'] ),
				'show_special_badge'      => ! empty( $settings['show_special_badge'] ),
				'show_product_updated_time' => ! empty( $settings['show_product_updated_time'] ),
				'sticky_header'           => ! empty( $settings['sticky_header'] ),
				'default_column_layout'   => (string) ( $settings['default_column_layout'] ?? '1' ),
				'products_per_page'       => intval( $settings['products_per_page'] ?? 20 ),
				'store_template'          => (string) ( $settings['store_template'] ?? 'digikala' ),
				'store_palette'           => (string) ( $settings['store_palette'] ?? 'digikala-red' ),
				'enable_custom_checkout'  => ! empty( $settings['enable_custom_checkout'] ),
				'checkout_title'          => (string) ( $settings['checkout_title'] ?? 'تسویه حساب امن' ),
				'checkout_note'           => (string) ( $settings['checkout_note'] ?? '' ),
				'checkout_require_login'  => ! empty( $settings['checkout_require_login'] ),
				'checkout_field_name'     => ! isset( $settings['checkout_field_name'] ) || ! empty( $settings['checkout_field_name'] ),
				'checkout_field_name_req' => ! empty( $settings['checkout_field_name_req'] ),
				'checkout_field_phone'    => ! isset( $settings['checkout_field_phone'] ) || ! empty( $settings['checkout_field_phone'] ),
				'checkout_field_phone_req'=> ! empty( $settings['checkout_field_phone_req'] ),
				'checkout_field_email'    => ! empty( $settings['checkout_field_email'] ),
				'checkout_field_email_req'=> ! empty( $settings['checkout_field_email_req'] ),
				'checkout_field_province' => ! isset( $settings['checkout_field_province'] ) || ! empty( $settings['checkout_field_province'] ),
				'checkout_field_province_req' => ! empty( $settings['checkout_field_province_req'] ),
				'checkout_field_city'     => ! isset( $settings['checkout_field_city'] ) || ! empty( $settings['checkout_field_city'] ),
				'checkout_field_city_req' => ! empty( $settings['checkout_field_city_req'] ),
				'checkout_field_address'  => ! isset( $settings['checkout_field_address'] ) || ! empty( $settings['checkout_field_address'] ),
				'checkout_field_address_req' => ! empty( $settings['checkout_field_address_req'] ),
				'checkout_field_postal'   => ! empty( $settings['checkout_field_postal'] ),
				'checkout_field_postal_req' => ! empty( $settings['checkout_field_postal_req'] ),
				'checkout_field_notes'    => ! empty( $settings['checkout_field_notes'] ),
				'checkout_field_notes_req'=> ! empty( $settings['checkout_field_notes_req'] ),
				'checkout_show_gateways'  => ! isset( $settings['checkout_show_gateways'] ) || ! empty( $settings['checkout_show_gateways'] ),
				'checkout_cod_label'      => (string) ( $settings['checkout_cod_label'] ?? 'پرداخت در محل (COD)' ),
				'checkout_success_msg'    => (string) ( $settings['checkout_success_msg'] ?? '' ),
				'checkout_show_shipping'  => ! isset( $settings['checkout_show_shipping'] ) || ! empty( $settings['checkout_show_shipping'] ),
				'checkout_show_map'       => ! isset( $settings['checkout_show_map'] ) || ! empty( $settings['checkout_show_map'] ),
				'neshan_api_key_set'      => ! empty( $settings['neshan_api_key'] ),
				'shipping_origin_city'    => (string) ( $settings['shipping_origin_city'] ?? 'تهران' ),
				'shipping_origin_lat'     => (string) ( $settings['shipping_origin_lat'] ?? '35.6892' ),
				'shipping_origin_lng'     => (string) ( $settings['shipping_origin_lng'] ?? '51.3890' ),
				'post_shipping_enabled'   => ! isset( $settings['post_shipping_enabled'] ) || ! empty( $settings['post_shipping_enabled'] ),
				'chapar_shipping_enabled' => ! isset( $settings['chapar_shipping_enabled'] ) || ! empty( $settings['chapar_shipping_enabled'] ),
				'tipax_shipping_enabled'  => ! isset( $settings['tipax_shipping_enabled'] ) || ! empty( $settings['tipax_shipping_enabled'] ),
				'enable_ai_product_images' => ! isset( $settings['enable_ai_product_images'] ) || ! empty( $settings['enable_ai_product_images'] ),
				'enable_support_chat'     => ! empty( $settings['enable_support_chat'] ),
				'chat_theme'              => (string) ( $settings['chat_theme'] ?? 'royal-blue' ),
				'chat_button_style'       => (string) ( $settings['chat_button_style'] ?? 'pill-label' ),
				'chat_button_position'    => (string) ( $settings['chat_button_position'] ?? 'left' ),
				'chat_window_title'       => (string) ( $settings['chat_window_title'] ?? 'پشتیبانی آنلاین فروشگاه' ),
				'chat_welcome_message'    => (string) ( $settings['chat_welcome_message'] ?? '' ),
				'free_shipping_threshold' => floatval( $settings['free_shipping_threshold'] ?? 400000 ),
				'catalog_source'         => (string) self::resolve_catalog_source( $settings ),
				'catalog_merge_prefer'   => (string) ( $settings['catalog_merge_prefer'] ?? 'scraper' ),
				'shop_title_font'         => (string) ( $settings['shop_title_font'] ?? 'vazirmatn' ),
				'app_font'                => (string) ( $settings['shop_title_font'] ?? 'vazirmatn' ),
				'shop_title_font_size'    => (string) ( $settings['shop_title_font_size'] ?? 'normal' ),
				'shop_title_font_weight'  => (string) ( $settings['shop_title_font_weight'] ?? '900' ),
			),
			'products' => $safe_products,
			'urls'     => array(
				'account'  => esc_url_raw( $account_url ),
				'admin'    => esc_url_raw( $admin_url ),
				'home'     => esc_url_raw( home_url( '/' ) ),
				'checkout' => esc_url_raw( $checkout ),
				'fallback_shop' => esc_url_raw( ( $settings['native_fallback_page_id'] ?? 0 ) ? get_permalink( intval( $settings['native_fallback_page_id'] ) ) : '' ),
				'shop'     => esc_url_raw( function_exists( 'wc_get_page_permalink' ) ? wc_get_page_permalink( 'shop' ) : home_url( '/' ) ),
			),
			'ajax'     => array(
				'ajaxUrl'    => esc_url_raw( admin_url( 'admin-ajax.php' ) ),
				'cartNonce'  => wp_create_nonce( 'scraper_cart_nonce' ),
				'chatNonce'  => wp_create_nonce( 'scraper_support_chat_nonce' ),
				'checkoutUrl'=> esc_url_raw( $checkout ),
			),
			'gateways' => $gateways,
			'paid_order' => $paid_order_boot,
			'meta'     => array(
				'version'     => '13.3.32',
				'asset_ver'   => self::storefront_assets_ver(),
				'engine'      => 'react',
				'count'       => count( $safe_products ),
				'total_count' => isset( $total_catalog ) ? (int) $total_catalog : count( $safe_products ),
				'catalog_source' => (string) self::resolve_catalog_source( $settings ),
				'scraper_count'  => count( array_filter( $safe_products, function ( $x ) { return ( $x['source'] ?? '' ) === 'scraper'; } ) ),
				'woo_count'      => count( array_filter( $safe_products, function ( $x ) { return ( $x['source'] ?? '' ) === 'woocommerce'; } ) ),
				'is_admin'    => current_user_can( 'manage_options' ),
			),
		);

		$css_url = self::storefront_asset_url( 'storefront.css' );
		$js_url  = self::storefront_asset_url( 'storefront.js' );
		$ver = self::storefront_assets_ver();

		// Mark assets as printed so wp_enqueue does not double-load the bundle.
		$GLOBALS['amphp_storefront_assets_printed'] = true;

		$boot_json = wp_json_encode( $boot, JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_UNESCAPED_SLASHES );
		if ( false === $boot_json ) {
			$boot_json = '{"settings":{},"products":[],"urls":{},"ajax":{},"meta":{"error":"json"}}';
		}

		ob_start();
		?>
		<!-- ویترین فروشگاه v13.3.32 -->
		<?php echo self::get_storefront_font_boot_html(); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped ?>
		<?php if ( empty( $bare_assets ) ) : ?>
		<link rel="stylesheet" href="<?php echo esc_url( $css_url ); ?>" id="amphp-storefront-css" />
		<?php endif; ?>
		<div id="amphp-storefront-root" class="amphp-storefront-root" data-engine="react" dir="rtl">
			<div class="amphp-sf-bootwait" style="padding:32px 16px;text-align:center;font-family:Tahoma,sans-serif;color:#64748b;font-size:.95rem;font-weight:700;">در حال بارگذاری…</div>
		</div>
		<script id="amphp-storefront-boot">
		window.AMPHP_STOREFRONT = <?php echo $boot_json; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped ?>;
		</script>
		<?php echo self::storefront_refresh_script(); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped ?>
		<?php if ( empty( $bare_assets ) ) : ?>
		<script src="<?php echo esc_url( $js_url ); ?>" id="amphp-storefront-js"></script>
		<script>
		(function(){
			// Fail-soft if bundle 404 / blocked
			setTimeout(function(){
				var el = document.getElementById('amphp-storefront-root');
				if (!el || el.getAttribute('data-mounted') === '1') return;
				if (el.querySelector('.amphp-sf-bootwait')) {
					el.innerHTML = '<div style="padding:28px;text-align:center;font-family:Tahoma,sans-serif;color:#b91c1c;font-weight:800;line-height:1.7">فروشگاه بارگذاری نشد.<br><span style="font-weight:600;color:#64748b;font-size:.85rem">مسیر اسکریپت را بررسی کنید یا کش را پاک کنید.</span></div>';
				}
			}, 8000);
		})();
		</script>
		<?php endif; ?>
		<?php
		return ob_get_clean();
	}

	/**
	 * Candidate filesystem paths for a storefront build file.
	 *
	 * @param string $file basename e.g. storefront.js
	 * @return string[]
	 */

	/**
	 * Load scraper4.php font boot snippet (APP_FONTS + --app-font) if available.
	 * Falls back to a self-contained registry matching scraper4 keys.
	 *
	 * @return string HTML (style+script) safe for <head>
	 */
	public static function get_storefront_font_boot_html() {
		static $html = null;
		if ( null !== $html ) {
			return $html;
		}
		$scraper = plugin_dir_path( __FILE__ ) . 'scraper4.php';
		if ( is_readable( $scraper ) ) {
			if ( ! defined( 'SCRAPER4_NO_RENDER' ) ) {
				define( 'SCRAPER4_NO_RENDER', true );
			}
			$ob = ob_get_level();
			@ob_start();
			try {
				require_once $scraper;
			} catch ( \Throwable $e ) {
				// ignore
			}
			while ( ob_get_level() > $ob ) {
				@ob_end_clean();
			}
			if ( function_exists( 'app_font_boot' ) ) {
				$html = (string) app_font_boot();
				return $html;
			}
		}
		// Inline fallback (same keys as scraper4 registry).
		$fb = 'Tahoma,system-ui,sans-serif';
		$reg = array(
			'system'    => array( 'label' => 'سیستم', 'stack' => $fb, 'css' => '', 'face' => '' ),
			'vazirmatn' => array( 'label' => 'وزیرمتن', 'stack' => 'Vazirmatn,' . $fb, 'css' => 'https://cdn.jsdelivr.net/gh/rastikerdar/vazirmatn@v33.003/Vazirmatn-font-face.css', 'face' => '' ),
			'vazir'     => array( 'label' => 'وزیر', 'stack' => 'Vazir,' . $fb, 'css' => 'https://cdn.jsdelivr.net/gh/rastikerdar/vazir-font@30.1.0/dist/font-face.css', 'face' => '' ),
			'sahel'     => array( 'label' => 'ساحل', 'stack' => 'Sahel,' . $fb, 'css' => 'https://cdn.jsdelivr.net/gh/rastikerdar/sahel-font@3.4.0/dist/font-face.css', 'face' => '' ),
			'samim'     => array( 'label' => 'صمیم', 'stack' => 'Samim,' . $fb, 'css' => 'https://cdn.jsdelivr.net/gh/rastikerdar/samim-font@4.0.5/dist/font-face.css', 'face' => '' ),
			'shabnam'   => array( 'label' => 'شبنم', 'stack' => 'Shabnam,' . $fb, 'css' => 'https://cdn.jsdelivr.net/gh/rastikerdar/shabnam-font@5.0.1/dist/font-face.css', 'face' => '' ),
			'parastoo'  => array( 'label' => 'پرستو', 'stack' => 'Parastoo,' . $fb, 'css' => 'https://cdn.jsdelivr.net/gh/rastikerdar/parastoo-font@2.0.0/dist/font-face.css', 'face' => '' ),
			'iranyekan' => array( 'label' => 'ایران‌یکان', 'stack' => 'IRANYekan,' . $fb, 'css' => '', 'face' => '' ),
			'yekan'     => array( 'label' => 'یکان', 'stack' => 'Yekan,' . $fb, 'css' => '', 'face' => '' ),
			'estedad'   => array( 'label' => 'استعداد', 'stack' => 'Estedad,' . $fb, 'css' => '', 'face' => '' ),
		);
		/* v13.3.8: فونت سرور از settings/connections — برای همهٔ بازدیدکننده‌ها */
		$server_key = 'vazirmatn';
		try {
			$st = self::get_settings();
			$cand = trim( (string) ( $st['shop_title_font'] ?? $st['app_font'] ?? '' ) );
			if ( $cand !== '' && isset( $reg[ $cand ] ) ) {
				$server_key = $cand;
			} elseif ( $cand !== '' && isset( $reg['vazirmatn'] ) ) {
				/* alias map */
				$map = array( 'dana' => 'vazirmatn', 'yekanbakh' => 'yekan', 'iransans' => 'iranyekan', 'morabba' => 'sahel', 'custom' => 'vazirmatn' );
				$server_key = isset( $map[ $cand ] ) ? $map[ $cand ] : 'vazirmatn';
			}
		} catch ( \Throwable $e ) {
			$server_key = 'vazirmatn';
		}
		if ( ! isset( $reg[ $server_key ] ) ) {
			$server_key = 'vazirmatn';
		}
		$server_stack = $reg[ $server_key ]['stack'];
		$server_css   = $reg[ $server_key ]['css'];
		$json = wp_json_encode( $reg, JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT );
		$html  = '<style id="appFontVars">:root{--app-font:' . esc_attr( $server_stack ) . '}</style>';
		if ( $server_css !== '' ) {
			$html .= '<link id="appFontLink_' . esc_attr( $server_key ) . '" rel="stylesheet" href="' . esc_url( $server_css ) . '">';
		}
		$html .= '<script>(function(){var F=' . $json . ';var KEY="scraper_font",FB=' . wp_json_encode( $fb ) . ',SERVER_FONT=' . wp_json_encode( $server_key ) . ';window.APP_FONTS=F;window.APP_FONT_KEY=KEY;window.APP_FONT_FALLBACK=FB;window.APP_FONT_SERVER=SERVER_FONT;function head(){return document.head||document.documentElement;}function readFont(){if(SERVER_FONT&&F[SERVER_FONT])return SERVER_FONT;try{var v=localStorage.getItem(KEY);return (v&&F[v])?v:"vazirmatn";}catch(e){return"vazirmatn";}}function applyFont(k,save){if(!F[k])k="vazirmatn";var f=F[k];if(save){try{localStorage.setItem(KEY,k);}catch(e){}}try{document.documentElement.style.setProperty("--app-font",f.stack);if(document.body)document.body.style.fontFamily=f.stack;}catch(e){}if(f.css){var lid="appFontLink_"+k;if(!document.getElementById(lid)){var l=document.createElement("link");l.id=lid;l.rel="stylesheet";l.href=f.css;head().appendChild(l);}}if(f.face){var sid="appFontFace_"+k;if(!document.getElementById(sid)){var s=document.createElement("style");s.id=sid;s.appendChild(document.createTextNode(f.face));head().appendChild(s);}}window.APP_FONT_CURRENT=k;return k;}window.appFontApply=applyFont;window.appFontCurrent=readFont;applyFont(readFont(),false);})();</script>';
		return $html;
	}

	public static function storefront_asset_paths( $file ) {
		$file = basename( (string) $file );
		$base = plugin_dir_path( __FILE__ );
		return array_values( array_filter( array(
			$base . 'asset/js/storefront/' . $file,
			$base . 'includes/storefront/' . $file,
			$base . 'storefront/' . $file,
			dirname( $base ) . '/asset/js/storefront/' . $file,
		) ) );
	}

	/**
	 * Absolute path to first existing storefront asset on disk, or empty string.
	 *
	 * @param string $file
	 * @return string
	 */
	public static function storefront_asset_path( $file ) {
		foreach ( self::storefront_asset_paths( $file ) as $p ) {
			if ( $p && is_readable( $p ) ) {
				return $p;
			}
		}
		return '';
	}

	/**
	 * Gzip+base64 payload baked into agent.php so a single-file upload still boots the shop.
	 * Disk files (asset/ or includes/storefront/) still take priority when present.
	 *
	 * @return array<string,array{mime:string,gz:string}>
	 */
	
	/**
	 * Cache-busting version for storefront assets (content hash).
	 *
	 * @return string
	 */
	public static function storefront_assets_ver() {
		static $ver = null;
		if ( null !== $ver ) {
			return $ver;
		}
		$parts = array( '13.3.32' );
		$pack = null;
		foreach ( array( 'storefront.js', 'storefront.css' ) as $file ) {
			$path = self::storefront_asset_path( $file );
			if ( $path && is_readable( $path ) ) {
				$parts[] = substr( md5_file( $path ), 0, 10 );
			} else {
				if ( null === $pack ) { $pack = self::get_embedded_storefront_assets(); }
				$gz = (string) ( $pack[ $file ]['gz'] ?? '' );
				$parts[] = $gz !== '' ? substr( md5( $gz ), 0, 10 ) : 'embed';
			}
		}
		$ver = implode( '.', $parts );
		return $ver;
	}

public static function get_embedded_storefront_assets() {
		static $cache = null;
		if ( null !== $cache ) {
			return $cache;
		}
		// Prefer external pack next to plugin (always rebuildable).
		$pack = plugin_dir_path( __FILE__ ) . 'includes/storefront/embedded-assets.php';
		if ( is_readable( $pack ) ) {
			$loaded = include $pack;
			if ( is_array( $loaded ) && ! empty( $loaded['storefront.js']['gz'] ) ) {
				$cache = $loaded;
				return $cache;
			}
		}
		// Inline fallback baked at build time (v13.3.32) — single-file deploy.
		$cache = array(
			'storefront.js'  => array(
				'mime' => 'application/javascript; charset=UTF-8',
				'gz'   => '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',
			),
			'storefront.css' => array(
				'mime' => 'text/css; charset=UTF-8',
				'gz'   => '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',
			),
		);
		return $cache;
	}

	/**
	 * Decode one embedded asset body, or empty string.
	 *
	 * @param string $file
	 * @return string
	 */
	public static function get_embedded_storefront_body( $file ) {
		$file = basename( (string) $file );
		$all  = self::get_embedded_storefront_assets();
		if ( empty( $all[ $file ]['gz'] ) ) {
			return '';
		}
		$raw = base64_decode( (string) $all[ $file ]['gz'], true );
		if ( false === $raw ) {
			return '';
		}
		if ( function_exists( 'gzuncompress' ) ) {
			$out = @gzuncompress( $raw );
			if ( false !== $out && '' !== $out ) {
				return $out;
			}
		}
		if ( function_exists( 'gzdecode' ) ) {
			$out = @gzdecode( $raw );
			if ( false !== $out && '' !== $out ) {
				return $out;
			}
		}
		return '';
	}

	/**
	 * True when storefront JS can be served (disk or embedded).
	 *
	 * @return bool
	 */
	public static function has_storefront_assets() {
		if ( self::storefront_asset_path( 'storefront.js' ) ) {
			return true;
		}
		$body = self::get_embedded_storefront_body( 'storefront.js' );
		return ( '' !== $body && strlen( $body ) > 1000 );
	}

	/** Opaque release token changes after auto-updates and ordinary file deployments. */
	public static function storefront_release_token() {
		$config = self::github_update_config();
		$parts = array( (string) $config['installed_sha'], self::storefront_assets_ver() );
		foreach ( array( __FILE__, self::storefront_asset_path( 'storefront.js' ), self::storefront_asset_path( 'storefront.css' ), plugin_dir_path( __FILE__ ) . 'includes/storefront/embedded-assets.php' ) as $file ) {
			if ( $file && is_file( $file ) ) {
				clearstatcache( true, $file );
				$parts[] = (string) filemtime( $file ) . ':' . (string) filesize( $file );
			}
		}
		return substr( hash( 'sha256', implode( '|', $parts ) ), 0, 24 );
	}

	/** Read-only, no-cache version endpoint; does not expose configuration. */
	public static function maybe_serve_storefront_version() {
		if ( ! isset( $_GET['amphp_update_version'] ) || (string) $_GET['amphp_update_version'] !== '1' ) { return; } // phpcs:ignore WordPress.Security.NonceVerification.Recommended
		nocache_headers();
		header( 'Cache-Control: no-store, no-cache, must-revalidate, max-age=0' );
		wp_send_json( array( 'version' => self::storefront_release_token() ) );
	}

	/** Refresh an open storefront after a release, but never interrupt checkout or editing. */
	public static function storefront_refresh_script() {
		$initial = wp_json_encode( self::storefront_release_token() );
		$endpoint = wp_json_encode( add_query_arg( 'amphp_update_version', '1', home_url( '/' ) ), JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT );
		return '<script id="amphp-release-watch">(function(){'
			. 'if(window.__amphpReleaseWatch)return;window.__amphpReleaseWatch=true;'
			. 'var initial=' . $initial . ',endpoint=' . $endpoint . ',lastAction=Date.now(),busy=false;'
			. "['pointerdown','keydown','input','touchstart'].forEach(function(e){document.addEventListener(e,function(){lastAction=Date.now()},{passive:true})});"
			. 'function safe(){var a=document.activeElement;return !document.hidden && Date.now()-lastAction>20000 && !document.querySelector(".sf-app.is-checkout,.sf-app.is-pdp,.sf-overlay,.sf-chat-win,.sf-vendor-modal") && !(a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) && !(new URL(location.href)).searchParams.has("amphp_paid");}'
			. 'function check(){if(busy||document.hidden)return;busy=true;var u=new URL(endpoint,location.href);u.searchParams.set("_",Date.now());fetch(u.toString(),{cache:"no-store",credentials:"same-origin"}).then(function(r){if(!r.ok)throw Error("version");return r.json()}).then(function(data){var v=data&&data.version;if(!/^[a-f0-9]{24}$/.test(v||"")||v===initial||!safe())return;var target=new URL(location.href);if(target.searchParams.get("amphp_refresh")===v)return;target.searchParams.set("amphp_refresh",v);location.replace(target.toString())}).catch(function(){}).finally(function(){busy=false})}'
			. 'setInterval(check,60000);document.addEventListener("visibilitychange",function(){if(!document.hidden)check()});'
			. '})();</script>';
	}

	/**
	 * Public URL for storefront CSS/JS via PHP proxy (works with agent.php-only deploy).
	 *
	 * @param string $file
	 * @return string
	 */
	public static function storefront_asset_url( $file ) {
		$file = basename( (string) $file );
		$ver = self::storefront_assets_ver();
		return add_query_arg(
			array(
				'amphp_sf' => $file,
				'ver'      => $ver,
			),
			home_url( '/' )
		);
	}

	/**
	 * Stream storefront.js / storefront.css with correct MIME (disk first, then embedded).
	 */
	public static function maybe_serve_storefront_asset() {
		if ( empty( $_GET['amphp_sf'] ) ) { // phpcs:ignore WordPress.Security.NonceVerification.Recommended
			return;
		}
		$file = basename( sanitize_text_field( wp_unslash( $_GET['amphp_sf'] ) ) ); // phpcs:ignore WordPress.Security.NonceVerification.Recommended
		if ( ! in_array( $file, array( 'storefront.js', 'storefront.css' ), true ) ) {
			status_header( 404 );
			header( 'Content-Type: text/plain; charset=UTF-8' );
			echo 'AMPHP storefront: invalid asset';
			exit;
		}

		$mime = ( 'storefront.css' === $file ) ? 'text/css; charset=UTF-8' : 'application/javascript; charset=UTF-8';
		$path = self::storefront_asset_path( $file );
		$body = '';
		$src  = '';

		if ( $path ) {
			// phpcs:ignore WordPress.WP.AlternativeFunctions.file_get_contents_file_get_contents
			$body = (string) file_get_contents( $path );
			$src  = 'disk:' . $path;
		}
		if ( '' === $body ) {
			$body = self::get_embedded_storefront_body( $file );
			$src  = $body !== '' ? 'embedded' : '';
		}

		if ( '' === $body ) {
			status_header( 404 );
			header( 'Content-Type: text/plain; charset=UTF-8' );
			header( 'X-AMPHP-Asset: missing' );
			echo 'AMPHP storefront asset missing: ' . $file . "\n";
			echo "Upload agent.php v13.1.5+ (embedded assets) or includes/storefront/ files.\n";
			foreach ( self::storefront_asset_paths( $file ) as $p ) {
				echo ' - ' . $p . "\n";
			}
			exit;
		}

		status_header( 200 );
		header( 'Content-Type: ' . $mime );
		header( 'X-Content-Type-Options: nosniff' );
		header( 'X-AMPHP-Asset: ' . $src );
		header( 'Cache-Control: no-cache, no-store, must-revalidate, max-age=0' );
		header( 'Pragma: no-cache' );
		header( 'Expires: ' . gmdate( 'D, d M Y H:i:s', time() + 86400 ) . ' GMT' );
		echo $body;
		exit;
	}

	/**
	 * Enqueue built React storefront assets (CSS/JS).
	 */
	
	/**
	 * v13.3.32: Boot سبک برای چت پشتیبانی هوشمند (صفحه بومی / پشتیبان).
	 *
	 * @return array
	 */
	public static function get_support_chat_boot() {
		$settings = self::get_settings();
		$ajax_url = admin_url( 'admin-ajax.php' );
		return array(
			'mode'      => 'chat-only',
			'chat_only' => true,
			'settings'  => array(
				'enable_support_chat'  => ! empty( $settings['enable_support_chat'] ),
				'chat_window_title'    => (string) ( $settings['chat_window_title'] ?? 'پشتیبانی آنلاین' ),
				'chat_welcome_message' => (string) ( $settings['chat_welcome_message'] ?? '' ),
				'chat_button_position' => (string) ( $settings['chat_button_position'] ?? 'left' ),
				'chat_field_name_enable'     => ! empty( $settings['chat_field_name_enable'] ),
				'chat_field_name_required'   => ! empty( $settings['chat_field_name_required'] ),
				'chat_field_phone_enable'    => ! empty( $settings['chat_field_phone_enable'] ),
				'chat_field_phone_required'  => ! empty( $settings['chat_field_phone_required'] ),
				'chat_field_email_enable'    => ! empty( $settings['chat_field_email_enable'] ),
				'chat_field_email_required'  => ! empty( $settings['chat_field_email_required'] ),
				'shop_title'           => (string) ( $settings['shop_title'] ?? '' ),
				'contact_phone'        => (string) ( $settings['contact_phone'] ?? '' ),
				'accent_color'         => (string) ( $settings['accent_color'] ?? '#2563eb' ),
				'ai_support_name'      => (string) ( $settings['ai_support_name'] ?? 'پشتیبان هوشمند' ),
			),
			'ajax'      => array(
				'ajaxUrl'   => $ajax_url,
				'url'       => $ajax_url,
				'chatNonce' => wp_create_nonce( 'scraper_support_chat_nonce' ),
				'nonce'     => wp_create_nonce( 'scraper_support_chat_nonce' ),
			),
			'meta'      => array(
				'version'   => '13.3.32',
				'asset_ver' => self::storefront_assets_ver(),
				'mode'      => 'chat-only',
			),
			'urls'      => array(
				'home' => home_url( '/' ),
			),
			'products'  => array(),
		);
	}

	/**
	 * v13.3.32: چاپ ویجت چت پشتیبانی هوشمند روی قالب بومی / هر صفحهٔ غیر React.
	 * فقط FAB + پنجرهٔ چت (بدون کل ویترین).
	 */
	public static function print_native_support_chat_widget() {
		if ( ! empty( $GLOBALS['amphp_bare_storefront'] ) ) {
			return; // bare React already has SupportChat
		}
		if ( ! empty( $GLOBALS['amphp_native_chat_printed'] ) ) {
			return;
		}
		$settings = self::get_settings();
		if ( empty( $settings['enable_support_chat'] ) ) {
			return;
		}
		// فقط روی برگهٔ native / پشتیبان / فروشگاه بومی — یا وقتی صریحاً خواسته شده
		$force = ! empty( $GLOBALS['amphp_force_native_chat'] );
		if ( ! $force ) {
			$is_native = false;
			if ( is_singular( 'page' ) ) {
				$pid = get_queried_object_id();
				$tpl = get_page_template_slug( $pid );
				if ( $tpl === 'templates/native-shop.php' || $tpl === 'native-shop.php' ) {
					$is_native = true;
				}
				if ( get_post_meta( $pid, '_amphp_native_fallback_shop', true ) === '1' ) {
					$is_native = true;
				}
			}
			if ( ! $is_native ) {
				return;
			}
		}
		if ( ! self::has_storefront_assets() ) {
			return;
		}
		$GLOBALS['amphp_native_chat_printed'] = true;
		$boot = self::get_support_chat_boot();
		$boot_json = wp_json_encode( $boot, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES );
		if ( ! $boot_json ) {
			$boot_json = '{}';
		}
		$ver = self::storefront_assets_ver();
		$css_url = add_query_arg( array( 'amphp_sf' => 'storefront.css', 'ver' => $ver ), home_url( '/' ) );
		$js_url  = add_query_arg( array( 'amphp_sf' => 'storefront.js', 'ver' => $ver ), home_url( '/' ) );
		// Minimal CSS isolation so theme chrome stays; chat FAB is fixed
		echo "\n<!-- AMPHP support chat (native) v13.3.32 -->\n";
		echo '<link rel="stylesheet" href="' . esc_url( $css_url ) . '" id="amphp-storefront-css-chat" />' . "\n";
		echo '<div id="amphp-support-chat-root" class="amphp-support-chat-root" data-engine="react-chat" dir="rtl" style="position:relative;z-index:99999;"></div>' . "\n";
		echo '<script id="amphp-storefront-boot">window.AMPHP_STOREFRONT = ' . $boot_json . ';</script>' . "\n"; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped
		echo '<script src="' . esc_url( $js_url ) . '" id="amphp-storefront-js-chat" defer></script>' . "\n";
	}

	/**
	 * v13.3.32: wp_footer hook — چت روی قالب بومی.
	 */
	public static function maybe_print_native_support_chat() {
		self::print_native_support_chat_widget();
	}

	public static function enqueue_storefront_react_assets() {
		if ( ! empty( $GLOBALS['amphp_storefront_assets_printed'] ) ) {
			return;
		}
		if ( wp_style_is( 'amphp-storefront', 'enqueued' ) || wp_script_is( 'amphp-storefront', 'enqueued' ) ) {
			return;
		}
		$css = self::storefront_asset_url( 'storefront.css' );
		$js  = self::storefront_asset_url( 'storefront.js' );
		$ver = self::storefront_assets_ver();
		wp_register_style( 'amphp-storefront', $css, array(), $ver );
		wp_enqueue_style( 'amphp-storefront' );
		wp_register_script( 'amphp-storefront', $js, array(), $ver, true );
		wp_enqueue_script( 'amphp-storefront' );
	}

	/**
	 * Admin settings page HTML.
	 */
		public static function render_admin_settings_page() {
		if ( ! current_user_can( 'manage_options' ) ) {
			return;
		}

		$updated = false;
		if ( isset( $_POST['scraper_shop_save'] ) && check_admin_referer( 'scraper_shop_settings_action', 'scraper_shop_settings_nonce' ) ) {
			$__post_cs = sanitize_key( $_POST['catalog_source'] ?? '' );
			if ( ! in_array( $__post_cs, array( 'scraper', 'woocommerce', 'merge' ), true ) ) {
				$__post_cs = ! empty( $_POST['enable_scraped_products'] ) ? 'scraper' : 'woocommerce';
			}
			$__post_mp = sanitize_key( $_POST['catalog_merge_prefer'] ?? 'scraper' );
			if ( ! in_array( $__post_mp, array( 'scraper', 'woocommerce', 'keep_both' ), true ) ) {
				$__post_mp = 'scraper';
			}
			$new_settings = array(
				// Tab 1: Storefront & Appearance
				'enable_shop_takeover'        => ! empty( $_POST['enable_shop_takeover'] ),
				'catalog_source'              => $__post_cs,
				'catalog_merge_prefer'        => $__post_mp,
				'enable_scraped_products'     => ( 'woocommerce' !== $__post_cs ),
				'takeover_front_page'         => ! empty( $_POST['takeover_front_page'] ) || ! empty( $_POST['enable_shop_takeover'] ),
				'enable_native_wp_template'   => ! empty( $_POST['enable_native_wp_template'] ),
				'native_fallback_page_id'     => intval( $_POST['native_fallback_page_id'] ?? 0 ),
				'enable_404_shop_redirect'    => ! empty( $_POST['enable_404_shop_redirect'] ),
				'set_wc_shop_to_fallback'     => ( isset( $_POST['set_wc_shop_to_fallback'] ) && (string) $_POST['set_wc_shop_to_fallback'] === '1' ),
				'auto_create_fallback_page'   => ! empty( $_POST['auto_create_fallback_page'] ),
				'replace_site_header'         => ! empty( $_POST['replace_site_header'] ),
				'show_top_bar'                => ! empty( $_POST['show_top_bar'] ),
				'top_bar_notice'              => sanitize_text_field( $_POST['top_bar_notice'] ?? '' ),
				'contact_phone'               => sanitize_text_field( $_POST['contact_phone'] ?? '' ),
				'support_hours'               => sanitize_text_field( $_POST['support_hours'] ?? '' ),
				'shop_title'                  => sanitize_text_field( $_POST['shop_title'] ?? '' ),
				'shop_title_font'             => sanitize_text_field( $_POST['shop_title_font'] ?? 'vazirmatn' ),
				'shop_title_custom_font'      => sanitize_text_field( $_POST['shop_title_custom_font'] ?? '' ),
				'shop_title_font_size'        => sanitize_text_field( $_POST['shop_title_font_size'] ?? 'normal' ),
				'shop_title_font_weight'      => sanitize_text_field( $_POST['shop_title_font_weight'] ?? '900' ),
				'sticky_header'               => ! empty( $_POST['sticky_header'] ),
				'notif_event_site_visit'      => ! empty( $_POST['notif_event_site_visit'] ),
				'notif_event_product_view'    => ! empty( $_POST['notif_event_product_view'] ),
				'notif_event_add_to_cart'     => ! empty( $_POST['notif_event_add_to_cart'] ),
				'notif_event_checkout_step'   => ! empty( $_POST['notif_event_checkout_step'] ),
				'notif_event_order_placed'    => ! empty( $_POST['notif_event_order_placed'] ),
				'analytics_source'            => in_array( $_POST['analytics_source'] ?? '', array( 'internal', 'wordpress', 'hybrid' ), true ) ? $_POST['analytics_source'] : 'hybrid',
				'hide_admin_nags'             => ! empty( $_POST['hide_admin_nags'] ),
				'shop_subtitle'               => sanitize_text_field( $_POST['shop_subtitle'] ?? '' ),
				'accent_color'                => sanitize_text_field( $_POST['accent_color'] ?? '#2563eb' ),
				'default_column_layout'       => in_array( $_POST['default_column_layout'] ?? '', array( '1', '2' ), true ) ? $_POST['default_column_layout'] : '1',
				'products_per_page'           => intval( $_POST['products_per_page'] ?? 20 ),
				'show_features_banner'        => ! empty( $_POST['show_features_banner'] ),
				'show_animated_stats'         => ! empty( $_POST['show_animated_stats'] ),
				'show_special_badge'          => ! empty( $_POST['show_special_badge'] ),
				'show_product_updated_time'  => ! empty( $_POST['show_product_updated_time'] ),
				'free_shipping_threshold'     => floatval( $_POST['free_shipping_threshold'] ?? 400000 ),
				'store_template'              => sanitize_text_field( $_POST['store_template'] ?? 'digikala' ),
				'store_palette'               => sanitize_text_field( $_POST['store_palette'] ?? 'digikala-red' ),
				'auto_convert_rial'           => ! empty( $_POST['auto_convert_rial'] ),
				'enable_custom_checkout'      => ! empty( $_POST['enable_custom_checkout'] ),
				'checkout_title'              => sanitize_text_field( $_POST['checkout_title'] ?? 'تسویه حساب امن' ),
				'checkout_note'               => sanitize_textarea_field( $_POST['checkout_note'] ?? '' ),
				'checkout_require_login'      => ! empty( $_POST['checkout_require_login'] ),
				'checkout_field_name'         => ! empty( $_POST['checkout_field_name'] ),
				'checkout_field_name_req'     => ! empty( $_POST['checkout_field_name_req'] ),
				'checkout_field_phone'        => ! empty( $_POST['checkout_field_phone'] ),
				'checkout_field_phone_req'    => ! empty( $_POST['checkout_field_phone_req'] ),
				'checkout_field_email'        => ! empty( $_POST['checkout_field_email'] ),
				'checkout_field_email_req'    => ! empty( $_POST['checkout_field_email_req'] ),
				'checkout_field_province'     => ! empty( $_POST['checkout_field_province'] ),
				'checkout_field_province_req' => ! empty( $_POST['checkout_field_province_req'] ),
				'checkout_field_city'         => ! empty( $_POST['checkout_field_city'] ),
				'checkout_field_city_req'     => ! empty( $_POST['checkout_field_city_req'] ),
				'checkout_field_address'      => ! empty( $_POST['checkout_field_address'] ),
				'checkout_field_address_req'  => ! empty( $_POST['checkout_field_address_req'] ),
				'checkout_field_postal'       => ! empty( $_POST['checkout_field_postal'] ),
				'checkout_field_postal_req'   => ! empty( $_POST['checkout_field_postal_req'] ),
				'checkout_field_notes'        => ! empty( $_POST['checkout_field_notes'] ),
				'checkout_field_notes_req'    => ! empty( $_POST['checkout_field_notes_req'] ),
				'checkout_show_gateways'      => ! empty( $_POST['checkout_show_gateways'] ),
				'checkout_cod_label'          => sanitize_text_field( $_POST['checkout_cod_label'] ?? 'پرداخت در محل (COD)' ),
				'checkout_success_msg'        => sanitize_textarea_field( $_POST['checkout_success_msg'] ?? '' ),
				'checkout_show_shipping'      => ! empty( $_POST['checkout_show_shipping'] ),
				'checkout_show_map'           => ! empty( $_POST['checkout_show_map'] ),
				'neshan_api_key'              => sanitize_text_field( $_POST['neshan_api_key'] ?? '' ),
				'shipping_origin_city'        => sanitize_text_field( $_POST['shipping_origin_city'] ?? 'تهران' ),
				'shipping_origin_lat'         => sanitize_text_field( $_POST['shipping_origin_lat'] ?? '35.6892' ),
				'shipping_origin_lng'         => sanitize_text_field( $_POST['shipping_origin_lng'] ?? '51.3890' ),
				'post_shipping_enabled'       => ! empty( $_POST['post_shipping_enabled'] ),
				'chapar_shipping_enabled'     => ! empty( $_POST['chapar_shipping_enabled'] ),
				'tipax_shipping_enabled'      => ! empty( $_POST['tipax_shipping_enabled'] ),
				'post_api_token'              => sanitize_text_field( $_POST['post_api_token'] ?? '' ),
				'chapar_api_token'            => sanitize_text_field( $_POST['chapar_api_token'] ?? '' ),
				'tipax_api_token'             => sanitize_text_field( $_POST['tipax_api_token'] ?? '' ),
				'shipping_base_post'          => floatval( $_POST['shipping_base_post'] ?? 45000 ),
				'shipping_base_chapar'        => floatval( $_POST['shipping_base_chapar'] ?? 65000 ),
				'shipping_base_tipax'         => floatval( $_POST['shipping_base_tipax'] ?? 75000 ),
				'shipping_per_kg'             => floatval( $_POST['shipping_per_kg'] ?? 12000 ),
				'enable_ai_product_images'    => ! empty( $_POST['enable_ai_product_images'] ),
				'ai_image_batch_size'         => max( 1, min( 30, intval( $_POST['ai_image_batch_size'] ?? 8 ) ) ),
				'ai_image_sideload'           => ! empty( $_POST['ai_image_sideload'] ),
				'ai_image_search_lang'        => sanitize_text_field( $_POST['ai_image_search_lang'] ?? 'fa' ),
				'enable_google_image_search'  => ! empty( $_POST['enable_google_image_search'] ),
				'google_cse_api_key'          => sanitize_text_field( $_POST['google_cse_api_key'] ?? '' ),
				'google_cse_cx'               => sanitize_text_field( $_POST['google_cse_cx'] ?? '' ),

				// Tab 2: Pricing & Profit
				'price_markup_percent'        => floatval( $_POST['price_markup_percent'] ?? 0 ),
				'price_fixed_add'             => floatval( $_POST['price_fixed_add'] ?? 0 ),
				'default_fallback_price'      => floatval( $_POST['default_fallback_price'] ?? 150000 ),
				'fallback_price_behavior'     => sanitize_text_field( $_POST['fallback_price_behavior'] ?? 'use_fallback' ),
				'price_rounding'              => sanitize_text_field( $_POST['price_rounding'] ?? '1000' ),
				'currency_symbol'             => sanitize_text_field( $_POST['currency_symbol'] ?? 'تومان' ),

				// Tab 3: Chat Settings & Themes
				'enable_support_chat'         => ! empty( $_POST['enable_support_chat'] ),
				'chat_theme'                  => sanitize_text_field( $_POST['chat_theme'] ?? 'royal-blue' ),
				'chat_button_style'           => sanitize_text_field( $_POST['chat_button_style'] ?? 'pill-label' ),
				'chat_button_position'        => in_array( $_POST['chat_button_position'] ?? '', array( 'left', 'right' ), true ) ? $_POST['chat_button_position'] : 'left',
				'chat_window_title'           => sanitize_text_field( $_POST['chat_window_title'] ?? 'پشتیبانی آنلاین فروشگاه' ),
				'chat_welcome_message'        => sanitize_textarea_field( $_POST['chat_welcome_message'] ?? '' ),
				'chat_field_name_enable'      => ! empty( $_POST['chat_field_name_enable'] ),
				'chat_field_name_required'    => ! empty( $_POST['chat_field_name_required'] ),
				'chat_field_phone_enable'     => ! empty( $_POST['chat_field_phone_enable'] ),
				'chat_field_phone_required'   => ! empty( $_POST['chat_field_phone_required'] ),
				'chat_field_email_enable'     => ! empty( $_POST['chat_field_email_enable'] ),
				'chat_field_email_required'   => ! empty( $_POST['chat_field_email_required'] ),
				'chat_field_subject_enable'   => ! empty( $_POST['chat_field_subject_enable'] ),
				'chat_field_subject_required' => ! empty( $_POST['chat_field_subject_required'] ),

				// Tab 4: AI & Coordination
				'ai_coordination_mode'        => in_array( $_POST['ai_coordination_mode'] ?? '', array( 'ai_first', 'ai_copilot', 'human_only', 'ai_only' ), true ) ? $_POST['ai_coordination_mode'] : 'ai_first',
				'ai_support_name'             => sanitize_text_field( $_POST['ai_support_name'] ?? 'پشتیبان هوشمند فروشگاه' ),
				'ai_system_prompt'            => sanitize_textarea_field( $_POST['ai_system_prompt'] ?? '' ),
				'ai_provider'                 => sanitize_text_field( $_POST['ai_provider'] ?? 'auto' ),
				'ai_api_key'                  => sanitize_text_field( $_POST['ai_api_key'] ?? '' ),
				'ai_model'                    => sanitize_text_field( $_POST['ai_model'] ?? '' ),
				'ai_endpoint'                 => sanitize_text_field( $_POST['ai_endpoint'] ?? '' ),

				// Tab 5: Messengers
				'bale_token'                  => sanitize_text_field( $_POST['bale_token'] ?? '' ),
				'bale_chat_id'                => sanitize_text_field( $_POST['bale_chat_id'] ?? '' ),
				'telegram_token'              => sanitize_text_field( $_POST['telegram_token'] ?? '' ),
				'telegram_chat_id'            => sanitize_text_field( $_POST['telegram_chat_id'] ?? '' ),
				'rubika_token'                => sanitize_text_field( $_POST['rubika_token'] ?? '' ),
				'rubika_chat_id'              => sanitize_text_field( $_POST['rubika_chat_id'] ?? '' ),

				// WordPress Cron (WP-Cron) Integration
				'enable_wp_cron_sync'         => ! empty( $_POST['enable_wp_cron_sync'] ),
				'wp_cron_interval'            => sanitize_text_field( $_POST['wp_cron_interval'] ?? 'every_30_mins' ),
			);
			update_option( self::OPTION_NAME, $new_settings );
			delete_transient( 'scraper_shop_cached_products' );
			/* v13.3.8: همگام فونت با connections.json برای همهٔ بازدیدکننده‌ها */
			/* v13.3.12: keep accent in sync with selected palette so theme colors apply */
			$__pal_map = array(
				'digikala-red' => '#ef394e', 'snapp-green' => '#00d170', 'basalam-coral' => '#ff6b35',
				'torob-red' => '#d32f2f', 'digistyle-rose' => '#e91e63', 'technolife-blue' => '#1a73e8',
				'royal-blue' => '#2563eb', 'luxury-purple' => '#7c3aed', 'amber-gold' => '#d97706',
				'persian-turquoise' => '#0d9488', 'midnight-ink' => '#6366f1', 'forest' => '#16a34a', 'sunset' => '#f97316',
			);
			$__pal = (string) ( $new_settings['store_palette'] ?? '' );
			if ( $__pal && isset( $__pal_map[ $__pal ] ) ) {
				// If user didn't manually override accent in the same save, palette wins.
				// Admin palette radios already set accent_color via JS; still enforce map for reliability.
				$posted_accent = sanitize_text_field( $_POST['accent_color'] ?? '' );
				if ( $posted_accent === '' || strtolower( $posted_accent ) === strtolower( (string) ( $opts['accent_color'] ?? '' ) ) || isset( $_POST['store_palette'] ) ) {
					// Prefer explicit accent if user typed custom; else palette hex.
					if ( $posted_accent !== '' && preg_match( '/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/', $posted_accent ) ) {
						$new_settings['accent_color'] = $posted_accent;
					} else {
						$new_settings['accent_color'] = $__pal_map[ $__pal ];
					}
				}
			}
			self::sync_ui_font_to_connections( (string) ( $new_settings['shop_title_font'] ?? 'vazirmatn' ) );
			if ( ! empty( $new_settings['enable_native_wp_template'] ) || ! empty( $new_settings['auto_create_fallback_page'] ) ) {
				try {
					$fb_res = self::ensure_fallback_shop_page( ! empty( $new_settings['set_wc_shop_to_fallback'] ) );
					if ( ! empty( $fb_res['id'] ) ) {
						$new_settings['native_fallback_page_id'] = intval( $fb_res['id'] );
						// v13.3.32: shop_page_id را با پشتیبان یکی نکن
						update_option( self::OPTION_NAME, $new_settings );
					}
					self::maybe_detach_fallback_from_primary_shop();
				} catch ( \Throwable $e ) { /* ignore */ }
			}
			// v13.3.32: با React روشن، primary بساز و پشتیبان را از /shop جدا کن
			if ( ! empty( $new_settings['enable_shop_takeover'] ) ) {
				try {
					$_tpl_s = (string) ( $new_settings['store_template'] ?? 'digikala' );
					if ( $_tpl_s !== 'native-wp' && $_tpl_s !== 'native' ) {
						$new_settings['set_wc_shop_to_fallback'] = false;
					}
					$pid = self::ensure_primary_react_shop_page( $new_settings, intval( $new_settings['native_fallback_page_id'] ?? 0 ) );
					if ( $pid > 0 ) {
						$new_settings['shop_page_id'] = $pid;
						update_option( 'scraper_shop_page_id', $pid, false );
						if ( function_exists( 'wc_get_page_id' ) ) {
							$wc = (int) wc_get_page_id( 'shop' );
							$fb = intval( $new_settings['native_fallback_page_id'] ?? 0 );
							if ( $wc <= 0 || $wc === $fb ) {
								update_option( 'woocommerce_shop_page_id', $pid );
							}
						}
					}
					update_option( self::OPTION_NAME, $new_settings );
					self::maybe_detach_fallback_from_primary_shop();
				} catch ( \Throwable $e ) { /* ignore */ }
			}
			self::sync_wp_cron_schedule( $new_settings );
			self::sync_ai_image_cron_schedule( $new_settings );
			$updated = true;
		}

		$opts             = self::get_settings();
		$scraped_products = self::get_all_scraped_products();
		$profiles_summary = self::get_profiles_summary();
		$active_msgrs     = self::get_active_messengers( $opts );
		$chat_logs        = get_option( 'scraper_support_chat_logs', array() );
		$chat_threads     = self::get_chat_threads();
		$cands_info       = self::get_scraper_ai_candidates();
		$master_ai        = self::get_scraper_master_ai_model( $opts );
		$wpcron_info      = self::get_wpcron_status_info( $opts );
		$analytics_data   = self::get_display_analytics_data();

		$scraper_embed_url  = admin_url( 'admin.php?page=scraper-full-dashboard' );

		// v10.99: وضعیت اتصال مستقیم ووکامرس (از connections.json + محیط WP)
		$woo_conn_all = self::get_scraper_connections();
		$woo_conn     = is_array( $woo_conn_all['woocommerce'] ?? null ) ? $woo_conn_all['woocommerce'] : array();
		$woo_has_wc   = class_exists( 'WooCommerce' ) || function_exists( 'wc_get_product' );
		$woo_sync_mode = (string) ( $woo_conn['sync_mode'] ?? 'api' );
		$woo_enabled  = ! empty( $woo_conn['enabled'] );
		$woo_store    = (string) ( $woo_conn['store_url'] ?? ( function_exists( 'home_url' ) ? home_url( '/' ) : '' ) );
		$woo_direct_ready = $woo_has_wc && $woo_enabled && in_array( $woo_sync_mode, array( 'direct', 'auto' ), true );
		$scraper_direct_url = plugins_url( 'scraper4.php', __FILE__ );
		?>
		<div class="wrap scraper-admin-dashboard">
			
			<!-- Header Title Area v13.3.32 -->
			<div class="amphp-admin-hero">
				<div style="min-width:0;flex:1 1 220px;">
					<div class="amphp-hero-badge">⚡ پنل فروشگاه · v13.3.32</div>
					<h1>تنظیمات ویترین، چت و هوش مصنوعی</h1>
					<p>ظاهر فروشگاه، قیمت‌گذاری، پشتیبانی، پیام‌رسان‌ها و همگام‌سازی ووکامرس — فشرده و مناسب موبایل.</p>
				</div>
				<div class="scraper-admin-topbar">
					<a href="<?php echo esc_url( home_url( '/' ) ); ?>" target="_blank" class="button button-secondary">خانه / ویترین ↗</a>
					<a href="#amphp-wc-shop-fallback-card" class="button" style="background:#ea580c;border-color:#c2410c;color:#fff;">ووکامرس=پشتیبان</a>
					<a href="<?php echo esc_url( $scraper_embed_url ); ?>" class="button button-primary" style="background:#2563eb;border:none;">پنل اسکرپر</a>
				</div>
			</div>

			<?php if ( $updated ) : ?>
				<div class="notice notice-success is-dismissible" style="border-radius:10px; margin-bottom:20px;">
					<p><strong>✅ تمامی تنظیمات با موفقیت ذخیره شدند.</strong></p>
				</div>
			<?php endif; ?>

			<style id="amphp-admin-inline-extras">
				/* extras that stay next to markup (desk / theme menu) */
				.desk-thread-item:hover { background: #f1f5f9; }
				.desk-thread-item.active { background: #eff6ff !important; border-right: 4px solid #2563eb !important; }
				.desk-canned-chip {
					background: #f1f5f9; border: 1px solid #cbd5e1; border-radius: 14px;
					padding: 2px 8px; font-size: 0.72rem; font-weight: 700; color: #334155; cursor: pointer;
				}
				.desk-canned-chip:hover { background: #e2e8f0; color: #0f172a; }
				.desk-bubble { max-width: 82%; padding: 7px 10px; border-radius: 10px; font-size: 0.8rem; line-height: 1.45; word-break: break-word; }
				.desk-bubble.customer { align-self: flex-start; background: #fff; border: 1px solid #cbd5e1; color: #0f172a; border-bottom-right-radius: 2px; }
				.desk-bubble.ai { align-self: flex-start; background: #faf5ff; border: 1px solid #e9d5ff; color: #581c87; border-bottom-right-radius: 2px; }
				.desk-bubble.admin { align-self: flex-end; background: #2563eb; color: #fff; border-bottom-left-radius: 2px; }
				.theme-menu-card-item:hover { background: #f1f5f9 !important; }
				.theme-menu-card-item.active { background: #eff6ff !important; border-right: 3px solid #2563eb !important; }
				.scraper-tab-panel { display: none; }
				.scraper-tab-panel.active { display: block; animation: amphpFadeTab .2s ease; }
				@keyframes amphpFadeTab { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: none; } }
			</style>

			<?php if ( current_user_can( 'update_plugins' ) ) : $update_config = self::github_update_config(); ?>
			<section id="amphp-github-update" style="background:#fff;border:1px solid #cbd5e1;border-radius:12px;padding:16px;margin:12px 0;">
				<h3>به‌روزرسانی خودکار افزونه از گیت‌هاب</h3>
				<p>فقط مخزن عمومی و مورد اعتماد: هر کسی که روی برنچ انتخاب‌شده پوش کند، می‌تواند کد سایت را تغییر دهد. فایل‌های داده و تنظیمات جایگزین نمی‌شوند. قبل از فعال‌سازی نسخهٔ پشتیبان تهیه کنید.</p>
				<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
					<input type="hidden" name="action" value="amphp_github_update">
					<?php wp_nonce_field( 'amphp_github_update' ); ?>
					<p><label>مخزن (owner/repo): <input name="repo" required value="<?php echo esc_attr( $update_config['repo'] ); ?>" dir="ltr"></label></p>
					<p><label>برنچ: <input name="branch" required value="<?php echo esc_attr( $update_config['branch'] ); ?>" dir="ltr"></label></p>
					<p><label>پوشهٔ افزونه در مخزن (برای ریشه خالی): <input name="path" value="<?php echo esc_attr( $update_config['path'] ); ?>" dir="ltr"></label></p>
					<p><label><input type="checkbox" name="enabled" value="1" <?php checked( ! empty( $update_config['enabled'] ) ); ?>> فعال‌سازی به‌روزرسانی خودکار</label></p>
					<button type="submit" class="button button-primary">ذخیره تنظیمات</button>
					<button type="submit" name="check_now" value="1" class="button">ذخیره و بررسی فوری</button>
				</form>
				<p><button type="button" class="button button-primary" id="amphp-update-now">⚡ بروزرسانی فوری از طریق اندپوینت</button></p>
				<pre id="amphp-update-result" dir="ltr" style="white-space:pre-wrap;overflow-wrap:anywhere;"></pre>
				<p>اندپوینت <code dir="ltr" style="display:inline-block;word-break:break-all">POST <?php echo esc_html( rest_url( 'amphp/v1/update' ) ); ?></code> همین کار را بدون پنل انجام می‌دهد (نشست مدیریتی یا Application Password)؛ وضعیت و مقایسه با برنچ: <code dir="ltr" style="display:inline-block;word-break:break-all">GET <?php echo esc_html( rest_url( 'amphp/v1/update' ) ); ?>?check=1</code>.</p>
				<script>
				(function(){
				  var btn=document.getElementById('amphp-update-now'), out=document.getElementById('amphp-update-result');
				  if(!btn||!out)return;
				  var url=<?php echo wp_json_encode( rest_url( 'amphp/v1/update' ), JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT ); ?>, nonce=<?php echo wp_json_encode( wp_create_nonce( 'wp_rest' ) ); ?>;
				  btn.addEventListener('click', async function(){
				    btn.disabled=true; out.textContent='در حال دریافت و نصب فایل‌ها از گیت‌هاب… ممکن است چند ده ثانیه طول بکشد.';
				    try {
				      var r=await fetch(url,{method:'POST',credentials:'same-origin',headers:{'X-WP-Nonce':nonce,'Content-Type':'application/json'},body:'{}'});
				      var t=await r.text(), d; try{d=JSON.parse(t);}catch(e){d={raw:t};}
				      out.textContent='HTTP '+r.status+'\n'+JSON.stringify(d,null,2);
				    } catch(e){ out.textContent='خطا در ارتباط: '+e.message; }
				    finally { btn.disabled=false; }
				  });
				})();
				</script>
				<p>بررسی تقریباً ساعتی با WP-Cron انجام می‌شود؛ روی سایت کم‌ترافیک ممکن است دیرتر اجرا شود. هاست باید به api.github.com دسترسی و اجازهٔ نوشتن فایل‌ها را داشته باشد.</p>
				<p>آخرین بررسی: <?php echo esc_html( $update_config['last_check'] ?: 'هنوز انجام نشده' ); ?><br>نتیجه: <?php echo esc_html( $update_config['last_message'] ?: '—' ); ?></p>
			</section>
			<?php endif; ?>
			<section style="background:#fff;border:1px solid #cbd5e1;border-radius:12px;padding:16px;margin:12px 0;">
				<h3>آزمایش زندهٔ سایت</h3>
				<p>فقط برای مدیر: بررسی اجرای وردپرس و پاسخ HTTP صفحهٔ اصلی. این آزمایش جایگزین تست مرورگر یا پرداخت نیست.</p>
				<button type="button" class="button" data-amphp-diagnostic="dashboard">بررسی داشبورد</button>
				<button type="button" class="button" data-amphp-diagnostic="storefront">بررسی ویترین</button>
				<pre id="amphp-diagnostic-result" dir="ltr" style="white-space:pre-wrap;overflow-wrap:anywhere;"></pre>
			</section>
			<script>
			(function(){
			  var endpoints = <?php echo wp_json_encode( array( 'dashboard' => rest_url( 'amphp/v1/diagnostics/dashboard' ), 'storefront' => rest_url( 'amphp/v1/diagnostics/storefront' ) ), JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT ); ?>;
			  var nonce = <?php echo wp_json_encode( wp_create_nonce( 'wp_rest' ) ); ?>;
			  var output = document.getElementById('amphp-diagnostic-result');
			  document.querySelectorAll('[data-amphp-diagnostic]').forEach(function(button) {
			    button.addEventListener('click', async function() {
			      button.disabled = true; output.textContent = 'در حال بررسی…';
			      try {
			        var response = await fetch(endpoints[button.dataset.amphpDiagnostic], {credentials:'same-origin',headers:{'X-WP-Nonce':nonce}});
			        var data = await response.json();
			        output.textContent = 'HTTP ' + response.status + '\n' + JSON.stringify(data, null, 2);
			      } catch (error) { output.textContent = 'خطا در ارتباط: ' + error.message; }
			      finally { button.disabled = false; }
			    });
			  });
			})();
			</script>

			<form method="post" action="" id="scraperAdminForm">
				<?php wp_nonce_field( 'scraper_shop_settings_action', 'scraper_shop_settings_nonce' ); ?>

				<!-- Mobile Quick Tab Selector Dropdown -->
				<div class="scraper-mobile-tab-bar">
					<label for="mobileTabSelector">📂 انتخاب بخش تنظیمات (پرش سریع):</label>
					<select id="mobileTabSelector">
						<option value="tab-storefront">🎨 ۱. ویترین و ظاهر فروشگاه</option>
						<option value="tab-pricing">💰 ۲. قیمت‌گذاری و سود</option>
						<option value="tab-chat">💬 ۳. چت آنلاین و میز پاسخگویی</option>
						<option value="tab-ai">🤖 ۴. هوش مصنوعی و هماهنگی</option>
						<option value="tab-messengers">📡 ۵. پیام‌رسان‌ها (بله/تلگرام/روبیکا)</option>
						<option value="tab-woocommerce">🏪 ۶. فروشگاه و آمار</option>
						<option value="tab-logs">📋 ۷. گزارش پیام‌های مشتریان</option>
					</select>
				</div>

				<!-- All 7 Tabs Navigation (Always Fully Visible & Wrapping) + Top Save Button -->
				<div class="scraper-tab-nav-row scraper-sticky-admin-head">
					<div class="scraper-tab-nav" id="scraperAdminTabs">
						<button type="button" class="scraper-tab-link active" data-tab="tab-storefront">🎨 ۱. ویترین فروشگاه</button>
						<button type="button" class="scraper-tab-link" data-tab="tab-pricing">💰 ۲. قیمت‌گذاری</button>
						<button type="button" class="scraper-tab-link" data-tab="tab-chat">💬 ۳. چت و پاسخگویی</button>
						<button type="button" class="scraper-tab-link" data-tab="tab-ai">🤖 ۴. هوش مصنوعی</button>
						<button type="button" class="scraper-tab-link" data-tab="tab-messengers">📡 ۵. پیام‌رسان‌ها</button>
						<button type="button" class="scraper-tab-link" data-tab="tab-woocommerce">🏪 ۶. فروشگاه</button>
						<button type="button" class="scraper-tab-link" data-tab="tab-logs">📋 ۷. گزارش پیام‌ها</button>
					</div>
					<div>
						<span id="amphpAutosavePill" class="scraper-autosave-pill" title="ذخیرهٔ خودکار">⏳ آمادهٔ ذخیرهٔ خودکار</span>
						<button type="submit" name="scraper_shop_save" id="scraperShopSaveBtn" class="button scraper-top-save-btn">
							💾 ذخیره تغییرات
						</button>
					</div>
				</div>

				<!-- ================= TAB 1: STOREFRONT & APPEARANCE ================= -->
				<div id="tab-storefront" class="scraper-tab-panel active">
					<div class="admin-card">
						<div class="admin-card-header">
							<h3><span>🎨</span> تنظیمات سربرگ، نوار اعلان و ظاهر فروشگاه</h3>
							<span class="field-badge field-badge-blue">طراحی لوکس اختصاصی</span>
						</div>

						<?php
						$catalog_src = sanitize_key( (string) ( $opts['catalog_source'] ?? '' ) );
						if ( ! in_array( $catalog_src, array( 'scraper', 'woocommerce', 'merge' ), true ) ) {
							$catalog_src = ! empty( $opts['enable_scraped_products'] ) ? 'scraper' : 'woocommerce';
						}
						$merge_pref = sanitize_key( (string) ( $opts['catalog_merge_prefer'] ?? 'scraper' ) );
						if ( ! in_array( $merge_pref, array( 'scraper', 'woocommerce', 'keep_both' ), true ) ) {
							$merge_pref = 'scraper';
						}
						?>
						<!-- v13.3.8: کنترل قالب + منبع کاتالوگ (اسکرپر / ووکامرس / ادغام) -->
						<div style="margin-bottom:14px; background:linear-gradient(135deg, #f0fdf4 0%, #eff6ff 100%); border:1.5px solid #3b82f6; border-radius:12px; padding:14px; box-shadow:0 2px 10px rgba(37,99,235,0.06); max-width:100%; overflow:hidden;">
							<div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:12px;">
								<h4 style="margin:0; font-size:1.15rem; color:#1e3a8a; font-weight:900; display:flex; align-items:center; gap:8px;">
									<span>🎛️</span> کنترل قالب و منبع محصولات ویترین
								</h4>
								<span style="background:#7c3aed; color:#fff; font-size:0.75rem; font-weight:800; padding:4px 12px; border-radius:20px;">ادغام اسکرپر + ووکامرس</span>
							</div>
							<p style="margin:0 0 16px; font-size:0.88rem; color:#334155; line-height:1.7;">
								ظاهر ویترین را با تیک زیر، و <strong>منبع کالاهای نمایش‌داده‌شده</strong> را با سه حالت اسکرپر / ووکامرس / <strong>ادغام هر دو</strong> تنظیم کنید.
							</p>
							<div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(min(100%, 220px), 1fr)); gap:10px; margin-bottom:12px; width:100%;">
								<label style="background:#ffffff; border:2px solid #2563eb; border-radius:14px; padding:16px; cursor:pointer; display:flex; flex-direction:column; gap:10px; box-shadow:0 4px 14px rgba(37,99,235,.12);" id="labelStoreTakeover">
									<div style="display:flex; align-items:center; gap:10px;">
										<input type="checkbox" name="enable_shop_takeover" id="chkStoreTakeover" value="1" <?php checked( ! empty( $opts['enable_shop_takeover'] ) ); ?> style="width:22px; height:22px; accent-color:#2563eb;">
										<strong style="font-size:1.05rem; color:#1e3a8a;">🚀 ویترین React اختصاصی (دیجی‌کالا / اسنپ‌شاپ / …)</strong>
									</div>
									<div style="font-size:0.84rem; color:#334155; line-height:1.7; padding-right:32px;">
										<strong style="color:#0f172a;">این تیک باید روشن باشد</strong> تا با انتخاب «قالب دیجی‌کالا» (یا سایر پوسته‌ها) فروشگاه React تمام‌صفحه بیاید.<br>
										✅ هدر وردپرس حذف و هدر/منوی اختصاصی React فعال می‌شود.<br>
										❌ خاموش = ظاهر قالب وردپرس / برگهٔ پشتیبان بومی.
									</div>
								</label>
								<div style="background:#ffffff; border:1.5px solid #a78bfa; border-radius:14px; padding:16px; display:flex; flex-direction:column; gap:12px;" id="labelCatalogSource">
									<strong style="font-size:1rem; color:#0f172a;">📦 منبع محصولات ویترین</strong>
									<p style="margin:0; font-size:0.8rem; color:#64748b; line-height:1.6;">کدام کالاها در فروشگاه React نمایش داده شوند؟ در حالت فقط پروفایل، نمایش عمومی و خرید ووکامرس نیز به کالاهای قابل شناسایی در پروفایل‌های فعلی محدود می‌شود؛ فهرست ترب ممکن است تا بازخوانی یا پاک‌سازی کش به‌روز نشود.</p>
									<label style="display:flex; gap:10px; align-items:flex-start; padding:10px 12px; border-radius:10px; border:1.5px solid <?php echo ( 'scraper' === $catalog_src ) ? '#10b981' : '#e2e8f0'; ?>; background:<?php echo ( 'scraper' === $catalog_src ) ? '#ecfdf5' : '#f8fafc'; ?>; cursor:pointer;">
										<input type="radio" name="catalog_source" id="catSrcScraper" value="scraper" <?php checked( $catalog_src, 'scraper' ); ?> style="margin-top:3px; accent-color:#10b981;">
										<span><strong style="color:#047857;">فقط پروفایل‌های اسکرپر</strong><span style="display:block; font-size:0.78rem; color:#64748b; margin-top:2px;">محصولات profiles.json با ضریب سود اسکرپر</span></span>
									</label>
									<label style="display:flex; gap:10px; align-items:flex-start; padding:10px 12px; border-radius:10px; border:1.5px solid <?php echo ( 'woocommerce' === $catalog_src ) ? '#2563eb' : '#e2e8f0'; ?>; background:<?php echo ( 'woocommerce' === $catalog_src ) ? '#eff6ff' : '#f8fafc'; ?>; cursor:pointer;">
										<input type="radio" name="catalog_source" id="catSrcWoo" value="woocommerce" <?php checked( $catalog_src, 'woocommerce' ); ?> style="margin-top:3px; accent-color:#2563eb;">
										<span><strong style="color:#1d4ed8;">فقط محصولات ووکامرس</strong><span style="display:block; font-size:0.78rem; color:#64748b; margin-top:2px;">کاتالوگ publish دیتابیس ووکامرس</span></span>
									</label>
									<label style="display:flex; gap:10px; align-items:flex-start; padding:10px 12px; border-radius:10px; border:1.5px solid <?php echo ( 'merge' === $catalog_src ) ? '#7c3aed' : '#e2e8f0'; ?>; background:<?php echo ( 'merge' === $catalog_src ) ? '#f5f3ff' : '#f8fafc'; ?>; cursor:pointer;">
										<input type="radio" name="catalog_source" id="catSrcMerge" value="merge" <?php checked( $catalog_src, 'merge' ); ?> style="margin-top:3px; accent-color:#7c3aed;">
										<span><strong style="color:#6d28d9;">ادغام اسکرپر + ووکامرس</strong><span style="display:block; font-size:0.78rem; color:#64748b; margin-top:2px;">هر دو منبع در یک ویترین</span></span>
									</label>
									<div id="mergePreferBox" style="margin-top:4px; padding:12px; border-radius:10px; background:#faf5ff; border:1px dashed #c4b5fd;<?php echo ( 'merge' === $catalog_src ) ? '' : ' display:none;'; ?>">
										<div style="font-size:0.8rem; font-weight:800; color:#5b21b6; margin-bottom:8px;">در صورت تکراری بودن کالا (عنوان/SKU یکسان):</div>
										<label style="display:flex; gap:8px; align-items:center; font-size:0.8rem; margin-bottom:6px; cursor:pointer;"><input type="radio" name="catalog_merge_prefer" value="scraper" <?php checked( $merge_pref, 'scraper' ); ?> style="accent-color:#7c3aed;"> اولویت با <strong>اسکرپر</strong></label>
										<label style="display:flex; gap:8px; align-items:center; font-size:0.8rem; margin-bottom:6px; cursor:pointer;"><input type="radio" name="catalog_merge_prefer" value="woocommerce" <?php checked( $merge_pref, 'woocommerce' ); ?> style="accent-color:#7c3aed;"> اولویت با <strong>ووکامرس</strong></label>
										<label style="display:flex; gap:8px; align-items:center; font-size:0.8rem; cursor:pointer;"><input type="radio" name="catalog_merge_prefer" value="keep_both" <?php checked( $merge_pref, 'keep_both' ); ?> style="accent-color:#7c3aed;"> <strong>هر دو را نگه دار</strong></label>
									</div>
									<input type="checkbox" name="enable_scraped_products" id="chkScrapedProducts" value="1" <?php checked( 'woocommerce' !== $catalog_src ); ?> style="position:absolute;left:-9999px;opacity:0;width:1px;height:1px;" tabindex="-1" aria-hidden="true">
								</div>
							</div>
							<div id="boxDualStateIndicator" style="background:#ffffff; border:1.5px dashed #2563eb; border-radius:12px; padding:14px 18px; display:flex; flex-wrap:wrap; gap:12px;">
								<div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;"><span style="font-size:0.85rem; color:#64748b;">وضعیت فعال فروشگاه:</span> <strong id="dualStateTitle" style="font-size:0.95rem; color:#1d4ed8;">—</strong></div>
								<div id="dualStateDesc" style="font-size:0.84rem; color:#475569; line-height:1.5; width:100%;">—</div>
							</div>
						</div>


						<?php
						// v13.3.32: وضعیت ویترین React در برابر پشتیبان — راهنمای پیدا کردن تیک‌ها
						$_sf_take = ! empty( $opts['enable_shop_takeover'] );
						$_sf_tpl  = (string) ( $opts['store_template'] ?? 'digikala' );
						$_sf_wc_fb = ! empty( $opts['set_wc_shop_to_fallback'] );
						$_sf_fb_id = intval( $opts['native_fallback_page_id'] ?? get_option( 'scraper_native_fallback_page_id', 0 ) );
						$_sf_wc_shop = function_exists( 'wc_get_page_id' ) ? (int) wc_get_page_id( 'shop' ) : 0;
						$_sf_bound = ( $_sf_fb_id > 0 && $_sf_wc_shop > 0 && $_sf_fb_id === $_sf_wc_shop );
						$_sf_react_ok = $_sf_take && $_sf_tpl !== 'native-wp' && $_sf_tpl !== 'native' && ! $_sf_bound;
						$_sf_primary = intval( $opts['shop_page_id'] ?? get_option( 'scraper_shop_page_id', 0 ) );
						/* v13.3.32: لینک اصلی ویترین = دامنهٔ خانه */
						$_sf_react_url = home_url( '/' );
						$_sf_shop_url = '';
						if ( $_sf_primary > 0 ) {
							$_sf_shop_url = get_permalink( $_sf_primary );
						}
						if ( ! $_sf_shop_url && function_exists( 'wc_get_page_permalink' ) ) {
							$_sf_shop_url = wc_get_page_permalink( 'shop' );
						}
						?>
						<div style="margin:0 0 12px; padding:12px 14px; border-radius:12px; max-width:100%; overflow:hidden; border:1.5px solid <?php echo $_sf_react_ok ? '#10b981' : '#f59e0b'; ?>; background:<?php echo $_sf_react_ok ? 'linear-gradient(135deg,#ecfdf5,#f0fdf4)' : 'linear-gradient(135deg,#fffbeb,#fef3c7)'; ?>;">
							<div style="font-weight:900; font-size:1.05rem; color:<?php echo $_sf_react_ok ? '#065f46' : '#92400e'; ?>; margin-bottom:8px;">
								<?php echo $_sf_react_ok ? '✅ ویترین React آماده است' : '⚠️ ویترین React هنوز کامل فعال نیست'; ?>
							</div>
							<ul style="margin:0 0 10px; padding-right:18px; font-size:0.86rem; line-height:1.85; color:#334155; font-weight:700;">
								<li>تیک «ویترین React اختصاصی»: <strong style="color:<?php echo $_sf_take ? '#059669' : '#dc2626'; ?>"><?php echo $_sf_take ? 'روشن' : 'خاموش — روشن کنید'; ?></strong></li>
								<li>پوسته انتخاب‌شده: <strong><?php echo esc_html( $_sf_tpl ); ?></strong><?php echo ( $_sf_tpl === 'native-wp' ) ? ' <span style="color:#dc2626">(بومی = نه React؛ دیجی‌کالا را بزنید)</span>' : ''; ?></li>
								<li>تیک «صفحه فروشگاه ووکامرس = پشتیبان»: <strong style="color:<?php echo $_sf_wc_fb || $_sf_bound ? '#dc2626' : '#059669'; ?>"><?php echo ( $_sf_wc_fb || $_sf_bound ) ? 'روشن/متصل — برای React خاموش کنید' : 'خاموش (درست)'; ?></strong>
									— کارت نارنجی <strong>بلافاصله زیر همین بنر</strong></li>
							</ul>
							<p style="margin:0; font-size:0.84rem; font-weight:800;">
								🏠 ویترین React روی <strong>صفحهٔ اصلی سایت</strong>:
								<a href="<?php echo esc_url( $_sf_react_url ); ?>" target="_blank" rel="noopener" style="color:#1d4ed8;"><?php echo esc_html( $_sf_react_url ); ?></a>
								<?php if ( ! empty( $_sf_shop_url ) && untrailingslashit( (string) $_sf_shop_url ) !== untrailingslashit( (string) $_sf_react_url ) ) : ?>
									· فروشگاه: <a href="<?php echo esc_url( $_sf_shop_url ); ?>" target="_blank" rel="noopener" style="color:#1d4ed8;"><?php echo esc_html( $_sf_shop_url ); ?></a>
								<?php endif; ?>
							</p>
						</div>

						
						<!-- v13.3.32: کلید روشن/خاموش ووکامرس=پشتیبان — بدون اتکا به ظاهر چک‌باکس وردپرس -->
						<div id="amphp-wc-shop-fallback-card" style="margin:0 0 14px;padding:14px;background:linear-gradient(135deg,#fff7ed,#ffedd5);border:2px solid #ea580c;border-radius:12px;box-shadow:0 4px 14px rgba(234,88,12,.12);max-width:100%;overflow:hidden;">
							<div style="font-weight:900;font-size:1.15rem;color:#9a3412;margin-bottom:6px;">🟧 فروشگاه ووکامرس = برگهٔ پشتیبان؟</div>
							<p style="margin:0 0 14px;font-size:0.88rem;font-weight:700;color:#7c2d12;line-height:1.7;">
								اگر فقط کادر نارنجی می‌بینید و تیک نیست، از دکمه‌های زیر استفاده کنید (ظاهر چک‌باکس وردپرس گاهی مخفی می‌شود).
							</p>
							<?php
							$_wc_fb_on = ! empty( $opts['set_wc_shop_to_fallback'] );
							?>
							<!-- مقدار واقعی برای ذخیرهٔ فرم -->
							<input type="hidden" name="set_wc_shop_to_fallback" id="amphpWcFbHidden" value="<?php echo $_wc_fb_on ? '1' : '0'; ?>">

							<div style="display:flex;flex-wrap:wrap;gap:12px;align-items:center;margin-bottom:12px;">
								<button type="button" id="amphpWcFbOffBtn" class="button" style="min-width:160px;height:48px;font-size:1rem;font-weight:900;border-radius:12px;border:3px solid #059669 !important;<?php echo ! $_wc_fb_on ? 'background:#059669!important;color:#fff!important;' : 'background:#fff!important;color:#065f46!important;'; ?>">
									✓ خاموش (مناسب React)
								</button>
								<button type="button" id="amphpWcFbOnBtn" class="button" style="min-width:160px;height:48px;font-size:1rem;font-weight:900;border-radius:12px;border:3px solid #dc2626 !important;<?php echo $_wc_fb_on ? 'background:#dc2626!important;color:#fff!important;' : 'background:#fff!important;color:#991b1b!important;'; ?>">
									روشن (پشتیبان = /shop)
								</button>
								<span id="amphpWcFbStatus" style="font-weight:900;font-size:1rem;padding:10px 14px;border-radius:10px;<?php echo $_wc_fb_on ? 'background:#fef2f2;color:#b91c1c;' : 'background:#ecfdf5;color:#047857;'; ?>">
									وضعیت: <?php echo $_wc_fb_on ? 'روشن' : 'خاموش'; ?>
								</span>
							</div>

							<!-- چک‌باکس یدکی خیلی درشت (اگر قالب مخفی‌اش نکند) -->
							<label style="display:flex !important;align-items:center;gap:12px;margin:12px 0 0;padding:12px;background:#fff;border:2px dashed #fb923c;border-radius:10px;cursor:pointer;visibility:visible !important;opacity:1 !important;">
								<input type="checkbox" id="chkWcShopFallback" value="1" <?php checked( $_wc_fb_on ); ?>
									style="position:static !important;left:auto !important;width:28px !important;height:28px !important;min-width:28px !important;min-height:28px !important;margin:0 !important;opacity:1 !important;visibility:visible !important;display:inline-block !important;appearance:auto !important;-webkit-appearance:checkbox !important;accent-color:#ea580c;flex-shrink:0;z-index:5;"
									onchange="if(window.amphpSetWcFb) window.amphpSetWcFb(this.checked);">
								<span style="font-weight:800;color:#7c2d12;font-size:0.95rem;">یا از این تیک استفاده کنید: صفحه فروشگاه ووکامرس = پشتیبان</span>
							</label>

							<p style="margin:12px 0 0;font-size:0.8rem;color:#78716c;font-weight:700;line-height:1.65;">
								برای <strong>دیجی‌کالا / React</strong> دکمهٔ <strong style="color:#059669;">خاموش</strong> را بزنید و تنظیمات را ذخیره کنید.
								نسخه افزونه: <code>۱۳٫۳٫۲۴</code>
							</p>
						</div>
						<script>
						(function(){
						  var hidden = document.getElementById('amphpWcFbHidden');
						  var chk = document.getElementById('chkWcShopFallback');
						  var st = document.getElementById('amphpWcFbStatus');
						  var onB = document.getElementById('amphpWcFbOnBtn');
						  var offB = document.getElementById('amphpWcFbOffBtn');
						  function paint(on){
						    if (hidden) hidden.value = on ? '1' : '0';
						    if (chk) chk.checked = !!on;
						    if (st) {
						      st.textContent = 'وضعیت: ' + (on ? 'روشن' : 'خاموش');
						      st.style.background = on ? '#fef2f2' : '#ecfdf5';
						      st.style.color = on ? '#b91c1c' : '#047857';
						    }
						    if (onB) {
						      onB.style.background = on ? '#dc2626' : '#fff';
						      onB.style.color = on ? '#fff' : '#991b1b';
						    }
						    if (offB) {
						      offB.style.background = !on ? '#059669' : '#fff';
						      offB.style.color = !on ? '#fff' : '#065f46';
						    }
						  }
						  window.amphpSetWcFb = function(on){ paint(!!on); };
						  if (onB) onB.addEventListener('click', function(e){ e.preventDefault(); paint(true); });
						  if (offB) offB.addEventListener('click', function(e){ e.preventDefault(); paint(false); });
						  // ذخیره: hidden همیشه ارسال می‌شود؛ PHP فقط '1' را true می‌گیرد
						  function goWcCard(){
						    var card=document.getElementById('amphp-wc-shop-fallback-card');
						    if(!card) return;
						    var tabBtn=document.querySelector('.scraper-tab-link[data-tab="tab-storefront"]');
						    if(tabBtn) try{ tabBtn.click(); }catch(e){}
						    setTimeout(function(){
						      card.scrollIntoView({behavior:'smooth',block:'center'});
						      card.style.outline='4px solid #ea580c';
						    }, 150);
						  }
						  if(location.hash==='#amphp-wc-shop-fallback-card' || location.hash==='#wc-fallback') goWcCard();
						  document.querySelectorAll('a[href="#amphp-wc-shop-fallback-card"]').forEach(function(a){
						    a.addEventListener('click', function(e){ e.preventDefault(); goWcCard(); });
						  });
						})();
						</script>



<!-- Visual eCommerce Storefront Templates Selector -->
						<div style="margin-bottom:24px; background:#f8fafc; border:1px solid #e2e8f0; border-radius:14px; padding:20px;">
							<h4 style="margin:0 0 6px; font-size:1.05rem; color:#0f172a; font-weight:800;">🛍️ انتخاب پوسته فروشگاه (eCommerce Templates)</h4>
							<p style="margin:0 0 16px; font-size:0.85rem; color:#64748b;">
								پوسته ظاهری مورد نظر خود را متناسب با سبک برند انتخاب نمایید تا تمامی رنگ‌بندی‌ها، انحناها و برچسب‌های ویترین به صورت خودکار منطبق شوند:
							</p>

							<div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(240px, 1fr)); gap:12px;">
								<!-- Digikala -->
								<label style="border:2px solid <?php echo ( $opts['store_template'] ?? 'digikala' ) === 'digikala' ? '#ef394e' : '#e2e8f0'; ?>; border-radius:12px; padding:14px; background:#ffffff; cursor:pointer; display:flex; flex-direction:column; gap:8px; transition:all 0.2s;">
									<div style="display:flex; justify-content:space-between; align-items:center;">
										<div style="display:flex; align-items:center; gap:8px;">
											<input type="radio" name="store_template" value="digikala" <?php checked( ( $opts['store_template'] ?? 'digikala' ), 'digikala' ); ?>>
											<strong style="color:#ef394e; font-size:0.95rem;">قالب دیجی‌کالا</strong>
										</div>
										<span style="background:#fef2f2; color:#ef394e; padding:2px 8px; border-radius:6px; font-size:0.72rem; font-weight:800;">پیشنهاد شگفت‌انگیز</span>
									</div>
									<span style="font-size:0.78rem; color:#64748b; line-height:1.5;">نشان‌های قرمز نمادین، ارسال اکسپرس، برچسب تخفیف درصدی و ساختار استاندارد پرفروش‌ترین فروشگاه ایران.</span>
								</label>

								<!-- SnappShop -->
								<label style="border:2px solid <?php echo ( $opts['store_template'] ?? '' ) === 'snappshop' ? '#00c073' : '#e2e8f0'; ?>; border-radius:12px; padding:14px; background:#ffffff; cursor:pointer; display:flex; flex-direction:column; gap:8px; transition:all 0.2s;">
									<div style="display:flex; justify-content:space-between; align-items:center;">
										<div style="display:flex; align-items:center; gap:8px;">
											<input type="radio" name="store_template" value="snappshop" <?php checked( ( $opts['store_template'] ?? '' ), 'snappshop' ); ?>>
											<strong style="color:#00c073; font-size:0.95rem;">قالب اسنپ‌شاپ</strong>
										</div>
										<span style="background:#ecfdf5; color:#059669; padding:2px 8px; border-radius:6px; font-size:0.72rem; font-weight:800;">سوپراپ</span>
									</div>
									<span style="font-size:0.78rem; color:#64748b; line-height:1.5;">سبک سبز مدرن سوپراپ اسنپ، انحنای گرد ۱۸ پیکسلی و برچسب‌های ارسال فوری با تحویل پیک.</span>
								</label>

								<!-- Basalam -->
								<label style="border:2px solid <?php echo ( $opts['store_template'] ?? '' ) === 'basalam' ? '#df3826' : '#e2e8f0'; ?>; border-radius:12px; padding:14px; background:#ffffff; cursor:pointer; display:flex; flex-direction:column; gap:8px; transition:all 0.2s;">
									<div style="display:flex; justify-content:space-between; align-items:center;">
										<div style="display:flex; align-items:center; gap:8px;">
											<input type="radio" name="store_template" value="basalam" <?php checked( ( $opts['store_template'] ?? '' ), 'basalam' ); ?>>
											<strong style="color:#df3826; font-size:0.95rem;">قالب باسلام</strong>
										</div>
										<span style="background:#fff7ed; color:#c2410c; padding:2px 8px; border-radius:6px; font-size:0.72rem; font-weight:800;">بازارچه صمیمی</span>
									</div>
									<span style="font-size:0.78rem; color:#64748b; line-height:1.5;">رنگ مرجانی گرم، برچسب‌های غرفه برتر باسلام، تجربه خرید صمیمی و گفتگوی مستقیم با مشتری.</span>
								</label>

								<!-- Torob -->
								<label style="border:2px solid <?php echo ( $opts['store_template'] ?? '' ) === 'torob' ? '#d32f2f' : '#e2e8f0'; ?>; border-radius:12px; padding:14px; background:#ffffff; cursor:pointer; display:flex; flex-direction:column; gap:8px; transition:all 0.2s;">
									<div style="display:flex; justify-content:space-between; align-items:center;">
										<div style="display:flex; align-items:center; gap:8px;">
											<input type="radio" name="store_template" value="torob" <?php checked( ( $opts['store_template'] ?? '' ), 'torob' ); ?>>
											<strong style="color:#d32f2f; font-size:0.95rem;">قالب ترب</strong>
										</div>
										<span style="background:#fef2f2; color:#b91c1c; padding:2px 8px; border-radius:6px; font-size:0.72rem; font-weight:800;">کمترین قیمت</span>
									</div>
									<span style="font-size:0.78rem; color:#64748b; line-height:1.5;">طراحی مقایسه قیمت هوشمند ترب، تراکم داده بهینه، ضمانت بازگشت و بهترین قیمت بازار.</span>
								</label>

								<!-- Digistyle -->
								<label style="border:2px solid <?php echo ( $opts['store_template'] ?? '' ) === 'digistyle' ? '#e11d48' : '#e2e8f0'; ?>; border-radius:12px; padding:14px; background:#ffffff; cursor:pointer; display:flex; flex-direction:column; gap:8px; transition:all 0.2s;">
									<div style="display:flex; justify-content:space-between; align-items:center;">
										<div style="display:flex; align-items:center; gap:8px;">
											<input type="radio" name="store_template" value="digistyle" <?php checked( ( $opts['store_template'] ?? '' ), 'digistyle' ); ?>>
											<strong style="color:#e11d48; font-size:0.95rem;">قالب دیجی‌استایل</strong>
										</div>
										<span style="background:#fff1f2; color:#be123c; padding:2px 8px; border-radius:6px; font-size:0.72rem; font-weight:800;">مد و لاکچری</span>
									</div>
									<span style="font-size:0.78rem; color:#64748b; line-height:1.5;">سبک مد و فشن لوکس، عکس‌های کشیده عمودی، حروف‌نگاری مینیمال و برچسب‌های کالکشن خاص.</span>
								</label>

								<!-- Technolife -->
								<label style="border:2px solid <?php echo ( $opts['store_template'] ?? '' ) === 'technolife' ? '#0284c7' : '#e2e8f0'; ?>; border-radius:12px; padding:14px; background:#ffffff; cursor:pointer; display:flex; flex-direction:column; gap:8px; transition:all 0.2s;">
									<div style="display:flex; justify-content:space-between; align-items:center;">
										<div style="display:flex; align-items:center; gap:8px;">
											<input type="radio" name="store_template" value="technolife" <?php checked( ( $opts['store_template'] ?? '' ), 'technolife' ); ?>>
											<strong style="color:#0284c7; font-size:0.95rem;">قالب تکنولایف</strong>
										</div>
										<span style="background:#f0f9ff; color:#0369a1; padding:2px 8px; border-radius:6px; font-size:0.72rem; font-weight:800;">دیجیتال و گجت</span>
									</div>
									<span style="font-size:0.78rem; color:#64748b; line-height:1.5;">تم آبی دیجیتال و تکنولوژی، چیپ‌های مشخصات سخت‌افزاری و برچسب ضمانت شرکتی.</span>
								</label>

								<!-- Modern Luxury -->
								<label style="border:2px solid <?php echo ( $opts['store_template'] ?? '' ) === 'modern' ? '#2563eb' : '#e2e8f0'; ?>; border-radius:12px; padding:14px; background:#ffffff; cursor:pointer; display:flex; flex-direction:column; gap:8px; transition:all 0.2s;">
									<div style="display:flex; justify-content:space-between; align-items:center;">
										<div style="display:flex; align-items:center; gap:8px;">
											<input type="radio" name="store_template" value="modern" <?php checked( ( $opts['store_template'] ?? '' ), 'modern' ); ?>>
											<strong style="color:#2563eb; font-size:0.95rem;">مدرن استاندارد</strong>
										</div>
										<span style="background:#eff6ff; color:#1d4ed8; padding:2px 8px; border-radius:6px; font-size:0.72rem; font-weight:800;">سلطنتی شیشه‌ای</span>
									</div>
									<span style="font-size:0.78rem; color:#64748b; line-height:1.5;">تم آبی لاجوردی، افکت‌های ملایم گلس‌مورفیزم و سایه‌های نرم شناور بر پایه طراحی بین‌المللی.</span>
								</label>

								<label style="border:2px solid <?php echo ( $opts['store_template'] ?? '' ) === 'midnight' ? '#6366f1' : '#e2e8f0'; ?>; border-radius:12px; padding:14px; background:#0f172a; cursor:pointer; display:flex; flex-direction:column; gap:8px;">
									<div style="display:flex; justify-content:space-between; align-items:center;">
										<div style="display:flex; align-items:center; gap:8px;">
											<input type="radio" name="store_template" value="midnight" <?php checked( ( $opts['store_template'] ?? '' ), 'midnight' ); ?>>
											<strong style="color:#a5b4fc; font-size:0.95rem;">نیمه‌شب (Dark)</strong>
										</div>
										<span style="background:#312e81; color:#c7d2fe; padding:2px 8px; border-radius:6px; font-size:0.72rem; font-weight:800;">کاملاً تیره</span>
									</div>
									<span style="font-size:0.78rem; color:#94a3b8; line-height:1.5;">پس‌زمینه تیره، کنتراست بالا، مناسب گجت و برندهای تکنولوژی.</span>
								</label>

								<label style="border:2px solid <?php echo ( $opts['store_template'] ?? '' ) === 'minimal' ? '#0f172a' : '#e2e8f0'; ?>; border-radius:12px; padding:14px; background:#ffffff; cursor:pointer; display:flex; flex-direction:column; gap:8px;">
									<div style="display:flex; justify-content:space-between; align-items:center;">
										<div style="display:flex; align-items:center; gap:8px;">
											<input type="radio" name="store_template" value="minimal" <?php checked( ( $opts['store_template'] ?? '' ), 'minimal' ); ?>>
											<strong style="color:#0f172a; font-size:0.95rem;">مینیمال سفید</strong>
										</div>
										<span style="background:#f1f5f9; color:#334155; padding:2px 8px; border-radius:6px; font-size:0.72rem; font-weight:800;">ساده و لوکس</span>
									</div>
									<span style="font-size:0.78rem; color:#64748b; line-height:1.5;">فضای زیاد سفید، تایپوگرافی قوی، کارت‌های تخت بدون سایه سنگین.</span>
								</label>

								<label style="border:2px solid <?php echo ( $opts['store_template'] ?? '' ) === 'bazaar' ? '#ea580c' : '#e2e8f0'; ?>; border-radius:12px; padding:14px; background:#fff7ed; cursor:pointer; display:flex; flex-direction:column; gap:8px;">
									<div style="display:flex; justify-content:space-between; align-items:center;">
										<div style="display:flex; align-items:center; gap:8px;">
											<input type="radio" name="store_template" value="bazaar" <?php checked( ( $opts['store_template'] ?? '' ), 'bazaar' ); ?>>
											<strong style="color:#c2410c; font-size:0.95rem;">بازار سنتی</strong>
										</div>
										<span style="background:#ffedd5; color:#9a3412; padding:2px 8px; border-radius:6px; font-size:0.72rem; font-weight:800;">گرم و شلوغ</span>
									</div>
									<span style="font-size:0.78rem; color:#9a3412; line-height:1.5;">الهام از بازار ایرانی: رنگ‌های گرم، بج‌های تخفیف درشت، کارت‌های شلوغ.</span>
								</label>

								<label style="border:2px solid <?php echo ( $opts['store_template'] ?? '' ) === 'boutique' ? '#be185d' : '#e2e8f0'; ?>; border-radius:12px; padding:14px; background:#fdf2f8; cursor:pointer; display:flex; flex-direction:column; gap:8px;">
									<div style="display:flex; justify-content:space-between; align-items:center;">
										<div style="display:flex; align-items:center; gap:8px;">
											<input type="radio" name="store_template" value="boutique" <?php checked( ( $opts['store_template'] ?? '' ), 'boutique' ); ?>>
											<strong style="color:#be185d; font-size:0.95rem;">بوتیک مد</strong>
										</div>
										<span style="background:#fce7f3; color:#9d174d; padding:2px 8px; border-radius:6px; font-size:0.72rem; font-weight:800;">فشن</span>
									</div>
									<span style="font-size:0.78rem; color:#9d174d; line-height:1.5;">ظاهر فشن‌مگزین: تصاویر بزرگ، فونت ظریف، هدر باریک و شیک.</span>
								</label>
								<!-- فروشگاه بومی وردپرس -->
								<label style="border:2px solid <?php echo ( $opts['store_template'] ?? '' ) === 'native-wp' ? '#2563eb' : '#e2e8f0'; ?>; border-radius:12px; padding:14px; background:#eff6ff; cursor:pointer; display:flex; flex-direction:column; gap:8px;">
									<div style="display:flex; justify-content:space-between; align-items:center;">
										<span style="font-weight:900; color:#1e3a8a;">🧱 فروشگاه بومی وردپرس</span>
										<input type="radio" name="store_template" value="native-wp" <?php checked( ( $opts['store_template'] ?? '' ), 'native-wp' ); ?>>
									</div>
									<div style="font-size:0.8rem; color:#334155; line-height:1.7;">
										فقط وقتی می‌خواهید <strong>کل ویترین</strong> با پوستهٔ وردپرس باشد این را بزنید. برای ویترین React (پیشنهادی) یکی از پوسته‌های بالا را نگه دارید؛ پشتیبان جداگانه در باکس پایین ساخته می‌شود.
									</div>
								</label>
							</div>
						</div>

						<!-- Color Presets Visual Swatches -->
						<div style="margin-bottom:24px; background:#f8fafc; border:1px solid #e2e8f0; border-radius:14px; padding:20px;">
							<h4 style="margin:0 0 6px; font-size:1.05rem; color:#0f172a; font-weight:800;">🎨 پلت‌های رنگی جذاب (Color Palettes)</h4>
							<p style="margin:0 0 14px; font-size:0.85rem; color:#64748b;">
								روی هر پالت کلیک کنید تا رنگ تاکید فروشگاه فوراً به‌روز شود:
							</p>

							<div style="display:flex; gap:10px; flex-wrap:wrap;">
								<?php 
								$palettes = array(
									'digikala-red'       => array( 'title' => 'قرمز دیجی‌کالا', 'hex' => '#ef394e' ),
									'snapp-green'        => array( 'title' => 'سبز اسنپ', 'hex' => '#00c073' ),
									'basalam-coral'      => array( 'title' => 'مرجانی باسلام', 'hex' => '#df3826' ),
									'torob-red'          => array( 'title' => 'قرمز ترب', 'hex' => '#d32f2f' ),
									'digistyle-rose'     => array( 'title' => 'رز دیجی‌استایل', 'hex' => '#e11d48' ),
									'technolife-blue'    => array( 'title' => 'آبی تکنولایف', 'hex' => '#0284c7' ),
									'royal-blue'         => array( 'title' => 'آبی سلطنتی', 'hex' => '#2563eb' ),
									'luxury-purple'      => array( 'title' => 'بنفش لوکس', 'hex' => '#7c3aed' ),
									'amber-gold'         => array( 'title' => 'طلایی کهربایی', 'hex' => '#d97706' ),
									'persian-turquoise'  => array( 'title' => 'فیروزه‌ای ایرانی', 'hex' => '#0d9488' ),
									'midnight-ink'       => array( 'title' => 'مرکب نیمه‌شب', 'hex' => '#6366f1' ),
									'forest'             => array( 'title' => 'جنگل عمیق', 'hex' => '#16a34a' ),
									'sunset'             => array( 'title' => 'غروب گرم', 'hex' => '#f97316' ),
								);
								$active_pal = $opts['store_palette'] ?? 'digikala-red';
								foreach ( $palettes as $p_key => $p_data ) :
									$is_sel = ( $active_pal === $p_key );
								?>
									<label style="display:inline-flex; align-items:center; gap:6px; background:#fff; border:2px solid <?php echo $is_sel ? $p_data['hex'] : '#cbd5e1'; ?>; padding:6px 12px; border-radius:20px; cursor:pointer; transition:all 0.2s;">
										<input type="radio" name="store_palette" value="<?php echo esc_attr( $p_key ); ?>" <?php checked( $active_pal, $p_key ); ?> onchange="document.querySelector('input[name=accent_color]').value='<?php echo esc_js( $p_data['hex'] ); ?>';">
										<span style="width:14px; height:14px; border-radius:50%; background:<?php echo esc_attr( $p_data['hex'] ); ?>; display:inline-block;"></span>
										<span style="font-size:0.8rem; font-weight:700; color:#334155;"><?php echo esc_html( $p_data['title'] ); ?></span>
									</label>
								<?php endforeach; ?>
							</div>
						</div>

						<table class="form-table">
							<tr>
								<th scope="row">جایگزینی سربرگ قالب با سربرگ لوکس:</th>
								<td>
									<label>
										<input type="checkbox" name="replace_site_header" value="1" <?php checked( $opts['replace_site_header'] ); ?>>
										سربرگ قالب فعلی در صفحه فروشگاه با سربرگ فروشگاهی مدرن، مگامنو دسته‌بندی و ناوبری ویژه جایگزین شود.
									</label>
								</td>
							</tr>
							<tr>
								<th scope="row">نوار اعلان بالایی (Top Bar):</th>
								<td>
									<label>
										<input type="checkbox" name="show_top_bar" value="1" <?php checked( $opts['show_top_bar'] ); ?>>
										نمایش نوار باریک اطلاع‌رسانی، تماس و ارسال رایگان در بالاترین نقطه سربرگ
									</label>
								</td>
							</tr>
							<tr>
								<th scope="row">متن نوار اعلان بالایی:</th>
								<td>
									<input type="text" name="top_bar_notice" value="<?php echo esc_attr( $opts['top_bar_notice'] ); ?>" class="large-text">
								</td>
							</tr>
							<tr>
								<th scope="row">عنوان فروشگاه (Brand Title):</th>
								<td>
									<input type="text" name="shop_title" id="shopTitleInput" value="<?php echo esc_attr( $opts['shop_title'] ); ?>" class="large-text" placeholder="نام فروشگاه">
								</td>
							</tr>
							<tr>
								<th scope="row">فونت عنوان فروشگاه (Title Font):</th>
								<td>
									<select name="shop_title_font" id="shopTitleFontSelect" class="regular-text" style="font-weight:700;">
										<option value="vazirmatn" <?php selected( $opts['shop_title_font'] ?? 'vazirmatn', 'vazirmatn' ); ?>>وزیرمتن (Vazirmatn - وب‌فونت رسمی و استاندارد گوگل)</option>
										<option value="iranyekan" <?php selected( $opts['shop_title_font'] ?? 'vazirmatn', 'iranyekan' ); ?>>ایران‌یکان (IRANYekan - استایل دیجی‌کالا و اسنپ)</option>
										<option value="dana" <?php selected( $opts['shop_title_font'] ?? 'vazirmatn', 'dana' ); ?>>دانا (Dana - هندسی، مدرن و پرطرفدار)</option>
										<option value="yekanbakh" <?php selected( $opts['shop_title_font'] ?? 'vazirmatn', 'yekanbakh' ); ?>>یکان‌بخ (Yekan Bakh - لوکس و شکیل مخصوص تیترها)</option>
										<option value="shabnam" <?php selected( $opts['shop_title_font'] ?? 'vazirmatn', 'shabnam' ); ?>>شبنم (Shabnam - گوشه‌های گرد، صمیمی و دلنشین)</option>
										<option value="sahel" <?php selected( $opts['shop_title_font'] ?? 'vazirmatn', 'sahel' ); ?>>ساحل (Sahel - آراسته، خوانا و کلاسیک)</option>
										<option value="iransans" <?php selected( $opts['shop_title_font'] ?? 'vazirmatn', 'iransans' ); ?>>ایران‌سنس (IRANSans - متداول و رسمی)</option>
										<option value="morabba" <?php selected( $opts['shop_title_font'] ?? 'vazirmatn', 'morabba' ); ?>>مربع (Morabba - پرانرژی و فانتزی برای برندینگ)</option>
										<option value="parastoo" <?php selected( $opts['shop_title_font'] ?? 'vazirmatn', 'parastoo' ); ?>>پرستو (Parastoo - شیک و چشم‌نواز)</option>
										<option value="system" <?php selected( $opts['shop_title_font'] ?? 'vazirmatn', 'system' ); ?>>سیستمی (System UI / Tahoma / Segoe UI)</option>
										<option value="custom" <?php selected( $opts['shop_title_font'] ?? 'vazirmatn', 'custom' ); ?>>فونت سفارشی دلخواه (Custom Font Family)</option>
									</select>
									<p class="description">فونت انتخابی به طور یکپارچه روی عنوان اصلی سربرگ، بنر هیرو، منوی کشویی و فوتر فروشگاه اعمال می‌شود.</p>
								</td>
							</tr>
							<tr id="customFontRow" style="<?php echo ( ( $opts['shop_title_font'] ?? '' ) === 'custom' ) ? '' : 'display:none;'; ?>">
								<th scope="row">نام فونت سفارشی:</th>
								<td>
									<input type="text" name="shop_title_custom_font" id="customFontInput" value="<?php echo esc_attr( $opts['shop_title_custom_font'] ?? '' ); ?>" class="regular-text" placeholder="مثال: Shabnam, Sahel, B Yekan">
									<p class="description">نام فونت را به انگلیسی وارد فرمایید. در صورت نصب بودن روی سیستم یا پوسته لود خواهد شد.</p>
								</td>
							</tr>
							<tr>
								<th scope="row">اندازه فونت عنوان فروشگاه:</th>
								<td>
									<select name="shop_title_font_size" id="shopTitleSizeSelect" class="regular-text">
										<option value="small" <?php selected( $opts['shop_title_font_size'] ?? 'normal', 'small' ); ?>>جمع و جور (کوچک - ۱.۱۸rem)</option>
										<option value="normal" <?php selected( $opts['shop_title_font_size'] ?? 'normal', 'normal' ); ?>>استاندارد (۱.۳۸rem - پیش‌فرض توصیه شده)</option>
										<option value="large" <?php selected( $opts['shop_title_font_size'] ?? 'normal', 'large' ); ?>>بزرگ و برجسته (۱.۶۵rem)</option>
										<option value="xlarge" <?php selected( $opts['shop_title_font_size'] ?? 'normal', 'xlarge' ); ?>>خیلی بزرگ و چشمگیر (۱.۹۵rem)</option>
									</select>
								</td>
							</tr>
							<tr>
								<th scope="row">ضخامت و وزن فونت عنوان:</th>
								<td>
									<select name="shop_title_font_weight" id="shopTitleWeightSelect" class="regular-text">
										<option value="500" <?php selected( $opts['shop_title_font_weight'] ?? '900', '500' ); ?>>متوسط (Medium - ۵۰۰)</option>
										<option value="700" <?php selected( $opts['shop_title_font_weight'] ?? '900', '700' ); ?>>ضخیم (Bold - ۷۰۰)</option>
										<option value="800" <?php selected( $opts['shop_title_font_weight'] ?? '900', '800' ); ?>>خیلی ضخیم (Extra Bold - ۸۰۰)</option>
										<option value="900" <?php selected( $opts['shop_title_font_weight'] ?? '900', '900' ); ?>>فوق‌العاده توپر / بلک (Black - ۹۰۰ پیش‌فرض)</option>
									</select>
								</td>
							</tr>
							<tr>
								<th scope="row">پیش‌نمایش زنده عنوان فروشگاه:</th>
								<td>
									<div id="shopTitleLivePreviewCard" style="background:#ffffff; border:1.5px solid #cbd5e1; border-radius:14px; padding:16px 20px; display:inline-flex; align-items:center; gap:14px; box-shadow:0 4px 15px rgba(0,0,0,0.04); min-width:320px; max-width:100%;">
										<div style="width:44px; height:44px; border-radius:12px; background:linear-gradient(135deg, #2563eb 0%, #7c3aed 100%); display:flex; align-items:center; justify-content:center; color:#fff; font-size:22px; flex-shrink:0;">
											🛍️
										</div>
										<div>
											<div id="previewTitleText" style="font-size:1.38rem; font-weight:900; color:#0f172a; line-height:1.2;">
												<?php echo esc_html( $opts['shop_title'] ); ?>
											</div>
											<div id="previewSubtitleText" style="font-size:0.8rem; color:#64748b; margin-top:2px;">
												<?php echo esc_html( $opts['shop_subtitle'] ); ?>
											</div>
										</div>
									</div>
									<p class="description">با تغییر فونت، اندازه یا ویرایش متن، پیش‌نمایش به صورت لحظه‌ای و خودکار به‌روزرسانی می‌شود.</p>
								</td>
							</tr>
							<tr>
								<th scope="row">هدر و منوی چسبان (Sticky Header):</th>
								<td>
									<label style="display:flex; align-items:center; gap:8px; cursor:pointer;">
										<input type="checkbox" name="sticky_header" value="1" <?php checked( ! empty( $opts['sticky_header'] ) ); ?> style="width:18px; height:18px; accent-color:#2563eb;">
										<strong style="color:#0f172a;">📌 ثابت و چسبان ماندن هدر و منو در بالای صفحه هنگام اسکرول (Sticky Header & Menu)</strong>
									</label>
									<p class="description">هنگام اسکرول صفحه به سمت پایین، هدر اصلی شامل جستجوی زنده، دکمه‌های ورود، سبد خرید، منوی دسترسی و نوار دسته‌بندی‌ها به بالای صفحه می‌چسبند تا دسترسی همیشگی برای مشتری فراهم باشد.</p>
								</td>
							</tr>
							<tr>
								<th scope="row">زیرعنوان و شعار فروشگاه:</th>
								<td>
									<input type="text" name="shop_subtitle" id="shopSubtitleInput" value="<?php echo esc_attr( $opts['shop_subtitle'] ); ?>" class="large-text">
								</td>
							</tr>
							<tr>
								<th scope="row">شماره تماس پشتیبانی و ساعات کاری:</th>
								<td>
									<input type="text" name="contact_phone" value="<?php echo esc_attr( $opts['contact_phone'] ); ?>" class="regular-text" placeholder="۰۲۱-۱۲۳۴۵۶۷۸" dir="ltr" style="margin-left:10px;">
									<input type="text" name="support_hours" value="<?php echo esc_attr( $opts['support_hours'] ); ?>" class="regular-text" placeholder="پاسخگویی ۹ الی ۲۲">
								</td>
							</tr>
							<tr>
								<th scope="row">رنگ اصلی تم (Accent Color):</th>
								<td>
									<input type="color" name="accent_color" value="<?php echo esc_attr( $opts['accent_color'] ); ?>" style="width:60px; height:36px; border-radius:8px; cursor:pointer;">
								</td>
							</tr>
							<tr>
								<th scope="row">چیدمان پیش‌فرض ستون‌ها:</th>
								<td>
									<select name="default_column_layout" class="regular-text">
										<option value="1" <?php selected( $opts['default_column_layout'] ?? '1', '1' ); ?>>تک ستونه (پیش‌فرض سفارش شده)</option>
										<option value="2" <?php selected( $opts['default_column_layout'] ?? '1', '2' ); ?>>دو ستونه</option>
									</select>
									<p class="description">مشتری در ویترین می‌تواند از طریق دکمه‌های چیدمان، تعداد ستون‌ها را به دلخواه تغییر دهد.</p>
								</td>
							</tr>
							<tr>
								<th scope="row">تعداد محصولات در هر صفحه (صفحه‌بندی):</th>
								<td>
									<input type="number" name="products_per_page" value="<?php echo esc_attr( $opts['products_per_page'] ?? 20 ); ?>" class="small-text"> کالا
									<p class="description">پیش‌فرض: ۲۰ کالا در هر صفحه همراه با دکمه‌های شماره صفحه.</p>
								</td>
							</tr>
							<tr>
								<th scope="row">سقف ارسال رایگان (تومان):</th>
								<td>
									<input type="number" name="free_shipping_threshold" value="<?php echo esc_attr( $opts['free_shipping_threshold'] ); ?>" class="regular-text"> تومان
									<p class="description">نوار پیشرفت در سبد خرید کشویی انگیزه خرید تا این سقف را به مشتری نشان می‌دهد.</p>
								</td>
							</tr>
							<tr>
								<th scope="row">نشان‌های اعتماد و پیشنهاد ویژه:</th>
								<td>
									<label style="display:block; margin-bottom:8px;">
										<input type="checkbox" name="show_special_badge" value="1" <?php checked( ! empty( $opts['show_special_badge'] ) ); ?>>
										نمایش نشان «پیشنهاد ویژه» روی کارت کالا
									</label>
									<label style="display:block; margin-bottom:8px;">
										<input type="checkbox" name="show_features_banner" value="1" <?php checked( $opts['show_features_banner'] ); ?>>
										نمایش بنر ویژگی‌های فروشگاه (ارسال سریع، تضمین اصالت و ضمانت بازگشت)
									</label>
									<label style="display:block; margin-top:8px;">
										<input type="checkbox" name="show_animated_stats" value="1" <?php checked( ! empty( $opts['show_animated_stats'] ) ); ?> style="accent-color:#2563eb;">
										<strong style="color:#0f172a;">✨ نمایش شماره‌های جذاب انیمیشن‌دار در صفحه فروشگاه (اعتماد خریداران و رضایت مشتریان)</strong>
									</label>
								</td>
							</tr>
							<tr>
								<th scope="row">آخرین زمان به‌روزرسانی محصول:</th>
								<td>
									<label style="display:block; margin-bottom:6px;">
										<input type="hidden" name="show_product_updated_time" value="0">
										<input type="checkbox" name="show_product_updated_time" value="1" <?php checked( ! empty( $opts['show_product_updated_time'] ) ); ?> style="accent-color:#2563eb;">
										<strong style="color:#0f172a;">🕒 نمایش آخرین زمان به‌روزرسانی محصول در کارت کالای ویترین (پیش‌فرض: فعال)</strong>
									</label>
									<p class="description">برای محصولات ووکامرس، تاریخ آخرین ویرایش خود محصول و برای محصولات اسکرپر، زمان آخرین به‌روزرسانی پروفایل (یا خود محصول، اگر ثبت شده باشد) به‌صورت «چند ساعت/روز پیش» روی کارت کالا نشان داده می‌شود؛ تاریخ دقیق در راهنمای کارت (hover) است. محصولی که زمان معتبری نداشته باشد چیزی نشان نمی‌دهد. خاموش‌کردن این تیک، زمان را از خروجی ویترین حذف می‌کند.</p>
								</td>
							</tr>
							<tr>
								<th scope="row">جایگزینی صفحه نخست وب‌سایت (Home Page):</th>
								<td>
									<div style="display:flex;align-items:flex-start;gap:10px;padding:12px 14px;background:#ecfdf5;border:2px solid #10b981;border-radius:12px;font-weight:800;">
										<span style="font-size:1.4rem;line-height:1;">🏠</span>
										<span>صفحهٔ <strong>اصلی دامنه (Home / /)</strong> = ویترین React اختصاصی<br>
										<span style="font-size:0.82rem;font-weight:700;color:#047857;">از v13.3.32 با روشن بودن «ویترین React» صفحهٔ خانه خودکار React است — نه آدرس فرعی.</span></span>
										<input type="hidden" name="takeover_front_page" value="1">
									</div>
								</td>
							</tr>
						</table>
					</div>

						
						<!-- v13.3.32 قالب بومی وردپرس + برگه پشتیبان -->
						<div style="margin:20px 0 24px; background:linear-gradient(135deg,#f8fafc,#eff6ff); border:1px solid #93c5fd; border-radius:14px; padding:20px;">
							<h4 style="margin:0 0 8px; font-size:1.08rem; color:#1e3a8a;">🧱 قالب بومی وردپرس + برگهٔ پشتیبان فروشگاه</h4>
							<p style="margin:0 0 14px; color:#1e40af; font-size:0.85rem; line-height:1.85;">
								<strong>ویترین اصلی</strong> همان فروشگاه React است (دیجی‌کالا/اسنپ‌شاپ/…). این بخش فقط یک
								<strong>برگهٔ پشتیبان</strong> با قالب بومی وردپرس می‌سازد تا در خطای ۴۰۴ یا خرابی ویترین، مشتری جایی برای خرید داشته باشد.
								عنوان «نام‌فروشگاه — پشتیبان» طبیعی است و <em>نباید</em> جای ویترین اصلی را بگیرد.
							</p>
							<p style="margin:0 0 14px; padding:10px 12px; background:#fef3c7; border:1px solid #f59e0b; border-radius:10px; color:#92400e; font-size:0.82rem; font-weight:700; line-height:1.7;">
								⚠️ اگر با رفرش فقط صفحهٔ «… — پشتیبان» می‌بینید: قالب ویترین را روی native نگذارید، تیک «صفحه فروشگاه ووکامرس = پشتیبان» را خاموش کنید، ذخیره کنید. از v13.3.32 افزونه خودش پشتیبان را از فروشگاه اصلی جدا می‌کند.
							</p>
							<label style="display:flex; align-items:center; gap:10px; margin-bottom:10px; font-weight:800; color:#0f172a;">
								<input type="checkbox" name="enable_native_wp_template" value="1" <?php checked( ! isset( $opts['enable_native_wp_template'] ) || ! empty( $opts['enable_native_wp_template'] ) ); ?> style="width:18px;height:18px;accent-color:#2563eb;">
								فعال‌سازی قالب بومی وردپرس (سربرگ و پاصفحهٔ پوسته)
							</label>
							<label style="display:flex; align-items:center; gap:10px; margin-bottom:10px; font-weight:700; color:#334155;">
								<input type="checkbox" name="auto_create_fallback_page" value="1" <?php checked( ! isset( $opts['auto_create_fallback_page'] ) || ! empty( $opts['auto_create_fallback_page'] ) ); ?>>
								ساخت خودکار برگهٔ پشتیبان فروشگاه
							</label>
							<label style="display:flex; align-items:center; gap:10px; margin-bottom:10px; font-weight:700; color:#334155;">
								<input type="checkbox" name="enable_404_shop_redirect" value="1" <?php checked( ! isset( $opts['enable_404_shop_redirect'] ) || ! empty( $opts['enable_404_shop_redirect'] ) ); ?>>
								هدایت خطای چهارصدوچهار به برگهٔ پشتیبان فروشگاه
							</label>
							<div id="amphp-wc-fallback-bind" style="margin:12px 0 14px; padding:12px 14px; background:#fff7ed; border:1px dashed #fb923c; border-radius:10px;">
								<p style="margin:0; font-size:0.86rem; font-weight:800; color:#9a3412; line-height:1.7;">
									🟧 تیک «صفحه فروشگاه ووکامرس = پشتیبان» را <a href="#amphp-wc-shop-fallback-card" style="color:#c2410c;text-decoration:underline;">بالای همین تب ویترین</a> (کارت نارنجی، زیر بنر وضعیت) ببینید و تغییر دهید.
									وضعیت: <strong><?php echo ! empty( $opts['set_wc_shop_to_fallback'] ) ? 'روشن' : 'خاموش'; ?></strong>
								</p>
							</div>
							<?php
							$fb_id  = intval( $opts['native_fallback_page_id'] ?? get_option( 'scraper_native_fallback_page_id', 0 ) );
							$fb_url = $fb_id ? get_permalink( $fb_id ) : '';
							$pages  = get_pages( array( 'sort_column' => 'post_title', 'post_status' => 'publish' ) );
							?>
							<label style="font-weight:800; font-size:0.85rem; display:block; margin-bottom:4px;">برگهٔ پشتیبان فروشگاه</label>
							<select name="native_fallback_page_id" style="width:100%; max-width:480px; margin-bottom:10px;">
								<option value="0">— ساخت یا انتخاب خودکار —</option>
								<?php foreach ( (array) $pages as $pg ) : ?>
									<option value="<?php echo esc_attr( $pg->ID ); ?>" <?php selected( $fb_id, (int) $pg->ID ); ?>>
										<?php echo esc_html( $pg->post_title . ' (#' . $pg->ID . ')' ); ?>
									</option>
								<?php endforeach; ?>
							</select>
							<?php if ( $fb_url ) : ?>
								<p style="margin:0 0 10px; font-size:0.84rem; color:#0f172a;">
									🔗 آدرس فعلی:
									<a href="<?php echo esc_url( $fb_url ); ?>" target="_blank" rel="noopener" style="font-weight:800;"><?php echo esc_html( $fb_url ); ?></a>
									· قالب: <code>فروشگاه بومی وردپرس</code>
								</p>
							<?php else : ?>
								<p style="margin:0 0 10px; font-size:0.84rem; color:#b45309; font-weight:700;">هنوز برگهٔ پشتیبان تنظیم نشده — با دکمهٔ زیر بسازید یا تنظیمات را ذخیره کنید.</p>
							<?php endif; ?>
							<button type="button" class="button button-primary" id="amphpEnsureFallbackBtn">🛠 ساخت یا تعمیر برگهٔ پشتیبان الان</button>
							<span id="amphpEnsureFallbackStatus" style="margin-right:10px;font-weight:700;color:#1e40af;"></span>
							<script>
							(function(){
							  var btn=document.getElementById('amphpEnsureFallbackBtn');
							  var st=document.getElementById('amphpEnsureFallbackStatus');
							  if(!btn) return;
							  btn.addEventListener('click', function(){
							    btn.disabled=true; st.textContent='در حال ایجاد…';
							    var fd=new FormData();
							    fd.append('action','scraper_ensure_fallback_shop');
							    fd.append('nonce','<?php echo esc_js( wp_create_nonce( "scraper_shop_admin_nonce" ) ); ?>');
							    fd.append('assign_wc', (document.getElementById('amphpWcFbHidden')||{}).value==='1' || document.getElementById('chkWcShopFallback')?.checked ? '1' : '');
							    fetch(ajaxurl,{method:'POST',body:fd,credentials:'same-origin'}).then(function(r){return r.json()}).then(function(d){
							      btn.disabled=false;
							      if(d && d.success){
							        st.textContent = (d.data && d.data.message ? d.data.message : 'انجام شد') + (d.data && d.data.url ? ' — ' + d.data.url : '');
							        if(d.data && d.data.id){
							          var sel=document.querySelector('[name="native_fallback_page_id"]');
							          if(sel){ sel.value=String(d.data.id); }
							        }
							      } else {
							        st.textContent = (d && d.data) ? d.data : 'خطا';
							      }
							    }).catch(function(){ btn.disabled=false; st.textContent='خطا در ارتباط با سرور'; });
							  });
							})();
							</script>
						</div>

<!-- Custom Checkout Settings -->
						<div style="margin:20px 0 24px; background:linear-gradient(135deg,#f0fdf4,#ecfeff); border:1px solid #86efac; border-radius:14px; padding:20px;">
							<h4 style="margin:0 0 8px; font-size:1.08rem; color:#14532d;">🛒 صفحه تسویه حساب اختصاصی (React)</h4>
							<p style="margin:0 0 14px; color:#166534; font-size:0.88rem; line-height:1.7;">
								با فعال‌سازی، به‌جای هدایت مستقیم به چک‌اوت ووکامرس، صفحه تسویه زیبا داخل ویترین باز می‌شود و <strong>تمام درگاه‌های فعال ووکامرس/وردپرس</strong> لیست می‌شوند.
							</p>
							<label style="display:flex; align-items:center; gap:10px; margin-bottom:14px; font-weight:800; color:#0f172a;">
								<input type="checkbox" name="enable_custom_checkout" value="1" <?php checked( ! empty( $opts['enable_custom_checkout'] ) ); ?> style="width:18px;height:18px;accent-color:#16a34a;">
								فعال‌سازی صفحه چک‌اوت اختصاصی
							</label>
							<label style="display:flex; align-items:center; gap:10px; margin-bottom:14px; font-weight:700; color:#334155;">
								<input type="checkbox" name="checkout_require_login" value="1" <?php checked( ! empty( $opts['checkout_require_login'] ) ); ?>>
								فقط کاربران واردشده بتوانند سفارش ثبت کنند
							</label>
							<label style="display:flex; align-items:center; gap:10px; margin-bottom:14px; font-weight:700; color:#334155;">
								<input type="checkbox" name="checkout_show_gateways" value="1" <?php checked( ! isset( $opts['checkout_show_gateways'] ) || ! empty( $opts['checkout_show_gateways'] ) ); ?>>
								نمایش همه درگاه‌های پرداخت فعال ووکامرس
							</label>
							<div style="display:grid; grid-template-columns:1fr 1fr; gap:12px; margin-bottom:12px;">
								<div>
									<label style="font-weight:800; font-size:0.85rem; display:block; margin-bottom:4px;">عنوان صفحه تسویه</label>
									<input type="text" name="checkout_title" class="regular-text" style="width:100%;" value="<?php echo esc_attr( $opts['checkout_title'] ?? 'تسویه حساب امن' ); ?>">
								</div>
								<div>
									<label style="font-weight:800; font-size:0.85rem; display:block; margin-bottom:4px;">برچسب COD (در صورت نبود درگاه)</label>
									<input type="text" name="checkout_cod_label" class="regular-text" style="width:100%;" value="<?php echo esc_attr( $opts['checkout_cod_label'] ?? 'پرداخت در محل (COD)' ); ?>">
								</div>
							</div>
							<label style="font-weight:800; font-size:0.85rem; display:block; margin-bottom:4px;">توضیح زیر عنوان</label>
							<textarea name="checkout_note" rows="2" style="width:100%; border-radius:8px; padding:8px;"><?php echo esc_textarea( $opts['checkout_note'] ?? '' ); ?></textarea>
							<label style="font-weight:800; font-size:0.85rem; display:block; margin:12px 0 4px;">پیام موفقیت پس از ثبت سفارش</label>
							<textarea name="checkout_success_msg" rows="2" style="width:100%; border-radius:8px; padding:8px;"><?php echo esc_textarea( $opts['checkout_success_msg'] ?? 'سفارش شما با موفقیت ثبت شد. از خریدتان سپاسگزاریم!' ); ?></textarea>

							<h5 style="margin:16px 0 8px; color:#14532d;">فیلدهای فرم تسویه (نمایش / اجباری)</h5>
							<div style="display:grid; grid-template-columns:repeat(auto-fill,minmax(220px,1fr)); gap:8px;">
								<?php
								$co_fields = array(
									'name'     => 'نام و نام خانوادگی',
									'phone'    => 'موبایل',
									'email'    => 'ایمیل',
									'province' => 'استان',
									'city'     => 'شهر',
									'address'  => 'آدرس کامل',
									'postal'   => 'کد پستی',
									'notes'    => 'توضیحات سفارش',
								);
								foreach ( $co_fields as $fk => $flabel ) :
									$en_key  = 'checkout_field_' . $fk;
									$req_key = 'checkout_field_' . $fk . '_req';
									$en_val  = ! isset( $opts[ $en_key ] ) ? in_array( $fk, array( 'name', 'phone', 'province', 'city', 'address' ), true ) : ! empty( $opts[ $en_key ] );
									$req_val = ! empty( $opts[ $req_key ] );
									?>
									<div style="background:#fff; border:1px solid #bbf7d0; border-radius:10px; padding:10px 12px;">
										<div style="font-weight:800; margin-bottom:6px; color:#0f172a;"><?php echo esc_html( $flabel ); ?></div>
										<label style="display:flex; gap:6px; align-items:center; font-size:0.82rem; margin-bottom:4px;">
											<input type="checkbox" name="<?php echo esc_attr( $en_key ); ?>" value="1" <?php checked( $en_val ); ?>> نمایش
										</label>
										<label style="display:flex; gap:6px; align-items:center; font-size:0.82rem;">
											<input type="checkbox" name="<?php echo esc_attr( $req_key ); ?>" value="1" <?php checked( $req_val ); ?>> اجباری
										</label>
									</div>
								<?php endforeach; ?>
							</div>

							<h5 style="margin:18px 0 8px; color:#14532d;">🚚 ارسال، نقشه نشان و هزینه پستی</h5>
							<p style="margin:0 0 12px; color:#166534; font-size:0.85rem; line-height:1.7;">
								شهرها بعد از انتخاب استان پر می‌شوند. روش‌های ارسال ووکامرس + پست/چاپار/تیپاکس در چک‌اوت نمایش داده می‌شوند.
								با کلید <strong>نشان (Neshan)</strong> از سرویس رسمی <strong>تبدیل مختصات به آدرس (Reverse Geocoding v5)</strong> استفاده می‌شود: با کلیک/درگ روی نقشه، آدرس کامل، استان و شهر از نشان پر می‌شود.
							</p>
							<label style="display:flex; align-items:center; gap:10px; margin-bottom:10px; font-weight:700; color:#334155;">
								<input type="checkbox" name="checkout_show_shipping" value="1" <?php checked( ! isset( $opts['checkout_show_shipping'] ) || ! empty( $opts['checkout_show_shipping'] ) ); ?>>
								نمایش روش‌های ارسال در تسویه حساب
							</label>
							<label style="display:flex; align-items:center; gap:10px; margin-bottom:10px; font-weight:700; color:#334155;">
								<input type="checkbox" name="checkout_show_map" value="1" <?php checked( ! isset( $opts['checkout_show_map'] ) || ! empty( $opts['checkout_show_map'] ) ); ?>>
								نمایش نقشه انتخاب مقصد (نشان)
							</label>
							<div style="display:grid; grid-template-columns:1fr 1fr; gap:12px; margin-bottom:12px;">
								<div>
									<label style="font-weight:800; font-size:0.85rem; display:block; margin-bottom:4px;">کلید API نشان (Neshan)</label>
									<input type="text" name="neshan_api_key" class="regular-text" style="width:100%;" dir="ltr" placeholder="service.xxxxx" value="<?php echo esc_attr( $opts['neshan_api_key'] ?? '' ); ?>">
									<small style="color:#64748b;">از platform.neshan.org/panel — کلید سرویس Reverse Geocoding. روی سرور می‌ماند (هدر Api-Key) و به فرانت نمی‌رود.</small>
								</div>
								<div>
									<label style="font-weight:800; font-size:0.85rem; display:block; margin-bottom:4px;">شهر مبدأ ارسال</label>
									<input type="text" name="shipping_origin_city" class="regular-text" style="width:100%;" value="<?php echo esc_attr( $opts['shipping_origin_city'] ?? 'تهران' ); ?>">
								</div>
							</div>
							<div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:10px; margin-bottom:12px;">
								<label style="font-weight:700; font-size:0.82rem;">مبدأ lat
									<input type="text" name="shipping_origin_lat" dir="ltr" style="width:100%;margin-top:4px;" value="<?php echo esc_attr( $opts['shipping_origin_lat'] ?? '35.6892' ); ?>">
								</label>
								<label style="font-weight:700; font-size:0.82rem;">مبدأ lng
									<input type="text" name="shipping_origin_lng" dir="ltr" style="width:100%;margin-top:4px;" value="<?php echo esc_attr( $opts['shipping_origin_lng'] ?? '51.3890' ); ?>">
								</label>
								<label style="font-weight:700; font-size:0.82rem;">هزینه هر کیلو (تخمین)
									<input type="number" name="shipping_per_kg" style="width:100%;margin-top:4px;" value="<?php echo esc_attr( $opts['shipping_per_kg'] ?? 12000 ); ?>">
								</label>
							</div>
							<div style="display:grid; grid-template-columns:repeat(3,1fr); gap:10px; margin-bottom:8px;">
								<div style="background:#fff;border:1px solid #bbf7d0;border-radius:10px;padding:10px;">
									<label style="display:flex;gap:6px;align-items:center;font-weight:800;margin-bottom:8px;">
										<input type="checkbox" name="post_shipping_enabled" value="1" <?php checked( ! isset( $opts['post_shipping_enabled'] ) || ! empty( $opts['post_shipping_enabled'] ) ); ?>> پست پیشتاز
									</label>
									<label style="font-size:0.78rem;font-weight:700;">پایه (تومان)
										<input type="number" name="shipping_base_post" style="width:100%;margin-top:4px;" value="<?php echo esc_attr( $opts['shipping_base_post'] ?? 45000 ); ?>">
									</label>
									<label style="font-size:0.78rem;font-weight:700;margin-top:6px;display:block;">توکن API (اختیاری)
										<input type="text" name="post_api_token" dir="ltr" style="width:100%;margin-top:4px;" value="<?php echo esc_attr( $opts['post_api_token'] ?? '' ); ?>">
									</label>
								</div>
								<div style="background:#fff;border:1px solid #bbf7d0;border-radius:10px;padding:10px;">
									<label style="display:flex;gap:6px;align-items:center;font-weight:800;margin-bottom:8px;">
										<input type="checkbox" name="chapar_shipping_enabled" value="1" <?php checked( ! isset( $opts['chapar_shipping_enabled'] ) || ! empty( $opts['chapar_shipping_enabled'] ) ); ?>> چاپار
									</label>
									<label style="font-size:0.78rem;font-weight:700;">پایه (تومان)
										<input type="number" name="shipping_base_chapar" style="width:100%;margin-top:4px;" value="<?php echo esc_attr( $opts['shipping_base_chapar'] ?? 65000 ); ?>">
									</label>
									<label style="font-size:0.78rem;font-weight:700;margin-top:6px;display:block;">توکن API (اختیاری)
										<input type="text" name="chapar_api_token" dir="ltr" style="width:100%;margin-top:4px;" value="<?php echo esc_attr( $opts['chapar_api_token'] ?? '' ); ?>">
									</label>
								</div>
								<div style="background:#fff;border:1px solid #bbf7d0;border-radius:10px;padding:10px;">
									<label style="display:flex;gap:6px;align-items:center;font-weight:800;margin-bottom:8px;">
										<input type="checkbox" name="tipax_shipping_enabled" value="1" <?php checked( ! isset( $opts['tipax_shipping_enabled'] ) || ! empty( $opts['tipax_shipping_enabled'] ) ); ?>> تیپاکس
									</label>
									<label style="font-size:0.78rem;font-weight:700;">پایه (تومان)
										<input type="number" name="shipping_base_tipax" style="width:100%;margin-top:4px;" value="<?php echo esc_attr( $opts['shipping_base_tipax'] ?? 75000 ); ?>">
									</label>
									<label style="font-size:0.78rem;font-weight:700;margin-top:6px;display:block;">توکن API (اختیاری)
										<input type="text" name="tipax_api_token" dir="ltr" style="width:100%;margin-top:4px;" value="<?php echo esc_attr( $opts['tipax_api_token'] ?? '' ); ?>">
									</label>
								</div>
							</div>
						</div>

				</div>

				<!-- ================= TAB 2: PRICING & PROFIT ================= -->
				<div id="tab-pricing" class="scraper-tab-panel">
					<div class="admin-card">
						<div class="admin-card-header">
							<h3><span>💰</span> تنظیمات قیمت‌گذاری، درصد سود و گرد کردن قیمت‌ها</h3>
							<span class="field-badge field-badge-green">محاسبه خودکار</span>
						</div>

						<table class="form-table">
							<tr>
								<th scope="row">درصد سود و افزایش قیمت (Markup %):</th>
								<td>
									<input type="number" step="0.5" name="price_markup_percent" value="<?php echo esc_attr( $opts['price_markup_percent'] ); ?>" class="small-text"> ٪
									<p class="description">این درصد به قیمت خام استخراج شده اضافه می‌شود (مثلاً ۲۰٪ سود).</p>
								</td>
							</tr>
							<tr>
								<th scope="row">مبلغ ثابت اضافه شونده:</th>
								<td>
									<input type="number" name="price_fixed_add" value="<?php echo esc_attr( $opts['price_fixed_add'] ); ?>" class="regular-text"> تومان
									<p class="description">مبلغ ثابت اضافه به ازای هر محصول (مثلاً هزینه بسته‌بندی یا کارمزد).</p>
								</td>
							</tr>
							<tr>
								<th scope="row">قیمت پایه پیش‌فرض:</th>
								<td>
									<input type="number" name="default_fallback_price" value="<?php echo esc_attr( $opts['default_fallback_price'] ); ?>" class="regular-text"> تومان
									<p class="description">اگر کالایی در منبع بدون قیمت بود، از این قیمت پایه استفاده می‌شود تا عبارت «تماس بگیرید» ظاهر نشود.</p>
								</td>
							</tr>
							<tr>
								<th scope="row">رفتار هنگام نبود قیمت:</th>
								<td>
									<select name="fallback_price_behavior" class="regular-text">
										<option value="use_fallback" <?php selected( $opts['fallback_price_behavior'], 'use_fallback' ); ?>>استفاده از قیمت پایه پیش‌فرض و نمایش قیمت (توصیه شده)</option>
										<option value="call_for_price" <?php selected( $opts['fallback_price_behavior'], 'call_for_price' ); ?>>نمایش عبارت «تماس بگیرید»</option>
									</select>
								</td>
							</tr>
							<tr>
								<th scope="row">گرد کردن قیمت‌ها:</th>
								<td>
									<select name="price_rounding" class="regular-text">
										<option value="none" <?php selected( $opts['price_rounding'], 'none' ); ?>>بدون گرد کردن</option>
										<option value="1000" <?php selected( $opts['price_rounding'], '1000' ); ?>>گرد کردن به نزدیک‌ترین ۱,۰۰۰ تومان (توصیه شده)</option>
										<option value="10000" <?php selected( $opts['price_rounding'], '10000' ); ?>>گرد کردن به نزدیک‌ترین ۱۰,۰۰۰ تومان</option>
									</select>
								</td>
							</tr>
							<tr>
								<th scope="row">واحد پول فروشگاه:</th>
								<td>
									<input type="text" name="currency_symbol" value="<?php echo esc_attr( $opts['currency_symbol'] ); ?>" class="regular-text">
								</td>
							</tr>
						</table>
					</div>
				</div>

				<!-- ================= TAB 3: CHAT & ADMIN LIVE SUPPORT DESK ================= -->
				<div id="tab-chat" class="scraper-tab-panel">
					
					<!-- 1. ADMIN LIVE CHAT SUPPORT DESK -->
					<div class="admin-card" style="border-top: 4px solid #2563eb; padding: 20px;">
						<div class="admin-card-header" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px; margin-bottom:14px; padding-bottom:12px;">
							<div>
								<h3 style="margin:0; display:flex; align-items:center; gap:8px; font-size:1.15rem; font-weight:800; color:#0f172a;">
									<span>📬</span> میز کار و کنسول پاسخگویی زنده به مشتریان
								</h3>
								<p style="margin:4px 0 0; color:#64748b; font-size:0.85rem;">
									پاسخ شما به صورت زنده در پنجره چت مشتری نمایش داده می‌شود و رشته گفتگو دوطرفه ادامه می‌یابد.
								</p>
							</div>
							<div style="display:flex; align-items:center; gap:10px;">
								<span class="field-badge field-badge-blue" id="deskThreadsCountBadge"><?php echo count( $chat_threads ); ?> گفتگو</span>
								<button type="button" class="button button-secondary button-small" id="btnRefreshAdminDesk" style="font-weight:700;">🔄 به‌روزرسانی زنده</button>
							</div>
						</div>

						<!-- Two-Column Desk Console (Organized & Responsive) -->
						<div class="scraper-support-desk" style="display:flex; border:1px solid #e2e8f0; border-radius:14px; overflow:hidden; background:#ffffff; height:620px; box-shadow:0 8px 24px rgba(15,23,42,0.06);">
							
							<!-- Column 1: Conversations List (Right Column in RTL) -->
							<div class="desk-threads-col" style="width:310px; border-left:1px solid #e2e8f0; display:flex; flex-direction:column; background:#f8fafc; height:100%; flex-shrink:0;">
								<!-- Search & Filter Bar -->
								<div style="padding:10px 12px; border-bottom:1px solid #e2e8f0; background:#ffffff;">
									<input type="text" id="deskSearchInput" placeholder="🔍 جستجو در نام، شماره یا پیام..." style="width:100%; border:1px solid #cbd5e1; border-radius:8px; padding:6px 10px; font-size:0.82rem; box-sizing:border-box;">
									<div style="display:flex; gap:4px; margin-top:8px;">
										<button type="button" class="desk-filter-btn active" data-filter="all" style="flex:1; border:1px solid #cbd5e1; background:#2563eb; color:#fff; border-radius:6px; padding:4px 2px; font-size:0.72rem; font-weight:700; cursor:pointer;">همه</button>
										<button type="button" class="desk-filter-btn" data-filter="pending" style="flex:1; border:1px solid #cbd5e1; background:#ffffff; border-radius:6px; padding:4px 2px; font-size:0.72rem; font-weight:700; cursor:pointer; color:#d97706;">در انتظار</button>
										<button type="button" class="desk-filter-btn" data-filter="replied" style="flex:1; border:1px solid #cbd5e1; background:#ffffff; border-radius:6px; padding:4px 2px; font-size:0.72rem; font-weight:700; cursor:pointer; color:#059669;">پاسخ‌داده</button>
									</div>
								</div>

								<!-- Threads Scroll List -->
								<div class="desk-threads-scroll" id="deskThreadsList" style="flex:1; overflow-y:auto; padding:0;">
									<?php if ( empty( $chat_threads ) ) : ?>
										<div style="text-align:center; padding:35px 15px; color:#94a3b8; font-size:0.85rem;">
											💬 هنوز پیامی از سمت مشتریان ارسال نشده است.
										</div>
									<?php else : ?>
										<?php foreach ( $chat_threads as $t_id => $t ) : 
											$msgs = $t['messages'] ?? array();
											$last_msg = ! empty( $msgs ) ? end( $msgs ) : null;
											$is_unread = ! empty( $t['unread_admin'] ) || ( ( $t['status'] ?? '' ) === 'pending' );
										?>
											<div class="desk-thread-item <?php echo $is_unread ? 'unread' : ''; ?>" 
												data-id="<?php echo esc_attr( $t['id'] ?? $t_id ); ?>" 
												data-session="<?php echo esc_attr( $t['session_id'] ?? '' ); ?>"
												data-name="<?php echo esc_attr( $t['name'] ?? 'مشتری' ); ?>"
												data-phone="<?php echo esc_attr( $t['phone'] ?? '' ); ?>"
												data-email="<?php echo esc_attr( $t['email'] ?? '' ); ?>"
												data-subject="<?php echo esc_attr( $t['subject'] ?? '' ); ?>"
												data-status="<?php echo esc_attr( $t['status'] ?? 'pending' ); ?>"
												style="padding:10px 12px; border-bottom:1px solid #f1f5f9; cursor:pointer; transition:background 0.15s; position:relative;">
												<div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:3px;">
													<strong style="color:#0f172a; font-size:0.88rem;"><?php echo esc_html( $t['name'] ?? 'مشتری مهمان' ); ?></strong>
													<span style="font-size:0.7rem; color:#94a3b8;"><?php echo esc_html( $last_msg['time'] ?? '' ); ?></span>
												</div>
												<?php if ( ! empty( $t['phone'] ) ) : ?>
													<div style="font-size:0.75rem; color:#2563eb; font-weight:700; direction:ltr; text-align:right; margin-bottom:3px;"><?php echo esc_html( $t['phone'] ); ?></div>
												<?php endif; ?>
												<div style="font-size:0.78rem; color:#64748b; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
													<?php echo esc_html( mb_substr( $last_msg['text'] ?? 'بدون متن', 0, 45 ) ); ?>
												</div>
												<div style="display:flex; justify-content:space-between; align-items:center; margin-top:5px;">
													<?php if ( $is_unread ) : ?>
														<span style="font-size:0.68rem; font-weight:800; background:#fef3c7; color:#b45309; padding:2px 6px; border-radius:6px;">⏳ نیاز به پاسخ</span>
													<?php else : ?>
														<span style="font-size:0.68rem; font-weight:800; background:#ecfdf5; color:#047857; padding:2px 6px; border-radius:6px;">✅ پاسخ داده شد</span>
													<?php endif; ?>
													<span style="font-size:0.7rem; color:#94a3b8;"><?php echo count( $msgs ); ?> پیام</span>
												</div>
											</div>
										<?php endforeach; ?>
									<?php endif; ?>
								</div>
							</div>

							<!-- Column 2: Conversation View & Reply (Left Column in RTL) -->
							<div class="desk-view-col" style="flex:1; display:flex; flex-direction:column; background:#ffffff; height:100%; min-width:0;">
								
								<!-- Empty State (Shown before a thread is selected) -->
								<div id="deskEmptyState" style="flex:1; display:flex; flex-direction:column; align-items:center; justify-content:center; padding:30px; color:#94a3b8; text-align:center;">
									<div style="font-size:2.8rem; margin-bottom:10px;">💬</div>
									<h4 style="margin:0 0 6px; font-size:1.05rem; color:#475569; font-weight:800;">گفتگویی انتخاب نشده است</h4>
									<p style="margin:0; font-size:0.85rem; max-width:320px; line-height:1.5;">جهت مشاهده مکالمه و پاسخ به مشتری، یک گفتگو را از ستون کناری انتخاب نمایید.</p>
								</div>

								<!-- Active Conversation Box -->
								<div id="deskActiveBox" style="display:none; flex-direction:column; height:100%; min-width:0;">
									
									<!-- Customer Card Header -->
									<div style="padding:10px 16px; border-bottom:1px solid #e2e8f0; background:#f8fafc; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
										<div>
											<div style="display:flex; align-items:center; gap:8px;">
												<button type="button" id="btnDeskBackToList" class="button button-small" style="display:none;">◀ لیست</button>
												<h4 style="margin:0; font-size:0.98rem; font-weight:800; color:#0f172a;" id="deskHeaderName">نام مشتری</h4>
												<span id="deskHeaderStatus" style="font-size:0.7rem; font-weight:800; padding:2px 6px; border-radius:6px; background:#fef3c7; color:#b45309;">در انتظار پاسخ</span>
											</div>
											<div style="font-size:0.78rem; color:#64748b; margin-top:3px; display:flex; gap:12px; flex-wrap:wrap;">
												<span id="deskHeaderPhone"></span>
												<span id="deskHeaderEmail"></span>
												<span id="deskHeaderSubject"></span>
											</div>
										</div>

										<!-- Action Buttons (Call / WhatsApp / Delete) -->
										<div style="display:flex; gap:6px; align-items:center;">
											<a href="#" id="deskDirectCallBtn" class="button button-secondary button-small" style="font-weight:700; font-size:0.78rem; padding:2px 8px;">📞 تماس</a>
											<a href="#" id="deskDirectWaBtn" target="_blank" class="button button-small" style="background:#25D366; color:#fff; border-color:#25D366; font-weight:700; font-size:0.78rem; padding:2px 8px;">💬 واتساپ</a>
											<button type="button" id="deskDeleteBtn" class="button button-small" style="color:#dc2626; border-color:#fca5a5; font-weight:700; font-size:0.78rem; padding:2px 8px;">🗑️ حذف</button>
										</div>
									</div>

									<!-- Messages Stream Scroll Area -->
									<div class="desk-msg-stream" id="deskMsgStream" style="flex:1; overflow-y:auto; padding:14px 16px; background:#f8fafc; display:flex; flex-direction:column; gap:10px;">
										<!-- Dynamic Bubbles Rendered Here -->
									</div>

									<!-- Quick Canned Replies Row -->
									<div style="padding:6px 12px; background:#ffffff; border-top:1px solid #f1f5f9; display:flex; gap:6px; overflow-x:auto; white-space:nowrap; align-items:center;">
										<span style="font-size:0.72rem; color:#64748b; font-weight:700; flex-shrink:0;">⚡ پاسخ آماده:</span>
										<button type="button" class="desk-canned-chip" data-text="سلام و درود، سفارش شما در حال آماده‌سازی و ارسال است.">📦 آماده‌سازی</button>
										<button type="button" class="desk-canned-chip" data-text="کد پیگیری مرسوله پستی تا ساعاتی دیگر پیامک خواهد شد.">🚚 ارسال کد پیگیری</button>
										<button type="button" class="desk-canned-chip" data-text="کالای مورد نظر شما در انبار موجود و آماده تحویل است.">🛍️ استعلام موجودی</button>
										<button type="button" class="desk-canned-chip" data-text="جهت هماهنگی سریع‌تر لطفاً با تلفن پشتیبانی تماس حاصل فرمایید.">📞 تماس تکمیلی</button>
									</div>

									<!-- Reply Composer Form -->
									<div style="padding:10px 14px; border-top:1px solid #e2e8f0; background:#ffffff;">
										<div style="display:flex; gap:8px;">
											<textarea id="deskReplyInput" rows="2" placeholder="متن پاسخ خود را به این مشتری بنویسید (فوراً در چت مشتری نمایش داده می‌شود)..." style="flex:1; border:1px solid #cbd5e1; border-radius:8px; padding:8px 10px; font-family:inherit; font-size:0.85rem; resize:none;"></textarea>
											<button type="button" id="deskSendReplyBtn" class="button button-primary" style="background:#2563eb; font-weight:800; padding:0 18px; border-radius:8px; align-self:stretch; font-size:0.88rem;">
												ارسال پاسخ 🚀
											</button>
										</div>
										<div id="deskReplyFeedback" style="font-size:0.78rem; margin-top:4px; font-weight:700;"></div>
									</div>

								</div>
							</div>
						</div>
					</div>

					<!-- 2. CARD DROPDOWN THEME SELECTOR WITH LIVE PREVIEW (NO MORE ENDLESS LIST!) -->
					<div class="admin-card" style="margin-top:20px; padding:20px;">
						<div class="admin-card-header" style="margin-bottom:16px; padding-bottom:12px;">
							<h3 style="margin:0; font-size:1.15rem; font-weight:800; color:#0f172a;">
								<span>🎨</span> انتخاب تم گرافیکی پنجره چت (۱۲ تم با دراپ‌داون کارتی و پیش‌نمایش زنده)
							</h3>
							<span class="field-badge field-badge-purple">دراپ‌داون کارتی مدرن</span>
						</div>

						<p style="color:#64748b; font-size:0.88rem; line-height:1.5; margin:0 0 16px;">
							تم مورد نظر خود را از منوی کارتی زیر انتخاب نمایید. پیش‌نمایش زنده در کنار آن بلافاصله ظاهر جدید چت را نشان می‌دهد:
						</p>

						<!-- Hidden Native Select (for form submission) -->
						<select name="chat_theme" id="chat_theme_selector" style="display:none;">
							<option value="royal-blue" <?php selected( $opts['chat_theme'] ?? 'royal-blue', 'royal-blue' ); ?>>royal-blue</option>
							<option value="cyberpunk-dark" <?php selected( $opts['chat_theme'] ?? 'royal-blue', 'cyberpunk-dark' ); ?>>cyberpunk-dark</option>
							<option value="emerald-whatsapp" <?php selected( $opts['chat_theme'] ?? 'royal-blue', 'emerald-whatsapp' ); ?>>emerald-whatsapp</option>
							<option value="magenta-rose" <?php selected( $opts['chat_theme'] ?? 'royal-blue', 'magenta-rose' ); ?>>magenta-rose</option>
							<option value="gold-vip" <?php selected( $opts['chat_theme'] ?? 'royal-blue', 'gold-vip' ); ?>>gold-vip</option>
							<option value="minimal-slate" <?php selected( $opts['chat_theme'] ?? 'royal-blue', 'minimal-slate' ); ?>>minimal-slate</option>
							<option value="aurora-gradient" <?php selected( $opts['chat_theme'] ?? 'royal-blue', 'aurora-gradient' ); ?>>aurora-gradient</option>
							<option value="sunset-coral" <?php selected( $opts['chat_theme'] ?? 'royal-blue', 'sunset-coral' ); ?>>sunset-coral</option>
							<option value="telegram-ocean" <?php selected( $opts['chat_theme'] ?? 'royal-blue', 'telegram-ocean' ); ?>>telegram-ocean</option>
							<option value="warm-caramel" <?php selected( $opts['chat_theme'] ?? 'royal-blue', 'warm-caramel' ); ?>>warm-caramel</option>
							<option value="mint-pastel" <?php selected( $opts['chat_theme'] ?? 'royal-blue', 'mint-pastel' ); ?>>mint-pastel</option>
							<option value="frosted-glass" <?php selected( $opts['chat_theme'] ?? 'royal-blue', 'frosted-glass' ); ?>>frosted-glass</option>
						</select>

						<!-- Two-Column Layout: Card Dropdown on Right, Single Live Preview on Left -->
						<div style="display:flex; gap:20px; flex-wrap:wrap; align-items:flex-start;">
							
							<!-- Right Column: Interactive Card Dropdown Component -->
							<div style="flex:1; min-width:280px; max-width:460px;">
								<label style="display:block; font-weight:800; font-size:0.92rem; color:#0f172a; margin-bottom:8px;">
									کلیک روی کارت برای انتخاب تم:
								</label>
								
								<div class="card-dropdown-wrap" style="position:relative;">
									<!-- Dropdown Trigger Card Button -->
									<div id="themeCardDropdownBtn" style="background:#ffffff; border:2px solid #2563eb; border-radius:12px; padding:12px 16px; display:flex; align-items:center; justify-content:space-between; cursor:pointer; box-shadow:0 4px 12px rgba(37,99,235,0.08); user-select:none; transition:all 0.2s;">
										<div style="display:flex; align-items:center; gap:12px;">
											<div id="themeActiveDots" style="display:flex; gap:4px;">
												<span style="width:14px; height:14px; border-radius:50%; background:#1e3a8a; display:inline-block;"></span>
												<span style="width:14px; height:14px; border-radius:50%; background:#2563eb; display:inline-block;"></span>
												<span style="width:14px; height:14px; border-radius:50%; background:#60a5fa; display:inline-block;"></span>
											</div>
											<div>
												<strong id="themeActiveTitle" style="font-size:0.95rem; color:#0f172a; display:block;">آبی رویال و کریستالی</strong>
												<span id="themeActiveBadge" style="font-size:0.75rem; color:#2563eb; font-weight:700;">پیش‌فرض رسمی</span>
											</div>
										</div>
										<div style="color:#2563eb; font-size:0.9rem; font-weight:800; display:flex; align-items:center; gap:6px;">
											<span>انتخاب تم</span>
											<span id="themeDropdownArrow" style="transition:transform 0.2s;">▾</span>
										</div>
									</div>

									<!-- Dropdown Menu List Popup (12 Clean Cards) -->
									<div id="themeCardDropdownMenu" style="display:none; position:absolute; top:calc(100% + 6px); right:0; left:0; background:#ffffff; border:1px solid #cbd5e1; border-radius:12px; box-shadow:0 12px 30px rgba(0,0,0,0.15); z-index:100; max-height:360px; overflow-y:auto; padding:6px;">
										
										<?php
										$themes_data = array(
											'royal-blue'       => array('name' => '۱. آبی رویال و کریستالی', 'badge' => 'پیش‌فرض رسمی', 'dots' => array('#1e3a8a', '#2563eb', '#60a5fa')),
											'cyberpunk-dark'   => array('name' => '۲. دارک نئونی و بنفش', 'badge' => 'OLED Dark Mode', 'dots' => array('#090514', '#7c3aed', '#a855f7')),
											'emerald-whatsapp' => array('name' => '۳. سبز زمردی و واتساپی', 'badge' => 'پیام‌رسان محبوب', 'dots' => array('#064e3b', '#059669', '#25D366')),
											'magenta-rose'     => array('name' => '۴. صورتی نئونی و سرخابی', 'badge' => 'بیوتی و فشن', 'dots' => array('#831843', '#db2777', '#fb7185')),
											'gold-vip'         => array('name' => '۵. مشکی طلایی VIP', 'badge' => 'طلا و اکسسوری VIP', 'dots' => array('#09090b', '#d97706', '#fbbf24')),
											'minimal-slate'    => array('name' => '۶. مینیمال خنثی و تمیز', 'badge' => 'طراحی اسکاندیناوی', 'dots' => array('#1e293b', '#475569', '#94a3b8')),
											'aurora-gradient'  => array('name' => '۷. گرادینت شفق قطبی', 'badge' => 'ارغوانی و فیروزه‌ای', 'dots' => array('#4338ca', '#6366f1', '#06b6d4')),
											'sunset-coral'     => array('name' => '۸. غروب آفتاب کالیفرنیا', 'badge' => 'مرجانی و صمیمی', 'dots' => array('#9a3412', '#ea580c', '#fb923c')),
											'telegram-ocean'   => array('name' => '۹. چت تلگرامی اقیانوسی', 'badge' => 'آبی تلگرامی', 'dots' => array('#0369a1', '#0284c7', '#38bdf8')),
											'warm-caramel'     => array('name' => '۱۰. شکلاتی و کاراملی', 'badge' => 'گرم و نوستالژیک', 'dots' => array('#451a03', '#92400e', '#f59e0b')),
											'mint-pastel'      => array('name' => '۱۱. نعنایی و فیروزه‌ای', 'badge' => 'آرامش‌بخش و سلامت', 'dots' => array('#115e59', '#0d9488', '#2dd4bf')),
											'frosted-glass'    => array('name' => '۱۲. شیشه‌ای گلس‌مورفیسم', 'badge' => 'کریستالی شفاف ۲۰۲۶', 'dots' => array('#1e293b', '#2563eb', '#cbd5e1')),
										);

										$cur_theme = $opts['chat_theme'] ?? 'royal-blue';

										foreach ( $themes_data as $slug => $th ) :
											$is_sel = ( $cur_theme === $slug );
										?>
											<div class="theme-menu-card-item <?php echo $is_sel ? 'active' : ''; ?>" data-theme="<?php echo esc_attr( $slug ); ?>" style="padding:10px 12px; border-radius:8px; display:flex; justify-content:space-between; align-items:center; cursor:pointer; margin-bottom:4px; transition:background 0.15s; <?php echo $is_sel ? 'background:#eff6ff;' : ''; ?>">
												<div style="display:flex; align-items:center; gap:10px;">
													<div style="display:flex; gap:3px;">
														<?php foreach ( $th['dots'] as $d ) : ?>
															<span style="width:12px; height:12px; border-radius:50%; background:<?php echo esc_attr( $d ); ?>; display:inline-block;"></span>
														<?php endforeach; ?>
													</div>
													<span style="font-weight:700; font-size:0.88rem; color:#0f172a;"><?php echo esc_html( $th['name'] ); ?></span>
												</div>
												<span style="font-size:0.72rem; color:#64748b; font-weight:700; background:#f1f5f9; padding:2px 8px; border-radius:6px;"><?php echo esc_html( $th['badge'] ); ?></span>
											</div>
										<?php endforeach; ?>
									</div>
								</div>
								<div style="margin-top:10px; font-size:0.8rem; color:#64748b;">
									💡 با انتخاب هر تم از منوی بالا، پیش‌نمایش سمت چپ فوراً تغییر می‌کند.
								</div>
							</div>

							<!-- Left Column: Single Live Mockup Preview Card (Clean & Compact) -->
							<div style="flex:1; min-width:280px; max-width:440px;">
								<label style="display:block; font-weight:800; font-size:0.92rem; color:#0f172a; margin-bottom:8px;">
									پیش‌نمایش زنده تم انتخابی:
								</label>
								
								<div id="liveThemePreviewCard" style="border:1px solid #cbd5e1; border-radius:16px; overflow:hidden; box-shadow:0 8px 25px rgba(0,0,0,0.06); background:#ffffff;">
									<!-- Mockup Top Bar -->
									<div id="mockHdr" style="background:linear-gradient(135deg, #1e3a8a, #2563eb); color:#ffffff; padding:10px 14px; display:flex; justify-content:space-between; align-items:center;">
										<div style="display:flex; align-items:center; gap:8px;">
											<span style="font-size:1.2rem;">👩‍💼</span>
											<strong style="font-size:0.88rem;">پشتیبانی آنلاین فروشگاه</strong>
										</div>
										<span style="font-size:0.7rem; opacity:0.9;">🟢 آنلاین</span>
									</div>

									<!-- Mockup Chat Stream -->
									<div id="mockBody" style="padding:14px; background:#f8fafc; display:flex; flex-direction:column; gap:8px; font-size:0.8rem;">
										<!-- Customer Bubble -->
										<div id="mockUserBubble" style="align-self:flex-end; background:linear-gradient(135deg, #2563eb, #1d4ed8); color:#ffffff; border-radius:10px; border-bottom-left-radius:2px; padding:6px 10px; max-width:80%;">
											سلام، ارسال فوری دارید؟
										</div>
										<!-- AI Bubble -->
										<div id="mockAiBubble" style="align-self:flex-start; background:#ffffff; border:1px solid #e2e8f0; color:#0f172a; border-radius:10px; border-bottom-right-radius:2px; padding:6px 10px; max-width:85%;">
											<div style="font-size:0.68rem; font-weight:800; color:#7c3aed; margin-bottom:2px;">🤖 پشتیبان هوشمند</div>
											بله، کلیه سفارشات ثبت‌شده تا ۱۲ همان روز ارسال می‌شوند.
										</div>
										<!-- Admin Bubble -->
										<div id="mockAdminBubble" style="align-self:flex-start; background:#ecfdf5; border:1px solid #a7f3d0; color:#065f46; border-radius:10px; border-bottom-right-radius:2px; padding:6px 10px; max-width:85%;">
											<div style="font-size:0.68rem; font-weight:800; color:#059669; margin-bottom:2px;">👨‍💼 کارشناس پشتیبانی</div>
											همچنین بسته‌بندی ویژه اکسپرس نیز فعال است.
										</div>
									</div>

									<!-- Mockup Palette Strip -->
									<div id="mockPaletteStrip" style="padding:8px 14px; background:#ffffff; border-top:1px solid #f1f5f9; display:flex; justify-content:space-between; align-items:center;">
										<span style="font-size:0.75rem; color:#64748b; font-weight:700;">پالت رنگی تم:</span>
										<div id="mockPaletteDots" style="display:flex; gap:6px;">
											<span style="width:14px; height:14px; border-radius:50%; background:#1e3a8a; display:inline-block;"></span>
											<span style="width:14px; height:14px; border-radius:50%; background:#2563eb; display:inline-block;"></span>
											<span style="width:14px; height:14px; border-radius:50%; background:#60a5fa; display:inline-block;"></span>
										</div>
									</div>
								</div>
							</div>

						</div>
					</div>

					<!-- 3. BUTTON STYLE CARD DROPDOWN WITH LIVE PREVIEW -->
					<div class="admin-card" style="margin-top:20px; padding:20px;">
						<div class="admin-card-header" style="margin-bottom:16px; padding-bottom:12px;">
							<h3 style="margin:0; font-size:1.15rem; font-weight:800; color:#0f172a;">
								<span>🔘</span> طرح دکمه شناور چت در صفحه فروشگاه (۶ طرح با دراپ‌داون کارتی)
							</h3>
							<span class="field-badge field-badge-blue">انتخاب سریع</span>
						</div>

						<p style="color:#64748b; font-size:0.88rem; line-height:1.5; margin:0 0 16px;">
							طرح دکمه گوشه صفحه فروشگاه را انتخاب کنید:
						</p>

						<div style="display:flex; gap:20px; flex-wrap:wrap; align-items:center;">
							<div style="flex:1; min-width:280px; max-width:460px;">
								<select name="chat_button_style" id="chat_button_style_selector" style="width:100%; font-size:0.95rem; font-weight:700; padding:10px 14px; border-radius:10px; border:2px solid #2563eb; color:#0f172a; background:#ffffff;">
									<option value="pill-label" <?php selected( $opts['chat_button_style'] ?? 'pill-label', 'pill-label' ); ?>>۱. کپسولی با متن «پشتیبانی آنلاین» و آیکون (پیش‌فرض)</option>
									<option value="circle-glow" <?php selected( $opts['chat_button_style'] ?? 'pill-label', 'circle-glow' ); ?>>۲. دایره مدرن نئونی با نور رنگی (Glowing Circle)</option>
									<option value="avatar-ring" <?php selected( $opts['chat_button_style'] ?? 'pill-label', 'avatar-ring' ); ?>>۳. آواتار پشتیبان انسانی با حلقه آنلاین (Avatar Ring)</option>
									<option value="frosted-glass" <?php selected( $opts['chat_button_style'] ?? 'pill-label', 'frosted-glass' ); ?>>۴. شیشه‌ای مات فلوتینگ بلورین (Frosted Glass)</option>
									<option value="edge-tab" <?php selected( $opts['chat_button_style'] ?? 'pill-label', 'edge-tab' ); ?>>۵. زبانه چسبان لبه صفحه بدون اشغال فضا (Edge Tab)</option>
									<option value="radar-pulse" <?php selected( $opts['chat_button_style'] ?? 'pill-label', 'radar-pulse' ); ?>>۶. رادار صوتی با امواج دوگانه متحرک (Radar Wave)</option>
								</select>
							</div>
							<div style="font-size:0.85rem; color:#64748b;">
								(دکمه شناور در گوشه پایین صفحه با موقعیت و طرح انتخابی شما نمایش داده خواهد شد)
							</div>
						</div>
					</div>

					<!-- 4. CHAT FORM FIELDS & GENERAL SETTINGS (CLEAN RESPONSIVE TABLE) -->
					<div class="admin-card" style="margin-top:20px; padding:20px;">
						<div class="admin-card-header" style="margin-bottom:16px; padding-bottom:12px;">
							<h3 style="margin:0; font-size:1.15rem; font-weight:800; color:#0f172a;">
								<span>⚙️</span> تنظیمات فیلدهای ورودی فرم چت و عناوین پنجره
							</h3>
							<span class="field-badge field-badge-purple">سفارشی‌سازی فرم</span>
						</div>

						<table class="form-table" style="margin-top:0;">
							<tr>
								<th scope="row" style="width:220px; font-weight:700;">فعال‌سازی چت آنلاین:</th>
								<td>
									<label>
										<input type="checkbox" name="enable_support_chat" value="1" <?php checked( ! empty( $opts['enable_support_chat'] ) ); ?>>
										دکمه چت آنلاین و پنجره گفتگو در فروشگاه فعال باشد.
									</label>
								</td>
							</tr>
							<tr>
								<th scope="row" style="font-weight:700;">موقعیت دکمه چت:</th>
								<td>
									<select name="chat_button_position" class="regular-text" style="border-radius:8px;">
										<option value="left" <?php selected( $opts['chat_button_position'] ?? 'left', 'left' ); ?>>پایین سمت چپ (توصیه شده)</option>
										<option value="right" <?php selected( $opts['chat_button_position'] ?? 'left', 'right' ); ?>>پایین سمت راست</option>
									</select>
								</td>
							</tr>
							<tr>
								<th scope="row" style="font-weight:700;">عنوان پنجره چت:</th>
								<td>
									<input type="text" name="chat_window_title" value="<?php echo esc_attr( $opts['chat_window_title'] ?? 'پشتیبانی آنلاین فروشگاه' ); ?>" class="large-text" style="border-radius:8px;">
								</td>
							</tr>
							<tr>
								<th scope="row" style="font-weight:700;">پیام خوش‌آمدگویی اولیه:</th>
								<td>
									<textarea name="chat_welcome_message" rows="2" class="large-text" style="border-radius:8px;"><?php echo esc_textarea( $opts['chat_welcome_message'] ?? 'سلام! خوش آمدید 👋 هرگونه سوالی درباره کالاها، قیمت‌ها یا ثبت سفارش دارید بنویسید تا همکاران ما سریعاً پاسخ دهند.' ); ?></textarea>
								</td>
							</tr>
						</table>

						<!-- Field Customization Table -->
						<div style="margin-top:16px; border-top:1px solid #f1f5f9; padding-top:16px;">
							<h4 style="margin:0 0 10px; font-size:0.95rem; font-weight:800; color:#1e293b;">
								📋 تنظیم فیلدهای ورودی (امکان فعال/غیرفعال‌سازی و اجباری بودن):
							</h4>

							<table class="wp-list-table widefat fixed striped" style="border-radius:8px; overflow:hidden;">
								<thead>
									<tr>
										<th style="font-weight:800; width:160px;">عنوان فیلد</th>
										<th style="font-weight:800; width:130px;">نمایش در فرم</th>
										<th style="font-weight:800; width:130px;">الزامی بودن</th>
										<th style="font-weight:800;">توضیحات کاربردی</th>
									</tr>
								</thead>
								<tbody>
									<tr>
										<td><strong>👤 نام و نام خانوادگی</strong></td>
										<td>
											<label>
												<input type="checkbox" name="chat_field_name_enable" value="1" <?php checked( ! empty( $opts['chat_field_name_enable'] ) ); ?>>
												فعال
											</label>
										</td>
										<td>
											<label>
												<input type="checkbox" name="chat_field_name_required" value="1" <?php checked( ! empty( $opts['chat_field_name_required'] ) ); ?>>
												الزامی باشد
											</label>
										</td>
										<td style="color:#64748b; font-size:0.82rem;">خطاب قرار دادن مشتری در پاسخ‌ها.</td>
									</tr>
									<tr>
										<td><strong>📱 شماره تماس / موبایل</strong></td>
										<td>
											<label>
												<input type="checkbox" name="chat_field_phone_enable" value="1" <?php checked( ! empty( $opts['chat_field_phone_enable'] ) ); ?>>
												فعال
											</label>
										</td>
										<td>
											<label>
												<input type="checkbox" name="chat_field_phone_required" value="1" <?php checked( ! empty( $opts['chat_field_phone_required'] ) ); ?>>
												الزامی باشد
											</label>
										</td>
										<td style="color:#64748b; font-size:0.82rem;">امکان تماس تلفنی یا واتساپ مستقیم با مشتری (توصیه: الزامی).</td>
									</tr>
									<tr>
										<td><strong>📧 آدرس ایمیل</strong></td>
										<td>
											<label>
												<input type="checkbox" name="chat_field_email_enable" value="1" <?php checked( ! empty( $opts['chat_field_email_enable'] ) ); ?>>
												فعال
											</label>
										</td>
										<td>
											<label>
												<input type="checkbox" name="chat_field_email_required" value="1" <?php checked( ! empty( $opts['chat_field_email_required'] ) ); ?>>
												الزامی باشد
											</label>
										</td>
										<td style="color:#64748b; font-size:0.82rem;">ارسال پاسخ رسمی به ایمیل مشتری.</td>
									</tr>
									<tr>
										<td><strong>📌 موضوع سوال / سفارش</strong></td>
										<td>
											<label>
												<input type="checkbox" name="chat_field_subject_enable" value="1" <?php checked( ! empty( $opts['chat_field_subject_enable'] ) ); ?>>
												فعال
											</label>
										</td>
										<td>
											<label>
												<input type="checkbox" name="chat_field_subject_required" value="1" <?php checked( ! empty( $opts['chat_field_subject_required'] ) ); ?>>
												الزامی باشد
											</label>
										</td>
										<td style="color:#64748b; font-size:0.82rem;">دسته‌بندی موضوع پیام (استعلام، پیگیری و ...).</td>
									</tr>
									<tr>
										<td><strong>📝 متن پیام یا سوال</strong></td>
										<td><span style="color:#059669; font-weight:700;">همیشه فعال</span></td>
										<td><span style="color:#dc2626; font-weight:700;">همیشه الزامی</span></td>
										<td style="color:#64748b; font-size:0.82rem;">متن پیام اصلی مشتری.</td>
									</tr>
								</tbody>
							</table>
						</div>
					</div>

				</div>

				<!-- ================= TAB 4: AI & COORDINATION ================= -->
				<div id="tab-ai" class="scraper-tab-panel">

					<!-- 1. کارت مدل مستر اسکرپر۴ -->
					<div class="admin-card" style="border: 2px solid #fbbf24; background: linear-gradient(180deg, #fffbeb 0%, #ffffff 100%);">
						<div class="admin-card-header" style="border-bottom: 1px solid #fde68a;">
							<h3><span>⭐</span> مدل مستر هوش مصنوعی اسکرپر (Master AI Model)</h3>
							<span class="field-badge" style="background:#10b981; color:#fff;">🟢 متصل به سیستم هوش مصنوعی اسکرپر (scraper4)</span>
						</div>

						<div style="padding:15px 0 5px;">
							<div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px; margin-bottom:14px;">
								<div>
									<div style="font-size:1.25rem; font-weight:900; color:#1e293b; display:flex; align-items:center; gap:8px;">
										<span>🤖</span>
										<span id="masterModelTitle"><?php echo esc_html( $master_ai['model_name'] ); ?></span>
										<span style="font-size:0.8rem; background:#fef3c7; color:#b45309; border:1px solid #fde68a; padding:2px 8px; border-radius:8px; font-weight:800;">⭐ مدل مستر فعال</span>
									</div>
									<div style="color:#64748b; font-size:0.88rem; margin-top:4px;">
										ارائه‌دهنده: <strong id="masterModelProvider" style="color:#2563eb;"><?php echo esc_html( $master_ai['provider_name'] ); ?></strong> | 
										کلید مرجع: <code id="masterModelKey" dir="ltr" style="background:#f1f5f9; padding:2px 6px; border-radius:4px;"><?php echo esc_html( $master_ai['key'] ); ?></code>
									</div>
								</div>
								<div style="text-align:left;">
									<div style="font-size:0.85rem; font-weight:800; color:#059669;">
										درصد موفقیت در آزمون‌ها: <span id="masterModelScore"><?php echo esc_html( round( ( $master_ai['score'] ?? 0.889 ) * 100, 1 ) ); ?>٪</span>
									</div>
									<div style="font-size:0.8rem; color:#64748b;">
										(<span id="masterModelWins"><?php echo esc_html( $master_ai['wins'] ?? 8 ); ?></span> برد از <span id="masterModelVotes"><?php echo esc_html( $master_ai['votes'] ?? 9 ); ?></span> آزمون مقایسه‌ای)
									</div>
								</div>
							</div>

							<div style="background:#ffffff; border:1px solid #fed7aa; border-radius:10px; padding:12px 16px; font-size:0.88rem; color:#475569; line-height:1.7;">
								<strong>💡 نحوه عملکرد مدل مستر:</strong>
								تمامی پاسخ‌های چت آنلاین مشتریان و دسته‌بندی‌های هوشمند با استفاده از این مدل و کاتالوگ زنده محصولات تولید می‌شود. سیستم به طور خودکار بهترین مدل را از نظر آماری از بین کاندیدهای اسکرپر برمی‌گزیند یا می‌توانید مدل دلخواه خود را در جدول زیر «سنجاق (Pin)» کنید.
							</div>
						</div>
					</div>

					<!-- 2. جدول مدل‌های کاندید هوش مصنوعی اسکرپر۴ -->
					<div class="admin-card">
						<div class="admin-card-header">
							<h3><span>🏆</span> فهرست مدل‌های کاندید هوش مصنوعی (Candidates List)</h3>
							<span class="field-badge field-badge-purple">رقابت و رتبه‌بندی مدل‌ها</span>
						</div>

						<p style="color:#64748b; font-size:0.9rem; line-height:1.6; margin-top:0;">
							مدل‌های زیر در سیستم هوش مصنوعی <code>scraper4.php</code> تنظیم شده‌اند. در بخش آزمون می‌توانید پاسخ این مدل‌ها را در کنار هم مقایسه کرده و با ثبت رأی، مدل مستر را تغییر دهید یا مستقیماً مدلی را به عنوان مستر سنجاق فرمایید:
						</p>

						<div style="overflow-x:auto;">
							<table class="wp-list-table widefat fixed striped" style="border-radius:10px; overflow:hidden; border:1px solid #e2e8f0;">
								<thead>
									<tr style="background:#f8fafc;">
										<th style="width:70px; text-align:center; font-weight:800;">وضعیت</th>
										<th style="width:130px; font-weight:800;">ارائه‌دهنده</th>
										<th style="font-weight:800;">مدل هوش مصنوعی</th>
										<th style="width:140px; text-align:center; font-weight:800;">امتیاز موفقیت</th>
										<th style="width:120px; text-align:center; font-weight:800;">تعداد آزمون</th>
										<th style="width:140px; text-align:center; font-weight:800;">عملیات</th>
									</tr>
								</thead>
								<tbody id="aiCandidatesTableBody">
									<?php if ( ! empty( $cands_info['candidates'] ) ) : ?>
										<?php foreach ( $cands_info['candidates'] as $cand ) : ?>
											<tr id="cand-row-<?php echo esc_attr( md5( $cand['key'] ) ); ?>">
												<td style="text-align:center;">
													<?php if ( ! empty( $cand['is_master'] ) ) : ?>
														<span style="font-size:1.1rem;" title="مدل مستر فعلی">⭐</span>
													<?php else : ?>
														<span style="color:#94a3b8; font-size:0.9rem;">—</span>
													<?php endif; ?>
												</td>
												<td>
													<strong style="color:#2563eb;"><?php echo esc_html( $cand['providerName'] ); ?></strong>
												</td>
												<td>
													<div style="font-weight:700; color:#1e293b;"><?php echo esc_html( $cand['modelName'] ); ?></div>
													<code dir="ltr" style="font-size:0.75rem; color:#64748b;"><?php echo esc_html( $cand['model'] ); ?></code>
												</td>
												<td style="text-align:center;">
													<span style="font-weight:800; color:<?php echo $cand['score'] > 0.7 ? '#059669' : ( $cand['score'] > 0.4 ? '#d97706' : '#64748b' ); ?>;">
														<?php echo esc_html( round( $cand['score'] * 100, 1 ) ); ?>٪
													</span>
													<div style="font-size:0.75rem; color:#64748b;">(<?php echo esc_html( $cand['wins'] ); ?> برد)</div>
												</td>
												<td style="text-align:center; color:#475569; font-weight:700;">
													<?php echo esc_html( $cand['votes'] ); ?>
												</td>
												<td style="text-align:center;">
													<?php if ( ! empty( $cand['is_master'] ) ) : ?>
														<span style="font-size:0.8rem; background:#fef3c7; color:#b45309; padding:4px 10px; border-radius:6px; font-weight:800;">
															✓ مستر فعال
														</span>
													<?php else : ?>
														<button type="button" class="button button-small btn-pin-candidate" data-key="<?php echo esc_attr( $cand['key'] ); ?>" style="font-size:0.8rem; border-radius:6px;">
															📌 سنجاق مستر
														</button>
													<?php endif; ?>
												</td>
											</tr>
										<?php endforeach; ?>
									<?php else : ?>
										<tr>
											<td colspan="6" style="text-align:center; color:#64748b; padding:20px;">هیچ مدل کاندیدی تعریف نشده است. می‌توانید فایل کانفیگ را بارگذاری کنید.</td>
										</tr>
									<?php endif; ?>
								</tbody>
							</table>
						</div>
					</div>

					<!-- 3. جعبه بارگذاری و مدیریت فایل‌های کانفیگ اسکرپر (Upload & Import Config Files) -->
					<div class="admin-card" style="background:#f8fafc; border:1.5px solid #cbd5e1;">
						<div class="admin-card-header">
							<h3><span>📂</span> بارگذاری و درون‌ریزی فایل‌های کانفیگ هوش مصنوعی (Config Upload)</h3>
							<span class="field-badge field-badge-blue">همگام‌سازی آسان اسکرپر</span>
						</div>

						<p style="color:#64748b; font-size:0.9rem; line-height:1.6; margin-top:0;">
							اگر تنظیمات، ارائه‌دهندگان یا کلیدهای API هوش مصنوعی را در فایل‌های <code>connections.json</code>، <code>ai_providers.json</code> یا <code>ai_votes.json</code> اسکرپر۴ دارید یا می‌خواهید فایل کانفیگ را از کامپیوتر بارگذاری نمایید، کافیست فایل JSON را اینجا آپلود یا رها کنید:
						</p>

						<div style="background:#ffffff; border:2px dashed #cbd5e1; border-radius:12px; padding:24px; text-align:center; margin-bottom:15px;" id="aiConfigDropZone">
							<div style="font-size:2rem; margin-bottom:8px;">📁</div>
							<div style="font-weight:700; color:#1e293b; margin-bottom:6px; font-size:0.95rem;">فایل کانفیگ (JSON) را بکشید و اینجا رها کنید یا دکمه زیر را بزنید:</div>
							<div style="color:#94a3b8; font-size:0.82rem; margin-bottom:14px;">پشتیبانی از connections.json، ai_providers.json، ai_votes.json یا پکیج جامع تنظیمات اسکرپر</div>
							
							<input type="file" id="aiConfigFileInput" accept=".json" style="display:none;">
							<div style="display:flex; justify-content:center; gap:10px; flex-wrap:wrap;">
								<button type="button" id="btnSelectAiConfigFile" class="button button-secondary" style="font-weight:700; padding:6px 16px; border-radius:8px;">
									📂 انتخاب فایل کانفیگ از سیستم
								</button>
								<button type="button" id="btnUploadAiConfigFile" class="button button-primary" style="background:#059669; border-color:#047857; font-weight:800; padding:6px 20px; border-radius:8px;" disabled>
									📥 بارگذاری و اعمال فوری در اسکرپر
								</button>
								<button type="button" id="btnExportAiConfigFile" class="button button-secondary" style="font-weight:700; padding:6px 16px; border-radius:8px;">
									📤 دانلود نسخه پشتیبان تنظیمات (Export)
								</button>
							</div>
							<div id="aiConfigSelectedFileName" style="margin-top:10px; font-size:0.85rem; color:#2563eb; font-weight:700; display:none;"></div>
						</div>

						<div id="aiConfigUploadStatus" style="display:none; border-radius:8px; padding:12px 16px; font-size:0.9rem; margin-top:10px;"></div>
					</div>

					<!-- 4. کنسول تست زنده هوش مصنوعی و آزمون مقایسه‌ای کاندیدها -->
					<div class="admin-card">
						<div class="admin-card-header">
							<h3><span>🧪</span> کنسول تست زنده هوش مصنوعی و آزمون مقایسه‌ای کاندیدها</h3>
							<span class="field-badge field-badge-purple">تست واقعی و ثبت رای</span>
						</div>

						<p style="color:#64748b; font-size:0.9rem; line-height:1.6; margin-top:0;">
							می‌توانید پیام دلخواه خود یا یکی از سوالات پرتکرار زیر را انتخاب کنید و عملکرد مدل مستر یا همه کاندیدها را کنار هم ارزیابی نمایید:
						</p>

						<!-- پرسش‌های آماده سریع -->
						<div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:12px;">
							<button type="button" class="button button-small btn-quick-preset" data-msg="سلام، ساعت هوشمند T800 ضد آبه؟ چه قابلیت‌هایی داره؟" style="border-radius:20px; font-size:0.82rem;">
								🔹 ساعت T800 ضد آب است؟
							</button>
							<button type="button" class="button button-small btn-quick-preset" data-msg="سلام وقت بخیر، قیمت ساعت الترا چنده و تخفیف داره؟" style="border-radius:20px; font-size:0.82rem;">
								🔹 قیمت ساعت الترا با تخفیف
							</button>
							<button type="button" class="button button-small btn-quick-preset" data-msg="سفارشات چند روزه ارسال میشه و هزینه ارسال چقدره؟" style="border-radius:20px; font-size:0.82rem;">
								🔹 شرایط و هزینه ارسال
							</button>
							<button type="button" class="button button-small btn-quick-preset" data-msg="آیا محصولات شما ضمانت تعویض یا گارانتی دارند؟" style="border-radius:20px; font-size:0.82rem;">
								🔹 گارانتی و ضمانت اصالت
							</button>
						</div>

						<div style="display:flex; gap:10px; flex-wrap:wrap; margin-bottom:12px;">
							<input type="text" id="testAiChatMessage" placeholder="سوال خود را بنویسید (مثال: سلام، ساعت هوشمند با قابلیت مکالمه موجود دارید؟)" style="flex:1; min-width:280px; padding:10px 14px; border:1.5px solid #cbd5e1; border-radius:10px; font-size:0.9rem; outline:none;">
							<button type="button" id="btnRunTestAiChat" class="button button-primary" style="padding:8px 20px; font-weight:800; background:#2563eb; border-color:#1d4ed8; border-radius:10px; font-size:0.9rem;">
								🚀 پرسش از مدل مستر (Master AI)
							</button>
							<button type="button" id="btnCompareAiCandidates" class="button button-secondary" style="padding:8px 20px; font-weight:800; background:#7c3aed; color:#fff; border-color:#6d28d9; border-radius:10px; font-size:0.9rem;">
								⚖️ آزمون مقایسه‌ای همه کاندیدها
							</button>
						</div>

						<!-- نتیجه تست مدل مستر -->
						<div id="testAiChatResultBox" style="display:none; background:#ffffff; border:1.5px solid #e2e8f0; border-radius:12px; padding:16px; margin-top:10px;">
							<div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px; border-bottom:1px solid #f1f5f9; padding-bottom:6px;">
								<div style="font-weight:800; font-size:0.9rem; color:#059669; display:flex; align-items:center; gap:6px;">
									<span>⭐</span> پاسخ زنده مدل مستر اسکرپر:
								</div>
								<div style="display:flex; gap:8px; align-items:center;">
									<span id="testAiModelUsedBadge" style="font-size:0.75rem; background:#eff6ff; color:#1d4ed8; padding:2px 8px; border-radius:6px; font-family:monospace;"></span>
									<span id="testAiTimeBadge" style="font-size:0.75rem; background:#f1f5f9; color:#475569; padding:2px 6px; border-radius:6px;"></span>
								</div>
							</div>
							<div id="testAiResponseText" style="font-size:0.95rem; color:#1e293b; line-height:1.8; white-space:pre-wrap;"></div>
						</div>

						<!-- نتیجه آزمون مقایسه‌ای کاندیدها -->
						<div id="testAiCandidatesCompareBox" style="display:none; margin-top:14px;">
							<div style="font-weight:800; font-size:0.95rem; color:#7c3aed; margin-bottom:10px; display:flex; align-items:center; gap:6px;">
								<span>⚖️</span> پاسخ همزمان همه کاندیدها (بهترین را برگزینید تا به عنوان رأی ثبت شود):
							</div>
							<div id="compareCandidatesCardsGrid" style="display:grid; grid-template-columns:repeat(auto-fit, minmax(min(100%, 220px), 1fr)); gap:14px;"></div>
						</div>
					</div>

					<!-- 5. شیوه هماهنگی هوش مصنوعی، ادمین و دستورالعمل رفتاری -->
					<div class="admin-card">
						<div class="admin-card-header">
							<h3><span>⚙️</span> تنظیمات هماهنگی هوش مصنوعی و پرامپت فروشگاه</h3>
							<span class="field-badge field-badge-purple">تنظیمات سیستمی</span>
						</div>

						<table class="form-table">
							<tr>
								<th scope="row">شیوه هماهنگی و تعامل (Coordination Mode):</th>
								<td>
									<fieldset>
										<label style="display:block; margin-bottom:12px; background:#f8fafc; padding:12px 16px; border-radius:10px; border:1px solid #e2e8f0;">
											<input type="radio" name="ai_coordination_mode" value="ai_first" <?php checked( ( $opts['ai_coordination_mode'] ?? 'ai_first' ) === 'ai_first' ); ?>>
											<strong style="color:#0f172a; font-size:0.95rem;">🤖 هوش مصنوعی پاسخگوی اول + ارجاع فوری به ادمین (توصیه شده):</strong>
											<div style="color:#64748b; font-size:0.85rem; margin-top:4px; margin-right:24px;">
												هوش مصنوعی فوراً به سوال مشتری در چت آنلاین پاسخ می‌دهد. همزمان پیام مشتری همراه با پاسخ داده‌شده برای ادمین در پیام‌رسان‌ها (بله/تلگرام/روبیکا) ارسال می‌شود تا ادمین در جریان مکالمه قرار گرفته و در صورت نیاز با شماره تماس مشتری ارتباط بگیرد.
											</div>
										</label>

										<label style="display:block; margin-bottom:12px; background:#f8fafc; padding:12px 16px; border-radius:10px; border:1px solid #e2e8f0;">
											<input type="radio" name="ai_coordination_mode" value="ai_copilot" <?php checked( ( $opts['ai_coordination_mode'] ?? 'ai_first' ) === 'ai_copilot' ); ?>>
											<strong style="color:#0f172a; font-size:0.95rem;">🤝 دستیار کمکی ادمین (AI Co-Pilot):</strong>
											<div style="color:#64748b; font-size:0.85rem; margin-top:4px; margin-right:24px;">
												هوش مصنوعی پاسخ پیشنهادی را برای ادمین در پیام‌رسان آماده می‌کند تا ادمین انسانی پس از بررسی پاسخ نهایی را به مشتری ارائه دهد.
											</div>
										</label>

										<label style="display:block; margin-bottom:12px; background:#f8fafc; padding:12px 16px; border-radius:10px; border:1px solid #e2e8f0;">
											<input type="radio" name="ai_coordination_mode" value="human_only" <?php checked( ( $opts['ai_coordination_mode'] ?? 'ai_first' ) === 'human_only' ); ?>>
											<strong style="color:#0f172a; font-size:0.95rem;">🧑‍💼 فقط ادمین انسانی (Human Only):</strong>
											<div style="color:#64748b; font-size:0.85rem; margin-top:4px; margin-right:24px;">
												هوش مصنوعی غیرفعال بوده و کلیه پیام‌های چت مستقیماً برای ادمین‌ها ارسال شده و پاسخ توسط انسان داده می‌شود.
											</div>
										</label>

										<label style="display:block; background:#f8fafc; padding:12px 16px; border-radius:10px; border:1px solid #e2e8f0;">
											<input type="radio" name="ai_coordination_mode" value="ai_only" <?php checked( ( $opts['ai_coordination_mode'] ?? 'ai_first' ) === 'ai_only' ); ?>>
											<strong style="color:#0f172a; font-size:0.95rem;">⚡ پاسخگویی تمام‌اتوماتیک ۲۴ ساعته (Full Auto AI):</strong>
											<div style="color:#64748b; font-size:0.85rem; margin-top:4px; margin-right:24px;">
												پاسخگویی سریع به سوالات مشتریان به طور کامل توسط هوش مصنوعی انجام می‌شود.
											</div>
										</label>
									</fieldset>
								</td>
							</tr>
							<tr>
								<th scope="row">نام نمایشی دستیار در چت:</th>
								<td>
									<input type="text" name="ai_support_name" value="<?php echo esc_attr( $opts['ai_support_name'] ?? 'پشتیبان هوشمند فروشگاه' ); ?>" class="regular-text">
								</td>
							</tr>
							<tr>
								<th scope="row">دستورالعمل و پرامپت رفتاری هوش مصنوعی:</th>
								<td>
									<textarea name="ai_system_prompt" rows="4" class="large-text"><?php echo esc_textarea( $opts['ai_system_prompt'] ?? '' ); ?></textarea>
									<p class="description">تعیین لحن، قوانین و اطلاعات فروشگاه که هوش مصنوعی در پاسخگویی به مشتریان رعایت می‌کند.</p>
								</td>
							</tr>
							<tr>
								<th scope="row">کلید API سفارشی (اختیاری):</th>
								<td>
									<input type="password" name="ai_api_key" value="<?php echo esc_attr( $opts['ai_api_key'] ?? '' ); ?>" class="regular-text" dir="ltr" placeholder="sk-... (اختیاری، پیش‌فرض از ai_providers.json اسکرپر خوانده می‌شود)">
									<p class="description">در صورت خالی بودن، کلید به صورت خودکار از تنظیمات فایل اسکرپر خوانده می‌شود.</p>
								</td>
							</tr>
						</table>

						<div style="margin-top:18px;background:linear-gradient(135deg,#eff6ff,#f5f3ff);border:1px solid #93c5fd;border-radius:14px;padding:16px;">
							<h4 style="margin:0 0 8px;color:#1e3a8a;">🖼️ تکمیل خودکار تصویر محصولات (جستجوی وب + AI)</h4>
							<p style="margin:0 0 12px;color:#1e40af;font-size:0.85rem;line-height:1.7;">
								برای کالاهایی که <strong>عکس ندارند</strong> یا فقط <strong>placeholder / کارت پیش‌فرض اسنپ‌شاپ</strong> دارند،
								سیستم در <strong>Google Images</strong> (و Bing/Openverse) جستجو می‌کند، با AI مناسب‌ترین عکس را برمی‌گزیند و در متای ووکامرس
								(<code>_amphp_ai_image_url</code>) ذخیره می‌کند — در صورت امکان فایل را هم sideload می‌کند.
							</p>
							<label style="display:flex;gap:8px;align-items:center;font-weight:800;margin-bottom:10px;">
								<input type="checkbox" name="enable_ai_product_images" value="1" <?php checked( ! isset( $opts['enable_ai_product_images'] ) || ! empty( $opts['enable_ai_product_images'] ) ); ?>>
								فعال‌سازی غنی‌سازی خودکار تصویر
							</label>
							<label style="display:flex;gap:8px;align-items:center;font-weight:700;margin-bottom:10px;color:#334155;">
								<input type="checkbox" name="ai_image_sideload" value="1" <?php checked( ! isset( $opts['ai_image_sideload'] ) || ! empty( $opts['ai_image_sideload'] ) ); ?>>
								دانلود و پیوست تصویر به رسانه وردپرس (Featured Image)
							</label>
							<label style="font-weight:700;font-size:0.85rem;display:block;margin-bottom:8px;">تعداد در هر اجرا (کرون / دکمه)
								<input type="number" name="ai_image_batch_size" min="1" max="30" value="<?php echo esc_attr( $opts['ai_image_batch_size'] ?? 8 ); ?>" style="width:80px;margin-right:8px;">
							</label>
							<label style="display:flex;gap:8px;align-items:center;font-weight:800;margin:12px 0 8px;color:#1e3a8a;">
								<input type="checkbox" name="enable_google_image_search" value="1" <?php checked( ! isset( $opts['enable_google_image_search'] ) || ! empty( $opts['enable_google_image_search'] ) ); ?>>
								جستجو در Google Images (اولویت اول)
							</label>
							<p style="margin:0 0 10px;font-size:0.8rem;color:#334155;line-height:1.6;">
								بدون کلید هم از صفحهٔ Google Images استفاده می‌شود. برای نتیجه پایدارتر،
								<a href="https://developers.google.com/custom-search/v1/overview" target="_blank" rel="noopener">Google Programmable Search (CSE)</a>
								با <code>searchType=image</code> بسازید و کلید را وارد کنید.
							</p>
							<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:10px;">
								<label style="font-weight:700;font-size:0.82rem;display:block;">Google CSE API Key
									<input type="password" name="google_cse_api_key" dir="ltr" style="width:100%;margin-top:4px;" value="<?php echo esc_attr( $opts['google_cse_api_key'] ?? '' ); ?>" placeholder="AIza…">
								</label>
								<label style="font-weight:700;font-size:0.82rem;display:block;">Search Engine ID (cx)
									<input type="text" name="google_cse_cx" dir="ltr" style="width:100%;margin-top:4px;" value="<?php echo esc_attr( $opts['google_cse_cx'] ?? '' ); ?>" placeholder="a1b2c3d4e">
								</label>
							</div>
							<?php
							$img_last = get_option( 'amphp_ai_image_last_run', array() );
							if ( is_array( $img_last ) && ! empty( $img_last['at'] ) ) :
								?>
								<p style="font-size:0.8rem;color:#64748b;margin:8px 0;">آخرین اجرا: <?php echo esc_html( date_i18n( 'Y/m/d H:i', intval( $img_last['at'] ) ) ); ?> — <?php echo esc_html( (string) ( $img_last['message'] ?? '' ) ); ?></p>
							<?php endif; ?>
							<button type="button" class="button button-primary" id="amphpAiImgEnrichBtn" style="margin-top:6px;">🔍 اجرای الان غنی‌سازی تصویر</button>
							<span id="amphpAiImgEnrichStatus" style="margin-right:10px;font-weight:700;color:#1e40af;"></span>
							<script>
							(function(){
							  var btn=document.getElementById('amphpAiImgEnrichBtn');
							  var st=document.getElementById('amphpAiImgEnrichStatus');
							  if(!btn) return;
							  btn.addEventListener('click', function(){
							    btn.disabled=true; st.textContent='در حال جستجو و ذخیره…';
							    var fd=new FormData();
							    fd.append('action','scraper_ai_enrich_images');
							    fd.append('nonce', '<?php echo esc_js( wp_create_nonce( "scraper_shop_admin_nonce" ) ); ?>');
							    fd.append('limit', document.querySelector('[name="ai_image_batch_size"]')?.value||'8');
							    fetch(ajaxurl,{method:'POST',body:fd,credentials:'same-origin'}).then(function(r){return r.json()}).then(function(d){
							      btn.disabled=false;
							      st.textContent = (d && d.success) ? (d.data && d.data.message ? d.data.message : 'انجام شد') : (d && d.data ? d.data : 'خطا');
							    }).catch(function(){ btn.disabled=false; st.textContent='خطا در ارتباط با سرور'; });
							  });
							})();
							</script>
						</div>
					</div>

				</div>

				<!-- ================= TAB 5: MESSENGERS & NOTIFICATIONS ================= -->
				<div id="tab-messengers" class="scraper-tab-panel">
					<div class="admin-card">
						<div class="admin-card-header">
							<h3><span>📡</span> وضعیت اتصال به پیام‌رسان‌ها (بله / تلگرام / روبیکا)</h3>
							<span class="field-badge field-badge-blue">اتصال به اعلان‌های اسکرپر</span>
						</div>

						<p style="color:#64748b; font-size:0.92rem; line-height:1.6; margin-top:0;">
							تنظیمات زیر پیام‌های مشتریان را به پیام‌رسان‌های فایل اسکرپر ارسال می‌کند. اگر در بخش اعلان‌های اسکرپر (<code>connections.json</code>) توکن‌ها را وارد کرده باشید، سیستم به طور خودکار آن‌ها را شناسایی می‌نماید:
						</p>

						<!-- Status overview cards -->
						<div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(220px, 1fr)); gap:12px; margin-bottom:20px;">
							<!-- Bale -->
							<div style="background:#f8fafc; border:1px solid <?php echo isset( $active_msgrs['bale'] ) ? '#bbf7d0' : '#e2e8f0'; ?>; border-radius:12px; padding:14px;">
								<div style="font-weight:800; display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
									<span>🔹 پیام‌رسان بله:</span>
									<?php if ( isset( $active_msgrs['bale'] ) ) : ?>
										<span style="color:#16a34a; font-size:0.8rem; font-weight:800;">🟢 متصل</span>
									<?php else : ?>
										<span style="color:#94a3b8; font-size:0.8rem;">⚪ تنظیم نشده</span>
									<?php endif; ?>
								</div>
								<div style="font-size:0.8rem; color:#64748b;">
									<?php echo isset( $active_msgrs['bale'] ) ? 'منبع: ' . ( 'scraper_connections' === $active_msgrs['bale']['source'] ? 'connections.json اسکرپر' : 'تنظیمات افزونه' ) : 'توکن یا Chat ID خالی است.'; ?>
								</div>
							</div>

							<!-- Telegram -->
							<div style="background:#f8fafc; border:1px solid <?php echo isset( $active_msgrs['telegram'] ) ? '#bbf7d0' : '#e2e8f0'; ?>; border-radius:12px; padding:14px;">
								<div style="font-weight:800; display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
									<span>🔹 تلگرام:</span>
									<?php if ( isset( $active_msgrs['telegram'] ) ) : ?>
										<span style="color:#16a34a; font-size:0.8rem; font-weight:800;">🟢 متصل</span>
									<?php else : ?>
										<span style="color:#94a3b8; font-size:0.8rem;">⚪ تنظیم نشده</span>
									<?php endif; ?>
								</div>
								<div style="font-size:0.8rem; color:#64748b;">
									<?php echo isset( $active_msgrs['telegram'] ) ? 'منبع: ' . ( 'scraper_connections' === $active_msgrs['telegram']['source'] ? 'connections.json اسکرپر' : 'تنظیمات افزونه' ) : 'توکن یا Chat ID خالی است.'; ?>
								</div>
							</div>

							<!-- Rubika -->
							<div style="background:#f8fafc; border:1px solid <?php echo isset( $active_msgrs['rubika'] ) ? '#bbf7d0' : '#e2e8f0'; ?>; border-radius:12px; padding:14px;">
								<div style="font-weight:800; display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
									<span>🔹 روبیکا:</span>
									<?php if ( isset( $active_msgrs['rubika'] ) ) : ?>
										<span style="color:#16a34a; font-size:0.8rem; font-weight:800;">🟢 متصل</span>
									<?php else : ?>
										<span style="color:#94a3b8; font-size:0.8rem;">⚪ تنظیم نشده</span>
									<?php endif; ?>
								</div>
								<div style="font-size:0.8rem; color:#64748b;">
									<?php echo isset( $active_msgrs['rubika'] ) ? 'منبع: ' . ( 'scraper_connections' === $active_msgrs['rubika']['source'] ? 'connections.json اسکرپر' : 'تنظیمات افزونه' ) : 'توکن یا Chat ID خالی است.'; ?>
								</div>
							</div>
						</div>

						<!-- Test Messenger Button -->
						<div style="margin-bottom:24px; background:#eff6ff; border:1px solid #bfdbfe; border-radius:12px; padding:14px 18px; display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:12px;">
							<div>
								<strong>تست اتصال زنده:</strong>
								<span style="color:#475569; font-size:0.88rem; margin-right:6px;">برای اطمینان از دریافت پیام‌ها در بله، تلگرام یا روبیکا، یک پیام آزمایشی ارسال نمایید:</span>
							</div>
							<div style="display:flex; align-items:center; gap:10px;">
								<button type="button" id="btnTestMessengers" class="button button-secondary" style="font-weight:800; border-color:#2563eb; color:#2563eb; padding:5px 16px;">
									🔔 ارسال پیام آزمایشی
								</button>
								<span id="testMessengersStatus" style="font-size:0.88rem;"></span>
							</div>
						</div>

						<table class="form-table">
							<tr>
								<th scope="row" colspan="2">
									<strong style="color:#0f172a; font-size:1rem;">تنظیمات دستی پیام‌رسان‌ها (اختیاری):</strong>
								</th>
							</tr>
							<tr>
								<th scope="row">ربات بله (Bale):</th>
								<td>
									<input type="password" name="bale_token" value="<?php echo esc_attr( $opts['bale_token'] ?? '' ); ?>" placeholder="Bot Token بله" class="regular-text" dir="ltr" style="margin-left:10px;">
									<input type="text" name="bale_chat_id" value="<?php echo esc_attr( $opts['bale_chat_id'] ?? '' ); ?>" placeholder="شناسه عددی چت (Chat ID)" class="regular-text" dir="ltr">
								</td>
							</tr>
							<tr>
								<th scope="row">ربات تلگرام (Telegram):</th>
								<td>
									<input type="password" name="telegram_token" value="<?php echo esc_attr( $opts['telegram_token'] ?? '' ); ?>" placeholder="Bot Token تلگرام" class="regular-text" dir="ltr" style="margin-left:10px;">
									<input type="text" name="telegram_chat_id" value="<?php echo esc_attr( $opts['telegram_chat_id'] ?? '' ); ?>" placeholder="شناسه عددی چت (Chat ID)" class="regular-text" dir="ltr">
								</td>
							</tr>
							<tr>
								<th scope="row">ربات روبیکا (Rubika):</th>
								<td>
									<input type="password" name="rubika_token" value="<?php echo esc_attr( $opts['rubika_token'] ?? '' ); ?>" placeholder="Bot Token روبیکا" class="regular-text" dir="ltr" style="margin-left:10px;">
									<input type="text" name="rubika_chat_id" value="<?php echo esc_attr( $opts['rubika_chat_id'] ?? '' ); ?>" placeholder="شناسه عددی چت (Chat ID)" class="regular-text" dir="ltr">
								</td>
							</tr>
						</table>
					</div>
				</div>

				<!-- ================= TAB 6: STORE, ANALYTICS & WOOCOMMERCE ================= -->
				<div id="tab-woocommerce" class="scraper-tab-panel">

					<!-- Permanent WP-Cron Quick Action & Status Banner -->
					<div class="admin-cron-highlight-box" style="background:linear-gradient(135deg, #eff6ff 0%, #dbeafe 100%); border:2px solid #3b82f6; border-radius:14px; padding:16px 20px; margin-bottom:20px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:14px; box-shadow:0 4px 14px rgba(37,99,235,0.08);">
						<div style="display:flex; align-items:center; gap:14px; flex-wrap:wrap;">
							<span style="font-size:2rem; background:#fff; width:48px; height:48px; border-radius:12px; display:flex; align-items:center; justify-content:center; box-shadow:0 2px 8px rgba(0,0,0,0.06);">⏰</span>
							<div>
								<div style="font-size:1.02rem; font-weight:900; color:#1e3a8a; display:flex; align-items:center; gap:8px;">
									سیستم اجرای خودکار و کران‌جاب وردپرس (WP-Cron):
									<span class="field-badge" style="background:<?php echo $wpcron_info['is_active'] ? '#10b981' : '#ef4444'; ?>; color:#fff; font-size:0.82rem; padding:3px 12px; border-radius:20px;">
										<?php echo $wpcron_info['is_active'] ? '🟢 فعال و زمان‌بندی‌شده' : '🔴 غیرفعال'; ?>
									</span>
								</div>
								<div style="font-size:0.86rem; color:#334155; margin-top:4px;">
									⏱️ زمان اجرای بعدی: <strong style="color:#2563eb;" id="wpCronQuickNextRun"><?php echo esc_html( $wpcron_info['next_human'] ); ?></strong> &nbsp;|&nbsp; 
									بازه تکرار: <strong><?php echo esc_html( $wpcron_info['interval_label'] ); ?></strong> &nbsp;|&nbsp; 
									آخرین اجرا: <strong id="wpCronQuickLastRun"><?php echo ! empty( $wpcron_info['last_run']['date_fa'] ) ? esc_html( $wpcron_info['last_run']['date_fa'] ) : 'هنوز اجرا نشده'; ?></strong>
								</div>
							</div>
						</div>
						<div style="display:flex; align-items:center; gap:10px;">
							<button type="button" class="btnRunWpCronNow button button-primary" style="background:#2563eb; border-color:#1d4ed8; font-weight:800; padding:8px 20px; border-radius:8px; font-size:0.9rem; display:inline-flex; align-items:center; gap:6px; box-shadow:0 4px 12px rgba(37,99,235,0.25);">
								<span>⚡</span> اجرای دستی کران‌جاب همین حالا (Run Now)
							</button>
						</div>
					</div>

					<!-- Sub-Tabs Navigation for Tab 6 -->
					<div class="shop-subtabs-nav" style="display:flex; gap:8px; margin-bottom:22px; border-bottom:2px solid #e2e8f0; padding-bottom:12px; flex-wrap:wrap;">
						<button type="button" class="shop-subtab-btn active" data-subtab="subtab-cron" style="padding:10px 20px; font-weight:800; font-size:0.92rem; border-radius:10px; border:1.5px solid #2563eb; background:#2563eb; color:#fff; cursor:pointer; display:inline-flex; align-items:center; gap:6px; box-shadow:0 4px 12px rgba(37,99,235,0.2);">
							<span>⏰</span> ۱. زمان‌بندی و کرون‌جاب خودکار (WP-Cron)
						</button>
						<button type="button" class="shop-subtab-btn" data-subtab="subtab-analytics" style="padding:10px 20px; font-weight:800; font-size:0.92rem; border-radius:10px; border:1.5px solid #cbd5e1; background:#f8fafc; color:#475569; cursor:pointer; display:inline-flex; align-items:center; gap:6px;">
							<span>📊</span> ۲. آمار و تحلیل جامع فروشگاه
						</button>
						<button type="button" class="shop-subtab-btn" data-subtab="subtab-products" style="padding:10px 20px; font-weight:800; font-size:0.92rem; border-radius:10px; border:1.5px solid #cbd5e1; background:#f8fafc; color:#475569; cursor:pointer; display:inline-flex; align-items:center; gap:6px;">
							<span>🔄</span> ۳. ووکامرس و محصولات اسکرپر
						</button>
					</div>

					<input type="hidden" name="active_shop_subtab" id="activeShopSubtabInput" value="<?php echo esc_attr( sanitize_key( $_POST['active_shop_subtab'] ?? 'subtab-cron' ) ); ?>">

					<!-- ================= SUB-TAB 3: WP-CRON AUTOMATIC SYNC ================= -->
					<div id="subtab-cron" class="shop-subtab-panel active">
						<div class="admin-card" style="border:2px solid #3b82f6; background:linear-gradient(180deg, #eff6ff 0%, #ffffff 100%); margin:0; border-radius:12px;">
							<div class="admin-card-header" style="border-bottom:1px solid #bfdbfe;">
								<h3><span>⏰</span> اجرای خودکار استخراج و همگام‌سازی با کران‌جاب داخلی وردپرس (WP-Cron)</h3>
								<span class="field-badge" style="background:<?php echo $wpcron_info['is_active'] ? '#10b981' : '#64748b'; ?>; color:#fff;">
									<?php echo $wpcron_info['is_active'] ? '🟢 کران‌جاب وردپرس فعال و زمان‌بندی‌شده' : '⚪ کران‌جاب وردپرس غیرفعال'; ?>
								</span>
							</div>

							<p style="color:#475569; font-size:0.9rem; line-height:1.7; margin-top:0;">
								<strong>بدون نیاز به تنظیمات پیچیده cPanel یا هاست!</strong> سیستم کران‌جاب داخلی وردپرس (WP-Cron) به صورت کاملاً خودکار و در بازه‌های مشخص، فرآیند اجرای کران‌جاب این صفحه (<code>scraper4.php?cron_run=1</code>)، استخراج محصولات جدید، بررسی تغییر قیمت‌ها و همگام‌سازی را در پس‌زمینه انجام می‌دهد.
							</p>

							<!-- وضعیت زنده کران‌جاب -->
							<div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(220px, 1fr)); gap:12px; margin-bottom:16px;">
								<div style="background:#ffffff; border:1px solid #cbd5e1; border-radius:10px; padding:14px;">
									<div style="color:#64748b; font-size:0.8rem; font-weight:700; margin-bottom:4px;">⏱️ زمان اجرای بعدی:</div>
									<div style="font-size:1.05rem; font-weight:900; color:#2563eb;" id="wpCronNextRunText">
										<?php echo esc_html( $wpcron_info['next_human'] ); ?>
									</div>
									<div style="font-size:0.75rem; color:#94a3b8; margin-top:2px;">
										(بازه: <?php echo esc_html( $wpcron_info['interval_label'] ); ?>)
									</div>
								</div>

								<div style="background:#ffffff; border:1px solid #cbd5e1; border-radius:10px; padding:14px;">
									<div style="color:#64748b; font-size:0.8rem; font-weight:700; margin-bottom:4px;">📋 آخرین اجرای خودکار:</div>
									<div style="font-size:0.95rem; font-weight:800; color:#1e293b;" id="wpCronLastRunText">
										<?php echo ! empty( $wpcron_info['last_run']['date_fa'] ) ? esc_html( $wpcron_info['last_run']['date_fa'] ) : 'هنوز اجرا نشده'; ?>
									</div>
									<div style="font-size:0.75rem; color:<?php echo ( ( $wpcron_info['last_run']['status'] ?? '' ) === 'success' ) ? '#059669' : '#64748b'; ?>; margin-top:2px;">
										<?php echo ! empty( $wpcron_info['last_run']['took_sec'] ) ? ( 'مدت زمان: ' . esc_html( $wpcron_info['last_run']['took_sec'] ) . ' ثانیه' ) : '—'; ?>
									</div>
								</div>
							</div>

							<!-- فرم تنظیمات زمان‌بندی WP-Cron -->
							<table class="form-table" style="margin-bottom:16px;">
								<tr>
									<th scope="row" style="width:230px;">فعال‌سازی کران‌جاب وردپرس:</th>
									<td>
										<label style="display:flex; align-items:center; gap:8px; font-weight:700; cursor:pointer;">
											<input type="checkbox" name="enable_wp_cron_sync" value="1" <?php checked( ! empty( $opts['enable_wp_cron_sync'] ) ); ?> style="width:18px; height:18px; accent-color:#2563eb;">
											اجرای دوره‌ای و پس‌زمینه اسکرپر توسط سیستم زمان‌بندی وردپرس (WP-Cron)
										</label>
									</td>
								</tr>
								<tr>
									<th scope="row">دوره تکرار اجرا (Interval):</th>
									<td>
										<select name="wp_cron_interval" class="regular-text" style="font-weight:700;">
											<?php foreach ( $wpcron_info['interval_labels'] as $int_key => $int_label ) : ?>
												<option value="<?php echo esc_attr( $int_key ); ?>" <?php selected( $wpcron_info['interval'], $int_key ); ?>>
													<?php echo esc_html( $int_label ); ?>
												</option>
											<?php endforeach; ?>
										</select>
										<p class="description">تعیین بازه تکرار اجرای خودکار کران اسکرپر در سیستم وردپرس.</p>
									</td>
								</tr>
							</table>

							<!-- دکمه اجرای دستی همین حالا -->
							<div style="background:#ffffff; border:1px solid #bfdbfe; border-radius:10px; padding:14px 16px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
								<div>
									<strong style="color:#1e293b; font-size:0.92rem; display:block;">آزمایش و اجرای فوری کران‌جاب:</strong>
									<span style="color:#64748b; font-size:0.82rem;">می‌توانید بدون معطلی برای رسیدن زمان‌بندی، کران‌جاب اسکرپر را همین الان اجرا و نتیجه را بررسی نمایید.</span>
								</div>
								<button type="button" id="btnRunWpCronNow" class="button button-primary" style="background:#2563eb; border-color:#1d4ed8; font-weight:800; padding:6px 20px; border-radius:8px;">
									⚡ اجرای دستی کران‌جاب همین حالا (Run Now)
								</button>
							</div>
							<div id="wpCronRunNowStatus" style="display:none; margin-top:10px; padding:10px 14px; border-radius:8px; font-size:0.88rem;"></div>

							<!-- راهنمای تضمینی کران‌جاب ۱ دقیقه‌ای سرور -->
							<div style="background:#f8fafc; border:1.5px solid #cbd5e1; border-radius:10px; padding:16px 18px; margin-top:18px;">
								<div style="display:flex; align-items:center; gap:8px; margin-bottom:8px;">
									<span style="font-size:1.3rem;">⚡</span>
									<strong style="color:#0f172a; font-size:0.95rem;">راهکار تضمینی اجرای دقیق راس هر ۱ دقیقه (حتی بدون هیچ بازدیدکننده):</strong>
								</div>
								<p style="color:#475569; font-size:0.86rem; line-height:1.7; margin:0 0 10px 0;">
									<strong>نکته مهم:</strong> اعلان پیام‌های مشتری به محض ارسال در چت، به صورت <strong>کاملاً آنی (زیر ۱ ثانیه)</strong> به پیام‌رسان‌های بله، تلگرام و روبیکا فرستاده می‌شود. علاوه بر آن، با انتخاب بازه «هر ۱ دقیقه یک‌بار»، کران‌جاب هر ۶۰ ثانیه صف پیام‌های معلق را بازرسی می‌کند. برای اینکه این چرخه حتی وقتی هیچ کاربری در سایت آنلاین نیست دقیقاً کار کند، می‌توانید دستور زیر را در بخش <strong>Cron Jobs کنترل‌پنل هاست (cPanel / DirectAdmin)</strong> قرار دهید:
								</p>
								<div style="background:#0f172a; color:#38bdf8; font-family:monospace; padding:12px 16px; border-radius:8px; font-size:0.88rem; direction:ltr; text-align:left; user-select:all; overflow-x:auto; border:1px solid #334155;">
									* * * * * wget -q -O - "<?php echo esc_url( site_url( '/wp-cron.php?doing_wp_cron' ) ); ?>" >/dev/null 2>&1
								</div>
							</div>
						</div>
					</div>

					<!-- ================= SUB-TAB 1: ANALYTICS & FUNNEL ================= -->
					<div id="subtab-analytics" class="shop-subtab-panel" style="display:none;">
						<?php
						$analytics_source = $opts['analytics_source'] ?? 'hybrid';
						$wp_meta          = $analytics_data['wp_core_meta'] ?? array();
						$source_labels    = array(
							'internal'  => 'آمار داخلی افزونه (قیف رویدادها)',
							'wordpress' => 'هسته آمار وردپرس / ووکامرس',
							'hybrid'    => 'ترکیبی (افزونه + هسته وردپرس)',
						);
						$source_label_fa = $source_labels[ $analytics_source ] ?? $source_labels['hybrid'];
						?>

						<!-- Analytics Source + Admin Clean-up Settings -->
						<div class="admin-card" style="border:2px solid #6366f1; background:linear-gradient(180deg,#eef2ff 0%,#ffffff 100%); margin-bottom:20px;">
							<div class="admin-card-header" style="border-bottom:1px solid #c7d2fe;">
								<h3><span>⚙️</span> منبع آمار و پاکسازی پنل ادمین</h3>
								<span class="field-badge" style="background:#6366f1;color:#fff;">تنظیمات جدید</span>
							</div>

							<div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(min(100%, 220px), 1fr)); gap:16px;">
								<div>
									<label style="display:block; font-weight:800; color:#312e81; margin-bottom:8px; font-size:0.92rem;">
										📊 منبع نمایش آمار فروشگاه
									</label>
									<select name="analytics_source" style="width:100%; max-width:420px; padding:10px 12px; border-radius:10px; border:1.5px solid #a5b4fc; font-weight:700; background:#fff;">
										<option value="internal"  <?php selected( $analytics_source, 'internal' ); ?>>فقط آمار داخلی افزونه (رویدادهای ویترین)</option>
										<option value="wordpress" <?php selected( $analytics_source, 'wordpress' ); ?>>فقط هسته آمار وردپرس / ووکامرس</option>
										<option value="hybrid"    <?php selected( $analytics_source, 'hybrid' ); ?>>ترکیبی — ادغام افزونه + هسته وردپرس (پیشنهادی)</option>
									</select>
									<p style="margin:8px 0 0; font-size:0.8rem; color:#64748b; line-height:1.6;">
										در حالت <strong>هسته وردپرس</strong>، بازدیدها از شمارندهٔ بومی وردپرس (و در صورت نصب بودن افزونه WP Statistics)، سفارش‌ها و کالاهای پرفروش مستقیماً از دیتابیس ووکامرس خوانده می‌شوند.
									</p>
									<div style="margin-top:10px; background:#fff; border:1px dashed #a5b4fc; border-radius:10px; padding:10px 12px; font-size:0.82rem; color:#4338ca; font-weight:700;">
										منبع فعال الان: <?php echo esc_html( $source_label_fa ); ?>
									</div>
								</div>

								<div>
									<label style="display:flex; align-items:flex-start; gap:10px; background:#fff; border:1.5px solid #c4b5fd; border-radius:12px; padding:14px; cursor:pointer;">
										<input type="checkbox" name="hide_admin_nags" value="1" <?php checked( ! empty( $opts['hide_admin_nags'] ) ); ?> style="width:18px; height:18px; accent-color:#7c3aed; margin-top:2px;">
										<div>
											<strong style="display:block; font-size:0.92rem; color:#5b21b6;">🧹 غیرفعال‌سازی تبلیغات و هشدارهای آزاردهنده افزونه‌ها</strong>
											<span style="display:block; font-size:0.78rem; color:#64748b; margin-top:4px; line-height:1.6;">
												بنرهای ارتقا، پیشنهاد پرمیوم، Freemius، اعلان‌های بازاریابی ووکامرس/المنتور/یواست و سایر nagهای غیرضروری در کل پنل وردپرس مخفی می‌شوند. اعلان‌های خطای حیاتی و پیام‌های خود این افزونه حفظ می‌گردند.
											</span>
										</div>
									</label>
									<button type="submit" name="scraper_shop_save" class="button button-primary" style="margin-top:12px; background:#6366f1; border-color:#4f46e5; font-weight:800; border-radius:8px; padding:8px 18px;">
										💾 ذخیره منبع آمار و پاکسازی ادمین
									</button>
								</div>
							</div>

							<?php if ( ! empty( $wp_meta ) && in_array( $analytics_source, array( 'wordpress', 'hybrid' ), true ) ) : ?>
							<div style="margin-top:16px; display:grid; grid-template-columns:repeat(auto-fit, minmax(120px, 1fr)); gap:10px;">
								<?php
								$meta_cards = array(
									array( '📦', 'محصولات ووکامرس', $wp_meta['wc_products'] ?? 0 ),
									array( '👥', 'کاربران', $wp_meta['users'] ?? 0 ),
									array( '🧾', 'مشتریان WC', $wp_meta['wc_customers'] ?? 0 ),
									array( '📝', 'نوشته‌ها', $wp_meta['posts'] ?? 0 ),
									array( '📄', 'برگه‌ها', $wp_meta['pages'] ?? 0 ),
									array( '💬', 'دیدگاه‌ها', $wp_meta['comments'] ?? 0 ),
									array( '🖼️', 'رسانه', $wp_meta['media'] ?? 0 ),
									array( '💰', 'جمع فروش', isset( $wp_meta['revenue_total'] ) ? self::format_price( $wp_meta['revenue_total'] ) : '—' ),
								);
								foreach ( $meta_cards as $mc ) :
									$is_money = ( false !== strpos( (string) $mc[1], 'فروش' ) );
									?>
									<div style="background:#fff; border:1px solid #e0e7ff; border-radius:10px; padding:10px; text-align:center;">
										<div style="font-size:1.1rem;"><?php echo $mc[0]; ?></div>
										<div style="font-size:0.72rem; color:#64748b; font-weight:700; margin:4px 0;"><?php echo esc_html( $mc[1] ); ?></div>
										<div style="font-size:0.95rem; font-weight:900; color:#312e81;">
											<?php echo $is_money ? esc_html( $mc[2] ) : self::to_fa_num( is_numeric( $mc[2] ) ? number_format( intval( $mc[2] ) ) : $mc[2] ); ?>
										</div>
									</div>
								<?php endforeach; ?>
							</div>
							<?php endif; ?>
						</div>

						<?php
						$totals         = $analytics_data['totals'] ?? array();
						$site_visits    = max( 0, intval( $totals['site_visit'] ?? 0 ) );
						$product_views  = max( 0, intval( $totals['product_view'] ?? 0 ) );
						$add_to_cart    = max( 0, intval( $totals['add_to_cart'] ?? 0 ) );
						$checkout_steps = max( 0, intval( $totals['checkout_step'] ?? 0 ) );
						$orders_placed  = max( 0, intval( $totals['order_placed'] ?? 0 ) );

						$view_rate     = $site_visits > 0 ? round( ( $product_views / $site_visits ) * 100, 1 ) : 0;
						$cart_rate     = $product_views > 0 ? round( ( $add_to_cart / $product_views ) * 100, 1 ) : 0;
						$checkout_rate = $add_to_cart > 0 ? round( ( $checkout_steps / $add_to_cart ) * 100, 1 ) : 0;
						$order_rate    = $checkout_steps > 0 ? round( ( $orders_placed / $checkout_steps ) * 100, 1 ) : 0;
						$overall_conv  = $site_visits > 0 ? round( ( $orders_placed / $site_visits ) * 100, 2 ) : 0;
						?>

						<!-- 1. KPI Metric Summary Cards -->
						<div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(180px, 1fr)); gap:14px; margin-bottom:24px;">
							<!-- Site Visits -->
							<div style="background:linear-gradient(135deg, #eff6ff 0%, #ffffff 100%); border:1.5px solid #bfdbfe; border-radius:14px; padding:16px; box-shadow:0 2px 8px rgba(37,99,235,0.06);">
								<div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
									<span style="font-size:0.8rem; font-weight:800; color:#1e40af;">🌐 بازدید از سایت</span>
									<span style="background:#dbeafe; color:#1d4ed8; font-size:0.7rem; font-weight:800; padding:2px 7px; border-radius:8px;">کل</span>
								</div>
								<div style="font-size:1.6rem; font-weight:900; color:#0f172a; line-height:1.2;">
									<?php echo self::to_fa_num( number_format( $site_visits ) ); ?>
								</div>
								<div style="font-size:0.75rem; color:#64748b; margin-top:4px;">ورود به صفحات فروشگاه</div>
							</div>

							<!-- Product Views -->
							<div style="background:linear-gradient(135deg, #f0fdfa 0%, #ffffff 100%); border:1.5px solid #99f6e4; border-radius:14px; padding:16px; box-shadow:0 2px 8px rgba(13,148,136,0.06);">
								<div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
									<span style="font-size:0.8rem; font-weight:800; color:#0f766e;">👁️ مشاهده محصول</span>
									<span style="background:#ccfbf1; color:#0d9488; font-size:0.7rem; font-weight:800; padding:2px 7px; border-radius:8px;"><?php echo self::to_fa_num( $view_rate ); ?>%</span>
								</div>
								<div style="font-size:1.6rem; font-weight:900; color:#0f172a; line-height:1.2;">
									<?php echo self::to_fa_num( number_format( $product_views ) ); ?>
								</div>
								<div style="font-size:0.75rem; color:#64748b; margin-top:4px;">مشاهده جزئیات کالا</div>
							</div>

							<!-- Add to Cart -->
							<div style="background:linear-gradient(135deg, #ecfdf5 0%, #ffffff 100%); border:1.5px solid #a7f3d0; border-radius:14px; padding:16px; box-shadow:0 2px 8px rgba(16,185,129,0.06);">
								<div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
									<span style="font-size:0.8rem; font-weight:800; color:#065f46;">🛒 افزودن به سبد</span>
									<span style="background:#d1fae5; color:#059669; font-size:0.7rem; font-weight:800; padding:2px 7px; border-radius:8px;"><?php echo self::to_fa_num( $cart_rate ); ?>%</span>
								</div>
								<div style="font-size:1.6rem; font-weight:900; color:#0f172a; line-height:1.2;">
									<?php echo self::to_fa_num( number_format( $add_to_cart ) ); ?>
								</div>
								<div style="font-size:0.75rem; color:#64748b; margin-top:4px;">انتخاب برای خرید</div>
							</div>

							<!-- Checkout Steps -->
							<div style="background:linear-gradient(135deg, #fffbeb 0%, #ffffff 100%); border:1.5px solid #fde68a; border-radius:14px; padding:16px; box-shadow:0 2px 8px rgba(217,119,6,0.06);">
								<div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
									<span style="font-size:0.8rem; font-weight:800; color:#92400e;">💳 رفتن به تسویه</span>
									<span style="background:#fef3c7; color:#d97706; font-size:0.7rem; font-weight:800; padding:2px 7px; border-radius:8px;"><?php echo self::to_fa_num( $checkout_rate ); ?>%</span>
								</div>
								<div style="font-size:1.6rem; font-weight:900; color:#0f172a; line-height:1.2;">
									<?php echo self::to_fa_num( number_format( $checkout_steps ) ); ?>
								</div>
								<div style="font-size:0.75rem; color:#64748b; margin-top:4px;">ورود به نهایی‌سازی</div>
							</div>

							<!-- Orders Placed -->
							<div style="background:linear-gradient(135deg, #fdf2f8 0%, #ffffff 100%); border:1.5px solid #fbcfe8; border-radius:14px; padding:16px; box-shadow:0 2px 8px rgba(219,39,119,0.06);">
								<div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
									<span style="font-size:0.8rem; font-weight:800; color:#9d174d;">🎁 ثبت سفارش</span>
									<span style="background:#fce7f3; color:#db2777; font-size:0.7rem; font-weight:800; padding:2px 7px; border-radius:8px;"><?php echo self::to_fa_num( $order_rate ); ?>%</span>
								</div>
								<div style="font-size:1.6rem; font-weight:900; color:#0f172a; line-height:1.2;">
									<?php echo self::to_fa_num( number_format( $orders_placed ) ); ?>
								</div>
								<div style="font-size:0.75rem; color:#64748b; margin-top:4px;">فروش‌های نهایی موفق</div>
							</div>

							<!-- Overall Conversion Rate -->
							<div style="background:linear-gradient(135deg, #faf5ff 0%, #ffffff 100%); border:1.5px solid #e9d5ff; border-radius:14px; padding:16px; box-shadow:0 2px 8px rgba(124,58,237,0.06);">
								<div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
									<span style="font-size:0.8rem; font-weight:800; color:#6b21a8;">📈 نرخ تبدیل کل</span>
									<span style="background:#f3e8ff; color:#7c3aed; font-size:0.7rem; font-weight:800; padding:2px 7px; border-radius:8px;">قیف</span>
								</div>
								<div style="font-size:1.6rem; font-weight:900; color:#7c3aed; line-height:1.2;">
									<?php echo self::to_fa_num( $overall_conv ); ?>%
								</div>
								<div style="font-size:0.75rem; color:#64748b; margin-top:4px;">تبدیل بازدید به سفارش</div>
							</div>
						</div>

						<?php if ( $site_visits + $product_views + $add_to_cart + $checkout_steps + $orders_placed <= 0 ) : ?>
						<div style="margin-bottom:18px; background:linear-gradient(90deg,#eef2ff,#fdf2f8); border:1.5px solid #c7d2fe; border-radius:14px; padding:14px 18px; display:flex; gap:12px; align-items:flex-start;">
							<span style="font-size:1.4rem;">🧹</span>
							<div>
								<strong style="display:block; color:#312e81; font-size:0.95rem;">آمار ساختگی حذف شد — شروع از صفر</strong>
								<span style="font-size:0.82rem; color:#64748b; line-height:1.6;">اعداد دمو (مثل ۳۵۳۰ بازدید) دیگر نمایش داده نمی‌شوند. منبع آمار را روی «هسته وردپرس» یا «ترکیبی» بگذارید تا داده واقعی ووکامرس/بازدیدها نشان داده شود، یا منتظر رویدادهای زنده ویترین بمانید.</span>
							</div>
						</div>
						<?php endif; ?>

						<!-- 2. Visual Conversion Funnel — elegant line/area chart -->
						<div class="admin-card" style="overflow:hidden;">
							<div class="admin-card-header">
								<h3><span>📈</span> قیف تبدیل خطی فروشگاه (Line Conversion Funnel)</h3>
								<span class="field-badge field-badge-blue">تحلیل ریزش و تبدیل کاربران</span>
							</div>

							<p style="color:#64748b; font-size:0.88rem; line-height:1.6; margin-top:0;">
								مسیر تبدیل مشتری از ورود تا ثبت سفارش به‌صورت نمودار خطی نرم با سایه گرادیانی نمایش داده می‌شود:
							</p>

							<?php
							$funnel_steps = array(
								array(
									'key'   => 'site_visit',
									'label' => 'ورود به سایت',
									'short' => 'بازدید',
									'value' => $site_visits,
									'rate'  => 100,
									'color' => '#3b82f6',
									'color2'=> '#60a5fa',
								),
								array(
									'key'   => 'product_view',
									'label' => 'مشاهده محصول',
									'short' => 'مشاهده',
									'value' => $product_views,
									'rate'  => $view_rate,
									'color' => '#14b8a6',
									'color2'=> '#2dd4bf',
								),
								array(
									'key'   => 'add_to_cart',
									'label' => 'افزودن به سبد',
									'short' => 'سبد',
									'value' => $add_to_cart,
									'rate'  => $cart_rate,
									'color' => '#10b981',
									'color2'=> '#34d399',
								),
								array(
									'key'   => 'checkout_step',
									'label' => 'تسویه‌حساب',
									'short' => 'تسویه',
									'value' => $checkout_steps,
									'rate'  => $checkout_rate,
									'color' => '#f59e0b',
									'color2'=> '#fbbf24',
								),
								array(
									'key'   => 'order_placed',
									'label' => 'ثبت سفارش',
									'short' => 'سفارش',
									'value' => $orders_placed,
									'rate'  => $overall_conv,
									'color' => '#ec4899',
									'color2'=> '#f472b6',
								),
							);
							$funnel_max   = max( 1, $site_visits );
							$fv_w         = 720;
							$fv_h         = 260;
							$fv_pad_l     = 48;
							$fv_pad_r     = 24;
							$fv_pad_t     = 28;
							$fv_pad_b     = 52;
							$fv_plot_w    = $fv_w - $fv_pad_l - $fv_pad_r;
							$fv_plot_h    = $fv_h - $fv_pad_t - $fv_pad_b;
							$fv_n         = count( $funnel_steps );
							$fv_pts       = array();
							foreach ( $funnel_steps as $fi => $fs ) {
								$fx = $fv_pad_l + ( $fv_n > 1 ? ( $fi / ( $fv_n - 1 ) ) * $fv_plot_w : $fv_plot_w / 2 );
								$fy = $fv_pad_t + $fv_plot_h - ( max( 0, min( 1, $fs['value'] / $funnel_max ) ) * $fv_plot_h );
								$fv_pts[] = array( 'x' => round( $fx, 2 ), 'y' => round( $fy, 2 ), 'step' => $fs );
							}
							// Smooth cubic path
							$fv_line = '';
							$fv_area = '';
							if ( ! empty( $fv_pts ) ) {
								$fv_line = 'M ' . $fv_pts[0]['x'] . ' ' . $fv_pts[0]['y'];
								for ( $i = 1; $i < count( $fv_pts ); $i++ ) {
									$p0 = $fv_pts[ $i - 1 ];
									$p1 = $fv_pts[ $i ];
									$cx = ( $p0['x'] + $p1['x'] ) / 2;
									$fv_line .= ' C ' . $cx . ' ' . $p0['y'] . ', ' . $cx . ' ' . $p1['y'] . ', ' . $p1['x'] . ' ' . $p1['y'];
								}
								$last = $fv_pts[ count( $fv_pts ) - 1 ];
								$first = $fv_pts[0];
								$base_y = $fv_pad_t + $fv_plot_h;
								$fv_area = $fv_line . ' L ' . $last['x'] . ' ' . $base_y . ' L ' . $first['x'] . ' ' . $base_y . ' Z';
							}
							?>

							<div style="position:relative; background:linear-gradient(180deg, #f8fafc 0%, #ffffff 55%, #f1f5f9 100%); border:1px solid #e2e8f0; border-radius:16px; padding:8px 4px 4px; box-shadow:inset 0 1px 0 rgba(255,255,255,0.8);">
								<svg id="scraperFunnelLineChart" viewBox="0 0 <?php echo (int) $fv_w; ?> <?php echo (int) $fv_h; ?>" width="100%" height="280" style="display:block; max-width:100%; font-family:system-ui,Tahoma,sans-serif;" role="img" aria-label="نمودار خطی قیف تبدیل">
									<defs>
										<linearGradient id="funnelAreaGrad" x1="0" y1="0" x2="0" y2="1">
											<stop offset="0%" stop-color="#6366f1" stop-opacity="0.35"/>
											<stop offset="55%" stop-color="#3b82f6" stop-opacity="0.12"/>
											<stop offset="100%" stop-color="#3b82f6" stop-opacity="0.02"/>
										</linearGradient>
										<linearGradient id="funnelStrokeGrad" x1="0" y1="0" x2="1" y2="0">
											<stop offset="0%" stop-color="#3b82f6"/>
											<stop offset="25%" stop-color="#14b8a6"/>
											<stop offset="50%" stop-color="#10b981"/>
											<stop offset="75%" stop-color="#f59e0b"/>
											<stop offset="100%" stop-color="#ec4899"/>
										</linearGradient>
										<filter id="funnelGlow" x="-20%" y="-20%" width="140%" height="140%">
											<feGaussianBlur stdDeviation="3.5" result="blur"/>
											<feMerge>
												<feMergeNode in="blur"/>
												<feMergeNode in="SourceGraphic"/>
											</feMerge>
										</filter>
										<filter id="funnelSoftShadow" x="-10%" y="-10%" width="120%" height="130%">
											<feDropShadow dx="0" dy="4" stdDeviation="6" flood-color="#6366f1" flood-opacity="0.18"/>
										</filter>
									</defs>

									<!-- subtle grid -->
									<?php for ( $gi = 0; $gi <= 4; $gi++ ) :
										$gy = $fv_pad_t + ( $gi / 4 ) * $fv_plot_h;
										$gval = (int) round( $funnel_max * ( 1 - $gi / 4 ) );
										?>
										<line x1="<?php echo $fv_pad_l; ?>" y1="<?php echo $gy; ?>" x2="<?php echo $fv_w - $fv_pad_r; ?>" y2="<?php echo $gy; ?>" stroke="#e2e8f0" stroke-width="1" stroke-dasharray="4 6"/>
										<text x="<?php echo $fv_pad_l - 8; ?>" y="<?php echo $gy + 4; ?>" text-anchor="end" fill="#94a3b8" font-size="10" font-weight="700"><?php echo esc_html( self::to_fa_num( number_format( $gval ) ) ); ?></text>
									<?php endfor; ?>

									<!-- area + glow line -->
									<?php if ( $fv_area ) : ?>
										<path d="<?php echo esc_attr( $fv_area ); ?>" fill="url(#funnelAreaGrad)" filter="url(#funnelSoftShadow)"/>
										<path d="<?php echo esc_attr( $fv_line ); ?>" fill="none" stroke="url(#funnelStrokeGrad)" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round" filter="url(#funnelGlow)"/>
										<path d="<?php echo esc_attr( $fv_line ); ?>" fill="none" stroke="#ffffff" stroke-width="1.5" stroke-linecap="round" stroke-opacity="0.55"/>
									<?php endif; ?>

									<!-- points + labels -->
									<?php foreach ( $fv_pts as $fi => $pt ) :
										$fs = $pt['step'];
										?>
										<!-- vertical guide -->
										<line x1="<?php echo $pt['x']; ?>" y1="<?php echo $fv_pad_t; ?>" x2="<?php echo $pt['x']; ?>" y2="<?php echo $fv_pad_t + $fv_plot_h; ?>" stroke="<?php echo esc_attr( $fs['color'] ); ?>" stroke-width="1" stroke-opacity="0.12" stroke-dasharray="3 5"/>
										<!-- outer glow ring -->
										<circle cx="<?php echo $pt['x']; ?>" cy="<?php echo $pt['y']; ?>" r="11" fill="<?php echo esc_attr( $fs['color'] ); ?>" fill-opacity="0.15"/>
										<circle cx="<?php echo $pt['x']; ?>" cy="<?php echo $pt['y']; ?>" r="6.5" fill="#fff" stroke="<?php echo esc_attr( $fs['color'] ); ?>" stroke-width="3"/>
										<circle cx="<?php echo $pt['x']; ?>" cy="<?php echo $pt['y']; ?>" r="2.8" fill="<?php echo esc_attr( $fs['color'] ); ?>"/>
										<!-- value bubble -->
										<rect x="<?php echo $pt['x'] - 28; ?>" y="<?php echo max( 6, $pt['y'] - 28 ); ?>" width="56" height="18" rx="9" fill="<?php echo esc_attr( $fs['color'] ); ?>" fill-opacity="0.95"/>
										<text x="<?php echo $pt['x']; ?>" y="<?php echo max( 6, $pt['y'] - 28 ) + 12.5; ?>" text-anchor="middle" fill="#fff" font-size="10" font-weight="800"><?php echo esc_html( self::to_fa_num( number_format( $fs['value'] ) ) ); ?></text>
										<!-- x label -->
										<text x="<?php echo $pt['x']; ?>" y="<?php echo $fv_h - 28; ?>" text-anchor="middle" fill="#334155" font-size="11" font-weight="800"><?php echo esc_html( $fs['short'] ); ?></text>
										<text x="<?php echo $pt['x']; ?>" y="<?php echo $fv_h - 12; ?>" text-anchor="middle" fill="<?php echo esc_attr( $fs['color'] ); ?>" font-size="10" font-weight="700"><?php echo esc_html( self::to_fa_num( $fs['rate'] ) ); ?>٪</text>
									<?php endforeach; ?>
								</svg>

								<!-- step chips under chart -->
								<div style="display:flex; flex-wrap:wrap; gap:8px; justify-content:center; padding:4px 10px 12px;">
									<?php foreach ( $funnel_steps as $fi => $fs ) : ?>
										<div style="display:inline-flex; align-items:center; gap:6px; background:#fff; border:1px solid <?php echo esc_attr( $fs['color'] ); ?>33; border-radius:999px; padding:5px 12px; box-shadow:0 2px 8px <?php echo esc_attr( $fs['color'] ); ?>14;">
											<span style="width:8px; height:8px; border-radius:50%; background:<?php echo esc_attr( $fs['color'] ); ?>; box-shadow:0 0 0 3px <?php echo esc_attr( $fs['color'] ); ?>22;"></span>
											<span style="font-size:0.78rem; font-weight:800; color:#0f172a;"><?php echo esc_html( ( $fi + 1 ) . '. ' . $fs['label'] ); ?></span>
											<span style="font-size:0.75rem; font-weight:800; color:<?php echo esc_attr( $fs['color'] ); ?>;"><?php echo self::to_fa_num( number_format( $fs['value'] ) ); ?></span>
										</div>
									<?php endforeach; ?>
								</div>
							</div>
						</div>

						<!-- 3. Multi-series smooth Daily Line Chart -->
						<div class="admin-card" style="overflow:hidden;">
							<div class="admin-card-header">
								<h3><span>📉</span> روند خطی فعالیت‌های روزانه (Smooth Line Chart)</h3>
								<div id="scraperDailyLegend" style="display:flex; flex-wrap:wrap; gap:10px; align-items:center; font-size:0.78rem; font-weight:700;"></div>
							</div>

							<?php
							$daily_stats = $analytics_data['daily'] ?? array();
							if ( empty( $daily_stats ) || ! is_array( $daily_stats ) ) {
								$daily_stats = array();
							}
							ksort( $daily_stats );
							$recent_days = array_slice( $daily_stats, -14, 14, true );
							// Keep real days only — never invent synthetic series for empty stats.

							$series_def = array(
								'site_visit'    => array( 'label' => 'بازدید سایت', 'color' => '#3b82f6', 'color2' => '#93c5fd' ),
								'product_view'  => array( 'label' => 'مشاهده محصول', 'color' => '#14b8a6', 'color2' => '#99f6e4' ),
								'add_to_cart'   => array( 'label' => 'افزودن به سبد', 'color' => '#10b981', 'color2' => '#6ee7b7' ),
								'order_placed'  => array( 'label' => 'سفارش نهایی', 'color' => '#ec4899', 'color2' => '#f9a8d4' ),
							);

							$day_keys = array_keys( $recent_days );
							$n_days   = count( $day_keys );
							$max_day_val = 10;
							foreach ( $recent_days as $d_row ) {
								foreach ( array_keys( $series_def ) as $sk ) {
									$max_day_val = max( $max_day_val, intval( $d_row[ $sk ] ?? 0 ) );
								}
							}
							// nice max headroom
							$max_day_val = (int) max( 10, ceil( $max_day_val * 1.12 ) );

							$dv_w = 860;
							$dv_h = 320;
							$dv_pl = 52;
							$dv_pr = 20;
							$dv_pt = 24;
							$dv_pb = 44;
							$dv_pw = $dv_w - $dv_pl - $dv_pr;
							$dv_ph = $dv_h - $dv_pt - $dv_pb;

							$series_paths = array();
							$series_areas = array();
							$series_points = array();

							foreach ( $series_def as $sk => $smeta ) {
								$pts = array();
								foreach ( $day_keys as $di => $dk ) {
									$val = intval( $recent_days[ $dk ][ $sk ] ?? 0 );
									$x = $dv_pl + ( $n_days > 1 ? ( $di / ( $n_days - 1 ) ) * $dv_pw : $dv_pw / 2 );
									$y = $dv_pt + $dv_ph - ( max( 0, min( 1, $val / $max_day_val ) ) * $dv_ph );
									$pts[] = array(
										'x'     => round( $x, 2 ),
										'y'     => round( $y, 2 ),
										'val'   => $val,
										'date'  => $dk,
										'label' => $smeta['label'],
										'color' => $smeta['color'],
									);
								}
								$line = '';
								if ( ! empty( $pts ) ) {
									$line = 'M ' . $pts[0]['x'] . ' ' . $pts[0]['y'];
									for ( $i = 1; $i < count( $pts ); $i++ ) {
										$p0 = $pts[ $i - 1 ];
										$p1 = $pts[ $i ];
										$cx = ( $p0['x'] + $p1['x'] ) / 2;
										$line .= ' C ' . $cx . ' ' . $p0['y'] . ', ' . $cx . ' ' . $p1['y'] . ', ' . $p1['x'] . ' ' . $p1['y'];
									}
								}
								$area = '';
								if ( $line && ! empty( $pts ) ) {
									$last = $pts[ count( $pts ) - 1 ];
									$first = $pts[0];
									$base = $dv_pt + $dv_ph;
									$area = $line . ' L ' . $last['x'] . ' ' . $base . ' L ' . $first['x'] . ' ' . $base . ' Z';
								}
								$series_paths[ $sk ]  = $line;
								$series_areas[ $sk ]  = $area;
								$series_points[ $sk ] = $pts;
							}

							$daily_chart_payload = array(
								'days'   => $day_keys,
								'series' => array(),
							);
							foreach ( $series_def as $sk => $smeta ) {
								$vals = array();
								foreach ( $day_keys as $dk ) {
									$vals[] = intval( $recent_days[ $dk ][ $sk ] ?? 0 );
								}
								$daily_chart_payload['series'][] = array(
									'key'   => $sk,
									'label' => $smeta['label'],
									'color' => $smeta['color'],
									'values'=> $vals,
								);
							}
							?>

							<?php if ( $n_days < 1 ) : ?>
							<div style="background:linear-gradient(135deg,#f8fafc,#eef2ff); border:1.5px dashed #c7d2fe; border-radius:16px; padding:36px 20px; text-align:center;">
								<div style="font-size:2rem; margin-bottom:8px;">📭</div>
								<div style="font-weight:900; color:#312e81; font-size:1rem;">هنوز آمار واقعی ثبت نشده است</div>
								<p style="margin:8px auto 0; max-width:420px; color:#64748b; font-size:0.86rem; line-height:1.7;">
									اعداد نمایشی ساختگی حذف شده‌اند. با بازدید کاربران از فروشگاه، مشاهده محصولات و ثبت سفارش، نمودارها به‌صورت خودکار با داده‌های واقعی پر می‌شوند.
								</p>
							</div>
							<?php else : ?>
							<div style="position:relative; background:
								radial-gradient(1200px 200px at 10% -10%, rgba(59,130,246,0.10), transparent 60%),
								radial-gradient(900px 180px at 90% 0%, rgba(236,72,153,0.08), transparent 55%),
								linear-gradient(180deg, #0f172a 0%, #1e293b 40%, #0f172a 100%);
								border-radius:18px; padding:14px 10px 8px; box-shadow:0 18px 40px rgba(15,23,42,0.28), inset 0 1px 0 rgba(255,255,255,0.06);">
								<div style="display:flex; justify-content:space-between; align-items:center; padding:0 12px 8px; flex-wrap:wrap; gap:8px;">
									<div style="color:#e2e8f0; font-size:0.82rem; font-weight:700; opacity:0.9;">
										<span style="display:inline-flex; align-items:center; gap:6px;">
											<span style="width:8px; height:8px; border-radius:50%; background:#22d3ee; box-shadow:0 0 10px #22d3ee;"></span>
											روند ۱۴ روز اخیر — مقیاس نرمال‌شده
										</span>
									</div>
									<div id="scraperDailyTooltip" style="display:none; background:rgba(15,23,42,0.92); color:#f8fafc; border:1px solid rgba(148,163,184,0.35); border-radius:12px; padding:8px 12px; font-size:0.78rem; font-weight:700; box-shadow:0 10px 30px rgba(0,0,0,0.35); min-width:160px; backdrop-filter:blur(8px);"></div>
								</div>

								<svg id="scraperDailyLineChart" viewBox="0 0 <?php echo (int) $dv_w; ?> <?php echo (int) $dv_h; ?>" width="100%" height="300" style="display:block; max-width:100%; cursor:crosshair; font-family:system-ui,Tahoma,sans-serif;" role="img" aria-label="نمودار خطی روند روزانه">
									<defs>
										<?php foreach ( $series_def as $sk => $smeta ) : ?>
											<linearGradient id="area_<?php echo esc_attr( $sk ); ?>" x1="0" y1="0" x2="0" y2="1">
												<stop offset="0%" stop-color="<?php echo esc_attr( $smeta['color'] ); ?>" stop-opacity="0.38"/>
												<stop offset="70%" stop-color="<?php echo esc_attr( $smeta['color'] ); ?>" stop-opacity="0.06"/>
												<stop offset="100%" stop-color="<?php echo esc_attr( $smeta['color'] ); ?>" stop-opacity="0"/>
											</linearGradient>
											<linearGradient id="stroke_<?php echo esc_attr( $sk ); ?>" x1="0" y1="0" x2="1" y2="0">
												<stop offset="0%" stop-color="<?php echo esc_attr( $smeta['color2'] ); ?>"/>
												<stop offset="100%" stop-color="<?php echo esc_attr( $smeta['color'] ); ?>"/>
											</linearGradient>
										<?php endforeach; ?>
										<filter id="dailyLineGlow" x="-30%" y="-30%" width="160%" height="160%">
											<feGaussianBlur stdDeviation="2.8" result="b"/>
											<feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
										</filter>
										<clipPath id="dailyPlotClip">
											<rect x="<?php echo $dv_pl; ?>" y="<?php echo $dv_pt; ?>" width="<?php echo $dv_pw; ?>" height="<?php echo $dv_ph; ?>" rx="4"/>
										</clipPath>
									</defs>

									<!-- dark grid -->
									<?php for ( $gi = 0; $gi <= 5; $gi++ ) :
										$gy = $dv_pt + ( $gi / 5 ) * $dv_ph;
										$gval = (int) round( $max_day_val * ( 1 - $gi / 5 ) );
										?>
										<line x1="<?php echo $dv_pl; ?>" y1="<?php echo $gy; ?>" x2="<?php echo $dv_w - $dv_pr; ?>" y2="<?php echo $gy; ?>" stroke="rgba(148,163,184,0.15)" stroke-width="1" stroke-dasharray="3 7"/>
										<text x="<?php echo $dv_pl - 10; ?>" y="<?php echo $gy + 3; ?>" text-anchor="end" fill="rgba(226,232,240,0.55)" font-size="10" font-weight="700"><?php echo esc_html( self::to_fa_num( number_format( $gval ) ) ); ?></text>
									<?php endfor; ?>

									<!-- vertical day guides -->
									<?php foreach ( $day_keys as $di => $dk ) :
										$x = $dv_pl + ( $n_days > 1 ? ( $di / ( $n_days - 1 ) ) * $dv_pw : $dv_pw / 2 );
										$show_lbl = ( 0 === $di % max( 1, (int) ceil( $n_days / 7 ) ) ) || $di === $n_days - 1;
										?>
										<line x1="<?php echo $x; ?>" y1="<?php echo $dv_pt; ?>" x2="<?php echo $x; ?>" y2="<?php echo $dv_pt + $dv_ph; ?>" stroke="rgba(148,163,184,0.08)" stroke-width="1"/>
										<?php if ( $show_lbl ) : ?>
											<text x="<?php echo $x; ?>" y="<?php echo $dv_h - 14; ?>" text-anchor="middle" fill="rgba(226,232,240,0.65)" font-size="10" font-weight="700" direction="ltr"><?php echo esc_html( substr( $dk, 5 ) ); ?></text>
										<?php endif; ?>
									<?php endforeach; ?>

									<g clip-path="url(#dailyPlotClip)">
										<?php
										// draw areas first (under), then lines
										foreach ( array_reverse( $series_def, true ) as $sk => $smeta ) :
											if ( empty( $series_areas[ $sk ] ) ) {
												continue;
											}
											?>
											<path d="<?php echo esc_attr( $series_areas[ $sk ] ); ?>" fill="url(#area_<?php echo esc_attr( $sk ); ?>)"/>
										<?php endforeach; ?>

										<?php foreach ( $series_def as $sk => $smeta ) :
											if ( empty( $series_paths[ $sk ] ) ) {
												continue;
											}
											?>
											<path class="scraper-daily-line" data-series="<?php echo esc_attr( $sk ); ?>" d="<?php echo esc_attr( $series_paths[ $sk ] ); ?>" fill="none" stroke="url(#stroke_<?php echo esc_attr( $sk ); ?>)" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" filter="url(#dailyLineGlow)" style="transition:stroke-opacity .2s;"/>
										<?php endforeach; ?>
									</g>

									<!-- interactive dots -->
									<?php foreach ( $series_def as $sk => $smeta ) :
										foreach ( $series_points[ $sk ] as $pt ) : ?>
											<circle
												class="scraper-daily-dot"
												data-series="<?php echo esc_attr( $sk ); ?>"
												data-date="<?php echo esc_attr( $pt['date'] ); ?>"
												data-val="<?php echo esc_attr( $pt['val'] ); ?>"
												data-label="<?php echo esc_attr( $pt['label'] ); ?>"
												data-color="<?php echo esc_attr( $pt['color'] ); ?>"
												cx="<?php echo $pt['x']; ?>"
												cy="<?php echo $pt['y']; ?>"
												r="4.2"
												fill="#0f172a"
												stroke="<?php echo esc_attr( $smeta['color'] ); ?>"
												stroke-width="2.4"
												style="cursor:pointer; transition: r .15s;"
											/>
										<?php endforeach;
									endforeach; ?>

									<!-- hover crosshair -->
									<line id="scraperDailyCrosshair" x1="0" y1="<?php echo $dv_pt; ?>" x2="0" y2="<?php echo $dv_pt + $dv_ph; ?>" stroke="rgba(255,255,255,0.35)" stroke-width="1.2" stroke-dasharray="4 4" opacity="0"/>
								</svg>
							</div>
							<?php endif; ?>

							<script type="application/json" id="scraperDailyChartData"><?php echo wp_json_encode( $daily_chart_payload, JSON_UNESCAPED_UNICODE ); ?></script>
							<script>
							(function(){
								var svg = document.getElementById('scraperDailyLineChart');
								var tip = document.getElementById('scraperDailyTooltip');
								var legend = document.getElementById('scraperDailyLegend');
								var cross = document.getElementById('scraperDailyCrosshair');
								var dataEl = document.getElementById('scraperDailyChartData');
								if (!svg || !dataEl) return;
								var payload = {};
								try { payload = JSON.parse(dataEl.textContent || '{}'); } catch(e) { payload = {}; }

								function toFa(n){
									return String(n).replace(/\d/g, function(d){ return '۰۱۲۳۴۵۶۷۸۹'[d]; });
								}

								// Legend with toggle
								var active = {};
								(payload.series || []).forEach(function(s){ active[s.key] = true; });
								function renderLegend(){
									if (!legend) return;
									legend.innerHTML = '';
									(payload.series || []).forEach(function(s){
										var btn = document.createElement('button');
										btn.type = 'button';
										btn.style.cssText = 'display:inline-flex;align-items:center;gap:6px;border-radius:999px;padding:4px 10px;border:1.5px solid '+(active[s.key]?s.color:'#cbd5e1')+';background:'+(active[s.key]?'#fff':'#f8fafc')+';color:'+(active[s.key]?'#0f172a':'#94a3b8')+';font-weight:800;font-size:0.75rem;cursor:pointer;opacity:'+(active[s.key]?'1':'0.55');
										btn.innerHTML = '<span style="width:10px;height:10px;border-radius:50%;background:'+s.color+';box-shadow:0 0 0 3px '+s.color+'22"></span>' + s.label;
										btn.addEventListener('click', function(){
											active[s.key] = !active[s.key];
											applyVisibility();
											renderLegend();
										});
										legend.appendChild(btn);
									});
								}
								function applyVisibility(){
									svg.querySelectorAll('.scraper-daily-line, .scraper-daily-dot').forEach(function(el){
										var k = el.getAttribute('data-series');
										el.style.opacity = active[k] ? '1' : '0.08';
										el.style.pointerEvents = active[k] ? 'auto' : 'none';
									});
								}
								renderLegend();
								applyVisibility();

								function showTip(html){
									if (!tip) return;
									tip.style.display = 'block';
									tip.innerHTML = html;
								}
								function hideTip(){
									if (!tip) return;
									tip.style.display = 'none';
									if (cross) cross.setAttribute('opacity', '0');
									svg.querySelectorAll('.scraper-daily-dot').forEach(function(d){ d.setAttribute('r', '4.2'); });
								}

								svg.querySelectorAll('.scraper-daily-dot').forEach(function(dot){
									dot.addEventListener('mouseenter', function(){
										var date = dot.getAttribute('data-date');
										var rows = [];
										svg.querySelectorAll('.scraper-daily-dot[data-date="'+date+'"]').forEach(function(d){
											var k = d.getAttribute('data-series');
											if (!active[k]) return;
											d.setAttribute('r', '6.5');
											rows.push('<div style="display:flex;justify-content:space-between;gap:14px;margin:2px 0"><span style="color:'+d.getAttribute('data-color')+'">● '+d.getAttribute('data-label')+'</span><strong>'+toFa(d.getAttribute('data-val'))+'</strong></div>');
										});
										var cx = parseFloat(dot.getAttribute('cx')) || 0;
										if (cross) {
											cross.setAttribute('x1', cx);
											cross.setAttribute('x2', cx);
											cross.setAttribute('opacity', '1');
										}
										showTip('<div style="opacity:.7;margin-bottom:4px;direction:ltr;text-align:left">📅 '+date+'</div>' + rows.join(''));
									});
									dot.addEventListener('mouseleave', hideTip);
								});
							})();
							</script>
						</div>

						<!-- 4. Messenger Notification Toggles for Funnel Events -->
						<div class="admin-card" style="border:2px solid #3b82f6; background:linear-gradient(180deg, #f0fdf4 0%, #ffffff 100%);">
							<div class="admin-card-header" style="border-bottom:1px solid #bfdbfe;">
								<h3><span>🔔</span> تنظیمات اعلان‌های لحظه‌ای پیام‌رسان (بله، تلگرام، روبیکا)</h3>
								<span class="field-badge field-badge-green">اعلان خودکار به ادمین</span>
							</div>

							<p style="color:#334155; font-size:0.88rem; line-height:1.7; margin-top:0;">
								با فعال‌سازی هر یک از گزینه‌های زیر، به محض وقوع رویداد توسط مشتری در ویترین فروشگاه، یک پیام فوری همراه با جزئیات کامل به پیام‌رسان‌های متصل شما (بله، تلگرام یا روبیکا) ارسال خواهد شد:
							</p>

							<div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(min(100%, 220px), 1fr)); gap:14px; margin-bottom:14px;">
								<!-- 1. Site Visit -->
								<label style="background:#ffffff; border:1.5px solid #cbd5e1; border-radius:12px; padding:14px; cursor:pointer; display:flex; align-items:flex-start; gap:10px;">
									<input type="checkbox" name="notif_event_site_visit" value="1" <?php checked( ! empty( $opts['notif_event_site_visit'] ) ); ?> style="width:18px; height:18px; accent-color:#2563eb; margin-top:2px;">
									<div>
										<strong style="font-size:0.92rem; color:#0f172a; display:block;">🌐 اعلان بازدید از سایت</strong>
										<span style="font-size:0.78rem; color:#64748b;">ارسال نوع صفحه، دستگاه، مرورگر، سیستم‌عامل، زبان، دامنه ارجاع و IP کامل اتصال به پیام‌رسان؛ IP ممکن است متعلق به پراکسی باشد و ارجاع ممکن است در دسترس نباشد. اعلان‌های بسیار نزدیک ممکن است ادغام شوند.</span>
									</div>
								</label>

								<!-- 2. Product View -->
								<label style="background:#ffffff; border:1.5px solid #cbd5e1; border-radius:12px; padding:14px; cursor:pointer; display:flex; align-items:flex-start; gap:10px;">
									<input type="checkbox" name="notif_event_product_view" value="1" <?php checked( ! empty( $opts['notif_event_product_view'] ) ); ?> style="width:18px; height:18px; accent-color:#2563eb; margin-top:2px;">
									<div>
										<strong style="font-size:0.92rem; color:#0f172a; display:block;">👁️ اعلان مشاهده محصول</strong>
										<span style="font-size:0.78rem; color:#64748b;">ارسال پیام با نام و قیمت محصول هنگام کلیک و مشاهده کالا</span>
									</div>
								</label>

								<!-- 3. Add to Cart -->
								<label style="background:#ffffff; border:1.5px solid #10b981; border-radius:12px; padding:14px; cursor:pointer; display:flex; align-items:flex-start; gap:10px;">
									<input type="checkbox" name="notif_event_add_to_cart" value="1" <?php checked( ! empty( $opts['notif_event_add_to_cart'] ) ); ?> style="width:18px; height:18px; accent-color:#10b981; margin-top:2px;">
									<div>
										<strong style="font-size:0.92rem; color:#065f46; display:block;">🛒 اعلان افزودن به سبد خرید (توصیه شده)</strong>
										<span style="font-size:0.78rem; color:#64748b;">ارسال نام کالا، تعداد و قیمت به محض افزودن به سبد توسط مشتری</span>
									</div>
								</label>

								<!-- 4. Checkout Step -->
								<label style="background:#ffffff; border:1.5px solid #f59e0b; border-radius:12px; padding:14px; cursor:pointer; display:flex; align-items:flex-start; gap:10px;">
									<input type="checkbox" name="notif_event_checkout_step" value="1" <?php checked( ! empty( $opts['notif_event_checkout_step'] ) ); ?> style="width:18px; height:18px; accent-color:#f59e0b; margin-top:2px;">
									<div>
										<strong style="font-size:0.92rem; color:#92400e; display:block;">💳 اعلان ورود به تسویه‌حساب (مهم)</strong>
										<span style="font-size:0.78rem; color:#64748b;">ارسال مبلغ کل سبد خرید و تعداد اقلام هنگام مراجعه به برگه پرداخت</span>
									</div>
								</label>

								<!-- 5. Order Placed -->
								<label style="background:#ffffff; border:1.5px solid #ec4899; border-radius:12px; padding:14px; cursor:pointer; display:flex; align-items:flex-start; gap:10px;">
									<input type="checkbox" name="notif_event_order_placed" value="1" <?php checked( ! empty( $opts['notif_event_order_placed'] ) ); ?> style="width:18px; height:18px; accent-color:#ec4899; margin-top:2px;">
									<div>
										<strong style="font-size:0.92rem; color:#9d174d; display:block;">🎉 اعلان ثبت سفارش جدید (بسیار مهم)</strong>
										<span style="font-size:0.78rem; color:#64748b;">ارسال شماره فاکتور، مبلغ، نام مشتری و شماره موبایل برای آماده‌سازی سریع</span>
									</div>
								</label>
							</div>

							<div style="background:#ffffff; border:1px solid #bfdbfe; border-radius:10px; padding:10px 14px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
								<span style="font-size:0.84rem; color:#475569;">
									📡 پیام‌رسان‌های فعال برای دریافت اعلان: 
									<strong><?php echo implode( ' ، ', array_map( function($k){ return $k === 'bale' ? 'بله' : ( $k === 'telegram' ? 'تلگرام' : 'روبیکا' ); }, array_keys($active_msgrs) ) ) ?: 'هیچ پیام‌رسانی تنظیم نشده (از تب پیام‌رسان‌ها متصل کنید)'; ?></strong>
								</span>
								<button type="submit" name="scraper_shop_save" class="button button-primary" style="background:#2563eb; border-color:#1d4ed8; font-weight:800; border-radius:8px;">
									💾 ذخیره تنظیمات اعلان‌ها
								</button>
							</div>
						</div>

						<!-- 5. Live Events Log & Top Products -->
						<div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(min(100%, 240px), 1fr)); gap:20px;">
							<!-- Live Recent Events Table -->
							<div class="admin-card" style="margin-bottom:0;">
								<div class="admin-card-header">
									<h3><span>⚡</span> آخرین رویدادهای زنده کاربران</h3>
									<button type="button" id="btnResetAnalytics" class="button button-small" style="color:#ef4444; border-color:#fca5a5;">
										🗑️ بازنشانی آمار
									</button>
								</div>

								<div style="max-height:360px; overflow-y:auto;">
									<table class="wp-list-table widefat fixed striped" style="font-size:0.82rem;">
										<thead>
											<tr>
												<th style="width:85px;">زمان</th>
												<th style="width:110px;">نوع رویداد</th>
												<th>شرح رویداد / کالا</th>
											</tr>
										</thead>
										<tbody>
											<?php
											$recent_events = $analytics_data['recent_events'] ?? array();
											if ( empty( $recent_events ) ) : ?>
												<tr><td colspan="3" style="text-align:center; color:#94a3b8;">هنوز رویدادی ثبت نشده است.</td></tr>
											<?php else :
												foreach ( array_slice( $recent_events, 0, 15 ) as $ev ) :
													$ev_type = $ev['type'] ?? '';
													$badge_color = '#2563eb';
													$badge_lbl   = 'بازدید سایت';
													if ( 'product_view' === $ev_type ) { $badge_color = '#0d9488'; $badge_lbl = 'مشاهده کالا'; }
													elseif ( 'add_to_cart' === $ev_type ) { $badge_color = '#059669'; $badge_lbl = 'افزودن به سبد'; }
													elseif ( 'checkout_step' === $ev_type ) { $badge_color = '#d97706'; $badge_lbl = 'تسویه‌حساب'; }
													elseif ( 'order_placed' === $ev_type ) { $badge_color = '#db2777'; $badge_lbl = 'ثبت سفارش'; }
													?>
													<tr>
														<td style="color:#64748b; font-size:0.75rem;"><?php echo esc_html( $ev['time'] ?? '' ); ?></td>
														<td>
															<span style="background:<?php echo $badge_color; ?>18; color:<?php echo $badge_color; ?>; font-weight:800; padding:2px 8px; border-radius:6px; font-size:0.72rem;">
																<?php echo esc_html( $badge_lbl ); ?>
															</span>
														</td>
														<td>
															<strong><?php echo esc_html( $ev['title'] ?? '' ); ?></strong>
															<?php if ( ! empty( $ev['customer'] ) && 'کاربر مهمان' !== $ev['customer'] ) : ?>
																<div style="font-size:0.72rem; color:#64748b;"><?php echo esc_html( $ev['customer'] ); ?></div>
															<?php endif; ?>
														</td>
													</tr>
												<?php endforeach;
											endif; ?>
										</tbody>
									</table>
								</div>
							</div>

							<!-- Top Products Table -->
							<div class="admin-card" style="margin-bottom:0;">
								<div class="admin-card-header">
									<h3><span>🔥</span> محبوب‌ترین کالاهای مورد توجه مشتریان</h3>
									<span class="field-badge field-badge-purple">تحلیل تقاضا</span>
								</div>

								<div style="max-height:360px; overflow-y:auto;">
									<table class="wp-list-table widefat fixed striped" style="font-size:0.82rem;">
										<thead>
											<tr>
												<th>نام کالا</th>
												<th style="width:75px;">مشاهده</th>
												<th style="width:75px;">سبد خرید</th>
											</tr>
										</thead>
										<tbody>
											<?php
											$top_prods = $analytics_data['top_products'] ?? array();
											if ( empty( $top_prods ) ) : ?>
												<tr><td colspan="3" style="text-align:center; color:#94a3b8;">اطلاعاتی ثبت نشده است.</td></tr>
											<?php else :
												foreach ( array_slice( $top_prods, 0, 8 ) as $tp ) : ?>
													<tr>
														<td><strong><?php echo esc_html( $tp['title'] ?? '' ); ?></strong></td>
														<td><span style="color:#0d9488; font-weight:800;"><?php echo self::to_fa_num( $tp['views'] ?? 0 ); ?></span></td>
														<td><span style="color:#059669; font-weight:800;"><?php echo self::to_fa_num( $tp['carts'] ?? 0 ); ?></span></td>
													</tr>
												<?php endforeach;
											endif; ?>
										</tbody>
									</table>
								</div>
							</div>
						</div>
					</div>

					<!-- ================= SUB-TAB 2: PRODUCTS & WOOCOMMERCE SYNC ================= -->
					<div id="subtab-products" class="shop-subtab-panel" style="display:none;">
						<div class="admin-card" style="border:1px solid #93c5fd;padding:16px;margin-bottom:18px;border-radius:12px;">
							<h3 style="margin:0 0 8px">فید مستقیم محصولات پروفایل برای ترب</h3>
							<p>این نشانی Product API v3 فقط با توکن امضاشدهٔ ترب پاسخ می‌دهد. نشانی را پس از نصب و آزمایش به پشتیبانی ترب بدهید؛ مسیر قدیمی ووکامرس به‌صورت خودکار جایگزین نمی‌شود.</p>
							<code dir="ltr" style="display:inline-block;word-break:break-all"><?php echo esc_html( rest_url( 'amphp/v1/torob/products' ) ); ?></code>
							<p class="description">نیازمند حالت «فقط پروفایل‌ها»، ویترین React، PHP sodium و zlib است. بارگذاری اولین فید ممکن است روی کاتالوگ بزرگ منابع زیادی مصرف کند؛ محصولات بدون قیمت معتبر ناموجود ارسال می‌شوند.</p>
						</div>
						<div class="admin-card">
							<div class="admin-card-header">
								<h3><span>🔄</span> وضعیت اسکرپر، پروفایل‌ها و درج در ووکامرس</h3>
								<span class="field-badge field-badge-green">مجموع: <?php echo self::to_fa_num( count( $scraped_products ) ); ?> کالا</span>
							</div>

							<div style="margin-bottom:20px;">
								<h4 style="margin:0 0 10px; font-size:1rem; font-weight:800; color:#1e293b;">پروفایل‌های فعال استخراج:</h4>
								<?php if ( empty( $profiles_summary ) ) : ?>
									<p style="color:#64748b;">هنوز پروفایلی در <code>profiles.json</code> ایجاد نشده است.</p>
								<?php else : ?>
									<table class="wp-list-table widefat fixed striped" style="border-radius:10px; overflow:hidden;">
										<thead>
											<tr>
												<th>نام پروفایل</th>
												<th>آدرس منبع</th>
												<th style="width:140px;">تعداد کالا</th>
												<th style="width:140px;">عملیات</th>
											</tr>
										</thead>
										<tbody>
											<?php foreach ( $profiles_summary as $prof ) : ?>
												<tr>
													<td><strong><?php echo esc_html( $prof['name'] ); ?></strong></td>
													<td dir="ltr" style="text-align:right;"><code><?php echo esc_html( $prof['url'] ); ?></code></td>
													<td><strong style="color:#059669;"><?php echo self::to_fa_num( $prof['count'] ); ?></strong> کالا</td>
													<td><a href="<?php echo esc_url( $scraper_embed_url ); ?>" class="button button-small">مدیریت در اسکرپر</a></td>
												</tr>
											<?php endforeach; ?>
										</tbody>
									</table>
								<?php endif; ?>
							</div>

							<!-- Direct Sync to WooCommerce Action -->
						<div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:12px; padding:18px 20px; margin-bottom:24px;">
							<h4 style="margin:0 0 8px; font-size:1rem; font-weight:800; color:#0f172a;">درج مستقیم در دیتابیس محصولات ووکامرس</h4>
							<p style="color:#64748b; font-size:0.88rem; margin:0 0 14px;">
								تمامی محصولات استخراج‌شده را با قیمت‌های تعدیل‌شده به صورت کالای رسمی ووکامرس در دیتابیس وردپرس درج می‌کند.
							</p>
							<div style="display:flex; align-items:center; gap:12px; flex-wrap:wrap;">
								<button type="button" id="btnSyncToWoo" class="button button-secondary" style="font-weight:800; border-color:#2563eb; color:#2563eb; padding:6px 20px;">
									همگام‌سازی و درج در دیتابیس ووکامرس
								</button>
								<span id="syncWooStatus" style="font-size:0.88rem; font-weight:700;"></span>
							</div>
							<!-- v13.2 / v10.103: صف کارت‌محصول همگام مستقیم -->
							<div id="amphpDirectSyncQueue" style="display:none; margin-top:16px; border:1px solid #cbd5e1; border-radius:14px; overflow:hidden; background:#0f172a;">
								<div style="display:flex; justify-content:space-between; align-items:center; gap:10px; padding:12px 14px; background:#1e293b; border-bottom:1px solid #334155; flex-wrap:wrap;">
									<div style="color:#e2e8f0; font-weight:900; font-size:0.95rem;">📦 صف همگام‌سازی مستقیم — هر کارت یک محصول</div>
									<div id="amphpDirectSyncSum" style="color:#94a3b8; font-size:0.82rem; font-weight:700;"></div>
								</div>
								<div style="height:6px; background:#1e293b;"><div id="amphpDirectSyncBar" style="height:100%; width:0%; background:linear-gradient(90deg,#2563eb,#22d3ee); transition:width .35s;"></div></div>
								<div id="amphpDirectSyncCards" style="max-height:420px; overflow:auto; padding:10px 12px; display:flex; flex-direction:column; gap:8px;"></div>
							</div>
						</div>

						<!-- v10.99: پل اتصال مستقیم ووکامرس از پنل ادمین -->
						<div id="amphpWooBridgeCard" style="background:linear-gradient(135deg,#eff6ff 0%,#f0fdf4 100%); border:2px solid #3b82f6; border-radius:14px; padding:20px 22px; margin-bottom:24px;">
							<div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:12px; margin-bottom:12px;">
								<div>
									<h4 style="margin:0 0 6px; font-size:1.05rem; font-weight:900; color:#1e3a8a;">🔌 اتصال مستقیم ووکامرس (از داخل وردپرس)</h4>
									<p style="margin:0; color:#334155; font-size:0.88rem; line-height:1.7; max-width:640px;">
										اسکرپر خارج از وردپرس نمی‌تواند «direct» را اجرا کند. از این بخش اتصال in-process را <strong>تست</strong> و در <code>connections.json</code> با <code>sync_mode=direct</code> <strong>فعال</strong> کنید.
									</p>
								</div>
								<span class="field-badge <?php echo $woo_direct_ready ? 'field-badge-green' : 'field-badge-blue'; ?>" id="amphpWooBridgeBadge">
									<?php echo $woo_direct_ready ? 'آماده · direct' : ( $woo_has_wc ? 'WC هست · نیاز به فعال‌سازی' : 'ووکامرس نیست' ); ?>
								</span>
							</div>
							<div style="display:grid; grid-template-columns:repeat(auto-fit,minmax(160px,1fr)); gap:10px; margin-bottom:14px; font-size:0.84rem;">
								<div style="background:#fff; border:1px solid #e2e8f0; border-radius:10px; padding:10px 12px;">
									<div style="color:#64748b; font-weight:700;">WooCommerce</div>
									<div style="font-weight:900; color:<?php echo $woo_has_wc ? '#059669' : '#dc2626'; ?>;">
										<?php echo $woo_has_wc ? ( 'فعال' . ( defined( 'WC_VERSION' ) ? ' · ' . esc_html( WC_VERSION ) : '' ) ) : 'غیرفعال / نصب‌نشده'; ?>
									</div>
								</div>
								<div style="background:#fff; border:1px solid #e2e8f0; border-radius:10px; padding:10px 12px;">
									<div style="color:#64748b; font-weight:700;">sync_mode</div>
									<div style="font-weight:900; color:#0f172a;" id="amphpWooSyncModeLabel"><?php echo esc_html( $woo_sync_mode !== '' ? $woo_sync_mode : 'api' ); ?></div>
								</div>
								<div style="background:#fff; border:1px solid #e2e8f0; border-radius:10px; padding:10px 12px;">
									<div style="color:#64748b; font-weight:700;">enabled</div>
									<div style="font-weight:900; color:<?php echo $woo_enabled ? '#059669' : '#b45309'; ?>;" id="amphpWooEnabledLabel"><?php echo $woo_enabled ? 'بله' : 'خیر'; ?></div>
								</div>
								<div style="background:#fff; border:1px solid #e2e8f0; border-radius:10px; padding:10px 12px;">
									<div style="color:#64748b; font-weight:700;">store_url</div>
									<div style="font-weight:800; color:#0f172a; direction:ltr; text-align:right; word-break:break-all;" id="amphpWooStoreLabel"><?php echo esc_html( $woo_store !== '' ? $woo_store : '—' ); ?></div>
								</div>
							</div>
							<div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap; margin-bottom:10px;">
								<label style="font-size:0.85rem; font-weight:700; color:#334155;">fallback:
									<select id="amphpWooFallback" style="margin-right:6px; font-weight:700;">
										<option value="direct_then_api" selected>direct_then_api</option>
										<option value="api_then_direct">api_then_direct</option>
										<option value="none">none</option>
									</select>
								</label>
								<button type="button" id="btnTestWooDirect" class="button button-secondary" style="font-weight:800; border-color:#059669; color:#059669;">
									🧪 تست اتصال مستقیم
								</button>
								<button type="button" id="btnEnableWooDirect" class="button button-primary" style="font-weight:800; background:#2563eb; border:none;">
									⚡ فعال‌سازی اتصال مستقیم
								</button>
								<span id="amphpWooBridgeStatus" style="font-size:0.88rem; font-weight:700;"></span>
							</div>
							<pre id="amphpWooBridgeReport" style="display:none; margin:8px 0 0; max-height:280px; overflow:auto; background:#0f172a; color:#e2e8f0; border-radius:10px; padding:12px 14px; font-size:0.78rem; line-height:1.55; direction:ltr; text-align:left; white-space:pre-wrap; word-break:break-word;"></pre>
						</div>
						</div>
					</div>
				
<!-- v13.3.33 / v10.115: جدول مقایسه نظیر‌به‌نظیر در پنل افزونه -->
				<div class="admin-card" id="amphpSyncMatrixCard" style="margin-top:18px;background:linear-gradient(135deg,#0f172a,#1e1b4b);border:2px solid #7c3aed;border-radius:14px;padding:0;overflow:hidden;">
					<div class="admin-card-header" style="background:transparent;border-bottom:1px solid #4c1d95;padding:14px 18px;">
						<h3 style="color:#e9d5ff;margin:0;"><span>📊</span> جدول مقایسهٔ نظیر‌به‌نظیر</h3>
						<span class="field-badge field-badge-blue" id="amphpSmBadge">پروفایل × WC × غرفه‌ها</span>
					</div>
					<div style="padding:16px 18px;">
						<p style="margin:0 0 12px;color:#c4b5fd;font-size:0.86rem;line-height:1.75;">
							ساخت <b>کاملاً سرورساید</b> است — مناسب کاتالوگ بزرگ.
							وقتی اتصال مستقیم ووکامرس فعال باشد، محصولات WC از <b>دیتابیس محلی</b> خوانده می‌شوند (خیلی سریع‌تر از REST API). از باسلام فقط محصولات <b>فعال و قابل‌مشاهده برای مشتری</b> می‌آید. «🔧 اصلاح مغایرت‌ها»: قیمت + ارسال missing + حذف/بایگانی extra — سرورساید؛ دو ردیف گزارش به انتهای جدول.
							نتیجه در فایل سرور ذخیره می‌شود؛ این صفحه فقط صفحه‌بندی می‌خواند.
						</p>
						<div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px;align-items:center;">
							<button type="button" class="button button-primary" id="amphpSmStart" style="font-weight:800;background:#7c3aed;border:none;">🚀 ساخت روی سرور</button>
							<button type="button" class="button" id="amphpSmLoad" style="font-weight:800;border-color:#06b6d4;color:#0e7490;">📖 خواندن نتیجه</button>
							<button type="button" class="button" id="amphpSmFix" style="font-weight:800;background:#16a34a;border:none;color:#fff;">🔧 اصلاح مغایرت‌ها</button>
							<button type="button" class="button" id="amphpSmFixWoo" style="font-weight:700;font-size:12px;">فقط WC</button>
							<button type="button" class="button" id="amphpSmFixBsl" style="font-weight:700;font-size:12px;">فقط غرفه‌ها</button>
							<button type="button" class="button" id="amphpSmFixStop" style="font-weight:700;font-size:12px;color:#b91c1c;display:none;">⏹ توقف</button>
							<span id="amphpSmHint" style="font-size:0.82rem;font-weight:700;color:#a5b4fc;"></span>
						</div>
						<div id="amphpSmJobBar" style="display:none;margin-bottom:12px;padding:10px 12px;background:#0f172a;border:1px solid #334155;border-radius:10px;">
							<div style="display:flex;justify-content:space-between;font-size:0.82rem;color:#e2e8f0;margin-bottom:6px;">
								<span id="amphpSmJobLabel">در حال ساخت…</span><span id="amphpSmJobPct">0٪</span>
							</div>
							<div style="height:8px;background:#1e293b;border-radius:99px;overflow:hidden;">
								<div id="amphpSmJobFill" style="height:100%;width:0%;background:linear-gradient(90deg,#7c3aed,#2563eb);transition:width .3s;"></div>
							</div>
							<div id="amphpSmJobLog" style="margin-top:8px;max-height:240px;overflow:auto;font-size:0.78rem;color:#e2e8f0;line-height:1.7;font-family:ui-monospace,Tahoma,sans-serif;"></div>
							<div id="amphpSmFixBanner" style="display:none;margin-top:8px;padding:8px 10px;background:#14532d33;border:1px solid #22c55e55;border-radius:8px;font-size:0.8rem;color:#bbf7d0;"></div>
				<div id="amphpSmFixReport" style="display:none;margin:8px 0;padding:12px 14px;background:linear-gradient(135deg,#0f172a,#14532d44);border:1px solid #34d39966;border-radius:10px;color:#e2e8f0"></div>
						</div>
						<div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:10px;align-items:center;">
							<input type="search" id="amphpSmQ" placeholder="جستجوی عنوان…" style="flex:1;min-width:140px;font-size:13px;padding:6px 10px;border-radius:8px;border:1px solid #475569;background:#0f172a;color:#e2e8f0;">
							<select id="amphpSmPer" style="max-width:120px;font-size:13px;padding:6px;border-radius:8px;border:1px solid #475569;background:#0f172a;color:#e2e8f0;">
								<option value="25">۲۵ / صفحه</option>
								<option value="50" selected>۵۰ / صفحه</option>
								<option value="100">۱۰۰ / صفحه</option>
								<option value="200">۲۰۰ / صفحه</option>
							</select>
							<label style="font-size:0.8rem;color:#cbd5e1;display:flex;gap:4px;align-items:center;cursor:pointer;"><input type="checkbox" id="amphpSmOnlyMis"> فقط مغایرت</label>
							<label style="font-size:0.8rem;color:#cbd5e1;display:flex;gap:4px;align-items:center;cursor:pointer;"><input type="checkbox" id="amphpSmOnlyMiss"> فقط ناقص</label>
							<label style="font-size:0.8rem;color:#cbd5e1;display:flex;gap:4px;align-items:center;cursor:pointer;"><input type="checkbox" id="amphpSmOnlyDup"> فقط تکراری</label>
							<button type="button" class="button" id="amphpSmFilter" style="font-weight:700;">اعمال فیلتر</button>
						</div>
						<div id="amphpSmSummary" style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px;font-size:0.8rem;"></div>
						<div id="amphpSmMeta" style="font-size:0.78rem;color:#94a3b8;margin-bottom:8px;"></div>
						<div style="overflow:auto;max-height:min(70vh,560px);border:1px solid #334155;border-radius:10px;background:#0f172a;">
							<table id="amphpSmTable" style="width:100%;border-collapse:collapse;font-size:0.78rem;min-width:680px;color:#e2e8f0;">
								<thead style="position:sticky;top:0;background:#1e293b;z-index:2;">
									<tr id="amphpSmHead"></tr>
								</thead>
								<tbody id="amphpSmBody">
									<tr><td style="padding:18px;color:#64748b;text-align:center;">برای شروع «ساخت روی سرور» یا «خواندن نتیجه» را بزنید</td></tr>
								</tbody>
							</table>
						</div>
						<div id="amphpSmPager" style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:center;margin-top:12px;"></div>
					</div>
				</div>

				
				</div>


				<!-- ================= TAB 7: CHAT LOGS & HISTORY ================= -->
				<div id="tab-logs" class="scraper-tab-panel">
					<div class="admin-card">
						<div class="admin-card-header">
							<h3><span>📋</span> گزارش و تاریخچه آخرین پیام‌های دریافتی از مشتریان</h3>
							<span class="field-badge field-badge-blue"><?php echo count( $chat_logs ); ?> پیام ثبت‌شده</span>
						</div>

						<?php if ( empty( $chat_logs ) ) : ?>
							<p style="color:#94a3b8; text-align:center; padding:30px 10px;">هنوز پیامی از طرف مشتریان در چت آنلاین ثبت نشده است.</p>
						<?php else : ?>
							<table class="wp-list-table widefat fixed striped" style="border-radius:10px; overflow:hidden;">
								<thead>
									<tr>
										<th style="width:120px; font-weight:800;">زمان</th>
										<th style="width:130px; font-weight:800;">نام مشتری</th>
										<th style="width:120px; font-weight:800;">تماس</th>
										<th style="width:140px; font-weight:800;">ایمیل / موضوع</th>
										<th style="font-weight:800;">متن پیام مشتری</th>
										<th style="font-weight:800;">پاسخ هوش مصنوعی</th>
										<th style="width:120px; font-weight:800;">وضعیت</th>
									</tr>
								</thead>
								<tbody>
									<?php foreach ( array_slice( $chat_logs, 0, 20 ) as $log ) : ?>
										<tr>
											<td style="font-size:0.8rem; color:#64748b;"><?php echo esc_html( $log['time'] ?? '—' ); ?></td>
											<td><strong><?php echo esc_html( $log['name'] ?? '—' ); ?></strong></td>
											<td dir="ltr" style="text-align:right;">
												<?php if ( ! empty( $log['phone'] ) ) : ?>
													<a href="tel:<?php echo esc_attr( $log['phone'] ); ?>" style="font-weight:700; color:#2563eb;"><?php echo esc_html( $log['phone'] ); ?></a>
												<?php else : ?>
													<span style="color:#94a3b8;">—</span>
												<?php endif; ?>
											</td>
											<td style="font-size:0.82rem;">
												<?php if ( ! empty( $log['email'] ) ) : ?>
													<div>📧 <?php echo esc_html( $log['email'] ); ?></div>
												<?php endif; ?>
												<?php if ( ! empty( $log['subject'] ) ) : ?>
													<div>📌 <?php echo esc_html( $log['subject'] ); ?></div>
												<?php endif; ?>
											</td>
											<td style="font-size:0.88rem; line-height:1.5;"><?php echo esc_html( $log['message'] ?? '—' ); ?></td>
											<td style="font-size:0.82rem; color:#7c3aed; line-height:1.4;">
												<?php echo ! empty( $log['ai_reply'] ) ? '🤖 ' . esc_html( mb_substr( $log['ai_reply'], 0, 90 ) ) . '...' : '<span style="color:#94a3b8;">بدون هوش مصنوعی</span>'; ?>
											</td>
											<td>
												<?php if ( ! empty( $log['sent_ok'] ) ) : ?>
													<span style="color:#16a34a; font-weight:800; font-size:0.8rem;">✅ ارسال شد</span>
												<?php else : ?>
													<span style="color:#d97706; font-weight:800; font-size:0.8rem;">⚠️ ثبت در سیستم</span>
												<?php endif; ?>
											</td>
										</tr>
									<?php endforeach; ?>
								</tbody>
							</table>
						<?php endif; ?>
					</div>
				</div>

				<!-- Compact Responsive Save Settings Bar -->
				<div class="scraper-save-bar" style="background:#ffffff; border:1px solid #cbd5e1; border-radius:12px; padding:14px 20px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px; margin-top:24px; box-shadow:0 4px 14px rgba(0,0,0,0.03); max-width:100%; box-sizing:border-box;">
					<div style="font-size:0.88rem; color:#475569; font-weight:700;">
						💡 کلیه تغییرات در هر یک از ۷ زبانه با زدن کلید زیر ذخیره می‌شوند.
					</div>
					<button type="submit" name="scraper_shop_save" class="button button-primary scraper-save-btn" style="background:#2563eb; border-color:#2563eb; font-weight:800; padding:8px 24px; font-size:0.95rem; border-radius:8px; cursor:pointer;">
						💾 ذخیره تغییرات
					</button>
				</div>
			</form>

			<script>
			(function(){
			  // v13.3.32: ذخیرهٔ خودکار تنظیمات + وضعیت
			  var form = document.getElementById('scraperAdminForm');
			  var pill = document.getElementById('amphpAutosavePill');
			  if (!form) return;
			  var timer = null, saving = false, lastPayload = '';
			  var nonce = <?php echo wp_json_encode( wp_create_nonce( 'scraper_shop_admin_nonce' ) ); ?>;
			  function setPill(state, text){
			    if (!pill) return;
			    pill.className = 'scraper-autosave-pill' + (state ? ' is-' + state : '');
			    pill.textContent = text || '';
			  }
			  function collect(){
			    var fd = new FormData(form);
			    fd.set('action', 'scraper_autosave_settings');
			    fd.set('nonce', nonce);
			    // ensure wc fallback hidden is authoritative
			    var h = document.getElementById('amphpWcFbHidden');
			    if (h) fd.set('set_wc_shop_to_fallback', h.value === '1' ? '1' : '0');
			    return fd;
			  }
			  function payloadKey(fd){
			    try {
			      var o = {};
			      fd.forEach(function(v,k){ if (k==='nonce'||k==='action') return; o[k]=String(v); });
			      return JSON.stringify(o);
			    } catch(e) { return String(Date.now()); }
			  }
			  function doSave(force){
			    if (saving) return;
			    var fd = collect();
			    var key = payloadKey(fd);
			    if (!force && key === lastPayload) {
			      setPill('', '✓ همگام');
			      return;
			    }
			    saving = true;
			    setPill('saving', '⏳ در حال ذخیره…');
			    fetch((window.ajaxurl || <?php echo wp_json_encode( admin_url( 'admin-ajax.php' ) ); ?>), {
			      method: 'POST',
			      body: fd,
			      credentials: 'same-origin'
			    }).then(function(r){ return r.json(); }).then(function(d){
			      saving = false;
			      if (d && d.success) {
			        lastPayload = key;
			        var t = (d.data && d.data.saved_at) ? d.data.saved_at : '';
			        setPill('saved', '✓ ذخیره شد' + (t ? ' ' + t : ''));
			      } else {
			        var msg = (d && d.data && d.data.message) ? d.data.message : 'خطا در ذخیره';
			        setPill('error', '✗ ' + msg);
			      }
			    }).catch(function(){
			      saving = false;
			      setPill('error', '✗ خطای شبکه');
			    });
			  }
			  function schedule(){
			    setPill('', '… تغییر کرد — ذخیره تا چند ثانیه دیگر');
			    if (timer) clearTimeout(timer);
			    timer = setTimeout(function(){ doSave(false); }, 1200);
			  }
			  form.addEventListener('input', schedule, true);
			  form.addEventListener('change', schedule, true);
			  // buttons for wc fb already update hidden — listen click
			  document.addEventListener('click', function(e){
			    if (e.target && (e.target.id === 'amphpWcFbOnBtn' || e.target.id === 'amphpWcFbOffBtn')) {
			      schedule();
			    }
			  }, true);
			  // initial mark
			  setPill('', '✓ ذخیرهٔ خودکار فعال');
			  // expose
			  window.amphpAdminAutosave = function(){ doSave(true); };
			})();
			</script>

		</div>

		<script>
		jQuery(document).ready(function($){
			// Tab switching logic
			$('#mobileTabSelector').on('change', function(){
				var targetTab = $(this).val();
				$('#scraperAdminTabs .scraper-tab-link[data-tab="' + targetTab + '"]').click();
			});

			
			// Sub-tabs switcher in Tab 6 (فروشگاه)
			$('.shop-subtab-btn').on('click', function() {
				var target = $(this).attr('data-subtab');
				$('.shop-subtab-btn').css({'background':'#f8fafc','color':'#475569','border-color':'#cbd5e1','box-shadow':'none'});
				$(this).css({'background':'#2563eb','color':'#fff','border-color':'#2563eb','box-shadow':'0 4px 12px rgba(37,99,235,0.2)'});
				$('.shop-subtab-panel').hide();
				$('#' + target).fadeIn(200);
				$('#activeShopSubtabInput').val(target);
				try { sessionStorage.setItem('scraper_active_shop_subtab', target); } catch(e){}
			});

			// Restore active subtab on load
			try {
				var storedShopSubtab = sessionStorage.getItem('scraper_active_shop_subtab') || $('#activeShopSubtabInput').val();
				if (storedShopSubtab && $('.shop-subtab-btn[data-subtab="' + storedShopSubtab + '"]').length) {
					$('.shop-subtab-btn[data-subtab="' + storedShopSubtab + '"]').trigger('click');
				}
			} catch(e){}

			// Live Font Preview Updater in Tab 1
			function updateTitleFontPreview() {
				var title = $('#shopTitleInput').val() || 'عنوان فروشگاه';
				var font = $('#shopTitleFontSelect').val() || 'vazirmatn';
				var size = $('#shopTitleSizeSelect').val() || 'normal';
				var weight = $('#shopTitleWeightSelect').val() || '900';

				if (font === 'custom') {
					$('#customFontRow').show();
				} else {
					$('#customFontRow').hide();
				}

				var fontMap = {
					'vazirmatn': "'Vazirmatn', Tahoma, sans-serif",
					'iranyekan': "'IRANYekan', 'IRANYekanX', 'Vazirmatn', Tahoma, sans-serif",
					'dana': "'Dana', 'DanaVF', 'Vazirmatn', Tahoma, sans-serif",
					'yekanbakh': "'YekanBakh', 'Yekan Bakh', 'Vazirmatn', Tahoma, sans-serif",
					'shabnam': "'Shabnam', 'Vazirmatn', Tahoma, sans-serif",
					'sahel': "'Sahel', 'Vazirmatn', Tahoma, sans-serif",
					'iransans': "'IRANSans', 'IRANSansX', 'Vazirmatn', Tahoma, sans-serif",
					'morabba': "'Morabba', 'Dana', Tahoma, sans-serif",
					'parastoo': "'Parastoo', 'Sahel', Tahoma, sans-serif",
					'system': "-apple-system, BlinkMacSystemFont, 'Segoe UI', Tahoma, sans-serif",
					'custom': ($('#customFontInput').val() || 'Tahoma') + ", sans-serif"
				};

				var sizeMap = {
					'small': '1.18rem',
					'normal': '1.38rem',
					'large': '1.65rem',
					'xlarge': '1.95rem'
				};

				$('#previewTitleText').text(title)
					.css({
						'font-family': fontMap[font] || fontMap['vazirmatn'],
						'font-size': sizeMap[size] || '1.38rem',
						'font-weight': weight
					});
			}

			$('#shopTitleInput, #shopTitleFontSelect, #shopTitleSizeSelect, #shopTitleWeightSelect, #customFontInput').on('input change', updateTitleFontPreview);
			updateTitleFontPreview();

			// Reset Analytics AJAX
			$('#btnResetAnalytics').on('click', function() {
				if (!confirm('آیا از بازنشانی کامل آمار و نمودارهای فروشگاه اطمینان دارید؟')) return;
				var $btn = $(this);
				$btn.prop('disabled', true).text('در حال بازنشانی...');
				$.post(ajaxurl, {
					action: 'scraper_reset_analytics',
					nonce: '<?php echo esc_js( wp_create_nonce( "scraper_shop_admin_nonce" ) ); ?>'
				}, function(res) {
					if (res.success) {
						alert('✅ ' + (res.data.message || 'آمار با موفقیت بازنشانی شد. صفحه تازه‌سازی می‌شود.'));
						window.location.reload();
					} else {
						alert('❌ خطا در بازنشانی آمار: ' + (res.data || 'خطای ناشناخته'));
						$btn.prop('disabled', false).text('🗑️ بازنشانی آمار');
					}
				}).fail(function() {
					alert('❌ خطای ارتباط با سرور.');
					$btn.prop('disabled', false).text('🗑️ بازنشانی آمار');
				});
			});

$('#scraperAdminTabs .scraper-tab-link').on('click', function(e){
				e.preventDefault();
				var tabId = $(this).attr('data-tab');
				$('#scraperAdminTabs .scraper-tab-link').removeClass('active');
				$(this).addClass('active');
				$('.scraper-tab-panel').removeClass('active');
				$('#' + tabId).addClass('active');

				$('#mobileTabSelector').val(tabId);
				try {
					sessionStorage.setItem('scraper_active_tab', tabId);
				} catch(err){}
			});

			// Restore tab from session
			try {
				var savedTab = sessionStorage.getItem('scraper_active_tab');
				if (savedTab && $('#' + savedTab).length) {
					$('#scraperAdminTabs .scraper-tab-link[data-tab="' + savedTab + '"]').click();
				}
			} catch(err){}

			// ================= CARD DROPDOWN THEME SELECTOR =================
			var themesCatalog = {
				'royal-blue': {
					name: '۱. آبی رویال و کریستالی',
					title: 'آبی رویال و کریستالی',
					badge: 'پیش‌فرض رسمی',
					hdr_bg: 'linear-gradient(135deg, #1e3a8a, #2563eb)',
					body_bg: '#f8fafc',
					user_bg: 'linear-gradient(135deg, #2563eb, #1d4ed8)',
					user_c: '#ffffff',
					ai_bg: '#ffffff',
					ai_b: '#e2e8f0',
					ai_c: '#0f172a',
					adm_bg: '#ecfdf5',
					adm_b: '#a7f3d0',
					adm_c: '#065f46',
					dots: ['#1e3a8a', '#2563eb', '#60a5fa']
				},
				'cyberpunk-dark': {
					name: '۲. دارک نئونی و بنفش',
					title: 'دارک نئونی و بنفش سایبرپانک',
					badge: 'OLED Dark Mode',
					hdr_bg: 'linear-gradient(135deg, #090514, #2e1065)',
					body_bg: '#0f172a',
					user_bg: 'linear-gradient(135deg, #7c3aed, #a855f7)',
					user_c: '#ffffff',
					ai_bg: '#1e293b',
					ai_b: '#475569',
					ai_c: '#f1f5f9',
					adm_bg: '#064e3b',
					adm_b: '#10b981',
					adm_c: '#a7f3d0',
					dots: ['#090514', '#7c3aed', '#a855f7']
				},
				'emerald-whatsapp': {
					name: '۳. سبز زمردی و واتساپی',
					title: 'سبز زمردی و واتساپی',
					badge: 'پیام‌رسان محبوب',
					hdr_bg: 'linear-gradient(135deg, #064e3b, #059669)',
					body_bg: '#efeae2',
					user_bg: '#d9fdd3',
					user_c: '#111827',
					ai_bg: '#ffffff',
					ai_b: '#e5e7eb',
					ai_c: '#111827',
					adm_bg: '#e0f2fe',
					adm_b: '#bae6fd',
					adm_c: '#075985',
					dots: ['#064e3b', '#059669', '#25D366']
				},
				'magenta-rose': {
					name: '۴. صورتی نئونی و سرخابی',
					title: 'صورتی نئونی و سرخابی لوکس',
					badge: 'بیوتی و فشن',
					hdr_bg: 'linear-gradient(135deg, #831843, #db2777)',
					body_bg: '#fff1f2',
					user_bg: 'linear-gradient(135deg, #db2777, #f43f5e)',
					user_c: '#ffffff',
					ai_bg: '#ffffff',
					ai_b: '#fecdd3',
					ai_c: '#881337',
					adm_bg: '#f0fdf4',
					adm_b: '#bbf7d0',
					adm_c: '#166534',
					dots: ['#831843', '#db2777', '#fb7185']
				},
				'gold-vip': {
					name: '۵. مشکی طلایی VIP',
					title: 'مشکی طلایی VIP لاکچری',
					badge: 'طلا و اکسسوری VIP',
					hdr_bg: 'linear-gradient(135deg, #09090b, #1c1917)',
					body_bg: '#18181b',
					user_bg: 'linear-gradient(135deg, #b45309, #d97706)',
					user_c: '#ffffff',
					ai_bg: '#27272a',
					ai_b: '#78350f',
					ai_c: '#fef3c7',
					adm_bg: '#292524',
					adm_b: '#f59e0b',
					adm_c: '#fef9c3',
					dots: ['#09090b', '#d97706', '#fbbf24']
				},
				'minimal-slate': {
					name: '۶. مینیمال خنثی و تمیز',
					title: 'مینیمال خنثی و تمیز',
					badge: 'طراحی اسکاندیناوی',
					hdr_bg: 'linear-gradient(135deg, #1e293b, #334155)',
					body_bg: '#f8fafc',
					user_bg: '#334155',
					user_c: '#ffffff',
					ai_bg: '#ffffff',
					ai_b: '#cbd5e1',
					ai_c: '#0f172a',
					adm_bg: '#f1f5f9',
					adm_b: '#94a3b8',
					adm_c: '#0f172a',
					dots: ['#1e293b', '#475569', '#94a3b8']
				},
				'aurora-gradient': {
					name: '۷. گرادینت شفق قطبی',
					title: 'گرادینت شفق قطبی',
					badge: 'ارغوانی و فیروزه‌ای',
					hdr_bg: 'linear-gradient(135deg, #4338ca, #06b6d4)',
					body_bg: '#f5f3ff',
					user_bg: 'linear-gradient(135deg, #4f46e5, #06b6d4)',
					user_c: '#ffffff',
					ai_bg: '#ffffff',
					ai_b: '#c7d2fe',
					ai_c: '#312e81',
					adm_bg: '#ecfeff',
					adm_b: '#a5f3fc',
					adm_c: '#164e63',
					dots: ['#4338ca', '#6366f1', '#06b6d4']
				},
				'sunset-coral': {
					name: '۸. غروب آفتاب کالیفرنیا',
					title: 'غروب آفتاب کالیفرنیا',
					badge: 'مرجانی و صمیمی',
					hdr_bg: 'linear-gradient(135deg, #9a3412, #ea580c)',
					body_bg: '#fff7ed',
					user_bg: 'linear-gradient(135deg, #f97316, #ea580c)',
					user_c: '#ffffff',
					ai_bg: '#ffffff',
					ai_b: '#fed7aa',
					ai_c: '#7c2d12',
					adm_bg: '#fef2f2',
					adm_b: '#fecaca',
					adm_c: '#991b1b',
					dots: ['#9a3412', '#ea580c', '#fb923c']
				},
				'telegram-ocean': {
					name: '۹. چت تلگرامی اقیانوسی',
					title: 'چت تلگرامی اقیانوسی',
					badge: 'آبی تلگرامی',
					hdr_bg: 'linear-gradient(135deg, #0369a1, #0284c7)',
					body_bg: '#f0f9ff',
					user_bg: '#e0f2fe',
					user_c: '#0369a1',
					ai_bg: '#ffffff',
					ai_b: '#bae6fd',
					ai_c: '#0c4a6e',
					adm_bg: '#f0fdf4',
					adm_b: '#bbf7d0',
					adm_c: '#14532d',
					dots: ['#0369a1', '#0284c7', '#38bdf8']
				},
				'warm-caramel': {
					name: '۱۰. شکلاتی و کاراملی',
					title: 'شکلاتی و کاراملی کافه‌ای',
					badge: 'گرم و نوستالژیک',
					hdr_bg: 'linear-gradient(135deg, #451a03, #92400e)',
					body_bg: '#fffbeb',
					user_bg: 'linear-gradient(135deg, #b45309, #92400e)',
					user_c: '#ffffff',
					ai_bg: '#ffffff',
					ai_b: '#fde68a',
					ai_c: '#78350f',
					adm_bg: '#fef3c7',
					adm_b: '#f59e0b',
					adm_c: '#78350f',
					dots: ['#451a03', '#92400e', '#f59e0b']
				},
				'mint-pastel': {
					name: '۱۱. نعنایی و فیروزه‌ای',
					title: 'نعنایی و فیروزه‌ای پاستلی',
					badge: 'آرامش‌بخش و سلامت',
					hdr_bg: 'linear-gradient(135deg, #115e59, #0d9488)',
					body_bg: '#f0fdfa',
					user_bg: 'linear-gradient(135deg, #0d9488, #14b8a6)',
					user_c: '#ffffff',
					ai_bg: '#ffffff',
					ai_b: '#ccfbf1',
					ai_c: '#134e4a',
					adm_bg: '#ecfdf5',
					adm_b: '#a7f3d0',
					adm_c: '#065f46',
					dots: ['#115e59', '#0d9488', '#2dd4bf']
				},
				'frosted-glass': {
					name: '۱۲. شیشه‌ای گلس‌مورفیسم',
					title: 'شیشه‌ای نیمه‌شفاف گلس‌مورفیسم',
					badge: 'کریستالی شفاف ۲۰۲۶',
					hdr_bg: 'linear-gradient(135deg, #1e293b, #2563eb)',
					body_bg: '#f1f5f9',
					user_bg: 'linear-gradient(135deg, #2563eb, #3b82f6)',
					user_c: '#ffffff',
					ai_bg: '#ffffff',
					ai_b: '#cbd5e1',
					ai_c: '#0f172a',
					adm_bg: '#ecfdf5',
					adm_b: '#a7f3d0',
					adm_c: '#065f46',
					dots: ['#1e293b', '#2563eb', '#cbd5e1']
				}
			};

			function applyThemeSelection(themeSlug) {
				var info = themesCatalog[themeSlug] || themesCatalog['royal-blue'];

				// Update select
				$('#chat_theme_selector').val(themeSlug);

				// Update Trigger Button
				$('#themeActiveTitle').text(info.title || info.name);
				$('#themeActiveBadge').text(info.badge);

				var dotsHtml = '';
				info.dots.forEach(function(d){
					dotsHtml += '<span style="width:14px; height:14px; border-radius:50%; background:' + d + '; display:inline-block;"></span>';
				});
				$('#themeActiveDots').html(dotsHtml);

				// Update active class in menu
				$('.theme-menu-card-item').removeClass('active').css('background', 'transparent');
				$('.theme-menu-card-item[data-theme="' + themeSlug + '"]').addClass('active').css('background', '#eff6ff');

				// Update Live Mockup Preview Card
				$('#mockHdr').css('background', info.hdr_bg);
				$('#mockBody').css('background', info.body_bg);
				$('#mockUserBubble').css({
					background: info.user_bg,
					color: info.user_c
				});
				$('#mockAiBubble').css({
					background: info.ai_bg,
					borderColor: info.ai_b,
					color: info.ai_c
				});
				$('#mockAdminBubble').css({
					background: info.adm_bg,
					borderColor: info.adm_b,
					color: info.adm_c
				});
				$('#mockPaletteDots').html(dotsHtml);
			}

			// Toggle theme card dropdown
			$('#themeCardDropdownBtn').on('click', function(e){
				e.stopPropagation();
				var $menu = $('#themeCardDropdownMenu');
				var isOpen = $menu.is(':visible');
				$menu.toggle(!isOpen);
				$('#themeDropdownArrow').css('transform', isOpen ? 'rotate(0deg)' : 'rotate(180deg)');
			});

			// Select theme item from dropdown
			$(document).on('click', '.theme-menu-card-item', function(e){
				e.stopPropagation();
				var slug = $(this).attr('data-theme');
				applyThemeSelection(slug);
				$('#themeCardDropdownMenu').hide();
				$('#themeDropdownArrow').css('transform', 'rotate(0deg)');
			});

			// Close dropdown when clicking outside
			$(document).on('click', function(e){
				if (!$(e.target).closest('.card-dropdown-wrap').length) {
					$('#themeCardDropdownMenu').hide();
					$('#themeDropdownArrow').css('transform', 'rotate(0deg)');
				}
			});

			// Initialize theme preview on load
			var initialTheme = $('#chat_theme_selector').val() || 'royal-blue';
			applyThemeSelection(initialTheme);

			// ================= SUPPORT DESK INTERACTION =================
			var activeThreadData = null;

			function escapeHtml(text) {
				if (!text) return '';
				return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
			}

			function selectThreadItem($item) {
				$('.desk-thread-item').removeClass('active');
				$item.addClass('active');

				var threadId = $item.attr('data-id');
				var threadSession = $item.attr('data-session');
				var name = $item.attr('data-name') || 'مشتری';
				var phone = $item.attr('data-phone') || '';
				var email = $item.attr('data-email') || '';
				var subject = $item.attr('data-subject') || '';
				var status = $item.attr('data-status') || 'pending';

				activeThreadData = {
					id: threadId,
					session: threadSession,
					name: name,
					phone: phone,
					email: email,
					subject: subject,
					status: status,
					element: $item
				};

				// Mobile responsiveness: switch to full conversation view
				if ($(window).width() <= 782) {
					$('.desk-threads-col').addClass('mobile-hide');
					$('#btnDeskBackToList').show();
				}

				// Populate header card
				$('#deskEmptyState').hide();
				$('#deskActiveBox').css('display', 'flex');
				$('#deskHeaderName').text(name);
				$('#deskHeaderPhone').html(phone ? '📱 <strong>' + escapeHtml(phone) + '</strong>' : '');
				$('#deskHeaderEmail').html(email ? '📧 ' + escapeHtml(email) : '');
				$('#deskHeaderSubject').html(subject ? '📌 ' + escapeHtml(subject) : '');

				if (status === 'replied') {
					$('#deskHeaderStatus').css({background: '#ecfdf5', color: '#047857'}).text('✅ پاسخ داده شد');
				} else {
					$('#deskHeaderStatus').css({background: '#fef3c7', color: '#b45309'}).text('⏳ در انتظار پاسخ');
				}

				// Action buttons
				if (phone) {
					$('#deskDirectCallBtn').attr('href', 'tel:' + phone).show();
					var cleanPhone = phone.replace(/[^0-9]/g, '');
					if (cleanPhone.startsWith('0')) cleanPhone = '98' + cleanPhone.substring(1);
					$('#deskDirectWaBtn').attr('href', 'https://wa.me/' + cleanPhone).show();
				} else {
					$('#deskDirectCallBtn').hide();
					$('#deskDirectWaBtn').hide();
				}

				// Fetch full thread history via AJAX
				$('#deskMsgStream').html('<div style="text-align:center; padding:30px; color:#64748b;">در حال دریافت تاریخچه پیام‌ها... ⏳</div>');

				$.ajax({
					url: ajaxurl,
					type: 'POST',
					data: {
						action: 'scraper_admin_get_thread',
						nonce: '<?php echo esc_js( wp_create_nonce( 'scraper_shop_admin_nonce' ) ); ?>',
						thread_id: threadId
					},
					success: function(res){
						if (res.success && res.data && res.data.thread) {
							renderDeskStream(res.data.thread.messages || []);
						} else {
							$('#deskMsgStream').html('<div style="color:#dc2626; text-align:center; padding:20px;">خطا در بارگذاری پیام‌ها.</div>');
						}
					},
					error: function(){
						$('#deskMsgStream').html('<div style="color:#dc2626; text-align:center; padding:20px;">خطای ارتباط با سرور.</div>');
					}
				});

				$('#deskReplyInput').focus();
			}

			function renderDeskStream(messages) {
				var $stream = $('#deskMsgStream');
				$stream.empty();

				if (!messages || messages.length === 0) {
					$stream.html('<div style="text-align:center; padding:30px; color:#94a3b8;">هنوز پیامی در این گفتگو وجود ندارد.</div>');
					return;
				}

				messages.forEach(function(msg){
					var $b = $('<div>').addClass('desk-bubble');
					var timeStr = msg.time || '';

					if (msg.sender === 'customer') {
						$b.addClass('customer');
						$b.html('<div style="font-size:0.75rem; font-weight:800; color:#2563eb; margin-bottom:3px;">👤 ' + escapeHtml(msg.sender_name || 'مشتری') + '</div><div>' + escapeHtml(msg.text) + '</div><div style="font-size:0.68rem; color:#94a3b8; margin-top:4px; text-align:left; direction:ltr;">' + escapeHtml(timeStr) + '</div>');
					} else if (msg.sender === 'ai') {
						$b.addClass('ai');
						$b.html('<div style="font-size:0.75rem; font-weight:800; color:#7c3aed; margin-bottom:3px;">🤖 ' + escapeHtml(msg.sender_name || 'پشتیبان هوشمند') + '</div><div>' + escapeHtml(msg.text).replace(/\n/g, '<br>') + '</div><div style="font-size:0.68rem; color:#94a3b8; margin-top:4px; text-align:left; direction:ltr;">' + escapeHtml(timeStr) + '</div>');
					} else if (msg.sender === 'admin') {
						$b.addClass('admin');
						$b.html('<div style="font-size:0.75rem; font-weight:800; color:#fef08a; margin-bottom:3px;">👨‍💼 ' + escapeHtml(msg.sender_name || 'مدیریت فروشگاه (پاسخ شما)') + '</div><div>' + escapeHtml(msg.text).replace(/\n/g, '<br>') + '</div><div style="font-size:0.68rem; opacity:0.8; margin-top:4px; text-align:left; direction:ltr;">' + escapeHtml(timeStr) + '</div>');
					}

					$stream.append($b);
				});

				$stream.scrollTop($stream[0].scrollHeight);
			}

			// Click thread item
			$(document).on('click', '.desk-thread-item', function(){
				selectThreadItem($(this));
			});

			// Mobile back button to list
			$('#btnDeskBackToList').on('click', function(){
				$('.desk-threads-col').removeClass('mobile-hide');
				$('#btnDeskBackToList').hide();
			});

			// Canned response quick insert
			$(document).on('click', '.desk-canned-chip', function(){
				var text = $(this).attr('data-text');
				var cur = $('#deskReplyInput').val();
				if (cur) {
					$('#deskReplyInput').val(cur + ' ' + text);
				} else {
					$('#deskReplyInput').val(text);
				}
				$('#deskReplyInput').focus();
			});

			// Send Admin Reply via AJAX
			$('#deskSendReplyBtn').on('click', function(){
				if (!activeThreadData || !activeThreadData.id) {
					alert('لطفاً ابتدا یک گفتگو را انتخاب نمایید.');
					return;
				}

				var replyText = $('#deskReplyInput').val().trim();
				if (!replyText) {
					alert('لطفاً متن پاسخ را بنویسید.');
					$('#deskReplyInput').focus();
					return;
				}

				var $btn = $(this);
				var $feedback = $('#deskReplyFeedback');
				$btn.prop('disabled', true).text('در حال ارسال... ⏳');
				$feedback.html('<span style="color:#2563eb;">ارسال پاسخ به چت مشتری...</span>');

				$.ajax({
					url: ajaxurl,
					type: 'POST',
					data: {
						action: 'scraper_admin_send_chat_reply',
						nonce: '<?php echo esc_js( wp_create_nonce( 'scraper_shop_admin_nonce' ) ); ?>',
						thread_id: activeThreadData.id,
						reply_text: replyText
					},
					success: function(res){
						$btn.prop('disabled', false).text('ارسال پاسخ 🚀');
						if (res.success && res.data && res.data.thread) {
							$('#deskReplyInput').val('');
							$feedback.html('<span style="color:#059669;">✅ پاسخ ارسال شد و بلافاصله در چت مشتری نمایش داده شد.</span>');
							setTimeout(function(){ $feedback.empty(); }, 4000);

							// Update stream
							renderDeskStream(res.data.thread.messages || []);

							// Update thread item in list
							if (activeThreadData.element) {
								activeThreadData.element.attr('data-status', 'replied').removeClass('unread');
								activeThreadData.element.find('span:contains("نیاز به پاسخ")')
									.css({background:'#ecfdf5', color:'#047857'})
									.text('✅ پاسخ داده شد');
							}
							$('#deskHeaderStatus').css({background: '#ecfdf5', color: '#047857'}).text('✅ پاسخ داده شد');
						} else {
							$feedback.html('<span style="color:#dc2626;">❌ ' + (res.data || 'خطا در ارسال پاسخ.') + '</span>');
						}
					},
					error: function(){
						$btn.prop('disabled', false).text('ارسال پاسخ 🚀');
						$feedback.html('<span style="color:#dc2626;">❌ خطای ارتباط با سرور.</span>');
					}
				});
			});

			// Delete Thread Button
			$('#deskDeleteBtn').on('click', function(){
				if (!activeThreadData || !activeThreadData.id) return;
				if (!confirm('آیا از حذف کامل این گفتگو اطمینان دارید؟')) return;

				$.ajax({
					url: ajaxurl,
					type: 'POST',
					data: {
						action: 'scraper_admin_delete_thread',
						nonce: '<?php echo esc_js( wp_create_nonce( 'scraper_shop_admin_nonce' ) ); ?>',
						thread_id: activeThreadData.id
					},
					success: function(res){
						if (res.success) {
							if (activeThreadData.element) {
								activeThreadData.element.slideUp(function(){ $(this).remove(); });
							}
							$('#deskActiveBox').hide();
							$('#deskEmptyState').show();
							activeThreadData = null;
							if ($(window).width() <= 782) {
								$('.desk-threads-col').removeClass('mobile-hide');
								$('#btnDeskBackToList').hide();
							}
						} else {
							alert(res.data || 'خطا در حذف گفتگو.');
						}
					}
				});
			});

			// Search input filter
			$('#deskSearchInput').on('input', function(){
				var q = $(this).val().toLowerCase().trim();
				$('.desk-thread-item').each(function(){
					var name = ($(this).attr('data-name') || '').toLowerCase();
					var phone = ($(this).attr('data-phone') || '').toLowerCase();
					var text = $(this).text().toLowerCase();
					if (!q || name.indexOf(q) > -1 || phone.indexOf(q) > -1 || text.indexOf(q) > -1) {
						$(this).show();
					} else {
						$(this).hide();
					}
				});
			});

			// Filter buttons (all / pending / replied)
			$('.desk-filter-btn').on('click', function(){
				$('.desk-filter-btn').removeClass('active').css({background:'#ffffff', color:'#334155'});
				$(this).addClass('active').css({background:'#2563eb', color:'#ffffff'});
				var filter = $(this).attr('data-filter');

				$('.desk-thread-item').each(function(){
					var st = $(this).attr('data-status') || 'pending';
					if (filter === 'all') {
						$(this).show();
					} else if (filter === 'pending' && st === 'pending') {
						$(this).show();
					} else if (filter === 'replied' && st === 'replied') {
						$(this).show();
					} else {
						$(this).hide();
					}
				});
			});

						function updateDualStateUI() {
				var hasTakeover = $('#chkStoreTakeover').is(':checked');
				var catSrc = $('input[name="catalog_source"]:checked').val() || 'scraper';
				var $box = $('#boxDualStateIndicator');
				var $title = $('#dualStateTitle');
				var $desc = $('#dualStateDesc');
				$('#labelStoreTakeover').css('border-color', hasTakeover ? '#2563eb' : '#cbd5e1');
				$('#labelCatalogSource').css('border-color', catSrc === 'merge' ? '#7c3aed' : (catSrc === 'woocommerce' ? '#2563eb' : '#10b981'));
				$('#mergePreferBox').toggle(catSrc === 'merge');
				$('#chkScrapedProducts').prop('checked', catSrc !== 'woocommerce');
				var themeTxt = hasTakeover ? 'ویترین و هدر اختصاصی React' : 'قالب و هدر اصلی وردپرس';
				if (catSrc === 'merge') {
					$box.css({background: '#f5f3ff', borderColor: '#7c3aed'});
					$title.css('color', '#6d28d9').html('🔀 ' + themeTxt + ' + ادغام کاتالوگ');
					$desc.html('محصولات پروفایل‌های اسکرپر و کالاهای publish ووکامرس با هم در ویترین می‌آیند. تکراری‌ها طبق «اولویت ادغام» مدیریت می‌شوند.');
				} else if (catSrc === 'woocommerce') {
					$box.css({background: hasTakeover ? '#eff6ff' : '#f8fafc', borderColor: '#2563eb'});
					$title.css('color', '#1d4ed8').html('🛒 ' + themeTxt + ' + محصولات ووکامرس');
					$desc.html('کاتالوگ ویترین مستقیماً از دیتابیس ووکامرس خوانده می‌شود.');
				} else {
					$box.css({background: hasTakeover ? '#ecfdf5' : '#fffbeb', borderColor: '#10b981'});
					$title.css('color', '#047857').html('🌟 ' + themeTxt + ' + محصولات اسکرپر');
					$desc.html('محصولات profiles.json اسکرپر در ویترین نمایش می‌یابند. اگر خالی باشد، fallback به ووکامرس.');
				}
			}
			$('#chkStoreTakeover').on('change', updateDualStateUI);
			$('input[name="catalog_source"], input[name="catalog_merge_prefer"]').on('change', updateDualStateUI);
			updateDualStateUI();


			// Quick Preset Questions
			$('.btn-quick-preset').on('click', function(e){
				e.preventDefault();
				var q = $(this).attr('data-msg');
				$('#testAiChatMessage').val(q);
			});

			var adminNonce = '<?php echo esc_js( wp_create_nonce( 'scraper_shop_admin_nonce' ) ); ?>';

			// 1. Live AI Chat Test with Master Model
			$('#btnRunTestAiChat').on('click', function(e){
				e.preventDefault();
				var msg = $('#testAiChatMessage').val().trim();
				if (!msg) {
					alert('لطفاً یک پیام آزمایشی وارد کنید.');
					$('#testAiChatMessage').focus();
					return;
				}

				var $btn = $(this);
				var $box = $('#testAiChatResultBox');
				var $text = $('#testAiResponseText');
				var $badge = $('#testAiModelUsedBadge');
				var $time = $('#testAiTimeBadge');

				$btn.prop('disabled', true).text('در حال پاسخگویی مستر... ⏳');
				$('#testAiCandidatesCompareBox').hide();
				$box.show();
				$text.html('<span style="color:#2563eb;">در حال استعلام از مدل مستر اسکرپر با تحلیل کاتالوگ فروشگاه...</span>');
				$badge.text('مدل مستر');
				$time.text('');

				$.ajax({
					url: ajaxurl,
					type: 'POST',
					timeout: 120000,
					dataType: 'json',
					data: {
						action: 'scraper_test_ai_chat',
						nonce: adminNonce,
						message: msg
					},
					success: function(res){
						$btn.prop('disabled', false).text('🚀 پرسش از مدل مستر (Master AI)');
						if (res && res.success && res.data) {
							$text.text(res.data.reply || '(پاسخ خالی)');
							var meta = 'مدل مستر: ' + (res.data.model || 'هوشمند') + ' (' + (res.data.provider || 'اسکرپر') + ')';
							if (res.data.api_ready === false) meta += ' — ⚠️ کلید API خالی';
							$badge.text(meta);
							$time.text((res.data.took_ms || 0) + ' میلی‌ثانیه');
						} else {
							var err = (res && res.data) ? (typeof res.data === 'string' ? res.data : (res.data.message || JSON.stringify(res.data))) : 'عدم دریافت پاسخ.';
							$text.html('<span style="color:#dc2626;">خطا: ' + err + '</span>');
						}
					},
					error: function(xhr, status, err){
						$btn.prop('disabled', false).text('🚀 پرسش از مدل مستر (Master AI)');
						var body = (xhr && xhr.responseText) ? String(xhr.responseText).replace(/<[^>]+>/g,' ').slice(0, 280) : '';
						var hint = status === 'timeout' ? 'زمان انتظار تمام شد (timeout).' : ('HTTP ' + (xhr && xhr.status ? xhr.status : '?') + ' / ' + (err || status || ''));
						$text.html('<span style="color:#dc2626;">خطای ارتباط با سرور: ' + hint + (body ? ('<br><small style="color:#64748b;direction:ltr;display:block;margin-top:8px;text-align:left;">' + $('<div/>').text(body).html() + '</small>') : '') + '</span>');
					}
				});
			});

			// 2. Candidate Models Comparison & Voting
			var lastCompareCandidates = [];
			var lastCompareMsg = '';

			$('#btnCompareAiCandidates').on('click', function(e){
				e.preventDefault();
				var msg = $('#testAiChatMessage').val().trim();
				if (!msg) {
					alert('لطفاً یک پیام آزمایشی وارد کنید.');
					$('#testAiChatMessage').focus();
					return;
				}

				lastCompareMsg = msg;
				var $btn = $(this);
				var $compareBox = $('#testAiCandidatesCompareBox');
				var $grid = $('#compareCandidatesCardsGrid');

				$btn.prop('disabled', true).text('در حال پرسش از همه کاندیدها... ⏳');
				$('#testAiChatResultBox').hide();
				$compareBox.show();
				$grid.html('<div style="grid-column:1/-1; text-align:center; padding:30px; color:#64748b; font-size:0.95rem;">⏳ در حال فراخوانی موازی مدل‌های کاندید و ارزیابی پاسخ‌ها با هوش مصنوعی اسکرپر...</div>');

				$.ajax({
					url: ajaxurl,
					type: 'POST',
					data: {
						action: 'scraper_compare_ai_candidates',
						nonce: adminNonce,
						message: msg
					},
					success: function(res){
						$btn.prop('disabled', false).text('⚖️ آزمون مقایسه‌ای همه کاندیدها');
						if (res.success && res.data && res.data.candidates && res.data.candidates.length) {
							lastCompareCandidates = res.data.candidates;
							var masterKey = res.data.master || '';
							var html = '';

							res.data.candidates.forEach(function(cand, idx){
								var isM = (cand.key === masterKey || cand.is_master);
								var scorePct = Math.round((cand.score || 0) * 100);

								html += '<div class="candidate-test-card" style="background:#ffffff; border:1.5px solid ' + (isM ? '#fbbf24' : '#e2e8f0') + '; border-radius:12px; padding:16px; display:flex; flex-direction:column; justify-content:space-between; box-shadow:' + (isM ? '0 4px 14px rgba(251,191,36,0.18)' : '0 2px 6px rgba(0,0,0,0.03)') + ';">';
								
								// Card Header
								html += '<div style="border-bottom:1px solid #f1f5f9; padding-bottom:10px; margin-bottom:10px;">';
								html += '<div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px;">';
								html += '<strong style="color:' + (isM ? '#b45309' : '#1e293b') + '; font-size:0.95rem;">' + $('<div>').text(cand.providerName).html() + '</strong>';
								if (isM) {
									html += '<span style="background:#fef3c7; color:#b45309; border:1px solid #fde68a; font-size:0.75rem; font-weight:800; padding:2px 8px; border-radius:8px;">⭐ مدل مستر</span>';
								}
								html += '</div>';
								html += '<div style="color:#64748b; font-size:0.8rem; margin-top:2px;" dir="ltr">' + $('<div>').text(cand.model).html() + ' · <span style="color:#2563eb; font-weight:700;">' + cand.latency + 'ms</span></div>';
								html += '<div style="font-size:0.78rem; color:#059669; font-weight:700; margin-top:3px;">امتیاز موفقیت: ' + scorePct + '٪ (' + cand.wins + ' برد از ' + cand.votes + ' آزمون)</div>';
								html += '</div>';

								// Card Body (Reply)
								html += '<div style="font-size:0.92rem; color:#334155; line-height:1.7; flex:1; margin-bottom:12px; white-space:pre-wrap;">' + $('<div>').text(cand.text).html() + '</div>';

								// Card Footer / Actions
								html += '<div style="display:flex; gap:6px; flex-wrap:wrap; padding-top:10px; border-top:1px solid #f8fafc;">';
								html += '<button type="button" class="button button-small btn-vote-candidate" data-winner="' + $('<div>').text(cand.key).html() + '" style="background:#10b981; color:#fff; border-color:#059669; font-weight:800; border-radius:6px; flex:1;">✓ این پاسخ بهتر بود (ثبت رأی)</button>';
								if (!isM) {
									html += '<button type="button" class="button button-small btn-pin-candidate" data-key="' + $('<div>').text(cand.key).html() + '" style="border-radius:6px;">📌 سنجاق مستر</button>';
								}
								html += '</div>';

								html += '</div>';
							});

							$grid.html(html);
						} else {
							$grid.html('<div style="grid-column:1/-1; color:#dc2626; padding:20px; text-align:center;">خطا: ' + (res.data || 'هیچ پاسخی از کاندیدها دریافت نشد.') + '</div>');
						}
					},
					error: function(){
						$btn.prop('disabled', false).text('⚖️ آزمون مقایسه‌ای همه کاندیدها');
						$grid.html('<div style="grid-column:1/-1; color:#dc2626; padding:20px; text-align:center;">خطای ارتباط با سرور.</div>');
					}
				});
			});

			// 3. Voting for a Candidate
			$(document).on('click', '.btn-vote-candidate', function(e){
				e.preventDefault();
				var $btn = $(this);
				var winnerKey = $btn.attr('data-winner');
				var allKeys = lastCompareCandidates.map(function(c){ return c.key; });

				$btn.prop('disabled', true).text('در حال ثبت رأی... ⏳');

				$.ajax({
					url: ajaxurl,
					type: 'POST',
					data: {
						action: 'scraper_vote_ai_candidate',
						nonce: adminNonce,
						winner: winnerKey,
						task: 'autoreply',
						input: lastCompareMsg,
						candidates: allKeys
					},
					success: function(res){
						if (res.success) {
							alert('✅ ' + (res.data.message || 'رای شما با موفقیت ثبت شد!'));
							location.reload();
						} else {
							alert('خطا در ثبت رای: ' + (res.data || 'ناموفق'));
							$btn.prop('disabled', false).text('✓ این پاسخ بهتر بود (ثبت رأی)');
						}
					},
					error: function(){
						alert('خطای ارتباط با سرور.');
						$btn.prop('disabled', false).text('✓ این پاسخ بهتر بود (ثبت رأی)');
					}
				});
			});

			// 4. Pinning a Candidate as Master
			$(document).on('click', '.btn-pin-candidate', function(e){
				e.preventDefault();
				var $btn = $(this);
				var key = $btn.attr('data-key');
				if (!confirm('آیا مایلید این مدل را به عنوان مدل مستر اصلی اسکرپر سنجاق (Pin) کنید؟')) {
					return;
				}

				$btn.prop('disabled', true).text('در حال سنجاق... ⏳');

				$.ajax({
					url: ajaxurl,
					type: 'POST',
					data: {
						action: 'scraper_pin_master_model',
						nonce: adminNonce,
						key: key
					},
					success: function(res){
						if (res.success) {
							alert('✅ ' + (res.data.message || 'مدل به عنوان مستر سنجاق شد.'));
							location.reload();
						} else {
							alert('خطا: ' + (res.data || 'ناموفق'));
							$btn.prop('disabled', false).text('📌 سنجاق مستر');
						}
					},
					error: function(){
						alert('خطای ارتباط با سرور.');
						$btn.prop('disabled', false).text('📌 سنجاق مستر');
					}
				});
			});

			// 5. Config File Upload & Import
			var selectedConfigFile = null;

			$('#btnSelectAiConfigFile').on('click', function(e){
				e.preventDefault();
				$('#aiConfigFileInput').click();
			});

			$('#aiConfigFileInput').on('change', function(e){
				var files = e.target.files;
				if (files && files.length) {
					selectedConfigFile = files[0];
					$('#aiConfigSelectedFileName').show().text('فایل انتخاب شده: ' + selectedConfigFile.name + ' (' + (Math.round(selectedConfigFile.size/1024*10)/10) + ' کیلوبایت)');
					$('#btnUploadAiConfigFile').prop('disabled', false);
				}
			});

			// Drag and drop for config file
			var dropZone = document.getElementById('aiConfigDropZone');
			if (dropZone) {
				['dragenter', 'dragover'].forEach(function(eventName){
					dropZone.addEventListener(eventName, function(e){ e.preventDefault(); e.stopPropagation(); dropZone.style.borderColor = '#2563eb'; dropZone.style.background = '#eff6ff'; }, false);
				});
				['dragleave', 'drop'].forEach(function(eventName){
					dropZone.addEventListener(eventName, function(e){ e.preventDefault(); e.stopPropagation(); dropZone.style.borderColor = '#cbd5e1'; dropZone.style.background = '#ffffff'; }, false);
				});
				dropZone.addEventListener('drop', function(e){
					var dt = e.dataTransfer;
					var files = dt.files;
					if (files && files.length) {
						selectedConfigFile = files[0];
						$('#aiConfigSelectedFileName').show().text('فایل انتخاب شده: ' + selectedConfigFile.name + ' (' + (Math.round(selectedConfigFile.size/1024*10)/10) + ' کیلوبایت)');
						$('#btnUploadAiConfigFile').prop('disabled', false);
					}
				}, false);
			}

			$('#btnUploadAiConfigFile').on('click', function(e){
				e.preventDefault();
				if (!selectedConfigFile) {
					alert('لطفاً ابتدا یک فایل JSON انتخاب کنید.');
					return;
				}

				var $btn = $(this);
				var $status = $('#aiConfigUploadStatus');

				$btn.prop('disabled', true).text('در حال بارگذاری و تحلیل... ⏳');
				$status.show().css({'background': '#eff6ff', 'color': '#1d4ed8', 'border': '1px solid #bfdbfe'}).html('در حال انتقال فایل تنظیمات و ذخیره در سیستم هوش مصنوعی اسکرپر... ⏳');

				var formData = new FormData();
				formData.append('action', 'scraper_upload_ai_config');
				formData.append('nonce', adminNonce);
				formData.append('config_file', selectedConfigFile);

				$.ajax({
					url: ajaxurl,
					type: 'POST',
					data: formData,
					processData: false,
					contentType: false,
					success: function(res){
						$btn.prop('disabled', false).text('📥 بارگذاری و اعمال فوری در اسکرپر');
						if (res.success && res.data) {
							$status.css({'background': '#f0fdf4', 'color': '#15803d', 'border': '1px solid #bbf7d0'}).html('✅ ' + (res.data.message || 'فایل کانفیگ با موفقیت در اسکرپر بارگذاری و مدل مستر فعال گردید!'));
							setTimeout(function(){ location.reload(); }, 1200);
						} else {
							$status.css({'background': '#fef2f2', 'color': '#b91c1c', 'border': '1px solid #fecaca'}).html('❌ خطا: ' + (res.data || 'بارگذاری ناموفق بود.'));
						}
					},
					error: function(){
						$btn.prop('disabled', false).text('📥 بارگذاری و اعمال فوری در اسکرپر');
						$status.css({'background': '#fef2f2', 'color': '#b91c1c', 'border': '1px solid #fecaca'}).html('❌ خطای ارتباط با سرور هنگام بارگذاری فایل.');
					}
				});
			});

			// 6. Config File Export
			$('#btnExportAiConfigFile').on('click', function(e){
				e.preventDefault();
				window.location.href = ajaxurl + '?action=scraper_export_ai_config&nonce=' + adminNonce;
			});

			// Refresh desk button
			$('#btnRefreshAdminDesk').on('click', function(){
				location.reload();
			});

			// Run WP-Cron Immediately Button (Both Quick Banner and Card Buttons)
			$(document).on('click', '#btnRunWpCronNow, .btnRunWpCronNow', function(e){
				e.preventDefault();
				var $allBtns = $('#btnRunWpCronNow, .btnRunWpCronNow');
				var $status = $('#wpCronRunNowStatus');

				$allBtns.prop('disabled', true).text('در حال اجرای کران‌جاب اسکرپر... ⏳');
				$status.show().css({'background': '#eff6ff', 'color': '#1d4ed8', 'border': '1px solid #bfdbfe'}).html('در حال فراخوانی کران‌جاب وردپرس و اجرای عملیات استخراج اسکرپر۴... ⏳');

				$.ajax({
					url: ajaxurl,
					type: 'POST',
					data: {
						action: 'scraper_run_wpcron_now',
						nonce: adminNonce
					},
					success: function(res){
						$allBtns.prop('disabled', false).html('<span>⚡</span> اجرای دستی کران‌جاب همین حالا (Run Now)');
						if (res.success && res.data) {
							$status.css({'background': '#f0fdf4', 'color': '#15803d', 'border': '1px solid #bbf7d0'}).html('✅ ' + (res.data.message || 'کران‌جاب با موفقیت اجرا گردید.') + ' (زمان: ' + res.data.took_sec + ' ثانیه)');
							$('#wpCronLastRunText, #wpCronQuickLastRun').text(res.data.last_run);
							$('#wpCronNextRunText, #wpCronQuickNextRun').text('در ' + res.data.next_human + ' دیگر');
						} else {
							$status.css({'background': '#fef2f2', 'color': '#b91c1c', 'border': '1px solid #fecaca'}).html('❌ خطا در اجرا: ' + (res.data || 'عملیات با خطا مواجه شد.'));
						}
					},
					error: function(){
						$allBtns.prop('disabled', false).html('<span>⚡</span> اجرای دستی کران‌جاب همین حالا (Run Now)');
						$status.css({'background': '#fef2f2', 'color': '#b91c1c', 'border': '1px solid #fecaca'}).html('❌ خطای ارتباط با سرور هنگام اجرای کران‌جاب.');
					}
				});
			});

			// Test Messengers Button
			$('#btnTestMessengers').on('click', function(e){
				e.preventDefault();
				var $btn = $(this);
				var $status = $('#testMessengersStatus');
				$btn.prop('disabled', true).text('در حال ارسال تست... ⏳');
				$status.html('<span style="color:#2563eb;">ارسال پیام آزمایشی به پیام‌رسان‌ها...</span>');

				$.ajax({
					url: ajaxurl,
					type: 'POST',
					data: {
						action: 'test_support_messengers',
						nonce: '<?php echo esc_js( wp_create_nonce( 'scraper_shop_admin_nonce' ) ); ?>'
					},
					success: function(res){
						$btn.prop('disabled', false).text('🔔 ارسال پیام آزمایشی');
						if (res.success) {
							$status.html('<span style="color:#16a34a; font-weight:700;">✅ ' + (res.data.message || 'با موفقیت ارسال شد!') + '</span>');
						} else {
							var err = (res.data && res.data.message) ? res.data.message : 'خطا در ارسال.';
							$status.html('<span style="color:#dc2626; font-weight:700;">❌ ' + err + '</span>');
						}
					},
					error: function(){
						$btn.prop('disabled', false).text('🔔 ارسال پیام آزمایشی');
						$status.html('<span style="color:#dc2626; font-weight:700;">❌ خطای ارتباط با سرور.</span>');
					}
				});
			});

			// Sync to WooCommerce Button — product-card live queue (v13.2 / v10.103)
			var amphpDirectSyncTimer = null;
			var amphpShopNonce = '<?php echo esc_js( wp_create_nonce( 'scraper_shop_admin_nonce' ) ); ?>';

			/* v13.3.33 / v10.115: جدول مقایسه در پنل افزونه */
			if (typeof amphpEsc !== 'function') {
				window.amphpEsc = function(s){ return String(s==null?'':s).replace(/[&<>"']/g,function(c){return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c];}); };
			}
			window._amphpSmPage = 1;
			window._amphpSmPoll = null;
			function amphpSmFa(n){
				try {
					return String(n).replace(/\d/g, function(d){ return '۰۱۲۳۴۵۶۷۸۹'[d]; });
				} catch(e){ return String(n); }
			}
			function amphpSmMoney(n){
				n = parseInt(n,10)||0; if(n<=0) return '—';
				try { return amphpSmFa(n.toLocaleString('en-US')); } catch(e){ return String(n); }
			}
			function amphpSmToneBg(t){
				return ({ok:'#14532d',warn:'#713f12',bad:'#7f1d1d',missing_dst:'#1e3a8a',extra:'#334155',no_src:'#3f3f46',na:'#0f172a'})[t]||'#0f172a';
			}
			function amphpSmToneFg(t){
				return ({ok:'#bbf7d0',warn:'#fde68a',bad:'#fecaca',missing_dst:'#bfdbfe',extra:'#e2e8f0',no_src:'#d4d4d8',na:'#64748b'})[t]||'#94a3b8';
			}
			function amphpSmCell(html, tone){
				var bg=amphpSmToneBg(tone), fg=amphpSmToneFg(tone);
				return '<td style="padding:7px 8px;border-bottom:1px solid #1e293b;background:'+bg+';color:'+fg+';vertical-align:top;line-height:1.55">'+html+'</td>';
			}
			function amphpSmShowJob(on){
				var bar=document.getElementById('amphpSmJobBar');
				if(bar) bar.style.display = on ? 'block' : 'none';
			}
			function amphpSmPaintProgress(p){
				p = p || {};
				amphpSmShowJob(true);
				var pct = Math.max(0, Math.min(100, parseInt(p.pct,10)||0));
				var elP = document.getElementById('amphpSmJobPct');
				var elF = document.getElementById('amphpSmJobFill');
				var elL = document.getElementById('amphpSmJobLabel');
				var elG = document.getElementById('amphpSmJobLog');
				if(elP) elP.textContent = amphpSmFa(pct)+'٪';
				if(elF) elF.style.width = pct+'%';
				if(elL){
					var ph = p.phase || '';
					elL.textContent = p.running ? ('⏳ '+(ph||'در حال ساخت')+'…') : (p.done ? (p.error?'❌ خطا':'✅ تمام') : '—');
				}
				if(elG && Array.isArray(p.log)){
					var lines = p.log.slice(-80).map(function(x){ return (x && x.m) ? x.m : String(x); });
					elG.innerHTML = lines.map(function(l){ return '<div style="border-bottom:1px solid #1e293b;padding:2px 0">'+amphpEsc(l)+'</div>'; }).join('');
					try{ elG.scrollTop = elG.scrollHeight; }catch(e){}
				}
				var stopBtn = document.getElementById('amphpSmFixStop');
				if(stopBtn){
					var fixing = !!(p.running && (p.job==='fix' || p.ok_n!=null || String(p.phase||'').match(/fix|send|del|queued|start/)));
					stopBtn.style.display = fixing ? '' : 'none';
				}
				var ban = document.getElementById('amphpSmFixBanner');
				if(ban && (p.ok_n!=null || p.job==='fix' || String(p.phase||'').match(/fix|send|del|queued|start/))){
					ban.style.display = 'block';
					ban.innerHTML = (p.running?'⏳ در حال مغایرت‌گیری… ':'')
						+'✅ '+amphpSmFa(p.ok_n||0)+' · ❌ '+amphpSmFa(p.fail_n||0)
						+' · '+amphpSmFa(p.cur||0)+'/'+amphpSmFa(p.total||0)
						+' · 💰'+amphpSmFa(p.price_n||0)+' · 📤'+amphpSmFa(p.sent_n||0)+' · 🗑'+amphpSmFa(p.del_n||0);
				}
			}
			function amphpSmAjax(action, extra, cb){
				var data = $.extend({
					action: action,
					nonce: (typeof amphpShopNonce !== 'undefined' ? amphpShopNonce : ''),
					_ajax_nonce: (typeof amphpShopNonce !== 'undefined' ? amphpShopNonce : '')
				}, extra || {});
				if(typeof amphpWooNonce !== 'undefined' && amphpWooNonce){
					data.nonce = amphpWooNonce;
					data._ajax_nonce = amphpWooNonce;
				}
				$.ajax({
					url: (typeof ajaxurl !== 'undefined' ? ajaxurl : '<?php echo esc_js( admin_url( "admin-ajax.php" ) ); ?>'),
					type: 'POST', dataType: 'json', data: data,
					success: function(res){
						var d = (res && res.success && res.data) ? res.data : (res && res.data) ? res.data : res;
						if(cb) cb(d, res);
					},
					error: function(xhr){
						var msg = 'خطای شبکه';
						try {
							var b = xhr && xhr.responseText ? String(xhr.responseText) : '';
							if(b === '-1' || (xhr && xhr.status === 403)) msg = 'نشست امنیتی — Ctrl+F5';
						} catch(e){}
						if(cb) cb({ ok:false, error: msg }, null);
					}
				});
			}
			function amphpSmStart(){
				amphpSmShowJob(true);
				var elL = document.getElementById('amphpSmJobLabel');
				var body = document.getElementById('amphpSmBody');
				if(elL) elL.textContent = '🚀 ارسال جاب…';
				if(body) body.innerHTML = '<tr><td style="padding:16px;text-align:center;color:#a5b4fc">ساخت روی سرور شروع شد — می‌توانید این صفحه را باز بگذارید</td></tr>';
				var hint = document.getElementById('amphpSmHint');
				if(hint) hint.textContent = 'شروع…';
				amphpSmAjax('scraper_sync_matrix_start', { source: 'wp_admin' }, function(d){
					if(!d || (!d.ok && !d.started && !d.running)){
						if(hint) hint.innerHTML = '<span style="color:#f87171">'+(d && (d.error||d.message) || 'شروع ناموفق')+'</span>';
						if(d && d.running) amphpSmPoll();
						return;
					}
					if(hint) hint.innerHTML = '<span style="color:#4ade80">✓ جاب روی سرور</span>';
					amphpSmPoll();
				});
			}
			function amphpSmPoll(){
				if(window._amphpSmPoll) clearInterval(window._amphpSmPoll);
				var tick = function(){
					amphpSmAjax('scraper_sync_matrix_status', {}, function(d){
						if(!d) return;
						var p = d.progress || {};
						if(d.fix_running && d.fix_progress) amphpSmPaintProgress(d.fix_progress);
						else if(p) amphpSmPaintProgress(p);
						var badge = document.getElementById('amphpSmBadge');
						if(badge && typeof d.woo_direct !== 'undefined'){
							badge.textContent = d.woo_direct ? '⚡ WC مستقیم' : '🌐 WC از API';
						}
						if(d.running || d.fix_running || d.build_running){
							if(d.fix_running){
								window._amphpSmFixTick = (window._amphpSmFixTick||0)+1;
								if(window._amphpSmFixTick % 3 === 0){
									try{ amphpSmLoad(window._amphpSmPage||1, true); }catch(e){}
								}
							}
						} else {
							if(window._amphpSmPoll){ clearInterval(window._amphpSmPoll); window._amphpSmPoll=null; }
							if(d.has_result){ setTimeout(function(){ amphpSmLoad(window._amphpSmLastPages||1); }, 500); }
						}
					});
				};
				tick();
				window._amphpSmPoll = setInterval(tick, 1500);
			}
			function amphpSmFixStart(scope){
				scope = scope || 'all';
				if(!confirm('مغایرت‌گیری کامل از جدول؟\n• قیمت + ارسال missing + حذف extra\nمحدوده: '+(scope==='woo'?'فقط ووکامرس':(scope==='bsl'?'فقط غرفه‌ها':'همه'))+'\nدو ردیف گزارش به جدول اضافه می‌شود.')) return;
				amphpSmShowJob(true);
				var elL=document.getElementById('amphpSmJobLabel');
				if(elL) elL.textContent='🔧 شروع اصلاح…';
				var stop=document.getElementById('amphpSmFixStop'); if(stop) stop.style.display='';
				var log=document.getElementById('amphpSmJobLog'); if(log) log.innerHTML='';
				amphpSmAjax('scraper_sync_matrix_fix_start', { scope: scope, source: 'wp_admin' }, function(d){
					if(!d || (!d.ok && !d.started && !d.running)){
						alert((d && (d.error||d.message)) || 'شروع ناموفق');
						if(d && d.running) amphpSmPoll();
						return;
					}
					window._amphpSmFixTick=0;
					amphpSmPoll();
				});
			}
			function amphpSmFixStop(){
				amphpSmAjax('scraper_sync_matrix_fix_stop', {}, function(d){
					var hint=document.getElementById('amphpSmHint');
					if(hint) hint.textContent = (d && d.ok) ? 'درخواست توقف…' : 'توقف ناموفق';
				});
			}
			function amphpSmPaintReports(d){
				var box = document.getElementById('amphpSmFixReport');
				if(!box) return;
				var reps = (d && d.reports) ? d.reports : [];
				var st = (d && d.fix_stats) ? d.fix_stats : null;
				if((!reps || !reps.length) && !st){ box.style.display='none'; box.innerHTML=''; return; }
				var html = '<div style="font-weight:900;color:#fde68a;font-size:13px;margin-bottom:8px">📋 گزارش آخرین مغایرت‌گیری'
					+(d.fix_at?(' <span style="font-weight:600;color:#94a3b8;font-size:10px">· '+new Date(d.fix_at*1000).toLocaleString('fa-IR')+'</span>'):'')
					+'</div>';
				if(st){
					html += '<div style="font-size:12px;color:#bbf7d0;margin-bottom:8px;font-weight:700">'
						+(st.stopped?'⏹ متوقف — ':'✅ ')
						+'موفق '+amphpSmFa(st.ok||0)+' · ناموفق '+amphpSmFa(st.fail||0)+' از '+amphpSmFa(st.total||0)
						+' · 💰'+amphpSmFa(st.priced||0)+' · 📤'+amphpSmFa(st.sent||0)+' · 🗑'+amphpSmFa(st.deleted||0)
						+'</div>';
				}
				(reps||[]).forEach(function(r){
					if(!r) return;
					var bg = r.report_type==='work' ? 'rgba(30,58,95,.55)' : 'rgba(20,83,45,.55)';
					html += '<div style="background:'+bg+';border:1px solid #334155;border-radius:8px;padding:8px 10px;margin-bottom:6px">';
					html += '<div style="font-weight:800;color:#fde68a;margin-bottom:4px">'+amphpEsc(r.title||'گزارش')+'</div>';
					if(r.report_text) html += '<div style="font-size:11px;color:#bbf7d0;margin-bottom:4px">'+amphpEsc(r.report_text)+'</div>';
					(r.report_lines||[]).forEach(function(x){
						html += '<div style="font-size:10.5px;border-bottom:1px solid #33415544;padding:2px 0">'+amphpEsc(String(x))+'</div>';
					});
					html += '</div>';
				});
				if(st && st.total===0){
					html += '<div style="font-size:11px;color:#fbbf24">⚠️ کاری پیدا نشد — جدول را از نو بسازید و دوباره اصلاح کنید.</div>';
				}
				box.innerHTML = html;
				box.style.display = 'block';
			}
			function amphpSmLoad(page, silent){
				page = page || 1; window._amphpSmPage = page;
				silent = !!silent;
				var body = document.getElementById('amphpSmBody');
				var sum = document.getElementById('amphpSmSummary');
				var meta = document.getElementById('amphpSmMeta');
				var pager = document.getElementById('amphpSmPager');
				var head = document.getElementById('amphpSmHead');
				if(body && !silent) body.innerHTML = '<tr><td style="padding:16px;text-align:center;color:#67e8f9">📖 خواندن از فایل سرور…</td></tr>';
				var extra = {
					page: String(page),
					per_page: String((document.getElementById('amphpSmPer')||{}).value || 50),
					q: (document.getElementById('amphpSmQ')||{}).value || ''
				};
				if((document.getElementById('amphpSmOnlyMis')||{}).checked) extra.only_mismatch = '1';
				if((document.getElementById('amphpSmOnlyMiss')||{}).checked) extra.only_missing = '1';
				if((document.getElementById('amphpSmOnlyDup')||{}).checked) extra.only_dup = '1';
				amphpSmAjax('scraper_sync_matrix', extra, function(d){
					if(d && d.progress) amphpSmPaintProgress(d.progress);
					if(d && d.running) amphpSmPoll();
					if(!d || d.ok === false){
						if(d && d.need_build){
							if(body) body.innerHTML = '<tr><td style="padding:16px;text-align:center;color:#fbbf24">هنوز جدولی نیست. «🚀 ساخت روی سرور» را بزنید'+(d.running?' (در حال ساخت…)':'')+'</td></tr>';
							if(d.running) amphpSmPoll();
							return;
						}
						/* wp_send_json_success wraps — if message */
						var err = (d && (d.error || d.message)) ? (d.error || d.message) : 'ناموفق';
						if(body) body.innerHTML = '<tr><td style="padding:12px;color:#f87171">'+amphpEsc(err)+'</td></tr>';
						return;
					}
					if(d.done || (d.progress && d.progress.done)) amphpSmShowJob(!!(d.progress && d.progress.running));
					var shops = d.shops || [];
					var h = '<th style="padding:8px;text-align:right;border-bottom:1px solid #475569">#</th>'
						+'<th style="padding:8px;text-align:right;border-bottom:1px solid #475569">عنوان</th>'
						+'<th style="padding:8px;text-align:right;border-bottom:1px solid #475569">پروفایل</th>'
						+'<th style="padding:8px;text-align:right;border-bottom:1px solid #475569">مبدأ</th>'
						+'<th style="padding:8px;text-align:right;border-bottom:1px solid #475569">پروفایل ﷼</th>'
						+'<th style="padding:8px;text-align:right;border-bottom:1px solid #475569">WC انتظار</th>'
						+'<th style="padding:8px;text-align:right;border-bottom:1px solid #475569">WC واقعی</th>';
					shops.forEach(function(s){
						h += '<th style="padding:8px;text-align:right;border-bottom:1px solid #475569">🏪 '+(s.name||('#'+s.vendor_id))+'</th>';
					});
					h += '<th style="padding:8px;text-align:right;border-bottom:1px solid #475569">وضعیت</th>';
					if(head) head.innerHTML = h;
					var s = d.summary || {};
					if(sum){
						var chip = function(lab,val,bg){ return '<span style="background:'+bg+';color:#fff;padding:4px 8px;border-radius:8px;font-weight:800">'+lab+': '+amphpSmFa(val||0)+'</span>'; };
						sum.innerHTML = chip('کل', d.row_count_all||s.total,'#4c1d95')+chip('فیلتر',d.total,'#5b21b6')+chip('یکسان',s.ok,'#166534')+chip('مغایرت',s.price_mismatch,'#b91c1c')
							+chip('نیست WC',s.missing_woo,'#1d4ed8')+chip('نیست غرفه',s.missing_bsl,'#0369a1');
					}
					var when = d.generated_at ? new Date(d.generated_at*1000).toLocaleString('fa-IR') : '—';
					if(meta){
						meta.innerHTML = '📖 '+when+' · منبع '+(d.source||'—')
							+' · صفحه '+amphpSmFa(d.page)+'/'+amphpSmFa(d.pages)
							+' · WC: '+amphpSmFa(d.woo_count||0)
							+(d.woo_direct ? ' · <b style="color:#4ade80">⚡ مستقیم</b>' : ' · 🌐 API')
							+(d.woo_error ? (' · ⚠️ '+amphpEsc(d.woo_error)) : '')
							+(d.bsl_error ? (' · ⚠️ BSL: '+amphpEsc(d.bsl_error)) : '');
					}
					var badge = document.getElementById('amphpSmBadge');
					if(badge && typeof d.woo_direct !== 'undefined'){
						badge.textContent = d.woo_direct ? '⚡ WC مستقیم' : '🌐 WC از API';
					}
					try{ amphpSmPaintReports(d); }catch(e){}
				var rows = d.rows || [];
					if(!rows.length){
						if(body) body.innerHTML = '<tr><td colspan="20" style="padding:16px;text-align:center;color:#94a3b8">ردیفی در این فیلتر نیست</td></tr>';
					} else if(body){
						var start = ((d.page||1)-1)*(d.per_page||50);
						body.innerHTML = rows.map(function(r,i){
							if(r && (r.is_report || String(r.bare||'').indexOf('__report_')===0)){
								var lines=(r.report_lines||[]).map(function(x){return '<div style="padding:2px 0;border-bottom:1px solid #33415544">'+amphpEsc(String(x))+'</div>';}).join('');
								var bg = (r.report_type==='work') ? '#1e3a5f' : '#14532d';
								var tr='<tr style="background:'+bg+'">';
								tr += amphpSmCell(amphpSmFa(start+i+1),'na');
								tr += '<td colspan="'+(6+(shops.length||0)+1)+'" style="padding:10px 12px;border-bottom:1px solid #334155;color:#e2e8f0;vertical-align:top">';
								tr += '<div style="font-weight:900;font-size:12px;margin-bottom:6px;color:#fde68a">'+amphpEsc(r.title||'گزارش')+'</div>';
								tr += '<div style="font-size:11px;color:#bbf7d0;margin-bottom:6px">'+amphpEsc(r.report_text||'')+'</div>';
								tr += '<div style="font-size:10.5px;line-height:1.7;max-height:160px;overflow:auto">'+lines+'</div>';
								tr += '</td></tr>';
								return tr;
							}
							var stMap = {ok:['✅ یکسان','ok'],mismatch:['❌ مغایرت','bad'],missing:['📤 ناقص','missing_dst'],only_profile:['📘 فقط مبدأ','missing_dst'],only_dest:['📦 فقط مقصد','extra'],partial:['➖ ناقص','warn'],removed:['🗑 حذف‌شد','extra'],report:['📋 گزارش','na']};
							var st = stMap[r.status] || ['?','na'];
							var flags = '';
							(r.flags||[]).forEach(function(f){
								if(String(f).indexOf('dup')===0) flags += ' <span style="background:#6d28d9;color:#fff;border-radius:4px;padding:0 5px;font-size:10px">تکراری</span>';
							});
							var tr = '<tr>';
							tr += amphpSmCell(amphpSmFa(start+i+1),'na');
							tr += amphpSmCell('<div style="font-weight:700;max-width:200px">'+amphpEsc(r.title||r.bare||'')+'</div>','na');
							tr += amphpSmCell(amphpEsc(r.profile||'—'),'na');
							tr += amphpSmCell(amphpSmMoney(r.src_price), r.src_price>0?'na':'no_src');
							tr += amphpSmCell(amphpSmMoney(r.profile_price), r.profile_price>0?'na':'no_src');
							tr += amphpSmCell(amphpSmMoney(r.woo_expect), r.woo_expect>0?'na':'no_src');
							if(r.woo){
								tr += amphpSmCell(amphpSmMoney(r.woo.price)+'<div style="font-size:9px;opacity:.75">#'+amphpSmFa(r.woo.id)+' · '+amphpEsc(r.woo.status||'')+'</div>', r.woo_tone||'na');
							} else {
								tr += amphpSmCell(r.profile_hits?'نیست':'—', r.profile_hits?'missing_dst':'na');
							}
							shops.forEach(function(sh){
								var cell = (r.shops && r.shops[sh.vendor_id]) ? r.shops[sh.vendor_id] : null;
								if(cell){
									var exp = cell.expect || r.bsl_expect || 0;
									tr += amphpSmCell(amphpSmMoney(cell.price)+'<div style="font-size:9px;opacity:.75">انتظار '+amphpSmMoney(exp)+' · #'+amphpSmFa(cell.id)+'</div>', cell.tone||'na');
								} else {
									tr += amphpSmCell(r.profile_hits?'نیست':'—', r.profile_hits?'missing_dst':'na');
								}
							});
							tr += amphpSmCell(st[0]+flags, st[1]);
							tr += '</tr>';
							return tr;
						}).join('');
					}
					if(pager){
						var pg = '';
						var mk = function(lab,p,dis){
							return '<button type="button" class="button'+(p===d.page?' button-primary':'')+'" '+(dis?'disabled':'')+' data-sm-page="'+p+'" style="font-size:12px;min-width:36px">' + lab + '</button>';
						};
						pg += mk('«', Math.max(1,(d.page||1)-1), (d.page||1)<=1);
						var a = Math.max(1,(d.page||1)-2), b = Math.min(d.pages||1,(d.page||1)+2);
						for(var p=a;p<=b;p++) pg += mk(amphpSmFa(p), p, false);
						pg += mk('»', Math.min(d.pages||1,(d.page||1)+1), (d.page||1)>=(d.pages||1));
						pager.innerHTML = pg;
						$(pager).find('[data-sm-page]').on('click', function(){
							var p = parseInt($(this).attr('data-sm-page'),10)||1;
							amphpSmLoad(p);
						});
					}
				});
			}
			$(function(){
				$('#amphpSmStart').on('click', function(e){ e.preventDefault(); amphpSmStart(); });
				$('#amphpSmLoad, #amphpSmFilter').on('click', function(e){ e.preventDefault(); amphpSmLoad(1); });
				$('#amphpSmFix').on('click', function(e){ e.preventDefault(); amphpSmFixStart('all'); });
				$('#amphpSmFixWoo').on('click', function(e){ e.preventDefault(); amphpSmFixStart('woo'); });
				$('#amphpSmFixBsl').on('click', function(e){ e.preventDefault(); amphpSmFixStart('bsl'); });
				$('#amphpSmFixStop').on('click', function(e){ e.preventDefault(); amphpSmFixStop(); });
				$('#amphpSmPer').on('change', function(){ amphpSmLoad(1); });
				$('#amphpSmQ').on('keydown', function(e){ if(e.key==='Enter'){ e.preventDefault(); amphpSmLoad(1); }});
				/* silent status on load */
				amphpSmAjax('scraper_sync_matrix_status', {}, function(d){
					if(!d) return;
					if(d.running){ amphpSmPaintProgress(d.progress||{}); amphpSmPoll(); }
					var badge = document.getElementById('amphpSmBadge');
					if(badge && typeof d.woo_direct !== 'undefined'){
						badge.textContent = d.woo_direct ? '⚡ WC مستقیم' : '🌐 WC از API';
					}
					var hint = document.getElementById('amphpSmHint');
					if(hint && d.has_result){
						hint.innerHTML = '<span style="color:#67e8f9">نتیجهٔ قبلی: '+amphpSmFa(d.result_rows||0)+' ردیف — «خواندن» را بزنید</span>';
					}
				});
			});

			function amphpEsc(s){ return String(s==null?'':s).replace(/[&<>"']/g,function(c){return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c];}); }
			function amphpRenderDirectCards(p){
				var $box = $('#amphpDirectSyncQueue');
				var $list = $('#amphpDirectSyncCards');
				var $sum = $('#amphpDirectSyncSum');
				var $bar = $('#amphpDirectSyncBar');
				if(!$box.length) return;
				$box.show();
				var total = parseInt(p.total||0,10)||0;
				var cur = parseInt(p.current||0,10)||0;
				var pct = total>0 ? Math.min(100, Math.round(cur/total*100)) : (p.done?100:0);
				$bar.css('width', pct+'%');
				$sum.html('✅ '+(p.created||0)+' جدید · ⚡ '+(p.updated||0)+' آپدیت · ❌ '+(p.failed||0)+' خطا · ⏭ '+(p.skipped||0)+' رد · '+cur+'/'+total);
				var cards = Array.isArray(p.cards) ? p.cards : [];
				var html = '';
				var statusMap = {
					created:{c:'#4ade80',t:'ایجاد شد',i:'✅'},
					updated:{c:'#facc15',t:'آپدیت شد',i:'⚡'},
					failed:{c:'#f87171',t:'خطا',i:'❌'},
					skipped:{c:'#94a3b8',t:'رد شد',i:'⏭'},
					pending:{c:'#60a5fa',t:'در صف',i:'⏳'}
				};
				for(var i=0;i<cards.length;i++){
					var c = cards[i]||{};
					var st = statusMap[c.status] || statusMap.pending;
					var img = c.image ? '<img src="'+amphpEsc(c.image)+'" alt="" style="width:48px;height:48px;border-radius:8px;object-fit:cover;background:#0f172a;flex-shrink:0" onerror="this.style.display=\'none\'">' : '<div style="width:48px;height:48px;border-radius:8px;background:#1e293b;flex-shrink:0;display:flex;align-items:center;justify-content:center;color:#475569">📦</div>';
					html += '<div style="display:flex;gap:10px;align-items:flex-start;padding:8px 10px;border:1px solid #334155;border-radius:10px;background:#1e293b;border-right:3px solid '+st.c+'">';
					html += img;
					html += '<div style="flex:1;min-width:0">';
					html += '<div style="color:#e2e8f0;font-weight:800;font-size:0.88rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">'+amphpEsc(c.title||'—')+'</div>';
					html += '<div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:3px;font-size:0.78rem;color:#94a3b8">';
					if(c.price) html += '<span style="color:#4ade80;font-family:ui-monospace,monospace">'+amphpEsc(c.price)+'</span>';
					if(c.category) html += '<span style="color:#c084fc">📂 '+amphpEsc(c.category)+'</span>';
					if(c.woo_id) html += '<span style="color:#60a5fa">ID #'+amphpEsc(c.woo_id)+'</span>';
					html += '<span style="color:#64748b">🔌 مستقیم</span>';
					html += '</div>';
					if(c.detail) html += '<div style="margin-top:3px;font-size:0.75rem;color:#64748b">'+amphpEsc(c.detail)+'</div>';
					html += '</div>';
					html += '<div style="color:'+st.c+';font-weight:900;font-size:0.8rem;white-space:nowrap">'+st.i+' '+st.t+'</div>';
					html += '</div>';
				}
				if(!html) html = '<div style="color:#64748b;padding:12px;text-align:center;font-size:0.85rem">در انتظار اولین محصول…</div>';
				$list.html(html);
				/* keep scrolled to latest */
				try{ $list[0].scrollTop = $list[0].scrollHeight; }catch(e){}
			}
			function amphpPollDirectSync(){
				$.ajax({
					url: ajaxurl, type:'POST',
					data:{ action:'scraper_direct_sync_progress', nonce: amphpShopNonce },
					success:function(res){
						var p = (res && res.success && res.data) ? res.data : (res && res.data) || {};
						if(p && (p.total || p.cards)) amphpRenderDirectCards(p);
						if(p && p.done){
							if(amphpDirectSyncTimer){ clearInterval(amphpDirectSyncTimer); amphpDirectSyncTimer=null; }
						}
					}
				});
			}
			$('#btnSyncToWoo').on('click', function(){
				var $btn = $(this);
				var $status = $('#syncWooStatus');
				$btn.prop('disabled', true).text('در حال همگام‌سازی... ⏳');
				$status.html('<span style="color:#2563eb;">همگام‌سازی مستقیم — کارت هر محصول به‌روز می‌شود…</span>');
				$('#amphpDirectSyncQueue').show();
				$('#amphpDirectSyncCards').html('<div style="color:#64748b;padding:12px;text-align:center">در حال آماده‌سازی صف…</div>');
				$('#amphpDirectSyncBar').css('width','2%');
				if(amphpDirectSyncTimer) clearInterval(amphpDirectSyncTimer);
				amphpDirectSyncTimer = setInterval(amphpPollDirectSync, 1200);
				amphpPollDirectSync();

				$.ajax({
					url: ajaxurl,
					type: 'POST',
					timeout: 0,
					data: {
						action: 'scraper_sync_to_woo',
						nonce: amphpShopNonce
					},
					success: function(res){
						$btn.prop('disabled', false).text('همگام‌سازی و درج در دیتابیس ووکامرس');
						if(amphpDirectSyncTimer){ clearInterval(amphpDirectSyncTimer); amphpDirectSyncTimer=null; }
						amphpPollDirectSync();
						if (res.success) {
							var d = res.data || {};
							$status.html('<span style="color:#16a34a; font-weight:700;">✅ ' + (d.message || 'تمام شد') + '</span>');
							if(d.cards || d.total) amphpRenderDirectCards(d);
						} else {
							var err = (res.data && res.data.message) ? res.data.message : (typeof res.data==='string'?res.data:'خطا در همگام‌سازی');
							$status.html('<span style="color:#dc2626; font-weight:700;">❌ ' + err + '</span>');
						}
					},
					error: function(){
						$btn.prop('disabled', false).text('همگام‌سازی و درج در دیتابیس ووکامرس');
						if(amphpDirectSyncTimer){ clearInterval(amphpDirectSyncTimer); amphpDirectSyncTimer=null; }
						amphpPollDirectSync();
						$status.html('<span style="color:#dc2626; font-weight:700;">❌ خطای ارتباط با سرور — آخرین وضعیت کارت‌ها را ببینید.</span>');
					}
				});
			});

			/* v10.99: تست / فعال‌سازی اتصال مستقیم ووکامرس */
			/* v13.3.32: nonce درست برای پل ووکامرس (قبلاً mismatch → 403/-1) */
			var amphpWooNonce = '<?php echo esc_js( wp_create_nonce( 'scraper_woo_bridge' ) ); ?>';
			var amphpWooNonceAlt = '<?php echo esc_js( wp_create_nonce( 'scraper_shop_admin_nonce' ) ); ?>';
			function amphpShowWooReport(obj) {
				var $pre = $('#amphpWooBridgeReport');
				try {
					$pre.text(typeof obj === 'string' ? obj : JSON.stringify(obj, null, 2)).show();
				} catch (e) {
					$pre.text(String(obj)).show();
				}
			}
			function amphpParseWooXhrError(xhr) {
				var body = (xhr && xhr.responseText) ? String(xhr.responseText).trim() : '';
				var parsed = null;
				try { parsed = body ? JSON.parse(body) : null; } catch (e) { parsed = null; }
				if (body === '-1' || body === '0' || (xhr && xhr.status === 403 && !parsed)) {
					return {
						http: xhr ? xhr.status : 0,
						body: body,
						message: 'نشست امنیتی نامعتبر (nonce). صفحه را یک‌بار رفرش کنید (Ctrl+F5) و دوباره تست کنید.',
						code: 'bad_nonce'
					};
				}
				if (parsed && parsed.data) {
					return parsed.data;
				}
				return { http: xhr ? xhr.status : 0, body: body, message: 'خطای ارتباط با سرور' };
			}
			function amphpWooAjax(action, extra, $btn, idleLabel, busyLabel, onOk) {
				var $st = $('#amphpWooBridgeStatus');
				$btn.prop('disabled', true).text(busyLabel);
				var payload = $.extend({
					action: action,
					nonce: amphpWooNonce,
					_ajax_nonce: amphpWooNonce
				}, extra || {});
				$.ajax({
					url: (typeof ajaxurl !== 'undefined' ? ajaxurl : '<?php echo esc_js( admin_url( 'admin-ajax.php' ) ); ?>'),
					type: 'POST',
					dataType: 'json',
					data: payload,
					success: function(res){
						$btn.prop('disabled', false).text(idleLabel);
						if (res && res.success) {
							onOk(res);
						} else {
							var d = (res && res.data) ? res.data : {};
							var err = (typeof d === 'string') ? d : (d.message || 'خطا');
							$st.html('<span style="color:#dc2626;">❌ ' + err + '</span>');
							amphpShowWooReport(d);
						}
					},
					error: function(xhr){
						/* یک‌بار با nonce جایگزین تلاش کن */
						if (!payload._amphpRetried && (xhr.status === 403 || String(xhr.responseText||'').trim() === '-1')) {
							payload._amphpRetried = 1;
							payload.nonce = amphpWooNonceAlt;
							payload._ajax_nonce = amphpWooNonceAlt;
							$.ajax({
								url: payload.url || (typeof ajaxurl !== 'undefined' ? ajaxurl : '<?php echo esc_js( admin_url( 'admin-ajax.php' ) ); ?>'),
								type: 'POST', dataType: 'json', data: payload,
								success: function(res2){
									$btn.prop('disabled', false).text(idleLabel);
									if (res2 && res2.success) { onOk(res2); }
									else {
										var d2 = (res2 && res2.data) ? res2.data : {};
										$st.html('<span style="color:#dc2626;">❌ ' + ((d2 && d2.message) || 'خطا') + '</span>');
										amphpShowWooReport(d2);
									}
								},
								error: function(xhr2){
									$btn.prop('disabled', false).text(idleLabel);
									var info = amphpParseWooXhrError(xhr2);
									$st.html('<span style="color:#dc2626;">❌ ' + (info.message || 'خطای ارتباط') + '</span>');
									amphpShowWooReport(info);
								}
							});
							return;
						}
						$btn.prop('disabled', false).text(idleLabel);
						var info = amphpParseWooXhrError(xhr);
						$st.html('<span style="color:#dc2626;">❌ ' + (info.message || 'خطای ارتباط') + '</span>');
						amphpShowWooReport(info);
					}
				});
			}
			$('#btnTestWooDirect').on('click', function(){
				var $btn = $(this);
				$('#amphpWooBridgeStatus').html('<span style="color:#2563eb;">آزمایش ایجاد draft و پاک‌سازی...</span>');
				amphpWooAjax('scraper_test_woo_direct', {}, $btn, '🧪 تست اتصال مستقیم', 'در حال تست...', function(res){
					var d = (res && res.data) ? res.data : res;
					var ok = !!(d && (d.ok === true || (d.direct && d.direct.ok)));
					var msg = (d && (d.message || (d.direct && d.direct.message))) || (ok ? 'OK' : 'ناموفق');
					$('#amphpWooBridgeStatus').html(ok
						? '<span style="color:#16a34a;">✅ ' + msg + '</span>'
						: '<span style="color:#dc2626;">❌ ' + msg + '</span>');
					amphpShowWooReport(d);
				});
			});
			$('#btnEnableWooDirect').on('click', function(){
				var $btn = $(this);
				if (!window.confirm('sync_mode=direct در connections.json نوشته شود؟')) return;
				$('#amphpWooBridgeStatus').html('<span style="color:#2563eb;">نوشتن connections.json...</span>');
				amphpWooAjax('scraper_enable_woo_direct', {
					fallback: $('#amphpWooFallback').val() || 'direct_then_api'
				}, $btn, '⚡ فعال‌سازی اتصال مستقیم', 'در حال فعال‌سازی...', function(res){
					var d = (res && res.data) ? res.data : {};
					$('#amphpWooBridgeStatus').html('<span style="color:#16a34a;">✅ ' + (d.message || 'فعال شد') + '</span>');
					$('#amphpWooSyncModeLabel').text(d.sync_mode || 'direct');
					$('#amphpWooEnabledLabel').text('بله').css('color', '#059669');
					if (d.store_url) $('#amphpWooStoreLabel').text(d.store_url);
					$('#amphpWooBridgeBadge').text('آماده · direct').removeClass('field-badge-blue').addClass('field-badge-green');
					amphpShowWooReport(d);
				});
			});
		});
		</script>
		<?php
	}

	public static function render_scraper4_embed_page() {
		if ( ! current_user_can( 'manage_options' ) ) {
			return;
		}

		$scraper_url = plugins_url( 'scraper4.php', __FILE__ );
		?>
		<div class="wrap" style="direction:rtl; text-align:right;">
			<div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:15px;">
				<h1 style="font-weight:800; margin:0;">⚡ پنل کامل اسکرپر هوشمند (scraper4)</h1>
				<a href="<?php echo esc_url( $scraper_url ); ?>" target="_blank" class="button button-primary button-large" style="background:#2563eb;">
					باز کردن در پنجرهٔ مجزا ↗
				</a>
			</div>
			<p style="color:#64748b; margin-bottom:15px;">می‌توانید تمامی عملیات استخراج، مدیریت پروفایل‌ها، صف و ارتباط با باسلام/ووکامرس را مستقیماً از فریم زیر مدیریت نمایید:</p>
			<iframe src="<?php echo esc_url( $scraper_url ); ?>" style="width:100%; height:840px; border:1px solid #cbd5e1; border-radius:12px; background:#fff; box-shadow:0 4px 12px rgba(0,0,0,0.05);"></iframe>
		</div>
		<?php
	}
}

endif; // class_exists

// Global activation and deactivation hooks
register_activation_hook( __FILE__, array( 'Scraper_Auto_Shop_Plugin', 'on_activate' ) );
register_deactivation_hook( __FILE__, array( 'Scraper_Auto_Shop_Plugin', 'on_deactivate' ) );

// Initialize
if ( did_action( 'plugins_loaded' ) ) {
	Scraper_Auto_Shop_Plugin::init();
} else {
	add_action( 'plugins_loaded', array( 'Scraper_Auto_Shop_Plugin', 'init' ) );
}
