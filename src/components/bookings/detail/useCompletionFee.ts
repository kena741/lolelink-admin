'use client';

import { useEffect, useState } from 'react';
import type { BookedService } from '@/features/bookedService/bookedServiceSlice';
import { parseBookingAmount } from '@/lib/booking-display';
import {
    clampCommissionPercent,
    computePercentCommissionFee,
    suggestBookingCommission,
} from '@/lib/booking-admin-commission';
import {
    commissionPercentForFixedAmount,
    computeProviderPayoutWithPercent,
} from '@/lib/booking-completion-payout';
import { isRecurringBooking } from '@/lib/recurring-payments';

export type CompletionCommissionPreset = '10' | '7' | 'custom';
export type RecurringFeePreset = '1000' | '2000' | 'custom';

/**
 * Platform-fee presets applied when the job is set to Completed, plus a live
 * preview of the provider wallet credit. Logic mirrors the previous modal.
 */
export function useCompletionFee(booking: BookedService | null, providerSalary: number | null) {
    const [completionCommissionPreset, setCompletionCommissionPreset] =
        useState<CompletionCommissionPreset>('10');
    const [customCompletionCommissionPercent, setCustomCompletionCommissionPercent] = useState('10');
    const [recurringFeePreset, setRecurringFeePreset] = useState<RecurringFeePreset>('1000');
    const [customRecurringFee, setCustomRecurringFee] = useState('1000');

    const bookingIsRecurring = booking ? isRecurringBooking(booking) : false;

    const resolvedCompletionCommissionPercent = (() => {
        if (completionCommissionPreset === '10') return 10;
        if (completionCommissionPreset === '7') return 7;
        return clampCommissionPercent(parseFloat(customCompletionCommissionPercent));
    })();

    const resolvedRecurringCommissionAmount = (() => {
        if (recurringFeePreset === '1000') return 1000;
        if (recurringFeePreset === '2000') return 2000;
        const custom = Number(customRecurringFee);
        return Number.isFinite(custom) && custom >= 0 ? Math.round(custom * 100) / 100 : 0;
    })();

    const completePayoutPreview = (() => {
        if (!booking) return null;
        const platform =
            parseBookingAmount(booking.totalAmount) ?? parseBookingAmount(booking.price) ?? 0;
        if (!(platform > 0)) return null;
        const feeBase =
            parseBookingAmount(booking.price) ?? parseBookingAmount(booking.subTotal) ?? platform;
        const hybrid = feeBase > platform + 0.009;
        if (bookingIsRecurring) {
            const fee = resolvedRecurringCommissionAmount;
            return {
                gross: platform,
                fee,
                payout: Math.max(0, Math.round((platform - fee) * 100) / 100),
                percent: feeBase > 0 ? Math.round((fee / feeBase) * 1000) / 10 : 0,
                hybrid,
                mode: 'fixed' as const,
            };
        }
        const fee =
            resolvedCompletionCommissionPercent > 0
                ? computePercentCommissionFee(
                      hybrid ? feeBase : platform,
                      resolvedCompletionCommissionPercent
                  )
                : 0;
        const payout = hybrid
            ? Math.max(0, Math.round((platform - fee) * 100) / 100)
            : computeProviderPayoutWithPercent(platform, resolvedCompletionCommissionPercent);
        return {
            gross: platform,
            fee,
            payout,
            percent: resolvedCompletionCommissionPercent,
            hybrid,
            mode: 'percent' as const,
        };
    })();

    /** Options passed to onUpdateStatus when completing the job. */
    const completionOptions = bookingIsRecurring
        ? {
              applyCommission: resolvedRecurringCommissionAmount > 0,
              commissionPercent: commissionPercentForFixedAmount(
                  resolvedRecurringCommissionAmount,
                  completePayoutPreview?.gross ?? 0
              ),
          }
        : {
              applyCommission: resolvedCompletionCommissionPercent > 0,
              commissionPercent: resolvedCompletionCommissionPercent,
          };

    useEffect(() => {
        if (!booking) return;
        const base =
            parseBookingAmount(booking.price) ??
            parseBookingAmount(booking.subTotal) ??
            parseBookingAmount(booking.totalAmount) ??
            0;
        const suggested = suggestBookingCommission({
            isRecurring: isRecurringBooking(booking),
            baseAmount: base,
            storedCommission: parseBookingAmount(booking.adminCommission),
            providerSalary,
        });
        if (suggested.mode !== 'fixed') {
            setCompletionCommissionPreset('10');
            setCustomCompletionCommissionPercent('10');
            return;
        }
        if (suggested.fee === 1000) setRecurringFeePreset('1000');
        else if (suggested.fee === 2000) setRecurringFeePreset('2000');
        else {
            setRecurringFeePreset('custom');
            setCustomRecurringFee(String(suggested.fee));
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [
        booking?.id,
        booking?.adminCommission,
        booking?.price,
        booking?.subTotal,
        booking?.totalAmount,
        booking?.nextCycleDue,
        booking?.currentPeriodStart,
        booking?.currentPeriodEnd,
        providerSalary,
    ]);

    return {
        bookingIsRecurring,
        completionCommissionPreset,
        setCompletionCommissionPreset,
        customCompletionCommissionPercent,
        setCustomCompletionCommissionPercent,
        recurringFeePreset,
        setRecurringFeePreset,
        customRecurringFee,
        setCustomRecurringFee,
        resolvedCompletionCommissionPercent,
        resolvedRecurringCommissionAmount,
        completePayoutPreview,
        completionOptions,
    };
}

export type CompletionFeeState = ReturnType<typeof useCompletionFee>;
