CREATE TABLE users (
  id            bigserial PRIMARY KEY,
  username      text    NOT NULL UNIQUE,
  password_hash text    NOT NULL,
  score         integer NOT NULL DEFAULT 0,
  chip_balance  bigint  NOT NULL DEFAULT 1000,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX users_score_idx ON users (score DESC, id);

CREATE TABLE sessions (
  token_sha256 bytea PRIMARY KEY,
  user_id      bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at   timestamptz NOT NULL DEFAULT now(),
  expires_at   timestamptz NOT NULL
);
CREATE INDEX sessions_user_idx ON sessions (user_id);

CREATE TABLE xiangqi_games (
  game_id       uuid PRIMARY KEY,
  mode          text NOT NULL CHECK (mode IN ('online','computer')),
  red_user_id   bigint REFERENCES users(id) ON DELETE SET NULL,
  black_user_id bigint REFERENCES users(id) ON DELETE SET NULL,
  winner        text CHECK (winner IN ('red','black')),
  reason        text NOT NULL CHECK (reason IN ('checkmate','stalemate','resign','timeout','disconnect','draw-agreed')),
  move_count    integer NOT NULL,
  ended_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE poker_hand_results (
  hand_id       uuid   NOT NULL,
  user_id       bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  delta         bigint NOT NULL,
  balance_after bigint NOT NULL,
  ended_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (hand_id, user_id)
);
