"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
    ArrowUpRight,
    Award,
    ChevronLeft,
    ChevronRight,
    Download,
    Link2,
    Loader2,
    Percent,
    RefreshCw,
    Search,
    Trophy,
    Unlink,
    UserPlus,
    Users,
    UserX,
    X,
} from "lucide-react";
import * as XLSX from "xlsx";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import {
    fetchProviders,
    fetchServiceCountsByProvider,
    updateProvider,
    type Provider,
} from "@/features/provider/providerSlice";
import { fetchSettings } from "@/features/settings/settingsSlice";
import {
    buildReferralAnalytics,
    countReferralsByProvider,
    wouldCreateReferralCycle,
} from "@/lib/provider-referrals";
import AdminPageHeader, { adminHeaderButtonClassName } from "@/components/AdminPageHeader";
import {
    AdminErrorAlert,
    AdminLoadingRow,
    AdminSegmentedControl,
} from "@/components/admin/admin-layout";
import { SearchSelect, type SearchSelectOption } from "@/components/SearchSelect";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useAdminPermissions } from "@/hooks/use-admin-permissions";
import { adminFetch } from "@/lib/admin-api";
import { formatBookingJobStatusLabel } from "@/lib/booking-status";
import type { CurrentHireLink, HireLinksPayload } from "@/lib/current-hire";
import { providerDisplayName } from "@/lib/booking-worker-options";
import { resolveProfileImageUrl } from "@/lib/media-url";
import { markAdminListFetched, shouldRefetchAdminList } from "@/lib/admin-list-cache";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 20;

type StatusFilter = "all" | "linked" | "unlinked";
type Feedback = { kind: "success" | "error"; text: string } | null;

function providerIsArchived(p: Provider): boolean {
    return typeof p.archived_at === "string" && p.archived_at.length > 0;
}

function toReferrerOption(p: Provider): SearchSelectOption {
    const label = providerDisplayName(p);
    const phone = (p.phoneNumber ?? p.phone ?? "").trim();
    return {
        value: p.id,
        label,
        description: [phone, p.email].filter(Boolean).join(" · ") || undefined,
        searchText: [label, phone, p.email, p.companyName, p.id].filter(Boolean).join(" "),
    };
}

function getInitials(p: Provider): string {
    const name = providerDisplayName(p);
    const parts = name.trim().split(/\s+/).filter(Boolean);
    return parts.slice(0, 2).map((s) => s[0]?.toUpperCase() ?? "").join("") || "SP";
}

function errorMessage(err: unknown, fallback: string): string {
    if (err instanceof Error) return err.message;
    if (typeof err === "string" && err.trim()) return err;
    return fallback;
}

function StatCard({
    title,
    value,
    icon: Icon,
    iconBg,
    iconClassName,
    loading,
}: {
    title: string;
    value: number | string;
    icon: React.ElementType;
    iconBg: string;
    iconClassName?: string;
    loading?: boolean;
}) {
    return (
        <div className="group relative min-w-0 rounded-2xl border border-border bg-card p-4 shadow-[0_1px_3px_rgba(0,0,0,0.06)] transition-all duration-150 hover:bg-muted/40 hover:shadow-[0_2px_8px_rgba(0,0,0,0.08)] sm:p-5">
            <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-text-secondary">{title}</p>
                    {loading ? (
                        <span className="mt-1 inline-block h-7 w-24 animate-pulse rounded bg-muted" />
                    ) : (
                        <p className="mt-1 min-w-0 font-heading text-[clamp(1rem,1.4vw+0.55rem,1.5rem)] font-bold leading-tight tabular-nums tracking-normal text-text-primary">
                            {typeof value === "number" ? value.toLocaleString("en-US") : value}
                        </p>
                    )}
                </div>
                <div className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl sm:h-11 sm:w-11", iconBg)}>
                    <Icon className={cn("h-5 w-5", iconClassName ?? "text-text-secondary")} />
                </div>
            </div>
        </div>
    );
}

