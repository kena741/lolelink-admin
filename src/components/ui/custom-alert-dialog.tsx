"use client";

import * as React from "react";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
    Dialog,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";

interface CustomAlertDialogProps {
    open: boolean;
    title?: string;
    message: string;
    /** Optional primary action (e.g. "Edit provider") shown before OK. */
    actionLabel?: string;
    onAction?: () => void;
    onClose: () => void;
}

export function CustomAlertDialog({
    open,
    title = "Please check",
    message,
    actionLabel,
    onAction,
    onClose,
}: CustomAlertDialogProps) {
    React.useEffect(() => {
        if (!open) return;
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === "Escape") onClose();
        };
        document.addEventListener("keydown", onKeyDown);
        return () => document.removeEventListener("keydown", onKeyDown);
    }, [open, onClose]);

    const handleAction = () => {
        onClose();
        onAction?.();
    };

    return (
        <Dialog open={open} onClose={onClose}>
            <div role="alertdialog" aria-modal="true" aria-label={title}>
                <DialogHeader className="mb-0">
                    <div className="flex items-center gap-2">
                        <span
                            aria-hidden
                            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-amber-300 bg-amber-50 text-amber-700"
                        >
                            <AlertTriangle className="h-4 w-4" />
                        </span>
                        <DialogTitle>{title}</DialogTitle>
                    </div>
                </DialogHeader>
                <DialogDescription className="mt-3 whitespace-pre-line">
                    {message}
                </DialogDescription>
                <DialogFooter className="mt-5">
                    {actionLabel && onAction ? (
                        <>
                            <Button type="button" variant="outline" onClick={onClose} autoFocus>
                                Cancel
                            </Button>
                            <Button type="button" onClick={handleAction} autoFocus={false}>
                                {actionLabel}
                            </Button>
                        </>
                    ) : (
                        <Button type="button" onClick={onClose} autoFocus>
                            OK
                        </Button>
                    )}
                </DialogFooter>
            </div>
        </Dialog>
    );
}

interface CustomAlertOptions {
    title?: string;
    actionLabel?: string;
    onAction?: () => void;
}

interface CustomAlertState extends CustomAlertOptions {
    message: string;
}

/**
 * Imperative-style replacement for window.alert():
 *
 *   const { showAlert, customAlertDialog } = useCustomAlert();
 *   showAlert("Provider location is required…");
 *   return <>{customAlertDialog}…</>;
 */
export function useCustomAlert() {
    const [alertState, setAlertState] = React.useState<CustomAlertState | null>(null);

    const showAlert = React.useCallback((message: string, options?: CustomAlertOptions) => {
        setAlertState({ message, ...options });
    }, []);

    const closeAlert = React.useCallback(() => setAlertState(null), []);

    const customAlertDialog = (
        <CustomAlertDialog
            open={alertState !== null}
            title={alertState?.title}
            message={alertState?.message ?? ""}
            actionLabel={alertState?.actionLabel}
            onAction={alertState?.onAction}
            onClose={closeAlert}
        />
    );

    return { showAlert, closeAlert, customAlertDialog };
}
