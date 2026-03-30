"use client";

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import {
  api,
  getToken,
  setToken,
  clearToken,
  getDeviceId,
  setRefreshToken,
  clearRefreshToken,
  getRefreshToken,
  type User,
} from "./api";

const INACTIVITY_MS = 15 * 60 * 1000;

type AuthState = {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
};

const AuthContext = createContext<AuthState | null>(null);

const ALLOWED_ROLES: User["role"][] = ["MARSHAL"];

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const lastActivity = useRef(Date.now());

  const logout = useCallback(() => {
    const refreshToken = getRefreshToken();
    if (refreshToken) {
      api("/api/auth/logout", {
        method: "POST",
        body: JSON.stringify({ refreshToken }),
      }).catch(() => {});
    }
    clearToken();
    clearRefreshToken();
    setUser(null);
  }, []);

  useEffect(() => {
    const token = getToken();
    if (!token) {
      setLoading(false);
      return;
    }
    api<{ id: string; email: string; name: string | null; city: string | null; role: User["role"] }>("/api/auth/me")
      .then((u) => {
        if (ALLOWED_ROLES.includes(u.role)) setUser(u);
        else clearToken();
      })
      .catch(() => clearToken())
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!user) return;
    const onActivity = () => { lastActivity.current = Date.now(); };
    window.addEventListener("mousemove", onActivity);
    window.addEventListener("keydown", onActivity);
    window.addEventListener("click", onActivity);
    const t = setInterval(() => {
      if (Date.now() - lastActivity.current >= INACTIVITY_MS) {
        logout();
      }
    }, 60 * 1000);
    return () => {
      window.removeEventListener("mousemove", onActivity);
      window.removeEventListener("keydown", onActivity);
      window.removeEventListener("click", onActivity);
      clearInterval(t);
    };
  }, [user, logout]);

  const login = async (email: string, password: string) => {
    const data = await api<{ token: string; refreshToken: string; user: User }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password, deviceId: getDeviceId() }),
    });
    if (!ALLOWED_ROLES.includes(data.user.role)) {
      clearToken();
      throw new Error("Marshal access only. Use the admin app for other roles.");
    }
    setToken(data.token);
    setRefreshToken(data.refreshToken);
    setUser(data.user);
    lastActivity.current = Date.now();
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
