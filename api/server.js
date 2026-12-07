const express = require('express');
const { Pool } = require('pg');

const app = express();
app.use(express.json());

// Pool() lit PGHOST / PGPORT / PGUSER / PGPASSWORD / PGDATABASE automatiquement.
const pool = new Pool();

const PORT = process.env.PORT || 3000;
const NAME_MAX_LENGTH = 40;

function cleanName(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim().replace(/\s+/g, ' ');
  if (trimmed.length === 0 || trimmed.length > NAME_MAX_LENGTH) return null;
  return trimmed;
}

async function waitForDatabase(retries = 20, delayMs = 1500) {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      await pool.query('SELECT 1');
      console.log('Base de données prête.');
      return;
    } catch (err) {
      console.log(`DB pas encore prête (tentative ${attempt}/${retries})...`);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw new Error('Impossible de se connecter à la base de données après plusieurs tentatives.');
}

// init.sql ne tourne qu'au premier démarrage du volume Postgres : sur un volume existant
// (créé quand team_id était NOT NULL), il faut migrer la colonne nous-mêmes au démarrage.
async function runMigrations() {
  await pool.query('ALTER TABLE participants ALTER COLUMN team_id DROP NOT NULL');
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.get('/api/teams', async (_req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT t.id, t.name, t.motto, COUNT(p.id)::int AS member_count
      FROM teams t
      LEFT JOIN participants p ON p.team_id = t.id
      GROUP BY t.id
      ORDER BY t.created_at ASC
    `);
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur.' });
  }
});

app.get('/api/participants', async (_req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT p.id, p.name, p.team_id, t.name AS team_name
      FROM participants p
      LEFT JOIN teams t ON t.id = p.team_id
      ORDER BY p.created_at ASC
    `);
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur.' });
  }
});

app.post('/api/register', async (req, res) => {
  const name = cleanName(req.body?.name);

  if (!name) {
    return res.status(400).json({ error: 'Merci de renseigner ton prénom (1 à 40 caractères).' });
  }

  try {
    const { rows } = await pool.query(
      'INSERT INTO participants (name) VALUES ($1) RETURNING id, name, team_id',
      [name]
    );
    res.status(201).json({ participant: rows[0] });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur.' });
  }
});

waitForDatabase()
  .then(runMigrations)
  .then(() => {
    app.listen(PORT, () => {
      console.log(`API en écoute sur le port ${PORT}`);
    });
  })
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
