ALTER TABLE public.marketing_tracker_column
ADD COLUMN IF NOT EXISTS options jsonb;

ALTER TABLE public.marketing_tracker_column
DROP CONSTRAINT IF EXISTS marketing_tracker_column_column_type_check;

ALTER TABLE public.marketing_tracker_column
ADD CONSTRAINT marketing_tracker_column_column_type_check
CHECK (column_type IN ('text', 'boolean', 'date', 'dropdown'));
