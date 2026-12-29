const byId = id => document.getElementById(id);
const template = id => byId(id).content.firstElementChild.cloneNode(true);
const jsonHeaders = { 'Content-Type': 'application/json' };

async function api(path, options = {}) {
    const response = await fetch(`../backend/${path}`, {
        credentials: 'same-origin',
        ...options,
        headers: { ...jsonHeaders, ...(options.headers || {}) }
    });
    const body = await response.json().catch(() => null);
    if (!response.ok || body === null) {
        throw new Error(body?.erreur || 'Le service est momentanément indisponible.');
    }
    return body;
}

function setError(form, message) {
    const target = form.querySelector('[data-error]');
    if (target) target.textContent = message || '';
}

function setText(target, value) {
    target.textContent = value ?? '';
}

function formatDate(value) {
    return value ? new Date(value.replace(' ', 'T')).toLocaleString('fr-FR') : 'Date inconnue';
}

function calculateDistance(origin, destination) {
    const radians = Math.PI / 180;
    const dLat = (destination[0] - origin[0]) * radians;
    const dLon = (destination[1] - origin[1]) * radians;
    const a = Math.sin(dLat / 2) ** 2
        + Math.cos(origin[0] * radians) * Math.cos(destination[0] * radians) * Math.sin(dLon / 2) ** 2;
    return 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

async function getCurrentAgent() {
    const result = await api('connexion.php');
    return result.connecte ? result.agent : null;
}

async function logout() {
    try {
        await api('connexion.php', { method: 'DELETE' });
    } finally {
        location.href = 'index.html';
    }
}

document.querySelectorAll('[data-logout]').forEach(button => button.addEventListener('click', logout));

async function initLogin() {
    const form = byId('login-form');
    form.addEventListener('submit', async event => {
        event.preventDefault();
        setError(form, '');
        const values = Object.fromEntries(new FormData(form));
        try {
            const result = await api('connexion.php', { method: 'POST', body: JSON.stringify(values) });
            location.href = result.agent.role_agent === 'ADMIN' ? 'espace-admin.html' : 'espace-agent.html';
        } catch (error) {
            byId('login-error').textContent = error.message;
        }
    });
}

async function geocode(query) {
    const url = new URL('https://data.geopf.fr/geocodage/search');
    url.searchParams.set('q', query);
    url.searchParams.set('limit', '1');
    const response = await fetch(url);
    if (!response.ok) throw new Error('Le service de recherche est indisponible.');
    const data = await response.json();
    if (!data.features?.length) throw new Error('Adresse ou commune introuvable.');
    return {
        position: data.features[0].geometry.coordinates.slice().reverse(),
        inseeCode: data.features[0].properties.citycode || null
    };
}

async function initPublic() {
    const [centers, incidentData, messages] = await Promise.all([
        api('centres.php'),
        api('incidents.php').catch(() => null),
        api('messages.php').catch(() => null)
    ]);
    const map = window.L ? L.map('map').setView([49.894, 2.295], 7) : null;
    const layers = map ? L.layerGroup().addTo(map) : null;

    if (map) {
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
            attribution: '© OpenStreetMap contributors',
            maxZoom: 19
        }).addTo(map);
    } else {
        byId('map').textContent = 'Carte indisponible.';
    }

    function renderResults(origin = null, sector = null) {
        const results = byId('centres');
        let availableCenters = centers.filter(center => center.etat_centre === 'OUVERT' && Number(center.places_disponibles) > 0);
        if (origin) {
            availableCenters = availableCenters.filter(center => calculateDistance(origin, [center.latitude_centre, center.longitude_centre]) <= 50000);
            availableCenters.sort((a, b) => calculateDistance(origin, [a.latitude_centre, a.longitude_centre]) - calculateDistance(origin, [b.latitude_centre, b.longitude_centre]));
        }
        results.replaceChildren();
        availableCenters.forEach(center => {
            const card = template('centre-card-template');
            setText(card.querySelector('[data-name]'), center.nom_centre);
            setText(card.querySelector('[data-address]'), `${center.adresse_centre}, ${center.code_postal} ${center.nom_commune}`);
            setText(card.querySelector('[data-status]'), center.etat_centre);
            setText(card.querySelector('[data-places]'), `${center.places_disponibles} places disponibles sur ${center.capacite_max}`);
            setText(card.querySelector('[data-distance]'), origin ? ` · ${(calculateDistance(origin, [center.latitude_centre, center.longitude_centre]) / 1000).toFixed(1)} km` : '');
            const services = [center.acces_pmr && 'PMR', center.accueil_animaux && 'Animaux', center.sanitaires && 'Sanitaires', center.restauration && 'Restauration'].filter(Boolean).join(' · ');
            setText(card.querySelector('[data-services]'), services);
            setText(card.querySelector('[data-updated]'), `Dernière mise à jour : ${formatDate(center.date_maj_centre)}`);
            card.querySelector('[data-stale]').hidden = !center.information_ancienne;
            card.querySelector('[data-details]').addEventListener('click', () => showCenterDetails(center));
            results.append(card);
        });
        if (!availableCenters.length) results.textContent = 'Aucun centre ouvert avec des places disponibles.';

        if (layers) {
            layers.clearLayers();
            centers.forEach(center => {
                const color = { OUVERT: '#16865c', COMPLET: '#d97706', FERME: '#64748b' }[center.etat_centre];
                const label = document.createTextNode(`${center.nom_centre} — ${center.etat_centre}`);
                L.circleMarker([center.latitude_centre, center.longitude_centre], { radius: 8, color: '#ffffff', weight: 2, fillOpacity: 1, fillColor: color })
                    .addTo(layers).bindTooltip(label).on('click', () => showCenterDetails(center));
            });
            incidentData?.zones.forEach(zone => {
                const label = document.createTextNode(zone.libelle_zone || 'Zone d’incident — EXERCICE SAE');
                L.circle([zone.latitude_zone, zone.longitude_zone], { radius: Number(zone.rayon_metres), color: '#dc2626', fillOpacity: 0.18 })
                    .addTo(layers).bindTooltip(label);
            });
            if (origin) L.circleMarker(origin, { radius: 6, color: '#174d93' }).addTo(layers).bindTooltip('Position de recherche');
        }
        renderMessages(origin, sector);
        renderIncidents();
    }

    function showCenterDetails(center) {
        const details = byId('centre-details');
        details.replaceChildren();
        const title = document.createElement('h2');
        title.textContent = center.nom_centre;
        details.append(title);
        [
            ['Adresse', `${center.adresse_centre}, ${center.code_postal} ${center.nom_commune}`],
            ['État', center.etat_centre],
            ['Places disponibles', `${center.places_disponibles} / ${center.capacite_max}`],
            ['Accès PMR', Number(center.acces_pmr) ? 'Oui' : 'Non'],
            ['Accueil des animaux', Number(center.accueil_animaux) ? 'Oui' : 'Non'],
            ['Sanitaires', Number(center.sanitaires) ? 'Oui' : 'Non'],
            ['Restauration', Number(center.restauration) ? 'Oui' : 'Non'],
            ['Mise à jour', formatDate(center.date_maj_centre)]
        ].forEach(([label, value]) => {
            const paragraph = document.createElement('p');
            const strong = document.createElement('strong');
            strong.textContent = `${label} : `;
            paragraph.append(strong, document.createTextNode(value));
            details.append(paragraph);
        });
        byId('centre-dialog').showModal();
    }

    function renderMessages(origin, sector) {
        const list = byId('messages');
        if (!messages) return setText(list, 'Les messages sont momentanément indisponibles.');

        list.replaceChildren();
        const relevant = messages.filter(message => {
            if (!sector) return true;
            if (message.code_insee && sector && message.code_insee === sector) return true;
            const targetZones = (incidentData?.zones ?? []).filter(zone =>
                Number(zone.id_zone) === Number(message.id_zone)
                || Number(zone.id_incident) === Number(message.id_incident)
            );
            return Boolean(origin && targetZones.some(zone => calculateDistance(origin, [zone.latitude_zone, zone.longitude_zone]) <= Number(zone.rayon_metres)));
        });
        relevant.forEach(message => {
            const card = template('message-template');
            setText(card.querySelector('[data-type]'), message.type_message);
            setText(card.querySelector('[data-content]'), message.contenu_message);
            setText(card.querySelector('[data-origin]'), `${message.origine_message} · ${formatDate(message.date_publication)}`);
            list.append(card);
        });
        if (!relevant.length) list.textContent = 'Aucun message publié pour ce secteur.';
    }

    function renderIncidents() {
        const list = byId('incidents');
        if (!incidentData) return setText(list, 'Les incidents sont momentanément indisponibles.');

        list.replaceChildren();
        incidentData.incidents.filter(item => item.etat_incident !== 'TERMINE' && !item.id_incident_original).forEach(incident => {
            const card = template('incident-template');
            setText(card.querySelector('[data-reference]'), incident.reference_incident);
            setText(card.querySelector('[data-severity]'), `${incident.niveau_incident} · ${incident.etat_incident}`);
            setText(card.querySelector('[data-description]'), incident.description_incident);
            list.append(card);
        });
        if (!list.childElementCount) list.textContent = 'Aucun incident en cours.';
    }

    byId('search-form').addEventListener('submit', async event => {
        event.preventDefault();
        const query = new FormData(event.currentTarget).get('query').trim();
        if (!query) return renderResults();
        try {
            const result = await geocode(query);
            map?.setView(result.position, 12);
            renderResults(result.position, result.inseeCode);
            byId('search-status').textContent = 'Centres disponibles à proximité, triés par distance approximative.';
        } catch (error) {
            byId('search-status').textContent = error.message;
        }
    });

    byId('use-position').addEventListener('click', () => {
        if (!navigator.geolocation) return;
        navigator.geolocation.getCurrentPosition(position => {
            const origin = [position.coords.latitude, position.coords.longitude];
            map?.setView(origin, 12);
            renderResults(origin);
            byId('search-status').textContent = 'Position utilisée pour cette recherche.';
        }, () => {
            byId('search-status').textContent = 'Position indisponible ou autorisation refusée.';
        });
    });

    document.querySelectorAll('.close-dialog').forEach(button => button.addEventListener('click', () => byId('centre-dialog').close()));
    renderResults();
}

