const express = require('express');
const { Pool } = require('pg');

const app = express();
app.use(express.json());

// Pool() lit PGHOST / PGPORT / PGUSER / PGPASSWORD / PGDATABASE automatiquement.
const pool = new Pool();

const PORT = process.env.PORT || 3000;
const NAME_MAX_LENGTH = 40;
const MOTTO_MAX_LENGTH = 80;

function cleanName(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim().replace(/\s+/g, ' ');
  if (trimmed.length === 0 || trimmed.length > NAME_MAX_LENGTH) return null;
  return trimmed;
}

// Contrairement à cleanName, une chaîne vide est valide ici : ça veut dire "pas de phrase".
function cleanMotto(value) {
  if (typeof value !== 'string') return { ok: true, value: null };
  const trimmed = value.trim().replace(/\s+/g, ' ');
  if (trimmed.length === 0) return { ok: true, value: null };
  if (trimmed.length > MOTTO_MAX_LENGTH) return { ok: false, value: null };
  return { ok: true, value: trimmed };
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
      JOIN teams t ON t.id = p.team_id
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
  const newTeamName = req.body?.newTeamName != null ? cleanName(req.body.newTeamName) : null;
  const teamId = Number.isInteger(req.body?.teamId) ? req.body.teamId : null;
  const motto = cleanMotto(req.body?.teamMotto);

  if (!name) {
    return res.status(400).json({ error: 'Merci de renseigner ton prénom (1 à 40 caractères).' });
  }
  if (!newTeamName && !teamId) {
    return res.status(400).json({ error: 'Choisis une équipe existante ou donne un nom pour ta nouvelle équipe.' });
  }
  if (newTeamName && !motto.ok) {
    return res.status(400).json({ error: `La phrase de l'équipe ne peut pas dépasser ${MOTTO_MAX_LENGTH} caractères.` });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    let team;
    if (newTeamName) {
      const insertTeam = await client.query(
        'INSERT INTO teams (name, motto) VALUES ($1, $2) RETURNING id, name, motto',
        [newTeamName, motto.value]
      );
      team = insertTeam.rows[0];
    } else {
      const existingTeam = await client.query('SELECT id, name, motto FROM teams WHERE id = $1', [teamId]);
      if (existingTeam.rows.length === 0) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: "Cette équipe n'existe plus, recharge la page." });
      }
      team = existingTeam.rows[0];
    }

    const insertParticipant = await client.query(
      'INSERT INTO participants (name, team_id) VALUES ($1, $2) RETURNING id, name, team_id',
      [name, team.id]
    );

    await client.query('COMMIT');
    res.status(201).json({ participant: insertParticipant.rows[0], team });
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.code === '23505') {
      return res.status(409).json({ error: 'Ce nom d\'équipe existe déjà, choisis-en un autre.' });
    }
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur.' });
  } finally {
    client.release();
  }
});

waitForDatabase()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`API en écoute sur le port ${PORT}`);
    });
  })
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
