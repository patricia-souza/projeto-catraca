-- F03: ingressos e respostas (agendadas) do gateway simulado
CREATE TABLE tickets (
  id            text PRIMARY KEY,
  event_id      text NOT NULL REFERENCES events(id),
  user_id       text REFERENCES users(id),
  buyer_email   text NOT NULL,
  code          text NOT NULL UNIQUE,
  status        text NOT NULL DEFAULT 'pending'
                CHECK (status IN ('pending', 'confirmed', 'declined', 'cancelled', 'refunded')),
  price_cents   integer NOT NULL CHECK (price_cents > 0),
  channel       text NOT NULL CHECK (channel IN ('web', 'partner')),
  card_last4    text NOT NULL,
  checked_in_at timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX tickets_event_status_idx ON tickets(event_id, status);
CREATE INDEX tickets_user_idx ON tickets(user_id);

-- Resposta do gateway: decidida na compra, entregue pelo worker quando respond_at chega.
CREATE TABLE payment_responses (
  ticket_id    text PRIMARY KEY REFERENCES tickets(id),
  approved     boolean NOT NULL,
  respond_at   timestamptz NOT NULL,
  processed_at timestamptz
);
CREATE INDEX payment_responses_due_idx ON payment_responses(respond_at) WHERE processed_at IS NULL;
