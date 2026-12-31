import { describe, expect, it } from 'vitest';
import {
    formatBookingJobStatusLabel,
    isAwaitingProviderBooking,
} from '@/lib/booking-status';
import { getBookingJobStatusTone } from '@/lib/admin-status-badge';

describe('booking status with hire stage', () => {
    it('shows the hire stage instead of Awaiting provider for pending bookings', () => {
        expect(formatBookingJobStatusLabel('pending', 'hired')).toBe('Hired');
        expect(formatBookingJobStatusLabel('pending', 'testing')).toBe('Testing');
        expect(formatBookingJobStatusLabel('pending', 'cancelled')).toBe('Cancelled');
        expect(formatBookingJobStatusLabel('pending', 'upcoming')).toBe('Awaiting provider');
        expect(formatBookingJobStatusLabel('pending', null)).toBe('Awaiting provider');
    });

    it('leaves non-pending statuses unchanged', () => {
        expect(formatBookingJobStatusLabel('completed', 'hired')).toBe('Completed');
        expect(formatBookingJobStatusLabel('accepted', 'testing')).toBe('Accepted');
    });

    it('tones hired pending bookings as success', () => {
        expect(getBookingJobStatusTone('pending', 'hired')).toBe('success');
        expect(getBookingJobStatusTone('pending', 'testing')).toBe('info');
        expect(getBookingJobStatusTone('pending')).toBe('pending');
    });

    it('counts only upcoming pending bookings as awaiting provider', () => {
        expect(isAwaitingProviderBooking({ status: 'pending', hire_stage: null })).toBe(true);
        expect(isAwaitingProviderBooking({ status: 'pending', hire_stage: 'upcoming' })).toBe(true);
        expect(isAwaitingProviderBooking({ status: 'pending', hire_stage: 'testing' })).toBe(false);
        expect(isAwaitingProviderBooking({ status: 'pending', hire_stage: 'hired' })).toBe(false);
        expect(isAwaitingProviderBooking({ status: 'pending', hire_stage: 'cancelled' })).toBe(false);
        expect(isAwaitingProviderBooking({ status: 'accepted', hire_stage: 'upcoming' })).toBe(false);
        expect(isAwaitingProviderBooking({ status: 'pending', hireStage: 'hired' })).toBe(false);
    });
});
