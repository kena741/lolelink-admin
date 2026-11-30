"use client";
import React, { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { clearAdminTokens, setAdminTokens } from "@/lib/auth/adminTokenStore";
import { apiFetch } from "@/lib/backend/client";
import { ApiError } from "@/lib/backend/errors";

export const dynamic = "force-dynamic";

interface AdminLoginResponse {
    data: {
        session: {
            access_token: string;
            refresh_token: string;
        };
    };
}

function LoginContent() {
    const router = useRouter();
    const params = useSearchParams();
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [error, setError] = useState<string | null>(null);
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        const err = params.get("error");
        if (err && !error) {
            const map: Record<string, string> = {
                unauthorized: "You are not authorized to access that page.",
                forbidden:
                    "Your account signed in, but it is not an active admin. Ask a super admin to set is_active and a valid role on the admin record.",
                auth: "Authentication is required. Please sign in.",
                timeout: "Session check timed out. Please sign in again.",
            };
            setError(map[err] ?? "Please sign in to continue.");
        }
        if (err === "forbidden" || err === "auth") {
            clearAdminTokens();
        }
    }, [params, error]);

    const onSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError(null);
        const trimmed = email.trim().toLowerCase();
        if (!password) {
            setError("Password is required.");
            return;
        }
        setLoading(true);
        try {
            clearAdminTokens();
            const payload = await apiFetch<AdminLoginResponse>("/admin/auth/login", {
                method: "POST",
                body: { email: trimmed, password },
            });
            const access_token = payload.data?.session?.access_token;
            const refresh_token = payload.data?.session?.refresh_token;
            if (!access_token || !refresh_token) {
                throw new Error("Login failed. No session returned.");
            }
            setAdminTokens(access_token, refresh_token);
            const next = params.get("next") || "/admin/dashboard";
            router.replace(next);
        } catch (err: unknown) {
            const msg =
                err instanceof ApiError
                    ? err.message
                    : err instanceof Error
                      ? err.message
                      : "Failed to sign in.";
            setError(msg);
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="grid min-h-screen place-items-center bg-gray-50 px-6">
            <div className="w-full max-w-md rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
                <div className="mb-6 text-center">
                    <div className="mx-auto mb-3 h-10 w-10 rounded-lg bg-primary" />
                    <h1 className="text-lg font-semibold text-gray-900">Admin Login</h1>
                    <p className="mt-1 text-sm text-gray-600">Sign in with your admin email and password.</p>
                </div>
                <form onSubmit={onSubmit} className="space-y-4">
                    {error && (
                        <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                            {error}
                        </div>
                    )}
                    <div>
                        <label htmlFor="email" className="mb-1 block text-sm font-medium text-gray-700">Email</label>
                        <input
                            id="email"
                            type="email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="you@example.com"
                            className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 placeholder:text-gray-400 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                            required
                        />
                    </div>
                    <div>
                        <label htmlFor="password" className="mb-1 block text-sm font-medium text-gray-700">Password</label>
                        <input
                            id="password"
                            type="password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="Your password"
                            className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 placeholder:text-gray-400 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                            required
                        />
                    </div>
                    <button
                        type="submit"
                        disabled={loading}
                        className="inline-flex w-full items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-accent disabled:opacity-50"
                    >
                        {loading ? "Signing in…" : "Sign in"}
                    </button>
                </form>
            </div>
        </div>
    );
}

export default function LoginPage() {
    return (
        <Suspense>
            <LoginContent />
        </Suspense>
    );
}
