--
-- PostgreSQL database dump
--

\restrict txCMUJaIC2tN19kNjC7Agzc9tgC8Ey3ePApO99Y96IKg9nKGBfGcms5JYn0XlMr

-- Dumped from database version 17.12 (Homebrew)
-- Dumped by pg_dump version 17.12 (Homebrew)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: bump_conversation_revision(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.bump_conversation_revision() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        UPDATE conversations
        SET revision = revision + 1
        WHERE id = OLD.conversation_id;

        RETURN OLD;
    END IF;

    UPDATE conversations
    SET revision = revision + 1
    WHERE id = NEW.conversation_id;

    IF TG_OP = 'UPDATE' THEN
        IF OLD.conversation_id IS DISTINCT FROM NEW.conversation_id THEN
            UPDATE conversations
            SET revision = revision + 1
            WHERE id = OLD.conversation_id;
        END IF;
    END IF;

    RETURN NEW;
END;
$$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: admin_sessions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.admin_sessions (
    sid character varying NOT NULL,
    sess json NOT NULL,
    expire timestamp(6) without time zone NOT NULL
);


--
-- Name: conversations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.conversations (
    id text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    revision bigint DEFAULT 0 NOT NULL,
    important boolean DEFAULT false NOT NULL
);


--
-- Name: customer_sessions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.customer_sessions (
    sid character varying NOT NULL,
    sess json NOT NULL,
    expire timestamp(6) without time zone NOT NULL
);


--
-- Name: customers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.customers (
    id text NOT NULL,
    name text NOT NULL,
    username text NOT NULL,
    password_hash text NOT NULL,
    email text,
    email_verified boolean DEFAULT false,
    marketing_consent boolean DEFAULT false,
    marketing_consent_at timestamp with time zone,
    status text DEFAULT 'active'::text NOT NULL,
    telegram_id text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: game_accounts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.game_accounts (
    id text NOT NULL,
    customer_id text NOT NULL,
    game_id text NOT NULL,
    game_name text NOT NULL,
    username text NOT NULL,
    linked_at timestamp with time zone
);


--
-- Name: games; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.games (
    id text NOT NULL,
    name text NOT NULL,
    image text NOT NULL,
    player text NOT NULL,
    agent text NOT NULL,
    enabled boolean DEFAULT true NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL
);


--
-- Name: message_attachments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.message_attachments (
    id text NOT NULL,
    message_id text NOT NULL,
    original_name text NOT NULL,
    mime_type text NOT NULL,
    file_size integer NOT NULL,
    file_data bytea NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT message_attachments_check CHECK ((octet_length(file_data) = file_size)),
    CONSTRAINT message_attachments_file_size_check CHECK (((file_size >= 1) AND (file_size <= 10485760))),
    CONSTRAINT message_attachments_mime_type_check CHECK ((mime_type = ANY (ARRAY['image/jpeg'::text, 'image/png'::text, 'image/webp'::text, 'application/pdf'::text])))
);


--
-- Name: messages; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.messages (
    id text NOT NULL,
    conversation_id text NOT NULL,
    sender text NOT NULL,
    text text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    read boolean DEFAULT false NOT NULL
);


--
-- Name: settings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.settings (
    key text NOT NULL,
    value jsonb NOT NULL
);


--
-- Name: admin_sessions admin_sessions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.admin_sessions
    ADD CONSTRAINT admin_sessions_pkey PRIMARY KEY (sid);


--
-- Name: conversations conversations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.conversations
    ADD CONSTRAINT conversations_pkey PRIMARY KEY (id);


--
-- Name: customer_sessions customer_sessions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.customer_sessions
    ADD CONSTRAINT customer_sessions_pkey PRIMARY KEY (sid);


--
-- Name: customers customers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.customers
    ADD CONSTRAINT customers_pkey PRIMARY KEY (id);


--
-- Name: game_accounts game_accounts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.game_accounts
    ADD CONSTRAINT game_accounts_pkey PRIMARY KEY (id);


--
-- Name: games games_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.games
    ADD CONSTRAINT games_pkey PRIMARY KEY (id);


--
-- Name: message_attachments message_attachments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.message_attachments
    ADD CONSTRAINT message_attachments_pkey PRIMARY KEY (id);


--
-- Name: messages messages_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messages
    ADD CONSTRAINT messages_pkey PRIMARY KEY (id);


--
-- Name: settings settings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.settings
    ADD CONSTRAINT settings_pkey PRIMARY KEY (key);


--
-- Name: idx_admin_sessions_expire; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_admin_sessions_expire ON public.admin_sessions USING btree (expire);


--
-- Name: idx_attachments_message; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_attachments_message ON public.message_attachments USING btree (message_id);


--
-- Name: idx_conversations_important; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_conversations_important ON public.conversations USING btree (updated_at DESC, id) WHERE (important = true);


--
-- Name: idx_conversations_updated; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_conversations_updated ON public.conversations USING btree (updated_at DESC);


--
-- Name: idx_customer_sessions_expire; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_customer_sessions_expire ON public.customer_sessions USING btree (expire);


--
-- Name: idx_customers_email; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_customers_email ON public.customers USING btree (lower(email));


--
-- Name: idx_customers_username; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_customers_username ON public.customers USING btree (lower(username));


--
-- Name: idx_game_accounts_customer; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_game_accounts_customer ON public.game_accounts USING btree (customer_id);


--
-- Name: idx_messages_conversation; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_messages_conversation ON public.messages USING btree (conversation_id, created_at);


--
-- Name: idx_messages_unread_admin; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_messages_unread_admin ON public.messages USING btree (conversation_id, created_at) WHERE ((sender = 'admin'::text) AND (read = false));


--
-- Name: idx_messages_unread_customer; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_messages_unread_customer ON public.messages USING btree (conversation_id, created_at) WHERE ((sender = 'customer'::text) AND (read = false));


--
-- Name: uq_customers_email; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_customers_email ON public.customers USING btree (lower(email)) WHERE ((email IS NOT NULL) AND (TRIM(BOTH FROM email) <> ''::text));


--
-- Name: uq_customers_username; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_customers_username ON public.customers USING btree (lower(username));


--
-- Name: uq_game_accounts_game_username; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_game_accounts_game_username ON public.game_accounts USING btree (game_id, lower(username));


--
-- Name: messages trg_conversation_revision; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_conversation_revision AFTER INSERT OR DELETE OR UPDATE ON public.messages FOR EACH ROW EXECUTE FUNCTION public.bump_conversation_revision();


--
-- Name: game_accounts game_accounts_customer_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.game_accounts
    ADD CONSTRAINT game_accounts_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.customers(id) ON DELETE CASCADE;


--
-- Name: message_attachments message_attachments_message_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.message_attachments
    ADD CONSTRAINT message_attachments_message_id_fkey FOREIGN KEY (message_id) REFERENCES public.messages(id) ON DELETE CASCADE;


--
-- Name: messages messages_conversation_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messages
    ADD CONSTRAINT messages_conversation_id_fkey FOREIGN KEY (conversation_id) REFERENCES public.conversations(id) ON DELETE CASCADE;


--
-- PostgreSQL database dump complete
--

\unrestrict txCMUJaIC2tN19kNjC7Agzc9tgC8Ey3ePApO99Y96IKg9nKGBfGcms5JYn0XlMr
