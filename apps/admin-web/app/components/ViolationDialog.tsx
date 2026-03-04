"use client";

import { useState } from "react";

interface ViolationDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (reason: string, violationType: string) => void;
  loading?: boolean;
}

const VIOLATION_TYPES = [
  { value: "No Payment", label: "No Payment" },
  { value: "Overstay", label: "Overstay" },
  { value: "Wrong Zone", label: "Wrong Zone" },
];

export function ViolationDialog({ isOpen, onClose, onSubmit, loading = false }: ViolationDialogProps) {
  const [reason, setReason] = useState("");
  const [violationType, setViolationType] = useState("Overstay");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (reason.trim()) {
      onSubmit(reason.trim(), violationType);
      setReason("");
      setViolationType("Overstay");
    }
  };

  const handleClose = () => {
    if (!loading) {
      setReason("");
      setViolationType("Overstay");
      onClose();
    }
  };

  if (!isOpen) return null;

  return (
    <div
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: "rgba(0, 0, 0, 0.5)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 1000,
      }}
      onClick={handleClose}
    >
      <div
        style={{
          backgroundColor: "var(--surface)",
          border: "1px solid var(--border)",
          borderRadius: "12px",
          padding: "1.5rem",
          width: "90%",
          maxWidth: "500px",
          maxHeight: "90vh",
          overflow: "auto",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <h2 style={{ margin: "0 0 1rem 0", fontSize: "1.25rem", color: "var(--text)" }}>
          Record Violation
        </h2>

        <form onSubmit={handleSubmit}>
          <div style={{ marginBottom: "1rem" }}>
            <label style={{ display: "block", marginBottom: "0.5rem", color: "var(--text)", fontSize: "0.875rem", fontWeight: 500 }}>
              Violation Type
            </label>
            <select
              value={violationType}
              onChange={(e) => setViolationType(e.target.value)}
              disabled={loading}
              style={{
                width: "100%",
                padding: "0.5rem 0.75rem",
                border: "1px solid var(--border)",
                borderRadius: "6px",
                backgroundColor: "var(--surface)",
                color: "var(--text)",
                fontSize: "0.9375rem",
              }}
            >
              {VIOLATION_TYPES.map((type) => (
                <option key={type.value} value={type.value}>
                  {type.label}
                </option>
              ))}
            </select>
          </div>

          <div style={{ marginBottom: "1.5rem" }}>
            <label style={{ display: "block", marginBottom: "0.5rem", color: "var(--text)", fontSize: "0.875rem", fontWeight: 500 }}>
              Reason
            </label>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              disabled={loading}
              placeholder="Enter violation reason..."
              rows={3}
              style={{
                width: "100%",
                padding: "0.5rem 0.75rem",
                border: "1px solid var(--border)",
                borderRadius: "6px",
                backgroundColor: "var(--surface)",
                color: "var(--text)",
                fontSize: "0.9375rem",
                resize: "vertical",
                fontFamily: "inherit",
              }}
            />
          </div>

          <div style={{ display: "flex", gap: "0.75rem", justifyContent: "flex-end" }}>
            <button
              type="button"
              onClick={handleClose}
              disabled={loading}
              style={{
                padding: "0.5rem 1rem",
                background: "var(--surface)",
                color: "var(--text)",
                border: "1px solid var(--border)",
                borderRadius: "6px",
                fontWeight: 600,
                cursor: loading ? "not-allowed" : "pointer",
                fontSize: "0.9375rem",
                opacity: loading ? 0.6 : 1,
              }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading || !reason.trim()}
              style={{
                padding: "0.5rem 1rem",
                background: loading || !reason.trim() ? "var(--text-muted)" : "var(--danger)",
                color: "white",
                border: "none",
                borderRadius: "6px",
                fontWeight: 600,
                cursor: loading || !reason.trim() ? "not-allowed" : "pointer",
                fontSize: "0.9375rem",
                opacity: loading || !reason.trim() ? 0.6 : 1,
              }}
            >
              {loading ? "Recording..." : "Record Violation"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