async function initAgent() {
    const form = byId('centre-form');
    const submitButton = form.querySelector('button[type="submit"], button:not([type])');
    submitButton.disabled = true;

    const agent = await getCurrentAgent();
    if (!agent) return location.replace('connexion.html');
    byId('welcome').textContent = `Connecté : ${agent.prenom_agent} ${agent.nom_agent} (${agent.role_agent})`;
    byId('admin-link').hidden = agent.role_agent !== 'ADMIN';

    document.querySelectorAll('[data-tab]').forEach(button => button.addEventListener('click', () => {
        document.querySelectorAll('.tab-panel').forEach(panel => panel.hidden = panel.id !== button.dataset.tab);
    }));

    form.addEventListener('reset', () => {
        form.elements.id_centre.value = '';
        setError(form, '');
    });
    form.addEventListener('submit', saveCenter);
    submitButton.disabled = false;
    byId('incident-form').addEventListener('submit', saveIncident);
    byId('message-form').addEventListener('submit', saveMessage);

    await Promise.all([
        loadCenters().catch(error => setText(byId('managed-centres'), error.message)),
        loadIncidents().catch(error => setText(byId('managed-incidents'), error.message)),
        loadMessages().catch(error => setText(byId('managed-messages'), error.message))
    ]);
}

async function loadCenters() {
    const centers = await api('centres.php');
    const list = byId('managed-centres');
    list.replaceChildren();
    centers.forEach(center => {
        const card = template('managed-centre-template');
        setText(card.querySelector('[data-name]'), center.nom_centre);
        setText(card.querySelector('[data-state]'), center.etat_centre);
        setText(card.querySelector('[data-capacity]'), `${center.places_disponibles} / ${center.capacite_max} places`);
        card.querySelector('[data-edit]').addEventListener('click', () => {
            const form = byId('centre-form');
            form.reset();
            fillForm(form, center);
            form.elements.nom_centre.focus();
        });
        list.append(card);
    });
}

