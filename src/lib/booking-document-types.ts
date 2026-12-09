export const BOOKING_DOC_TYPES = [
    'health',
    'fdre_police',
    'guarantor_teyaz',
    'both_side_agreement',
    'payment_policy',
] as const;

export type BookingDocType = (typeof BOOKING_DOC_TYPES)[number];

export const BOOKING_DOC_LABELS: Record<BookingDocType, string> = {
    health: 'Health',
    fdre_police: 'FDRE police',
    guarantor_teyaz: 'Guarantor (teyaz)',
    both_side_agreement: 'Both-side agreement',
    payment_policy: 'Payment policy (provider)',
};

export interface BookingDocumentSummary {
    id: string;
    type: BookingDocType | string;
    url: string;
    fileName?: string | null;
    uploadedAt?: string | null;
}

export function isBookingDocType(value: string): value is BookingDocType {
    return (BOOKING_DOC_TYPES as readonly string[]).includes(value);
}

export function documentsMissing(
    present: Iterable<string>
): BookingDocType[] {
    const set = new Set(present);
    return BOOKING_DOC_TYPES.filter((type) => !set.has(type));
}
