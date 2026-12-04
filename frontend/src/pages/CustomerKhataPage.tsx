import React, { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Banknote, Phone, Plus, Printer, Share2 } from "lucide-react";
import { api } from "../api/client";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { Input } from "../components/Input";
import { LedgerRow } from "../components/LedgerRow";
import { Skeleton } from "../components/Skeleton";
import type { Customer, LedgerEntry } from "../types";
import { useApp } from "../state/AppContext";

export const CustomerKhataPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const { dashboard, refreshState } = useApp();

  const [customer, setCustomer] = useState<Customer | null>(null);
  const [entries, setEntries] = useState<LedgerEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [modalMode, setModalMode] = useState<"credit" | "payment" | null>(null);
  const [item, setItem] = useState("cheeni");
  const [qty, setQty] = useState("1");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("Cash payment");
  const [submitting, setSubmitting] = useState(false);

  const loadDetail = useCallback(async () => {
    if (!id) return;
    try {
      const data = await api.getCustomer(Number(id));
      setCustomer(data.customer);
      setEntries(data.entries);
      setError(null);
    } catch (err: any) {
      setError(err.message || "Could not load customer khata.");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail, dashboard]);

  const handleSubmitModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customer) return;
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      if (modalMode === "credit") {
        const res = await api.addCredit(customer.id, {
          item,
          qty: Number(qty),
          amount: Number(amount),
        });
        setNotice(res.result?.message || "Credit recorded.");
      } else if (modalMode === "payment") {
        const res = await api.addPayment(customer.id, {
          amount: Number(amount),
          note,
        });
        setNotice(res.result?.message || "Payment recorded.");
      }
      setModalMode(null);
      setAmount("");
      await refreshState();
      await loadDetail();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleUndo = async (txnId: number) => {
    setSubmitting(true);
    setError(null);
    try {
      const res = await api.undoTransaction(txnId);
      setNotice(res.result?.message || "Reversing entry posted.");
      await refreshState();
      await loadDetail();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleShareWhatsApp = () => {
    if (!customer) return;
    const text = `Namaste ${customer.name}, your current Bol-Khata balance is ₹${customer.balance.toFixed(0)} (Credit limit: ₹${customer.credit_limit.toFixed(0)}).`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener");
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-36" />
        <Skeleton className="h-64" />
      </div>
    );
  }

  if (!customer) {
    return (
      <Card className="p-8 text-center space-y-3">
        <p className="text-sm font-medium">{error || "Customer not found"}</p>
        <Link to="/app/khata">
          <Button variant="secondary" size="sm">Back to Khata</Button>
        </Link>
      </Card>
    );
  }

  const pct = Math.min(100, Math.round((customer.balance / Math.max(1, customer.credit_limit)) * 100));
  const barColor = pct >= 90 ? "bg-red-500" : pct >= 70 ? "bg-amber-500" : "bg-accent";

  return (
    <div className="space-y-6">
      <Link
        to="/app/khata"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-secondary hover:text-ink"
      >
        <ArrowLeft size={14} />
        All customers
      </Link>

      {/* Header Card */}
      <Card className="p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">{customer.name}</h1>
            <p className="text-sm text-ink-secondary flex items-center gap-2 mt-1">
              <span>{customer.shop_name}</span>
              <span>•</span>
              <span className="inline-flex items-center gap-1">
                <Phone size={13} />
                {customer.phone}
              </span>
            </p>
          </div>

          <div className="sm:text-right">
            <span className="text-xs text-ink-secondary">Total balance owed</span>
            <p
              className={`text-3xl font-bold tabular-nums ${
                customer.balance > 0
                  ? "text-red-600 dark:text-red-400"
                  : "text-emerald-600 dark:text-emerald-400"
              }`}
            >
              ₹{customer.balance.toFixed(0)}
            </p>
          </div>
        </div>

        {/* Credit Limit Progress Bar */}
        <div className="space-y-1.5">
          <div className="flex justify-between text-xs text-ink-secondary">
            <span>Credit utilization ({pct}%)</span>
            <span>Limit ₹{customer.credit_limit.toFixed(0)}</span>
          </div>
          <div className="h-2.5 w-full rounded-full bg-black/5 dark:bg-white/10 overflow-hidden">
            <div className={`h-full rounded-full transition-all duration-300 ${barColor}`} style={{ width: `${pct}%` }} />
          </div>
        </div>

        {/* Actions */}
        <div className="flex flex-wrap gap-2.5 pt-1">
          <Button variant="primary" size="sm" onClick={() => setModalMode("credit")}>
            <Plus size={15} />
            Add credit
          </Button>
          <Button variant="secondary" size="sm" onClick={() => setModalMode("payment")}>
            <Banknote size={15} />
            Record payment
          </Button>
          <Button variant="ghost" size="sm" onClick={handleShareWhatsApp}>
            <Share2 size={15} />
            WhatsApp statement
          </Button>
          <Button variant="ghost" size="sm" onClick={() => window.print()}>
            <Printer size={15} />
            Print / PDF
          </Button>
        </div>
      </Card>

      {error && (
        <div className="rounded-2xl bg-red-500/10 border border-red-500/20 px-4 py-3 text-xs text-red-600 dark:text-red-400">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/20 px-4 py-3 text-xs text-emerald-700 dark:text-emerald-300">
          {notice}
        </div>
      )}

      {/* Inline Add Credit / Record Payment Form */}
      {modalMode && (
        <Card className="p-6 space-y-4">
          <h2 className="text-base font-semibold">
            {modalMode === "credit" ? "Add credit entry" : "Record customer payment"}
          </h2>
          <form onSubmit={handleSubmitModal} className="grid gap-4 sm:grid-cols-3">
            {modalMode === "credit" ? (
              <>
                <Input label="Item" value={item} onChange={(e) => setItem(e.target.value)} required />
                <Input
                  label="Quantity"
                  type="number"
                  step="0.5"
                  min="0.1"
                  value={qty}
                  onChange={(e) => setQty(e.target.value)}
                  required
                />
                <Input
                  label="Amount (₹)"
                  type="number"
                  min="1"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  required
                />
              </>
            ) : (
              <>
                <Input
                  label="Payment amount (₹)"
                  type="number"
                  min="1"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  required
                />
                <Input
                  label="Note"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  className="sm:col-span-2"
                />
              </>
            )}
            <div className="sm:col-span-3 flex gap-2">
              <Button type="submit" size="sm" disabled={submitting}>
                {submitting ? "Saving..." : "Save entry"}
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => setModalMode(null)}>
                Cancel
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* Ledger Timeline */}
      <Card className="p-6">
        <h2 className="text-base font-semibold mb-3">Ledger Statement (Append-Only)</h2>
        {entries.length === 0 ? (
          <p className="text-xs text-ink-secondary py-8 text-center">
            No ledger entries yet for this customer.
          </p>
        ) : (
          <div>
            {entries.map((entry) => (
              <LedgerRow
                key={entry.id}
                entry={entry}
                onUndo={handleUndo}
                undoLoading={submitting}
              />
            ))}
          </div>
        )}
      </Card>
    </div>
  );
};