function fillForm(form, record) {
    Object.entries(record).forEach(([key, value]) => {
        if (!form.elements[key]) return;
        if (key === 'date_debut_incident') {
            const date = new Date(String(value).replace(' ', 'T'));
            date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
            form.elements[key].value = date.toISOString().slice(0, 16);
            return;
        }
        if (form.elements[key].type === 'checkbox') form.elements[key].checked = Boolean(Number(value));
        else form.elements[key].value = value ?? '';
    });
}

async function saveCenter(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const submitButton = form.querySelector('button[type="submit"], button:not([type])');
    const statusMessage = form.querySelector('[data-error]');
    if (submitButton.disabled) return;

    const data = Object.fromEntries(new FormData(form));
    form.querySelectorAll('input[type="checkbox"]').forEach(input => data[input.name] = input.checked);
    submitButton.disabled = true;
    statusMessage.classList.remove('error');
    setText(statusMessage, 'Enregistrement en cours…');

    try {
        await api('centres.php', {
            method: data.id_centre ? 'PUT' : 'POST',
            body: JSON.stringify(data)
        });
        form.reset();
        setText(statusMessage, data.id_centre ? 'Centre modifié.' : 'Centre ajouté.');
        await loadCenters().catch(() => {
            setText(statusMessage, 'Centre enregistré. Actualise la page pour recharger la liste.');
        });
    } catch (error) {
        statusMessage.classList.add('error');
        setError(form, error.message);
    } finally {
        submitButton.disabled = false;
    }
}

