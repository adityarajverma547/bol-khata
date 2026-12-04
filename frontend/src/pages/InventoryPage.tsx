import React, { useState } from "react";
import { Minus, Package, Plus } from "lucide-react";
import { api } from "../api/client";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { Input } from "../components/Input";
import { Skeleton } from "../components/Skeleton";
import { StatusPill } from "../components/StatusPill";
import { useApp } from "../state/AppContext";

export const InventoryPage: React.FC = () => {
  const { dashboard, refreshState } = useApp();
  const items = dashboard?.inventory || [];
  const pos = dashboard?.purchase_orders || [];

  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState("");
  const [unit, setUnit] = useState("kg");
  const [unitPrice, setUnitPrice] = useState("");
  const [stockQty, setStockQty] = useState("");
  const [threshold, setThreshold] = useState("10");
  const [aliases, setAliases] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleAddItem = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await api.addInventoryItem({
        name,
        aliases,
        unit,
        unit_price: Number(unitPrice),
        stock_qty: Number(stockQty),
        low_stock_threshold: Number(threshold),
      });
      setName("");
      setUnitPrice("");
      setStockQty("");
      setAliases("");
      setShowAdd(false);
      await refreshState();
    } catch (err: any) {
      setError(err.message || "Could not add item.");
    } finally {
      setBusy(false);
    }
  };

  const handleAdjust = async (itemId: number, delta: number) => {
    setError(null);
    try {
      await api.adjustInventory(itemId, delta);
      await refreshState();
    } catch (err: any) {
      setError(err.message || "Could not update stock.");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Inventory</h1>
          <p className="text-sm text-ink-secondary">
            Add items, adjust stock, or say &ldquo;20 kilo atta stock mein add kar do&rdquo; by voice.
          </p>
        </div>

        <Button variant="primary" size="sm" onClick={() => setShowAdd(!showAdd)}>
          <Plus size={15} />
          Add item
        </Button>
      </div>

      {error && (
        <div className="rounded-2xl bg-red-500/10 border border-red-500/20 px-4 py-3 text-xs text-red-600 dark:text-red-400">
          {error}
        </div>
      )}

      {showAdd && (
        <Card className="p-6 space-y-4">
          <h2 className="text-base font-semibold">Add new inventory item</h2>
          <form onSubmit={handleAddItem} className="grid gap-4 sm:grid-cols-3">
            <Input
              label="Item name"
              placeholder="e.g. besan"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
            <Input
              label="Unit"
              placeholder="kg, pack, litre"
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
              required
            />
            <Input
              label="Price per unit (₹)"
              type="number"
              min="1"
              step="0.5"
              placeholder="85"
              value={unitPrice}
              onChange={(e) => setUnitPrice(e.target.value)}
              required
            />
            <Input
              label="Opening stock"
              type="number"
              min="0"
              step="0.5"
              placeholder="25"
              value={stockQty}
              onChange={(e) => setStockQty(e.target.value)}
              required
            />
            <Input
              label="Low-stock alert below"
              type="number"
              min="0"
              value={threshold}
              onChange={(e) => setThreshold(e.target.value)}
              required
            />
            <Input
              label="Voice aliases (optional)"
              placeholder="gram flour,kadalai maavu"
              value={aliases}
              onChange={(e) => setAliases(e.target.value)}
            />
            <div className="sm:col-span-3 flex gap-2">
              <Button type="submit" size="sm" disabled={busy}>
                {busy ? "Saving..." : "Save item"}
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => setShowAdd(false)}>
                Cancel
              </Button>
            </div>
          </form>
        </Card>
      )}

      {!dashboard ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
        </div>
      ) : items.length === 0 ? (
        <Card className="p-12 text-center space-y-2">
          <Package size={28} className="mx-auto text-ink-secondary opacity-60" />
          <p className="text-sm font-medium">No inventory items</p>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => {
            const low = item.stock_qty < item.low_stock_threshold;
            return (
              <Card key={item.id} className="p-5 flex flex-col justify-between gap-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="text-base font-semibold capitalize">{item.name}</h2>
                    <p className="text-xs text-ink-secondary">
                      ₹{item.unit_price.toFixed(0)} / {item.unit}
                    </p>
                  </div>
                  <StatusPill tone={low ? "danger" : "success"}>
                    {low ? "Low stock" : "In stock"}
                  </StatusPill>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-hairline">
                  <span className="text-2xl font-bold tabular-nums">
                    {item.stock_qty}{" "}
                    <span className="text-xs font-normal text-ink-secondary">{item.unit}</span>
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleAdjust(item.id, -5)}
                      aria-label={`Remove 5 ${item.unit} from ${item.name}`}
                      className="inline-flex items-center justify-center h-8 w-8 rounded-xl border border-hairline text-ink-secondary hover:text-ink hover:bg-black/5 dark:hover:bg-white/10"
                    >
                      <Minus size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAdjust(item.id, 10)}
                      aria-label={`Add 10 ${item.unit} to ${item.name}`}
                      className="inline-flex items-center gap-1 h-8 px-2.5 rounded-xl border border-hairline text-xs font-medium text-ink-secondary hover:text-ink hover:bg-black/5 dark:hover:bg-white/10"
                    >
                      <Plus size={13} />
                      10
                    </button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {pos.length > 0 && (
        <div className="space-y-3 pt-2">
          <h2 className="text-sm font-semibold text-ink-secondary">Purchase Orders</h2>
          <Card className="divide-y divide-hairline">
            {pos.map((po) => (
              <div key={po.id} className="flex items-center justify-between px-5 py-3.5 text-sm">
                <div>
                  <p className="font-medium">
                    PO #{po.id} • {po.qty} {po.item}
                  </p>
                  <p className="text-xs text-ink-secondary">{po.reason}</p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-semibold tabular-nums">₹{po.total_amount.toFixed(0)}</span>
                  <StatusPill
                    tone={
                      po.status === "approved" || po.status === "draft"
                        ? "success"
                        : po.status === "pending_approval"
                        ? "warning"
                        : "danger"
                    }
                  >
                    {po.status}
                  </StatusPill>
                </div>
              </div>
            ))}
          </Card>
        </div>
      )}
    </div>
  );
};
