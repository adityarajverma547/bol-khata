export interface User {
  id: number;
  email: string;
  full_name: string;
  is_demo: boolean;
}

export interface Shop {
  id: number;
  name: string;
  preferred_language: string;
}

export interface Customer {
  id: number;
  name: string;
  shop_name: string;
  phone: string;
  credit_limit: number;
  balance: number;
  available_credit?: number;
}

export interface LedgerEntry {
  id: number;
  customer_id: number;
  item: string;
  qty: number;
  amount: number;
  entry_type: "credit" | "payment" | "reversal";
  source: "voice" | "chat" | "manual";
  reversed_txn_id: number | null;
  is_reversed: boolean;
  status: string;
  created_at: string;
}

export interface InventoryItem {
  id: number;
  name: string;
  aliases: string;
  unit: string;
  unit_price: number;
  stock_qty: number;
  low_stock_threshold: number;
}

export interface Approval {
  id: number;
  kind: string;
  details: string;
  details_parsed: Record<string, any>;
  status: "pending" | "approved" | "rejected";
  created_at: string;
  resolved_at: string;
}

export interface AgentAction {
  id: number;
  tool_name: string;
  args: Record<string, any>;
  status: "done" | "waiting for human" | "rejected" | "blocked";
  summary: string;
  transcript: string;
  human_intervention: boolean;
  latency_ms: number;
  created_at: string;
}

export interface PurchaseOrder {
  id: number;
  item: string;
  qty: number;
  unit_price: number;
  total_amount: number;
  status: "draft" | "pending_approval" | "approved" | "rejected";
  reason: string;
  created_at: string;
}

export interface DashboardState {
  api_key_configured: boolean;
  model: string;
  customers: Customer[];
  inventory: InventoryItem[];
  approvals: Approval[];
  actions: AgentAction[];
  purchase_orders: PurchaseOrder[];
  counters: {
    automated: number;
    needing_human: number;
  };
}

export interface TranscriptMessage {
  id: string;
  speaker: "user" | "agent";
  text: string;
  timestamp: string;
}

export type OrbState = "idle" | "listening" | "thinking" | "speaking";