let incidentsCache = { incidents: [], zones: [] };
async function loadIncidents() {
    incidentsCache = await api('incidents.php');
    const list = byId('managed-incidents');
    list.replaceChildren();
    incidentsCache.incidents.forEach(incident => {
        const card = template('managed-incident-template');
        setText(card.querySelector('[data-ref]'), incident.reference_incident);
        const original = incidentsCache.incidents.find(item => Number(item.id_incident) === Number(incident.id_incident_original));
        const duplicateInfo = original ? ` · Doublon de ${original.reference_incident}` : '';
        setText(card.querySelector('[data-info]'), `${incident.type_incident} · ${incident.etat_incident}${duplicateInfo}`);
        card.querySelector('[data-edit]').addEventListener('click', () => {
            fillForm(byId('incident-form'), incident);
            const zone = incidentsCache.zones.find(item => Number(item.id_incident) === Number(incident.id_incident));
            if (zone) fillForm(byId('incident-form'), zone);
        });
        list.append(card);
    });
}

async function saveIncident(event) {
    event.preventDefault();
    const form = event.currentTarget;
    setError(form, '');
    const values = Object.fromEntries(new FormData(form));
    const date = values.date_debut_incident.replace('T', ' ') + ':00';
    const zone = {
        id_zone: values.id_zone,
        libelle_zone: values.libelle_zone,
        latitude_zone: values.latitude_zone,
        longitude_zone: values.longitude_zone,
        rayon_metres: values.rayon_metres
    };
    delete values.id_zone;
    delete values.libelle_zone;
    delete values.latitude_zone;
    delete values.longitude_zone;
    delete values.rayon_metres;
    values.date_debut_incident = date;
    values.zone = zone;
    try {
        await api('incidents.php', { method: 'POST', body: JSON.stringify(values) });
        form.reset();
        await loadIncidents();
    } catch (error) {
        setError(form, error.message);
    }
}

let messagesCache = [];
async function loadMessages() {
    messagesCache = await api('messages.php');
    const list = byId('managed-messages');
    list.replaceChildren();
    messagesCache.forEach(message => {
        const card = template('managed-message-template');
        setText(card.querySelector('[data-type]'), message.type_message);
        setText(card.querySelector('[data-content]'), message.contenu_message);
        card.querySelector('[data-edit]').addEventListener('click', () => fillForm(byId('message-form'), message));
        list.append(card);
    });
}

async function saveMessage(event) {
    event.preventDefault();
    const form = event.currentTarget;
    setError(form, '');
    const values = Object.fromEntries(new FormData(form));
    try {
        await api('messages.php', { method: 'POST', body: JSON.stringify(values) });
        form.reset();
        await loadMessages();
    } catch (error) {
        setError(form, error.message);
    }
}

async function initAdmin() {
    const agent = await getCurrentAgent();
    if (!agent) return location.replace('connexion.html');
    if (agent.role_agent !== 'ADMIN') return location.replace('espace-agent.html');
    byId('agent-form').addEventListener('submit', saveAgent);
    byId('settings-form').addEventListener('submit', saveSetting);
    await loadAdminData();
}

async function loadAdminData() {
    const data = await api('admin.php');
    const agents = byId('agents');
    agents.replaceChildren();
    data.agents.forEach(agent => {
        const card = template('agent-template');
        setText(card.querySelector('[data-name]'), `${agent.prenom_agent} ${agent.nom_agent}`);
        setText(card.querySelector('[data-email]'), agent.email_agent);
        card.querySelector('[data-role]').value = agent.role_agent;
        card.querySelector('[data-active]').checked = Boolean(Number(agent.compte_actif));
        card.querySelector('[data-save]').addEventListener('click', async () => {
            await api('admin.php', { method: 'POST', body: JSON.stringify({ action: 'agent', id_agent: agent.id_agent, role_agent: card.querySelector('[data-role]').value, compte_actif: card.querySelector('[data-active]').checked }) });
            await loadAdminData();
        });
        agents.append(card);
    });
    const settings = byId('settings');
    settings.replaceChildren();
    data.parametres.forEach(setting => {
        const card = template('setting-template');
        setText(card.querySelector('[data-key]'), setting.cle_parametre);
        setText(card.querySelector('[data-value]'), setting.valeur_parametre);
        setText(card.querySelector('[data-description]'), setting.description_parametre);
        settings.append(card);
    });
}

async function saveAgent(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    values.action = 'agent';
    try {
        await api('admin.php', { method: 'POST', body: JSON.stringify(values) });
        form.reset();
        await loadAdminData();
    } catch (error) {
        setError(form, error.message);
    }
}

async function saveSetting(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    values.action = 'parametre';
    try {
        await api('admin.php', { method: 'POST', body: JSON.stringify(values) });
        form.reset();
        await loadAdminData();
    } catch (error) {
        setError(form, error.message);
    }
}

const page = document.body.dataset.page;
const initializers = { public: initPublic, login: initLogin, agent: initAgent, admin: initAdmin };
if (initializers[page]) initializers[page]().catch(error => {
    const statusMessage = document.createElement('p');
    statusMessage.className = 'error';
    statusMessage.textContent = error.message;
    document.querySelector('main')?.prepend(statusMessage);
});
