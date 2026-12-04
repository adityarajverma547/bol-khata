import type { Customer, DashboardState, LedgerEntry, Shop, User } from "../types";

async function request<T>(url: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(url, {
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
    ...options,
  });

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      if (data?.detail) {
        message = typeof data.detail === "string" ? data.detail : JSON.stringify(data.detail);
      }
    } catch {
      // ignore parse error
    }
    throw new Error(message);
  }
  return res.json();
}

export const api = {
  me: () => request<{ user: User; shop: Shop }>("/api/auth/me"),
  signup: (payload: {
    email: string;
    password: string;
    full_name: string;
    shop_name: string;
    preferred_language: string;
  }) =>
    request<{ user: User; shop: Shop }>("/api/auth/signup", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  signin: (payload: { email: string; password: string }) =>
    request<{ user: User; shop: Shop }>("/api/auth/signin", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  demoSignin: () =>
    request<{ user: User; shop: Shop }>("/api/auth/demo", { method: "POST" }),
  signout: () => request<{ status: string }>("/api/auth/signout", { method: "POST" }),

  getState: () => request<DashboardState>("/api/state"),
  resetDemo: () => request<{ status: string; state: DashboardState }>("/api/reset", { method: "POST" }),

  listCustomers: (q = "") =>
    request<{ customers: Customer[] }>(`/api/customers?q=${encodeURIComponent(q)}`),
  createCustomer: (payload: {
    name: string;
    shop_name: string;
    phone: string;
    credit_limit: number;
    opening_balance: number;
  }) =>
    request<{ customer_id: number; state: DashboardState }>("/api/customers", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  getCustomer: (id: number) =>
    request<{ customer: Customer; entries: LedgerEntry[] }>(`/api/customers/${id}`),
  addCredit: (customerId: number, payload: { item: string; qty: number; amount: number }) =>
    request<{ result: any; state: DashboardState }>(`/api/customers/${customerId}/credit`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  addPayment: (customerId: number, payload: { amount: number; note: string }) =>
    request<{ result: any; state: DashboardState }>(`/api/customers/${customerId}/payment`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  undoTransaction: (txnId: number) =>
    request<{ result: any; state: DashboardState }>(`/api/ledger/${txnId}/undo`, {
      method: "POST",
    }),
  resolveApproval: (approvalId: number, decision: "approved" | "rejected") =>
    request<{ result: any; state: DashboardState }>(`/api/approvals/${approvalId}/resolve`, {
      method: "POST",
      body: JSON.stringify({ decision }),
    }),
  addInventoryItem: (payload: {
    name: string;
    aliases: string;
    unit: string;
    unit_price: number;
    stock_qty: number;
    low_stock_threshold: number;
  }) =>
    request<{ item_id: number; state: DashboardState }>("/api/inventory", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  adjustInventory: (itemId: number, delta: number) =>
    request<{ stock_qty: number; state: DashboardState }>(`/api/inventory/${itemId}/adjust`, {
      method: "POST",
      body: JSON.stringify({ delta }),
    }),
};