export default function ProviderReferralPage() {
    const dispatch = useAppDispatch();
    const { canWriteProviders } = useAdminPermissions();
    const { providers, loading, error } = useAppSelector((state) => state.provider);
    const serviceCounts = useAppSelector((state) => state.provider.serviceCounts);
    const referralAmount = useAppSelector(
        (state) => state.settings.settings?.generalSettings?.referralAmount ?? ""
    );

    const [query, setQuery] = useState("");
    const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
    const [currentPage, setCurrentPage] = useState(1);
    const [failedImages, setFailedImages] = useState<Set<string>>(new Set());
    const [hiredByProviderId, setHiredByProviderId] = useState<Record<string, CurrentHireLink>>({});
    const [feedback, setFeedback] = useState<Feedback>(null);

    const [connectorReferrerId, setConnectorReferrerId] = useState("");
    const [connectorReferredId, setConnectorReferredId] = useState("");
    const [connectorBusy, setConnectorBusy] = useState(false);
    const [rowBusyId, setRowBusyId] = useState<string | null>(null);

    useEffect(() => {
        void dispatch(fetchServiceCountsByProvider());
        void dispatch(fetchSettings());
    }, [dispatch]);

    useEffect(() => {
        if (!shouldRefetchAdminList("providers", { hasRows: providers.length > 0 })) return;
        void dispatch(fetchProviders()).then(() => markAdminListFetched("providers"));
    }, [dispatch, providers.length]);

    const fetchHireLinks = useCallback(async () => {
        try {
            const response = await adminFetch("/api/admin/hire-links");
            const payload = (await response.json()) as HireLinksPayload & { error?: string };
            if (!response.ok) return;
            setHiredByProviderId(payload.byProviderId ?? {});
        } catch {
            setHiredByProviderId({});
        }
    }, []);

    useEffect(() => {
        void fetchHireLinks();
    }, [fetchHireLinks]);

    useEffect(() => {
        setCurrentPage(1);
    }, [query, statusFilter]);

    const providerById = useMemo(() => {
        const map: Record<string, Provider> = {};
        for (const p of providers) {
            if (p.id) map[p.id] = p;
        }
        return map;
    }, [providers]);

    const referralCountById = useMemo(() => countReferralsByProvider(providers), [providers]);
    const analytics = useMemo(() => buildReferralAnalytics(providers), [providers]);

    const referrerOptions = useMemo<SearchSelectOption[]>(() => {
        return providers
            .filter((p) => Boolean(p.id) && !providerIsArchived(p))
            .map(toReferrerOption)
            .sort((a, b) => a.label.localeCompare(b.label));
    }, [providers]);

    const connectorReferrerOptions = useMemo(
        () => referrerOptions.filter((o) => o.value !== connectorReferredId),
        [referrerOptions, connectorReferredId]
    );
    const connectorReferredOptions = useMemo(
        () => referrerOptions.filter((o) => o.value !== connectorReferrerId),
        [referrerOptions, connectorReferrerId]
    );

    const saveReferral = useCallback(
        async (referredId: string, referrerId: string | null): Promise<boolean> => {
            const referred = providerById[referredId];
            const referredLabel = referred ? providerDisplayName(referred) : "Provider";
            if (referrerId && wouldCreateReferralCycle(providers, referredId, referrerId)) {
                setFeedback({
                    kind: "error",
                    text: `Cannot link ${referredLabel}: that would create a referral cycle.`,
                });
                return false;
            }
            try {
                await dispatch(
                    updateProvider({ id: referredId, updates: { referred_by: referrerId } })
                ).unwrap();
                setFeedback({
                    kind: "success",
                    text: referrerId
                        ? `${referredLabel} is now referred by ${
                              providerById[referrerId] ? providerDisplayName(providerById[referrerId]) : "another provider"
                          }.`
                        : `Referral removed for ${referredLabel}.`,
                });
                return true;
            } catch (err) {
                setFeedback({
                    kind: "error",
                    text: errorMessage(err, "Failed to save referral. Please try again."),
                });
                return false;
            }
        },
        [dispatch, providerById, providers]
    );

    const handleConnect = useCallback(async () => {
        if (!connectorReferrerId || !connectorReferredId) return;
        setFeedback(null);
        setConnectorBusy(true);
        const ok = await saveReferral(connectorReferredId, connectorReferrerId);
        setConnectorBusy(false);
        if (ok) setConnectorReferredId("");
    }, [connectorReferrerId, connectorReferredId, saveReferral]);

    const handleRowReferrerChange = useCallback(
        async (referredId: string, value: string) => {
            setFeedback(null);
            setRowBusyId(referredId);
            await saveReferral(referredId, value || null);
            setRowBusyId(null);
        },
        [saveReferral]
    );

    const referralStatusOf = useCallback(
        (p: Provider): "linked" | "missing" | "unlinked" => {
            const referrerId = (p.referred_by ?? "").trim();
            if (!referrerId || referrerId === p.id) return "unlinked";
            return providerById[referrerId] ? "linked" : "missing";
        },
        [providerById]
    );

    const filtered = useMemo(() => {
        const tokens = query.toLowerCase().split(/\s+/).map((t) => t.trim()).filter(Boolean);
        const rows = providers.filter((p) => {
            // Table is scoped to the referral network: providers who referred
            // someone, or who were referred by someone.
            const inReferralNetwork =
                (p.id ? (referralCountById[p.id] ?? 0) > 0 : false) ||
                referralStatusOf(p) !== "unlinked";
            if (!inReferralNetwork) return false;
            const status = referralStatusOf(p);
            if (statusFilter === "linked" && status !== "linked") return false;
            if (statusFilter === "unlinked" && status === "linked") return false;
            if (tokens.length === 0) return true;
            const referrerName = p.referred_by && providerById[p.referred_by]
                ? providerDisplayName(providerById[p.referred_by])
                : "";
            const haystack = [
                providerDisplayName(p),
                p.email ?? "",
                p.phoneNumber ?? p.phone ?? "",
                p.address ?? "",
                p.companyName ?? "",
                referrerName,
            ]
                .join(" ")
                .toLowerCase();
            return tokens.every((token) => haystack.includes(token));
        });
        return [...rows].sort((a, b) => {
            const aTime = a.createdAt ? new Date(a.createdAt).getTime() : 0;
            const bTime = b.createdAt ? new Date(b.createdAt).getTime() : 0;
            return bTime - aTime;
        });
    }, [providers, query, statusFilter, providerById, referralStatusOf, referralCountById]);

    const totalPages = filtered.length > 0 ? Math.ceil(filtered.length / PAGE_SIZE) : 1;
    const safePage = Math.min(currentPage, totalPages);
    const startIdx = (safePage - 1) * PAGE_SIZE;
    const paginated = filtered.slice(startIdx, startIdx + PAGE_SIZE);

    useEffect(() => {
        if (currentPage > totalPages) setCurrentPage(totalPages);
    }, [currentPage, totalPages]);

    const exportToXlsx = useCallback(() => {
        const rows = filtered.map((p) => {
            const status = referralStatusOf(p);
            const referrer = p.referred_by ? providerById[p.referred_by] : undefined;
            const hiredBy = p.id ? hiredByProviderId[p.id] : undefined;
            return {
                "Referred provider": providerDisplayName(p),
                Phone: p.phoneNumber ?? p.phone ?? "",
                Email: p.email ?? "",
                Referrer: referrer ? providerDisplayName(referrer) : "",
                "Referral status":
                    status === "linked" ? "Linked" : status === "missing" ? "Missing referrer" : "Unlinked",
                "Hired by": hiredBy?.peerName ?? "Not hired",
                "Hired by status": hiredBy ? formatBookingJobStatusLabel(hiredBy.status) : "",
                "Referrals brought": p.id ? (referralCountById[p.id] ?? 0) : 0,
                Services: p.id ? (serviceCounts[p.id] ?? 0) : 0,
                "Joined": p.createdAt ? new Date(p.createdAt).toLocaleDateString() : "",
            };
        });
        const ws = XLSX.utils.json_to_sheet(rows);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "Referrals");
        XLSX.writeFile(wb, `provider-referrals_${new Date().toISOString().slice(0, 10)}.xlsx`);
    }, [filtered, hiredByProviderId, providerById, referralCountById, referralStatusOf, serviceCounts]);

    const refresh = useCallback(() => {
        void Promise.all([
            dispatch(fetchProviders()),
            dispatch(fetchServiceCountsByProvider()),
            dispatch(fetchSettings()),
            fetchHireLinks(),
        ]).then(() => markAdminListFetched("providers"));
    }, [dispatch, fetchHireLinks]);

    return (
        <div className="mx-auto min-w-0 w-full max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
            <AdminPageHeader
                title="Provider Referrals"
                description="Track who referred whom, connect new referrals, and grow the provider base"
                actions={
                    <button
                        type="button"
                        onClick={refresh}
                        className={adminHeaderButtonClassName()}
                    >
                        <RefreshCw className="h-4 w-4" />
                        Refresh
                    </button>
                }
            />

            {error ? <AdminErrorAlert message={error} /> : null}

            {feedback ? (
                <div
                    role="status"
                    className={cn(
                        "mb-6 flex items-start justify-between gap-3 rounded-md border p-4 text-sm",
                        feedback.kind === "success"
                            ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                            : "border-destructive/30 bg-destructive/10 text-destructive"
                    )}
                >
                    <span>{feedback.text}</span>
                    <button
                        type="button"
                        aria-label="Dismiss message"
                        onClick={() => setFeedback(null)}
                        className="shrink-0 rounded p-0.5 transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                        <X className="h-4 w-4" />
                    </button>
                </div>
            ) : null}

            <section className="mb-8 grid grid-cols-1 gap-4 min-w-0 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
                <StatCard title="Providers" value={analytics.totalProviders} icon={Users} iconBg="bg-primary/15" loading={loading} />
                <StatCard title="Referred Providers" value={analytics.linkedCount} icon={Link2} iconBg="bg-chart-2/15" iconClassName="text-chart-2" loading={loading} />
                <StatCard title="Referral Rate" value={`${analytics.referralRatePercent}%`} icon={Percent} iconBg="bg-chart-3/15" iconClassName="text-chart-3" loading={loading} />
                <StatCard title="Active Referrers" value={analytics.activeReferrerCount} icon={Trophy} iconBg="bg-chart-4/15" iconClassName="text-chart-4" loading={loading} />
                <StatCard title="Unlinked" value={analytics.unlinkedCount + analytics.missingReferrerCount} icon={UserX} iconBg="bg-chart-5/15" iconClassName="text-chart-5" loading={loading} />
            </section>

            <section className="mb-8 grid grid-cols-1 gap-4 lg:grid-cols-5">
                <div className="rounded-2xl border border-border bg-card p-4 shadow-[0_1px_3px_rgba(0,0,0,0.06)] sm:p-5 lg:col-span-3">
                    <div className="mb-1 flex items-center gap-2">
                        <Link2 className="h-5 w-5 text-primary" />
                        <h2 className="text-base font-semibold text-foreground">Connect a referral</h2>
                    </div>
                    <p className="mb-4 text-sm text-muted-foreground">
                        Pick the referrer and the provider they referred, then connect them. Experienced or
                        newly onboarded providers can all refer friends — referrers earn up to 5% commission
                        {referralAmount.trim()
                            ? ` (configured referral amount: ${referralAmount.trim()})`
                            : ""}
                        .
                    </p>
                    {canWriteProviders ? (
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                            <SearchSelect
                                id="referral-connector-referrer"
                                label="Referrer"
                                value={connectorReferrerId}
                                onChange={setConnectorReferrerId}
                                options={connectorReferrerOptions}
                                placeholder="Who referred them?"
                                searchPlaceholder="Search referrer by name, phone, email…"
                                emptyMessage="No providers found"
                                disabled={connectorBusy}
                                className="flex-1"
                            />
                            <SearchSelect
                                id="referral-connector-referred"
                                label="Referred provider"
                                value={connectorReferredId}
                                onChange={setConnectorReferredId}
                                options={connectorReferredOptions}
                                placeholder="Who was referred?"
                                searchPlaceholder="Search referred provider…"
                                emptyMessage="No providers found"
                                disabled={connectorBusy}
                                className="flex-1"
                            />
                            <Button
                                type="button"
                                onClick={() => void handleConnect()}
                                disabled={!connectorReferrerId || !connectorReferredId || connectorBusy}
                                className="inline-flex h-10 shrink-0 items-center gap-2 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-40"
                            >
                                {connectorBusy ? (
                                    <Loader2 className="h-4 w-4 animate-spin" />
                                ) : (
                                    <Link2 className="h-4 w-4 shrink-0" />
                                )}
                                Connect
                            </Button>
                        </div>
                    ) : (
                        <p className="text-sm text-muted-foreground">
                            You have read-only access. Ask an admin with provider write permission to connect referrals.
                        </p>
                    )}
                </div>

                <div className="rounded-2xl border border-border bg-card p-4 shadow-[0_1px_3px_rgba(0,0,0,0.06)] sm:p-5 lg:col-span-2">
                    <div className="mb-3 flex items-center gap-2">
                        <Award className="h-5 w-5 text-primary" />
                        <h2 className="text-base font-semibold text-foreground">Top referrers</h2>
                    </div>
                    {loading && providers.length === 0 ? (
                        <AdminLoadingRow label="Loading top referrers…" />
                    ) : analytics.topReferrers.length === 0 ? (
                        <p className="text-sm text-muted-foreground">
                            No referrals yet. Connect the first referral above to start the onboarding cycle.
                        </p>
                    ) : (
                        <ol className="space-y-3">
                            {analytics.topReferrers.map((entry, idx) => {
                                const referrer = providerById[entry.referrerId];
                                if (!referrer) return null;
                                return (
                                    <li key={entry.referrerId} className="min-w-0">
                                        <div className="mb-1 flex items-baseline justify-between gap-3">
                                            <span className="min-w-0 truncate text-sm">
                                                <span className="mr-1.5 font-semibold tabular-nums text-muted-foreground">
                                                    {idx + 1}.
                                                </span>
                                                <Link
                                                    href={`/admin/providers/${entry.referrerId}`}
                                                    className="font-medium text-primary hover:underline"
                                                >
                                                    {providerDisplayName(referrer)}
                                                </Link>
                                            </span>
                                            <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                                                {entry.count} referral{entry.count !== 1 ? "s" : ""} · {entry.sharePercent}%
                                            </span>
                                        </div>
                                        <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                                            <div
                                                className="h-full rounded-full bg-primary transition-all duration-200"
                                                style={{ width: `${Math.min(100, entry.sharePercent)}%` }}
                                            />
                                        </div>
                                    </li>
                                );
                            })}
                        </ol>
                    )}
                </div>
            </section>

            <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="relative w-full max-w-md flex-1">
                    <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" />
                    <input
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="Search provider, referrer, email, phone…"
                        aria-label="Search referrals"
                        className={cn(
                            "h-10 w-full rounded-md border border-border bg-card py-2 pl-11 text-sm text-foreground shadow-[0_1px_3px_rgba(0,0,0,0.06)] placeholder:text-muted-foreground transition-colors",
                            "focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/30",
                            query.trim() ? "pr-11" : "pr-4"
                        )}
                    />
                    {query.trim() ? (
                        <button
                            type="button"
                            aria-label="Clear search"
                            onClick={() => setQuery("")}
                            className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                        >
                            <X className="h-4 w-4" />
                        </button>
                    ) : null}
                </div>
                <div className="flex flex-wrap items-center gap-3">
                    <AdminSegmentedControl
                        aria-label="Filter by referral status"
                        value={statusFilter}
                        onChange={(value) => setStatusFilter(value as StatusFilter)}
                        options={[
                            { value: "all", label: "All" },
                            { value: "linked", label: "Linked" },
                            { value: "unlinked", label: "Unlinked" },
                        ]}
                    />
                    <button
                        type="button"
                        onClick={exportToXlsx}
                        disabled={filtered.length === 0}
                        className="inline-flex h-10 items-center gap-2 rounded-md border border-border bg-card px-4 text-sm font-semibold text-foreground shadow-[0_1px_3px_rgba(0,0,0,0.06)] transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                        <Download className="h-4 w-4 shrink-0" />
                        Export XLSX
                    </button>
                </div>
            </div>

            {loading && providers.length === 0 ? (
                <AdminLoadingRow label="Loading referrals…" />
            ) : (
                <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-[0_1px_3px_rgba(0,0,0,0.06)]">
                    <div className="overflow-x-auto">
                        <Table>
                            <TableHeader className="[&_tr]:border-0">
                                <TableRow className="border-0 bg-muted/40">
                                    <TableHead className="w-15 font-semibold text-foreground">#</TableHead>
                                    <TableHead className="font-semibold text-foreground">Provider</TableHead>
                                    <TableHead className="min-w-52 font-semibold text-foreground">Referred by</TableHead>
                                    <TableHead className="font-semibold text-foreground">Hired by</TableHead>
                                    <TableHead className="font-semibold text-foreground">Referrals</TableHead>
                                    <TableHead className="font-semibold text-foreground">Services</TableHead>
                                    <TableHead className="font-semibold text-foreground">Joined</TableHead>
                                    <TableHead className="text-right font-semibold text-foreground">Actions</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {paginated.map((p, idx) => {
                                    const label = providerDisplayName(p);
                                    const src = resolveProfileImageUrl(p);
                                    const status = referralStatusOf(p);
                                    const referrer = p.referred_by ? providerById[p.referred_by] : undefined;
                                    const hiredBy = p.id ? hiredByProviderId[p.id] : undefined;
                                    const rowBusy = rowBusyId === p.id;
                                    const rowReferrerOptions = referrerOptions.filter((o) => o.value !== p.id);

                                    return (
                                        <TableRow
                                            key={p.id}
                                            className={cn(
                                                "border-0 transition-colors hover:bg-muted/30",
                                                providerIsArchived(p) && "opacity-75"
                                            )}
                                        >
                                            <TableCell className="text-sm font-medium text-muted-foreground">
                                                {startIdx + idx + 1}
                                            </TableCell>
                                            <TableCell>
                                                <div className="flex items-center gap-3">
                                                    {src && p.id && !failedImages.has(p.id) ? (
                                                        // eslint-disable-next-line @next/next/no-img-element
                                                        <img
                                                            src={src}
                                                            alt={label}
                                                            className="h-12 w-12 shrink-0 rounded-xl object-cover shadow-[0_1px_3px_rgba(0,0,0,0.06)]"
                                                            onError={() =>
                                                                setFailedImages((prev) => new Set(prev).add(p.id as string))
                                                            }
                                                        />
                                                    ) : (
                                                        <div className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-primary text-sm font-bold text-primary-foreground shadow-[0_1px_3px_rgba(0,0,0,0.06)]">
                                                            {getInitials(p)}
                                                        </div>
                                                    )}
                                                    <div className="flex min-w-0 flex-col gap-0.5">
                                                        {p.id ? (
                                                            <Link
                                                                href={`/admin/providers/${p.id}`}
                                                                className="truncate font-semibold text-primary transition-colors hover:text-primary/80 hover:underline"
                                                            >
                                                                {label}
                                                            </Link>
                                                        ) : (
                                                            <span className="truncate font-semibold">{label}</span>
                                                        )}
                                                        <span className="truncate text-xs text-muted-foreground">
                                                            {[p.email, p.phoneNumber ?? p.phone].filter(Boolean).join(" · ") || "—"}
                                                        </span>
                                                        {providerIsArchived(p) ? (
                                                            <span className="mt-0.5 inline-flex w-fit rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
                                                                Archived
                                                            </span>
                                                        ) : null}
                                                    </div>
                                                </div>
                                            </TableCell>
                                            <TableCell>
                                                <div className="flex items-center gap-1.5">
                                                    {canWriteProviders && p.id ? (
                                                        <SearchSelect
                                                            id={`referral-row-${p.id}`}
                                                            label={`Referrer for ${label}`}
                                                            hideLabel
                                                            compact
                                                            value={p.referred_by ?? ""}
                                                            onChange={(value) => void handleRowReferrerChange(p.id as string, value)}
                                                            options={rowReferrerOptions}
                                                            placeholder={
                                                                status === "missing"
                                                                    ? "Missing referrer — pick one"
                                                                    : "No referrer"
                                                            }
                                                            searchPlaceholder="Search referrer…"
                                                            emptyMessage="No providers found"
                                                            disabled={rowBusy}
                                                            className="min-w-44 flex-1"
                                                        />
                                                    ) : referrer && p.referred_by ? (
                                                        <Link
                                                            href={`/admin/providers/${p.referred_by}`}
                                                            className="font-medium text-primary hover:underline"
                                                        >
                                                            {providerDisplayName(referrer)}
                                                        </Link>
                                                    ) : status === "missing" ? (
                                                        <span className="inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                                                            Missing referrer
                                                        </span>
                                                    ) : (
                                                        "—"
                                                    )}
                                                    {canWriteProviders && p.id && (p.referred_by ?? "").trim() ? (
                                                        <button
                                                            type="button"
                                                            disabled={rowBusy}
                                                            aria-label={`Remove referral for ${label}`}
                                                            title="Remove referral"
                                                            onClick={() => void handleRowReferrerChange(p.id as string, "")}
                                                            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                                                        >
                                                            {rowBusy ? (
                                                                <Loader2 className="h-4 w-4 animate-spin" />
                                                            ) : (
                                                                <Unlink className="h-4 w-4" />
                                                            )}
                                                        </button>
                                                    ) : null}
                                                </div>
                                            </TableCell>
                                            <TableCell>
                                                {hiredBy ? (
                                                    <div className="flex flex-col gap-0.5">
                                                        <Link
                                                            href={`/admin/customers/${hiredBy.peerId}`}
                                                            className="font-medium text-primary hover:underline"
                                                        >
                                                            {hiredBy.peerName}
                                                        </Link>
                                                        <span className="text-[11px] text-muted-foreground">
                                                            {formatBookingJobStatusLabel(hiredBy.status)}
                                                        </span>
                                                    </div>
                                                ) : (
                                                    <span className="text-muted-foreground">Not hired</span>
                                                )}
                                            </TableCell>
                                            <TableCell>
                                                <span className="inline-flex items-center rounded-full bg-muted px-3 py-1 text-xs font-semibold tabular-nums text-foreground">
                                                    {p.id ? (referralCountById[p.id] ?? 0) : 0}
                                                </span>
                                            </TableCell>
                                            <TableCell>
                                                <span className="inline-flex items-center rounded-full bg-primary/15 px-3 py-1 text-xs font-semibold tabular-nums text-primary">
                                                    {p.id ? (serviceCounts[p.id] ?? 0) : 0}
                                                </span>
                                            </TableCell>
                                            <TableCell className="whitespace-nowrap text-sm text-muted-foreground">
                                                {p.createdAt ? new Date(p.createdAt).toLocaleDateString() : "—"}
                                            </TableCell>
                                            <TableCell className="text-right">
                                                {p.id ? (
                                                    <Link
                                                        href={`/admin/providers/${p.id}`}
                                                        className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
                                                    >
                                                        <UserPlus className="h-3.5 w-3.5 sm:hidden" />
                                                        <span className="hidden sm:inline">Open profile</span>
                                                        <ArrowUpRight className="h-4 w-4 shrink-0" />
                                                    </Link>
                                                ) : (
                                                    "—"
                                                )}
                                            </TableCell>
                                        </TableRow>
                                    );
                                })}
                                {paginated.length === 0 && (
                                    <TableRow>
                                        <TableCell className="px-4 py-12 text-center text-muted-foreground" colSpan={8}>
                                            <div className="flex flex-col items-center gap-3">
                                                <div className="flex h-16 w-16 items-center justify-center rounded-full bg-muted">
                                                    <Search className="h-8 w-8 text-muted-foreground" />
                                                </div>
                                                <p className="text-lg font-semibold text-foreground">No providers found</p>
                                                <p className="text-sm text-muted-foreground">
                                                    Only providers who referred someone or were referred by someone are listed.
                                                    Try adjusting your search or status filter, or connect a referral above.
                                                </p>
                                            </div>
                                        </TableCell>
                                    </TableRow>
                                )}
                            </TableBody>
                        </Table>
                    </div>
                </div>
            )}

            {filtered.length > 0 && (
                <div className="mt-4 flex items-center justify-between rounded-md border border-border bg-card px-6 py-3 shadow-[0_1px_3px_rgba(0,0,0,0.06)]">
                    <p className="text-sm text-muted-foreground">
                        Showing <span className="font-semibold text-foreground">{startIdx + 1}</span>–
                        <span className="font-semibold text-foreground">{Math.min(startIdx + PAGE_SIZE, filtered.length)}</span> of{" "}
                        <span className="font-semibold text-foreground">{filtered.length}</span>
                    </p>
                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            disabled={safePage <= 1}
                            onClick={() => setCurrentPage((page) => Math.max(1, page - 1))}
                            aria-label="Previous page"
                            className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-border bg-card text-muted-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                        >
                            <ChevronLeft className="h-4 w-4" />
                        </button>
                        <span className="min-w-20 text-center text-sm font-medium text-foreground">
                            Page {safePage} of {totalPages}
                        </span>
                        <button
                            type="button"
                            disabled={safePage >= totalPages}
                            onClick={() => setCurrentPage((page) => Math.min(totalPages, page + 1))}
                            aria-label="Next page"
                            className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-border bg-card text-muted-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                        >
                            <ChevronRight className="h-4 w-4" />
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}
