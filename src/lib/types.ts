export type UserRole =
  | "uploader"
  | "check_encashment_approver"
  | "order_manager"
  | "cx_agent"
  | "admin";

export type PaymentMethod = "credit_card" | "money_order" | "cheque";

export type EncashmentStatus =
  | "pending"
  | "deposited"
  | "encashed"
  | "rejected"
  | "on_hold";

export type OrderStatus =
  | "pending"
  | "ordered"
  | "completed"
  | "bounced"
  | "on_hold"
  | "cancelled";

export type CxStatus =
  | "contacted_awaiting_response"
  | "customer_confirmed_sending"
  | "resolved"
  | "cannot_reach"
  | "escalated";

export type RefundStatus =
  | "pending"
  | "issued"
  | "claimed"
  | "expired"
  | "returned_to_company";

// Per-item fulfillment tracking. An order "opts in" to the computed
// pending/completed status flow the moment any of its order_items rows has
// a non-null value here — see hasItemLevelTracking() in format.ts. Legacy
// order_items rows (created before this existed) stay null forever; nothing
// backfills them.
export type ItemFulfillmentStatus = "pending" | "wro_created" | "placed" | "refund";

export type EntryMode = "manual" | "imported";

export type ExtractionStatus = "pending" | "done" | "failed";

export interface Profile {
  id: string;
  full_name: string | null;
  email: string | null;
  role: UserRole[];
  created_at: string;
}

export interface ItemRow {
  id: string;
  item_number: string;
  item_name: string | null;
  size: string | null;
  color: string | null;
  last_price: number | null;
  created_at: string;
  updated_at: string;
}

export interface CustomerRow {
  id: string;
  customer_name: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  zip: string | null;
  created_at: string;
  updated_at: string;
}

export interface MailOrderRow {
  id: string;
  uploader_id: string;
  file_path: string | null;
  original_filename: string | null;
  mime_type: string | null;
  entry_mode: EntryMode;
  extraction_status: ExtractionStatus;
  date_received: string | null;
  form_no: string | null;
  customer_name: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  zip: string | null;
  customer_id: string | null;
  payment_method: PaymentMethod | null;
  credit_card_number: string | null;
  credit_card_expiry: string | null;
  credit_card_cvv: string | null;
  money_order_number: string | null;
  cheque_number: string | null;
  amount_received: number | null;
  mail_order_amount: number | null;
  discount_type: "percentage" | "flat" | null;
  discount_value: number | null;
  shipping_fee: number | null;
  tax_amount: number | null;
  promo_code: string | null;
  encashment_status: EncashmentStatus;
  date_deposited: string | null;
  date_encashed: string | null;
  order_status: OrderStatus;
  assignee_id: string | null;
  shopify_order_number: string | null;
  items_ordered: string | null;
  shopify_order_value: number | null;
  order_placement_remarks: string | null;
  refund_amount: number | null;
  refund_confirmation: string | null;
  refund_status: RefundStatus | null;
  date_refund_issued: string | null;
  refund_reaching_on: string | null;
  form_saved_at: string | null;
  placed_date: string | null;
  created_at: string;
  updated_at: string;
}

export interface OrderItemRow {
  id: string;
  mail_order_id: string;
  position: number;
  item_number: string | null;
  item_name: string | null;
  size: string | null;
  color: string | null;
  qty: number | null;
  unit_price: number | null;
  line_total: number | null;
  fulfillment_status: ItemFulfillmentStatus | null;
  qty_placed: number | null;
}

export type InstrumentType = "money_order" | "cheque";

export interface PaymentInstrumentRow {
  id: string;
  mail_order_id: string;
  position: number;
  instrument_type: InstrumentType;
  instrument_number: string | null;
  amount: number | null;
  encashment_status: EncashmentStatus;
  date_deposited: string | null;
  date_encashed: string | null;
  created_at: string;
}

export interface RemarkRow {
  id: string;
  mail_order_id: string;
  user_id: string;
  user_name: string;
  role: string;
  content: string;
  created_at: string;
}

export interface CxLogRow {
  id: string;
  mail_order_id: string;
  cx_user_id: string;
  cx_user_name: string;
  status: CxStatus;
  notes: string | null;
  created_at: string;
}

export interface ImportBatchRow {
  id: string;
  filename: string;
  imported_by: string | null;
  imported_by_name: string | null;
  row_count: number;
  skipped_count: number;
  skip_reasons: Array<{ row: number; reason: string }>;
  imported_at: string;
  undone_at: string | null;
  undone_by_name: string | null;
}
