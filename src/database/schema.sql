CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL COLLATE NOCASE UNIQUE,
  password TEXT,
  googleSubject TEXT UNIQUE,
  role TEXT NOT NULL DEFAULT 'respondent' CHECK (role IN ('respondent','individual','company')),
  company TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  gender TEXT NOT NULL DEFAULT '',
  privacyVersion TEXT NOT NULL DEFAULT '',
  termsVersion TEXT NOT NULL DEFAULT '',
  consentedAt TEXT
) STRICT;

CREATE TABLE IF NOT EXISTS sessions (
  tokenHash TEXT PRIMARY KEY,
  userId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires INTEGER NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires);

CREATE TABLE IF NOT EXISTS applications (
  userId TEXT PRIMARY KEY REFERENCES users(id),
  kind TEXT NOT NULL CHECK (kind IN ('individual','company')),
  fullName TEXT NOT NULL,
  company TEXT NOT NULL,
  registrationNumber TEXT NOT NULL,
  referenceUrl TEXT NOT NULL,
  purpose TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending','approved','rejected')),
  reviewNote TEXT NOT NULL,
  reviewerId TEXT REFERENCES users(id),
  submittedAt TEXT NOT NULL,
  reviewedAt TEXT
) STRICT;

CREATE TABLE IF NOT EXISTS surveys (
  id TEXT PRIMARY KEY,
  ownerId TEXT REFERENCES users(id),
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  category TEXT NOT NULL,
  publisher TEXT NOT NULL,
  points INTEGER NOT NULL CHECK (points BETWEEN 1 AND 10000),
  questions TEXT NOT NULL CHECK (json_valid(questions)),
  fields TEXT NOT NULL CHECK (json_valid(fields)),
  active INTEGER NOT NULL CHECK (active IN (0,1)),
  createdAt TEXT NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS surveys_owner ON surveys(ownerId, createdAt DESC);
CREATE INDEX IF NOT EXISTS surveys_catalog ON surveys(active, createdAt DESC);

CREATE TABLE IF NOT EXISTS responses (
  id TEXT PRIMARY KEY,
  surveyId TEXT NOT NULL REFERENCES surveys(id),
  userId TEXT NOT NULL REFERENCES users(id),
  answers TEXT NOT NULL CHECK (json_valid(answers)),
  profile TEXT NOT NULL CHECK (json_valid(profile)),
  points INTEGER NOT NULL,
  createdAt TEXT NOT NULL,
  UNIQUE (surveyId, userId)
) STRICT;
CREATE INDEX IF NOT EXISTS responses_activity ON responses(userId, createdAt DESC);
