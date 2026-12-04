BEGIN;

CREATE TABLE IF NOT EXISTS public.message_attachments (
    id TEXT PRIMARY KEY,
    message_id TEXT NOT NULL
        REFERENCES public.messages(id) ON DELETE CASCADE,
    original_name TEXT NOT NULL,
    mime_type TEXT NOT NULL CHECK (
        mime_type IN (
            'image/jpeg',
            'image/png',
            'image/webp',
            'application/pdf'
        )
    ),
    file_size INTEGER NOT NULL CHECK (
        file_size BETWEEN 1 AND 10485760
    ),
    file_data BYTEA NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (octet_length(file_data) = file_size)
);

CREATE INDEX IF NOT EXISTS idx_attachments_message
ON public.message_attachments(message_id);

GRANT SELECT, INSERT, UPDATE, DELETE
ON public.message_attachments TO slots_app;

COMMIT;
