"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

const API = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://fsqpeuulaglnnwfyxndj.supabase.co";
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_27Jb43sOATe3CJlIEP-zVQ_-QFD6HOB";
const SESSION_KEY = "youjiu-cms-session";

export type CRMProfile = {
  user_id: string;
  username: string;
  email: string;
  full_name: string;
  role: "admin" | "sales" | "finance" | "factory";
  factory_id: string | null;
  is_active: boolean;
  created_at?: string;
};

type CRMAuthContextValue = {
  token: string;
  userId: string;
  profile: CRMProfile | null;
  authReady: boolean;
  authError: string;
  req: <T>(path: string, init?: RequestInit) => Promise<T>;
  login: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
};

const CRMAuthContext = createContext<CRMAuthContextValue | null>(null);

const headers = (token: string) => ({
  apikey: KEY,
  Authorization: "Bearer " + token,
  "Content-Type": "application/json",
});

export function CRMAuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState("");
  const [userId, setUserId] = useState("");
  const [profile, setProfile] = useState<CRMProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState("");

  const establish = useCallback(async (accessToken: string, refreshToken: string) => {
    const userResponse = await fetch(API + "/auth/v1/user", {
      headers: { apikey: KEY, Authorization: "Bearer " + accessToken },
      cache: "no-store",
    });
    if (!userResponse.ok) throw new Error("登录会话校验失败。");
    const user = await userResponse.json() as { id: string };

    const profileResponse = await fetch(
      API + "/rest/v1/crm_user_profiles?select=user_id,username,email,full_name,role,factory_id,is_active&user_id=eq." +
        encodeURIComponent(user.id) + "&limit=1",
      { headers: { apikey: KEY, Authorization: "Bearer " + accessToken }, cache: "no-store" },
    );
    if (!profileResponse.ok) throw new Error("读取 CRM 权限失败，请联系管理员。");
    const rows = await profileResponse.json() as CRMProfile[];
    const currentProfile = rows[0];
    if (!currentProfile || !currentProfile.is_active) {
      await fetch(API + "/auth/v1/logout", {
        method: "POST",
        headers: { apikey: KEY, Authorization: "Bearer " + accessToken },
      });
      throw new Error("账号尚未获得 CRM 授权或已被禁用。");
    }

    setToken(accessToken);
    setUserId(user.id);
    setProfile(currentProfile);
    setAuthError("");
    setAuthReady(true);
    localStorage.setItem(SESSION_KEY, JSON.stringify({ refresh_token: refreshToken }));
  }, []);

  useEffect(() => {
    let active = true;
    try {
      const saved = localStorage.getItem(SESSION_KEY);
      const value = saved ? JSON.parse(saved) as { refresh_token?: string } : null;
      if (value?.refresh_token) {
        void (async () => {
          try {
            const response = await fetch(API + "/auth/v1/token?grant_type=refresh_token", {
              method: "POST",
              headers: { apikey: KEY, "Content-Type": "application/json" },
              body: JSON.stringify({ refresh_token: value.refresh_token }),
            });
            const result = await response.json() as { access_token?: string; refresh_token?: string };
            if (!response.ok || !result.access_token || !result.refresh_token) {
              throw new Error("登录状态已过期，请重新登录。");
            }
            if (active) await establish(result.access_token, result.refresh_token);
          } catch (error) {
            localStorage.removeItem(SESSION_KEY);
            if (active) {
              setAuthError(error instanceof Error ? error.message : "登录状态已过期，请重新登录。");
              setAuthReady(true);
            }
          }
        })();
      } else {
        setAuthReady(true);
      }
    } catch {
      localStorage.removeItem(SESSION_KEY);
      setAuthReady(true);
    }
    return () => { active = false; };
  }, [establish]);

  const req = useCallback(async <T,>(path: string, init: RequestInit = {}): Promise<T> => {
    if (!token) throw new Error("登录状态已失效，请重新登录。");
    const response = await fetch(API + "/rest/v1/" + path, {
      ...init,
      headers: { ...headers(token), ...(init.headers || {}) },
      cache: "no-store",
    });
    if (!response.ok) throw new Error((await response.text()) || ("HTTP " + response.status));
    if (response.status === 204) return undefined as T;
    const body = await response.text();
    return (body ? JSON.parse(body) : undefined) as T;
  }, [token]);

  const login = useCallback(async (username: string, password: string) => {
    setAuthError("");
    const response = await fetch(API + "/functions/v1/crm-login", {
      method: "POST",
      headers: { apikey: KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ username: username.trim(), password }),
      cache: "no-store",
    });
    const result = await response.json() as { access_token?: string; refresh_token?: string; error?: string };
    if (!response.ok || !result.access_token || !result.refresh_token) {
      throw new Error(result.error || "账号或密码错误。");
    }
    await establish(result.access_token, result.refresh_token);
    setAuthReady(true);
  }, [establish]);

  const logout = useCallback(async () => {
    try {
      if (token) {
        await fetch(API + "/auth/v1/logout", {
          method: "POST",
          headers: { apikey: KEY, Authorization: "Bearer " + token },
        });
      }
    } finally {
      localStorage.removeItem(SESSION_KEY);
      setToken("");
      setUserId("");
      setProfile(null);
      setAuthError("");
      setAuthReady(true);
    }
  }, [token]);

  const value = useMemo(() => ({
    token, userId, profile, authReady, authError, req, login, logout,
  }), [token, userId, profile, authReady, authError, req, login, logout]);

  return <CRMAuthContext.Provider value={value}>{children}</CRMAuthContext.Provider>;
}

export function useCRMAuth() {
  const value = useContext(CRMAuthContext);
  if (!value) throw new Error("useCRMAuth 必须在 CRMAuthProvider 内使用。");
  return value;
}
