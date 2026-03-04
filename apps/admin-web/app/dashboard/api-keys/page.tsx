"use client";

import { useEffect, useState } from "react";
import { api, ApiError, type ApiKeyRecord } from "@/lib/api";

export default function ApiKeysPage() {
  const [keys, setKeys] = useState<ApiKeyRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [createdKey, setCreatedKey] = useState<string | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);

  function load() {
    setLoading(true);
    setError("");
    api<ApiKeyRecord[]>("/api/api-keys")
      .then(setKeys)
      .catch((err) => {
        setKeys([]);
        setError(err instanceof ApiError ? err.message : "Failed to load API keys");
      })
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    load();
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const name = newName.trim();
    if (!name) return;
    setCreating(true);
    setError("");
    setCreatedKey(null);
    try {
      const r = await api<{ key: string; name: string; keyPrefix: string; message: string }>("/api/api-keys", {
        method: "POST",
        body: JSON.stringify({ name }),
      });
      setCreatedKey(r.key);
      setNewName("");
      load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to create API key");
    } finally {
      setCreating(false);
    }
  }

  async function revoke(id: string) {
    setRevokingId(id);
    setError("");
    try {
      await api(`/api/api-keys/${id}`, { method: "DELETE" });
      load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to revoke");
    } finally {
      setRevokingId(null);
    }
  }

  return (
    <div>
      <h1 style={{ margin: "0 0 1.5rem", fontSize: "1.5rem", fontWeight: 700 }}>API keys</h1>
      {error && <p style={{ color: "var(--danger)", marginBottom: "1rem" }}>{error}</p>}

      <section style={{ marginBottom: "2rem" }}>
        <h2 style={{ fontSize: "1.1rem", marginBottom: "0.75rem" }}>Create key</h2>
        <form
          onSubmit={handleCreate}
          style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", alignItems: "center" }}
        >
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Key name"
            style={{
              padding: "0.5rem 0.75rem",
              border: "1px solid var(--border)",
              borderRadius: "var(--radius)",
              background: "var(--bg)",
              color: "var(--text)",
              minWidth: "180px",
            }}
          />
          <button
            type="submit"
            disabled={creating || !newName.trim()}
            style={{
              padding: "0.5rem 1rem",
              background: "var(--accent)",
              border: "none",
              borderRadius: "var(--radius)",
              color: "white",
              fontWeight: 600,
            }}
          >
            {creating ? "Creating…" : "Create"}
          </button>
        </form>
        {createdKey && (
          <div
            style={{
              marginTop: "1rem",
              padding: "1rem",
              background: "var(--bg-subtle)",
              border: "1px solid var(--border)",
              borderRadius: "var(--radius)",
              fontSize: "0.875rem",
            }}
          >
            <strong>Copy the key now — it won’t be shown again:</strong>
            <pre style={{ margin: "0.5rem 0 0", overflow: "auto", wordBreak: "break-all" }}>{createdKey}</pre>
          </div>
        )}
      </section>

      <section>
        <h2 style={{ fontSize: "1.1rem", marginBottom: "0.75rem" }}>Keys</h2>
        {loading ? (
          <p style={{ color: "var(--text-muted)" }}>Loading…</p>
        ) : keys.length === 0 ? (
          <p style={{ color: "var(--text-muted)" }}>No API keys yet.</p>
        ) : (
          <div
            style={{
              background: "var(--surface)",
              border: "1px solid var(--border)",
              borderRadius: "var(--radius)",
              overflow: "hidden",
            }}
          >
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr style={{ borderBottom: "1px solid var(--border)", textAlign: "left" }}>
                  <th style={{ padding: "0.75rem", fontWeight: 600 }}>Name</th>
                  <th style={{ padding: "0.75rem", fontWeight: 600 }}>Prefix</th>
                  <th style={{ padding: "0.75rem", fontWeight: 600 }}>Last used</th>
                  <th style={{ padding: "0.75rem", fontWeight: 600 }}>Created</th>
                  <th style={{ padding: "0.75rem", fontWeight: 600 }}></th>
                </tr>
              </thead>
              <tbody>
                {keys.map((k) => (
                  <tr key={k.id} style={{ borderBottom: "1px solid var(--border)" }}>
                    <td style={{ padding: "0.75rem" }}>{k.name}</td>
                    <td style={{ padding: "0.75rem", fontFamily: "monospace" }}>{k.keyPrefix}…</td>
                    <td style={{ padding: "0.75rem", color: "var(--text-muted)" }}>
                      {k.lastUsedAt ? new Date(k.lastUsedAt).toLocaleString() : "—"}
                    </td>
                    <td style={{ padding: "0.75rem", color: "var(--text-muted)" }}>
                      {new Date(k.createdAt).toLocaleString()}
                    </td>
                    <td style={{ padding: "0.75rem" }}>
                      <button
                        type="button"
                        disabled={revokingId === k.id}
                        onClick={() => revoke(k.id)}
                        style={{
                          padding: "0.35rem 0.65rem",
                          fontSize: "0.8125rem",
                          background: "var(--danger)",
                          border: "none",
                          borderRadius: "var(--radius)",
                          color: "white",
                          fontWeight: 500,
                        }}
                      >
                        {revokingId === k.id ? "Revoking…" : "Revoke"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
