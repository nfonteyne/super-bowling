// =========================================================
// Super Bowling — interactions : countdown, reveal au scroll,
// et inscription (équipes + participants) via l'API
// =========================================================

// ---- Date de l'événement : 20 décembre 2026, 18h30 -------
const EVENT_DATE = new Date('2026-12-20T18:30:00');

function updateCountdown() {
  const now = new Date();
  let diff = EVENT_DATE - now;

  if (diff < 0) diff = 0;

  const days  = Math.floor(diff / (1000 * 60 * 60 * 24));
  const hours = Math.floor((diff / (1000 * 60 * 60)) % 24);
  const mins  = Math.floor((diff / (1000 * 60)) % 60);
  const secs  = Math.floor((diff / 1000) % 60);

  const pad = (n) => String(n).padStart(2, '0');

  const dEl = document.getElementById('cd-days');
  const hEl = document.getElementById('cd-hours');
  const mEl = document.getElementById('cd-mins');
  const sEl = document.getElementById('cd-secs');

  if (dEl) dEl.textContent = pad(days);
  if (hEl) hEl.textContent = pad(hours);
  if (mEl) mEl.textContent = pad(mins);
  if (sEl) sEl.textContent = pad(secs);
}

updateCountdown();
setInterval(updateCountdown, 1000);

// ---- Reveal au scroll (IntersectionObserver) --------------
const revealEls = document.querySelectorAll('.reveal');

if ('IntersectionObserver' in window) {
  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('in-view');
          observer.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.15 }
  );

  revealEls.forEach((el) => observer.observe(el));
} else {
  // Fallback : tout afficher directement
  revealEls.forEach((el) => el.classList.add('in-view'));
}

// ---- Équipes & participants (API + Postgres) --------------
const ACCENTS = ['#ff3d9a', '#36e2ff', '#ffd23d', '#7cff6b', '#c792ff', '#ff8a3d'];

const teamsGrid = document.getElementById('teams-grid');
const teamsEmpty = document.getElementById('teams-empty');
const participantsWall = document.getElementById('participants-wall');
const participantsEmpty = document.getElementById('participants-empty');
const registerForm = document.getElementById('register-form');
const regNameInput = document.getElementById('reg-name');
const regTeamSelect = document.getElementById('reg-team-select');
const regNewTeamInput = document.getElementById('reg-new-team');
const regTeamMottoInput = document.getElementById('reg-team-motto');
const regMessage = document.getElementById('reg-message');

async function fetchJSON(url, options) {
  const res = await fetch(url, options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Une erreur est survenue.');
  }
  return data;
}

function renderTeams(teams, participants) {
  if (!teamsGrid) return;
  teamsGrid.innerHTML = '';
  teamsEmpty.hidden = teams.length > 0;

  teams.forEach((team, index) => {
    const card = document.createElement('div');
    card.className = 'team-card';
    card.style.setProperty('--accent', ACCENTS[index % ACCENTS.length]);

    const h3 = document.createElement('h3');
    h3.textContent = team.name;

    const motto = document.createElement('p');
    motto.className = 'team-motto';
    motto.textContent = team.motto || '';

    const membersWrap = document.createElement('div');
    membersWrap.className = 'members';
    participants
      .filter((p) => p.team_id === team.id)
      .forEach((p) => {
        const chip = document.createElement('span');
        chip.className = 'chip';
        chip.textContent = p.name;
        membersWrap.appendChild(chip);
      });

    card.append(h3, motto, membersWrap);
    teamsGrid.appendChild(card);
  });
}

function renderParticipants(participants) {
  if (!participantsWall) return;
  participantsWall.innerHTML = '';
  participantsEmpty.hidden = participants.length > 0;

  participants.forEach((p) => {
    const tag = document.createElement('span');
    tag.className = 'tag';
    tag.textContent = `✅ ${p.name} — ${p.team_name}`;
    participantsWall.appendChild(tag);
  });
}

function toggleNewTeamInput() {
  if (!regTeamSelect || !regNewTeamInput) return;
  const isCreating = regTeamSelect.value === '';
  regNewTeamInput.hidden = !isCreating;
  regNewTeamInput.required = isCreating;
  if (!isCreating) regNewTeamInput.value = '';

  if (regTeamMottoInput) {
    regTeamMottoInput.hidden = !isCreating;
    if (!isCreating) regTeamMottoInput.value = '';
  }
}

function populateTeamSelect(teams) {
  if (!regTeamSelect) return;
  const previousValue = regTeamSelect.value;

  regTeamSelect.innerHTML = '';
  const createOption = document.createElement('option');
  createOption.value = '';
  createOption.textContent = '+ Créer une nouvelle équipe';
  regTeamSelect.appendChild(createOption);

  teams.forEach((team) => {
    const option = document.createElement('option');
    option.value = String(team.id);
    option.textContent = `${team.name} (${team.member_count})`;
    regTeamSelect.appendChild(option);
  });

  const stillExists = Array.from(regTeamSelect.options).some((o) => o.value === previousValue);
  regTeamSelect.value = stillExists ? previousValue : '';
  toggleNewTeamInput();
}

async function refreshAll() {
  try {
    const [teams, participants] = await Promise.all([
      fetchJSON('/api/teams'),
      fetchJSON('/api/participants'),
    ]);
    renderTeams(teams, participants);
    renderParticipants(participants);
    populateTeamSelect(teams);
  } catch (err) {
    console.error('Chargement équipes/participants impossible :', err);
  }
}

function showRegMessage(text, isError) {
  if (!regMessage) return;
  regMessage.textContent = text;
  regMessage.hidden = false;
  regMessage.classList.toggle('reg-message-error', isError);
  regMessage.classList.toggle('reg-message-success', !isError);
}

if (regTeamSelect) {
  regTeamSelect.addEventListener('change', toggleNewTeamInput);
}

if (registerForm) {
  registerForm.addEventListener('submit', async (event) => {
    event.preventDefault();

    const name = regNameInput.value.trim();
    if (!name) {
      showRegMessage('Entre ton prénom avant de valider.', true);
      return;
    }

    const payload = { name };
    if (regTeamSelect.value === '') {
      const newTeamName = regNewTeamInput.value.trim();
      if (!newTeamName) {
        showRegMessage('Donne un nom à ta nouvelle équipe.', true);
        return;
      }
      payload.newTeamName = newTeamName;
      const teamMotto = regTeamMottoInput ? regTeamMottoInput.value.trim() : '';
      if (teamMotto) payload.teamMotto = teamMotto;
    } else {
      payload.teamId = Number(regTeamSelect.value);
    }

    const submitButton = registerForm.querySelector('button[type="submit"]');
    submitButton.disabled = true;

    try {
      await fetchJSON('/api/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      showRegMessage('Inscription validée, à toi de jouer 🎳', false);
      regNameInput.value = '';
      regNewTeamInput.value = '';
      if (regTeamMottoInput) regTeamMottoInput.value = '';
      regTeamSelect.value = '';
      toggleNewTeamInput();
      refreshAll();
    } catch (err) {
      showRegMessage(err.message, true);
    } finally {
      submitButton.disabled = false;
    }
  });
}

if (teamsGrid || participantsWall) {
  refreshAll();
  setInterval(refreshAll, 20000);
}
