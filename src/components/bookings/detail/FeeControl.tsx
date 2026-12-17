'use client';

import { formatBookingAmount } from '@/lib/booking-display';
import { cn } from '@/lib/utils';
import type { CompletionFeeState } from './useCompletionFee';

function presetButtonClassName(selected: boolean) {
    return cn(
        'h-8 rounded-full border px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        selected
            ? 'border-primary/40 bg-secondary text-accent'
            : 'border-border bg-card text-text-primary hover:bg-muted'
    );
}

/** Collapsible "platform fee on completion" presets + provider payout preview. */
export function FeeControl({ fee }: { fee: CompletionFeeState }) {
    const {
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
    } = fee;

    return (
        <details className="max-w-md text-[12px] leading-snug text-text-secondary">
            <summary className="cursor-pointer list-none text-[12px] font-medium text-text-secondary transition-colors hover:text-text-primary [&::-webkit-details-marker]:hidden">
                <span className="underline decoration-dotted underline-offset-4">
                    {bookingIsRecurring
                        ? `Platform fee on completion · ${formatBookingAmount(resolvedRecurringCommissionAmount)}`
                        : `Platform fee on completion · ${resolvedCompletionCommissionPercent}%`}
                </span>
            </summary>
            <div className="mt-2 space-y-2">
                <div className="flex flex-wrap gap-1.5">
                    {bookingIsRecurring
                        ? (['1000', '2000', 'custom'] as const).map((preset) => (
                              <button
                                  key={preset}
                                  type="button"
                                  onClick={() => setRecurringFeePreset(preset)}
                                  className={presetButtonClassName(recurringFeePreset === preset)}
                              >
                                  {preset === 'custom'
                                      ? 'Custom'
                                      : `ETB ${Number(preset).toLocaleString('en-US')}`}
                              </button>
                          ))
                        : (['10', '7', 'custom'] as const).map((preset) => (
                              <button
                                  key={preset}
                                  type="button"
                                  onClick={() => setCompletionCommissionPreset(preset)}
                                  className={presetButtonClassName(completionCommissionPreset === preset)}
                              >
                                  {preset === 'custom' ? 'Custom' : `${preset}%`}
                              </button>
                          ))}
                </div>
                {bookingIsRecurring && recurringFeePreset === 'custom' ? (
                    <label className="flex items-center gap-2">
                        <span>ETB</span>
                        <input
                            type="number"
                            min={0}
                            step={0.01}
                            value={customRecurringFee}
                            onChange={(event) => setCustomRecurringFee(event.target.value)}
                            className="h-8 w-24 rounded-md border border-border bg-card px-2 text-xs text-text-primary"
                        />
                    </label>
                ) : null}
                {!bookingIsRecurring && completionCommissionPreset === 'custom' ? (
                    <label className="flex items-center gap-2">
                        <span>Percent</span>
                        <input
                            type="number"
                            min={0}
                            max={100}
                            step={0.01}
                            value={customCompletionCommissionPercent}
                            onChange={(event) => setCustomCompletionCommissionPercent(event.target.value)}
                            className="h-8 w-20 rounded-md border border-border bg-card px-2 text-xs text-text-primary"
                        />
                    </label>
                ) : null}
                {completePayoutPreview ? (
                    <p className="font-medium text-text-primary">
                        Provider wallet +{formatBookingAmount(completePayoutPreview.payout)}
                        {completePayoutPreview.fee > 0
                            ? ` (fee ${formatBookingAmount(completePayoutPreview.fee)}${
                                  completePayoutPreview.mode === 'percent'
                                      ? ` · ${completePayoutPreview.percent}%`
                                      : ''
                              })`
                            : ' (full service)'}
                        {completePayoutPreview.hybrid
                            ? ' · hybrid: fee from job total, credit from platform collected'
                            : ''}
                    </p>
                ) : null}
            </div>
        </details>
    );
}
